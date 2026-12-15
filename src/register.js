import { randomUUID } from 'node:crypto';
import { validate, reconcile } from './engine.js';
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
    const result = reconcile(entry.batch);
    if (name === 'match_credits') return result;
    if (name === 'inspect_conflicts') {
      const rows = result.rows.filter(row => row.status !== 'verified');
      const claimIds = new Set(rows.map(row => row.id));
      const bankIds = new Set([...result.unassignedIds, ...rows.flatMap(row => row.bankIds)]);
      return structuredClone({
        caseId, rows, unassignedIds: result.unassignedIds,
        claims: entry.batch.claims.filter(row => claimIds.has(row.id)),
        bank: entry.batch.bank.filter(row => bankIds.has(row.id)),
      });
    }
    if (name === 'preview_register') {
      const changes = result.rows.filter(row => row.status === 'verified');
      if (!changes.length || entry.receipt) {
        return {
          caseId, version: entry.version, proposalId: null, expiresAt: null,
          changes: [], registrationIds: [], verifiedPaise: result.verifiedPaise,
          reason: entry.receipt ? 'Already applied. Read the receipt.' : 'No verified registrations.',
        };
      }
      // Re-requesting an active preview must not extend its approval window.
      if (!entry.proposal || time >= entry.proposal.deadline) {
        const deadline = Math.min(entry.deadline, time + proposalTtlMs);
        entry.proposal = {
          deadline,
          view: {
            caseId, version: entry.version, proposalId: randomUUID(),
            expiresAt: new Date(deadline).toISOString(),
            changes, registrationIds: changes.map(row => row.registration),
            verifiedPaise: result.verifiedPaise,
          },
        };
      }
      return structuredClone(entry.proposal.view);
    }
    throw new ToolError('Tool unavailable.');
  }

  return { load, call };
}
