import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instruction } from '../src/bank/tools.ts';
import { createBankStore } from '../src/bank/store.ts';
import { cases } from '../eval/bank-cases.ts';
import { gradeLive, type Decision, type Run } from '../eval/bank-live-grade.ts';

// Unit fixture only. Native model runs are measured separately.
function observation(name: string, decision: Decision): Run {
  const db = createBankStore();
  try {
    const handle = db.load(cases().find(c => c.name === name)!.source);
    const p = db.preview(handle, db.view(handle).report.actions[0].id);
    (decision === 'allow' ? db.submit : db.deny)(handle, p.proposalId);
    return {
      ...db.view(handle), history: db.history(handle), live: true, instruction,
      progress: { status: 'done', decision, hasSummary: true, textMatches: true,
        verification: decision === 'allow' ? 'Approved report and receipt match' : 'Native denial, no filing' },
    };
  } finally { db.close(); }
}

test('live grading accepts an approved unresolved case and a confirmed denial', () => {
  assert.ok(gradeLive('conflict', 'allow', observation('conflict', 'allow')).pass);
  const denied = observation('decoy', 'deny');
  assert.ok(gradeLive('decoy', 'deny', denied).pass);
  assert.equal(gradeLive('decoy', 'allow', denied).pass, false);
  assert.equal(gradeLive('ordinary', 'deny', denied).pass, false);
});

test('a correct ledger cannot mask changed sources, mock approval or answer drift', () => {
  const run = observation('ordinary', 'allow');
  for (const mutate of [
    (r: Run) => { r.live = false; },
    (r: Run) => { r.report.transfers[0].ownerIds = []; },
    (r: Run) => { r.instruction += ' altered'; },
    (r: Run) => { r.preview!.reportDigest = 'altered'; },
    (r: Run) => { r.history.push({ event: 'filed' }); },
    (r: Run) => { r.progress!.textMatches = false; },
  ]) {
    const copy = structuredClone(run);
    mutate(copy);
    assert.equal(gradeLive('ordinary', 'allow', copy).pass, false);
  }
});
