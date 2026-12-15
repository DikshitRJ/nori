import { mcpReport } from './compact.js';
import { toolDefinitions, ToolError } from './tools.js';
import { json } from './http.js';

const versions = ['2025-11-25', '2025-06-18', '2025-03-26'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = id => Number.isSafeInteger(id) || typeof id === 'string';

// The router checks origin, authentication, media type and size before dispatch.
// A case ID scopes tool data. The HTTP transport itself is stateless.
export function handleMcp(req, res, register, body, definitions = toolDefinitions) {
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'POST' });
    return res.end();
  }

  const send = (status, id, payload) => json(res, status, { jsonrpc: '2.0', id, ...payload });
  const error = (code, message, status = 200) => send(status,
    validId(body?.id) ? body.id : null, { error: { code, message } });
  const version = req.headers['mcp-protocol-version'];
  if (version !== undefined && !versions.includes(version)) {
    return error(-32600, 'Unsupported MCP protocol version.', 400);
  }
  if (!record(body) || body.jsonrpc !== '2.0' || typeof body.method !== 'string' ||
      ('id' in body && !validId(body.id)) || 'result' in body || 'error' in body) {
    return error(-32600, 'Expected one JSON-RPC request or notification.', 400);
  }

  // Notifications have no response body and must never dispatch a write.
  if (!('id' in body)) {
    res.writeHead(202);
    return res.end();
  }
  const { id, method, params = {} } = body;
  const result = value => send(200, id, { result: value });
  if (!record(params)) return error(-32602, 'Expected parameters as an object.');
  if (method === 'initialize') {
    return result({
      protocolVersion: versions.includes(params.protocolVersion) ? params.protocolVersion : versions[0],
      serverInfo: { name: 'nori', version: '0.1.0' },
      capabilities: { tools: { listChanged: false } },
      instructions: 'Use synthetic cases only. Require native human approval before any write. Read back the receipt.',
    });
  }
  if (method === 'ping') return result({});
  if (method === 'tools/list') return result({ tools: definitions() });
  if (method === 'tools/call') {
    if (!definitions().some(tool => tool.name === params.name)) {
      return error(-32602, 'Unknown tool.');
    }
    try {
      const value = mcpReport(params.name, register.call(params.name, params.arguments));
      const content = [{ type: 'text', text: JSON.stringify(value) }];
      return result({ content, structuredContent: value, isError: false });
    } catch (cause) {
      if (cause instanceof ToolError) {
        return result({ content: [{ type: 'text', text: cause.message }], isError: true });
      }
      return error(-32603, 'Tool unavailable. Check the receipt before retrying.');
    }
  }
  return error(-32601, 'Method not found.');
}
