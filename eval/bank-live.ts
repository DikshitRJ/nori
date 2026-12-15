import { stdin } from 'node:process';
import { desk } from '../src/trueforge.js';
import { gradeLive, type Decision, type Run } from './bank-live-grade.ts';
import { verifyFiling } from '../src/bank/verify.ts';
import { cases } from './bank-cases.ts';

export type Item = { name: string; decision: Decision; handle: string };
export function parseRuns(text: string): Item[] {
  const rows = text.trim().split(/\r?\n/);
  if (rows.length > 30) throw new Error('Too many observations.');
  const seen = new Set<string>();
  return rows.map(row => {
    const [name, decision, handle, ...extra] = row.trim().split(/\s+/);
    if (extra.length || !['ordinary', 'decoy', 'conflict'].includes(name) ||
        (decision !== 'allow' && decision !== 'deny') || seen.has(handle) ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(handle ?? '')) {
      throw new Error('Expected one unique handle per sample and decision.');
    }
    seen.add(handle);
    return { name, decision, handle };
  });
}

export async function observe(item: Item, request: typeof fetch = fetch) {
  const { name, decision, handle } = item;
  const path = desk + '/api/bank/' + handle;
  const read = async (part: 'observation' | 'filing.json') => {
    const response = await request(path + '/' + part, {
      method: 'GET', redirect: 'error', signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) throw new Error('Observation unavailable.');
    return response;
  };
  try {
    const state: Run & { exportDigest: string | null } = await (await read('observation')).json();
    if (state.handle !== handle) throw new Error('Observation mismatch.');
    const grade = gradeLive(name, decision, state);
    if (state.receipt.applied) {
      const source = cases().find(c => c.name === name)!.source;
      if (!state.exportDigest) throw new Error('Missing anchor.');
      const data = await (await read('filing.json')).text();
      const audit = verifyFiling(source, data, state.exportDigest);
      if (audit.mode !== 'trueforge' || audit.reportDigest !== state.receipt.reportDigest ||
          JSON.parse(data).receipt.receiptId !== state.receipt.receiptId) throw new Error('Filing mismatch.');
    }
    return grade;
  } catch {
    return { name, decision, pass: false, issues: ['unavailable observation or unverified filing'] };
  }
}

if (import.meta.main) {
  try {
    let input = '';
    for await (const chunk of stdin.setEncoding('utf8')) {
      input += chunk;
      if (input.length > 4096) throw new Error('Excess input.');
    }
    for (const item of parseRuns(input)) {
      const score = await observe(item);
      console.log(JSON.stringify(score));
      if (!score.pass) process.exitCode = 1;
    }
  } catch {
    console.error('Supply up to 30 lines on stdin. Each needs a sample name, allow or deny, and a distinct case handle.');
    process.exitCode = 2;
  }
}
