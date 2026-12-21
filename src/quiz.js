// The bank stores the correct option's original index. Only view() supplies a board.
function schoolQuiz({choices,FPS,flag},{bank,intro='',...identity}) {
  const answerTicks=480,revealTicks=192,questions=10;
  const game={
    ...identity,quiz:true,keys:7,
    seconds:questions*(answerTicks+revealTicks)/FPS,
    rule:`共 ${questions} 題，每題 ${answerTicks/FPS} 秒。撳 A、B 或 C，揀咗就鎖定。${intro}`,
    tip:'答啱 100 分，最快答啱加 50，連續答啱每三題再加 50。尾題雙倍！'
  };
  function shuffle(items,rng) {
    for(let i=items.length-1;i>0;i--) {
      const j=Math.floor(rng()*(i+1));
      [items[i],items[j]]=[items[j],items[i]];
    }
    return items;
  }
  function takeover(s,p) {
    if(s.phase!=='answer' || p.pick!==null) return;
    const top=[410,307,214][s.difficulty];
    const planned=45+Math.floor(s.botRng()*(top-44));
    p.answerAt=Math.max(planned,s.tick-s.phaseAt+1);
    const offset=s.botRng()<[.35,.56,.75][s.difficulty]?0:1+Math.floor(s.botRng()*2);
    p.plan=choices[(s.deck[s.index].correct+offset)%choices.length];
  }
  function question(s) {
    s.phase='answer';s.phaseAt=s.tick;
    for(const p of s.players) {
      p.pick=null;p.pickAt=null;p.gain=0;
      delete p.bonus;
      if(p.cpu) takeover(s,p);
    }
  }
  const init=s=>{
    s.deck=shuffle(bank.slice(),s.rng).slice(0,questions).map(([id,prompt,options,key,punchline])=>{
      const order=shuffle([0,1,2],s.rng);
      return {id,prompt,options:order.map(i=>options[i]),correct:order.indexOf(key),punchline};
    });
    for(const p of s.players) {p.streak=0;p.previousHeld=0;}
    s.index=0;question(s);
  };
  function reveal(s,elapsed) {
    const {correct}=s.deck[s.index];
    const right=s.players.filter(p=>p.pick===correct);
    const fastest=Math.min(...right.map(p=>p.pickAt));
    const picks=s.players.filter(p=>p.pick!==null).length;
    s.outcome=right.length===1?'sole':picks===0?'all-timeout':
      right.length===0 && picks===s.players.length?'all-wrong':'mixed';
    s.signals.push({type:'quiz-reveal',outcome:s.outcome});
    for(const p of s.players) {
      const hit=p.pick===correct;
      p.streak=hit?p.streak+1:0;
      const base=hit?100:0;
      const speed=hit && p.pickAt===fastest?50:0;
      const streak=p.streak && p.streak%3===0?50:0;
      const multiplier=s.index===questions-1?2:1;
      p.bonus={base,speed,streak,multiplier};
      p.gain=(base+speed+streak)*multiplier;
      p.score+=p.gain;
    }
    s.skipped=(s.skipped||0)+answerTicks-elapsed;
    s.phase='reveal';s.phaseAt=s.tick;
  }
  function bot(s,p) {
    return flag(s.phase==='answer' && s.tick-s.phaseAt===p.answerAt?p.plan:0);
  }
  function lock(p,bit,tick) {
    p.pick=choices.indexOf(bit);p.pickAt=tick;
  }
  function vote(s,i,{question,taps}) {
    const p=s.players[i];
    if(s.phase!=='answer' || question!==s.index || p.pick!==null ||
       !Array.isArray(taps) || !taps.length || taps.length>6) return;
    for(const bit of taps) if(!choices.includes(bit)) return;
    // Receipt commits the choice to this round. The next simulation tick
    // owns its speed credit and any resulting reveal, even after a rejoin.
    lock(p,taps[0],s.tick+1);
  }
  function tick(s,inputs) {
    const elapsed=s.tick-s.phaseAt;
    for(const p of s.players) {
      const cmd=inputs[p.i],held=cmd.held??cmd.pressed??0;
      // The hub supplies ordered physical edges, including taps released
      // between steps. The scalar form requires an unambiguous rising edge.
      const presses=Array.isArray(cmd.taps)?cmd.taps:cmd.pressed&p.previousHeld?[]:[cmd.pressed];
      p.previousHeld=held;
      if(s.phase!=='answer' || p.pick!==null) continue;
      const bit=presses.find(bit=>choices.includes(bit));
      if(bit) lock(p,bit,s.tick);
    }
    if(s.phase==='answer') {
      if(elapsed===answerTicks || s.players.every(p=>p.pick!==null)) reveal(s,elapsed);
    } else if(elapsed===revealTicks && s.index<questions-1) {
      s.index++;question(s);
    }
  }
  function view(s) {
    const {id,prompt,options,correct,punchline}=s.deck[s.index];
    const revealed=s.phase==='reveal';
    const board={id,prompt,options:options.slice(),phase:s.phase,index:s.index,count:questions,
      left:Math.max(0,(revealed?revealTicks:answerTicks)-(s.tick-s.phaseAt)),
      ready:s.players.map(p=>p.pick!==null && p.pickAt<=s.tick)};
    if(revealed) board.reveal={correct,punchline,outcome:s.outcome,
      picks:s.players.map(p=>p.pick),gains:s.players.map(p=>p.gain),
      bonuses:s.players.map(p=>({...p.bonus})),streaks:s.players.map(p=>p.streak)};
    return board;
  }
  return {game,init,bot,tick,view,takeover,vote};
}
if(typeof module!=='undefined' && module.exports) module.exports=schoolQuiz;
