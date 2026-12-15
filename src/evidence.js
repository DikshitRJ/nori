import { createHash } from 'node:crypto';
import { parseSource } from './vendor/source-map.js';
import { validate } from './engine.js';
import { ToolError } from './tools.js';

export function indexBatch(source) {
  let parsed;
  try {
    parsed = parseSource(source);
  } catch (error) {
    // Never forward raw user text from the native JSON parser.
    const safe = /^Duplicate field at line \d+\.$/.test(error.message);
    throw new SyntaxError(safe ? error.message : 'Invalid JSON or unsupported nesting.');
  }
  const { data: batch, pointers } = parsed;
  const errors = validate(batch);
  if (errors.length) throw new ToolError(errors.join(' '));

  const locations = [];
  let grossPaise = 0;
  for (const list of ['claims', 'bank']) {
    for (const [index, row] of batch[list].entries()) {
      const path = '/' + list + '/' + index;
      const fields = {};
      for (const key of Object.keys(row)) {
        const { value, valueEnd } = pointers[path + '/' + key];
        fields[key] = {
          line: value.line + 1, column: value.column + 1, start: value.pos, end: valueEnd.pos,
        };
      }
      const amount = fields.paise;
      // Reject decimal tokens that would round silently to a safe integer.
      if (!/^[0-9]+$/.test(source.slice(amount.start, amount.end))) {
        throw new ToolError(path + '/paise must use integer digits at line ' + amount.line + '.');
      }
      locations.push({ id: row.id, path, fields });
      if (row.kind === 'CREDIT') grossPaise += row.paise;
    }
  }
  return {
    batch, evidence: {
      digest: createHash('sha256').update(source, 'utf8').digest('hex'),
      grossPaise, locations,
    },
  };
}
