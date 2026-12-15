import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/server.js';
import { createBankClient } from '../src/bank/client.ts';

const source = readFileSync(new URL('../examples/bank/decoy.json', import.meta.url), 'utf8');

async function fixture(t: TestContext) {
  const server = createApp();
  const calls: string[] = [];
  server.on('request', req => calls.push(req.method + ' ' + req.url));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  const origin = 'http://127.0.0.1:' + port;
  async function post(path: string, body: string) {
    const res = await fetch(origin + path, {
      method: 'POST', body, headers: { 'content-type': 'application/json' },
    });
    assert.ok(res.ok);
    return res.json();
  }
  return { port, client: createBankClient({ port }), calls, post };
}

test('client resumes by handle with the original bytes using a passive read', async t => {
  const { client, post, calls, port } = await fixture(t);
  const { handle } = await post('/api/bank', source);
  const result = await client.resume(handle, source);
  assert.equal(result.report.unattributedPaise, 4000000);
  assert.deepEqual(result.report.actions[0].sources, ['C4']);
  assert.equal(result.handle, handle);
  assert.ok(!('packet' in result));
  assert.deepEqual(calls, ['POST /api/bank', 'GET /api/bank/' + handle + '/observation']);
  await assert.rejects(client.resume(handle, source + ' '), /original case/);
  await assert.rejects(createBankClient({ port, live: true }).resume(handle, source), /original case/);
});

test('client rejects unsafe paths and invalid local configuration before connecting', async t => {
  for (const port of [-1, 0, 65536, NaN, 3000.2]) assert.throws(() => createBankClient({ port }));
  assert.throws(() => createBankClient({ timeoutMs: 0 }));
  const { client, calls } = await fixture(t);
  await assert.rejects(client.resume(randomUUID() + '/decision', source), /opaque case/);
  assert.deepEqual(calls, []);
});

test('cancelled and missing reads cannot leak a path, packet or caller cancellation text', async t => {
  const { client, calls } = await fixture(t);
  const handle = randomUUID();
  const signal = AbortSignal.abort(new Error('synthetic-private-message'));
  await assert.rejects(client.resume(handle, source, { signal }), {
    code: 'cancelled', message: 'Local bank request cancelled.',
  });
  assert.deepEqual(calls, []);
  await assert.rejects(client.resume(handle, source), {
    code: 'rejected', status: 422, message: 'Local bank request rejected.',
  });
});
