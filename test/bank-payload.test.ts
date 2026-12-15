import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBankStore } from '../src/bank/store.ts';
import { bankConnector } from '../src/bank/tools.ts';
import type { Packet, Credit } from '../src/bank/types.ts';

const example = readFileSync(new URL('../examples/bank/ordinary.json', import.meta.url), 'utf8');
const id = (n: number, prefix: string) => prefix + String(n).padStart(31, '0');
function dense(): Packet {
  const packet: Packet = JSON.parse(example);
  packet.credits = Array.from({ length: 100 }, (_, n): Credit => ({
    ...packet.credits[0], rowId: id(n, 'C'), transactionId: id(n, 'T'), senderId: id(n, 'S'), paise: n + 1,
  }));
  packet.flaggedIds = packet.credits.map(c => c.transactionId);
  packet.evidence = packet.credits.map((c, n) => ({
    type: 'ownership', senderId: c.senderId, personId: id(n, 'P'), from: packet.from, to: packet.to, rowId: id(n, 'O'),
  }));
  return packet;
}

function inspect(packet: Packet) {
  const store = createBankStore();
  try {
    const handle = store.load(JSON.stringify(packet));
    const { call } = bankConnector(store, handle);
    const ledger = call('inspect_case');
    const evidence = call('inspect_evidence');
    const { report } = store.view(handle);
    const proposal = call('preview_report', { actionId: report.actions[0].id });
    return { ledger, evidence, proposal, report };
  } finally { store.close(); }
}

const size = (r: unknown) => Buffer.byteLength(JSON.stringify(r));

test('large MCP ledgers preserve exact amounts, exceptions and scope counts within the byte budget', () => {
  const packet = dense();
  packet.credits[0].recipientId = 'OTHER';
  packet.flaggedIds[99] = 'ABSENT';
  const { ledger, report } = inspect(packet);
  assert.ok(size(ledger) <= 7168);
  assert.ok(ledger && 'coverage' in ledger && 'ledgerPaise' in ledger);
  assert.equal(ledger.ledgerPaise, report.ledgerPaise);
  assert.deepEqual(ledger.coverage, { inputCredits: 100, countedTransfers: 99, countedFlags: 98,
    flags: 100, missingFlags: 1, outsidePeriod: 0, wrongRecipient: 1, withheldGroups: 0 });
  assert.equal(report.transfers.length, 99);
  assert.deepEqual(report.missingFlags, ['ABSENT']);
});

test('ordinary MCP output retains every original booking and flagged ID', () => {
  const { ledger } = inspect(JSON.parse(example));
  assert.ok(ledger && 'credits' in ledger);
  assert.equal(ledger.credits.length, 4);
  assert.deepEqual(ledger.flaggedIds, ['T1', 'T2', 'T3', 'T4']);
});
