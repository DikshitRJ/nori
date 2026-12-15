import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { createBankStore } from '../src/bank/store.ts';

function filename(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'nori-schema-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return join(dir, 'register.sqlite');
}

test('startup leaves unrelated files, partial schema and unknown versions alone', t => {
  for (const initial of [
    'CREATE TABLE user_records (item TEXT)',
    'CREATE TABLE packets (handle TEXT)',
    'PRAGMA user_version = 999',
    'PRAGMA application_id = 7',
  ]) {
    const path = filename(t);
    const db = new DatabaseSync(path);
    try {
      db.exec(initial);
      const read = () => ['SELECT * FROM sqlite_schema', 'PRAGMA user_version', 'PRAGMA application_id']
        .map(sql => db.prepare(sql).all());
      const before = read();
      assert.throws(() => createBankStore(path), /Unknown bank register/);
      assert.deepEqual(read(), before);
    } finally {
      db.close();
    }
  }
});

test('a current register with a missing table or orphaned filing fails closed', t => {
  for (const damage of [
    'DROP TABLE filings',
    "INSERT INTO filings VALUES ('unknown', 'unknown', '{}', '{}')",
  ]) {
    const path = filename(t);
    createBankStore(path).close();
    const db = new DatabaseSync(path);
    db.exec('PRAGMA foreign_keys = OFF');
    db.exec(damage);
    db.close();
    assert.throws(() => createBankStore(path), /bank register/);
  }
});
