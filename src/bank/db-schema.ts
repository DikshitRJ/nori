import type { DatabaseSync } from 'node:sqlite';

// File marker 'NORI'. Never claim a populated, unrecognized SQLite file.
const applicationId = 0x4e4f5249;
const version = 1;
const tables = [
  `CREATE TABLE packets (
    handle TEXT PRIMARY KEY, digest TEXT NOT NULL, source TEXT NOT NULL, report TEXT NOT NULL
  ) STRICT`,
  `CREATE TABLE proposals (
    handle TEXT PRIMARY KEY REFERENCES packets, preview TEXT NOT NULL,
    denied INTEGER NOT NULL DEFAULT 0
  ) STRICT`,
  `CREATE TABLE filings (
    handle TEXT PRIMARY KEY REFERENCES proposals, proposal TEXT UNIQUE NOT NULL,
    report TEXT NOT NULL, receipt TEXT NOT NULL
  ) STRICT`,
];

function checkSchema(db: DatabaseSync, expected: string[]) {
  const entries = db.prepare("SELECT sql FROM sqlite_schema WHERE name NOT GLOB 'sqlite_*'").all();
  // Published layouts have fixed declarations. Reject unknown indexes, views
  // and triggers in the register, including partial or renamed tables.
  const normalize = (sql: string) => sql.replace(/\s/g, '');
  const known = new Set(expected.map(normalize));
  if (entries.length !== known.size || entries.some(row => !known.has(normalize(String(row.sql))))) {
    throw new Error('Unknown bank register schema.');
  }
  if (db.prepare('PRAGMA foreign_key_check').get()) throw new Error('Orphaned bank register rows.');
}

// Called in a single immediate transaction, including initial schema creation.
export function initialize(db: DatabaseSync) {
  const marker = db.prepare('PRAGMA application_id').get()?.application_id;
  const current = db.prepare('PRAGMA user_version').get()?.user_version;
  if (marker === applicationId && current === version) {
    checkSchema(db, tables);
    return;
  }
  if (marker !== 0 || current !== 0) throw new Error('Unknown bank register version.');
  if (!db.prepare('SELECT name FROM sqlite_schema LIMIT 1').get()) {
    for (const sql of tables) db.exec(sql);
  }
  checkSchema(db, tables);
  db.exec('PRAGMA application_id = ' + applicationId);
  db.exec('PRAGMA user_version = ' + version);
}
