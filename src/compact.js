// Only the two read-only MCP reports can share evidence. The register, UI,
// approval payload and receipts always retain the original expanded rows.
const bytes = value => Buffer.byteLength(JSON.stringify(value), 'utf8');

function share(rows, field, prefix) {
  const byValue = new Map();
  for (const row of rows) {
    const key = JSON.stringify(row[field]);
    // Small scalar labels and short ID lists cost less to read inline.
    if (key.length < 48) continue;
    if (!byValue.has(key)) byValue.set(key, []);
    byValue.get(key).push(row);
  }

  const shared = {};
  let sequence = 0;
  for (const group of byValue.values()) {
    if (group.length < 2) continue;
    // '@' cannot occur in a claim, registration, or bank ID.
    const ref = '@' + prefix + (++sequence);
    shared[ref] = group[0][field];
    for (const row of group) {
      delete row[field];
      row[field + 'Ref'] = ref;
    }
  }
  return shared;
}

export function mcpReport(name, report) {
  if (name !== 'match_credits' && name !== 'inspect_conflicts') return report;
  const originalSize = bytes(report.rows);
  if (originalSize <= 8192) return report;
  const rows = report.rows.map(row => ({ ...row }));
  const sharedBankIds = share(rows, 'bankIds', 'b');
  const sharedReasons = share(rows, 'reason', 'r');
  const encoded = {
    evidenceKey: 'Look up bankIdsRef in sharedBankIds and reasonRef in sharedReasons. Unshared fields stay inline.',
    sharedBankIds, sharedReasons, rows,
  };
  // Account for the new keys as well as the shortened rows. Keep modest
  // savings inline to avoid forcing a lookup on ordinary cases.
  return bytes(encoded) + 1024 <= originalSize ? { ...report, ...encoded } : report;
}
