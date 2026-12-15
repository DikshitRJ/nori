import assert from 'node:assert/strict';
import test from 'node:test';
import ordinary from '../examples/ordinary.json' with { type: 'json' };
import contested from '../examples/contested.json' with { type: 'json' };
import repeated from '../examples/repeated.json' with { type: 'json' };
import { createRegister } from '../src/register.js';
import { handleMcp } from '../src/mcp.js';
import { verifyTrace } from '../src/trace.js';

function denseCase() {
  const date = '2028-02-29';
  const payment = { ref: '000000000111', date, paise: 10_000_000_000 };
  const id = (prefix, i) => prefix + String(i).padStart(31, '0');
  return {
    from: date, to: date, currency: 'INR',
    claims: Array.from({ length: 30 }, (_, i) => ({ ...payment, id: id('C', i), registration: id('R', i) })),
    bank: Array.from({ length: 30 }, (_, i) => ({ ...payment, id: id('B', i), kind: 'CREDIT' })),
  };
}

// Exercise both parts of a real MCP result in memory, without requiring a transport.
function fixture(input) {
  const reg = createRegister();
  const caseId = reg.load(input);
  const raw = name => reg.call(name, { caseId });
  function wire(name) {
    let output;
    handleMcp({ method: 'POST', headers: {} }, {
      writeHead(status) { assert.equal(status, 200); },
      end(data) { output = JSON.parse(data).result; },
    }, reg, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: { caseId } } });
    assert.equal(output.isError, false);
    assert.deepEqual(JSON.parse(output.content[0].text), output.structuredContent);
    return output.structuredContent;
  }
  return { caseId, raw, wire };
}

// Reconstruct the original fields independently from only the JSON received.
function expand({ sharedBankIds, sharedReasons, evidenceKey, ...report }) {
  assert.ok(evidenceKey);
  for (const row of report.rows) {
    if (row.bankIdsRef) {
      assert.ok(!('bankIds' in row));
      row.bankIds = sharedBankIds[row.bankIdsRef];
      delete row.bankIdsRef;
    }
    if (row.reasonRef) {
      assert.ok(!('reason' in row));
      row.reason = sharedReasons[row.reasonRef];
      delete row.reasonRef;
    }
  }
  return report;
}

const size = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

test('30 claims sharing 30 bank rows retain 900 links with exact JSON byte budgets', t => {
  const batch = denseCase();
  const { raw, wire } = fixture(batch);
  // UTF-8 bytes per JSON tool value, excluding the enclosing JSON-RPC envelope.
  for (const [name, before, after] of [
    ['match_credits', 69553, 8542],
    ['inspect_conflicts', 77732, 16721],
  ]) {
    const original = raw(name);
    const compact = wire(name);
    assert.deepEqual([size(original), size(compact)], [before, after]);
    t.diagnostic(name + ' JSON bytes: ' + before + ' -> ' + after);
    const restored = expand(compact);
    assert.deepEqual(restored, original);
    assert.deepEqual(restored.rows.map(row => row.id), batch.claims.map(row => row.id));
    assert.deepEqual(restored.rows.map(row => row.registration), batch.claims.map(row => row.registration));
    for (const row of restored.rows) {
      assert.equal(row.status, 'contested');
      assert.deepEqual(row.bankIds, batch.bank.map(row => row.id));
    }
    assert.deepEqual(raw(name), original);
  }
  for (const name of ['inspect_batch', 'preview_register', 'read_receipt']) {
    assert.deepEqual(wire(name), raw(name));
  }
});

test('ordinary inputs and small disputes use unchanged MCP reports', () => {
  for (const batch of [ordinary, contested, repeated]) {
    const { raw, wire } = fixture(batch);
    for (const name of ['match_credits', 'inspect_conflicts', 'preview_register']) {
      assert.equal(JSON.stringify(wire(name)), JSON.stringify(raw(name)));
    }
  }
});

test('distinct conflict groups, inline evidence, reversals and signed deltas round-trip together', () => {
  const batch = denseCase();
  for (let i = 15; i < 27; i++) batch.claims[i].ref = batch.bank[i].ref = '000000000222';
  batch.claims[27].ref = batch.bank[27].ref = '000000000333';
  batch.claims[27].paise--;
  batch.bank[28].kind = 'REVERSAL';
  batch.bank[28].ref = '000000000444';
  batch.claims[28].ref = null;
  batch.claims[29].ref = batch.bank[29].ref = '000000000555';
  const { raw, wire } = fixture(batch);
  for (const name of ['match_credits', 'inspect_conflicts']) {
    const compact = wire(name);
    assert.equal(Object.keys(compact.sharedBankIds).length, 2);
    assert.equal(Object.keys(compact.sharedReasons).length, 2);
    assert.equal(compact.rows[27].deltaPaise, -1);
    assert.deepEqual(compact.rows[27].bankIds, [batch.bank[27].id]);
    assert.deepEqual(compact.unmatchedReversalIds, [batch.bank[28].id]);
    assert.deepEqual(expand(compact), raw(name));
  }
});

test('trace verification compares the exact expected compact report, including every reference', () => {
  const { caseId, raw, wire } = fixture(denseCase());
  const snapshot = {
    caseId, report: raw('match_credits'), preview: raw('preview_register'), receipt: raw('read_receipt'),
  };
  const check = match => {
    const events = [];
    for (const tool of ['inspect_batch', 'match_credits', 'inspect_conflicts', 'preview_register', 'read_receipt']) {
      events.push({ type: 'model.message', tool_calls: [{
        id: tool, tool_info: { server_name: 'creditmatch' },
        function: { name: tool, arguments: JSON.stringify({ caseId }) },
      }] });
      const answer = tool === 'match_credits' ? match : wire(tool);
      events.push({ type: 'tool.response', tool_call_id: tool, content: JSON.stringify(answer) });
    }
    return verifyTrace(events, snapshot);
  };
  const exact = wire('match_credits');
  assert.equal(check(exact), 'Held without a write');
  assert.equal(check(snapshot.report), 'Match report unconfirmed');
  for (const alter of [
    m => m.rows.pop(),
    m => m.sharedBankIds[m.rows[0].bankIdsRef].pop(),
    m => m.rows[0].bankIdsRef = '@b2',
    m => m.sharedReasons[m.rows[0].reasonRef] = 'Unknown',
    m => m.unassignedPaise--,
  ]) {
    const edited = structuredClone(exact);
    alter(edited);
    assert.equal(check(edited), 'Match report unconfirmed');
  }
});
