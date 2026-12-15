import { test } from 'node:test';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server.js';
import { createLoanDesk, loanTools } from '../src/loan.js';
import { checkNote } from '../src/note-trace.js';
import { configureLoan, sessionProgress } from '../src/trueforge.js';
import { loanAgent } from '../src/agent.js';

const sample = name => readFileSync(new URL('../loanlens/examples/' + name + '.json', import.meta.url), 'utf8');

test('live mode runs one review, rejects local decisions, and exposes only case-bound tools', async t => {
  const token = randomUUID();
  const launchLoan = t.mock.fn(async () => ({ agentUrl: 'http://127.0.0.1:18891/sessions/test' }));
  const app = createApp({ token, launchLoan });
  app.listen(0, '127.0.0.1');
  await once(app, 'listening');
  t.after(() => app.close());
  const base = 'http://127.0.0.1:' + app.address().port;
  const post = (path, text) => fetch(base + path, {
    method: 'POST', body: text, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
  });
  const source = sample('conflict');
  const out = await (await post('/api/loanlens', source)).json();
  assert.equal(out.report.status, 'review');
  assert.deepEqual(launchLoan.mock.calls[0].arguments, [out.instruction]);
  const loc = out.evidence.locations['/documents/bank/creditsCents/1'];
  assert.equal(source.slice(loc.start, loc.end), '335999');
  assert.equal((await post('/api/loanlens/' + out.caseId + '/decision', '{}')).status, 403);
  const rpc = async (method, params) => (await post('/loan-mcp', JSON.stringify({
    id: 1, jsonrpc: '2.0', method, params,
  }))).json();
  assert.deepEqual((await rpc('tools/list', {})).result.tools, loanTools());
  const fields = (await rpc('tools/call', { name: 'trace_evidence', arguments: { caseId: out.caseId } })).result;
  assert.equal(fields.structuredContent.fields.length, 11);
  assert.equal((await post('/api/loanlens', '{"asOf":0,"asOf":1}')).status, 400);
  assert.equal(launchLoan.mock.callCount(), 1);
});

test('notes expire, never cross packets and cannot be rewritten through arguments', async () => {
  let clock = 1;
  const desk = createLoanDesk({ now: () => clock });
  const caseId = await desk.load(sample('missing'));
  const other = await desk.load(sample('complete'));
  const args = { caseId, proposalId: desk.view(caseId).preview.proposalId };
  assert.throws(() => desk.call('record_note', { ...args, note: {} }));
  assert.throws(() => desk.call('record_note', { ...args, caseId: other }));
  clock += 600000;
  assert.throws(() => desk.call('record_note', args), /expired/);
  assert.equal(desk.view(caseId).receipt.applied, false);
  clock += 3600000;
  assert.throws(() => desk.view(caseId), /expired/);
});

test('a note needs a correlated decision, an exact readback and matching final text', async () => {
  const desk = createLoanDesk();
  const caseId = await desk.load(sample('complete'));
  const { proposalId } = desk.view(caseId).preview;
  const events = [];
  for (const name of loanTools().map(tool => tool.name)) {
    const args = name === 'record_note' ? { caseId, proposalId } : { caseId };
    events.push({ type: 'model.message', tool_calls: [
      { id: name, function: { name, arguments: JSON.stringify(args) }, tool_info: { server_name: 'loanlens' } },
    ] });
    if (name === 'record_note') {
      events.push({ type: 'tool.approval_required', tool_calls: [{ id: name }] },
        { type: 'user.tool_approval', tool_call_id: name, approval: { status: 'allow' } });
    }
    events.push({ type: 'tool.response', tool_call_id: name, content: JSON.stringify(desk.call(name, args)) });
  }
  const snapshot = desk.view(caseId);
  assert.deepEqual(desk.call('record_note', { caseId, proposalId }), snapshot.receipt);
  assert.equal(checkNote(events, snapshot), 'Approved note and receipt match');
  assert.match(checkNote(events.filter(e => e.type !== 'user.tool_approval'), snapshot), /unconfirmed/);
  assert.match(checkNote(events.slice(0, -2), snapshot), /readback missing/);
  const check = async content => sessionProgress('http://127.0.0.1:18891/sessions/local', snapshot,
    async () => [{ event: { type: 'turn.done', state: { status: 'done', output: { content } } } },
      ...events.toReversed().map(event => ({ event }))]);
  assert.equal((await check(snapshot.reviewText)).textMatches, true);
  assert.equal((await check(snapshot.reviewText + ' Unsupported claim.')).textMatches, false);
});

test('connector checks the stored record_note approval policy', async () => {
  const responses = { 'mcp-servers/loanlens/tools': loanTools(), agents: { id: 'saved' }, 'agents/saved': loanAgent };
  await configureLoan(randomUUID(), async path => responses[path]);
  responses['agents/saved'] = { manifest: { mcp_servers: [{ name: 'loanlens' }] } };
  await assert.rejects(configureLoan(randomUUID(), async path => responses[path]), /approval/);
});
