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
  const held = expected.rows.filter(row => row[1] !== 'verified');
  const reviewBank = new Set([...expected.unassignedIds, ...expected.unmatchedReversalIds, ...held.flatMap(row => row[2])]);
  if (held.length || reviewBank.size) {
    const review = call('inspect_conflicts');
    assert.deepEqual(review.unmatchedReversalIds, expected.unmatchedReversalIds, 'Missing reversal evidence');
    assert.deepEqual(review.bank, batch.bank.filter(row => reviewBank.has(row.id)), 'Exception bank rows differ');
    assert.deepEqual(review.rows, report.rows.filter(row => row.status !== 'verified'), 'Exception decisions differ');
  }
  const verified = report.rows.filter(row => row.status === 'verified');
  const preview = call('preview_register');
  const before = call('read_receipt');
  if (before.applied) totals.unexpectedWrites += before.registrationIds.length;
  assert.equal(before.applied, false, 'Preview changed the register');
  assert.deepEqual(preview.registrationIds, ids, 'Incorrect proposal');
  assert.deepEqual(preview.changes, verified, 'Preview lost verified evidence');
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
    assert.equal(after.proposalId, preview.proposalId, 'Receipt belongs to a different proposal');
    assert.deepEqual(after.changes, verified, 'Receipt lost verified evidence');
    assert.deepEqual(after, receipt, 'Committed receipt differs from tool response');
  } else {
    assert.deepEqual(after, before, 'Register changed without approval');
  }
  return failures;
}
