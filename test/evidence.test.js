import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { parseSource } from '../src/vendor/source-map.js';
import { indexBatch } from '../src/evidence.js';
import { createRegister } from '../src/register.js';

const ordinary = readFileSync(new URL('../examples/ordinary.json', import.meta.url), 'utf8');

test('raw source, including Windows newlines, survives inspection and receipt', () => {
  const text = ordinary.replaceAll('\n', '\r\n').replace('50000', '50001');
  const store = createRegister();
  const caseId = store.loadSource(text);
  const { digest, locations, grossPaise } = store.evidence(caseId);
  assert.equal(grossPaise, 80000);
  assert.equal(digest, createHash('sha256').update(text).digest('hex'));
  assert.notEqual(digest, indexBatch(ordinary).evidence.digest);
  for (const { path, fields } of locations) {
    const row = path.split('/').slice(1).reduce((v, key) => v[key], JSON.parse(text));
    for (const [key, field] of Object.entries(fields)) {
      const { start, end, line, column } = field;
      assert.deepEqual(JSON.parse(text.slice(start, end)), row[key]);
      assert.equal(text.split('\r\n')[line - 1].slice(column - 1, column - 1 + end - start), text.slice(start, end));
    }
  }
  const { proposalId } = store.call('preview_register', { caseId });
  const receipt = store.call('apply_register', { caseId, proposalId });
  assert.equal(receipt.digest, digest);
  assert.deepEqual(receipt.registrationIds, ['R2']);
});

test('duplicate decoded keys and amounts rounded by the native parser are rejected', () => {
  assert.throws(() => indexBatch(ordinary.replace('50000', '50000,"pa\\u0069se":50001')), /Duplicate/);
  assert.throws(() => indexBatch(ordinary.replace('50000', '50000.0000000000001')), /integer digits/);
  assert.throws(() => indexBatch(ordinary.replace('50000', '5e4')), /integer digits/);
  assert.throws(() => parseSource('[[[[[[]]]]]]'), /nesting|Nested/);
});

test('escaped paths and tabs keep literal offsets on a one-line file', () => {
  const source = '{"a/b~":\t["a\\\"b",null,-1]}';
  const { pointers } = parseSource(source);
  const item = pointers['/a~1b~0/0'];
  assert.equal(item.value.pos, item.value.column);
  assert.equal(JSON.parse(source.slice(item.value.pos, item.valueEnd.pos)), 'a"b');
});
