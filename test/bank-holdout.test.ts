// Independent holdout checks. Expected values are frozen hand keys under
// eval/holdout/keys. The parser and reviewer are only ever the subjects.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { parsePacket } from '../src/bank/parse.ts'
import { review } from '../src/bank/engine.ts'
import { createBankStore } from '../src/bank/store.ts'
import { inspectEvidence } from '../src/bank/tools.ts'
import { createApp } from '../src/server.js'
import { grade, keys, read, rejects, type Answer, type Key } from '../eval/holdout/grade.ts'

const blind = existsSync(new URL('../eval/holdout/blind/keys/', import.meta.url))
// Blind keys keep their frozen bytes (see reserved.sha256). Once revealed they run as regression cases.
const all: Key[] = [...keys(), ...(blind ? keys('blind/keys/').map(k => ({ ...k, label: 'regression' })) : [])]
const source = (k: Key) => read(k.label === 'holdout' ? k.packet : 'blind/' + k.packet)

test('the holdout covers the eight planned cases', () => {
  assert.deepEqual(keys().map(k => k.case), ['H2', 'H3', 'H4', 'H5', 'H6', 'H8'])
  assert.ok(keys().filter(k => k.valid).every(k => k.ledgerPaise === k.familyPaise! + k.unattributedPaise!),
    'Each key must satisfy ledger = family + unattributed')
})

for (const key of all.filter(k => k.valid)) {
  test(key.case + ' (' + key.label + ') matches the hand key exactly', () => {
    const packet = parsePacket(source(key))
    const result = grade(key, review(packet) as unknown as Answer)
    assert.equal(result.paiseError, 0, 'absolute paise error')
    assert.equal(result.unsupported, 0, 'unsupported links')
    assert.deepEqual(result.missingCitations, [], 'missing citations')
    assert.deepEqual(result.extraCitations, [], 'extra citations')
    assert.deepEqual(result.errors, [])
  })

  test(key.case + ' (' + key.label + ') row pointers resolve to the cited rows', () => {
    const packet = parsePacket(source(key))
    for (const [rowId, pointer] of Object.entries(key.pointers!)) {
      const [, list, index] = pointer.split('/')
      assert.equal((packet as any)[list][Number(index)].rowId, rowId, pointer)
    }
    // The evidence tool must report the same pointer for every evidence row.
    const rows = inspectEvidence({ packet, report: review(packet) } as any).evidenceRows
    const want = Object.entries(key.pointers!).filter(([, p]) => p.startsWith('/evidence/'))
    assert.deepEqual(rows.map(r => [r[0], r[1]]), want)
  })

  test(key.case + ' (' + key.label + ') previews with the priority follow-up and the expected status', t => {
    const store = createBankStore(':memory:')
    t.after(() => store.close())
    const handle = store.load(source(key))
    const proposal = store.preview(handle, key.actions![0].id)
    assert.equal(proposal.status, key.previewStatus)
    assert.equal(store.view(handle).receipt.applied, false)
  })
}

for (const key of all.filter(k => !k.valid)) {
  const text = source(key)
  const control = text.replace(key.amountToken!, String(Math.trunc(Number(key.amountToken))))

  test(key.case + ' rejects the invalid amount at its pointer, and accepts the corrected control', () => {
    assert.ok(text.includes(key.amountToken!), 'the raw token must be preserved in the file')
    assert.match(String(rejects(text)), new RegExp('^' + key.rejectPointer + ':'))
    assert.doesNotThrow(() => parsePacket(control))
    for (const variant of key.variants!) {
      const message = rejects(text.replace(key.amountToken!, variant))
      assert.match(String(message), new RegExp('^' + key.rejectPointer + ':'), 'variant ' + variant)
    }
  })

  test(key.case + ' leaves no case handle, preview or filing behind', async t => {
    const store = createBankStore(':memory:')
    t.after(() => store.close())
    assert.throws(() => store.load(text), TypeError)

    // Live mode would launch a session; rehearsal mode would stage a preview.
    for (const token of [randomUUID(), undefined]) {
      const launchBank = t.mock.fn(async () => ({ agentUrl: 'http://127.0.0.1/sessions/none' }))
      const server = createApp({ bankPath: ':memory:', token, launchBank })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      try {
        const response = await fetch('http://127.0.0.1:' + (server.address() as any).port + '/api/bank', {
          method: 'POST', headers: { 'content-type': 'application/json' }, body: text,
        })
        const body = await response.json()
        assert.equal(response.status, 400)
        assert.equal(body.handle, undefined)
        assert.equal(body.preview, undefined)
        assert.equal(launchBank.mock.callCount(), 0)
      } finally {
        await new Promise(resolve => server.close(resolve))
      }
    }
  })
}

test('revealed blind packets and keys match the hashes committed before the blind run', { skip: !blind }, () => {
  for (const line of read('reserved.sha256').trim().split('\n')) {
    const [hash, path] = line.split(/\s+/)
    assert.equal(createHash('sha256').update(read('blind/' + path)).digest('hex'), hash, path)
  }
})
