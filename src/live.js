import { registerPath } from './bank/routes.js';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { model, modelConfig } from './agent.js';
import { startRuntime } from './runtime.js';
import { createApp } from './server.js';
import { configure, configureLoan, desk, launchBank, launchLoan, launchSession, sessionProgress } from './trueforge.js';

async function checkModel() {
  if (modelConfig.mode === 'gateway') return;
  // Metadata only. TrueForge owns every inference request.
  const models = await fetch('http://127.0.0.1:11434/api/tags', {
    signal: AbortSignal.timeout(3000), redirect: 'error',
  }).then(r => r.json()).catch(() => null);
  if (!models?.models?.some(m => m.name === model)) {
    throw new Error('Start local Ollama and run ollama pull ' + model);
  }
}

async function main() {
  await checkModel();
  const token = randomBytes(32).toString('hex');
  const server = createApp({ token, bankPath: registerPath(true), launchBank, launchLoan, launch: launchSession, progress: sessionProgress });
  server.listen(Number(new URL(desk).port), '127.0.0.1');
  await once(server, 'listening');
  let runtime;
  let stop;
  const stopped = new Promise(resolve => { stop = resolve; });
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
  try {
    runtime = await startRuntime();
    await configure(token);
    await configureLoan(token);
    console.log('Nori · LoanLens ready at ' + desk + '/loanlens/');
    console.log('Nori · CreditMatch ready at ' + desk + '/creditmatch/');
    console.log('Nori · Inbound transfer review ready at ' + desk);
    console.log('Native approval required. Use synthetic batches only. Ctrl+C clears TrueForge sessions. Bank records stay in .live/.');
    await Promise.race([stopped, runtime.ended.then(() => {
      throw new Error('TrueForge stopped unexpectedly.');
    })]);
  } finally {
    server.close();
    server.closeAllConnections();
    await runtime?.close();
    process.off('SIGTERM', stop);
    process.off('SIGINT', stop);
  }
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
