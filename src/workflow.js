import { HttpError } from './http.js';

export const task = 'Reconcile this batch. Cite every claim and bank row, show verified and unassigned totals, explain exceptions and request approval to update the mock register for verified registrations only.';

export function describeCase(registry, caseId, mode) {
  const read = name => registry.call(name, { caseId });
  return {
    caseId,
    instruction: task + '\nCase ID: ' + caseId,
    report: read('match_credits'),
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
