// Deterministic, DOM-free game rules. One step is exactly 1/60 of a second.
const Recess = (() => {
  'use strict';
  const SEATS=4, FPS=60, DT=1/FPS;
  const LEFT=1, RIGHT=2, ACTION=4, UP=8, DOWN=16, TRICK=32;
  const TRICK_TICKS=54, RECHARGE_TICKS=270, PIE_RADIUS=18;
  const choices=[LEFT,ACTION,RIGHT];
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const makeYard=typeof module==='undefined'?schoolYard:require('./yard.js');
  const yard=makeYard({LEFT,RIGHT,UP,DOWN,ACTION,DT,clamp});
  const traffic={coin:1,bigCoin:3,penalty:3};
  const rings={white:2,gold:5,boostTicks:3*FPS};
  const memorySets=[3,4,5,5,6].map(n=>({size:n,show:n*.6+.4,play:n*.62+1.2}));
  const memoryReveal=1.35,perfectBonus=2,mathQuestions=10;
  const catalog=[
    {id:'shells', title:'搶灘執貝殼', icon:'shell', seconds:36, keys:LEFT|RIGHT|UP|DOWN|ACTION,steer:LEFT|RIGHT|UP|DOWN,
      moveLabel:'上下左右走',action:'掟波／吹泡泡',rule:'行埋去執貝殼。執到波撳 ★ 掟最近嘅對手，空手就吹泡泡。',
      tip:'粉紅貝殼 1 分，金色 3 分。見紅圈就走開！大浪嚟就向下走過紅線，捲走要等 2.4 秒先返岸。'},
    {id:'buns', title:'茶點接接樂', icon:'bun', seconds:28,...yard.field(132),trick:'pie',action:'掟批',
      rule:'睇地下落點，跑入圈搶包加 1 分，金星加 3 分。紅圈炸彈扣 2 分！',
      tip:'衝埋去撞開對手，撳 ★ 掟忌廉批。畀批瞄住要走出紅圈。'},
    {id:'lights', title:'紅綠燈衝刺', icon:'light', seconds:28,...yard.field(123),action:'衝刺',
      rule:'綠燈同黃燈都跑得，撳 ★ 衝刺搶金幣，避開雪糕筒。',
      tip:`金幣 ${traffic.coin} 分，大金幣 ${traffic.bigCoin} 分。轉紅燈仲郁扣 ${traffic.penalty} 分，急轉、再郁或者衝刺會再扣。`},
    {id:'hurdles', title:'校運會跳欄', icon:'hurdle', seconds:30,...yard.field(119,[20,77,348,193]),action:'跳起',
      rule:'行綠色捷徑，或者撳 ★ 跳過欄架。',
      tip:'跳欄 2 分，捷徑 1 分，第一個搶到星再加 3 分！滾波可以撳「擋」或者跳過。'},
    {id:'balloons', title:'水珠射氣球', icon:'balloon', seconds:30,...yard.field(125,[16,116,368,195]),action:'發射',
      rule:'水池入面四圍走，撳實 ★ 向上射。射中前面嘅人會推開佢。',
      tip:'紅氣球 1 分，金氣球 3 分。閃電加快連射，三點水珠變散彈，兩款都維持 4 秒。'},
    {id:'flight', title:'紙飛機穿雲', icon:'plane', seconds:29,...yard.field(129,[22,55,354,192],LEFT|RIGHT|DOWN),
      glide:{lift:212,gravity:520,fallSpeed:64},rings,slowTicks:2*FPS,puffTicks:36,
      moveLabel:'左右移動、向下急降',action:'飛高',
      rule:'左右移動，向下急降，放手慢慢滑落。向上唔會升！每撳一下 ★ 飛高一截，撳實只升一次。',
      tip:`穿白環每架加 ${rings.white} 分，第一架穿金環加 ${rings.gold} 分。搶閃電加速 ${rings.boostTicks/FPS} 秒！`},
    {id:'memory', title:'黑板記憶王', icon:'memory', keys:7,action:'星星',
      sets:memorySets.length,seconds:memorySets.reduce((t,s)=>t+s.show+s.play+memoryReveal,0),
      rule:`共 ${memorySets.length} 組。記住自己嘅圖案，見「到你喇」就照次序撳箭嘴同星星。`,
      tip:`全部人答完或者夠鐘先揭曉。每個啱加 1 分，全啱再加 ${perfectBonus} 分。`},
    {id:'math', title:'心算鬥大細', icon:'calc', seconds:32,questions:mathQuestions, keys:7,
      action:'相等', rule:'計吓邊邊個數大，撳左或右。兩邊一樣就撳動作掣。',
      tip:`共 ${mathQuestions} 題，每題只可以揀一次，答啱加 2 分。`},
    {id:'music', title:'小息節拍隊', icon:'note', seconds:30, keys:7,
      action:'星星', rule:'圖案到白圈就撳左、右，見星星就撳動作掣。',
      tip:'正中節拍加 2 分，差少少加 1 分。'}
  ];

  function random(seed) {
    let v=seed>>>0;
    const next=()=>{
      v=(v+0x6d2b79f5)|0;
      let t=Math.imul(v^(v>>>15),1|v);
      t=t+Math.imul(t^(t>>>7),61|t)^t;
      return ((t^(t>>>14))>>>0)/4294967296;
    };
    next.state=()=>v>>>0;
    return next;
  }
  function playlist(count,seed) {
    const ids=catalog.map(g=>g.id);
    const rng=random(seed);
    for(let i=ids.length-1;i>0;i--) {
      const j=Math.floor(rng()*(i+1));
      [ids[i],ids[j]]=[ids[j],ids[i]];
    }
    return ids.slice(0,count);
  }
  function ranks(scores) {
    return scores.map(x=>1+scores.filter(y=>y>x).length);
  }
  function awards(scores) { return ranks(scores).map(place=>scores.length+1-place); }
  function addScores(totals,scores) {
    return awards(scores).map((x,i)=>x+totals[i]);
  }
  const seatX=i=>48+i*96;
  const laneY=i=>76+i*42;
  function create(id,{humans=1,difficulty=1,seed=1}={}) {
    const game=practiceCatalog.find(entry=>entry.id===id);
    if(!game) throw new Error('Unknown mini-game '+id);
    const s={id,game,humans,difficulty, rng:random(seed), botRng:random(seed^0x7731b212),
      tick:0,time:0,remaining:game.seconds??null,done:false,signals:[],fx:[],objects:[],
      players:Array.from({length:SEATS},(_,i)=>({
        i,cpu:i>=humans,x:seatX(i),y:0,score:0,speed:0,hurt:0,good:0,cd:0,
        dir:0,lastDir:1,think:0,plan:0,goal:seatX(i),answer:0
      }))
    };
    if(game.bounds) s.fieldVersion=1;
    rules[id].init(s);
    if(game.trick || game.prank) tricks.init(s);
    return s;
  }
  function score(s,p,n,x,y) {
    p.score=Math.max(0,p.score+n);
    if(n>0) p.good=.30;
    if(n<0) p.hurt=.40;
    if(x!==undefined) s.fx.push({x,y,age:0,value:n,seat:p.i});
    s.signals.push({type:n<0?'miss':n>1?'bonus':'point',seat:p.i});
  }
  const aiDelay=(s,other=0)=>[.35,.295,.18][s.difficulty]+s.botRng()*.13+other;
  function steer(p,target,tolerance=4) {
    if(Math.abs(target-p.x)<=tolerance) return 0;
    return target<p.x?LEFT:RIGHT;
  }
  const flag=key=>({held:key,pressed:key});
  const stickKeys=([x,y])=>(x<0?LEFT:x>0?RIGHT:0)|(y<0?UP:y>0?DOWN:0);
  const choose=keys=>choices.find(c=>(keys & c)!==0)||0;
  const trickRules=typeof module==='undefined'?schoolTricks:require('./tricks.js');
  const tricks=trickRules({SEATS,LEFT,RIGHT,ACTION,TRICK,DT,TRICK_TICKS,RECHARGE_TICKS,PIE_RADIUS,seatX});
  function step(s,inputs=[]) {
    if(s.done) return s;
    s.tick++;
    s.time=s.tick/FPS;
    if(s.game.seconds!==undefined) s.remaining=Math.max(0,(Math.round(s.game.seconds*FPS)-s.tick-(s.skipped||0))/FPS);
    s.signals.length=0;
    s.fx=s.fx.filter(f=>(f.age+=DT)<.62);
    for(const p of s.players) {
      for(const key of ['hurt','good','cd','think']) p[key]=Math.max(0,p[key]-DT);
    }
    const rule=rules[s.id];
    const commands=s.players.map(p=>p.cpu?rule.bot(s,p):(inputs[p.i]||flag(0)));
    if(s.game.trick || s.game.prank) tricks.tick(s,commands);
    const phase=s.phase;
    rule.tick(s,commands);
    if(phase==='play' && s.phase==='reveal') tricks.reveal(s);
    s.done=s.remaining===0;
    return s;
  }
  const beach=typeof module==='undefined'?beachGame:require('./beach.js');
  const shells=beach({yard,UP,DOWN,ACTION,DT,clamp,score,aiDelay,steer});
  const playground=typeof module==='undefined'?playgroundGames:require('./playground.js');
  const {buns,hurdles,flight}=playground({yard,aiDelay,score,steer,DOWN,ACTION,DT});
  // Budget whole ticks for four complete races. A late green never gets
  // cut short by the end of the round.
  function racePlan(s) {
    const draw=(a,b)=>a+Math.floor(s.rng()*(b-a+1));
    const stops=[draw(65,94),draw(65,94),draw(65,94),draw(55,80)];
    const warnings=stops.map(()=>draw(43,64));
    let left=s.game.seconds*FPS-66;
    for(let i=0;i<stops.length;i++) left-=stops[i]+warnings[i];
    return stops.flatMap((stop,i)=>{
      const rest=stops.length-1-i;
      const run=draw(Math.max(180,left-rest*324),Math.min(324,left-rest*180));
      left-=run;
      return [run,warnings[i],stop];
    });
  }
  function coins(s) {
    for(let n=0;n<50 && s.objects.length<11;n++) {
      const o={x:22+s.rng()*340,y:81+s.rng()*114,gold:s.rng()<.22};
      if(s.objects.some(a=>yard.distance(a,o)<36) || s.cones.some(a=>yard.distance(a,o)<31) ||
        s.players.some(p=>yard.distance(p,o)<33)) continue;
      s.objects.push(o);
    }
    s.next=s.time+.52;
  }
  const lights={
    init(s) {
      s.phase='red';s.phaseAt=0;s.switch=1.1;s.lightPlan=racePlan(s);
      s.cones=[[91,118],[152,171],[192,91],[233,142],[303,182]].map(([x,y])=>({x,y}));
      for(const p of s.players) {yard.place(p,p.x,140);p.dash=0;}
      coins(s);
    },
    bot(s,p) {
      const elapsed=s.time-s.phaseAt;
      if(s.phase==='red' || (s.phase==='yellow' && elapsed>[.26,.43,.56][s.difficulty])) return flag(0);
      let dash=0;
      if(!p.think) {
        p.think=aiDelay(s,.12);
        let best=Infinity;
        for(const o of s.objects) {
          const d=yard.distance(o,p)+s.botRng()*[105,78,45][s.difficulty]-(o.gold?31:0);
          if(d<best) {best=d;p.goal=o.x;p.goalY=o.y;}
        }
        if(best>60 && s.botRng()<[.03,.23,.49][s.difficulty]) dash=ACTION;
      }
      return yard.seek(p,dash);
    },
    tick(s,c) {
      // Older room snapshots have just a single transition timestamp.
      if(!s.lightPlan) {
        s.lightPlan=racePlan(s);s.switch=1.1;s.phase='red';s.phaseAt=0;
      }
      while(s.remaining && s.time>=s.switch) {
        s.phase=({red:'green',green:'yellow',yellow:'red'})[s.phase];
        s.phaseAt=s.switch;
        s.switch=(Math.round(s.phaseAt*FPS)+s.lightPlan.shift())/FPS;
        if(s.phase==='green') for(const p of s.players) p.hurt=p.cd=0;
        if(s.time===s.phaseAt) s.signals.push({type:s.phase});
      }
      for(const p of s.players) {
        const cmd=c[p.i],running=!!(cmd.held&s.game.steer);
        if(s.phase==='red') {
          const [dx,dy]=yard.direction(cmd.held,cmd.stick);
          const turning=p.redHeld && dx*p.redX+dy*p.redY<=0;
          if((running && (!p.redHeld || turning)) || (cmd.pressed&ACTION)) {
            // A fresh move or a sharp turn counts. Small angle changes
            // on the same drag should never drain the score repeatedly.
            p.redX=dx;p.redY=dy;
            s.fx=s.fx.filter(f=>f.seat!==p.i);
            score(s,p,-traffic.penalty,p.x,p.y-36);
          }
          p.redHeld=running;p.dash=0;
          yard.move(s,p,cmd,0);
        } else {
          p.redHeld=false;
          if(!p.hurt && !p.cd && (cmd.pressed&ACTION)) {
            p.dash=s.tick+18;p.cd=1.35;s.signals.push({type:'jump',seat:p.i});
          }
          yard.move(s,p,cmd,s.tick<p.hitUntil?62:s.tick<p.dash?211:123);
        }
      }
      if(s.phase==='red') return;
      if(s.time>=s.next) coins(s);
      s.objects=s.objects.filter(o=>{
        const p=yard.claim(s,o,15,q=>!q.hurt);
        if(!p) return true;
        score(s,p,o.gold?traffic.bigCoin:traffic.coin,p.x,p.y-34);
        p.think=0;return false;
      });
    }
  };
  const balloons={
    init(s) {
      s.next=.27;s.shots=[];
      s.items=[{kind:'rapid',x:98,y:128,ready:0},{kind:'spread',x:286,y:179,ready:0}];
      for(const p of s.players) {yard.place(p,p.x,153);p.power='';p.powerUntil=0;p.sprayUntil=0;}
      for(const x of [43,111,184,255,340]) s.objects.push({x,y:29+s.rng()*62,gold:x===184,v:29+s.rng()*14,u:s.rng()*11});
    },
    bot(s,p) {
      if(!p.think) {
        p.think=aiDelay(s);
        let best=Infinity;
        for(const o of s.objects) {
          const cost=Math.abs(o.x-p.x)+s.botRng()*[95,73,38][s.difficulty]-(o.gold?23:0)-o.y*.2;
          if(cost<best && o.y>18) {best=cost;p.goal=o.x;}
        }
        p.goalY=120+s.botRng()*65;
        const item=yard.closest(s.items,p,88,o=>o.ready<=s.tick);
        if(!p.power && item && s.botRng()<.6) {p.goal=item.x;p.goalY=item.y;}
        p.firing=s.botRng()>[.49,.38,.23][s.difficulty];
      }
      return yard.seek(p,p.firing?ACTION:0,5);
    },
    tick(s,c) {
      if(s.time>=s.next) {
        s.next=s.time+.44-s.time*.005;
        s.objects.push({x:22+s.rng()*340,y:99,v:32+s.rng()*24,gold:s.rng()<.2,u:s.rng()*12});
      }
      for(const p of s.players) {
        yard.move(s,p,c[p.i]);
        if(s.tick>=p.powerUntil) p.power='';
      }
      for(const o of s.items) {
        if(s.tick<o.ready) continue;
        const who=yard.claim(s,o,16);
        if(!who) continue;
        who.power=o.kind;who.powerUntil=s.tick+240;
        o.ready=s.tick+285;
        o.x=(o.kind==='rapid'?34:211)+s.rng()*138;o.y=123+s.rng()*64;
        s.signals.push({type:'pickup',seat:who.i});
      }
      for(const p of s.players) {
        if(s.tick>=p.hitUntil && !p.cd && ((c[p.i].held|c[p.i].pressed)&ACTION)) {
          p.cd=p.power==='rapid'?.127:.27;
          for(const vx of p.power==='spread'?[-100,0,100]:[0]) s.shots.push({x:p.x,y:p.y-14,vx,i:p.i});
          s.signals.push({type:'water',seat:p.i});
        }
      }
      for(const o of s.objects) {
        o.y-=o.v*DT;
        o.x+=Math.sin(s.time*3+o.u)*DT*15;
      }
      for(const shot of s.shots) {
        shot.x+=shot.vx*DT;shot.y-=DT*302;
        const swimmer=yard.closest(s.players,{x:shot.x,y:shot.y+6},10,q=>q.i!==shot.i && s.tick>=q.sprayUntil);
        if(swimmer) {
          swimmer.speed=(swimmer.x>shot.x?1:swimmer.x<shot.x?-1:swimmer.x>192?-1:1)*150;
          swimmer.vy=-124;swimmer.sprayUntil=s.tick+27;shot.y=-10;
          s.signals.push({type:'splash',seat:swimmer.i});continue;
        }
        const hit=s.objects.find(o=>!o.pop && Math.abs(o.x-shot.x)<12 && Math.abs(o.y-shot.y)<14);
        if(hit) {
          hit.pop=true;shot.y=-10;
          score(s,s.players[shot.i],hit.gold?3:1,hit.x,Math.max(19,hit.y));
        }
      }
      s.objects=s.objects.filter(o=>!o.pop && o.y>-10);
      s.shots=s.shots.filter(o=>o.y>0 && o.x>=0 && o.x<384);
    }
  };
  function seatPatterns(s) {
    // Four seats, three symbols. Exactly one pair shares each prompt.
    // Draw six different pairs so no neighbour matches twice in a set.
    const pairs=[[0,1],[0,2],[0,3],[1,2],[1,3],[2,3]];
    const rows=s.players.map(()=>[]);
    for(const key of s.sequence) {
      const [[a,b]]=pairs.splice(Math.floor(s.rng()*pairs.length),1);
      const other=choices.filter(c=>c!==key);
      if(s.rng()<.5) other.reverse();
      rows[0].push(key);
      for(let i=1;i<SEATS;i++) rows[i].push(i===b?rows[a].at(-1):other.pop());
    }
    return rows;
  }
  function nextMemory(s) {
    const set=memorySets[s.index];
    s.sequence=Array.from({length:set.size},()=>choices[Math.floor(s.rng()*3)]);
    if(s.humans>1) s.patterns=seatPatterns(s);
    s.phase='show'; s.display=-1;
    for(const p of s.players) {
      p.answers=[];p.think=0;
    }
  }
  const memory={
    init(s) {
      s.index=0;s.startAt=0;nextMemory(s);
    },
    bot(s,p) {
      if(s.phase!=='play' || p.think || p.answers.length>=s.sequence.length) return flag(0);
      p.think=.35+s.botRng()*.24;
      const right=(s.patterns?.[p.i]||s.sequence)[p.answers.length];
      return flag(s.botRng()<[.42,.53,.75][s.difficulty]?right:choices[Math.floor(s.botRng()*3)]);
    },
    tick(s,c) {
      const {show,play}=memorySets[s.index];
      const t=s.time+(s.skipped||0)*DT-s.startAt;
      if(t>=show+play+memoryReveal && s.index+1<memorySets.length) {
        s.index++;s.startAt+=show+play+memoryReveal;nextMemory(s);return;
      }
      if(s.phase==='reveal') return;
      if(t<show) {
        const d=Math.floor(t/.6);
        const before=s.display;
        s.display=d<s.sequence.length && t%0.6<.505?d:-1;
        if(s.display!==before && s.display>=0)
          s.signals.push(s.patterns?{type:'cue'}:{type:'note',pitch:s.sequence[s.display]});
        return;
      }
      if(t<show+play) {
        if(s.phase!=='play') {
          s.phase='play';s.signals.push({type:'green'});
          for(const p of s.players) p.think=aiDelay(s);
        }
        s.left=show+play-t;
        for(const p of s.players) {
          const cmd=c[p.i],before=p.answers.length;
          for(const press of cmd.taps||[cmd.pressed]) {
            const answer=choose(press);
            if(answer && p.answers.length<s.sequence.length) p.answers.push(answer);
          }
          if(p.answers.length>before) s.signals.push({type:'entry',seat:p.i});
        }
        if(!s.players.every(p=>p.answers.length===s.sequence.length)) return;
        // Keep the full input window for the last player. Once everyone is
        // locked in, no more than 1.85 seconds are needed for the review.
        const saved=Math.max(0,Math.floor((s.left+memoryReveal-1.85)*FPS));
        s.skipped=(s.skipped||0)+saved;s.remaining-=saved*DT;
      }
      // No score changes, goal sounds or avatar reactions while another
      // player can still answer. Lock and grade the whole class together.
      s.phase='reveal';s.left=0;
      for(const p of s.players) {
        const row=s.patterns?.[p.i]||s.sequence;
        const hits=p.answers.filter((a,i)=>a===row[i]).length;
        const points=hits+(hits===s.sequence.length?perfectBonus:p.markedBy>=0?-1:0);
        if(points>0) score(s,p,points,seatX(p.i),130);
        else {p.hurt=.35;s.signals.push({type:'miss',seat:p.i});}
      }
    }
  };
  function nextMath(s) {
    const n=()=>1+Math.floor(s.rng()*(s.index<3?8:14));
    const a=n(),b=n(),c=n();
    const first=s.index<3 || s.rng()<.58;
    const x=first?a+b:Math.max(a,b)-Math.min(a,b);
    const y=s.rng()<.24?x:Math.max(0,x+(s.rng()<.5?-1:1)*n());
    const second=y>c;
    s.question=[first?a+' + '+b:Math.max(a,b)+' - '+Math.min(a,b),second?c+' + '+(y-c):(y+c)+' - '+c];
    s.answer=x===y?ACTION:x>y?LEFT:RIGHT;
    s.phase='play';s.left=2.35;
    for(const p of s.players) {
      p.answer=0;
      p.think=[1.1,.97,.69][s.difficulty]+s.botRng()*.82;
    }
  }
  const math={
    init(s){s.index=0;nextMath(s);},
    bot(s,p){
      if(p.think || p.answer || s.phase!=='play') return flag(0);
      return flag(s.botRng()<[.36,.47,.72][s.difficulty]?s.answer:choices[Math.floor(s.botRng()*3)]);
    },
    tick(s,c){
      const duration=s.game.seconds/s.game.questions;
      const t=s.time-s.index*duration;
      if(s.tick>=Math.round((s.index+1)*duration*FPS) && s.index+1<s.game.questions) {s.index++;nextMath(s);return;}
      if(t<2.35) {
        s.left=2.35-t;
        for(const p of s.players) if(!p.answer) p.answer=choose(c[p.i].pressed);
      } else if(s.phase==='play') {
        s.phase='reveal';
        for(const p of s.players) {
          if(p.answer===s.answer) score(s,p,p.markedBy>=0?1:2,seatX(p.i),133);
          else {p.hurt=.42;s.signals.push({type:'miss',seat:p.i});}
        }
      }
    }
  };
  function extendSong(s) {
    const start=(s.objects.at(-1)?.at??1.5)+.5;
    for(let t=start;t<=s.game.seconds-1;t+=.5) {
      if((t+1)%4===0) continue;
      s.objects.push({at:t,key:choices[Math.floor(s.rng()*3)],taken:Array(SEATS).fill(0),sounded:false});
    }
  }
  const music={
    init(s) {
      extendSong(s);
      for(const p of s.players) {p.played=0;p.key=0;}
    },
    bot(s,p) {
      const o=s.objects[p.played];
      if(!o) return flag(0);
      if(p.plan!==o.at) {
        p.plan=o.at;p.skew=(s.botRng()-.5)*[.58,.51,.345][s.difficulty];
      }
      if(s.time<o.at+p.skew) return flag(0);
      p.played++;
      return flag(s.botRng()>[.3,.24,.125][s.difficulty]?o.key:choices[Math.floor(s.botRng()*3)]);
    },
    tick(s,c) {
      for(const p of s.players) {
        const key=choose(c[p.i].pressed);
        if(!key) continue;
        p.key=key;p.cd=.14;
        const o=s.objects.find(n=>!n.taken[p.i] && Math.abs(n.at-s.time)<=.19);
        if(o) {
          const perfect=Math.abs(s.time-o.at)<=.082 && s.tick>=p.hitUntil;
          o.taken[p.i]=key===o.key?(perfect?2:1):-1;
          if(o.taken[p.i]>0) score(s,p,o.taken[p.i],94,laneY(p.i)-27);
          else {p.hurt=.23;s.signals.push({type:'miss',seat:p.i});}
        }
      }
      for(const o of s.objects) {
        if(s.time>=o.at && !o.sounded) {
          o.sounded=true;s.signals.push({type:'note',pitch:o.key});
        }
        if(s.time>o.at+.19) for(const p of s.players) {
          if(!o.taken[p.i]) {o.taken[p.i]=-1;p.hurt=.17;}
        }
      }
    }
  };
  const rules={shells,buns,lights,hurdles,balloons,flight,memory,math,music};
  const festival=typeof module==='undefined'?schoolFestival:require('./activities.js');
  for(const {init,bot,tick,...game} of festival({SEATS,LEFT,RIGHT,ACTION,DT,choices,flag,score,yard,aiDelay})) {
    catalog.push(game);
    rules[game.id]={init,bot,tick};
  }
  const makeQuiz=typeof module==='undefined'?schoolQuiz:require('./quiz.js');
  const zh=typeof module==='undefined'?cantoneseQuiz:require('./quiz-zh.js');
  const en=typeof module==='undefined'?englishQuiz:require('./quiz-en.js');
  const facts=typeof module==='undefined'?factsQuiz:require('./quiz-facts.js');
  const quizzes=[zh,en,facts].map(edition=>makeQuiz({choices,FPS,flag},edition));
  for(const quiz of quizzes) rules[quiz.game.id]=quiz;
  const practiceCatalog=[...catalog,...quizzes.map(quiz=>quiz.game)];
  const roomCatalog=practiceCatalog;
  for(const game of catalog) tricks.register(game);
  const rounds=[3,5,9,catalog.length];
  function restoreRules(s) {
    if(s.game.bounds && !s.fieldVersion) {
      // Older lane checkpoints have no shared positions or item owners.
      // Rebuild only the field and keep the match clock and earned points.
      const fresh=create(s.id,{humans:s.humans,difficulty:s.difficulty,seed:s.rng.state()});
      fresh.tick=s.tick;fresh.time=s.time;fresh.botRng=s.botRng;
      for(const p of fresh.players) {
        p.score=s.players[p.i].score;p.cpu=s.players[p.i].cpu;
      }
      if(s.id==='parcel') {
        fresh.index=s.index;fresh.owner=s.owner;fresh.burst=!!s.burst;
        fresh.phaseTick=s.phaseTick;
      } else {
        fresh.remaining=s.game.seconds-s.time;
        if(s.id==='fishing') {
          fresh.biteAt+=s.tick;fresh.next+=s.tick;fresh.index=Math.floor(s.tick/204);
        } else if(s.id==='buns') {
          for(const o of fresh.objects) {o.start+=s.tick;o.land+=s.tick;}
        }
      }
      return fresh;
    }
    if(s.id==='music') extendSong(s);
    if(s.id==='memory' && s.humans>1 && !s.patterns) {
      // A previous server showed one row and scored each keystroke. Finish
      // that prompt as shown, but defer its partial credit to the reveal.
      s.patterns=s.players.map(()=>s.sequence.slice());
      if(s.phase==='play') {
        s.fx=[];
        for(const p of s.players) {
          const hits=p.answers.filter((key,i)=>key===s.sequence[i]).length;
          p.score=Math.max(0,p.score-hits-(hits===s.sequence.length?2:0));
          p.good=p.hurt=0;
        }
      }
    }
    if(s.id==='shells' && !s.balls) {
      // A former single-lane round has no vertical positions for its items.
      // Rebuild the beach while keeping the seats, clock and earned points.
      shells.init(s);
      s.next=s.time+.6;
      s.remaining=s.game.seconds-s.time;
    }
    if((s.game.trick || s.game.prank) && s.players[0].readyAt===undefined) tricks.init(s);
    return s;
  }
  // Between two network boards, draw at most one step of confirmed motion.
  // Only copy positions. No timers, pickups, random events or scores advance.
  function motionView(s,seat,held,stick) {
    if(!s.game.steer) return null;
    let changed=false;
    const players=s.players.map(p=>{
      if(p.hurt || p.wash || (!p.dir && !p.dy && !s.game.glide)) return p;
      const velocity=[p.dir*100,(p.dy||0)*100];
      const direction=stickKeys(velocity);
      if(p.i===seat && (held&s.game.steer)!==direction) return p;
      if(p.i===seat && stick && Math.hypot(stick[0]-velocity[0],stick[1]-velocity[1])>2) return p;
      const next={...p};
      if(s.game.bounds) yard.walk(next,direction,velocity,s);
      else rules[s.id].walk(next,direction,velocity);
      if((next.x===p.x && next.y===p.y) || next.y<=s.tide?.edge) return p;
      changed=true;
      return {...p,x:next.x,y:next.y};
    });
    return changed?{...s,players}:null;
  }
  return {SEATS,catalog,practiceCatalog,roomCatalog,quizView:s=>rules[s.id].view(s),
    quizTakeover:(s,p)=>rules[s.id].takeover(s,p),quizVote:(s,i,message)=>rules[s.id].vote(s,i,message),
    rounds,playlist,awards,ranks,addScores,create,step,stickKeys,motionView,random,DT,FPS,LEFT,RIGHT,ACTION,UP,DOWN,seatX,laneY,
    TRICK,TRICK_TICKS,RECHARGE_TICKS,PIE_RADIUS,restoreRules,canTrick:tricks.ready};
})();
if(typeof module!=='undefined' && module.exports) module.exports=Recess;
