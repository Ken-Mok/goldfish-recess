'use strict';

const {randomUUID} = require('node:crypto');
const {Lobby,Room,matchesSeat,REJOIN_MS} = require('./rooms.js');

// A warm function handles its own rooms directly. Regional cache entries are
// short-lived checkpoints and mailboxes for connections on *other* workers.
// A cache miss must never create a second room from a public code.
const SAVE_MS=2200, STALE_MS=6500, MAIL_MS=9000;
const valid=code=>typeof code==='string' && /^[A-HJ-NP-Z2-9]{6}$/.test(code);
const fail=(peer,code)=>peer.send(JSON.stringify({type:'error',code}));
const put=(cache,key,value,ttl=12)=>cache.set(key,value,{ttl,name:'goldfish'});
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const head=code=>'room-'+code;
const inbox=code=>'join-'+code;

// One writer per key. Retain unacknowledged controls, but replace a delayed
// animation frame with the most recent one instead of replaying old frames.
class Mailbox {
  constructor(cache,id,upstream,now,receive,disconnect) {
    this.cache=cache;
    this.write=(upstream?'up-':'down-')+id;
    this.read=(upstream?'down-':'up-')+id;
    this.now=now;this.receive=receive;this.disconnect=disconnect;
    this.sent=0;this.seen=0;this.queue=[];this.frame=null;
    this.heard=now();this.saved=0;this.readAt=0;
    this.reading=false;this.writing=false;this.dirty=true;this.closed=false;
  }
  send(data,optional=false) {
    if(this.closed) return;
    const record={n:++this.sent,data};
    if(optional) this.frame=record;
    else {
      this.queue.push(record);
      if(this.queue.length>48) {this.disconnect(1013);return;}
    }
    this.dirty=true;
  }
  async save() {
    if(this.writing) return;
    this.writing=true;this.dirty=false;
    const at=this.now();
    const packet={at,list:this.queue.slice(),frame:this.frame,ack:this.seen};
    try {
      await put(this.cache,this.write,packet);
      this.saved=at;
    } catch {this.dirty=true;}
    finally {
      this.writing=false;
      if(this.closed && this.dirty) {this.dirty=false;this.saveFinal();}
    }
  }
  saveFinal() {
    const packet={at:this.now(),list:this.queue.slice(),frame:null,ack:this.seen};
    put(this.cache,this.write,packet).catch(()=>{});
  }
  async readOnce() {
    if(this.reading) return;
    this.reading=true;
    try {
      const box=await this.cache.get(this.read);
      if(this.closed || !box || box.at<this.now()-MAIL_MS) return;
      this.heard=Math.max(this.heard,box.at);
      this.queue=this.queue.filter(item=>item.n>box.ack);
      for(const item of [...box.list,box.frame]) {
        if(!item || this.closed || item.n<=this.seen) continue;
        this.seen=item.n;
        this.receive(item.data,item===box.frame);
      }
    } catch {} // The last unacknowledged inputs are in the next packet too.
    finally {this.reading=false;}
  }
  tick(stage) {
    if(this.closed) return;
    const now=this.now();
    if(now-this.heard>MAIL_MS) {this.disconnect(1012);return;}
    if(now>=this.readAt) {
      // Direct games have no inputs or animation to relay. Only changes
      // to the party, reconnection signals and the final score use this box.
      this.readAt=now+(stage==='play'?30:stage==='direct'?500:135);
      this.readOnce();
    }
    if(now-this.saved>1800 || (this.dirty && now-this.saved>=(this.queue.length?10:38))) this.save();
  }
  close(code) {
    if(this.closed) return;
    this.closed=true;
    this.queue.push({n:++this.sent,data:{close:code}});
    this.dirty=this.writing;
    if(!this.writing) this.saveFinal();
  }
}

