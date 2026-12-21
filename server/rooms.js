'use strict';

const {randomBytes, randomInt} = require('node:crypto');
const Game = require('../src/game.js');
const RoundSync = require('../src/round.js');
const {frame,COUNTDOWN}=RoundSync;
const {SEATS, catalog, rounds, FPS} = Game;
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const REJOIN_MS=45_000;
// An already-open data channel can outlive the Vercel socket coordinating
// the room. Allow an in-memory handoff without replacing the browser host.
const SIGNAL_GRACE_MS=18_000;
const IDLE_MS=20*60_000;
const seats = value=>Array(SEATS).fill(value);
const seed = ()=>randomBytes(4).readUInt32LE();
const privateKey = ()=>randomBytes(24).toString('base64url');
// Reloading the page consumes the tab key. Transport handoffs within a page
// prove continuity separately so that losing a welcome can be retried.
const matchesSeat = (slot,m)=>!!slot && typeof m.token==='string' && m.token.length===32 &&
  (m.renew===true ? slot.handoffKey : slot.token)===m.token;
const roomCode = ()=>Array.from({length:6},()=>alphabet[randomInt(alphabet.length)]).join('');
const emit = (client,packet)=>client.send(JSON.stringify(packet));
const problem = (client,code)=>emit(client,{type:'error',code});

// Resolve an address against the current occupant. A stale candidate must
// never reach the next person who takes this seat.
function target(room,from,{to,peer}) {
  if(!Number.isInteger(to) || to===from || (from!==room.host && to!==room.host)) return;
  const slot=room.slots[to];
  if(room.present(slot) && slot.peer===peer) return slot;
}
function signal(room,from,m) {
  if(room.mode!=='webrtc') return;
  const to=target(room,from,m);
  const {id,kind,sdp,candidate}=m;
  if(!to?.client || to.link==='unsupported' || room.slots[from].link==='unsupported' ||
     typeof id!=='string' || !/^[a-f0-9]{8,32}$/.test(id)) return;
  const out={type:'signal',from,peer:room.slots[from].peer,id,kind};
  if(kind==='ice') {
    if(typeof candidate!=='string' || candidate.length>768 ||
       !candidate.startsWith('candidate:') || /[\r\n]/.test(candidate)) return;
    out.candidate=candidate;
  } else if(kind==='failed') {
    // Let only the host resolve a failure against its current negotiation.
    if(from===room.host) return;
  } else {
    if(kind!==(from===room.host?'offer':'answer') || typeof sdp!=='string' ||
       sdp.length>8192 || !sdp.startsWith('v=0') || !/^m=application /m.test(sdp) ||
       /^m=(?!application )/m.test(sdp)) return;
    out.sdp=sdp;
  }
  emit(to.client,out);
}

// The coordinator also runs the simulation for server rooms.

