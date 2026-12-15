import type { Packet, Report, Transfer } from './types.ts';

const unique = (values: string[]) => [...new Set(values)].sort();

function references(rows: Transfer[]) {
  // A customer assertion can be inspected in the original report, but cannot
  // substantiate a documented relationship or an attributed amount.
  return unique(rows.flatMap(t => [...t.creditIds, ...t.ownerIds, ...t.relationshipIds]));
}

function totals(rows: Transfer[]) {
  let ledgerPaise = 0;
  let familyPaise = 0;
  for (const row of rows) {
    ledgerPaise += row.paise;
    if (row.verdict === 'family') familyPaise += row.paise;
  }
  return {
    count: rows.length, ledgerPaise, familyPaise, unattributedPaise: ledgerPaise - familyPaise,
    sources: references(rows),
  };
}

// Analytics project the validated case report. They never reclassify a transfer.
export function analyze(packet: Packet, report: Report) {
  const { transfers } = report;
  const flagged = totals(transfers.filter(t => t.flagged));
  const unflagged = totals(transfers.filter(t => !t.flagged));
  for (const key of ['ledgerPaise', 'familyPaise', 'unattributedPaise'] as const) {
    if (flagged[key] + unflagged[key] !== report[key] || !Number.isSafeInteger(report[key])) {
      throw new Error('Alert totals do not reconcile with the ledger.');
    }
  }
  return { flagged, unflagged };
}
