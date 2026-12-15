// Independent expected outputs for mutations of the complete six-document packet.
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { createLoanDesk } from '../src/loan.js';

const baseline = readFileSync(new URL('../loanlens/examples/complete.json', import.meta.url));
const cases = [
  ['ordinary', () => {}, 'ready', [], { averageBalance: 165000, dti: 25, documentScore: 100 }],
  ['new debt', d => { d.credit.monthlyDebtCents = 126000; }, 'ready', [], { dti: 30 }],
  ['one cent short', d => { d.bank.creditsCents[1]--; }, 'review', ['depositMismatch'], { depositMatches: 0 }],
  ['two plausible credits', d => d.bank.creditsCents.push(336000), 'review', ['ambiguousDeposit'],
    { depositMatches: 2, documentScore: undefined }],
  ['different individual', d => { d.income.subject = 'OTHER'; }, 'review', ['subjectMismatch'],
    { dti: undefined, depositMatches: undefined, documentScore: undefined }],
  ['missing credit', d => { d.credit = null; }, 'incomplete', ['missing_credit'], { dti: undefined, late: undefined }],
  ['no bank extract', d => { d.bank = null; }, 'incomplete', ['missing_bank'], { averageBalance: undefined }],
  ['expires today', d => { d.identity.expires = '2026-12-16'; }, 'ready', [], { validDays: 0 }],
  ['expired', d => { d.identity.expires = '2026-12-15'; }, 'review', ['expiredId'], { validDays: -1 }],
  ['future pay', d => { d.income.date = '2026-12-17'; }, 'review', ['payAgeIssue'], { documentScore: undefined }],
  ['zero gross', d => { d.income.grossCents = 0; }, 'review', ['payConflict'], { dti: null }],
  ['inconsistent tax totals', d => { d.tax.wagesCents++; }, 'review', ['taxConflict'], { documentScore: undefined }],
  ['inconsistent bill', d => { d.utility.unpaidCents = 6401; }, 'review', ['billConflict'], { documentScore: undefined }],
  ['bill outside interval', d => { d.utility.date = '2026-09-16'; }, 'review', ['billAgeIssue'], { billAge: 91 }],
  ['multiple issues', d => { d.bank = null; d.identity.expires = '2026-12-15'; }, 'incomplete',
    ['missing_bank', 'expiredId'], { documentScore: undefined }],
];

let passed = 0;
let references = 0;
for (const [label, change, status, findings, expected] of cases) {
  try {
    const input = JSON.parse(baseline);
    change(input.documents);
    const text = JSON.stringify(input, null, 2);
    const desk = createLoanDesk();
    const id = await desk.load(text);
    const { report, evidence, receipt } = desk.view(id);
    assert.equal(receipt.applied, false);
    assert.equal(report.status, status);
    assert.deepEqual(report.findings.map(f => f.id), findings);
    const indicators = Object.fromEntries(report.indicators.map(i => [i.id, i.value]));
    for (const [key, value] of Object.entries(expected)) assert.equal(indicators[key], value, key);
    for (const row of [...report.indicators, ...report.findings]) {
      assert.ok(row.sources.length);
      for (const key of row.sources) {
        const { start, end } = evidence.locations[key];
        const original = key.split('/').slice(1).reduce((node, field) => node[field], input);
        assert.deepEqual(JSON.parse(text.slice(start, end)), original);
        references++;
      }
    }
    passed++;
    console.log('PASS', label);
  } catch (error) {
    console.error('FAIL', label, error.message);
  }
}
console.log('LoanLens routed cases and selected indicators:', passed + '/' + cases.length);
console.log('Resolved source pointers checked:', references);
console.log('Synthetic rules only. No model, approval, lending or predictive accuracy measured.');
if (passed !== cases.length) process.exitCode = 1;
