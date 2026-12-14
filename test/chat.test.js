import test from 'node:test';
import assert from 'node:assert/strict';
import { OwnflayerBot } from '../src/bot.js';

function createBot(version) {
  const writes = [];
  const bot = Object.create(OwnflayerBot.prototype);
  bot.client = {
    version,
    write: (name, packet) => writes.push({ name, packet })
  };
  bot.state = 'online';
  return { bot, writes };
}

test('sends legacy chat packet before 1.19.1', () => {
  const { bot, writes } = createBot('1.18.2');
  bot.sendChatPacket('hello');
  assert.equal(writes.length, 1);
  assert.equal(writes[0].name, 'chat');
  assert.deepEqual(writes[0].packet, { message: 'hello' });
});

test('sends unsigned chat packet with acknowledgement fields on 1.21.4', () => {
  const { bot, writes } = createBot('1.21.4');
  bot.sendChatPacket('hello');
  assert.equal(writes[0].name, 'chat_message');
  assert.equal(writes[0].packet.message, 'hello');
  assert.equal(writes[0].packet.offset, 0);
  assert.equal(writes[0].packet.acknowledged.length, 3);
});

test('sends 1.21.5+ chat packet with checksum instead of acknowledgement bitset', () => {
  const { bot, writes } = createBot('1.21.5');
  bot.sendChatPacket('hello');
  assert.equal(writes[0].name, 'chat_message');
  assert.equal(writes[0].packet.checksum, 0);
  assert.equal('acknowledged' in writes[0].packet, false);
  assert.equal('signature' in writes[0].packet, false);
});

test('sends 1.21.5+ commands without legacy signed fields', () => {
  const { bot, writes } = createBot('1.21.5');
  bot.sendChatPacket('/spawn');
  assert.deepEqual(writes[0], {
    name: 'chat_command',
    packet: { command: 'spawn' }
  });
});

test('fails clearly when protocol version is unknown', () => {
  const { bot } = createBot(undefined);
  assert.throws(() => bot.sendChatPacket('hello'), /Cannot determine Minecraft protocol version/);
});
