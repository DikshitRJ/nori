import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios } from '../eval/bank-benchmark-data.ts';

test('development inputs have independent, deterministic answer keys across dates and flag mixes', () => {
  const samples = scenarios().filter(s => s.split === 'development');
  assert.equal(samples.length, 30);
  assert.equal(new Set(samples.map(s => JSON.stringify(s.packet))).size, 30);
  assert.equal(new Set(samples.map(s => s.packet.from)).size, 6);
  assert.equal(new Set(samples.map(s => s.packet.flaggedIds.join())).size, 2);
  assert.deepEqual(samples, scenarios().filter(s => s.split === 'development'));
  for (const { packet, expected } of samples) {
    assert.equal(expected.ledgerPaise, packet.credits.slice(0, 3).reduce((n, t) => n + t.paise, 0));
    const frozen = structuredClone(expected);
    packet.credits[0].paise = 1;
    packet.flaggedIds.pop();
    packet.evidence[0].to = packet.from;
    assert.deepEqual(expected, frozen);
    assert.equal('expected' in packet, false);
  }
});
