import { isDeepStrictEqual as same } from 'node:util';

export function counters() {
  return { tp: 0, fp: 0, fn: 0, amountError: 0, citations: 0, required: 0, unexpectedWrites: 0 };
}

// Independent answer key for the deterministic explanations. Human review is
// still needed for the agent's own prose. Wording changes require review here.
const reasons = {
  verified: 'Reference, date and amount match one available credit.',
  ambiguous: 'Multiple credits share this reference. Request a unique payment record.',
  reversed: 'A reversal references this payment. Check the statement history.',
  not_found: 'Reference absent from this extract. Ask for bank confirmation.',
  outside_coverage: 'Claim date outside the statement. Request a covering extract.',
  missing_reference: 'Ask for the payment reference. An amount alone cannot identify a credit.',
};

function expectedReason(batch, expected, claim, status, ids, delta) {
  if (status === 'duplicate') {
    const retained = batch.claims.filter(c => c.registration === claim.registration).map(c => c.id).sort()[0];
    return 'Repeat of ' + retained + ' for the same registration. Count only the first claim.';
  }
  if (status === 'contested') {
    const peers = expected.rows.filter(([id, verdict]) =>
      verdict === 'contested' && batch.claims.find(c => c.id === id).ref === claim.ref);
    return 'Reference shared by claims ' + peers.map(([id]) => id).join(', ') + '. Hold all competing claims.';
  }
  if (status === 'conflict') {
    const bank = batch.bank.find(row => row.id === ids[0]);
    const fields = [claim.date !== bank.date && 'date', delta !== 0 && 'amount'].filter(Boolean);
    return 'Check the ' + fields.join(' and ') + ' against bank row ' + bank.id + '.';
  }
  return reasons[status];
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
    exact(row?.reason, expectedReason(batch, expected, input, status, ids, delta), id + ' explanation');
  }
  return failures;
}
