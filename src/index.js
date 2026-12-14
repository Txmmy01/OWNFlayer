import { OwnflayerBot } from './bot.js';
import { startConsole } from './console.js';
import { loadConfig } from './config.js';

let bot;
try { bot=new OwnflayerBot(loadConfig()); }
catch(error){console.error(`[Ownflayer] Invalid configuration: ${error.message}`);process.exit(1);}
const rl=startConsole(bot);
let shuttingDown=false;
async function shutdown(signal,code=0){
 if(shuttingDown)return;shuttingDown=true;
 console.log(`[Ownflayer] Received ${signal}; shutting down...`);
 try{await bot.stop();rl.close();}
 catch(error){console.error('[Ownflayer] Error during shutdown:',error);}
 process.exitCode=code;
 setTimeout(()=>process.exit(code),2000).unref();
}
process.once('SIGINT',()=>void shutdown('SIGINT'));
process.once('SIGTERM',()=>void shutdown('SIGTERM'));
process.on('unhandledRejection',reason=>console.error('[Ownflayer] Unhandled rejection:',reason));
process.on('uncaughtException',error=>{console.error('[Ownflayer] Uncaught exception:',error);void shutdown('uncaughtException',1);});
await bot.connect();
