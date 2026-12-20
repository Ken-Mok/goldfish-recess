// Positions refer to the player's feet, increasing toward the dry sand.
function beachGame(rules) {
  'use strict';
  const {yard,UP,DOWN,ACTION,DT,clamp,score,aiDelay,steer}=rules;
  const near=yard.distance;
  const top=76,bottom=199,speed=116;
  const bounds=[16,top,368,bottom];
  function init(s) {
    s.objects=[];s.next=.6;
    s.balls=[[96,111],[288,111],[192,185]].map(([x,y])=>({x,y,ready:0}));
    s.throws=[];
    s.nextWave=s.tick+196+Math.floor(s.rng()*103);s.tide=null;
    for(const p of s.players) {
      Object.assign(p,{y:146,goalY:146,vy:0,dy:0,wave:0,hasBall:false,safeUntil:0,wash:null});
      for(const dx of [-28,28]) s.objects.push({x:p.x+dx,y:p.y,age:.5,gold:false});
      s.objects.push({x:p.x,y:94,age:.5,gold:true});
    }
  }
  function addShell(s,bonus=false) {
    const bank=bonus?top:Math.max(top,(s.tide?.edge??0)+11);
    for(let i=0;i<40;i++) {
      const o={x:18+s.rng()*348,y:bank+s.rng()*(bonus?46:bottom-bank),age:0};
      if(s.objects.every(q=>near(q,o)>24) && s.players.every(p=>near(p,o)>20)
        && s.balls.every(b=>near(b,o)>20)) {
        o.gold=bonus || s.rng()<(o.y<125?.30:.09);
        s.objects.push(o);return true;
      }
    }
    return false;
  }
  function spawn(s) {
    if(s.remaining<.6) return;
    const visible=s.objects.filter(o=>!s.tide || o.y>s.tide.edge).length;
    if(visible>=5 && s.time<s.next) return;
    s.next=s.time+.45;
    // Keep several routes available when the four collectors meet.
    const count=Math.max(1,6-visible);
    for(let i=0;i<count && s.objects.length<16;i++) if(!addShell(s)) break;
  }
  function bot(s,p) {
    let press=0;
    if(p.wash) return {held:0,pressed:0};
    const tide=s.tide;
    if(tide && s.tick-tide.start>[66,48,31][s.difficulty] && s.tick<tide.crest+28) {
      if(p.y<tide.limit+9) return {held:DOWN,pressed:0};
      p.think=0;
    }
    if(!p.think) {
      p.think=aiDelay(s,[.27,.21,.085][s.difficulty]);
      let best=Infinity;
      for(const o of s.objects) {
        if(o.age<.26) continue;
        if(tide && o.y<=tide.edge+6) continue;
        const cost=near(o,p)+s.botRng()*[83,64,36][s.difficulty]-(o.gold?27:0);
        if(cost<best) {p.goal=o.x;p.goalY=o.y;best=cost;}
      }
      if(s.difficulty) {
        const danger=s.throws.find(t=>t.to===p.i && s.tick-t.start>10);
        if(danger && near(danger,p)<23 && s.botRng()<[0,.4,.7][s.difficulty]) {
          p.goal=danger.x+(danger.x>192?-50:50);
        }
        if(p.hasBall) {
          if(s.botRng()<[0,.34,.58][s.difficulty]) press=ACTION;
        } else if(!p.cd && s.players.some(q=>q!==p && near(q,p)<40)
          && s.botRng()<[0,.24,.48][s.difficulty]) press=ACTION;
      }
    }
    const vertical=Math.abs(p.goalY-p.y)<4?0:p.goalY<p.y?UP:DOWN;
    return {held:steer(p,p.goal)|vertical,pressed:press};
  }
  function bump(p,q,force,stun) {
    const d=near(q,p);
    q.speed=force*(d?(q.x-p.x)/d:Math.sign(q.i-p.i));
    q.vy=force*(d?(q.y-p.y)/d:0);
    q.hurt=stun;
  }
  function bubbles(s,casting) {
    for(const p of casting) {
      p.cd=2.6;p.wave=.35;
      s.signals.push({type:'bubble',seat:p.i});
      for(const q of s.players) if(!casting.includes(q) && !q.hurt && s.tick>=q.safeUntil && near(p,q)<=48) {
        bump(p,q,315,.4);q.safeUntil=s.tick+70;
      }
    }
  }
  function pickup(s,b) {
    if(s.tick<b.ready || b.y<=s.tide?.edge) return true;
    const nearby=s.players.filter(p=>!p.hurt && !p.hasBall && (!p.cpu || s.difficulty)
      && near(p,b)<=14);
    if(!nearby.length) return true;
    const d=Math.min(...nearby.map(p=>near(p,b)));
    const closest=nearby.filter(p=>near(p,b)<=d+.001);
    const p=closest[Math.floor(s.rng()*closest.length)];
    p.hasBall=true;s.signals.push({type:'pickup',seat:p.i});
    return false;
  }
  function launch(s,p) {
    const q=s.players.filter(q=>q!==p && !q.hurt && s.tick>=q.safeUntil
      && !s.throws.some(t=>t.to===q.i)).sort((a,b)=>near(p,a)-near(p,b))[0];
    if(!q) return;
    p.hasBall=false;p.cd=Math.max(p.cd,.5);
    s.throws.push({from:p.i,to:q.i,ox:p.x,oy:p.y,x:q.x,y:q.y,start:s.tick,end:s.tick+40});
    s.signals.push({type:'toss',seat:p.i},{type:'warning',seat:q.i});
  }
  function flying(s,t) {
    if(s.tick<t.end) return true;
    const q=s.players[t.to];
    const hit=near(q,t)<=19 && s.tick>=q.safeUntil && !q.hurt;
    if(hit) {
      bump({x:t.ox,y:t.oy,i:t.from},q,267,.78);
      q.safeUntil=s.tick+112;
    }
    s.signals.push({type:hit?'hit':'dodge',seat:q.i});
    s.balls.push({x:t.x,y:t.y,ready:s.tick+23});
    return false;
  }
  function walk(p,held,stick) {
    p.wave=Math.max(0,p.wave-DT);
    // Beach headings keep raw keyboard axes. Scale diagonal speed here,
    // and normalise a stick in its original percentage units.
    if(stick) {
      const scale=Math.max(100,Math.hypot(stick[0],stick[1]));
      p.dir=stick[0]/scale;p.dy=stick[1]/scale;
    } else [p.dir,p.dy]=yard.keyAxes(held);
    if(p.dir) p.lastDir=p.dir;
    const v=!stick && p.dir && p.dy?speed*Math.SQRT1_2:speed;
    [p.x,p.y]=yard.nextPosition(p,v,bounds);
    p.speed*=.915;p.vy*=.915;
  }
  function collect(s,o) {
    o.age+=DT;
    if(o.age<.26 || o.y<=s.tide?.edge) return true;
    const eligible=s.players.filter(p=>!p.hurt && near(p,o)<=13);
    if(!eligible.length) return o.age<8;
    const d=Math.min(...eligible.map(p=>near(p,o)));
    for(const p of eligible) if(near(p,o)<=d+.001) score(s,p,o.gold?3:1,o.x,p.y-27);
    return false;
  }
  function tide(s) {
    if(!s.tide && s.tick>=s.nextWave && s.remaining>6.2) {
      const start=s.tick;
      s.tide={start,rise:start+90,crest:start+138,limit:127+Math.floor(s.rng()*39),edge:64};
      s.signals.push({type:'surf'});
    }
    const w=s.tide;
    if(!w) return;
    if(s.tick>w.crest+86) {
      s.tide=null;s.nextWave=s.tick+170+Math.floor(s.rng()*140);
      s.objects=s.objects.slice(-13);
      addShell(s,true);addShell(s);addShell(s);
      return;
    }
    if(s.tick===w.rise) s.signals.push({type:'splash'});
    const u=clamp(Math.min((s.tick-w.rise)/48,(w.crest+86-s.tick)/70),0,1);
    w.edge=64+(w.limit-64)*Math.sin(Math.PI/2*u);
    if(s.tick===w.crest) s.objects=s.objects.filter(o=>o.y>w.limit);
  }
  function wash(s,p) {
    p.wash={x:p.x,y:p.y,start:s.tick,end:s.tick+144,back:180+4*p.i};
    p.hurt=144*DT;p.speed=p.vy=p.dir=p.dy=p.wave=0;
    p.safeUntil=s.tick+204;
    s.signals.push({type:'splash',seat:p.i});
  }
  function returnToShore(s,p) {
    const w=p.wash,age=s.tick-w.start;
    const pull=clamp(age/42,0,1),push=clamp((age-68)/76,0,1);
    p.x=clamp(w.x+Math.sin(age*Math.PI/48)*11,16,368);
    p.y=w.y+(51-w.y)*Math.sin(Math.PI/2*pull)+(w.back-51)*(1-Math.cos(push*Math.PI))/2;
    if(s.tick<w.end) return;
    p.wash=null;p.hurt=p.think=0;
    s.signals.push({type:'dodge',seat:p.i});
  }
  function tick(s,c) {
    tide(s);
    spawn(s);
    const acting=s.players.filter(p=>!p.wash && !p.hurt && (c[p.i].pressed&ACTION));
    const casting=acting.filter(p=>!p.hasBall && !p.cd);
    for(const p of acting) if(p.hasBall) launch(s,p);
    bubbles(s,casting);
    for(const p of s.players) if(!p.wash) {
      if(p.hurt) walk(p,0);
      else walk(p,c[p.i].held,c[p.i].stick);
      if(p.y<=s.tide?.edge) wash(s,p);
    }
    s.throws=s.throws.filter(t=>flying(s,t));
    s.balls=s.balls.filter(b=>pickup(s,b));
    s.objects=s.objects.filter(o=>collect(s,o));
    for(const p of s.players) if(p.wash) returnToShore(s,p);
  }
  return {init,bot,tick,walk};
}
if(typeof module!=='undefined' && module.exports) module.exports=beachGame;
