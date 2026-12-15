import { timingSafeEqual } from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function json(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

export async function readText(req, limit = 65536) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new HttpError(415, 'Send an application/json body.');
  }
  const chunks = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > limit) throw new HttpError(413, 'File exceeds ' + limit / 1024 + ' KiB.');
    chunks.push(part);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.concat(chunks));
  } catch {
    throw new HttpError(400, 'Invalid JSON. Check commas, quotes and UTF-8 encoding.');
  }
}

export async function readJson(req) {
  const text = await readText(req);
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

export function guard(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('referrer-policy', 'no-referrer');
  res.setHeader('content-security-policy', "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  const host = req.headers.host;
  const port = req.socket.localPort;
  if (![ '127.0.0.1:' + port, 'localhost:' + port ].includes(host)
    || (req.headers.origin && req.headers.origin !== 'http://' + host)) {
    throw new HttpError(403, 'Use the local Nori origin.');
  }
}

export function authenticateConnector(req, token) {
  if (!token) throw new HttpError(404, 'MCP is available only in live mode.');
  const received = Buffer.from(req.headers.authorization || '');
  const expected = Buffer.from('Bearer ' + token);
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) {
    throw new HttpError(401, 'Connector authentication required.');
  }
}
