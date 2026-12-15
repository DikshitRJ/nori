import { reviewText } from './note-trace.js';
import { randomUUID, createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseSource } from './vendor/source-map.js';
import { HttpError } from './http.js';
import { ToolError } from './tools.js';

export const loanTask = 'Review this synthetic dossier. Inspect its indicators and trace the exceptions to the documents. Preview the evidence note and call record_note once for TrueForge approval. Call read_note and copy its reviewText verbatim as your entire reply.';

const descriptions = {
  inspect_dossier: 'Read case status, checks and financial indicators with their source pointers.',
  trace_evidence: 'Retrieve original input fields, line numbers and columns supporting every exception. If clean, retrieve the document checks.',
  preview_note: 'Preview the exact mock note, its cited findings and the expiring proposal.',
  record_note: 'Requires native approval. Store the exact review note in this case only. No credit decision.',
  read_note: 'Read the receipt from the mock review log for this case.',
};

export function loanTools() {
  return Object.entries(descriptions).map(([name, description]) => {
    const write = name === 'record_note';
    const properties = { caseId: { type: 'string' } };
    if (write) properties.proposalId = { type: 'string' };
    return {
      name, description,
      inputSchema: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
      annotations: { readOnlyHint: !write, destructiveHint: write, idempotentHint: true, openWorldHint: false },
    };
  });
}

// One short-lived worker per synthetic application. No shell, model credentials,
// network client, uploaded file paths or persistent case directory.
export function evaluate(source) {
  const script = fileURLToPath(new URL('../loanlens/backend/run.py', import.meta.url));
  return new Promise((resolve, reject) => {
    const child = execFile('python3', ['-I', '-B', script], {
      timeout: 12_000, maxBuffer: 256 * 1024, env: { PATH: process.env.PATH },
    }, (error, stdout) => {
      if (error) return reject(new HttpError(503, 'Evaluation unavailable. Check Python and the local application.'));
      let report;
      try { report = JSON.parse(stdout); } catch { return reject(new ToolError('No structured assessment.')); }
      if (report.error) return reject(new ToolError(report.error));
      resolve(report);
    });
    child.stdin.on('error', () => reject(new ToolError('Assessment input failed.')));
    child.stdin.end(source);
  });
}

export function mapDossier(source) {
  let pointers;
  try {
    ({ pointers } = parseSource(source));
  } catch {
    throw new HttpError(400, 'Check JSON syntax, duplicate keys and nesting.');
  }
  const locations = Object.create(null);
  for (const [path, { value, valueEnd }] of Object.entries(pointers)) {
    if (!path) continue;
    locations[path] = {
      start: value.pos, end: valueEnd.pos, line: value.line + 1, column: value.column + 1,
    };
  }
  return { digest: createHash('sha256').update(source, 'utf8').digest('hex'), locations };
}

export function createLoanDesk({ now = Date.now, assess = evaluate } = {}) {
  const cases = new Map();
  const expire = () => {
    for (const [id, entry] of cases) if (entry.until <= now()) cases.delete(id);
  };
  function get(id) {
    expire();
    const entry = cases.get(id);
    if (!entry) throw new ToolError('Dossier expired or not found.');
    return entry;
  }

  async function load(source) {
    const evidence = mapDossier(source);
    const report = await assess(source);
    const all = [...report.indicators, ...report.findings];
    for (const item of all) {
      if (!item.sources?.length || item.sources.some(key => !evidence.locations[key])) {
        throw new ToolError('A finding lacks source evidence. No note created.');
      }
    }
    expire();
    if (cases.size >= 64) throw new ToolError('Review desk at capacity.');
    const caseId = randomUUID();
    const preview = {
      caseId, proposalId: randomUUID(), digest: evidence.digest,
      expiresAt: new Date(now() + 600_000).toISOString(),
      note: { status: report.status, summary: report.summary, findings: report.findings },
    };
    cases.set(caseId, {
      source, report, preview, evidence, until: now() + 3_600_000,
      receipt: { caseId, applied: false, receiptId: null },
    });
    return caseId;
  }

  function call(name, args) {
    const keys = name === 'record_note' ? ['caseId', 'proposalId'] : ['caseId'];
    if (!Object.hasOwn(descriptions, name) || !args || Object.keys(args).length !== keys.length ||
        keys.some(k => typeof args[k] !== 'string' || !args[k])) throw new ToolError('Check tool and case identifiers.');
    const { caseId } = args;
    const entry = get(caseId);
    const { report, preview, evidence, source } = entry;
    if (name === 'inspect_dossier') return structuredClone(report);
    if (name === 'trace_evidence') {
      const items = report.findings.length ? report.findings : report.indicators;
      const pointers = [...new Set(items.flatMap(i => i.sources))];
      return { caseId, fields: pointers.map(path => {
        const { line, column, start, end } = evidence.locations[path];
        return { path, line, column, value: JSON.parse(source.slice(start, end)) };
      }) };
    }
    if (name === 'preview_note') return structuredClone(preview);
    if (name === 'record_note') {
      if (args.proposalId !== preview.proposalId) throw new ToolError('Wrong proposal for this case.');
      if (!entry.receipt.applied) {
        if (now() >= Date.parse(preview.expiresAt)) throw new ToolError('Note preview expired.');
        entry.receipt = {
          caseId, applied: true, proposalId: args.proposalId, receiptId: randomUUID(),
          digest: evidence.digest, note: structuredClone(preview.note),
        };
      }
    }
    if (name === 'read_note') {
      return structuredClone({ ...entry.receipt, reviewText: reviewText(report, entry.receipt) });
    }
    return structuredClone(entry.receipt);
  }

  function view(id) {
    const { source, until, ...result } = get(id);
    return structuredClone({ ...result, reviewText: reviewText(result.report, result.receipt), caseId: id, instruction: loanTask + '\nCase ID: ' + id });
  }
  return { load, call, view, connect(id, session) { get(id).agentUrl = session.agentUrl; get(id).uncertain = session.uncertain; } };
}