class Room {
  constructor(code,now,mode='server') {
    this.code=code;
    this.mode=mode;
    this.serial=0;
    this.revision=0;
    this.host=0;
    this.partyAssisted=seats(false);
    this.assisted=seats(false);
    this.slots=seats(null);
    this.ready=seats(false);
    this.options={count:3,difficulty:1,game:''};
    this.stage='lobby';
    this.updated=now;
    this.games=[];
    this.turn=0;
    this.run=0;
    this.stars=seats(0);
    this.scores=seats(0);
    this.round=null;
    this.pendingSounds=[];
    this.countdown=0;
  }
  online() {return this.slots.filter(slot=>slot?.client).length;}
  present(slot) {
    return !!slot?.client || (this.stage==='direct' && !!slot?.signalUntil);
  }
  linking() {
    return this.mode==='webrtc' && this.slots.some((s,i)=>s?.client &&
      (s.link==='unsupported' || (i!==this.host && s.link!=='ready')));
  }
  broadcast(data,optional=false) {
    const encode=RoundSync.encoder(data,this.round);
    for(const [i,slot] of this.slots.entries()) slot?.client?.send(encode(i),optional);
  }
  roomView() {
    const members=this.slots.map(slot=>this.present(slot)?'here':slot?'away':'cpu');
    const active=this.stage==='play'||this.stage==='countdown';
    const direct=this.mode==='webrtc';
    return {type:'room',code:this.code,stage:this.stage,host:this.host,mode:this.mode,
      rematch:this.rematch||undefined,
      peers:direct?this.slots.map(s=>this.present(s)?s.peer:null):undefined,
      links:direct?this.slots.map((s,i)=>!this.present(s)?null:i===this.host && s.link!=='unsupported'?'ready':s.link):undefined,
      members,assisted:this.assisted,partyAssisted:this.partyAssisted,ready:this.ready,options:this.options,run:this.run,turn:this.turn,
      total:this.games.length,game:this.games[this.turn],scores:this.scores,stars:this.stars,
      countdown:this.countdown,round:active?frame(this.round,[],undefined,this.stage==='countdown'):undefined};
  }
  announce() {
    this.revision++;
    this.broadcast(this.roomView());
  }
  syncSeats(replacedHost=false) {
    const previous=this.host;
    const active=i=>!!this.slots[i]?.client;
    if(!this.present(this.slots[this.host])) {
      this.host=this.slots.findIndex((s,i)=>active(i) && (this.mode!=='webrtc' || s.link!=='unsupported'));
      if(this.host<0) this.host=this.slots.findIndex((_,i)=>active(i));
    }
    if(this.mode==='webrtc' && (replacedHost || previous!==this.host)) {
      for(const slot of this.slots) if(slot && slot.link!=='unsupported') slot.link='pending';
      // A new host cannot recover another browser's private simulation.
      // Start just this game again with a fresh run number and the same stars.
      if(this.stage==='direct') {
        this.brief();
        this.rematch=true;
      }
    }
    if(this.round) RoundSync.syncPlayers(this);
    if(this.stage==='brief') this.checkReady();
    this.announce();
  }
  join(client,index,now,request) {
    const renew=request.type==='resume' && request.renew===true;
    const old=this.slots[index];
    const previous=old?.client;
    const slot=renew ? {...old,client,expires:undefined,signalUntil:undefined,resumeByTick:undefined} :
      {token:privateKey(),handoffKey:privateKey(),client,held:0,pressed:0,lastInput:now};
    this.slots[index]=slot;
    const liveHandoff=this.stage==='direct' && old?.signalUntil>now &&
      (index===this.host || old.link==='ready');
    const relink=!renew || (!previous && !liveHandoff) || request.relink===true;
    if(this.mode==='webrtc' && relink) {
      slot.peer=++this.serial;
      slot.link=request.rtc===false?'unsupported':'pending';
    }
    if(previous) previous.room=null;
    client.room=this;client.seat=index;
    // Routine socket renewal is not player activity.
    if(!old || old.expires<=now) this.updated=now;
    emit(client,{type:'welcome',code:this.code,seat:index,mode:this.mode,token:slot.token,handoffKey:slot.handoffKey});
    this.syncSeats(index===this.host && !!old && relink);
    if(previous) previous.close(renew?1012:4001,renew?'Renewed':'Replaced');
  }
  remove(client,now,voluntary) {
    const index=client.seat;
    const slot=this.slots[index];
    if(slot?.client!==client) return;
    client.room=null;
    if(voluntary) this.slots[index]=null;
    else {
      slot.client=null;
      slot.expires=now+REJOIN_MS;
      if(this.stage==='direct') slot.signalUntil=now+SIGNAL_GRACE_MS;
      // A short phone reload must not add a bot's stroke or answer.
      if(this.stage==='play') slot.resumeByTick=this.round.tick+RoundSync.RECONNECT_TICKS;
      slot.pressed=slot.held=0;
      slot.stick=slot.flick=null;
      slot.taps=null;
    }
    this.ready[index]=false;
    this.syncSeats();
  }
  brief() {
    this.rematch=false;
    this.stage='brief';this.run++;
    this.ready=seats(false);
    this.assisted=seats(false);
    this.round=null;
    this.pendingSounds=[];
    this.scores=seats(0);
    this.countdown=0;
    for(const slot of this.slots) if(slot) {
      slot.held=slot.pressed=0;
      delete slot.resumeByTick;
      slot.stick=slot.flick=slot.taps=null;
    }
  }
  checkReady() {
    if(!this.online() || this.linking() || !this.slots.every((slot,i)=>!slot?.client || this.ready[i])) return;
    this.rematch=false;
    if(this.mode==='webrtc') {
      // Only the host starts a simulation. The coordinator keeps the party
      // and roster, so there is no board to send through Vercel.
      this.stage='direct';
      return;
    }
    RoundSync.begin(this,this.games[this.turn],this.options.difficulty,seed());
  }
  action(client,message,now) {
    const {type}=message;
    const i=client.seat, slot=this.slots[i];
    if(slot?.client!==client) return;
    if(type==='signal') return signal(this,i,message);
    if(type==='wire' || type==='retry-direct' || type==='use-server') {
      if(this.mode!=='webrtc') return;
      if(type==='wire') {
        const dest=target(this,i,message);
        if(i!==this.host || !dest || dest.link==='unsupported' || !['pending','ready','failed'].includes(message.state)
           || dest.link===message.state) return;
        dest.link=message.state;
      } else if(type==='retry-direct') {
        let changed=false;
        for(const [j,s] of this.slots.entries()) {
          if(j===this.host || !s?.client || s.link!=='failed' || (i!==this.host && i!==j)) continue;
          s.peer=++this.serial;s.link='pending';changed=true;
        }
        if(!changed) return;
      } else {
        if(i!==this.host) return problem(client,'host');
        if(!['lobby','brief'].includes(this.stage)) return;
        this.mode='server';
      }
      if(this.stage==='brief') this.checkReady();
      this.announce();
      return;
    }
    if(type==='finish') {
      if(this.mode!=='webrtc' || this.stage!=='direct' || this.run!==message.run || this.host!==i) return;
      const {scores,assisted}=message;
      if(!Array.isArray(scores) || scores.length!==SEATS ||
         !scores.every(x=>Number.isSafeInteger(x) && x>=0 && x<10000) ||
         !Array.isArray(assisted) || assisted.length!==SEATS || !assisted.every(x=>typeof x==='boolean')) return;
      for(let j=0;j<SEATS;j++) if(assisted[j]) this.assisted[j]=this.partyAssisted[j]=true;
      return this.finish(scores,now);
    }
    if(type==='input') return RoundSync.input(this,i,message,now);
    // A repeated Next can mean the result changed but its reply was lost.
    // Confirm the current board for this seat without advancing or broadcasting.
    if(type==='next' && Number.isSafeInteger(message.run) && message.run>0 && message.run<=this.run &&
       (i!==this.host || this.stage!=='result' || message.run!==this.run))
      return client.send(RoundSync.encoder(this.roomView(),this.round)(i));
    if(type==='ready' && this.stage==='brief' && message.run===this.run) {
      if(this.ready[i]) return;
      this.ready[i]=true;
      this.checkReady();
    } else {
      if(i!==this.host) return problem(client,'host');
      if(type==='configure' && this.stage==='lobby') {
        const {count,difficulty,game}=message;
        if(!rounds.includes(count) || ![0,1,2].includes(difficulty) ||
          !(game==='' || catalog.some(g=>g.id===game))) return problem(client,'settings');
        this.options={count,difficulty,game};
      } else if(type==='start' && this.stage==='lobby') {
        if(this.online()<2) return problem(client,'alone');
        if(this.linking()) return problem(client,'linking');
        this.games=this.options.game?[this.options.game]:Game.playlist(this.options.count,seed());
        this.turn=0;
        this.stars=seats(0);this.partyAssisted=seats(false);
        this.brief();
      } else if(type==='next' && this.stage==='result' && message.run===this.run) {
        if(this.turn+1===this.games.length) this.stage='final';
        else {this.turn++;this.brief();}
      } else if(type==='lobby' && this.stage==='final') {
        this.stage='lobby'; this.games=[];this.turn=0;this.round=null;
        this.ready=seats(false);this.stars=seats(0);this.scores=seats(0);
      } else return;
    }
    this.updated=now;
    this.announce();
  }
  tick(now) {
    if(RoundSync.resumeDue(this)) this.syncSeats();
    const m=RoundSync.advance(this,now);
    if(!m) return;
    if(m.type==='play') this.announce();
    else if(m.type==='finish') this.finish(m.scores,now);
    else this.broadcast(m,m.optional);
  }
  finish(scores,now) {
    this.scores=scores;
    this.stars=Game.addScores(this.stars,scores);
    this.stage='result';
    this.updated=now;
    this.announce();
  }
  // Save the two random streams as integers so a replacement worker can
  // continue the same question, physics and computer decisions mid-round.
  snapshot() {
    const {slots,round,...state}=this;
    const live=round && ['countdown','play'].includes(this.stage);
    return JSON.parse(JSON.stringify({...state,
      slots:slots.map(slot=>slot && {token:slot.token,handoffKey:slot.handoffKey,expires:slot.expires,
        signalUntil:slot.signalUntil,resumeByTick:slot.resumeByTick,peer:slot.peer,link:slot.link}),
      round:live?{...round,game:undefined,rng:round.rng.state(),botRng:round.botRng.state()}:null
    }));
  }
  static restore(state,savedAt) {
    const room=Object.assign(new Room(state.code,savedAt),structuredClone(state));
    room.slots=room.slots.map(slot=>slot && {
      signalUntil:room.stage==='direct' && !slot.expires?savedAt+SIGNAL_GRACE_MS:undefined,
      ...slot,client:null,expires:slot.expires??savedAt+REJOIN_MS,held:0,pressed:0,lastInput:0
    });
    room.ready=seats(false);
    if(room.round) {
      const r=room.round;
      r.game=catalog.find(g=>g.id===r.id);
      if(r.game.quiz && room.stage==='play') {
        // Worker replacement disconnects the saved live clients together.
        // Give those seats the usual control-free rejoin window.
        for(const [i,slot] of room.slots.entries()) if(slot && !state.slots[i].expires)
          slot.resumeByTick=r.tick+RoundSync.RECONNECT_TICKS;
      }
      // A renewal can pick up a checkpoint from the previous deployment.
      // Preserve scores and the holder, discard the former fixed fuse.
      if(r.game.bombs && r.phaseTick===undefined) {
        delete r.fuse;delete r.arrival;delete r.previous;
        r.remaining=null;r.phaseTick=r.tick;r.flight=0;r.recipient=-1;
      }
      r.rng=Game.random(r.rng);r.botRng=Game.random(r.botRng);
      if(r.id==='memory' && !r.patterns) room.pendingSounds=[];
      room.round=Game.restoreRules(r);
    }
    return room;
  }
  sweep(now) {
    let changed=false;
    for(const [i,slot] of this.slots.entries()) {
      if(slot && !slot.client && now>=slot.signalUntil) {
        delete slot.signalUntil;changed=true;
      }
      if(slot && !slot.client && now>=slot.expires) {
        this.slots[i]=null;changed=true;
      }
    }
    if(!this.slots.some(Boolean)) return false;
    if(now-this.updated>IDLE_MS) {
      for(const slot of this.slots) if(slot?.client) {
        slot.client.room=null;
        slot.client.close(4002,'Idle');
      }
      return false;
    }
    if(changed) this.syncSeats();
    return true;
  }
}

