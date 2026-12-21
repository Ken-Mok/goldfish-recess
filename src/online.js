// A room invitation contains only its public code. A private rejoin key stays in this tab.
const Online = (() => {
  'use strict';
  const site='https://goldfish-recess.vercel.app/';
  const SEAT_RETRY_MS=42000;
  const valid=code=>/^[A-HJ-NP-Z2-9]{6}$/.test(code);
  // Copied links offer a choice of modes. A room QR is an explicit join.
  const scanned=()=>location.hash.startsWith('#join=');
  const invited=()=>scanned() || location.hash.startsWith('#room=') ? location.hash.slice(6).toUpperCase() : '';
  const available=()=>['https:','http:'].includes(location.protocol) && 'WebSocket' in window;
  const invite=code=>location.origin+'/#room='+code;
  const scanLink=code=>location.origin+'/#join='+code;
  const storageKey=code=>'goldfish.seat.'+code;
  function remember(code,token) {
    try {
      if(token) sessionStorage.setItem(storageKey(code),token);
      else sessionStorage.removeItem(storageKey(code));
    } catch {} // Reconnect in memory when tab storage is disabled.
  }
  function recall(code) {
    try {return sessionStorage.getItem(storageKey(code));} catch {return null;}
  }
  const canResume=code=>valid(code) && !!recall(code);
  function setHash(hash='') {
    if(available()) history.replaceState(null,'',location.pathname+location.search+hash);
  }
  class Connection {
    constructor(code,handlers,mode=PeerLinks.supported()?'webrtc':'server') {
      this.handlers=handlers;
      this.mode=mode;
      this.code=code;
      this.token=code && recall(code);
      // This key lives only in the current page, including through a lost
      // socket. A tab reload must use the single-use seat key instead.
      this.handoffKey=null;
      this.seat=-1;
      this.room=null;
      this.deadline=0;
      this.attempt=0;
      this.held=0;
    }
    // Open the next socket first and retire the old one after acknowledgement.
    // A direct room can stagger these handoffs independently of game timing.
    connect(renew=false) {
      if(!renew && this.deadline && Date.now()>=this.deadline) return this.end('expired');
      const url=new URL('/api/socket',location.href);
      url.protocol=location.protocol==='https:'?'wss:':'ws:';
      let socket,firstRoom=true;
      try {socket=new WebSocket(url);}
      catch {if(!renew) this.retrySeat();return;}
      if(renew) {
        this.pending=socket;
        this.renewTimeout=setTimeout(()=>this.cancelRenewal(),8000);
      } else this.monitor(socket);
      socket.onopen=()=>{
        if(this.socket!==socket && this.pending!==socket) return;
        const {code,token,handoffKey}=this;
        const request=handoffKey ? {type:'resume',code,token:handoffKey,renew:true} :
          token ? {type:'resume',code,token} : code ? {type:'join',code} : {type:'create',mode:this.mode};
        if(!PeerLinks.supported()) request.rtc=false;
        if(handoffKey && !this.direct && this.mode==='webrtc') request.relink=true;
        socket.send(JSON.stringify(request));
      };
      socket.onmessage=event=>{
        const m=JSON.parse(event.data);
        if(this.pending===socket) {
          if(m.type!=='welcome') {this.cancelRenewal();return;}
          const old=this.socket;
          clearTimeout(this.renewTimeout);
          this.pending=null;
          this.monitor(socket);
          old?.close();
        }
        if(this.socket!==socket) return;
        this.received=Date.now();
        if(m.type==='welcome') {
          if(this.code!==m.code || this.seat!==m.seat) this.nextIntent=null;
          this.welcomedSocket=socket;
          this.held=0;this.stick=null;this.deadline=0;this.attempt=0;this.seat=m.seat;
          this.code=m.code;this.token=m.token;
          this.mode=m.mode||'server';
          this.handoffKey=m.handoffKey || null;
          remember(m.code,m.token);setHash('#room='+m.code);
        } else if(m.type==='error') {
          if(m.code==='host') this.nextIntent=null;
          if(this.room && !firstRoom) this.handlers.error(m.code);
          // A fresh worker can briefly miss the room during a handoff. Only
          // retry a previously accepted seat, never a new scan or bad key.
          else if(this.token && ['missing','network','busy'].includes(m.code))
            this.disconnected(socket,1012);
          else this.end(m.code);
        } else if(m.type==='signal') {
          this.direct?.links.accept(m);
        } else if(m.type==='room') {
          if(this.nextIntent && (m.stage!=='result' || m.run!==this.nextIntent.run || m.host!==this.seat))
            this.nextIntent=null;
          // A drop clears Ready on the server. Restore only the choice that
          // the player already made in this round, once per new connection.
          if(firstRoom && m.stage==='brief' && this.readyRun===m.run && !m.ready[this.seat])
            this.send({type:'ready',run:m.run});
          firstRoom=false;
          this.mode=m.mode||'server';
          if(this.mode==='webrtc') {
            this.direct??=new DirectPlay(this.seat,packet=>this.send(packet),packet=>this.deliver(packet));
            this.direct.update(m);
          } else {
            this.direct?.close();this.direct=null;
            this.deliver(m);
          }
        } else if(this.mode==='server') this.deliver(m);
      };
      socket.onclose=e=>{
        if(this.pending===socket) this.cancelRenewal();
        else if(!this.pending) this.disconnected(socket,e.code);
      };
    }
    deliver(m) {
      if(m.type==='room') {
        const old=this.room;
        this.room=m;
        if(m.stage!=='play' || m.paused || old?.epoch!==m.epoch) {this.held=0;this.stick=null;}
        this.handlers.room(m,old);
      } else if(m.type==='count' && this.room?.stage==='countdown') {
        this.room.countdown=m.countdown;
        this.handlers.count(m.countdown);
      } else if(m.type==='frame' && this.room?.stage==='play' && m.run===this.room.run) {
        this.room.round=m.round;
        this.handlers.frame(m.round);
      }
    }
    monitor(socket) {
      this.socket=socket;
      const started=this.received=Date.now();
      let pingAt=started;
      clearInterval(this.heartbeat);
      this.heartbeat=setInterval(()=>{
        const now=Date.now(),silent=now-this.received,age=now-started;
        // A sleeping tab can miss several checks. Give a still-open socket
        // one ping and a chance to answer before tearing down the peer game.
        if((!this.room || this.deadline) && (age>10000 || (this.deadline && now>=this.deadline)))
          return this.disconnected(socket,1006);
        if(silent>12000 && !this.pending && pingAt>this.received) return this.disconnected(socket,1006);
        if(silent>5000) {pingAt=now;this.send({type:'ping'});}
        const canRotate=this.mode==='webrtc' || !['play','countdown'].includes(this.room?.stage);
        if(this.room && !this.pending && ((canRotate && age>231000+this.seat*5200) || age>280000))
          this.connect(true);
        this.retryNext(now);
      },2500);
    }
    cancelRenewal() {
      clearTimeout(this.renewTimeout);
      const pending=this.pending;
      this.pending=null;
      pending?.close();
      if(this.socket?.readyState===WebSocket.CLOSED) this.disconnected(this.socket,1006);
    }
    disconnected(socket,status) {
      if(this.socket!==socket) return;
      const reason=({4001:'replaced',4002:'idle',1008:'busy'})[status];
      // The live round and peer connections do not need the signaling
      // socket. Keep them during a short interruption in that socket alone.
      this.release(!reason && this.direct?.info?.stage==='direct');
      if(reason) return this.end(reason);
      this.retrySeat();
    }
    retrySeat() {
      if(!this.token) return this.end('network');
      if(!this.deadline) {
        this.deadline=Date.now()+SEAT_RETRY_MS;
        if(!this.room) this.handlers.retry();
      }
      const delay=Math.min(3500,400*2**this.attempt++);
      if(Date.now()+delay>this.deadline) return this.end('expired');
      this.retry=setTimeout(()=>this.connect(),delay);
    }
    end(reason) {
      this.nextIntent=null;
      this.handlers.end(reason);
    }
    next() {
      const room=this.room;
      if(room?.stage!=='result' || room.host!==this.seat || this.nextIntent) return;
      const now=Date.now();
      this.nextIntent={run:room.run,until:now+SEAT_RETRY_MS};
      this.retryNext(now);
    }
    retryNext(now) {
      const intent=this.nextIntent;
      if(!intent) return;
      if(now>=intent.until) this.nextIntent=null;
      // OPEN can precede the welcome. A replay on a welcomed socket is
      // safe because the coordinator advances only the matching result.
      else if(this.socket===this.welcomedSocket) this.send({type:'next',run:intent.run});
    }
    send(packet) {
      if(packet.type==='input' && this.mode==='webrtc') return this.direct?.input(packet);
      if(packet.type==='ready') this.readyRun=packet.run;
      if(this.socket?.readyState===WebSocket.OPEN) this.socket.send(JSON.stringify(packet));
    }
    quizControl({taps}) {
      const room=this.room,quiz=room?.round?.quiz;
      if(room?.stage!=='play' || room.paused || quiz?.phase!=='answer' || quiz.ready[this.seat] || !taps.length) return;
      this.send({type:'input',run:room.run,question:quiz.index,taps});
    }
    control({held,pressed,stick},now) {
      if(this.room?.stage!=='play' || this.room.paused || this.room.round?.quiz) return;
      const old=this.stick;
      const moved=old?.[0]!==stick?.[0] || old?.[1]!==stick?.[1];
      const age=now-this.lastInput;
      // Coalesce only changes going over the network. A direct host can
      // read the latest stick locally on the very next simulation step.
      const local=this.mode==='webrtc' && this.room.host===this.seat;
      if(!local && old && stick && !pressed && age<1000/30 &&
        !((this.held^held)&~this.room.round.game.steer) && old[0]*stick[0]+old[1]*stick[1]>0) return;
      if(pressed || moved || this.held!==held || (held && age>350)) {
        this.held=held;this.stick=stick;this.lastInput=now;
        this.send({type:'input',run:this.room.run,held,pressed,stick:stick||undefined});
      }
    }
    release(keepGame=false) {
      clearTimeout(this.retry);clearInterval(this.heartbeat);
      if(!keepGame) {
        this.direct?.close();this.direct=null;
        this.room=null;this.held=0;this.stick=null;
      }
      const socket=this.socket;
      this.socket=this.welcomedSocket=null;
      this.cancelRenewal();socket?.close();
    }
    leave() {
      this.nextIntent=null;
      this.send({type:'leave'});
      this.release();
      if(this.code && this.token && recall(this.code)===this.token) remember(this.code,null);
      this.handoffKey=null;
      setHash();
    }
  }
  return {site,valid,invited,scanned,canResume,available,invite,scanLink,setHash,Connection};
})();
