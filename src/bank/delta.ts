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

const scope = ['caseId', 'recipientId', 'recipientPersonId', 'from', 'to'] as const;

/** Inputs must be validated by parsePacket. The first packet is the baseline. */
export function compareRevisions(original: Packet, revised: Packet) {
  const mismatch = scope.filter(key => original[key] !== revised[key]);
  if (mismatch.length) throw new RangeError('Incompatible revision scope at ' + mismatch.map(k => '/' + k).join(', '));
  const before = review(original);
  const after = review(revised);
  return {
    before: balances(before), after: balances(after),
    change: difference(before, after),
  };
}
