import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRegister } from '../src/register.js';

function sample(file = 'ordinary') {
  return JSON.parse(readFileSync(new URL('../examples/' + file + '.json', import.meta.url), 'utf8'));
}

test('source and returned batches are detached, even for identical uploads', () => {
  const store = createRegister();
  const batch = sample();
  const caseId = store.load(batch);
  assert.notEqual(store.load(batch), caseId);
  batch.claims[0].paise = 7;
  store.call('inspect_batch', { caseId }).claims[0].paise = 9;
  const { digest, ...snapshot } = store.call('inspect_batch', { caseId });
  assert.deepEqual(snapshot, { caseId, ...sample() });
  assert.match(digest, /^[a-f0-9]{64}$/);
  assert.equal(store.call('preview_register', { caseId }).digest, digest);
  assert.notEqual(store.call('inspect_batch', { caseId: store.load(batch) }).digest, digest);
  assert.equal(store.call('read_receipt', { caseId }).applied, false);
});

test('invalid uploads fail before allocation and expired slots are recycled', () => {
  let clock = 0;
  const store = createRegister({ now: () => clock, caseTtlMs: 100, maxCases: 1 });
  assert.throws(() => store.load({}));
  const caseId = store.load(sample());
  assert.throws(() => store.load(sample()), /capacity/);
  clock = 100;
  assert.throws(() => store.call('read_receipt', { caseId }), /expired/);
  assert.notEqual(store.load(sample()), caseId);
});

test('held claims retain evidence but cannot generate a write', () => {
  const store = createRegister();
  const caseId = store.load(sample('contested'));
  const review = store.call('inspect_conflicts', { caseId });
  assert.equal(review.rows.length, 3);
  assert.deepEqual(review.bank, sample('contested').bank);
  assert.equal(store.call('preview_register', { caseId }).proposalId, null);
  assert.throws(() => store.call('apply_register', { caseId, proposalId: 'made-up' }));
  assert.deepEqual(store.call('read_receipt', { caseId }).registrationIds, []);
});

test('a preview cannot cross cases, include a duplicate or authorize a modified amount', () => {
  const store = createRegister();
  const caseId = store.load(sample('repeated'));
  const other = store.load(sample('ordinary'));
  const preview = store.call('preview_register', { caseId });
  assert.equal(preview.changes.length, 2);
  assert.equal(store.call('read_receipt', { caseId }).applied, false);
  const { proposalId } = preview;
  preview.changes[0].paise = 7;
  assert.throws(() => store.call('apply_register', { caseId: other, proposalId }));
  const receipt = store.call('apply_register', { caseId, proposalId });
  assert.equal(receipt.digest, preview.digest);
  assert.equal(receipt.verifiedPaise, 80_000);
  assert.equal(receipt.changes[0].paise, 50_000);
  assert.deepEqual(receipt.registrationIds, ['R1', 'R2']);
  assert.equal(store.call('read_receipt', { caseId: other }).applied, false);
});

test('the preview window is fixed, the replacement supersedes it, and a retry is a read', () => {
  let clock = 1;
  const store = createRegister({ now: () => clock, proposalTtlMs: 100 });
  const caseId = store.load(sample());
  const first = store.call('preview_register', { caseId });
  clock = 100;
  assert.deepEqual(store.call('preview_register', { caseId }), first);
  const stale = { caseId, proposalId: first.proposalId };
  clock = 101;
  assert.throws(() => store.call('apply_register', stale), /expired/i);
  const next = store.call('preview_register', { caseId });
  assert.notEqual(next.proposalId, first.proposalId);
  assert.throws(() => store.call('apply_register', stale));
  const key = { caseId, proposalId: next.proposalId };
  const receipt = store.call('apply_register', key);
  clock = 210;
  assert.deepEqual(store.call('apply_register', key), receipt);
  assert.deepEqual(store.call('read_receipt', { caseId }), receipt);
  assert.equal(store.call('preview_register', { caseId }).proposalId, null);
  assert.equal(receipt.version, 1);
});
