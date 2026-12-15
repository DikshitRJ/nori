import assert from 'node:assert/strict';
import test from 'node:test';
import { reconcile } from '../src/engine.js';

// Generate independent payments, including repeated amounts and leading zero references.
function payments(size) {
  const batch = { from: '2028-02-28', to: '2028-03-01', currency: 'INR', bank: [], claims: [] };
  for (let i = 0; i < size; i++) {
    const payment = {
      date: [batch.from, '2028-02-29', batch.to][i % 3],
      ref: String(i + 1).padStart(12, '0'),
      paise: [1, 999, 50000, 9_999_999_999][i % 4],
    };
    batch.claims.push({ ...payment, id: 'C' + i, registration: 'R' + i });
    batch.bank.push({ ...payment, id: 'B' + i, kind: 'CREDIT' });
  }
  return batch;
}

function* permutations(rows) {
  if (!rows.length) yield [];
  for (const [index, row] of rows.entries()) {
    for (const rest of permutations(rows.toSpliced(index, 1))) yield [row, ...rest];
  }
}

function checkAllocation(batch, result) {
  const credits = batch.bank.filter(row => row.kind === 'CREDIT');
  const assigned = result.rows.filter(row => row.status === 'verified');
  const used = assigned.flatMap(row => row.bankIds);
  // Comparing sorted lists (rather than sets) also catches a repeated allocation.
  assert.deepEqual([...used, ...result.unassignedIds].sort(), credits.map(row => row.id).sort());
  assert.deepEqual(result.rows.map(row => row.id), batch.claims.map(row => row.id).sort());
  for (const row of assigned) {
    assert.equal(row.bankIds.length, 1);
    const source = credits.find(item => item.id === row.bankIds[0]);
    const claim = batch.claims.find(item => item.id === row.id);
    assert.equal(source.ref, claim.ref);
    assert.equal(source.date, claim.date);
    assert.equal(source.paise, claim.paise);
  }
  const sum = rows => rows.reduce((total, item) => total + item.paise, 0);
  assert.equal(result.verifiedPaise, sum(assigned));
  assert.equal(result.unassignedPaise, sum(credits.filter(row => result.unassignedIds.includes(row.id))));
  assert.equal(result.verifiedPaise + result.unassignedPaise, sum(credits));
}

test('all 576 independent claim and bank orders preserve the full report', () => {
  const batch = payments(3);
  batch.claims.push({ ...batch.claims[0], id: 'A' });
  batch.bank.push({ ...batch.bank[1], kind: 'REVERSAL', id: 'B10' });
  const expected = reconcile(batch);
  assert.deepEqual(expected.rows.map(row => row.status), ['verified', 'duplicate', 'reversed', 'verified']);
  checkAllocation(batch, expected);
  let checked = 0;
  for (const claims of permutations(batch.claims)) {
    for (const bank of permutations(batch.bank)) {
      assert.deepEqual(reconcile({ ...batch, claims, bank }), expected);
      checked++;
    }
  }
  assert.equal(checked, 576);
});

test('introducing a competing registration withdraws exactly one credit at every batch size', () => {
  for (let size = 1; size < 30; size++) {
    const batch = payments(size);
    const original = reconcile(batch);
    assert.equal(original.unassignedPaise, 0);
    for (const target of batch.claims) {
      // Even a conflicting amount must hold both claimants until someone resolves it.
      const rival = { ...target, id: 'Rival', registration: 'Another', paise: target.paise + 1 };
      const changed = { ...batch, claims: [rival, ...batch.claims] };
      const result = reconcile(changed);
      checkAllocation(changed, result);
      assert.equal(result.verifiedPaise, original.verifiedPaise - target.paise);
      assert.equal(result.unassignedPaise, target.paise);
      assert.deepEqual(result.rows.filter(row => row.status === 'contested').map(row => row.id),
        [target.id, rival.id]);
      assert.deepEqual(result.rows.filter(row => row.status === 'verified'),
        original.rows.filter(row => row.id !== target.id));
    }
  }
});

test('credit collisions and reversals conserve gross credits across every four-way combination', () => {
  // Each payment independently has zero, one, two, or one reversed credit.
  for (let pattern = 0; pattern < 4 ** 4; pattern++) {
    const batch = payments(4);
    const expected = [];
    batch.bank = batch.bank.flatMap((row, i) => {
      const state = Math.floor(pattern / 4 ** i) % 4;
      expected.push(['not_found', 'verified', 'ambiguous', 'reversed'][state]);
      if (state === 0) return [];
      if (state === 1) return [row];
      const kind = state === 2 ? 'CREDIT' : 'REVERSAL';
      return [{ ...row, id: 'Extra' + i, kind }, row];
    });
    const result = reconcile(batch);
    assert.deepEqual(result.rows.map(row => row.status), expected);
    checkAllocation(batch, result);
  }
});
