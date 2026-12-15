import { test } from 'node:test';
import assert from 'node:assert/strict';
import { preflight } from '../src/bank/contract.ts';
import { cases } from '../eval/bank-cases.ts';

const source = cases()[0].source;
const ordinary = () => JSON.parse(source);
function errorFor(input: string) {
  const result = preflight(input);
  assert.equal(result.valid, false);
  return result.error;
}

test('preflight preserves the exact intake decisions for all public cases', () => {
  for (const c of cases()) {
    const result = preflight(c.source);
    assert.equal(result.valid, Boolean(c.expected), c.name);
    if (!result.valid) assert.notEqual(result.error.code, 'invalid_packet', c.name);
  }
});

test('field diagnostics point to a failing input without reproducing a label, prose or an unknown field', () => {
  const packet = ordinary();
  const marker = 'synthetic-do-not-echo';
  packet.credits[3].paise = marker;
  assert.deepEqual(errorFor(JSON.stringify(packet)), {
    code: 'invalid_paise', pointers: ['/credits/3/paise'],
  });
  for (const bad of [marker, JSON.stringify({ ...ordinary(), [marker]: marker }), '{"' + marker + '"']) {
    assert.doesNotMatch(JSON.stringify(errorFor(bad)), /synthetic-do-not-echo/);
  }
  assert.equal(errorFor(source.padEnd(131073)).code, 'file_limit');
  assert.deepEqual(errorFor('{\n"x": 1,\n"\\u0078": 2}'), {
    code: 'duplicate_field', pointers: [''], line: 3,
  });
});
