import { review } from './engine.ts';
import type { Packet, Report } from './types.ts';

type Money = Pick<Report, 'ledgerPaise' | 'familyPaise' | 'unattributedPaise'>;

function difference(left: Money, right: Money): Money {
  const ledgerPaise = right.ledgerPaise - left.ledgerPaise;
  const familyPaise = right.familyPaise - left.familyPaise;
  const unattributedPaise = right.unattributedPaise - left.unattributedPaise;
  if (![ledgerPaise, familyPaise, unattributedPaise].every(Number.isSafeInteger) ||
      ledgerPaise !== familyPaise + unattributedPaise) {
    throw new Error('Unreconciled revision amounts.');
  }
  return { ledgerPaise, familyPaise, unattributedPaise };
}

function balances(report: Report) {
  const { ledgerPaise, familyPaise, unattributedPaise, partial } = report;
  return { ledgerPaise, familyPaise, unattributedPaise, partial, counted: report.transfers.length };
}

function index(report: Report) {
  const counted = new Map(report.transfers.map(t => [t.transactionId, t]));
  const excluded = Map.groupBy(report.exclusions, x => x.transactionId);
  const missing = new Set(report.missingFlags);
  return {
    ids: [...counted.keys(), ...excluded.keys(), ...missing],
    get(id: string) {
      const credit = counted.get(id);
      const issues = excluded.get(id) ?? [];
      const withheld = issues.some(i => i.reason === 'conflicting_duplicate');
      const state = credit ? 'counted' : withheld ? 'withheld' : issues.length ? 'excluded'
        : missing.has(id) ? 'missing' : 'unlisted';
      return {
        state, paise: credit?.paise ?? null, verdict: credit?.verdict ?? null,
        creditIds: credit?.creditIds ?? [],
        excluded: issues.map(({ reason, creditIds }) => ({ reason, creditIds })),
      };
    },
  };
}

function contribution(row: { paise: number | null; verdict: string | null }): Money {
  // Only a counted booking contributes money. Withheld amounts remain unknown.
  const ledgerPaise = row.paise ?? 0;
  const familyPaise = row.verdict === 'family' ? ledgerPaise : 0;
  return { ledgerPaise, familyPaise, unattributedPaise: ledgerPaise - familyPaise };
}

function movement(left: Report, right: Report) {
  const a = index(left);
  const b = index(right);
  const ids = [...new Set([...a.ids, ...b.ids])].sort();
  return ids.map(transactionId => {
    const before = a.get(transactionId);
    const after = b.get(transactionId);
    return { transactionId, before, after, change: difference(contribution(before), contribution(after)) };
  });
}

// Separate increases and decreases so opposing corrections cannot disappear
// in a net-zero total. A removed contribution is not proof of a debit.
function turnover(moves: { change: Money }[], net: Money) {
  const added = { ledgerPaise: 0, familyPaise: 0, unattributedPaise: 0 };
  const removed = { ...added };
  for (const field of ['ledgerPaise', 'familyPaise', 'unattributedPaise'] as const) {
    for (const { change } of moves) {
      if (change[field] > 0) added[field] += change[field];
      else removed[field] -= change[field];
    }
    if (added[field] - removed[field] !== net[field]) throw new Error('Transaction movements do not reconcile.');
  }
  return { added, removed };
}

const scope = ['caseId', 'recipientId', 'recipientPersonId', 'from', 'to'] as const;

/** Inputs must be validated by parsePacket. The first packet is the baseline. */
export function compareRevisions(original: Packet, revised: Packet) {
  const mismatch = scope.filter(key => original[key] !== revised[key]);
  if (mismatch.length) throw new RangeError('Incompatible revision scope at ' + mismatch.map(k => '/' + k).join(', '));
  const before = review(original);
  const after = review(revised);
  const change = difference(before, after);
  const movements = movement(before, after);
  return {
    before: balances(before), after: balances(after),
    change, turnover: turnover(movements, change), movements,
  };
}
