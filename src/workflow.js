import { HttpError } from './http.js';

export const task = 'Reconcile this batch in paise. Run the tools through preview_register. For a non-null proposal, invoke apply_register once to trigger TrueForge approval. Check read_receipt. Then cite every claim and bank row, both totals and exceptions.';

export function describeCase(registry, caseId, mode) {
  const read = name => registry.call(name, { caseId });
  return {
    caseId,
    instruction: task + '\nCase ID: ' + caseId,
    report: read('match_credits'),
    evidence: registry.evidence(caseId),
    preview: read('preview_register'),
    receipt: read('read_receipt'),
    ...mode,
  };
}

// Practice decisions only. A live deployment delegates the action to TrueForge.
export function rehearse(registry, body, mode) {
  if (mode.live) throw new HttpError(403, 'Decide in the TrueForge session.');
  const { caseId, proposalId, decision } = body ?? {};
  if (!['approve', 'deny'].includes(decision) || typeof caseId !== 'string'
      || typeof proposalId !== 'string' || Object.keys(body).length !== 3) {
    throw new HttpError(400, 'Expected a case, a proposal and one decision.');
  }
  const before = registry.call('read_receipt', { caseId });
  if (decision === 'deny') {
    if (before.applied) throw new HttpError(409, 'Already recorded. A denial cannot undo it.');
    return { decision, receipt: before };
  }
  registry.call('apply_register', { caseId, proposalId });
  return { decision, receipt: registry.call('read_receipt', { caseId }) };
}
