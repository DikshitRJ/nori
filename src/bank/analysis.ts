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

function flagCoverage(packet: Packet, report: Report) {
  const counted = new Map(report.transfers.map(t => [t.transactionId, t]));
  const excluded = Map.groupBy(report.exclusions, row => row.transactionId);
  const missing = new Set(report.missingFlags);
  return packet.flaggedIds.map((transactionId, index) => {
    // Scope exclusions can share an ID with a counted or a withheld group.
    const transfer = counted.get(transactionId);
    const issues = excluded.get(transactionId) ?? [];
    const held = issues.find(row => row.reason === 'conflicting_duplicate');
    const status = transfer ? 'counted' : held ? 'withheld' : issues.length ? 'excluded' : 'missing';
    if (missing.has(transactionId) !== (status === 'missing')) throw new Error('Missing flag mismatch.');
    const rows = transfer?.creditIds ?? held?.creditIds ?? issues.flatMap(i => i.creditIds);
    return { transactionId, status, sources: ['/flaggedIds/' + index, ...rows] };
  });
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
  return { flagged, unflagged, flags: flagCoverage(packet, report) };
}
