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

test('challenge families and calendar seeds remain disjoint from development even for combined issues', () => {
  const all = scenarios();
  const dev = all.filter(s => s.split === 'development');
  const challenge = all.filter(s => s.split === 'challenge');
  assert.ok(challenge.length);
  for (const { family, seed, packet, expected } of challenge) {
    assert.ok(!dev.some(s => s.family === family || s.seed === seed));
    assert.equal(expected.ledgerPaise, expected.familyPaise + expected.unattributedPaise);
    if (expected.partial) {
      assert.equal(expected.ledgerPaise, packet.credits[0].paise + packet.credits[1].paise);
      assert.deepEqual(expected.missingFlags, ['MISSING']);
      assert.deepEqual(expected.actions.map(a => a.id), ['conflicting_duplicate', 'missing_flag', 'scope']);
    }
  }
  assert.equal(challenge.filter(s => s.expected.actions.length >= 2).length, 18);
});

test('full-size packets exercise both 100-row limits and simultaneous maximum flag counts', () => {
  const all = scenarios();
  assert.equal(all.length, 60);
  assert.equal(new Set(all.map(s => s.family)).size, 10);
  const large = all.filter(s => s.packet.credits.length === 100);
  assert.equal(large.length, 6);
  assert.deepEqual(new Set(large.map(s => s.packet.flaggedIds.length)), new Set([50, 100]));
  for (const { packet, expected } of large) {
    assert.equal(packet.evidence.length, 100);
    assert.equal(expected.ledgerPaise, packet.credits.reduce((s, c) => s + c.paise, 0));
    assert.ok(Buffer.byteLength(JSON.stringify(packet)) < 131072);
    assert.equal(new Set(packet.credits.map(c => c.senderId)).size, 50);
  }
});
