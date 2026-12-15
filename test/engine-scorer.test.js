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
