import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBankStore, sha } from '../src/bank/store.ts';
import { filing } from '../src/bank/filing.ts';
import { verifyFiling } from '../src/bank/verify.ts';

function example(name: string) {
  const source = readFileSync(new URL('../examples/bank/' + name + '.json', import.meta.url), 'utf8');
  const db = createBankStore();
  try {
    const h = db.load(source);
    const p = db.preview(h, db.view(h).report.actions[0].id);
    db.submit(h, p.proposalId);
    return { source, artifact: JSON.stringify(filing(db.view(h), false)) };
  } finally { db.close(); }
}

test('replay checks exact exported contents, full source bytes and external file anchor', () => {
  for (const sample of ['ordinary', 'decoy', 'conflict']) {
    const { source, artifact } = example(sample);
    const result = verifyFiling(source, artifact, sha(artifact));
    assert.equal(result.status, sample === 'ordinary' ? 'documented' : 'unresolved');
    assert.equal(result.mode, 'rehearsal');
    assert.ok(result.anchored);
    assert.throws(() => verifyFiling(source + ' ', artifact), /packet digest/);
    assert.throws(() => verifyFiling(source, artifact, sha(source)), /hash/);
    assert.throws(() => verifyFiling(source, artifact.replace('{', '{"unit":"rupees",')), /recomputed/);
  }
});

test('a recomputed report hash cannot legitimize a changed amount or evidence path', () => {
  const { source, artifact } = example('decoy');
  const data = JSON.parse(artifact);
  data.content.report.transfers[3].ownerIds.push('O1');
  data.content.report.familyPaise += 1;
  data.receipt.reportDigest = sha(JSON.stringify(data.content));
  assert.throws(() => verifyFiling(source, JSON.stringify(data)), /recomputed/);
  data.content.action.id = 'review';
  assert.throws(() => verifyFiling(source, JSON.stringify(data)), /follow-up/);
});
