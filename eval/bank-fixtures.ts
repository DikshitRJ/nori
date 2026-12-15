// Synthetic inputs only. This module has no imports from the parser or review engine.
import { mkdirSync, writeFileSync } from 'node:fs'
import type { Packet } from '../src/bank/types.ts'

export const seed = 20261216
export const period = { from: '2026-12-01', to: '2026-12-15' }
export const days = ['2026-12-01', '2026-12-05', '2026-12-10', '2026-12-15']

// Use a seeded sequence for nuisance fields. Identifiers and financial facts
// stay fixed so the one-field comparison and hand calculations remain legible.
export function buildPacket(initial = seed): Packet {
  let state = initial >>> 0
  const next = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0)
  const displayName = ['Aster Vale', 'Robin Cedar', 'Ember Brook', 'River Linden'][next() % 4]
  const caseId = 'CASE' + (1000 + next() % 9000)
  return {
    caseId, recipientId: 'AC9', recipientPersonId: 'P9', ...period,
    alertReason: 'Review the context for the flagged incoming credits.',
    flaggedIds: ['T1', 'T2', 'T3', 'T4'],
    credits: days.map((date, i) => ({
      rowId: 'C' + (i + 1), transactionId: 'T' + (i + 1), date,
      senderId: 'AC1', displayName, recipientId: 'AC9', paise: 4_000_000,
    })),
    evidence: [
      { rowId: 'O1', type: 'ownership', senderId: 'AC1', personId: 'P1', ...period },
      { rowId: 'R1', type: 'relationship', personId: 'P1', recipientPersonId: 'P9', role: 'parent', ...period },
    ],
  }
}

export function examples() {
  const ordinary = buildPacket()
  const decoy = structuredClone(ordinary)
  decoy.credits[3].senderId = 'AC2'
  const conflict = structuredClone(ordinary)
  conflict.credits.push({ ...conflict.credits[3], rowId: 'C5', paise: 4_000_001 })
  return { ordinary, decoy, conflict }
}

if (import.meta.main) {
  const folder = new URL('../examples/bank/', import.meta.url)
  mkdirSync(folder, { recursive: true })
  for (const [name, packet] of Object.entries(examples())) {
    writeFileSync(new URL(name + '.json', folder), JSON.stringify(packet, null, 2) + '\n')
  }
}
