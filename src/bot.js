import { EventEmitter } from 'node:events';
import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { atLeast, componentToText, isSignableCommand, parseVersion, normalizeVersion, validateOutgoing } from './protocol.js';
import { LastSeenTracker } from './last-seen.js';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function loadCreateClient() {
  const mod = await import('minecraft-protocol');
  return mod.createClient ?? mod.default?.createClient;
}

export class OwnflayerBot extends EventEmitter {
  constructor(config) {
    super();
    this.config = {
      host: config.host, port: Number(config.port ?? 25565), username: config.username,
      version: config.version || false, auth: 'microsoft',
      authCacheDir: config.authCacheDir || '.auth', reconnect: config.reconnect !== false,
      reconnectMinMs: Number(config.reconnectMinMs ?? 2000),
      reconnectMaxMs: Number(config.reconnectMaxMs ?? 30000),
      stableMs: Number(config.stableMs ?? 30000), createClient: config.createClient
    };
    if (!this.config.host) throw new Error('MC_HOST is required.');
    if (!this.config.username) throw new Error('MC_USERNAME (Microsoft account email) is required.');
    if (!Number.isInteger(this.config.port) || this.config.port < 1 || this.config.port > 65535) throw new Error('MC_PORT must be a valid TCP port (1-65535).');
    this.state='idle'; this.client=null; this.session=null; this.translations={}; this.onlineSince=null;
    this.stopping=false; this.reconnectTimer=null; this.reconnectAttempt=0; this.generation=0;
  }
  logStatus(message) { this.emit('status',message); }
  emitError(error) {
    if (this.listenerCount('error')>0) this.emit('error',error);
    else console.error('[Ownflayer] Unhandled error:',error);
  }
  async connect() {
    if (this.stopping || this.state==='connecting' || this.state==='online') return;
    this.state='connecting'; const generation=++this.generation;
    const stale=()=>this.stopping || generation!==this.generation;
    this.logStatus(`Connecting to ${this.config.host}:${this.config.port}...`);
    try {
      const profilesFolder=path.resolve(this.config.authCacheDir);
      await mkdir(profilesFolder,{recursive:true,mode:0o700});
      if(stale()) return;
      const createClient=this.config.createClient ?? await loadCreateClient();
      if(stale()) return;
      const client=createClient({
        host:this.config.host,port:this.config.port,username:this.config.username,auth:this.config.auth,
        profilesFolder,version:normalizeVersion(this.config.version),disableChatSigning:true,
        onMsaCode:data=>{if(!stale())this.logStatus(`Microsoft login required: ${data?.message ?? `open ${data?.verification_uri} and enter code ${data?.user_code}`}`);}
      });
      this.client=client; this.attachClientEvents(client,generation);
    } catch(error) {
      if(generation!==this.generation)return;
      this.emitError(error);this.state='offline';this.scheduleReconnect();
    }
  }
  attachClientEvents(client,generation) {
    const isCurrent=()=>generation===this.generation && client===this.client;
    const session={tracker:new LastSeenTracker(),players:new Map()};this.session=session;
    client.on('login',()=>{
      if(!isCurrent())return;
      this.state='online';this.onlineSince=Date.now();this.logStatus('Logged in successfully.');
      this.emit('join');void this.loadTranslations(client.version);
    });
    client.on('packet',(packet,metadata)=>{
      if(!isCurrent()||!metadata?.name)return;
      try{this.handlePacket(client,session,packet,metadata);}
      catch(error){this.emit('warning',`Failed to handle ${metadata.name}: ${error.message}`);}
    });
    client.on('end',reason=>this.handleDisconnect(client,generation,reason));
    client.on('error',error=>{
      if(!isCurrent())return;
      this.emitError(error);
      if(this.state==='connecting'){
        try{client.end('Connection attempt failed');}catch{}
        this.handleDisconnect(client,generation,error?.message);
      }
    });
  }
  handlePacket(client,session,packet,metadata) {
    const {name}=metadata;
    if(name==='kick_disconnect'||name==='disconnect'){
      this.emit('warning',`Kicked: ${componentToText(packet?.reason,this.translations)||'no reason given'}`);return;
    }
    if(metadata.state&&metadata.state!=='play')return;
    switch(name) {
      case 'player_info':
        for(const entry of Array.isArray(packet?.data)?packet.data:[]){
          const uuid=entry?.uuid??entry?.UUID;
          const playerName=entry?.player?.name??entry?.name;
          if(uuid&&typeof playerName==='string')session.players.set(uuid,playerName);
        }
        break;
      case 'player_remove':
        for(const uuid of Array.isArray(packet?.players)?packet.players:[])session.players.delete(uuid);
        break;
      case 'player_chat': {
        // 1.21 player_chat has no top-level signature field. Count the packet itself.
        const version=parseVersion(client.version);
        const count=session.tracker.onPlayerChat(Boolean(version&&atLeast(version,19,3)));
        if(count>0){client.write('message_acknowledgement',{count});session.tracker.acknowledge(count);}
        const message=componentToText(packet?.unsignedChatContent,this.translations)
          ||componentToText(packet?.plainMessage??packet?.signedChatContent??packet?.message,this.translations);
        const sender=session.players.get(packet?.senderUuid)
          ??(componentToText(packet?.networkName??packet?.type?.name??packet?.senderName,this.translations)||'unknown');
        this.emitChat('player',sender,message,name,packet);break;
      }
      case 'profileless_chat': {
        const sender=componentToText(packet?.name??packet?.type?.name,this.translations)||'Server';
        this.emitChat('profileless',sender,componentToText(packet?.message,this.translations),name,packet);break;
      }
      case 'system_chat':
        if(packet?.isActionBar||packet?.overlay)break;
        this.emitChat('system','Server',componentToText(packet?.content,this.translations),name,packet);break;
      case 'chat':
        if(packet?.position===2)break;
        this.emitChat('system',session.players.get(packet?.sender)??'Server',componentToText(packet?.message,this.translations),name,packet);break;
      default: break;
    }
  }
  emitChat(kind,username,message,packetName,packet){if(message)this.emit('chat',{kind,username,message,packetName,packet});}
  handleDisconnect(client,generation,reason) {
    if(generation!==this.generation||client!==this.client)return;
    const wasOnline=this.state==='online';
    if(wasOnline&&this.onlineSince&&Date.now()-this.onlineSince>=this.config.stableMs)this.reconnectAttempt=0;
    this.onlineSince=null;this.client=null;this.session=null;this.state=this.stopping?'stopped':'offline';
    const text=reason?componentToText(reason,this.translations):'';
    if(wasOnline)this.emit('leave',text);
    this.logStatus(`Disconnected${text?`: ${text}`:'.'}`);this.scheduleReconnect();
  }
  async loadTranslations(version) {
    try{const mod=await import('minecraft-data');const data=(mod.default??mod)(version);if(data?.language)this.translations=data.language;}
    catch{/* Built-in translations cover common messages when minecraft-data is unavailable. */}
  }
  chat(message) {
    if(this.state!=='online'||!this.client)throw new Error('Bot is not connected.');
    const value=String(message).trim();if(value)this.sendChatPacket(value);
  }
  sendChatPacket(value) {
    const client=this.client;if(!client)throw new Error('Bot is not connected.');
    const version=parseVersion(client.version);
    if(!version)throw new Error(`Cannot determine Minecraft protocol version (received: ${client.version??'unknown'}).`);
    validateOutgoing(value,version);
    if(!atLeast(version,19,1)){client.write('chat',{message:value});return;}
    const tracker=this.session?.tracker;
    const offset=tracker?.pendingOffset??0;
    const timestamp=BigInt(Date.now());
    if(value.startsWith('/')) {
      const command=value.slice(1);
      if(!atLeast(version,20,5)) {
        client.write('chat_command',{command,timestamp,salt:0n,argumentSignatures:[],messageCount:offset,acknowledged:Buffer.alloc(3)});
        tracker?.takeOffset();
      } else if(isSignableCommand(command)) {
        const packet={command,timestamp,salt:0n,argumentSignatures:[],messageCount:offset,acknowledged:Buffer.alloc(3)};
        if(atLeast(version,21,5))packet.checksum=0;
        client.write('chat_command_signed',packet);tracker?.takeOffset();
      } else {
        // Unsigned chat_command carries no acknowledgement fields; keep pendingOffset.
        client.write('chat_command',{command});
      }
      return;
    }
    const packet={message:value,timestamp,salt:0n,signature:null,offset,acknowledged:Buffer.alloc(3)};
    if(atLeast(version,21,5))packet.checksum=0;
    client.write('chat_message',packet);tracker?.takeOffset();
  }
  scheduleReconnect() {
    if(this.stopping||!this.config.reconnect||this.reconnectTimer)return;
    const delay=Math.min(this.config.reconnectMinMs*(2**this.reconnectAttempt),this.config.reconnectMaxMs);
    this.reconnectAttempt+=1;this.logStatus(`Reconnecting in ${Math.round(delay/1000)}s (attempt ${this.reconnectAttempt})...`);
    this.reconnectTimer=setTimeout(()=>{this.reconnectTimer=null;this.connect().catch(error=>this.emitError(error));},delay);
    this.reconnectTimer.unref?.();
  }
  async reconnect() {
    if(this.stopping)return;
    clearTimeout(this.reconnectTimer);this.reconnectTimer=null;this.generation+=1;
    const oldClient=this.client;const wasOnline=this.state==='online';
    this.client=null;this.session=null;this.onlineSince=null;this.reconnectAttempt=0;this.state='offline';
    if(wasOnline)this.emit('leave','Manual reconnect');
    if(oldClient){try{oldClient.end('Manual reconnect');}catch{}}
    await sleep(250);await this.connect();
  }
  async stop() {
    if(this.stopping)return;
    this.stopping=true;clearTimeout(this.reconnectTimer);this.reconnectTimer=null;this.generation+=1;
    const client=this.client;const wasOnline=this.state==='online';
    this.client=null;this.session=null;this.onlineSince=null;this.state='stopped';
    if(wasOnline)this.emit('leave','Client shutting down');
    if(client){try{client.end('Client shutting down');}catch{}}
    this.logStatus('Stopped.');
  }
}
