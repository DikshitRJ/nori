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
  assert.deepEqual(store.call('inspect_batch', { caseId }), { caseId, ...sample() });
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
