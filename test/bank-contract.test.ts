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
    code: 'invalid_paise', pointers: ['/credits/3/paise'], line: 1, column: JSON.stringify(packet).indexOf('"' + marker) + 1,
  });
  for (const bad of [marker, JSON.stringify({ ...ordinary(), [marker]: marker }), '{"' + marker + '"']) {
    assert.doesNotMatch(JSON.stringify(errorFor(bad)), /synthetic-do-not-echo/);
  }
  assert.equal(errorFor(source.padEnd(131073)).code, 'file_limit');
  assert.deepEqual(errorFor('{\n"x": 1,\n"\\u0078": 2}'), {
    code: 'duplicate_field', pointers: [''], line: 3,
  });
});

test('locations resolve a bad value under CRLF and anchor missing keys to the containing record', () => {
  const packet = ordinary();
  packet.evidence[0].from = '2026-02-29';
  const text = JSON.stringify(packet, null, 2).replaceAll('\n', '\r\n');
  const problem = errorFor(text);
  assert.equal(problem.code, 'invalid_day');
  assert.deepEqual(problem.pointers, ['/evidence/0/from']);
  assert.equal(text.split('\r\n')[problem.line! - 1].slice(problem.column! - 1, problem.column! + 11), '"2026-02-29"');
  delete packet.evidence[0].from;
  const missing = errorFor(JSON.stringify(packet));
  assert.equal(missing.code, 'missing_field');
  assert.equal(missing.column, JSON.stringify(packet).indexOf('"evidence":[{') + '"evidence":['.length + 1);
});

test('duplicate diagnostics cite the second occurrence and the original in the correct namespace', () => {
  const packet = ordinary();
  packet.evidence[1].rowId = packet.credits[1].rowId;
  const repeated = errorFor(JSON.stringify(packet));
  assert.equal(repeated.code, 'duplicate_id');
  assert.deepEqual(repeated.pointers, ['/evidence/1/rowId', '/credits/1/rowId']);
  packet.flaggedIds.push(packet.flaggedIds[2]);
  assert.deepEqual(errorFor(JSON.stringify(packet)).pointers, ['/flaggedIds/4', '/flaggedIds/2']);
  const bad = ordinary();
  bad.credits[2].rowId = bad.credits[0].rowId;
  bad.evidence = null;
  assert.deepEqual(errorFor(JSON.stringify(bad)).pointers, ['/credits/2/rowId', '/credits/0/rowId']);
});
