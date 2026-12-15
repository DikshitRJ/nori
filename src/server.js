import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { authenticateConnector, guard, HttpError, json, readJson, readText } from './http.js';
import { createRegister } from './register.js';
import { handleMcp } from './mcp.js';
import { ToolError } from './tools.js';
import { describeCase, rehearse } from './workflow.js';

const files = new Map([
  ['/', ['public/index.html', 'text/html']],
  ['/icon.svg', ['public/icon.svg', 'image/svg+xml']],
  ['/app.js', ['public/app.js', 'text/javascript']],
  ['/style.css', ['public/style.css', 'text/css']],
  ...['ordinary', 'contested', 'repeated'].map(name => [
    '/examples/' + name + '.json', ['examples/' + name + '.json', 'application/json'],
  ]),
]);

export function createApp({ register = createRegister(), token, launch = null, progress = null } = {}) {
  const mode = { live: Boolean(token) };
  const sessions = new Map();
  const view = id => describeCase(register, id, { ...mode, ...sessions.get(id) });
  return createServer(async (req, res) => {
    try {
      guard(req, res);
      const path = req.url.split('?')[0];
      if (path === '/mcp') {
        authenticateConnector(req, token);
        return handleMcp(req, res, register, req.method === 'POST' ? await readJson(req) : null);
      }
      if (req.method === 'GET') {
        if (path === '/api/mode') return json(res, 200, mode);
        const id = path.match(/^\/api\/cases\/([a-f0-9-]{36})$/)?.[1];
        if (id) {
          const result = view(id);
          if (result.agentUrl && progress) {
            const info = await progress(result.agentUrl, result).catch(() => ({ status: 'unavailable' }));
            return json(res, 200, { ...view(id), progress: info });
          }
          return json(res, 200, result);
        }
        if (files.has(path)) {
          const [file, mime] = files.get(path);
          const bytes = await readFile(new URL('../' + file, import.meta.url));
          res.writeHead(200, { 'content-type': mime + '; charset=utf-8' });
          return res.end(bytes);
        }
      }
      if (req.method === 'POST' && path === '/api/cases') {
        const text = await readText(req);
        let id;
        try {
          id = register.loadSource(text);
        } catch (error) {
          if (error instanceof SyntaxError) throw new HttpError(400, error.message);
          throw error;
        }
        const result = view(id);
        if (mode.live) {
          let session;
          try {
            session = await launch(result.instruction);
          } catch {
            throw new HttpError(503, 'Unable to open TrueForge. Check the local runtime.');
          }
          for (const [key, value] of sessions) {
            if (Date.now() >= value.linkExpiry) sessions.delete(key);
          }
          sessions.set(id, { ...session, linkExpiry: Date.now() + 3_600_000 });
          Object.assign(result, session);
        }
        return json(res, 201, result);
      }
      if (req.method === 'POST' && path === '/api/decision') {
        return json(res, 200, rehearse(register, await readJson(req), mode));
      }
      throw new HttpError(404, 'Unknown route.');
    } catch (e) {
      const status = e instanceof HttpError ? e.status : e instanceof ToolError ? 422 : 500;
      json(res, status, { error: status === 500 ? 'Unable to process this case.' : e.message });
    }
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT || 4280);
  createApp().listen(port, '127.0.0.1', () => {
    console.log('CreditMatch rehearsal at http://127.0.0.1:' + port);
  });
}
