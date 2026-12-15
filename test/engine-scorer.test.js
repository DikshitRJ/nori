import assert from 'node:assert/strict';
import test from 'node:test';
import { cases } from '../eval/cases.js';
import { compareReport, counters } from '../eval/compare.js';
import { reconcile } from '../src/engine.js';

test('the scorer rejects an invented source even if expected citations remain', () => {
  const scenario = cases[0];
  const altered = reconcile(scenario.batch);
  altered.rows[0].bankIds.push('S99');
  const totals = counters();
  assert.ok(compareReport(scenario, altered, totals).length);
  assert.equal(totals.citations, totals.required);
});

test('errors with equal and opposite signs do not cancel', () => {
  const scenario = cases[2];
  const altered = reconcile(scenario.batch);
  altered.verifiedPaise++;
  altered.unassignedPaise--;
  altered.rows[1].status = 'verified';
  altered.rows[0].status = 'not_found';
  altered.rows[0].bankIds = [];
  const totals = counters();
  assert.ok(compareReport(scenario, altered, totals).length);
  assert.equal(totals.tp, 0);
  assert.equal(totals.fp, 1);
  assert.equal(totals.fn, 1);
  assert.equal(totals.amountError, 2);
  assert.equal(totals.required - totals.citations, 1);
});

test('an omitted reversal fails citation coverage even if every claim and amount is right', () => {
  const scenario = cases.find(c => c.name === 'Unlinked reversal');
  const altered = reconcile(scenario.batch);
  delete altered.unmatchedReversalIds;
  const totals = counters();
  assert.match(compareReport(scenario, altered, totals).join(), /Unlinked reversals/);
  assert.equal(totals.required, 5);
  assert.equal(totals.citations, 4);
  assert.equal(totals.amountError, 0);
});

test('a wrong explanation fails even when status, amount and citation lists are intact', () => {
  for (const [name, id, wrong] of [
    ['Exact pair', 'C1', 'No matching credit found.'],
    ['Date mismatch only', 'C2', 'Check the amount against bank row S3.'],
    ['Exact repeat', 'C3', 'Repeat of C2 for the same registration. Count only the first claim.'],
    ['Two registrations', 'C1', 'Reference shared by claims C1, C2. Hold all competing claims.'],
  ]) {
    const scenario = cases.find(c => c.name === name);
    const altered = reconcile(scenario.batch);
    altered.rows.find(row => row.id === id).reason = wrong;
    const failures = compareReport(scenario, altered, counters());
    assert.equal(failures.length, 1);
    assert.match(failures[0], /explanation/);
  }
});
