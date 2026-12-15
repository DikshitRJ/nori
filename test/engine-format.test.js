import test from 'node:test';
import assert from 'node:assert/strict';
import sample from '../examples/ordinary.json' with { type: 'json' };
import { validate } from '../src/engine.js';

test('closed shape rejects unknown fields and missing values', () => {
  for (const bad of [null, [], 7, {}, { ...sample, claims: [] }, { ...sample, currency: 'USD' }]) {
    assert.ok(validate(bad).length);
  }
  for (const key of ['claims', 'bank']) {
    for (const field of Object.keys(sample[key][0])) {
      const batch = structuredClone(sample);
      delete batch[key][0][field];
      assert.ok(validate(batch).length, field);
    }
    const extra = structuredClone(sample);
    extra[key][0].note = 'comment';
    assert.ok(validate(extra).length);
  }
});

test('strict text references, integer money and bounded identifiers', () => {
  const batch = structuredClone(sample);
  for (const [field, invalid] of Object.entries({
    id: ['', 'no spaces', 'x'.repeat(33), 'X\n'],
    ref: [100000000001, '1234567890', ' 100000000001', ''],
    paise: [0, 0.1, '123', -12, 10_000_000_001],
  })) {
    for (const value of invalid) {
      batch.claims[0] = { ...sample.claims[0], [field]: value };
      assert.ok(validate(batch).length);
    }
  }
  batch.claims[0] = { ...sample.claims[0], ref: null, paise: 10_000_000_000 };
  assert.deepEqual(validate(batch), []);
  batch.bank[0].ref = null;
  assert.ok(validate(batch).length);
});

test('valid days are checked as calendar dates and coverage is inclusive', () => {
  assert.deepEqual(validate({ ...sample, from: '2024-02-29' }), []);
  for (const from of ['2026-02-29', '2026-2-01', '0000-01-01', '2026-12-16']) {
    assert.ok(validate({ ...sample, from }).length);
  }
  const batch = structuredClone(sample);
  batch.claims[0].date = '2026-12-14';
  assert.deepEqual(validate(batch), []);
  batch.bank[0].date = '2026-12-14';
  assert.ok(validate(batch).length);
});

test('row identifiers are global and a registration describes one payment', () => {
  const batch = structuredClone(sample);
  batch.bank[0].id = batch.claims[1].id;
  assert.ok(validate(batch).length);
  batch.bank[0].id = 'X';
  batch.claims[1].registration = batch.claims[0].registration;
  assert.ok(validate(batch).length);
});
