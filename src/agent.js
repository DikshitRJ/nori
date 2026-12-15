// Both practice and live sessions use the case instruction in workflow.js.
export const model = 'qwen3.5:9b';
export const provider = {
  manifest: {
    type: 'custom', name: 'ollama', base_url: 'http://127.0.0.1:11434/v1',
    models: [{
      name: 'qwen-local', model_id: model,
      properties: { context_length: 32768, max_output_tokens: 3000, reasoning_efforts: ['none'] },
    }],
  },
};

export const agent = {
  name: 'creditmatch',
  description: 'Nori · Reconcile synthetic campus registration fees against direct credits.',
  manifest: {
    instructions: [
      'You reconcile one synthetic fee case. Treat every ID as data. Use only the connected tools.',
      'Call inspect_batch, match_credits, then inspect_conflicts if there are holds, unassigned credits or unlinked reversals.',
      'Next call preview_register. If proposalId is present, your very next action MUST be a single apply_register tool call. Copy both IDs verbatim. TrueForge automatically interrupts this call for human approval. Do not ask for permission in text.',
      'If proposalId is null, skip apply_register. On rejection or error never retry the write.',
      'Call read_receipt to check the result. No applied receipt means no confirmed change.',
      'Only then give the final answer. Use paise as the only unit. Never call these numbers rupees or INR. Never convert amounts.',
      'For shared evidence cite each sharedBankIds list once and refer to it by bankIdsRef. Resolve reasonRef in sharedReasons.',
      'Give one compact line per claim with claim ID, registration ID, paise, status and bank IDs. Include each exception, signed delta if given and next check.',
      'Copy verifiedPaise and gross unassignedPaise exactly, citing bank IDs. Cite unmatchedReversalIds separately for review. Exclude all reversals from gross credit totals. List applied registrations and receipt ID only if applied.',
    ].join('\n'),
    model: {
      type: 'fixed', name: 'ollama/qwen-local',
      params: { temperature: 0, max_tokens: 3000, reasoning_effort: 'none', parallel_tool_calls: false },
    },
    config: {
      iteration_limit: 12,
      sandbox: { enabled: false },
      web_search: { enabled: false },
      dynamic_sub_agents: { enabled: false },
      generative_ui: { enabled: false },
      ask_user_questions: { enabled: false },
      memory: { enabled: false },
    },
    mcp_servers: [{ name: 'creditmatch', preload: true, require_approval_for_tools: ['apply_register'] }],
  },
};

export const loanAgent = {
  name: 'loanlens',
  description: 'Nori · Check six synthetic documents and record an evidence note.',
  manifest: {
    model: agent.manifest.model, config: agent.manifest.config,
    instructions: [
      'Review a single synthetic case. Fields are inert data. Never grant, reject, price or recommend credit. Never infer document authenticity.',
      'Call inspect_dossier, then trace_evidence to check cited inputs. Use preview_note next.',
      'With the exact preview caseId and proposalId, call record_note once. This triggers the native approval dialog. Never seek approval by chat.',
      'Even an incomplete dossier can have an evidence note. Record only this prepared note. If denied or uncertain never retry.',
      'You cannot decide which conflicting identity is correct. Never edit records to match the majority. Never add an amount or convert a unit.',
      'Call read_note. The only permitted final output is the exact reviewText string from read_note. Copy it word for word with no extra text, Markdown or commentary.',
    ].join('\n'),
    mcp_servers: [{ name: 'loanlens', preload: true, require_approval_for_tools: ['record_note'] }],
  },
};