class Lobby {
  constructor({limit=48,now=()=>Date.now()}={}) {
    this.rooms=new Map();
    this.limit=limit;
    this.now=now;
  }
  message(client,m) {
    if(!m || typeof m!=='object' || Array.isArray(m)) return;
    if(m.type==='ping') return emit(client,{type:'pong'});
    const now=this.now();
    if(client.room) {
      if(m.type==='leave') return this.drop(client,true);
      return client.room.action(client,m,now);
    }
    if(m.type==='create') {
      if(m.mode!==undefined && !['webrtc','server'].includes(m.mode)) return problem(client,'settings');
      if(this.rooms.size>=this.limit) return problem(client,'busy');
      let code=roomCode();
      while(this.rooms.has(code)) code=roomCode();
      const room=new Room(code,now,m.mode);
      this.rooms.set(code,room);
      return room.join(client,0,now,m);
    }
    if(m.type!=='join' && m.type!=='resume') return problem(client,'missing');
    const room=this.rooms.get(m.code);
    if(!room) return problem(client,'missing');
    if(m.type==='resume') {
      const seat=room.slots.findIndex(slot=>matchesSeat(slot,m) && (slot.client || slot.expires>now));
      if(seat<0) return problem(client,'expired');
      return room.join(client,seat,now,m);
    }
    if(room.stage!=='lobby') return problem(client,'started');
    const free=room.slots.findIndex(slot=>!slot || (!slot.client && slot.expires<=now));
    if(free<0) return problem(client,'full');
    return room.join(client,free,now,m);
  }
  drop(client,voluntary=false) {
    const room=client.room;
    if(!room) return;
    room.remove(client,this.now(),voluntary);
    if(!room.slots.some(Boolean)) this.rooms.delete(room.code);
  }
  step() {
    const now=this.now();
    for(const room of this.rooms.values()) room.tick(now);
  }
  sweep() {
    const now=this.now();
    for(const [code,room] of this.rooms) if(!room.sweep(now)) this.rooms.delete(code);
  }
}
module.exports={Lobby,Room,matchesSeat,REJOIN_MS,IDLE_MS,COUNTDOWN,FPS};
