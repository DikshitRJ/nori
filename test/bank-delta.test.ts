import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePacket } from '../src/bank/parse.ts';
import { compareRevisions } from '../src/bank/delta.ts';

const sample = (name = 'ordinary') => parsePacket(
  readFileSync(new URL('../examples/bank/' + name + '.json', import.meta.url), 'utf8'));

test('case revisions reject scope mismatches without disclosing field values', () => {
  const original = sample();
  for (const edit of [
    { caseId: 'NONE' }, { recipientId: 'AC2' }, { recipientPersonId: 'P4' },
    { from: '2026-11-30' }, { to: '2026-12-16' },
  ]) {
    assert.throws(() => compareRevisions(original, { ...original, ...edit }), {
      name: 'RangeError', message: 'Incompatible revision scope at /' + Object.keys(edit)[0],
    });
  }
});

test('same-name correction transfers exact paise out of family without reducing the ledger', () => {
  const baseline = sample();
  const correction = sample('decoy');
  const check = structuredClone([baseline, correction]);
  const result = compareRevisions(baseline, correction);
  assert.deepEqual(result.change, { ledgerPaise: 0, familyPaise: -4000000, unattributedPaise: 4000000 });
  assert.equal(result.after.ledgerPaise, 16000000);
  assert.deepEqual([baseline, correction], check);
});
