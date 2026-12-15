type Failure = 'unavailable' | 'cancelled' | 'timeout' | 'invalid' | 'rejected';
export class BankClientError extends Error {
  readonly code: Failure;
  readonly status?: number;
  constructor(code: Failure, status?: number) {
    super('Local bank request ' + code + '.');
    this.name = 'BankClientError';
    this.code = code;
    this.status = status;
  }
}

// Keep error bodies, submitted fields, URL handles and caller abort reasons
// out of thrown errors. Use one deadline for the complete body, not each chunk.
export async function readLocal(url: string, signal: AbortSignal) {
  try {
    signal.throwIfAborted();
    const response = await fetch(url, { method: 'GET', credentials: 'omit', redirect: 'error', signal });
    if (response.status !== 200) {
      await response.body?.cancel();
      throw new BankClientError(response.status >= 500 ? 'unavailable' : 'rejected', response.status);
    }
    if (response.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      await response.body?.cancel();
      throw new BankClientError('invalid');
    }
    return await response.json();
  } catch (error) {
    if (signal.aborted) {
      throw new BankClientError(signal.reason?.name === 'TimeoutError' ? 'timeout' : 'cancelled');
    }
    if (error instanceof BankClientError) throw error;
    throw new BankClientError(error instanceof SyntaxError ? 'invalid' : 'unavailable');
  }
}
