import { isDeepStrictEqual as same } from 'node:util';

export function counters() {
  return { tp: 0, fp: 0, fn: 0, amountError: 0, citations: 0, required: 0, unexpectedWrites: 0 };
}

export function compareReport({ batch, expected }, report, totals) {
  const failures = [];
  const exact = (actual, wanted, label) => {
    if (!same(actual, wanted)) failures.push(label + ' expected ' + JSON.stringify(wanted) + ', got ' + JSON.stringify(actual));
  };
  function cite(actual, wanted, label) {
    exact(actual, wanted, label);
    totals.required += wanted.length;
    totals.citations += wanted.filter(id => Array.isArray(actual) && actual.includes(id)).length;
  }
  for (const key of ['verifiedPaise', 'unassignedPaise']) {
    exact(report[key], expected[key], key);
    totals.amountError += Math.abs(report[key] - expected[key]);
  }
  cite(report.unmatchedReversalIds, expected.unmatchedReversalIds, 'Unlinked reversals');
  cite(report.unassignedIds, expected.unassignedIds, 'Unassigned sources');
  cite(report.rows.map(row => row.id), expected.rows.map(row => row[0]), 'Claim IDs');
  const wantedVerified = new Set(expected.rows.filter(row => row[1] === 'verified').map(row => row[0]));
  const actualVerified = new Set(report.rows.filter(row => row.status === 'verified').map(row => row.id));
  for (const id of actualVerified) wantedVerified.has(id) ? totals.tp++ : totals.fp++;
  for (const id of wantedVerified) if (!actualVerified.has(id)) totals.fn++;
  for (const [id, status, ids, delta] of expected.rows) {
    const row = report.rows.find(item => item.id === id);
    const input = batch.claims.find(item => item.id === id);
    cite(row?.bankIds ?? [], ids, id + ' bank sources');
    exact(row?.status, status, id + ' verdict');
    exact(row?.deltaPaise, delta, id + ' difference');
    exact(row?.registration, input.registration, id + ' registration');
    exact(row?.paise, input.paise, id + ' amount');
    if (!row?.reason?.trim()) failures.push(id + ' missing explanation');
  }
  return failures;
}