// One room coordinates membership and results across workers. Neither the
// browser nor the proxy can choose its seat.
class RegionalLobby extends Lobby {
  constructor(options={}) {
    super(options);
    this.owners=new Map();
    this.links=new Map();
    this.visitors=new Map();
    this.instance=randomUUID();
    this.lastService=0;
  }
  message(peer,m) {
    if(!m || typeof m!=='object' || Array.isArray(m)) return;
    if(m.type==='ping') return super.message(peer,m);
    const link=this.links.get(peer);
    if(link) {
      if(!link.waiting) link.box.send(m);
      return;
    }
    if(peer.room || peer.registering) return peer.room?super.message(peer,m):undefined;
    if(m.type==='create') {
      super.message(peer,m);
      if(peer.room) this.own(peer.room,peer.cache,1);
      return;
    }
    if(!['join','resume'].includes(m.type) || !valid(m.code)) return fail(peer,'missing');
    if(m.type==='resume' && (typeof m.token!=='string' || m.token.length!==32)) return fail(peer,'expired');
    const room=this.rooms.get(m.code);
    if(room && room.online()) {
      const owner=this.owners.get(m.code);
      super.message(peer,m);
      if(owner && peer.room===room) owner.cache=peer.cache;
      return;
    }
    peer.registering=true;
    this.lookup(peer,m).catch(()=>{
      if(!peer.gone) fail(peer,'network');
    }).finally(()=>{peer.registering=false;});
  }
  own(room,cache,epoch) {
    const owner={room,cache,epoch,revision:-1,updated:0,checkAt:0,inboxAt:0,seen:new Map()};
    // Mailboxes often outlive the socket that registered them. Resolve the
    // live request context for each operation, including after a renewal.
    owner.relay={
      get:key=>owner.cache.get(key),
      set:(key,value,options)=>owner.cache.set(key,value,options)
    };
    this.owners.set(room.code,owner);
    this.rooms.set(room.code,room);
    this.checkpoint(owner);
  }
  async lookup(peer,m) {
    const {code}=m,cache=peer.cache;
    const local=this.rooms.get(code);
    let state=await cache.get(head(code));
    // A link can be opened while the first checkpoint is still being written.
    if(!state && !local && !peer.gone) {await wait(220);state=await cache.get(head(code));}
    if(peer.gone) return;
    if(local && (!state || state.id===this.instance) && this.rooms.get(code)===local) {
      return super.message(peer,m);
    }
    if(!state) return fail(peer,'missing');
    if(state.id===this.instance && this.rooms.has(code)) return super.message(peer,m);
    if(state.closed) return fail(peer,'missing');
    // An idle worker can freeze once its last WebSocket closes. Give a
    // returning seat priority over a new player when reclaiming its room.
    if(this.now()-state.at>STALE_MS || state.vacant) {
      const rank=m.type==='resume'?state.room.slots.findIndex(s=>matchesSeat(s,m)):4;
      if(rank<0) return fail(peer,'expired');
      if(m.type==='join' && state.room.stage!=='lobby') return fail(peer,'started');
      await wait(100+rank*230);
      state=await cache.get(head(code));
      if(peer.gone) return;
      if(!state || state.closed) return fail(peer,'missing');
      if(this.rooms.get(code)?.online() && state.id===this.instance) return super.message(peer,m);
      if(this.now()-state.at>STALE_MS || state.vacant) {
        const restored=Room.restore(state.room,state.at);
        if(!restored.sweep(this.now())) return fail(peer,'missing');
        if(this.rooms.size>=this.limit) return fail(peer,'busy');
        const claim={...state,id:this.instance,epoch:state.epoch+1,at:this.now(),vacant:false,room:restored.snapshot()};
        await put(cache,head(code),claim,55);
        await wait(125);
        state=await cache.get(head(code));
        if(!state || peer.gone) return;
        if(state.id===this.instance) {
          if(!this.rooms.has(code) || this.rooms.get(code)===local) {
            this.rooms.set(code,restored);
            super.message(peer,m);
            this.own(restored,cache,claim.epoch);
            return;
          }
          return super.message(peer,m);
        }
      }
    }
    if(state.id===this.instance) return fail(peer,'missing');
    this.proxy(peer,m,state);
  }
  proxy(peer,m,state) {
    const id=randomUUID();
    const link={id,cache:peer.cache,request:m,owner:state.id,waiting:true,attempt:0};
    link.box=new Mailbox(peer.cache,id,true,this.now,(data,optional)=>{
      if(data.close) return peer.close(data.close,'Room closed');
      const packet=JSON.parse(data);
      if(packet.type==='welcome') {
        link.waiting=false;
        peer.room={code:m.code,remote:true,mode:packet.mode};
        peer.seat=packet.seat;
      }
      if(packet.type==='room' && peer.room) {
        link.stage=packet.stage;
        peer.room.mode=packet.mode;
      }
      peer.send(data,optional);
    },code=>peer.close(code,'Reconnecting'));
    this.links.set(peer,link);
    this.request(link);
  }
  request(link) {
    const at=this.now();
    link.attempt=at+660+Math.floor(Math.random()*350);
    put(link.cache,inbox(link.request.code),{at,id:link.id,owner:link.owner,message:link.request},8).catch(()=>{});
  }
  async listen(owner) {
    if(owner.reading) return;
    owner.reading=true;
    const {room,relay,seen}=owner;
    try {
      const request=await relay.get(inbox(room.code));
      const now=this.now();
      for(const [id,at] of seen) if(now-at>12000) seen.delete(id);
      if(!request || request.owner!==this.instance || now-request.at>8000 ||
        this.rooms.get(room.code)!==room || request.message.code!==room.code ||
        seen.has(request.id) || this.visitors.has(request.id)) return;
      const {id,message}=request;
      seen.set(id,now);
      const peer={
        send:(data,optional)=>box.send(data,optional),
        close:code=>{box.close(code);this.visitors.delete(id);super.drop(peer);}
      };
      const box=new Mailbox(relay,id,false,this.now,data=>{
        if(data.close || !peer.room) return peer.close(1000);
        if(data.type==='leave') {super.drop(peer,true);peer.close(1000);return;}
        super.message(peer,data);
      },peer.close);
      super.message(peer,message);
      if(peer.room) this.visitors.set(id,{box,peer});
      box.save();
    } catch {} // The sender retries a missing registration with the same ID.
    finally {owner.reading=false;}
  }
  async checkpoint(owner) {
    if(owner.writing) {owner.pending=true;return;}
    const {room,cache,epoch}=owner;
    const {code,revision}=room;
    owner.writing=true;
    const at=this.now();
    try {
      if(owner.updated && at>=owner.checkAt) {
        const existing=await cache.get(head(code));
        owner.checkAt=at+SAVE_MS;
        if(existing && existing.id!==this.instance && existing.epoch>=epoch) {
          this.retire(owner);
          return;
        }
      }
      if(this.owners.get(code)!==owner) return;
      const gone=this.rooms.get(code)!==room;
      const packet={id:this.instance,at,epoch,closed:gone,vacant:!room.online(),room:gone?null:room.snapshot()};
      await put(cache,head(code),packet,gone?10:Math.ceil(REJOIN_MS/1000)+10);
      owner.revision=revision;owner.updated=at;
      if(gone) this.owners.delete(code);
    } catch {
      owner.updated=at;owner.revision=revision;
      if(this.rooms.get(code)!==room && this.owners.get(code)===owner) this.owners.delete(code);
    } finally {
      owner.writing=false;
      if(owner.pending && this.owners.get(code)===owner) {
        owner.pending=false;
        if(room.revision!==revision || this.rooms.get(code)!==room) this.checkpoint(owner);
      }
    }
  }
  retire(owner) {
    const {room}=owner;
    if(this.owners.get(room.code)!==owner) return;
    this.owners.delete(room.code);this.rooms.delete(room.code);
    for(const slot of room.slots) if(slot?.client) {
      slot.client.room=null;
      slot.client.close(1012,'Reconnect');
    }
  }
  drop(peer,voluntary=false) {
    const link=this.links.get(peer);
    if(!voluntary) peer.gone=true;
    if(link) {
      this.links.delete(peer);
      if(voluntary) link.box.send({type:'leave'});
      link.box.close(1000);
      peer.room=null;
      return;
    }
    const code=peer.room?.code;
    super.drop(peer,voluntary);
    const owner=this.owners.get(code);
    if(owner) {
      const live=owner.room.slots.find(slot=>slot?.client?.cache)?.client;
      if(live) owner.cache=live.cache;
      this.checkpoint(owner);
    }
  }
  step() {
    super.step();
    const now=this.now();
    if(now-this.lastService<12) return;
    this.lastService=now;
    for(const owner of this.owners.values()) {
      const {room}=owner;
      if(this.rooms.get(room.code)!==room || (room.revision!==owner.revision && now-owner.updated>=100) ||
          (room.online() && now-owner.updated>SAVE_MS)) this.checkpoint(owner);
      if(room.online() && now>=owner.inboxAt) {
        owner.inboxAt=now+(room.stage==='lobby'?440:740);
        this.listen(owner);
      }
    }
    for(const link of this.links.values()) {
      if(link.waiting && now>link.attempt) this.request(link);
      link.box.tick(link.stage);
    }
    for(const {box,peer} of this.visitors.values()) box.tick(peer.room?.stage);
  }
}
module.exports={RegionalLobby};
