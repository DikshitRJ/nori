import type { Credit, Evidence, Packet } from './types.ts';

type Row = Credit | Evidence;

function catalog(packet: Packet) {
  const rows = new Map<string, { row: Row; pointer: string }>();
  for (const group of ['credits', 'evidence'] as const) {
    packet[group].forEach((row, i) => rows.set(row.rowId, { row, pointer: '/' + group + '/' + i }));
  }
  return rows;
}

// The parser limits all source rows to flat records with known field names.
// Retain field names and row locations, never the submitted text or its hash.
export function sourceChanges(original: Packet, revised: Packet) {
  const a = catalog(original);
  const b = catalog(revised);
  const ids = [...new Set([...a.keys(), ...b.keys()])].sort();
  return ids.flatMap(rowId => {
    const left = a.get(rowId);
    const right = b.get(rowId);
    const fields = [...new Set([...Object.keys(left?.row ?? {}), ...Object.keys(right?.row ?? {})])]
      .filter(key => (left && Reflect.get(left.row, key)) !== (right && Reflect.get(right.row, key))).sort();
    if (!fields.length) return [];
    return [{
      rowId, fields, before: left?.pointer ?? null, after: right?.pointer ?? null,
      status: left ? right ? 'edited' : 'removed' : 'added',
    }];
  });
}
