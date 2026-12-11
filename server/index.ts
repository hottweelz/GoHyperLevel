import { createApp } from './core/app.js';
import { loadConfig } from './config.js';
import { MODULES } from './modules/index.js';
import { bootstrapAdmin } from './bootstrap.js';

const config = loadConfig();
const instance = createApp(config, MODULES);
bootstrapAdmin(instance.app, process.env);
const server = await instance.listen();
const address = server.address();
const port = typeof address === 'object' && address ? address.port : config.port;
console.log(`HyperLevel läuft auf ${config.baseUrl} (lauscht auf ${config.host}:${port}, Daten in ${config.dataDir})`);

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  // A stalled background job or listener must not outlive Docker's 30-second stop window.
  setTimeout(() => {
    console.error('[shutdown] Timed out while draining background work');
    process.exit(1);
  }, 25_000).unref();
  await instance.close();
  process.exit(0);
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
