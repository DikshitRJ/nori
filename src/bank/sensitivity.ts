import { isDeepStrictEqual } from 'node:util';
import { review } from './engine.ts';
import type { Evidence, Packet, Report, Transfer, Verdict } from './types.ts';

type Effect = 'verdict_change' | 'redundant_support' | 'assertion_only' | 'unused';

function conflict(verdict: Verdict) {
  return verdict === 'owner_conflict' || verdict === 'relationship_conflict';
}

function compareBooking(before: Transfer, after: Transfer, newlyConsidered: Set<string>) {
  if (!after || before.transactionId !== after.transactionId || before.senderId !== after.senderId ||
      before.paise !== after.paise || before.date !== after.date || before.flagged !== after.flagged ||
      !isDeepStrictEqual(before.creditIds, after.creditIds)) {
    throw new Error('Evidence replay changed the booked ledger.');
  }
  if (before.verdict === after.verdict) return [];
  // An ownership conflict stops the original relationship check. The
  // alternate path may consult records that the original never reached.
  for (const id of after.relationshipIds) {
    if (!before.relationshipIds.includes(id)) newlyConsidered.add(id);
  }
  return [{
    transactionId: before.transactionId, from: before.verdict, to: after.verdict,
    paise: before.paise, creditIds: [...before.creditIds],
  }];
}

// Equal active links have the same coverage and the same factual fields.
// A duplicate's omission leaves another copy regardless of the booking date.
function linkKey(row: Evidence) {
  if (row.type === 'assertion') return null;
  return JSON.stringify(row.type === 'ownership'
    ? [row.type, row.from, row.to, row.senderId, row.personId]
    : [row.type, row.from, row.to, row.personId, row.recipientPersonId, row.role]);
}

function citedCounts(report: Report) {
  const counts = new Map<string, number>();
  for (const t of report.transfers) {
    for (const id of [...t.ownerIds, ...t.relationshipIds, ...t.assertionIds]) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return counts;
}

// Omit exactly one evidence item at a time, starting each replay from the
// original packet. The filed report and any outstanding preview stay intact.
export function sensitivity(packet: Packet, report: Report) {
  if (!isDeepStrictEqual(review(packet), report)) throw new Error('Original review does not match this case.');
  const { ledgerPaise, familyPaise, partial } = report;
  const counts: Record<Effect, number> = { verdict_change: 0, redundant_support: 0, assertion_only: 0, unused: 0 };
  const references = citedCounts(report);
  const equivalent = Map.groupBy(packet.evidence, linkKey);
  const rows = packet.evidence.map(row => {
    const { rowId, type } = row;
    const supportCount = references.get(rowId) ?? 0;
    // Skip the full ledger replay only for provably neutral omissions.
    if (!supportCount || type === 'assertion' || equivalent.get(linkKey(row))!.length > 1) {
      const effect: Effect = !supportCount ? 'unused' : type === 'assertion' ? 'assertion_only' : 'redundant_support';
      counts[effect]++;
      return { rowId, type, effect, supportCount, affected: [], conflictsRemoved: [], revealedEvidenceIds: [],
        gainedFamilyPaise: 0, lostFamilyPaise: 0, deltaFamilyPaise: 0 };
    }
    const alternate = review({ ...packet, evidence: packet.evidence.filter(e => e.rowId !== rowId) });
    if (alternate.ledgerPaise !== ledgerPaise || alternate.partial !== partial ||
        alternate.transfers.length !== report.transfers.length) throw new Error('Evidence replay changed ledger coverage.');
    const newlyConsidered = new Set<string>();
    const affected = report.transfers.flatMap((t, i) => compareBooking(t, alternate.transfers[i], newlyConsidered));
    const revealedEvidenceIds = [...newlyConsidered].sort();
    const effect: Effect = affected.length ? 'verdict_change' : 'redundant_support';
    counts[effect]++;
    const conflictsRemoved = affected.filter(t => conflict(t.from) && !conflict(t.to)).map(t => t.transactionId);
    // A single document may support one day and conflict on another. An
    // unchanged net amount can conceal two offsetting classification changes.
    const lostFamilyPaise = affected.reduce((n, t) => n + (t.from === 'family' ? t.paise : 0), 0);
    const gainedFamilyPaise = affected.reduce((n, t) => n + (t.to === 'family' ? t.paise : 0), 0);
    const deltaFamilyPaise = alternate.familyPaise - familyPaise;
    if (gainedFamilyPaise - lostFamilyPaise !== deltaFamilyPaise ||
        report.unattributedPaise - alternate.unattributedPaise !== deltaFamilyPaise) {
      throw new Error('Evidence replay does not reconcile to the changed bookings.');
    }
    return { rowId, type, effect, supportCount, affected, conflictsRemoved, revealedEvidenceIds,
      gainedFamilyPaise, lostFamilyPaise, deltaFamilyPaise };
  });
  rows.sort((a, b) => a.rowId < b.rowId ? -1 : a.rowId > b.rowId ? 1 : 0);
  return { ledgerPaise, familyPaise, partial, rows, counts };
}
