// Pure helpers for Minecraft chat handling. No dependencies, no I/O.
export function parseVersion(value) {
  const match = String(value ?? '').match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) return null;
  return { major:Number(match[1]), minor:Number(match[2]), patch:Number(match[3] || 0) };
}
export function atLeast(version, minor, patch=0) {
  if (version.major>1) return true;
  return version.major===1 && (version.minor>minor || (version.minor===minor && version.patch>=patch));
}
export function simplifyNbt(node) {
  if (node===null || typeof node!=='object') return node;
  if (Array.isArray(node)) return node.map(simplifyNbt);
  if (typeof node.type!=='string' || !('value' in node)) return node;
  const {type,value}=node;
  if (type==='compound') { const out={}; for (const [k,v] of Object.entries(value??{})) out[k]=simplifyNbt(v); return out; }
  if (type==='list') { const items=value?.value; return Array.isArray(items)?items.map(item=>simplifyNbt(value.type==='compound'||value.type==='list'?{type:value.type,value:item}:item)):[]; }
  return value;
}
const BUILTIN_TRANSLATIONS={
 'chat.type.text':'<%s> %s','chat.type.announcement':'[%s] %s','chat.type.emote':'* %s %s',
 'chat.type.admin':'[%s: %s]','multiplayer.player.joined':'%s joined the game',
 'multiplayer.player.left':'%s left the game','commands.message.display.incoming':'%s whispers to you: %s',
 'commands.message.display.outgoing':'You whisper to %s: %s'
};
function format(template,args){let next=0;return template.replace(/%(?:(\d+)\$)?s|%%/g,(token,index)=>token==='%%'?'%':(args[index?Number(index)-1:next++]??''));}
export function stripFormatting(text){return text.replace(/\u00a7[0-9a-fk-orx]/gi,'');}
export function componentToText(input,translations={}) {
 let value=input;
 if(typeof value==='string'){const trimmed=value.trim();if(/^[{["]/.test(trimmed)){try{value=JSON.parse(trimmed);}catch{return stripFormatting(value);}}else return stripFormatting(value);}
 value=simplifyNbt(value);
 const render=node=>{
  if(node==null)return ''; if(typeof node==='string')return node;
  if(typeof node==='number'||typeof node==='boolean')return String(node);
  if(Array.isArray(node))return node.map(render).join('');
  if(typeof node!=='object')return '';
  let result='';
  if(typeof node.text==='string')result+=node.text;
  else if(typeof node.translate==='string'){const args=(Array.isArray(node.with)?node.with:[]).map(render);const template=translations[node.translate]??BUILTIN_TRANSLATIONS[node.translate];result+=template?format(template,args):`${node.translate}${args.length?` [${args.join(', ')}]`:''}`;}
  else if(typeof node.selector==='string')result+=node.selector;
  else if(typeof node.keybind==='string')result+=node.keybind;
  if(Array.isArray(node.extra))result+=node.extra.map(render).join('');
  return result;
 };
 return stripFormatting(render(value));
}
export const MAX_CHAT_LENGTH=256;
export function validateOutgoing(text,version){
 const isCommand=text.startsWith('/');
 const limit=isCommand&&version&&atLeast(version,20,5)?32767:MAX_CHAT_LENGTH;
 if(text.length>limit)throw new Error(`Message too long (${text.length} > ${limit} characters); the server would disconnect the client.`);
 for(let i=0;i<text.length;i++){const code=text.charCodeAt(i);if(code<32||code===127||code===167)throw new Error(`Message contains a character the server rejects (U+${code.toString(16).padStart(4,'0').toUpperCase()}).`);}
}
const SIGNABLE_COMMANDS=new Set(['msg','tell','w','say','me','teammsg','tm']);
export function isSignableCommand(command){const first=command.trim().split(/\s+/,1)[0].toLowerCase().replace(/^minecraft:/,'');return SIGNABLE_COMMANDS.has(first);}


// @wp2508/minecraft-data 3.111.8 has a stale 1.21.7 chat schema. Mojang's
// 1.21.7 client packet classes include the 1.21.5+ checksum, as does 1.21.8.
// Patch only these two serverbound packet definitions before minecraft-protocol
// builds its serializer; 1.21.7 and 1.21.8 share protocol ID 772.
let schemaPatchPromise;
export function patchKnownProtocolSchemas() {
 if(schemaPatchPromise)return schemaPatchPromise;
 schemaPatchPromise=(async()=>{
  const mod=await import('minecraft-data');
  const getData=mod.default??mod;
  const oldData=getData('1.21.7');
  const newData=getData('1.21.8');
  const oldTypes=oldData?.protocol?.play?.toServer?.types;
  const newTypes=newData?.protocol?.play?.toServer?.types;
  if(!oldTypes||!newTypes)throw new Error('Cannot patch Minecraft 1.21.7 chat schema: protocol data is missing.');
  for(const name of ['chat_message','chat_command_signed']){
   const target=oldTypes[`packet_${name}`];
   const source=newTypes[`packet_${name}`];
   if(!Array.isArray(target)||!Array.isArray(source))throw new Error(`Cannot patch Minecraft 1.21.7 packet ${name}: schema is missing.`);
   const hasChecksum=target[0]==='container'&&target[1].some(field=>field.name==='checksum');
   if(!hasChecksum)oldTypes[`packet_${name}`]=source;
  }
 })();
 return schemaPatchPromise;
}
