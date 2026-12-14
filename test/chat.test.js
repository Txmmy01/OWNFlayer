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

test('sends 1.19.1-1.21.4 chat with acknowledgement fields', () => {
  const { bot, writes } = createBot('1.21.4');
  bot.sendChatPacket('hello');
  assert.equal(writes[0].name, 'chat_message');
  assert.equal(writes[0].packet.message, 'hello');
  assert.equal(writes[0].packet.signature, null);
  assert.equal(writes[0].packet.offset, 0);
  assert.equal(writes[0].packet.acknowledged.length, 3);
  assert.equal('checksum' in writes[0].packet, false);
});

for (const version of ['1.21.5', '1.21.11', '26.1', '26.2', '26.3']) {
  test(`sends ${version} chat with acknowledgement and checksum`, () => {
    const { bot, writes } = createBot(version);
    bot.sendChatPacket('hello');
    assert.equal(writes[0].name, 'chat_message');
    assert.equal(writes[0].packet.message, 'hello');
    assert.equal(writes[0].packet.signature, null);
    assert.equal(writes[0].packet.offset, 0);
    assert.equal(writes[0].packet.acknowledged.length, 3);
    assert.equal(writes[0].packet.checksum, 0);
  });
}

test('sends signed-command compatibility packet on 1.20.2', () => {
  const { bot, writes } = createBot('1.20.2');
  bot.sendChatPacket('/spawn');
  assert.equal(writes[0].name, 'chat_command');
  assert.equal(writes[0].packet.command, 'spawn');
  assert.deepEqual(writes[0].packet.argumentSignatures, []);
  assert.equal(writes[0].packet.messageCount, 0);
  assert.equal(writes[0].packet.acknowledged.length, 3);
});

test('sends compact unsigned command packet from 1.20.5', () => {
  const { bot, writes } = createBot('1.21.4');
  bot.sendChatPacket('/spawn');
  assert.deepEqual(writes[0], {
    name: 'chat_command',
    packet: { command: 'spawn' }
  });
});

test('sends 1.21.5+ commands without legacy signed fields', () => {
  const { bot, writes } = createBot('26.3');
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
