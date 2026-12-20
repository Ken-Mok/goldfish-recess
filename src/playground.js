// Schoolyard contests share a field and a clock. Each item lives only once.
function playgroundGames({yard,aiDelay,score,ACTION,DT}) {
  function drop(s,x,y,type,delay) {
    s.objects.push({x,y,type,start:s.tick,land:s.tick+delay});
  }
  function scatter(s) {
    for(let attempt=0;attempt<12;attempt++) {
      const x=24+Math.floor(s.rng()*336),y=84+Math.floor(s.rng()*107);
      if(s.objects.some(o=>Math.hypot(o.x-x,o.y-y)<36)) continue;
      const r=s.rng();
      drop(s,x,y,r<.2?'bomb':r<.42?'star':'bun',Math.round(82-23*s.time/s.game.seconds));
      break;
    }
  }
  const buns={
    init(s) {
      s.next=.68;
      for(const p of s.players) yard.place(p,p.x,145);
      drop(s,81,106,'bun',65);drop(s,192,153,'star',84);drop(s,307,115,'bun',60);
    },
    bot(s,p) {
      if(!p.think) {
        p.think=aiDelay(s,.13);
        let best=Infinity;
        for(const o of s.objects) {
          if(o.type==='bomb' || s.tick-o.start<[24,15,8][s.difficulty]) continue;
          const cost=yard.distance(p,o)+s.botRng()*[112,84,46][s.difficulty]-(o.type==='star'?36:0);
          if(cost<best) {best=cost;p.goal=o.x;p.goalY=o.y;}
        }
        const danger=yard.closest(s.objects,p,32,o=>o.type==='bomb' && o.land-s.tick<42);
        if(danger && s.botRng()<[.3,.57,.8][s.difficulty]) p.goal=p.x+(p.x>192?-48:48);
      }
      return yard.seek(p);
    },
    tick(s,c) {
      if(s.time>=s.next && s.remaining>1.45) {
        s.next=s.time+.52-.13*s.time/s.game.seconds;
        scatter(s);if(s.rng()<.34) scatter(s);
      }
      for(const p of s.players) yard.move(s,p,c[p.i]);
      for(const p of s.players) {
        if(p.cd || p.hurt || Math.hypot(p.dir,p.dy)<.78) continue;
        const q=yard.closest(s.players,p,21,q=>!q.hurt && !(q.bumpUntil>s.tick) &&
          (q.x-p.x)*p.dir+(q.y-p.y)*p.dy>8);
        if(!q) continue;
        yard.push(p,q,195);q.bumpUntil=s.tick+45;p.cd=.48;
        s.signals.push({type:'bubble',seat:p.i});
      }
      s.objects=s.objects.filter(o=>{
        if(o.land>s.tick) return true;
        if(o.type==='bomb') {
          for(const p of s.players) if(yard.distance(o,p)<=26) {
            score(s,p,-2,p.x,p.y-34);yard.push(o,p,132);
          }
          s.signals.push({type:'boom'});return false;
        }
        const p=yard.claim(s,o,18,q=>s.tick>=q.hitUntil && !q.hurt);
        if(!p) return s.tick-o.land<104;
        score(s,p,o.type==='star'?3:1,o.x,o.y-34);
        return false;
      });
    }
  };
  const hurdles={
    init(s) {
      for(const p of s.players) {
        yard.place(p,72+(p.i%2)*41,81+36*p.i);
        p.air=0;p.plan=-1;
      }
      s.next=.08;s.index=0;
    },
    bot(s,p) {
      const o=s.objects.find(o=>!o.passed[p.i]);
      if(!o) return yard.seek(p);
      if(p.plan!==o.id) {
        p.plan=o.id;
        p.jumpAt=.3+(s.botRng()-.5)*[1.2,1,.75][s.difficulty];
        p.goal=65+s.botRng()*(o.bonus?166:109);
        p.goalY=o.bonus && s.botRng()<[.27,.46,.63][s.difficulty]?o.gap:85+s.botRng()*100;
      }
      return yard.seek(p,(o.x-p.x)/o.v<=p.jumpAt?ACTION:0);
    },
    tick(s,c) {
      if(s.time>=s.next && s.remaining>2.15) {
        s.objects.push({x:399,id:s.index++,v:136+54*s.time/s.game.seconds,
          gap:88+Math.floor(s.rng()*94),bonus:s.index%2===1,passed:[0,0,0,0]});
        s.next=s.time+1.48-.38*s.time/s.game.seconds+s.rng()*.22;
      }
      for(const p of s.players) {
        yard.move(s,p,c[p.i]);
        if(!p.cd && !p.hurt && (c[p.i].pressed&ACTION)) {
          p.cd=.74;s.signals.push({type:'jump',seat:p.i});
        }
        p.air=p.cd?Math.round(31*Math.sin(Math.PI*p.cd/.74)):0;
      }
      for(const o of s.objects) {
        o.x-=o.v*DT;
        const crossing=p=>!o.passed[p.i] && p.x>=o.x-6;
        const through=p=>Math.abs(p.y-o.gap)<=20;
        const winner=o.bonus && yard.claim(s,{x:o.x,y:o.gap},Infinity,p=>crossing(p) && through(p));
        if(winner) o.bonus=false;
        for(const p of s.players) {
          if(!crossing(p)) continue;
          const n=through(p)?(p===winner?4:1):p.air>=13?2:0;
          o.passed[p.i]=n || -1;
          if(n) score(s,p,n,p.x,p.y-33-p.air);
          else {
            p.hurt=.4;p.speed=-105;s.signals.push({type:'miss',seat:p.i});
          }
        }
      }
      s.objects=s.objects.filter(o=>o.x>-14);
    }
  };
  const flight={
    init(s) {
      s.next=.1;s.index=0;
      for(const p of s.players) {
        yard.place(p,72+42*(p.i%2),63+41*p.i);
        p.boostUntil=0;
      }
    },
    bot(s,p) {
      let key=0;
      if(!p.think) {
        p.think=aiDelay(s);
        const target=yard.closest(s.objects,p,Infinity,o=>o.x>=p.x-8 && !o.passes?.[p.i]);
        if(target) {
          // Some pilots fly forward for gold. Regular rings allow a longer approach.
          p.goal=target.gold?[166,191,205][s.difficulty]+50*(s.botRng()-.5):
            [86,110,116][s.difficulty]+67*s.botRng();
          p.goalY=target.y+[68,52,46][s.difficulty]*(s.botRng()-.5);
          if(p.y-p.goalY>42 && s.botRng()<.65) key=ACTION;
        } else {p.goal=75+26*p.i;p.goalY=127;}
      }
      return yard.seek(p,key);
    },
    tick(s,c) {
      if(s.time>=s.next && s.remaining>2.05) {
        const y=59+Math.floor(s.rng()*129);
        s.objects.push({x:402,y,kind:'ring',gold:++s.index%3===0,passes:[]});
        if(s.index%4===2) s.objects.push({x:464,y:y>124?y-57:y+57,kind:'boost'});
        s.next=s.time+1.16-.23*s.time/s.game.seconds;
      }
      for(const p of s.players) {
        if(!p.cd && c[p.i].pressed&ACTION) {
          p.vy=-212;p.cd=.45;s.signals.push({type:'flap',seat:p.i});
        }
        yard.move(s,p,c[p.i],s.game.speed*(p.boostUntil>s.tick?1.55:1));
      }
      s.objects=s.objects.filter(o=>{
        o.x-=DT*(134+41*s.time/s.game.seconds);
        if(o.gold || o.kind==='boost') {
          const p=yard.claim(s,o,15);
          if(p) {
            if(o.gold) score(s,p,5,o.x,o.y-17);
            else {p.boostUntil=s.tick+180;s.signals.push({type:'bonus',seat:p.i});}
            return false;
          }
        } else for(const p of s.players) {
          if(o.passes[p.i] || yard.distance(o,p)>15) continue;
          o.passes[p.i]=1;
          score(s,p,2,p.x+12,p.y-19);
        }
        return o.x>-18;
      });
    }
  };
  return {buns,hurdles,flight};
}
if(typeof module!=='undefined' && module.exports) module.exports=playgroundGames;
