import { statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { checkCurrentSchema } from '../src/bank/db-schema.ts';
import { verifiedCase } from '../src/bank/store.ts';

// Read one committed view of an existing file. No server, migrations, session
// credentials, model calls or writing connection are needed.
export function checkRegister(path: string) {
  if (!statSync(path).isFile()) throw new Error('Expected a register file.');
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    db.exec('PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; BEGIN');
    checkCurrentSchema(db);
    const result = db.prepare('PRAGMA integrity_check').all();
    if (result.length !== 1 || result[0].integrity_check !== 'ok') throw new Error('SQLite integrity check failed.');
    const counts = { cases: 0, events: 0, loaded: 0, pending: 0, denied: 0, documented: 0, unresolved: 0 };
    for (const { handle } of db.prepare('SELECT handle FROM packets').iterate()) {
      const { snapshot, entries } = verifiedCase(db, String(handle));
      counts.cases++;
      counts.events += entries.length;
      counts[snapshot.preview ? snapshot.receipt.status : 'loaded']++;
    }
    db.exec('COMMIT');
    return counts;
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  if (process.argv.length !== 3) {
    process.stderr.write('Usage: node eval/bank-db-check.ts <register.sqlite>\n');
    process.exitCode = 2;
  } else {
    try {
      console.log(JSON.stringify({ ok: true, ...checkRegister(process.argv[2]) }));
    } catch {
      // Filenames, case data and database errors must stay out of logs.
      console.log(JSON.stringify({ ok: false }));
      process.exitCode = 1;
    }
  }
}
