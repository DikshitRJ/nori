import { agent, provider } from './agent.js';
import { toolDefinitions } from './tools.js';

export const forge = 'http://127.0.0.1:18891';
export const desk = 'http://127.0.0.1:4281';

// Configuration responses can carry connector credentials. Never print their bodies.
async function request(path, data) {
  const response = await fetch(forge + '/api/v1/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(20_000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('TrueForge ' + path + ' returned HTTP ' + response.status);
  return (await response.json()).data;
}

export async function configure(token, send = request) {
  await send('settings/model-providers', provider);
  await send('settings/mcp-servers', {
    manifest: {
      name: 'creditmatch', type: 'remote', url: desk + '/mcp',
      description: 'Synthetic claims, bank rows and mock register',
      auth: { type: 'header', headers: { Authorization: 'Bearer ' + token } },
    },
  });
  const tools = await send('mcp-servers/creditmatch/tools');
  const expected = toolDefinitions().map(tool => tool.name).sort();
  if (!Array.isArray(tools) || tools.map(tool => tool.name).sort().join() !== expected.join()) {
    throw new Error('TrueForge did not discover the expected tool set.');
  }
  const created = await send('agents', agent);
  const saved = await send('agents/' + created.id);
  const servers = saved?.manifest?.mcp_servers;
  if (servers?.length !== 1 || servers[0].name !== 'creditmatch'
    || !servers[0].require_approval_for_tools?.includes('apply_register')) {
    throw new Error('Native write approval could not be verified.');
  }
}

// Called once on explicit live submission. Readback requests never create turns.
export async function launchSession(instruction, send = request) {
  const session = await send('sessions', { agent: { name: agent.name } });
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(session?.id ?? '')) {
    throw new Error('No TrueForge session ID.');
  }
  const url = forge + '/sessions/' + session.id;
  try {
    await send('sessions/' + session.id + '/turns', {
      input: [{ type: 'user.message', content: instruction }], stream: false,
    });
  } catch {
    // A lost ACK does not prove the turn failed. Never replay automatically.
    return { agentUrl: url, uncertain: true };
  }
  return { agentUrl: url, uncertain: false };
}
