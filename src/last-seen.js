// Two independent counters: ack packets and last-seen offsets have different lifetimes.
export const ACK_THRESHOLD=64;
export class LastSeenTracker {
 constructor(){this.pendingAck=0;this.pendingOffset=0;}
 onPlayerChat(ackSupported=true){
  this.pendingOffset+=1;
  if(!ackSupported)return 0;
  this.pendingAck+=1;
  return this.pendingAck>=ACK_THRESHOLD?this.pendingAck:0;
 }
 acknowledge(count){this.pendingAck=Math.max(0,this.pendingAck-count);}
 takeOffset(){const count=this.pendingOffset;this.pendingOffset=0;return count;}
}
