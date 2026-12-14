import { EventEmitter } from 'node:events';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { createClient } from 'minecraft-protocol';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function textFromComponent(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(textFromComponent).join('');
  if (!value || typeof value !== 'object') return '';

  let result = typeof value.text === 'string' ? value.text : '';
  if (Array.isArray(value.extra)) result += value.extra.map(textFromComponent).join('');
  if (Array.isArray(value.with)) result += value.with.map(textFromComponent).join('');
  return result;
}

function decodeChat(value) {
  if (typeof value === 'string') {
    try {
      return textFromComponent(JSON.parse(value));
    } catch {
      return value;
    }
  }
  return textFromComponent(value);
}

export class OwnflayerBot extends EventEmitter {
  constructor(config) {
    super();
    this.config = {
      host: config.host,
      port: Number(config.port ?? 25565),
      username: config.username,
      version: config.version || false,
      auth: 'microsoft',
      authCacheDir: config.authCacheDir || '.auth',
      reconnect: config.reconnect !== false,
      reconnectMinMs: Number(config.reconnectMinMs ?? 2000),
      reconnectMaxMs: Number(config.reconnectMaxMs ?? 30000)
    };

    if (!this.config.host) throw new Error('MC_HOST is required.');
    if (!this.config.username) throw new Error('MC_USERNAME (Microsoft account email) is required.');
    if (!Number.isInteger(this.config.port) || this.config.port < 1 || this.config.port > 65535) {
      throw new Error('MC_PORT must be a valid TCP port (1-65535).');
    }

    this.state = 'idle';
    this.client = null;
    this.stopping = false;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.generation = 0;
  }

  logStatus(message) {
    this.emit('status', message);
  }

  async connect() {
    if (this.stopping || this.state === 'connecting' || this.state === 'online') return;

    this.state = 'connecting';
    const generation = ++this.generation;
    this.logStatus(`Connecting to ${this.config.host}:${this.config.port}...`);

    try {
      const profilesFolder = path.resolve(this.config.authCacheDir);
      await mkdir(profilesFolder, { recursive: true });
      if (this.stopping || generation !== this.generation) return;

      const client = createClient({
        host: this.config.host,
        port: this.config.port,
        username: this.config.username,
        auth: this.config.auth,
        profilesFolder,
        version: this.config.version,
        disableChatSigning: true
      });

      this.client = client;
      this.attachClientEvents(client, generation);
    } catch (error) {
      if (generation !== this.generation) return;
      this.emit('error', error);
      this.state = 'offline';
      this.scheduleReconnect();
    }
  }

  attachClientEvents(client, generation) {
    const isCurrent = () => generation === this.generation && client === this.client;

    client.on('login', () => {
      if (!isCurrent()) return;
      this.state = 'online';
      this.reconnectAttempt = 0;
      this.logStatus('Logged in successfully.');
      this.emit('join');
    });

    // Read packet metadata instead of relying on version-specific event names.
    // The packet event is emitted once for each decoded Minecraft packet.
    client.on('packet', (packet, metadata) => {
      if (!isCurrent() || !/chat/i.test(metadata?.name || '')) return;

      const raw = packet?.formattedMessage
        ?? packet?.content
        ?? packet?.message
        ?? packet?.plainMessage
        ?? packet?.unsignedChatContent;

      const message = decodeChat(raw);
      if (!message) return;

      const sender = packet?.senderName ?? packet?.username ?? 'Server';
      this.emit('chat', {
        username: decodeChat(sender) || 'Server',
        message,
        packetName: metadata.name,
        packet
      });
    });

    client.on('end', (reason) => {
      if (!isCurrent()) return;
      this.client = null;
      this.state = this.stopping ? 'stopped' : 'offline';
      this.emit('leave', reason);
      this.logStatus(`Disconnected${reason ? `: ${String(reason)}` : '.'}`);
      this.scheduleReconnect();
    });

    client.on('error', (error) => {
      if (!isCurrent()) return;
      this.emit('error', error);
    });

    client.on('kicked', (reason) => {
      if (!isCurrent()) return;
      this.emit('warning', `Kicked: ${decodeChat(reason)}`);
    });
  }

  chat(message) {
    if (this.state !== 'online' || !this.client) {
      throw new Error('Bot is not connected.');
    }

    const value = String(message).trim();
    if (!value) return;
    this.sendChatPacket(value);
  }

  sendChatPacket(value) {
    const client = this.client;
    if (!client) throw new Error('Bot is not connected.');

    const match = String(client.version || '').match(/^(\\d+)\\.(\\d+)(?:\\.(\\d+))?/);
    if (!match) {
      throw new Error(`Cannot determine Minecraft protocol version (received: ${client.version ?? 'unknown'}).`);
    }

    const major = Number(match[1]);
    const minor = Number(match[2]);
    const patch = Number(match[3] || 0);
    const atLeast = (wantedMinor, wantedPatch = 0) =>
      major > 1 || (major === 1 && (minor > wantedMinor || (minor === wantedMinor && patch >= wantedPatch)));

    // Since 1.19.1, chat is sent through the signed-chat packet family.
    if (!atLeast(19, 1)) {
      client.write('chat', { message: value });
      return;
    }

    // 1.21.5 changed the unsigned chat packet: acknowledgement bitset was
    // replaced by a signed checksum byte. Unsigned packets use checksum 0.
    if (atLeast(21, 5)) {
      if (value.startsWith('/')) {
        client.write('chat_command', { command: value.slice(1) });
      } else {
        client.write('chat_message', {
          message: value,
          timestamp: BigInt(Date.now()),
          salt: 0n,
          offset: 0,
          checksum: 0
        });
      }
      return;
    }

    const common = {
      timestamp: BigInt(Date.now()),
      salt: 0n
    };

    if (value.startsWith('/')) {
      client.write('chat_command', {
        command: value.slice(1),
        ...common,
        argumentSignatures: [],
        messageCount: 0,
        acknowledged: Buffer.alloc(3)
      });
    } else {
      client.write('chat_message', {
        message: value,
        ...common,
        signature: undefined,
        offset: 0,
        acknowledged: Buffer.alloc(3)
      });
    }
  }

  scheduleReconnect() {
    if (this.stopping || !this.config.reconnect || this.reconnectTimer) return;

    const delay = Math.min(
      this.config.reconnectMinMs * (2 ** this.reconnectAttempt),
      this.config.reconnectMaxMs
    );
    this.reconnectAttempt += 1;
    this.logStatus(`Reconnecting in ${Math.round(delay / 1000)}s (attempt ${this.reconnectAttempt})...`);

    this.reconnectTimer = setTimeout(async () => {
      this.reconnectTimer = null;
      await this.connect();
    }, delay);
    this.reconnectTimer.unref?.();
  }

  async reconnect() {
    if (this.stopping) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.generation += 1;

    const oldClient = this.client;
    this.client = null;
    this.state = 'offline';
    if (oldClient) {
      try { oldClient.end('Manual reconnect'); } catch {}
    }

    await sleep(250);
    await this.connect();
  }

  async stop() {
    if (this.stopping) return;
    this.stopping = true;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.generation += 1;

    const client = this.client;
    this.client = null;
    this.state = 'stopped';
    if (client) {
      try { client.end('Client shutting down'); } catch {}
    }
    this.logStatus('Stopped.');
  }
}
