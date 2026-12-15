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

test('the six MCP tools carry the same evidence and receipt across requests', async t => {
  const { rpc, caseId } = await fixture(t);
  async function call(name, args = {}) {
    const { result } = await rpc('tools/call', { name, arguments: { caseId, ...args } });
    assert.equal(result.isError, false);
    assert.deepEqual(JSON.parse(result.content[0].text), result.structuredContent);
    return result.structuredContent;
  }
  const batch = await call('inspect_batch');
  const match = await call('match_credits');
  assert.equal(match.verifiedPaise, batch.bank.reduce((total, row) => total + row.paise, 0));
  assert.deepEqual((await call('inspect_conflicts')).rows, []);
  const preview = await call('preview_register');
  assert.deepEqual(preview.changes, match.rows);
  assert.equal((await call('read_receipt')).applied, false);
  // Simulates a client forwarding a write after approval. No model or native session.
  const submit = () => call('apply_register', { proposalId: preview.proposalId });
  const [first, second] = await Promise.all([submit(), submit()]);
  assert.equal(first.version, 1);
  assert.deepEqual(first, second);
  assert.deepEqual(await call('read_receipt'), first);
});

test('malformed calls and notifications leave the register unchanged', async t => {
  const { rpc, caseId, post } = await fixture(t);
  const args = { name: 'preview_register', arguments: { caseId } };
  const preview = (await rpc('tools/call', args)).result.structuredContent;
  const params = { name: 'apply_register', arguments: { caseId, proposalId: preview.proposalId } };
  const message = { jsonrpc: '2.0', method: 'tools/call', params };
  const notice = await post(message);
  assert.equal(notice.status, 202);
  for (const body of [null, [message], { ...message, id: null }, { ...message, id: 1, result: {} }]) {
    assert.equal((await post(body)).status, 400);
  }
  const unsupported = await post({ ...message, id: 1 }, { 'mcp-protocol-version': 'unsupported' });
  assert.equal(unsupported.status, 400);
  assert.equal((await rpc('no-such-method')).error.code, -32601);
  assert.equal((await rpc('tools/call', { name: 'unknown' })).error.code, -32602);
  const bad = await rpc('tools/call', { ...params, arguments: { ...params.arguments, approved: true } });
  assert.equal(bad.result.isError, true);
  const read = await rpc('tools/call', { name: 'read_receipt', arguments: { caseId } });
  assert.equal(read.result.structuredContent.applied, false);
});
