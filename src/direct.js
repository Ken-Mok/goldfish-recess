// Vercel coordinates the party. The host advances a single local round
// and sends its public board over the data channels, never the socket.
class DirectPlay {
  constructor(seat,notify,deliver) {
    this.seat=seat;
    this.notify=notify;
    this.deliver=deliver;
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
      if(!this.playing || info.links[this.seat]!=='ready') {
        this.playing=false;
        this.deliver({...info,stage:'linking'});
      }
      // The first board can arrive before the control message that starts
      // this run. Request a fresh board also after a tab reload or handoff.
      this.links.send(info.host,JSON.stringify({type:'sync',run:info.run}));
      return;
    }
    if(!this.match || previous?.run!==info.run) {
      this.stop();
      const seed=crypto.getRandomValues(new Uint32Array(1))[0];
      this.match=new RoundSync.PeerRound(info,seed);
      this.time=performance.now();this.credit=0;
      this.timer=setInterval(()=>this.step(),1000/Recess.FPS);
    } else this.match.roster(info);
    if(this.result) this.notify(this.result);
    else this.publish(this.match.board());
  }
  step() {
    const now=performance.now();
    this.credit+=Math.min(180,now-this.time)*Recess.FPS/1000;
    this.time=now;
    while(this.credit+1e-8>=1) {
      this.credit--;
      const m=this.match.advance(now);
      if(!m) {
        // The room only needs alternate ticks. Show the in-between step on
        // the host's own screen without sending it over any channel.
        if(this.match.stage==='play') {
          const {round,run}=this.match;
          const view=RoundSync.frame(round,round.signals);
          this.display({type:'frame',run,round:JSON.parse(JSON.stringify(view))});
        }
        continue;
      }
      if(m.type==='finish') {
        clearInterval(this.timer);
        this.result=m;
        this.notify(m);
        return;
      }
      this.publish(m);
    }
  }
  publish(packet) {
    const data=JSON.stringify(packet);
    this.links.broadcast(data,packet.type==='frame');
    // Give the host the same public view. Never let the renderer mutate
    // objects in the private simulation.
    const local=JSON.parse(data);
    // The network packet collects two ticks of sounds. The host already
    // played the first tick, so keep only cues from this step.
    if(local.type==='frame') local.round.signals=this.match.round.signals.map(s=>({...s}));
    this.display(local);
  }
  receive(i,packet) {
    const info=this.info;
    if(info.stage!=='direct' || packet.run!==info.run) return;
    if(this.seat===info.host) {
      if(!this.match?.slots[i]?.client || this.result) return;
      if(packet.type==='sync') this.links.send(i,JSON.stringify(this.match.board()));
      else this.match.input(i,packet,performance.now());
    } else if(i===info.host) this.display(packet);
  }
  display(packet) {
    const {round,type,countdown}=packet;
    if(type==='count') {
      if(this.playing && Number.isInteger(countdown)) this.deliver(packet);
      return;
    }
    if(!['board','frame'].includes(type) || !round || round.id!==this.info.game ||
       !Array.isArray(round.players) || round.players.length!==Recess.SEATS ||
       !round.players.every((p,i)=>p?.i===i && Number.isSafeInteger(p.score)) ||
       !Array.isArray(round.signals) || (round.index!==undefined && !Number.isInteger(round.index))) return;
    if(type==='board') {
      if(!Number.isInteger(countdown) || countdown<0 || countdown>RoundSync.COUNTDOWN) return;
      this.playing=true;
      this.deliver({...this.info,stage:countdown?'countdown':'play',countdown,round});
    } else if(this.playing) this.deliver(packet);
  }
  input(command) {
    if(!this.playing || this.info?.stage!=='direct') return;
    if(this.match) this.match.input(this.seat,command,performance.now());
    else this.links.send(this.info.host,JSON.stringify(command));
  }
  stop() {
    clearInterval(this.timer);
    this.match=this.result=null;this.playing=false;
  }
  close() {this.stop();this.links.close();}
}
