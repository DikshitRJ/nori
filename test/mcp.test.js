import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { readJson } from '../src/http.js';
import { createRegister } from '../src/register.js';
import { handleMcp } from '../src/mcp.js';

async function fixture(t) {
  const register = createRegister();
  const caseId = register.load(JSON.parse(readFileSync(new URL('../examples/ordinary.json', import.meta.url))));
  const server = createServer(async (req, res) => {
    handleMcp(req, res, register, req.method === 'POST' ? await readJson(req) : null);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const endpoint = 'http://127.0.0.1:' + server.address().port + '/mcp';
  const post = (body, headers) => fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
    body: JSON.stringify(body),
  });
  const rpc = async (method, params, id = 0) => {
    const response = await post({ jsonrpc: '2.0', id, method, params });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^application\/json/);
    const decoded = await response.json();
    assert.equal(decoded.jsonrpc, '2.0');
    assert.equal(decoded.id, id);
    return decoded;
  };
  return { post, rpc, caseId, endpoint };
}

test('MCP handshake supports JSON responses without requiring SSE', async t => {
  const { endpoint, rpc, post } = await fixture(t);
  const get = await fetch(endpoint);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST');
  for (const protocolVersion of ['2025-03-26', '2025-06-18', '2025-11-25', 'unknown']) {
    const { result } = await rpc('initialize', {
      protocolVersion, clientInfo: { name: 'test', version: '1' }, capabilities: {},
    }, 'initial');
    assert.equal(result.protocolVersion, protocolVersion === 'unknown' ? '2025-11-25' : protocolVersion);
    assert.deepEqual(result.capabilities.tools, { listChanged: false });
  }
  const initialized = await post({ jsonrpc: '2.0', method: 'notifications/initialized' });
  assert.equal(initialized.status, 202);
  assert.equal(await initialized.text(), '');
  assert.deepEqual((await rpc('ping')).result, {});
  assert.equal((await rpc('tools/list')).result.tools.length, 6);
});
