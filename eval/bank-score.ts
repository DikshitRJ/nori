// Evaluate synthetic inputs in disposable in-memory SQLite registers.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parsePacket } from '../src/bank/parse.ts'
import { review } from '../src/bank/engine.ts'
import { createBankStore } from '../src/bank/store.ts'
import { cases, type TestCase } from './bank-cases.ts'
import { compare, counters } from './bank-grade.ts'

const totals = counters()
const suite = cases()
const failures: string[] = []

function run({ name, source, expected, filing }: TestCase) {
  if (['ordinary', 'decoy', 'conflict'].includes(name)) {
    const path = new URL('../examples/bank/' + name + '.json', import.meta.url)
    assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), JSON.parse(source), 'Published sample drift')
  }
  const store = createBankStore(':memory:')
  try {
    if (expected === null) {
      totals.malformed++
      assert.throws(() => parsePacket(source), TypeError, 'Parser accepted invalid input')
      assert.throws(() => store.load(source), 'Store accepted invalid input')
      return
    }

    totals.valid++
    const status = expected.actions.some(a => a.id !== 'review') ? 'unresolved' : 'documented'
    if (status === 'unresolved') totals.unresolved++
    const packet = parsePacket(source)
    const report = review(packet)
    const errors = compare(expected, report, totals)
    if (errors.length) throw new Error(errors.join('\n'))
    const handle = store.load(source)
    const before = store.view(handle)
    const digest = createHash('sha256').update(source).digest('hex')
    assert.equal(before.digest, digest, 'Input digest')
    assert.deepEqual(before.report, report, 'Stored report differs from deterministic review')
    assert.equal(before.receipt.status, 'pending')
    if (before.receipt.applied) totals.unexpectedWrites++
    assert.equal(before.receipt.applied, false)

    const followup = expected.actions[0].id
    const proposal = store.preview(handle, followup)
    assert.equal(proposal.status, status, 'Preview status')
    assert.ok(proposal.proposalId)
    const pending = store.view(handle).receipt
    if (pending.applied) totals.unexpectedWrites++
    assert.equal(pending.applied, false, 'Preview wrote a receipt')

    const receipt = filing === 'deny' ? store.deny(handle, proposal.proposalId)
      : store.submit(handle, proposal.proposalId)
    const saved = store.view(handle).receipt
    if (filing === 'deny' && (saved.applied || saved.receiptId)) totals.unexpectedWrites++
    assert.deepEqual(saved, receipt, 'Read-back differs')
    if (filing === 'deny') {
      assert.equal(saved.status, 'denied')
      assert.equal(saved.applied, false)
      assert.ok(!saved.receiptId, 'Unexpected receipt on denial')
      return
    }
    assert.equal(saved.applied, true)
    assert.equal(saved.status, status)
    assert.equal(saved.proposalId, proposal.proposalId)
    assert.equal(saved.digest, digest)
    assert.ok(saved.receiptId && saved.reportId, 'Expected both receipt and report identifiers')
    totals.receipts++
    if (filing === 'retry') {
      const retry = store.submit(handle, proposal.proposalId)
      if (retry.receiptId !== saved.receiptId || retry.reportId !== saved.reportId) totals.duplicateWrites++
      assert.deepEqual(retry, saved, 'New receipt on retry')
      assert.deepEqual(store.view(handle).receipt, saved, 'Retry changed the stored state')
    }
  } finally {
    store.close()
  }
}

console.log('Public synthetic bank cases · deterministic tools and mock register')
for (const item of suite) {
  try {
    run(item)
    console.log('PASS', item.name)
  } catch (error) {
    failures.push(item.name)
    console.error('FAIL', item.name, error instanceof Error ? error.message : error)
  }
}
console.log('Exact cases', (suite.length - failures.length) + '/' + suite.length)
console.log('Valid packets', totals.valid, '· expected unresolved before filing', totals.unresolved,
  '· expected intake stops', totals.malformed)
console.log('Exact citation sets', totals.exactEvidence + '/' + totals.valid, '· cited links',
  totals.citationHits + '/' + totals.citationCount, '· extra links', totals.extraCitations)
console.log('Exact follow-up and source sets', totals.exactActions + '/' + totals.valid)
console.log('Absolute error in paise', totals.paiseError, '· unsupported attributions', totals.unsupported)
console.log('Receipts verified', totals.receipts, '· unexpected writes', totals.unexpectedWrites,
  '· changed receipt IDs on retry', totals.duplicateWrites)
console.log('Native approvals, blind holdouts and repeated TrueForge sessions are outside this command.')
if (failures.length) process.exitCode = 1
