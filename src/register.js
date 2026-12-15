import { indexBatch } from './evidence.js';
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
    return loadSource(JSON.stringify(batch));
  }

  function loadSource(source) {
    const { batch, evidence } = indexBatch(source);
    const time = now();
    expire(time);
    if (cases.size >= maxCases) throw new ToolError('Case capacity reached. Wait for a case to expire.');
    const caseId = randomUUID();
    cases.set(caseId, {
      evidence, digest: evidence.digest,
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
    if (name === 'inspect_batch') return { caseId, digest: entry.digest, ...structuredClone(entry.batch) };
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
      const bankIds = new Set([...result.unassignedIds, ...result.unmatchedReversalIds, ...rows.flatMap(row => row.bankIds)]);
      return structuredClone({
        caseId, rows, unassignedIds: result.unassignedIds,
        unmatchedReversalIds: result.unmatchedReversalIds,
        claims: entry.batch.claims.filter(row => claimIds.has(row.id)),
        bank: entry.batch.bank.filter(row => bankIds.has(row.id)),
      });
    }
    if (name === 'preview_register') {
      const changes = result.rows.filter(row => row.status === 'verified');
      if (!changes.length || entry.receipt) {
        return {
          caseId, digest: entry.digest, version: entry.version, proposalId: null, expiresAt: null,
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
            caseId, digest: entry.digest, version: entry.version, proposalId: randomUUID(),
            expiresAt: new Date(deadline).toISOString(),
            changes, registrationIds: changes.map(row => row.registration),
            verifiedPaise: result.verifiedPaise,
          },
        };
      }
      return structuredClone(entry.proposal.view);
    }
    if (name === 'apply_register') {
      const proposal = entry.proposal;
      if (!proposal || proposal.view.proposalId !== args.proposalId) {
        throw new ToolError('No matching proposal. Preview this case first.');
      }
      // A retry of a completed operation only reads back its original result.
      if (entry.receipt) return structuredClone(entry.receipt);
      if (time >= proposal.deadline || entry.version !== proposal.view.version) {
        throw new ToolError('Expired or stale proposal. Preview again and request fresh approval.');
      }
      const verified = result.rows.filter(row => row.status === 'verified');
      if (!verified.length || JSON.stringify(verified) !== JSON.stringify(proposal.view.changes)) {
        throw new ToolError('Verified rows differ from this preview. No registrations changed.');
      }

      // No asynchronous work between the version check and the single commit.
      // One mock ledger per case. The receipt is also its committed state.
      const receipt = {
        caseId, digest: entry.digest, proposalId: args.proposalId, receiptId: randomUUID(),
        applied: true, version: entry.version + 1, appliedAt: new Date(time).toISOString(),
        registrationIds: verified.map(row => row.registration),
        verifiedPaise: result.verifiedPaise, changes: verified,
      };
      entry.receipt = receipt;
      entry.version = receipt.version;
      return structuredClone(receipt);
    }
    throw new ToolError('Tool unavailable.');
  }

  function evidence(caseId) {
    expire(now());
    const entry = cases.get(caseId);
    if (!entry) throw new ToolError('Case missing or expired. Load the batch again.');
    return structuredClone(entry.evidence);
  }

  return { load, loadSource, evidence, call };
}
