// All expected totals, verdicts and evidence IDs below are hand-labelled.
// Tuple format: [claim ID, verdict, matching bank IDs, optional claim-minus-bank paise].
import ordinary from '../examples/ordinary.json' with { type: 'json' };
import repeated from '../examples/repeated.json' with { type: 'json' };
import contested from '../examples/contested.json' with { type: 'json' };

function edit(change) {
  const batch = structuredClone(ordinary);
  change(batch);
  return batch;
}

const first = ['C1', 'verified', ['S2']];
const second = ['C2', 'verified', ['S3']];
const matches = [first, second];

function example(name, batch, rows, verifiedPaise, unassignedPaise, unassignedIds, decision = 'approve') {
  return { name, batch, expected: { rows, verifiedPaise, unassignedPaise, unassignedIds }, decision };
}

export const cases = [
  example('Exact pair', ordinary, matches, 80000, 0, []),
  example('Reordered input', edit(b => {
    b.bank.reverse();
    b.claims.reverse();
  }), matches, 80000, 0, []),
  example('Excess claim', edit(b => b.claims[1].paise = 35000),
    [first, ['C2', 'conflict', ['S3'], 5000]], 50000, 30000, ['S3']),
  example('Exact repeat', repeated,
    [...matches, ['C3', 'duplicate', ['S2']]], 80000, 0, []),
  example('Two registrations', edit(b => b.claims.push({ ...b.claims[0], id: 'C3', registration: 'R3' })),
    [['C1', 'contested', ['S2']], second, ['C3', 'contested', ['S2']]], 30000, 50000, ['S2']),
  example('Two credits', edit(b => b.bank.push({ ...b.bank[0], id: 'S4' })),
    [['C1', 'ambiguous', ['S2', 'S4']], second], 30000, 100000, ['S2', 'S4']),
];

cases.push(
  example('Missing reference', edit(b => b.claims[1].ref = null),
    [first, ['C2', 'missing_reference', []]], 50000, 30000, ['S3']),
  example('After coverage', edit(b => b.claims[1].date = '2026-12-16'),
    [first, ['C2', 'outside_coverage', []]], 50000, 30000, ['S3']),
  example('Reversal', edit(b => b.bank.push({ ...b.bank[0], id: 'S4', kind: 'REVERSAL' })),
    [['C1', 'reversed', ['S2', 'S4']], second], 30000, 50000, ['S2']),
  example('Credit absent', edit(b => b.bank.pop()),
    [first, ['C2', 'not_found', []]], 50000, 0, []),
  { name: 'Duplicate identifier', batch: edit(b => b.claims[1].id = 'C1'), invalid: true },
  example('Withheld approval', ordinary, matches, 80000, 0, [], 'deny'),
);
