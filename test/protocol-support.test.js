import test from 'node:test';
import assert from 'node:assert/strict';
import minecraftData from 'minecraft-data';
import { atLeast, parseVersion, patchKnownProtocolSchemas } from '../src/protocol.js';

const supportedVersions=[
 '1.21','1.21.1','1.21.2','1.21.3','1.21.4','1.21.5','1.21.6','1.21.7','1.21.8',
 '1.21.9','1.21.10','1.21.11','26.1','26.2','26.3'
];
await patchKnownProtocolSchemas();

test('patches the stale 1.21.7 chat schema to the verified 1.21.5+ layout',()=>{
 const data=minecraftData('1.21.7');
 assert.ok(fields(data,'toServer','chat_message').includes('checksum'));
 assert.ok(fields(data,'toServer','chat_command_signed').includes('checksum'));
});

function fields(data,direction,packet){
 const type=data.protocol?.play?.[direction]?.types?.[`packet_${packet}`];
 assert.ok(Array.isArray(type)&&type[0]==='container',`Missing packet_${packet}`);
 return type[1].filter(field=>!field.anon).map(field=>field.name);
}
for(const version of supportedVersions){
 const newChat=atLeast(parseVersion(version),21,5);
 test(`minecraft-data contains protocol data for ${version}`,()=>{
  const data=minecraftData(version);assert.ok(data,version);assert.ok(data.version);assert.ok(data.protocol?.play);
 });
 test(`chat packet schemas match ${version}`,()=>{
  const data=minecraftData(version);
  assert.deepEqual(fields(data,'toServer','chat_message'),newChat
   ?['message','timestamp','salt','signature','offset','acknowledged','checksum']
   :['message','timestamp','salt','signature','offset','acknowledged']);
  assert.deepEqual(fields(data,'toServer','chat_command_signed'),newChat
   ?['command','timestamp','salt','argumentSignatures','messageCount','acknowledged','checksum']
   :['command','timestamp','salt','argumentSignatures','messageCount','acknowledged']);
  assert.deepEqual(fields(data,'toServer','message_acknowledgement'),['count']);
 });
 test(`clientbound chat packet fields exist for ${version}`,()=>{
  const data=minecraftData(version);
  const player=fields(data,'toClient','player_chat');
  for(const name of ['senderUuid','plainMessage','previousMessages','networkName'])assert.ok(player.includes(name),`player_chat missing ${name} in ${version}`);
  const system=fields(data,'toClient','system_chat');
  assert.ok(system.includes('content')&&system.includes('isActionBar'));
  assert.ok(fields(data,'toClient','profileless_chat').includes('message'));
  assert.ok(fields(data,'toClient','player_info').includes('data'));
  assert.ok(fields(data,'toClient','player_remove').includes('players'));
 });
}
