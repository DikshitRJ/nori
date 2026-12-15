import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createBankStore, sha } from '../src/bank/store.ts';

const example = readFileSync(new URL('../examples/bank/decoy.json', import.meta.url), 'utf8');

// A separate connection lets us inject disk inconsistencies without exposing
// raw database access from the review desk.
function fixture(t: TestContext, now = Date.now) {
  const dir = mkdtempSync(join(tmpdir(), 'nori-fault-'));
  const path = join(dir, 'test.sqlite');
  const store = createBankStore(path, now);
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const handle = store.load(example);
  return { path, handle, store, db };
}

test('report amounts are checked against the original before preview', t => {
  const { db, handle, store } = fixture(t);
  const report = store.view(handle).report;
  report.ledgerPaise++;
  db.prepare('UPDATE packets SET report = ?').run(JSON.stringify(report));
  assert.throws(() => store.preview(handle, 'missing_owner'), /Report does not match/);
  assert.equal(db.prepare('SELECT * FROM proposals').get(), undefined);
});

test('a changed source must still be valid even if its digest was updated', t => {
  const { db, handle, store } = fixture(t);
  const source = '{"caseId":"invalid-record"}';
  db.prepare('UPDATE packets SET source = ?, digest = ?').run(source, sha(source));
  assert.throws(() => store.view(handle), /Stored packet is invalid/);
});
