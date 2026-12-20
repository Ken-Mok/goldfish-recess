// Vercel coordinates the party. The host advances a single local round
// and sends its public board over the data channels, never the socket.
class DirectPlay {
  constructor(seat,notify,deliver) {
    this.seat=seat;
    this.notify=notify;
    this.deliver=deliver;
    this.hidden=!!globalThis.document?.hidden;
    this.links=new PeerLinks.Links(seat,notify,(i,m)=>this.receive(i,m));
  }
  update(info) {
    const previous=this.info;
    this.info=info;
    this.links.update(info);
    if(info.stage!=='direct') {
      this.stop();
      this.deliver(info);
      return;
    }
    if(this.seat!==info.host) {
      if(this.match) this.stop();
      if(!this.playing || info.links[this.seat]!=='ready') {
        this.playing=false;
        this.deliver({...info,stage:'linking'});
      }
      // The first board can arrive before the control message that starts
      // this run. Request a fresh board also after a tab reload or handoff.
      this.sync();
      return;
    }
    if(!this.match || previous?.run!==info.run) {
      this.stop();
      const seed=crypto.getRandomValues(new Uint32Array(1))[0];
      this.match=new RoundSync.PeerRound(info,seed);
      this.time=performance.now();this.credit=0;
      this.timer=setInterval(()=>this.step(),1000/Recess.FPS);
      this.requestWakeLock();
    } else this.match.roster(info);
    if(this.result) this.notify(this.result);
    else this.publish(this.board());
  }
  sync() {
    this.links.send(this.info.host,JSON.stringify({type:'sync',run:this.info.run}));
  }
  board(packet=this.match.board()) {
    return {...packet,paused:this.hidden,epoch:this.epoch};
  }
  // Try once per visible hosting period. A denial or OS release never
  // interrupts the round or starts a retry loop.
  async requestWakeLock() {
    if(this.hidden || this.wake) return;
    const request=this.wake={};
    try {
      const lock=await globalThis.navigator?.wakeLock?.request('screen');
      // A later round or return to the tab can already own a different lock.
      if(this.wake!==request) return await lock?.release();
      if(!lock || lock.released) {this.wake=null;return;}
      request.lock=lock;
      lock.addEventListener?.('release',()=>{
        if(this.wake===request) this.wake=null;
      },{once:true});
    } catch {
      if(this.wake===request) this.releaseWakeLock();
    }
  }
  async releaseWakeLock() {
    const lock=this.wake?.lock;
    this.wake=null;
    if(lock && !lock.released) try {await lock.release();} catch {}
  }
  visibility(hidden) {
    if(this.hidden===hidden) return;
    this.hidden=hidden;
    if(!this.match || this.result) return;
    // A tap already on the wire can arrive after the host returns. Only
    // clients that have seen the resumed board can send fresh controls.
    if(hidden) {
      this.releaseWakeLock();
      this.match.releaseInputs();
    } else {
      this.requestWakeLock();
      this.epoch++;
    }
    this.time=performance.now();this.credit=0;
    this.publish(this.board());
  }
  waiting(now) {
    // A frozen host may never have sent a pause. Silence alone tells a
    // guest only that the next update is overdue.
    return this.playing && !this.match && !this.paused && now-this.received>2000;
  }
  step() {
    if(!this.match || this.hidden || this.result) return;
    const now=performance.now();
    this.credit+=Math.min(180,now-this.time)*Recess.FPS/1000;
    this.time=now;
    while(this.credit+1e-8>=1) {
      this.credit--;
      const m=this.match.advance(now);
      if(!m) {
        // The room only needs selected ticks. Show the in-between step on
        // the host's own screen without sending it over any channel.
        if(this.match.stage==='play' && !this.match.round.game.quiz) {
          const {round,run}=this.match;
          const view=RoundSync.frame(round,round.signals,this.seat);
          this.display({type:'frame',run,round:JSON.parse(JSON.stringify(view))});
        }
        continue;
      }
      if(m.type==='finish') {
        clearInterval(this.timer);
        this.releaseWakeLock();
        this.result=m;
        this.notify(m);
        return;
      }
      this.publish(m.type==='board'?this.board(m):m);
    }
  }
  publish(packet) {
    const encode=RoundSync.encoder(packet,this.match.round);
    this.links.broadcast(encode,packet.optional);
    // Give the host the same public view. Never let the renderer mutate
    // objects in the private simulation.
    const local=JSON.parse(encode(this.seat));
    // The host already played any intervening ticks. Keep only cues from
    // this step, with the host's own pitch for a memory prompt.
    if(local.type==='frame') {
      const count=this.match.round.signals.length;
      local.round.signals=count?local.round.signals.slice(-count):[];
    }
    this.display(local);
  }
  receive(i,packet) {
    const info=this.info;
    if(info.stage!=='direct' || packet.run!==info.run) return;
    if(this.seat===info.host) {
      if(!this.match?.slots[i]?.client || this.result) return;
      if(packet.type==='sync') this.links.send(i,RoundSync.encoder(this.board(),this.match.round)(i));
      else if(!this.hidden && (packet.epoch??0)===this.epoch)
        this.match.input(i,packet,performance.now());
    } else if(i===info.host) {
      // If the resume board went missing, request the current controls
      // epoch before accepting new taps or playing countdown cues.
      if(this.paused && (packet.type==='frame' || packet.type==='count')) {
        const now=performance.now();
        if(!this.syncAt || now>=this.syncAt) {
          this.syncAt=now+500;
          this.sync();
        }
      } else this.display(packet);
    }
  }
  display(packet) {
    const {round,type,countdown}=packet;
    if(type==='count') {
      if(this.playing && Number.isInteger(countdown)) {
        this.received=performance.now();
        this.deliver(packet);
      }
      return;
    }
    if(!['board','frame'].includes(type) || !round || round.id!==this.info.game ||
       !Array.isArray(round.players) || round.players.length!==Recess.SEATS ||
       !round.players.every((p,i)=>p?.i===i && Number.isSafeInteger(p.score)) ||
       !Array.isArray(round.signals) || (round.index!==undefined && !Number.isInteger(round.index))) return;
    this.received=performance.now();
    if(type==='board') {
      if(!Number.isInteger(countdown) || countdown<0 || countdown>RoundSync.COUNTDOWN) return;
      const epoch=packet.epoch??0;
      if(!Number.isSafeInteger(epoch) || epoch<0) return;
      this.playing=true;
      this.syncAt=0;
      this.paused=packet.paused===true;
      this.epoch=epoch;
      this.deliver({...this.info,stage:countdown?'countdown':'play',countdown,round,paused:this.paused,epoch});
    } else if(this.playing) this.deliver(packet);
  }
  input(command) {
    if(!this.playing || this.paused || this.hidden || this.info?.stage!=='direct') return;
    if(this.match) this.match.input(this.seat,command,performance.now());
    else this.links.send(this.info.host,JSON.stringify(this.epoch?{...command,epoch:this.epoch}:command));
  }
  stop() {
    clearInterval(this.timer);
    this.releaseWakeLock();
    this.match=this.result=null;this.playing=false;
    this.epoch=0;this.paused=false;
  }
  close() {this.stop();this.links.close();}
}
