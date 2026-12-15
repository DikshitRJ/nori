import { createServer, type RequestListener } from 'node:http';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { readLocal } from '../src/bank/client-http.ts';

async function endpoint(t: TestContext, listener: RequestListener) {
  const server = createServer(listener);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const socket = server.address();
  assert.ok(socket && typeof socket !== 'string');
  return 'http://127.0.0.1:' + socket.port + '/api/bank/' + randomUUID() + '/observation';
}

test('local transport refuses unexpected paths and never follows a server redirect', async t => {
  let hits = 0;
  const url = await endpoint(t, (_req, res) => {
    hits++;
    res.writeHead(307, { location: '/unrelated' }).end();
  });
  const signal = AbortSignal.timeout(3000);
  await assert.rejects(readLocal(url + '?options', signal), { code: 'invalid' });
  await assert.rejects(readLocal(url.replace('127.0.0.1', 'bank.invalid'), signal), { code: 'invalid' });
  await assert.rejects(readLocal(url, signal), { code: 'unavailable' });
  assert.equal(hits, 1);
});

test('reject malformed UTF-8 and oversized bodies before trusting JSON evidence', async t => {
  const url = await endpoint(t, (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(Buffer.from([34, 255, 34]));
  });
  const large = await endpoint(t, (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(Buffer.alloc(8 * 1024 * 1024 + 1, 32));
  });
  await assert.rejects(readLocal(url, AbortSignal.timeout(5000)), { code: 'invalid' });
  await assert.rejects(readLocal(large, AbortSignal.timeout(5000)), { code: 'invalid' });
});

test('a stalled JSON body remains subject to the original request deadline', async t => {
  const url = await endpoint(t, (_req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.write('{"pending":');
  });
  await assert.rejects(readLocal(url, AbortSignal.timeout(100)), { code: 'timeout' });
});
