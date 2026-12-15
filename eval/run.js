import assert from 'node:assert/strict';
import { createRegister } from '../src/register.js';
import { ToolError } from '../src/tools.js';
import { compareReport } from './compare.js';

/** Local deterministic tool calls only. Each case gets a new register and clock. */
export function runCase(scenario, totals) {
  let clock = Date.UTC(2026, 11, 15);
  const register = createRegister({ now: () => clock, proposalTtlMs: 1000 });
  const { batch, expected, decision } = scenario;
  if (scenario.invalid) {
    assert.throws(() => register.load(batch), ToolError, 'Expected the register to reject this file');
    return [];
  }

  const caseId = register.load(batch);
  const call = (tool, args = {}) => register.call(tool, { caseId, ...args });
  const report = call('match_credits');
  const failures = compareReport(scenario, report, totals);
  const proposals = expected.rows.filter(row => row[1] === 'verified');
  const ids = proposals.map(([id]) => batch.claims.find(c => c.id === id).registration);
  const preview = call('preview_register');
  const before = call('read_receipt');
  if (before.applied) totals.unexpectedWrites += before.registrationIds.length;
  assert.equal(before.applied, false, 'Preview changed the register');
  assert.deepEqual(preview.registrationIds, ids, 'Incorrect proposal');
  assert.equal(Boolean(preview.proposalId), ids.length > 0, 'Incorrect approval request');
  assert.equal(preview.verifiedPaise, expected.verifiedPaise, 'Preview amount differs');

  const apply = () => call('apply_register', { proposalId: preview.proposalId });
  const approved = ids.length > 0 && ['approve', 'retry'].includes(decision);
  let receipt;
  if (decision === 'expire') {
    clock += 1000;
    assert.throws(apply, /expired|stale/i);
  } else if (approved) {
    receipt = apply();
    if (decision === 'retry') assert.deepEqual(apply(), receipt, 'Retry changed the receipt');
  }
  // The denial simulation intentionally makes no apply call, mirroring a host veto.
  const after = call('read_receipt');
  const permitted = approved ? ids : [];
  totals.unexpectedWrites += after.registrationIds.filter(id => !permitted.includes(id)).length;
  assert.deepEqual(after.registrationIds, permitted, 'Unexpected register contents');
  if (approved) {
    assert.ok(after.applied && after.receiptId, 'Missing receipt');
    assert.equal(after.version, 1, 'Expected exactly one update');
    assert.equal(after.verifiedPaise, expected.verifiedPaise);
    assert.deepEqual(after, receipt, 'Committed receipt differs from tool response');
  } else {
    assert.deepEqual(after, before, 'Register changed without approval');
  }
  return failures;
}
