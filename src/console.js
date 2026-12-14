import readline from 'node:readline';
export function startConsole(bot,{input=process.stdin,output=process.stdout}={}){
 const isTTY=Boolean(input.isTTY);
 const rl=readline.createInterface({input,output,terminal:isTTY,prompt:'> '});
 const print=(line='')=>{
  if(isTTY){readline.clearLine(output,0);readline.cursorTo(output,0);console.log(line);rl.prompt(true);}
  else console.log(line);
 };
 bot.on('status',status=>print(`[Ownflayer] ${status}`));
 bot.on('chat',({kind,username,message})=>print(kind==='player'||kind==='profileless'? `[CHAT] <${username}> ${message}`:`[SERVER] ${message}`));
 bot.on('warning',message=>print(`[WARN] ${message}`));
 bot.on('error',error=>print(`[ERROR] ${error?.message??error}`));
 rl.on('line',async raw=>{
  const line=raw.trim();
  try{
   if(!line){}
   else if(line===':help')print('Commands: :help, :status, :reconnect, :quit. Any other input is sent to Minecraft chat.');
   else if(line===':status')print(`[Ownflayer] State: ${bot.state}`);
   else if(line===':reconnect')await bot.reconnect();
   else if(line===':quit'){await bot.stop();rl.close();return;}
   else bot.chat(line);
  }catch(error){print(`[ERROR] ${error.message}`);}
  rl.prompt();
 });
 rl.on('close',()=>{if(isTTY&&bot.state!=='stopped')void bot.stop();});
 rl.prompt();return rl;
}
