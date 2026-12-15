import test from 'node:test';
import assert from 'node:assert/strict';
import { review } from '../src/bank/engine.ts';
import { sensitivity } from '../src/bank/sensitivity.ts';
import { examples } from '../eval/bank-fixtures.ts';

test('each essential link accounts for the same three bookings independently', () => {
  const { decoy } = examples();
  const report = review(decoy);
  const original = structuredClone({ decoy, report });
  const result = sensitivity(decoy, report);
  assert.equal(result.ledgerPaise, 16_000_000);
  assert.equal(result.familyPaise, 12_000_000);
  assert.deepEqual(result.counts, { verdict_change: 2, redundant_support: 0, assertion_only: 0, unused: 0 });
  for (const row of result.rows) {
    assert.equal(row.deltaFamilyPaise, -12_000_000);
    assert.equal(row.supportCount, 3);
    assert.deepEqual(row.affected.map(t => [t.transactionId, t.from, t.to]), ['T1', 'T2', 'T3'].map(id =>
      [id, 'family', row.rowId === 'O1' ? 'missing_owner' : 'missing_relationship']));
  }
  result.rows[0].affected[0].creditIds.push('unrelated');
  assert.deepEqual({ decoy, report }, original);
});

test('an evidence replay never counts withheld conflicting duplicates or fabricates a missing flag', () => {
  const { conflict } = examples();
  conflict.flaggedIds.push('T5');
  const result = sensitivity(conflict, review(conflict));
  assert.equal(result.ledgerPaise, 12_000_000);
  assert.ok(result.partial);
  for (const row of result.rows) assert.deepEqual(row.affected.map(t => t.transactionId), ['T1', 'T2', 'T3']);
});

test('a different packet cannot be compared to a stale report', () => {
  const { ordinary, decoy } = examples();
  assert.throws(() => sensitivity(ordinary, review(decoy)), /does not match/);
  ordinary.evidence = [];
  assert.deepEqual(sensitivity(ordinary, review(ordinary)).rows, []);
});
