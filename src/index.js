import { OwnflayerBot } from './bot.js';
import { startConsole } from './console.js';

const bot = new OwnflayerBot({
  host: process.env.MC_HOST,
  port: process.env.MC_PORT || 25565,
  username: process.env.MC_USERNAME,
  version: process.env.MC_VERSION || false,
  authCacheDir: process.env.AUTH_CACHE_DIR || '.auth',
  reconnect: process.env.AUTO_RECONNECT !== 'false'
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[Ownflayer] Received ${signal}; shutting down...`);
  await bot.stop();
  process.exitCode = 0;
}

process.once('SIGINT', () => void shutdown('SIGINT'));
process.once('SIGTERM', () => void shutdown('SIGTERM'));

startConsole(bot);
await bot.connect();
