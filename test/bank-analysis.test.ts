import assert from 'node:assert/strict';
import test from 'node:test';
import { analyze } from '../src/bank/analysis.ts';
import { review } from '../src/bank/engine.ts';
import { parsePacket } from '../src/bank/parse.ts';
import type { Packet } from '../src/bank/types.ts';

const span = { from: '2026-02-01', to: '2026-02-28' };
const c1 = { rowId: 'C1', transactionId: 'T1', date: span.from, senderId: 'S', recipientId: 'A', paise: 101 };
const c2 = { ...c1, rowId: 'C2', transactionId: 'T2', date: span.to, senderId: 'B', paise: 9 };
const owner = { ...span, type: 'ownership' as const, rowId: 'O', senderId: 'S', personId: 'P' };
const link = { ...span, type: 'relationship' as const, rowId: 'R', personId: 'P', recipientPersonId: 'D', role: 'parent' as const };
const assertion = { ...span, type: 'assertion' as const, rowId: 'Z', senderId: 'B', claim: 'A family transfer' };
const sample: Packet = {
  ...span, caseId: 'CASE', recipientId: 'A', recipientPersonId: 'D', alertReason: 'Test ledger',
  flaggedIds: ['T1'], credits: [c1, c2], evidence: [owner, link, assertion],
};
function run(changes: Partial<Packet> = {}) {
  const packet = parsePacket(JSON.stringify({ ...sample, ...changes }));
  return analyze(packet, review(packet));
}

test('flagged and contextual amounts use counted transfers and dated links only', () => {
  const a = run({ credits: [c1, { ...c1, rowId: 'C3' }, c2] });
  assert.deepEqual(a.flagged, { count: 1, ledgerPaise: 101, familyPaise: 101,
    unattributedPaise: 0, sources: ['C1', 'C3', 'O', 'R'] });
  assert.deepEqual(a.unflagged, { count: 1, ledgerPaise: 9, familyPaise: 0,
    unattributedPaise: 9, sources: ['C2'] });
  assert.equal(run({ flaggedIds: ['T3'] }).unflagged.ledgerPaise, 110);
});

test('a mismatch in any control total blocks the derived view', () => {
  const report = review(sample);
  for (const key of ['ledgerPaise', 'familyPaise', 'unattributedPaise'] as const) {
    assert.throws(() => analyze(sample, { ...report, [key]: report[key] + 1 }), /reconcile/);
  }
});
