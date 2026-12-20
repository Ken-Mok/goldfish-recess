// Shared rules for the Node server and the browser hosting a WebRTC game.
// A transport owns its connections and binds each incoming command to a seat.
const RoundSync = (() => {
  'use strict';
  const Game=typeof module==='undefined'?Recess:require('./game.js');
  const {SEATS}=Game;
  const COUNTDOWN=136;
  const RECONNECT_TICKS=Game.FPS*1.5;
  const isMask=(n,keys)=>Number.isInteger(n) && n>=0 && n<=keys && !(n&~keys);

  function quizFrame(round,signals,waiting) {
    let quiz=null;
    if(!waiting) {
      // The offline view knows the source card ID for seeded checks. The
      // renderer and wire only need its current position in the round.
      const {id,...visible}=Game.quizView(round);
      quiz=visible;
    }
    const cues=quiz?.reveal && signals.some(s=>s.type==='quiz-reveal')?
      [{type:'quiz-reveal',outcome:quiz.reveal.outcome}]:[];
    return {id:round.id,players:round.players.map(({i,cpu,score})=>({i,cpu,score})),quiz,signals:cues};
  }

  // Broadcast only state used to draw the current frame. Keep future questions,
  // private votes, seeds and computer decisions with the simulation.
  function frame(round,signals=[],seat,waiting=false) {
    if(round.game.quiz) return quizFrame(round,signals,waiting);
    const {id,phase,time}=round;
    const shown=phase==='reveal';
    const {game,fieldVersion,rng,botRng,menu,targets,decoys,biteAt,phaseTick,lightPlan,nextWave,sequence,patterns,answer,players,objects,...view}=round;
    if(id==='lights') delete view.switch;
    if(id==='memory') {
      // sequence is also seat zero's answer row. Keep the shared board
      // blank, including any pitched note from a shared-row checkpoint.
      view.sequence=shown?sequence:sequence.map(()=>0);
      if(shown && patterns) view.patterns=patterns;
      if(!shown) signals=signals.map(s=>s.type==='note'||s.type==='cue'?{type:'cue'}:s);
    }
    if(id==='math' && shown) view.answer=answer;
    view.objects=id==='music'?objects.filter(o=>o.at>=time-.25 && o.at<=time+2.5):objects;
    view.players=players.map(p=>{
      const {goal,goalY,think,plan,catchAt,aim,jumpAt,skew,firing,played,stroke,side,rowedAt,redX,redY,redHeld,...v}=p;
      if(!shown && id==='math') v.answer=!!v.answer;
      // The board may show how many inputs arrived, never the choices or
      // their correctness before the answer window closes.
      if(id==='memory' && !shown) v.answers=p.answers.map(()=>0);
      if(id==='orders') {
        // Collected items are checkmarks. Every ticket still shows the
        // remaining ingredients and the highlighted next position.
        v.order=p.order.map((food,i)=>i<p.cursor?0:food);
        delete v.orders;
      }
      if(id==='hoops') {
        // Every viewer needs a gauge over each ball holder. The next
        // target is already in the simulation when the shot leaves.
        if(!p.hasBall) {delete v.target;delete v.charge;delete v.catchTick;}
        delete v.shots;delete v.reachAt;delete v.cd;
        delete v.lastTarget;delete v.power;delete v.made;delete v.narrow;
      }
      return v;
    });
    view.signals=signals;
    return forSeat(round,view,seat);
  }

  function forSeat(round,view,seat) {
    if(round.id==='memory' && view.phase==='show' && view.display>=0) {
      if(!Number.isInteger(seat) || !round.players[seat]) return view;
      const row=round.patterns?round.patterns[seat]:round.sequence;
      const pitch=row?.[view.display];
      if(!pitch) return view;
      const sequence=view.sequence.slice();
      sequence[view.display]=pitch;
      const signals=view.signals.map(s=>s.type==='cue'?{type:'note',pitch}:s);
      return {...view,sequence,signals};
    }
    if(round.id!=='hoops') return view;
    const p=round.players[seat];
    if(!p || p.hasBall || (!p.cd && !(p.reachAt>round.tick))) return view;
    const players=view.players.slice();
    const {cd,lastTarget,power,made,narrow,reachAt}=p;
    const cue=cd?{cd,lastTarget,power,made,narrow}:{reachAt};
    players[seat]={...players[seat],...cue};
    return {...view,players};
  }

  // Delivery priority stays local. Reuse the common payload for all
  // seats without a personal cue.
  function encoder({optional,...packet},round) {
    let shared;
    return seat=>{
      const view=packet.round && forSeat(round,packet.round,seat);
      if(view!==packet.round) return JSON.stringify({...packet,round:view});
      return shared??=JSON.stringify(packet);
    };
  }

  function begin(s,id,difficulty,seed) {
    s.stage='countdown';
    s.countdown=COUNTDOWN;
    s.round=Game.create(id,{humans:SEATS,difficulty,seed});
    for(const p of s.round.players) {
      p.cpu=!s.slots[p.i]?.client;
      if(p.cpu && s.round.game.quiz) Game.quizTakeover(s.round,p);
    }
  }
  function syncPlayers(s) {
    for(const p of s.round.players) {
      const slot=s.slots[p.i];
      const cpu=!slot?.client && !(slot?.resumeByTick>s.round.tick);
      if(cpu && !p.cpu) {
        if(s.stage==='play') s.assisted[p.i]=s.partyAssisted[p.i]=true;
        p.think=.28;
        if(s.round.id==='music') p.played=s.round.objects.filter(o=>o.at<s.round.time).length;
        if(s.round.game.quiz) Game.quizTakeover(s.round,p);
      }
      p.cpu=cpu;
    }
  }
  function resumeDue(s) {
    return s.stage==='play' && s.slots.some(slot=>slot?.resumeByTick===s.round.tick);
  }
  const choice=bit=>bit===Game.LEFT || bit===Game.ACTION || bit===Game.RIGHT;
  function vote(round,slot,i,{question,taps}) {
    // The transport has already assigned i and checked the run. Accept the
    // first physical edge for this question, then grade on the next host tick.
    if(round.phase!=='answer' || question!==round.index || round.players[i].pick!==null ||
       slot.vote || !Array.isArray(taps) || !taps.length || taps.length>6 || !taps.every(choice)) return;
    slot.vote={question,bit:taps[0]};
  }
  function input(s,i,message,now) {
    const slot=s.slots[i];
    if(!slot?.client || s.stage!=='play' || message?.type!=='input' || message.run!==s.run) return;
    if(s.round.game.quiz) return vote(s.round,slot,i,message);
    const {keys,steer}=s.round.game;
    if(!isMask(message.held,keys) || !isMask(message.pressed,keys)) return;
    const {stick}=message;
    if(stick!==undefined && (!steer || !Array.isArray(stick) || stick.length!==2 ||
       !stick.every(n=>Number.isInteger(n) && Math.abs(n)<=100) ||
       !Game.stickKeys(stick) || Game.stickKeys(stick)!==(message.held&steer))) return;
    // Several changes may arrive in the same tick. Replace a superseded
    // movement vector while keeping short action and trick taps.
    if(message.held&steer) {
      slot.pressed&=~steer;
      slot.flick=stick;
    }
    slot.stick=stick;
    slot.held=message.held;
    slot.pressed|=message.pressed;
    // Multiple taps can arrive between ticks on either transport.
    if(s.round.id==='memory' && (message.pressed&(Game.LEFT|Game.RIGHT|Game.ACTION))) {
      slot.taps??=[];
      if(slot.taps.length<s.round.sequence.length) slot.taps.push(message.pressed);
    }
    slot.lastInput=now;
  }
  const mathAnswers=state=>state.players.reduce((n,p)=>p.answer?n+1:n,0);
  function advance(s,now) {
    if(s.stage==='countdown') {
      s.countdown--;
      if(!s.countdown) {
        s.stage='play';
        for(const p of s.round.players) if(p.cpu) s.assisted[p.i]=s.partyAssisted[p.i]=true;
        return {type:'play'};
      }
      if([96,56,17].includes(s.countdown)) return {type:'count',run:s.run,countdown:s.countdown};
      return;
    }
    if(s.stage!=='play') return;
    const state=s.round;
    const quiz=state.game.quiz;
    const commands=s.slots.map(slot=>{
      if(!slot?.client) return null;
      if(quiz) {
        const pending=slot.vote;
        slot.vote=null;
        return pending?.question===state.index?{taps:[pending.bit]}:null;
      }
      if(now-slot.lastInput>1400) {
        slot.held=0;slot.stick=slot.flick=null;
      }
      const command={pressed:slot.pressed,held:slot.held|slot.pressed};
      // A touch and release can fit inside one tick. Apply that flick once.
      if(slot.stick || slot.flick) {
        command.stick=slot.stick || slot.flick;
        command.held=(command.held&~state.game.steer)|Game.stickKeys(command.stick);
      }
      slot.flick=null;
      if(slot.taps) {command.taps=slot.taps;slot.taps=null;}
      slot.pressed=0;
      return command;
    });
    // Memory signals every accepted entry. Maths records an answer silently,
    // so compare the count before and after the step, including CPU answers.
    const {id,phase,index,display}=state;
    const chalkboard=quiz || id==='memory' || id==='math';
    const answers=id==='math' && mathAnswers(state);
    Game.step(state,commands);
    s.pendingSounds.push(...state.signals);
    if(state.done) return {type:'finish',run:s.run,scores:state.players.map(p=>p.score),assisted:s.assisted};
    // Routine chalkboard updates run at 12 Hz. Send one reliable frame on the
    // exact step of any change, even if a routine board was also due.
    const event=chalkboard && (s.pendingSounds.length>0 || phase!==state.phase || index!==state.index ||
      display!==state.display || (id==='math' && answers!==mathAnswers(state)));
    if(event || state.tick%(chalkboard?5:2)===0) {
      const sounds=s.pendingSounds;
      s.pendingSounds=[];
      if(s.slots.some(slot=>slot?.client)) return {type:'frame',run:s.run,round:frame(state,sounds),optional:!event};
    }
  }

  // Only the hosting tab has a PeerRound. It has no rejoin credentials.
  const connectedSlot=client=>({client,held:0,pressed:0,lastInput:0});
  class PeerRound {
    constructor(info,seed) {
      this.run=info.run;
      this.pendingSounds=[];
      this.slots=Array(SEATS).fill(null);
      this.assisted=info.assisted.slice();
      this.partyAssisted=info.partyAssisted.slice();
      this.roster(info);
      begin(this,info.game,info.options.difficulty,seed);
    }
    roster(info) {
      this.slots=info.links.map((link,i)=>{
        const old=this.slots[i],client=info.peers[i];
        // A tab refresh briefly renegotiates the channel. Release held
        // controls now, but don't let a bot act during a quick rejoin.
        if(link==='pending' && this.stage==='play')
          return old?.client?{resumeByTick:this.round.tick+RECONNECT_TICKS}:old;
        if(link!=='ready') return null;
        return old?.client===client?old:connectedSlot(client);
      });
      if(this.round) syncPlayers(this);
    }
    releaseInputs() {
      // Drop queued taps and stick flicks as well as held keys. A seat
      // waiting for its reconnect keeps the original takeover deadline.
      this.slots=this.slots.map(slot=>slot?.client?connectedSlot(slot.client):slot);
    }
    input(i,m,now) {input(this,i,m,now);}
    board() {return {type:'board',run:this.run,countdown:this.countdown,
      round:frame(this.round,[],undefined,this.stage==='countdown')};}
    advance(now) {
      if(resumeDue(this)) syncPlayers(this);
      const packet=advance(this,now);
      if(packet?.type==='play') return this.board();
      if(packet?.type==='finish') this.stage='result';
      return packet;
    }
  }
  return {COUNTDOWN,RECONNECT_TICKS,frame,encoder,begin,syncPlayers,resumeDue,input,advance,PeerRound};
})();
if(typeof module!=='undefined' && module.exports) module.exports=RoundSync;
