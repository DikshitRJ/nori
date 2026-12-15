import test from 'node:test';
import assert from 'node:assert/strict';
import ordinary from '../examples/ordinary.json' with { type: 'json' };
import repeated from '../examples/repeated.json' with { type: 'json' };
import contested from '../examples/contested.json' with { type: 'json' };
import { reconcile } from '../src/engine.js';

test('frozen fixtures give the same evidence in reverse order', () => {
  for (const batch of [ordinary, repeated, contested]) {
    const copy = structuredClone(batch);
    const result = reconcile(batch);
    assert.deepEqual(batch, copy);
    copy.claims.reverse();
    copy.bank.reverse();
    assert.deepEqual(reconcile(copy), result);
    const verified = result.rows.filter(row => row.status === 'verified').flatMap(row => row.bankIds);
    assert.deepEqual([...verified, ...result.unassignedIds].sort(), ['S2', 'S3']);
    assert.equal(result.verifiedPaise + result.unassignedPaise, 80000);
  }
});

test('repeated registration never defeats a dispute from a different one', () => {
  const batch = structuredClone(contested);
  batch.claims.push({ ...batch.claims[0], id: 'C10' });
  const report = reconcile(batch);
  assert.deepEqual(report.rows.map(r => [r.id, r.status, r.bankIds]), [
    ['C1', 'contested', ['S2']], ['C10', 'duplicate', ['S2']],
    ['C2', 'conflict', ['S3']], ['C3', 'contested', ['S2']],
  ]);
  assert.equal(report.rows[2].deltaPaise, 5000);
  assert.equal(report.verifiedPaise, 0);
});

test('invalid evidence never produces partial success', () => {
  const batch = structuredClone(ordinary);
  batch.claims[1].paise = -1;
  assert.throws(() => reconcile(batch), /paise/);
});
