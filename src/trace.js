import { mcpReport } from './compact.js';
import { isDeepStrictEqual as same } from 'node:util';

// Check the host's chronological event stream after a turn. This is evidence
// for review, never an authorization mechanism or an input to reconciliation.
export function verifyTrace(events, { caseId, report, preview, receipt }) {
  const calls = events.flatMap((event, index) => event.type === 'model.message'
    ? (event.tool_calls ?? []).map(call => ({ ...call, index })) : []);
  const named = name => calls.filter(call => call.function?.name === name);
  const response = call => events.findIndex((event, index) => index > call.index
    && event.type === 'tool.response' && event.tool_call_id === call.id);
  const decode = text => {
    try { return JSON.parse(text); } catch { return null; }
  };
  if (calls.some(call => call.tool_info?.server_name !== 'creditmatch'
    || decode(call.function?.arguments)?.caseId !== caseId)) return 'Unexpected tool or case ID';
  const match = named('match_credits').at(-1);
  const plan = named('preview_register').at(-1);
  // Rebuild the one expected wire representation from the trusted snapshot.
  // Do not accept a partial row list, alternative references or an unverified expansion.
  if (!match || !Array.isArray(report?.rows)) return 'Match report unconfirmed';
  const expectedMatch = mcpReport('match_credits', report);
  if (!same(decode(events[response(match)]?.content), expectedMatch)) return 'Match report unconfirmed';
  const proposed = plan && decode(events[response(plan)]?.content);
  if (!proposed || proposed.caseId !== caseId || proposed.digest !== preview.digest) return 'Preview unconfirmed';
  const writes = named('apply_register');
  if (!writes.length) {
    if (receipt.applied || proposed.proposalId || preview.proposalId) return 'Approval path incomplete';
    return 'Held without a write';
  }
  if (writes.length !== 1) return 'Review repeated write requests';
  const write = writes[0];
  const args = decode(write.function.arguments);
  if (response(plan) >= write.index || !proposed.proposalId || proposed.proposalId !== args?.proposalId
    || proposed.proposalId !== (receipt.applied ? receipt.proposalId : preview.proposalId)) {
    return 'Proposal mismatch';
  }
  const pause = events.findIndex((e, i) => i > write.index && e.type === 'tool.approval_required'
    && e.tool_calls?.some(call => call.id === write.id));
  const decision = events.findIndex((e, i) => i > pause && e.type === 'user.tool_approval'
    && e.tool_call_id === write.id);
  if (pause < 0 || decision < 0) return 'Native approval unconfirmed';
  const status = events[decision].approval?.status;
  if (status === 'deny' && !receipt.applied) return 'Native denial, register unchanged';
  if (status !== 'allow' || response(write) <= decision || !receipt.applied
    || !same(decode(events[response(write)]?.content), receipt)
    || !same(proposed.changes, receipt.changes) || receipt.digest !== proposed.digest) {
    return 'Write outcome unconfirmed';
  }
  const check = named('read_receipt').at(-1);
  if (!check || check.index <= response(write) || !same(decode(events[response(check)]?.content), receipt)) {
    return 'Independent receipt readback missing';
  }
  return 'Native approval and receipt match';
}
