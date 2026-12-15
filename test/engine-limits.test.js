import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcile, validate } from '../src/engine.js';
import ordinary from '../examples/ordinary.json' with { type: 'json' };

test('maximum batch and maximum amount remain exact, one additional row is rejected', () => {
  const batch = { ...ordinary, bank: [], claims: [] };
  for (let i = 1; i <= 30; i++) {
    const fields = { date: batch.from, ref: String(i).padStart(12, '0'), paise: 10_000_000_000 };
    batch.bank.push({ ...fields, id: 'S' + i, kind: 'CREDIT' });
    batch.claims.push({ ...fields, id: 'C' + i, registration: 'R' + i });
  }
  const report = reconcile(batch);
  assert.equal(report.verifiedPaise, 300_000_000_000);
  assert.equal(report.unassignedPaise, 0);
  for (const collection of ['bank', 'claims']) {
    const overflow = structuredClone(batch);
    overflow[collection].push({ ...batch[collection][0], id: 'Overflow' });
    assert.ok(validate(overflow).length);
  }
});

test('reversal precedes multiple credits, and an exact duplicate retains evidence', () => {
  const b = structuredClone(ordinary);
  b.bank.push({ ...b.bank[0], id: 'S4' }, { ...b.bank[0], id: 'S5', kind: 'REVERSAL', paise: 1 });
  b.claims.push({ ...b.claims[0], id: 'A0' });
  const result = reconcile(b);
  assert.deepEqual(result.rows.map(row => row.status), ['reversed', 'duplicate', 'verified']);
  assert.deepEqual(result.rows[1].bankIds, ['S2', 'S4', 'S5']);
  assert.deepEqual(result.unassignedIds, ['S2', 'S4']);
  assert.equal(result.unassignedPaise, 100000);
});

test('outside coverage takes priority over a missing reference', () => {
  const batch = structuredClone(ordinary);
  Object.assign(batch.claims[1], { date: '2026-12-16', ref: null });
  assert.equal(reconcile(batch).rows[1].status, 'outside_coverage');
});
