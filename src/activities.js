'use strict';
// New school festival games. The browser and the room server share these rules.
function schoolFestival({SEATS, LEFT, RIGHT, ACTION, DT, choices, flag, score, yard, aiDelay}) {
  function miss(s,p,lock=.28) {
    p.hurt=lock;
    s.signals.push({type:'miss',seat:p.i});
  }
  const pick=(rng,list)=>list[Math.floor(rng()*list.length)];

  // There is no scheduled explosion. The simulation draws a fresh chance
  // each tick, independently of the holder, any passes and the bot stream.
  function newBomb(s) {
    s.owner=Math.floor(s.rng()*SEATS);
    s.recipient=-1;
    s.flight=0;s.passTo=-1;
    s.phaseTick=s.tick;
    s.burst=false;
    for(const p of s.players) {p.shield=0;p.cd=0;p.think=0;p.hurt=0;p.returnAt=0;}
  }
  const parcel={
    id:'parcel',title:'炸彈傳傳傳',icon:'bomb',bombs:8,throwTicks:24,...yard.field(118),reach:56,equalSpeed:true,
    action:'傳彈／開盾',
    rule:'揸彈快 25%，撳實 ★ 行近就傳，傳到加 1 分。空手撳一下 ★ 開盾擋炸彈。',
    tip:'炸彈隨時爆！飛緊都算出手嗰個中招。共 8 粒，每次避過爆炸加 2 分。',
    init(s) {
      s.index=0;
      for(const p of s.players) yard.place(p,75+p.i*78,p.i%2?163:107);
      newBomb(s);
    },
    bot(s,p) {
      const holder=s.players[s.owner];
      if(s.burst) return flag(0);
      if(!p.think) {
        p.think=aiDelay(s);
        if(p===holder) {
          const q=yard.closest(s.players,p,Infinity,q=>s.tick>=q.returnAt);
          if(q) {p.goal=q.x;p.goalY=q.y;}
        } else {
          // Flee towards open ground. A slower classmate reacts later to a turn.
          const x=p.x-holder.x,y=p.y-holder.y;
          p.goal=p.x+Math.sign(x||1)*64;
          p.goalY=p.y+Math.sign(y||1)*46;
          if(p.x<48 || p.x>336) {
            p.goalY=p.y<137?193:82;
            if(Math.abs(y)>44) p.goal=192;
          }
        }
      }
      const block=s.recipient===p.i && s.flight===[20,16,11][s.difficulty] &&
        s.botRng()<[.08,.25,.52][s.difficulty];
      return yard.seek(p,p===holder || block?ACTION:0);
    },
    tick(s,c) {
      const age=(s.tick-s.phaseTick)*DT;
      if(s.burst) {
        if(age<.85) return;
        if(s.index+1===s.game.bombs) s.remaining=0;
        else {s.index++;newBomb(s);}
        return;
      }
      // A short grace period allows a first throw. Risk then grows gradually
      // with no guaranteed final second. Passing never restarts the clock.
      if(age>=.9 && s.rng()<DT*Math.min(3.6,.17+(age-.9)*.20)) {
        s.burst=true;s.phaseTick=s.tick;s.recipient=-1;s.flight=0;
        s.signals.push({type:'boom'});
        for(const p of s.players) {
          p.shield=0;
          if(p.i===s.owner) miss(s,p,.82);
          else score(s,p,2,p.x,p.y-27);
        }
        return;
      }
      const holder=s.players[s.owner];
      for(const p of s.players) {
        const carrying=p===holder && s.recipient<0;
        yard.move(s,p,c[p.i],s.game.speed*(carrying?1.25:1));
        p.shield=Math.max(0,p.shield-DT);
        if(p.i!==s.owner && !p.cd && s.tick>=p.hitUntil && (c[p.i].pressed&ACTION)) {
          p.shield=.53;p.cd=1.9;
          s.signals.push({type:'bubble',seat:p.i});
        }
      }
      s.passTo=-1;
      // Until the catch, the thrower still owns the risk. Shields work
      // throughout the flight, including on the tick the bomb arrives.
      if(s.recipient>=0) {
        if(++s.flight<s.game.throwTicks) return;
        const target=s.players[s.recipient];
        s.recipient=-1;s.flight=0;
        if(target.shield) {
          target.shield=0;miss(s,holder,.23);
          s.signals.push({type:'block',seat:target.i});
        } else {
          s.owner=target.i;
          holder.returnAt=s.tick+40;
          holder.think=target.think=0;
          score(s,holder,1,holder.x,holder.y-27);
        }
        return;
      }
      const target=yard.closest(s.players,holder,s.game.reach,q=>s.tick>=q.returnAt);
      if(holder.hurt || !target) return;
      s.passTo=target.i;
      if(!((c[s.owner].held|c[s.owner].pressed)&ACTION)) return;
      s.recipient=target.i;
      s.signals.push({type:'toss',seat:holder.i});
    }
  };

  function hideBox(s) {
    for(let k=0;k<40;k++) {
      const x=25+Math.floor(s.rng()*334),y=87+Math.floor(s.rng()*106);
      if(s.objects.some(q=>Math.hypot(q.x-x,q.y-y)<57) || s.players.some(q=>Math.hypot(q.x-x,q.y-y)<26)) continue;
      const box={x,y,id:++s.index,by:-1,work:0,value:s.rng()<.32?5:3};
      s.objects.push(box);
      if(box.id>5 && s.rng()<.22) s.decoys.push(box.id);
      return;
    }
  }
  const treasure={
    id:'treasure',title:'寶箱點分',icon:'chest',seconds:34,...yard.field(132),action:'開箱',unlock:78,
    rule:'走去寶箱旁邊撳實 ★ 開箱，金箱 5 分，普通箱 3 分。進度未滿就走開會中斷。',
    tip:'見到紅色骷髏就放手！假箱扣 1 分。撳「整」打斷對手開箱。',
    init(s) {
      for(const p of s.players) yard.place(p,p.x,134);
      s.index=0;s.decoys=[];s.next=.45;
      for(let n=0;n<5;n++) hideBox(s);
      s.decoys.push(1+Math.floor(s.rng()*s.objects.length));
    },
    bot(s,p) {
      const mine=s.objects.find(o=>o.by===p.i);
      if(mine && (!mine.warn || s.tick-mine.warn<[52,32,16][s.difficulty])) return flag(ACTION);
      if(!p.think || mine) {
        p.think=aiDelay(s,.16);
        const o=yard.closest(s.objects,p,Infinity,b=>!b.warn && b.by<0);
        if(o) {p.goal=o.x;p.goalY=o.y;}
      }
      const key=yard.closest(s.objects,p,22,b=>!b.warn && b.by<0)?ACTION:0;
      return yard.seek(p,key);
    },
    tick(s,c) {
      for(const p of s.players) yard.move(s,p,c[p.i]);
      if(s.time>=s.next && s.remaining>1.5) {
        if(s.objects.length<5) hideBox(s);
        s.next=s.time+.5;
      }
      s.objects=s.objects.filter(o=>{
        if(o.warn && s.tick-o.warn>118) return false;
        const holding=p=>!p.hurt && (c[p.i].held&ACTION) && yard.distance(o,p)<=23;
        if(o.by!==-1 && !holding(s.players[o.by])) {o.work=0;o.by=-1;}
        if(o.by<0) {
          const q=yard.claim(s,o,23,holding);
          if(!q) return true;
          o.by=q.i;
        }
        o.work++;
        if(o.work===38 && s.decoys.includes(o.id)) o.warn=s.tick;
        if(o.work<treasure.unlock) return true;
        const p=s.players[o.by];
        score(s,p,o.warn?-1:o.value,o.x,o.y-34);
        p.think=0;
        if(o.warn) {yard.push(o,p,150);p.hurt=.64;}
        return false;
      });
      s.decoys=s.decoys.filter(id=>s.objects.some(o=>o.id===id));
    }
  };

  function shoal(s) {
    s.phase='wait';s.biteAt=s.tick+112+Math.floor(s.rng()*33);
    s.next=s.tick+204;
    const gold=Math.floor(s.rng()*4);
    s.objects=Array.from({length:4},(_,id)=>{
      const x=(id%2?210:79)+Math.floor(s.rng()*94);
      return {id,x,y:(id<2?97:141)+s.rng()*16,gold:id===gold,caught:false};
    });
    for(const p of s.players) {
      p.reel=0;p.cast=-1;p.focus=-1;p.catchAt=0;p.think=0;
    }
  }
  function loseLine(s,p) {
    p.cast=-1;p.reel=-1;
    miss(s,p,.22);
  }
  const fishing={
    id:'fishing',title:'碼頭釣大魚',icon:'float',seconds:34,...yard.field(144,[16,60,368,193]),
    action:'拋竿／收絲',pond:[51,80,333,171],reach:59,
    rule:'沿池邊走，魚影入圈就撳 ★ 拋竿。等浮波沉低再撳 ★ 收絲，普通魚 2 分，金魚 4 分。',
    tip:'可以同人釣同一條魚，最快收絲先有分！太早收絲或者行太遠，條魚就會走甩。',
    init(s) {
      for(const p of s.players) yard.place(p,p.i%2?262:122,p.i<2?68:184);
      s.index=0;shoal(s);
    },
    bot(s,p) {
      if(p.reel || s.phase==='end') return flag(0);
      if(p.cast>=0) {
        if(s.phase==='bite' && !p.catchAt)
          p.catchAt=s.tick+15+Math.floor(s.botRng()*[53,43,31][s.difficulty]);
        return flag(p.catchAt && s.tick>=p.catchAt?ACTION:0);
      }
      if(!p.think) {
        p.think=aiDelay(s);
        const goal=yard.closest(s.objects,p,Infinity,o=>(p.y<126)===(o.y<126));
        p.goal=goal.x;p.goalY=goal.y<126?76:175;
        if(p.focus>=0 && s.phase==='wait' && s.botRng()<[.64,.75,.9][s.difficulty]) return flag(ACTION);
      }
      return yard.seek(p);
    },
    tick(s,c) {
      if(s.tick>=s.next && s.index<9) {s.index++;shoal(s);}
      if(s.tick===s.biteAt) {s.phase='bite';s.signals.push({type:'green'});}
      if(s.tick===s.biteAt+48) s.phase='end';
      if(s.phase==='wait') for(const o of s.objects) o.x+=.28*Math.cos(s.time*2.7+o.id);
      for(const p of s.players) {
        yard.move(s,p,c[p.i]);
        p.focus=yard.closest(s.objects,p,s.game.reach,o=>!o.caught)?.id??-1;
        if(p.reel) continue;
        const pressed=c[p.i].pressed&ACTION;
        if(p.cast<0) {
          if(pressed && s.phase==='wait' && p.focus>=0) {
            p.cast=p.focus;s.signals.push({type:'toss',seat:p.i});
          }
        } else if(s.phase==='end' || yard.distance(p,s.objects[p.cast])>s.game.reach+10 ||
                  (pressed && s.phase==='wait')) loseLine(s,p);
      }
      if(s.phase!=='bite') return;
      for(const o of s.objects) {
        if(o.caught) continue;
        const anglers=s.players.filter(p=>p.cast===o.id);
        const fast=anglers.filter(p=>c[p.i].pressed&ACTION);
        if(!fast.length) continue;
        const p=fast.length===1?fast[0]:pick(s.rng,fast);
        o.caught=true;
        for(const q of anglers) {
          if(q!==p) {loseLine(s,q);continue;}
          p.reel=1;p.cast=-1;
          score(s,p,(o.gold?4:2)-(s.tick<p.hitUntil?1:0),o.x,o.y-26);
          p.hitUntil=0;
        }
      }
    }
  };

  function riverBend(s) {
    const y=78+Math.floor(s.rng()*108);
    // Eddies form across the river, so hugging the upstream edge cannot
    // collect the whole race. Everyone sees the ripple before it opens.
    s.objects.push({x:175+Math.floor(s.rng()*178),y,kind:'current',forms:s.tick+dragon.rippleTicks});
    if(s.rng()<.75) {
      const other=y>130?y-53:y+53;
      s.objects.push({x:400+s.rng()*50,y:other,kind:'rock',hit:[]});
    }
    s.next=s.time+1.24-.3*s.time/s.game.seconds;
  }
  const dragon={
    id:'dragon',title:'龍舟爭霸',icon:'boat',seconds:27,...yard.field(124,[31,75,353,190]),
    trick:'splash',reach:99,rippleTicks:44,moveLabel:'自由划船',action:'潑水／擋浪',
    rule:'划去綠色箭嘴搶順流，加 5 分兼加速。避開石頭，小心撞船！每段左右各划一次可再加 2 分。',
    tip:'靠近先可以撳 ★ 潑水，見浪就撳 ★ 擋，回氣緊都擋到。',
    init(s) {
      s.next=.1;
      for(const p of s.players) {
        yard.place(p,[99,147,99,51][p.i],[91,132,173,132][p.i]);
        p.chain=0;p.side=0;p.stroke=0;p.bumpUntil=0;p.boostUntil=0;
      }
    },
    bot(s,p) {
      if(!p.think) {
        p.think=aiDelay(s,[.19,.11,.05][s.difficulty]);
        const next=s.objects.find(o=>o.kind==='current' && (o.x>=p.x-8 || o.forms>s.tick));
        p.goal=next?next.x-(next.forms>s.tick?12:24):189+13*p.i;
        p.goalY=next?next.y+(s.botRng()-.5)*[86,65,43][s.difficulty]:89+28*p.i;
        const rock=yard.closest(s.objects,p,76,o=>o.kind==='rock' && o.x>p.x && !o.hit[p.i]);
        if(rock && Math.abs(rock.y-p.y)<25 && s.botRng()<[.25,.51,.8][s.difficulty])
          p.goalY=rock.y+(rock.y>132?-42:42);
      }
      return yard.seek(p);
    },
    tick(s,c) {
      if(s.time>=s.next && s.remaining>1.4) riverBend(s);
      for(const p of s.players) {
        const cmd=c[p.i];
        const {x,y}=p;
        yard.move(s,p,cmd,s.game.speed*(p.boostUntil>s.tick?1.45:1));
        if((p.dir || p.dy) && (p.x!==x || p.y!==y)) p.rowedAt=s.tick;
        // Only two bonus strokes per current. Continuous tapping can't win a race.
        // A held direction stays one stroke across a boost. A small amount
        // of joystick drift near the vertical axis cannot add another stroke.
        const side=Math.abs(p.dir)>.45?(p.dir<0?LEFT:RIGHT):Math.abs(p.dir)<.25?0:p.stroke;
        if(!p.hurt && p.chain<2 && side && side!==p.stroke && side!==p.side) {
          p.side=side;p.chain++;score(s,p,1,p.x,p.y-26);
        }
        p.stroke=side;
      }
      for(const p of s.players) {
        if(p.bumpUntil>s.tick || p.hurt || !(p.dir || p.dy)) continue;
        const q=yard.closest(s.players,p,41,q=>q.bumpUntil<=s.tick && Math.abs(p.y-q.y)<19 &&
          (q.x-p.x)*p.dir+(q.y-p.y)*p.dy>0);
        if(!q) continue;
        yard.push(p,q,183);yard.push(q,p,117);
        p.bumpUntil=q.bumpUntil=s.tick+33;
        s.signals.push({type:'splash',seat:p.i});
      }
      s.objects=s.objects.filter(o=>{
        if(o.forms>s.tick) return true;
        o.x-=DT*(124+40*s.time/s.game.seconds);
        if(o.kind==='rock') {
          for(const p of s.players) if(!o.hit[p.i] && Math.abs(o.y-p.y)<16 && Math.abs(o.x-p.x)<29) {
            o.hit[p.i]=1;p.speed=-185;p.boostUntil=0;
            miss(s,p,.42);
          }
        } else {
          const since=s.tick-(s.tick===o.forms?dragon.rippleTicks:14);
          const p=yard.claim(s,o,23,p=>!p.hurt && p.rowedAt>=since);
          if(p) {
            p.boostUntil=s.tick+90;p.speed=145;p.chain=0;p.side=0;
            score(s,p,5,p.x,p.y-28);return false;
          }
        }
        return o.x>-30;
      });
    }
  };

  function possession(s,p) {
    p.hasBall=true;p.catchTick=s.tick;p.charge=0;p.think=.13;
    s.signals.push({type:'pickup',seat:p.i});
  }
  function shoot(s,p) {
    p.power=p.charge;p.charge=0;p.cd=.79;p.made=0;p.hasBall=false;
    p.lastTarget=p.target;
    const err=Math.abs(p.power-p.target);
    p.narrow=s.tick<p.hitUntil;p.hitUntil=0;
    if(err<(p.narrow?hoops.range.narrow:hoops.range.normal)) {
      p.made=err<hoops.range.perfect?3:2;
      score(s,p,p.made,192,36);
    } else miss(s,p,.34);
    p.shots++;p.target=s.targets[p.shots%s.targets.length];
    const side=s.rng()<.5?-1:1;
    s.balls.push({x:192+side*(30+s.rng()*(p.made?58:111)),y:99+s.rng()*87,
      ox:p.x,oy:p.y,from:p.i,start:s.tick,land:s.tick+49,hit:p.made});
  }
  const hoops={
    id:'hoops',title:'操場神射手',icon:'basket',seconds:30,...yard.field(137),action:'偷波／儲力放手',
    range:{normal:.135,narrow:.085,perfect:.056},
    rule:'場上得兩個波！跑去執波，或者貼近對手撳 ★ 偷波。有波就撳實 ★ 儲力。',
    tip:'綠色放手入 2 分，正中黃線入 3 分。睇落點搶籃板，接波後有短暫保護。',
    init(s) {
      s.targets=Array.from({length:30},()=>.32+s.rng()*.52);
      s.balls=[{x:96,y:133},{x:288,y:133}];
      for(const p of s.players) {
        yard.place(p,p.x,148);
        Object.assign(p,{hasBall:false,charge:0,power:0,shots:0,target:s.targets[0],made:0,aim:0,reachAt:0});
      }
    },
    bot(s,p) {
      if(p.hasBall) {
        if(p.think) return flag(0);
        if(!p.charge) p.aim=p.target+(s.botRng()-.5)*[.52,.44,.33][s.difficulty];
        return flag(!p.charge || p.charge<p.aim?ACTION:0);
      }
      let key=0;
      if(!p.think) {
        p.think=aiDelay(s);
        const ball=yard.closest(s.balls,p);
        const rival=yard.closest(s.players,p,Infinity,q=>q.hasBall);
        const target=ball || rival;
        if(target) {p.goal=target.x;p.goalY=target.y;}
        if(rival && yard.distance(p,rival)<31 && s.difficulty && s.botRng()<[0,.32,.65][s.difficulty]) key=ACTION;
      }
      return yard.seek(p,key);
    },
    tick(s,c) {
      for(const p of s.players) yard.move(s,p,c[p.i],p.charge?78:137);
      // A released shot is already out of reach, even if a rival taps in
      // that same step. A player cannot lose and re-steal in one frame.
      for(const p of s.players) if(p.hasBall) {
        const down=(c[p.i].held|c[p.i].pressed)&ACTION;
        if(down) p.charge=Math.min(1,p.charge+DT*.84);
        if(!down && p.charge) shoot(s,p);
      }
      const attempts=new Map();
      for(const p of s.players) if(!p.hasBall && !p.hurt && !p.cd && s.tick>=p.reachAt && c[p.i].pressed&ACTION) {
        const rival=yard.closest(s.players,p,32,q=>q.hasBall && s.tick-q.catchTick>=33);
        p.reachAt=s.tick+24;
        if(rival) attempts.set(p,rival);
      }
      for(const rival of new Set(attempts.values())) {
        const thief=yard.claim(s,rival,32,p=>attempts.get(p)===rival);
        rival.hasBall=false;rival.charge=0;rival.hurt=.25;
        possession(s,thief);s.signals.push({type:'toss',seat:thief.i});
      }
      s.balls=s.balls.filter(o=>{
        if(s.tick<o.land) return true;
        const p=yard.claim(s,o,18,p=>!p.hasBall && !p.hurt && !p.cd);
        if(!p) return true;
        possession(s,p);return false;
      });
    }
  };

  function menuFor(s,p) {
    const start=p.orders*4+p.i;
    p.order=s.menu.slice(start,start+Math.min(4,2+Math.floor(p.orders/3)));
    p.cursor=0;
  }
  const orders={
    id:'orders',title:'小食部出餐',icon:'skewer',seconds:30,...yard.field(150,[17,79,367,199]),action:'放蕉皮',
    rule:'睇自己張單，順序跑去拎魚蛋、包或者凍飲。拎齊就去中間綠色窗口交餐，加 3 分。',
    tip:'食材會補貨。撳 ★ 放蕉皮跣人，跣低都保留拎咗嘅食物。',
    init(s) {
      s.menu=[];
      for(let i=0;i<140;i++) s.menu.push(pick(s.rng,choices.filter(k=>k!==s.menu.at(-1))));
      s.counter={x:192,y:82};s.peels=[];
      s.objects=[[50,102,LEFT],[123,175,ACTION],[54,184,RIGHT],
        [334,102,RIGHT],[261,175,LEFT],[330,184,ACTION]].map(([x,y,food])=>({x,y,food,ready:0}));
      for(const p of s.players) {
        yard.place(p,82+74*p.i,130);
        p.orders=0;menuFor(s,p);
      }
    },
    bot(s,p) {
      if(!p.think) {
        p.think=aiDelay(s);
        const next=p.order[p.cursor];
        const spot=next?yard.closest(s.objects,p,Infinity,o=>o.food===next && o.ready<=s.tick)
          || yard.closest(s.objects,p,Infinity,o=>o.food===next):s.counter;
        p.goal=spot.x;p.goalY=spot.y;
      }
      const peel=s.difficulty && !p.cd && s.time>3 && s.botRng()<[0,.14,.28][s.difficulty]*DT;
      return yard.seek(p,peel?ACTION:0);
    },
    tick(s,c) {
      for(const p of s.players) {
        yard.move(s,p,c[p.i]);
        if(!p.hurt && !p.cd && c[p.i].pressed&ACTION) {
          p.cd=3.5;
          s.peels.push({x:p.x,y:p.y,from:p.i,start:s.tick});
          s.signals.push({type:'toss',seat:p.i});
        }
      }
      s.peels=s.peels.filter(o=>{
        if(s.tick-o.start>300) return false;
        if(s.tick-o.start<12) return true;
        const q=yard.claim(s,o,14,p=>p.i!==o.from && !p.hurt && !(p.grip>s.tick));
        if(!q) return true;
        q.grip=s.tick+86;
        yard.push(o,q,195);miss(s,q,.56);
        return false;
      });
      for(const o of s.objects) {
        if(o.ready>s.tick) continue;
        const p=yard.claim(s,o,22,q=>!q.hurt && q.order[q.cursor]===o.food);
        if(!p) continue;
        o.ready=s.tick+103;
        p.cursor++;p.think=0;
        s.signals.push({type:'note',pitch:o.food,seat:p.i});
      }
      for(const p of s.players) if(!p.hurt && p.cursor===p.order.length && yard.distance(s.counter,p)<29) {
        p.orders++;score(s,p,3,p.x,p.y-35);p.think=0;menuFor(s,p);
      }
    }
  };
  return [parcel,treasure,fishing,dragon,hoops,orders];
}
if(typeof module!=='undefined' && module.exports) module.exports=schoolFestival;
