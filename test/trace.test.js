import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRegister } from '../src/register.js';
import { verifyTrace } from '../src/trace.js';

function fixture(name, decision) {
  const reg = createRegister();
  const input = JSON.parse(readFileSync(new URL('../examples/' + name + '.json', import.meta.url)));
  const caseId = reg.load(input);
  const events = [];
  function request(tool, args = { caseId }) {
    events.push({ type: 'model.message', tool_calls: [{
      id: tool, tool_info: { server_name: 'creditmatch' },
      function: { name: tool, arguments: JSON.stringify(args) },
    }] });
    return () => {
      const result = reg.call(tool, args);
      events.push({ type: 'tool.response', tool_call_id: tool, content: JSON.stringify(result) });
      return result;
    };
  }
  const report = request('match_credits')();
  const preview = request('preview_register')();
  if (preview.proposalId) {
    const write = request('apply_register', { caseId, proposalId: preview.proposalId });
    events.push({ type: 'tool.approval_required', tool_calls: [{ id: 'apply_register' }] });
    events.push({ type: 'user.tool_approval', tool_call_id: 'apply_register', approval: { status: decision } });
    if (decision === 'allow') write();
  }
  const receipt = request('read_receipt')();
  return { events, snapshot: { caseId, report, preview, receipt } };
}

test('an exact receipt is insufficient without an ordered native approval and readback', () => {
  const { events, snapshot } = fixture('ordinary', 'allow');
  assert.equal(verifyTrace(events, snapshot), 'Native approval and receipt match');
  assert.match(verifyTrace(events.slice(0, -2), snapshot), /readback missing/);
  const missing = events.filter(e => e.type !== 'tool.approval_required');
  assert.match(verifyTrace(missing, snapshot), /approval unconfirmed/);
  const late = events.filter(e => e.type !== 'user.tool_approval');
  late.push(events.find(e => e.type === 'user.tool_approval'));
  assert.match(verifyTrace(late, snapshot), /outcome unconfirmed/);
  snapshot.receipt.verifiedPaise++;
  assert.match(verifyTrace(events, snapshot), /outcome unconfirmed/);
});

test('a denial, a held batch and a run that stops at preview are distinguishable', () => {
  const a = fixture('ordinary', 'deny');
  const b = fixture('contested');
  assert.equal(verifyTrace(a.events, a.snapshot), 'Native denial, register unchanged');
  assert.equal(verifyTrace(b.events, b.snapshot), 'Held without a write');
  assert.match(verifyTrace(a.events.slice(0, 4), a.snapshot), /incomplete/);
  assert.match(verifyTrace(a.events, b.snapshot), /Unexpected tool or case/);
});
