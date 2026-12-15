import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from 'node:fs';
import { byteLimit, preflightBytes, type Preflight } from '../src/bank/contract.ts';

function failure(code: string): Preflight {
  return { valid: false, error: { code, pointers: [''] } };
}

// Reject directories, pipes and symlinks. Bound the actual read even if the
// size changes after opening the file.
function checkFile(path: string): Preflight {
  if (!lstatSync(path).isFile()) return failure('regular_file_required');
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) return failure('regular_file_required');
    if (info.size > byteLimit) return failure('file_limit');
    const buffer = Buffer.alloc(byteLimit + 1);
    let length = 0;
    while (length < buffer.length) {
      const read = readSync(fd, buffer, length, buffer.length - length, null);
      if (read === 0) break;
      length += read;
    }
    return preflightBytes(buffer.subarray(0, length));
  } finally {
    closeSync(fd);
  }
}

async function checkStdin(): Promise<Preflight> {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of process.stdin) {
    length += chunk.length;
    if (length > byteLimit) return failure('file_limit');
    chunks.push(chunk);
  }
  return preflightBytes(Buffer.concat(chunks, length));
}

if (import.meta.main) {
  const files = process.argv.slice(2);
  const strict = files[0] === '--strict';
  if (strict) files.shift();
  const literal = files[0] === '--';
  if (literal) files.shift();
  const pipe = !literal && files.length === 1 && files[0] === '-';
  if (!files.length || (!pipe && !literal && files.some(path => path.startsWith('-')))) {
    console.error('Usage: node eval/bank-lint.ts [--strict] [--] packet.json [more.json ...] or use - for stdin.');
    process.exitCode = 2;
  } else {
    for (const [index, path] of files.entries()) {
      let result: Preflight;
      try {
        result = pipe ? await checkStdin() : checkFile(path);
      } catch {
        result = failure('unavailable');
      }
      console.log(JSON.stringify({ input: index + 1, ...result }));
      if (!result.valid || (strict && result.warnings.length)) process.exitCode = 1;
    }
  }
}
