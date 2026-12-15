import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePacket } from '../src/bank/parse.ts';
import { cases } from '../eval/bank-cases.ts';

const schema = JSON.parse(readFileSync(new URL('../docs/bank-packet.schema.json', import.meta.url), 'utf8'));
const definitions = schema.definitions;

test('the portable schema has only local references and every defined record is closed', () => {
  JSON.stringify(schema, (key, value) => {
    if (key === '$ref') {
      assert.match(value, /^#\/definitions\/[a-z]+$/);
      assert.ok(Object.hasOwn(definitions, value.split('/').at(-1)));
    }
    if (value?.type === 'object') {
      assert.equal(value.additionalProperties, false);
      for (const field of value.required) assert.ok(Object.hasOwn(value.properties, field));
    }
    return value;
  });
});

test('all public positive fixtures use described fields and the runtime enforces every required property', () => {
  const visited = new Set<string>();
  for (const c of cases().filter(c => c.expected)) {
    const packet = parsePacket(c.source);
    const records = [
      { key: 'packet', row: packet, contract: schema },
      ...packet.credits.map(row => ({ key: 'credit', row, contract: definitions.credit })),
      ...packet.evidence.map(row => ({ key: row.type, row, contract: definitions[row.type] })),
    ];
    for (const { key, row, contract } of records) {
      for (const field of Object.keys(row)) assert.ok(Object.hasOwn(contract.properties, field));
      if (visited.has(key)) continue;
      visited.add(key);
      for (const field of contract.required) {
        const original = Reflect.get(row, field);
        assert.ok(Object.hasOwn(row, field));
        Reflect.deleteProperty(row, field);
        assert.throws(() => parsePacket(JSON.stringify(packet)), TypeError);
        Reflect.set(row, field, original);
      }
      Reflect.set(row, 'unknown', true);
      assert.throws(() => parsePacket(JSON.stringify(packet)), /Unexpected field/);
      Reflect.deleteProperty(row, 'unknown');
    }
  }
  assert.deepEqual([...visited].sort(), ['assertion', 'credit', 'ownership', 'packet', 'relationship']);
});
