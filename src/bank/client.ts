import { isDeepStrictEqual } from 'node:util';
import { parsePacket } from './parse.ts';
import { review } from './engine.ts';
import { sha, type Snapshot } from './store.ts';

type Settings = { live?: boolean; port?: number; timeoutMs?: number };
type RequestOptions = { signal?: AbortSignal };

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

function caseId(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !uuid.test(value)) throw new Error('Expected an opaque case handle.');
}

// Bind every read to the exact input bytes retained by the caller. Do not
// expose free text, host URLs or unvalidated analytics through this client.
function evidence(source: string, live: boolean, handle: string, response: Snapshot & { live: boolean }) {
  const packet = parsePacket(source);
  const digest = sha(source);
  const report = review(packet);
  if (response?.live !== live || response.handle !== handle || response.digest !== digest ||
      !isDeepStrictEqual(packet, response.packet) || !isDeepStrictEqual(report, response.report)) {
    throw new Error('Bank response does not match the original case.');
  }
  return { handle, digest, live, report };
}

export function createBankClient({ live = false, port = live ? 4281 : 4280, timeoutMs = 30000 }: Settings = {}) {
  if (typeof live !== 'boolean' || !Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new TypeError('Expected a local Nori mode and TCP port.');
  }
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 300000) {
    throw new TypeError('Expected a timeout of 1 to 300000 milliseconds.');
  }
  const origin = 'http://127.0.0.1:' + port;

  async function resume(handle: string, source: string, { signal }: RequestOptions = {}) {
    caseId(handle);
    const deadline = AbortSignal.timeout(timeoutMs);
    const response = await fetch(origin + '/api/bank/' + handle + '/observation', {
      method: 'GET', credentials: 'omit', redirect: 'error',
      signal: signal ? AbortSignal.any([deadline, signal]) : deadline,
    });
    if (response.status !== 200) throw new Error('Bank readback unavailable.');
    return evidence(source, live, handle, await response.json());
  }

  return { resume };
}
