import { cases } from './cases.js';
import { counters } from './compare.js';
import { runCase } from './run.js';

const totals = counters();
let passed = 0;
console.log('CreditMatch | Local deterministic tools and mock register');
console.log('Simulated decisions only. No live TrueForge session or model calls.\n');
for (const [index, scenario] of cases.entries()) {
  let failures;
  try {
    failures = runCase(scenario, totals);
  } catch (error) {
    failures = [error.message];
  }
  const id = String(index + 1).padStart(2, '0');
  if (!failures.length) passed++;
  console.log(failures.length ? 'FAIL' : 'PASS', id, scenario.name);
  for (const detail of failures) console.error('  ' + detail);
}

function ratio(hit, total) {
  return total ? hit + '/' + total + ' (' + (100 * hit / total).toFixed(1) + '%)' : 'n/a';
}
const { tp, fp, fn, amountError, citations, required, unexpectedWrites } = totals;
console.log('\nExact case score:', ratio(passed, cases.length));
console.log('Verified claim precision:', ratio(tp, tp + fp));
console.log('Verified claim recall:', ratio(tp, tp + fn));
console.log('Absolute error summed over both totals:', amountError, 'paise');
console.log('Expected source IDs present in their assigned positions:', ratio(citations, required));
console.log('Unexpected registration writes observed:', unexpectedWrites);
if (passed !== cases.length) {
  console.error('Failed cases above. Metrics only cover observations completed before a failure.');
  process.exitCode = 1;
}
