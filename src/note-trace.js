import { isDeepStrictEqual as same } from 'node:util';

// This is also the exact text returned by the final read tool. Avoid adding
// unsupported amounts or recommendations to an already cited finding.
export function reviewText(report, receipt) {
  const lines = ['Packet ' + report.status + '.'];
  for (const item of report.findings) {
    lines.push(item.reason + ' ' + item.next + ' [' + item.sources.join(', ') + ']');
  }
  if (!report.findings.length) {
    for (const row of report.indicators.filter(i => ['averageBalance', 'dti'].includes(i.id))) {
      lines.push(row.label + ' = ' + row.value + ' ' + row.unit + ' [' + row.sources.join(', ') + ']');
    }
  }
  lines.push(receipt.applied ? 'Review note recorded. Receipt ' + receipt.receiptId + '.' : 'No note recorded.');
  return lines.join('\n');
}

export function checkNote(events, snapshot) {
  const { caseId, receipt, report, preview } = snapshot;
  const parse = text => {
    try { return JSON.parse(text); } catch { return null; }
  };
  const calls = events.flatMap((event, pos) => event.type === 'model.message'
    ? (event.tool_calls ?? []).map(call => ({ ...call, pos })) : []);
  const named = name => calls.filter(call => call.function?.name === name);
  const reply = call => events.find((e, i) => i > call.pos && e.type === 'tool.response' && e.tool_call_id === call.id);
  if (calls.some(c => c.tool_info?.server_name !== 'loanlens' || parse(c.function?.arguments)?.caseId !== caseId)) {
    return 'Unexpected case or tool';
  }
  const inspect = named('inspect_dossier').at(-1);
  const evidence = named('trace_evidence').at(-1);
  const plan = named('preview_note').at(-1);
  if (!inspect || !same(parse(reply(inspect)?.content), report) || !evidence ||
      parse(reply(evidence)?.content)?.caseId !== caseId || !plan || !same(parse(reply(plan)?.content), preview)) {
    return 'Review steps incomplete';
  }
  const [write] = named('record_note');
  if (!write || named('record_note').length !== 1 || events.indexOf(reply(plan)) >= write.pos ||
    parse(write.function.arguments)?.proposalId !== preview.proposalId) return 'Check note proposal';
  const paused = events.findIndex((e,i) => i > write.pos && e.type === 'tool.approval_required'
    && e.tool_calls?.some(c => c.id === write.id));
  const decided = events.findIndex((e,i) => i > paused && e.type === 'user.tool_approval' && e.tool_call_id === write.id);
  if (paused < 0 || decided < 0) return 'Native decision unconfirmed';
  const answer = events[decided].approval?.status;
  const read = named('read_note').at(-1);
  const expected = { ...receipt, reviewText: reviewText(report, receipt) };
  if (!read || read.pos <= decided || !same(parse(reply(read)?.content), expected)) return 'Receipt readback missing';
  if (answer === 'deny' && !receipt.applied) return 'Native denial, no note recorded';
  const applied = events.indexOf(reply(write));
  if (answer !== 'allow' || applied <= decided || applied >= read.pos || !receipt.applied ||
      !same(parse(reply(write)?.content), receipt) || !same(receipt.note, preview.note) ||
      receipt.digest !== preview.digest || receipt.proposalId !== preview.proposalId) return 'Check note receipt';
  return 'Approved note and receipt match';
}
