import { randomUUID } from 'node:crypto';
import { validate } from './engine.js';
import { checkArguments, ToolError } from './tools.js';

// A case owns a detached batch snapshot. Browser and MCP consumers receive copies.
export function createRegister({
  now = Date.now,
  caseTtlMs = 60 * 60_000,
  proposalTtlMs = 10 * 60_000,
  maxCases = 128,
} = {}) {
  const cases = new Map();

  function expire(time) {
    for (const [id, entry] of cases) {
      if (time >= entry.deadline) cases.delete(id);
    }
  }

  function load(batch) {
    const errors = validate(batch);
    if (errors.length) throw new ToolError(errors.join(' '));
    const time = now();
    expire(time);
    if (cases.size >= maxCases) throw new ToolError('Case capacity reached. Wait for a case to expire.');
    const caseId = randomUUID();
    cases.set(caseId, {
      batch: structuredClone(batch), deadline: time + caseTtlMs,
      version: 0, proposal: null, receipt: null,
    });
    return caseId;
  }

  function call(name, args) {
    checkArguments(name, args);
    const { caseId } = args;
    const time = now();
    expire(time);
    const entry = cases.get(caseId);
    if (!entry) throw new ToolError('Case missing or expired. Load the batch again.');
    if (name === 'inspect_batch') return { caseId, ...structuredClone(entry.batch) };
    if (name === 'read_receipt') {
      return structuredClone(entry.receipt ?? {
        caseId, applied: false, receiptId: null, registrationIds: [], version: entry.version,
      });
    }
    throw new ToolError('Tool unavailable.');
  }

  return { load, call };
}
