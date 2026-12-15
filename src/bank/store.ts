import { createHash, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { ToolError } from '../tools.js';
import { parsePacket } from './parse.ts';
import { review } from './engine.ts';
import type { Packet, Report, Action } from './types.ts';

type Preview = {
  proposalId: string; status: 'documented' | 'unresolved'; digest: string;
  reportDigest: string; action: Action; expiresAt: string;
};
type Receipt = {
  applied: false; status: 'pending' | 'denied';
  proposalId?: never; receiptId?: never; reportId?: never;
} | {
  applied: true; status: Preview['status']; proposalId: string; reportId: string;
  receiptId: string; digest: string; reportDigest: string;
};
export type Snapshot = {
  handle: string; digest: string; packet: Packet; report: Report;
  preview: Preview | null; receipt: Receipt;
};

export const sha = (text: string) => createHash('sha256').update(text).digest('hex');
const content = (s: Snapshot, action: Action, status: Preview['status']) => JSON.stringify({
  digest: s.digest, caseId: s.packet.caseId, status, report: s.report, action,
  fundsOrigin: 'unverified', alertDisposition: 'open',
});

// Snapshots and proposals are private staging data. Only the filings table
// represents a consequential change to the mock register.
export function createBankStore(path = ':memory:', now = Date.now) {
  const db = new DatabaseSync(path);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 3000;
    CREATE TABLE IF NOT EXISTS packets (
      handle TEXT PRIMARY KEY, digest TEXT NOT NULL, source TEXT NOT NULL, report TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS proposals (
      handle TEXT PRIMARY KEY REFERENCES packets, preview TEXT NOT NULL,
      denied INTEGER NOT NULL DEFAULT 0
    ) STRICT;
    CREATE TABLE IF NOT EXISTS filings (
      handle TEXT PRIMARY KEY REFERENCES proposals, proposal TEXT UNIQUE NOT NULL,
      report TEXT NOT NULL, receipt TEXT NOT NULL
    ) STRICT;
  `);

  function atomic<T>(fn: () => T): T {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
  }

  function load(source: string) {
    const report = review(parsePacket(source));
    const handle = randomUUID();
    db.prepare('INSERT INTO packets VALUES (?, ?, ?, ?)').run(handle, sha(source), source, JSON.stringify(report));
    return handle;
  }

  function view(handle: string): Snapshot {
    const row = db.prepare(`SELECT p.*, q.preview, q.denied, f.receipt, f.report AS filed
      FROM packets p LEFT JOIN proposals q USING(handle)
      LEFT JOIN filings f USING(handle) WHERE handle = ?`).get(handle);
    if (!row) throw new ToolError('Unknown bank case.');
    if (sha(String(row.source)) !== row.digest) throw new ToolError('Case digest mismatch.');
    // Rebuild from the validated original rather than trusting stored totals
    // or recommendations when the reviewer next opens an unfiled case.
    let packet: Packet;
    try {
      packet = parsePacket(String(row.source));
    } catch {
      throw new ToolError('Stored packet is invalid.');
    }
    const report = review(packet);
    if (JSON.stringify(report) !== row.report) throw new ToolError('Report does not match the input evidence.');
    const receipt: Receipt = row.receipt ? JSON.parse(String(row.receipt))
      : { applied: false, status: row.denied ? 'denied' : 'pending' };
    const snapshot: Snapshot = {
      handle, digest: String(row.digest), packet, report, preview: row.preview ? JSON.parse(String(row.preview)) : null,
      receipt,
    };
    const p = snapshot.preview;
    if (p && (p.digest !== snapshot.digest || p.reportDigest !== sha(content(snapshot, p.action, p.status)))) {
      throw new ToolError('Preview no longer matches the packet.');
    }
    if (receipt.applied && (!p || receipt.proposalId !== p.proposalId || receipt.digest !== p.digest ||
        receipt.status !== p.status || receipt.reportDigest !== p.reportDigest || sha(String(row.filed)) !== p.reportDigest)) {
      throw new ToolError('Filing unconfirmed. Check stored report and receipt.');
    }
    return snapshot;
  }

  function preview(handle: string, actionId: string): Preview {
    return atomic(() => {
      const s = view(handle);
      const action = s.report.actions.find(a => a.id === actionId);
      if (!action) throw new ToolError('Select a follow-up returned by inspect_evidence.');
      if (s.preview) {
        if (s.preview.action.id !== actionId) throw new ToolError('A different follow-up is already bound.');
        return s.preview;
      }
      const status = action.id === 'review' ? 'documented' : 'unresolved';
      const proposal: Preview = {
        proposalId: randomUUID(), digest: s.digest, action, status,
        reportDigest: sha(content(s, action, status)), expiresAt: new Date(now() + 600000).toISOString(),
      };
      db.prepare('INSERT INTO proposals (handle, preview) VALUES (?, ?)').run(handle, JSON.stringify(proposal));
      return proposal;
    });
  }

  function decide(handle: string, proposalId: string, approve: boolean): Receipt {
    return atomic(() => {
      const s = view(handle);
      const p = s.preview;
      if (!p || p.proposalId !== proposalId) throw new ToolError('Proposal does not belong to this case.');
      if (s.receipt.status !== 'pending') {
        if (approve !== s.receipt.applied) throw new ToolError('Decision is final.');
        return s.receipt;
      }
      if (!approve) {
        db.prepare('UPDATE proposals SET denied = 1 WHERE handle = ?').run(handle);
      } else {
        if (now() >= Date.parse(p.expiresAt)) throw new ToolError('Preview expired. No report filed.');
        const receipt: Receipt = {
          applied: true, proposalId, digest: p.digest, reportDigest: p.reportDigest, status: p.status,
          receiptId: randomUUID(), reportId: randomUUID(),
        };
        db.prepare('INSERT INTO filings VALUES (?, ?, ?, ?)').run(
          handle, proposalId, content(s, p.action, p.status), JSON.stringify(receipt));
      }
      return view(handle).receipt;
    });
  }

  return {
    load, view, preview,
    submit: (handle: string, proposalId: string) => decide(handle, proposalId, true),
    deny: (handle: string, proposalId: string) => decide(handle, proposalId, false),
    close: () => db.close(),
  };
}
export type BankStore = ReturnType<typeof createBankStore>;
