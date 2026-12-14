import test from 'node:test';
import assert from 'node:assert/strict';
import { OwnflayerBot } from '../src/bot.js';
import { LastSeenTracker } from '../src/last-seen.js';

function createBot(version) {
  const writes=[];
  const bot=Object.create(OwnflayerBot.prototype);
  bot.client={version,write:(name,packet)=>writes.push({name,packet})};
  bot.state='online';bot.session={tracker:new LastSeenTracker(),players:new Map()};
  return {bot,writes};
}
test('sends legacy chat packet before 1.19.1',()=>{
 const {bot,writes}=createBot('1.18.2');bot.sendChatPacket('hello');
 assert.deepEqual(writes,[{name:'chat',packet:{message:'hello'}}]);
});
test('sends legacy acknowledgement fields through 1.21.4',()=>{
 const {bot,writes}=createBot('1.21.4');bot.sendChatPacket('hello');
 assert.equal(writes[0].name,'chat_message');
 assert.deepEqual(Object.keys(writes[0].packet).sort(),['acknowledged','message','offset','salt','signature','timestamp']);
 assert.equal(writes[0].packet.signature,null);assert.equal(writes[0].packet.acknowledged.length,3);
});
for(const version of ['1.21.5','1.21.11','26.1','26.2','26.3']){
 test(`sends ${version} chat with the new checksum packet layout`,()=>{
  const {bot,writes}=createBot(version);bot.sendChatPacket('hello');
  assert.equal(writes[0].name,'chat_message');
  assert.deepEqual(Object.keys(writes[0].packet).sort(),['acknowledged','checksum','message','offset','salt','signature','timestamp']);
  assert.equal(writes[0].packet.checksum,0);
 });
}
test('sends pre-1.20.5 command packet with legacy acknowledgement fields',()=>{
 const {bot,writes}=createBot('1.20.2');bot.sendChatPacket('/spawn');
 assert.equal(writes[0].name,'chat_command');
 assert.deepEqual(Object.keys(writes[0].packet).sort(),['acknowledged','argumentSignatures','command','messageCount','salt','timestamp']);
});
test('sends compact unsigned command without consuming pending offset',()=>{
 const {bot,writes}=createBot('1.21.4');
 for(let i=0;i<3;i++)bot.session.tracker.onPlayerChat();
 bot.sendChatPacket('/spawn');
 assert.deepEqual(writes[0],{name:'chat_command',packet:{command:'spawn'}});
 bot.sendChatPacket('hello');
 assert.equal(writes[1].packet.offset,3);
});
for(const [version,modern] of [['1.21.4',false],['1.21.5',true],['26.3',true]]){
 test(`sends /msg signed-command fields matching ${version}`,()=>{
  const {bot,writes}=createBot(version);bot.sendChatPacket('/msg Steve hi');
  assert.equal(writes[0].name,'chat_command_signed');
  assert.equal(writes[0].packet.command,'msg Steve hi');
  assert.deepEqual(Object.keys(writes[0].packet).sort(),modern
   ?['acknowledged','argumentSignatures','checksum','command','messageCount','salt','timestamp']
   :['acknowledged','argumentSignatures','command','messageCount','salt','timestamp']);
 });
}
test('fails clearly when protocol version is unknown',()=>{
 const {bot}=createBot(undefined);assert.throws(()=>bot.sendChatPacket('hello'),/Cannot determine Minecraft protocol version/);
});
test('rejects invalid chat before writing',()=>{
 const {bot,writes}=createBot('1.21.4');
 assert.throws(()=>bot.sendChatPacket('x'.repeat(257)),/too long/);
 assert.throws(()=>bot.sendChatPacket('bad \u00a7c color'),/rejects/);
 assert.equal(writes.length,0);
});


test('legacy 1.19.1-1.19.2 offsets do not send the 1.19.3 acknowledgement packet',()=>{
 const tracker=new LastSeenTracker();
 let result=0;
 for(let i=0;i<64;i++)result=tracker.onPlayerChat(false);
 assert.equal(result,0);
 assert.equal(tracker.pendingAck,0);
 assert.equal(tracker.pendingOffset,64);
});
test('acknowledgement and outgoing offset counters remain independent',()=>{
 const tracker=new LastSeenTracker();
 let result=0;
 for(let i=0;i<64;i++)result=tracker.onPlayerChat(true);
 assert.equal(result,64);
 tracker.acknowledge(result);
 assert.equal(tracker.pendingAck,0);
 assert.equal(tracker.pendingOffset,64);
 assert.equal(tracker.takeOffset(),64);
 assert.equal(tracker.pendingOffset,0);
});
