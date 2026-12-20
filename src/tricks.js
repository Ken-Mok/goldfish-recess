// Common targeting, response window and cooldown. The pie and splash
// already use the primary action. Other rounds have a separate prank key.
function schoolTricks(rules) {
  'use strict';
  const {SEATS,LEFT,RIGHT,ACTION,TRICK,DT,TRICK_TICKS,RECHARGE_TICKS,PIE_RADIUS,seatX}=rules;
  const nextAttemptTicks=240,orderLimit=5;
  const moves={
    lights:['蕉皮','踩中會跑慢一陣。'],
    hurdles:['滾波','中招會絆一絆，跳起都避到。'],
    balloons:['塞喉','水槍會停射一陣，仲可以行。'],
    flight:['番薯','放屁 2 秒，左右同急降慢一半。'],
    memory:['墨汁','嗰組未答啱晒就少 1 分。'],
    math:['粉筆','唔夠快交卷，答啱都只得 1 分。'],
    treasure:['震箱','優先打斷開緊箱嘅對手。'],
    parcel:['拆盾','打破護盾，兩秒內開唔返。'],
    music:['走音','兩秒內正中節拍都只得 1 分。'],
    fishing:['換餌',`${nextAttemptTicks*DT} 秒內釣到嘅第一條魚少 1 分。`],
    hoops:['縮框',`${nextAttemptTicks*DT} 秒內射嘅第一球，綠色位收窄。`],
    orders:['加單',`張單未夠 ${orderLimit} 件，就喺尾加多個包。`]
  };
  const sealed=s=>s.id==='memory' || s.id==='math';
  function register(game) {
    if(!moves[game.id]) return;
    const [name,tip]=moves[game.id];
    game.prank={name,tip};
    game.keys|=TRICK;
  }
  function init(s) {
    for(const p of s.players) {
      p.readyAt=0;p.safeUntil=0;p.hitUntil=0;p.incoming=null;
      if(sealed(s)) p.markedBy=-1;
    }
  }
  function ready(s,p) {
    if(s.tick<p.readyAt || p.hurt || s.burst || (s.remaining!==null && s.remaining<=TRICK_TICKS*DT)) return false;
    if(sealed(s)) return s.phase==='play' && s.left>(TRICK_TICKS+1)*DT;
    return true;
  }
  function apply(s,p,attack) {
    switch(s.id) {
      case 'buns': case 'dragon':
        p.hitUntil=s.tick+(s.id==='buns'?48:30);
        p.hurt=Math.max(p.hurt,(p.hitUntil-s.tick)*DT);
        if(s.id==='dragon') p.boostUntil=0;
        break;
      case 'lights':p.hitUntil=s.tick+75;break;
      case 'hurdles':p.hurt=Math.max(p.hurt,.5);p.hitUntil=s.tick+30;break;
      case 'balloons':p.hitUntil=s.tick+54;break;
      case 'parcel':p.shield=0;p.hitUntil=s.tick+120;break;
      case 'music':p.hitUntil=s.tick+120;break;
      case 'fishing': case 'hoops':p.hitUntil=s.tick+nextAttemptTicks;break;
      case 'orders':
        if(p.order.length<orderLimit) p.order.push(ACTION);
        p.hitUntil=s.tick+54;
        break;
      case 'flight':p.hitUntil=s.tick+s.game.slowTicks;break;
      case 'treasure':p.hurt=.47;p.hitUntil=s.tick+28;break;
      case 'memory': case 'math':
        p.markedBy=attack.from;p.hitUntil=s.tick+Math.ceil(s.left/DT);
        break;
    }
  }
  function tick(s,c) {
    const pie=s.game.trick==='pie',launch=[];
    for(const p of s.players) {
      const incoming=p.incoming,cmd=c[p.i],available=ready(s,p);
      let use=!!(cmd.pressed&(s.game.prank?TRICK:ACTION));
      if(p.cpu) {
        // Easy classmates only defend. Reactions use the visible warning.
        if(incoming && s.tick===incoming.start+26 && s.botRng()<[.12,.34,.61][s.difficulty]) {
          if(pie) incoming.dodge=incoming.aim<=192?RIGHT:LEFT;
          else use=true;
        }
        if(incoming?.dodge) cmd.held=incoming.dodge;
        if(!incoming && available && s.time>3 && s.difficulty>0)
          use=s.botRng()<[0,.10,.20][s.difficulty]*DT;
      }
      const blocked=!!incoming && !pie && use;
      if(incoming && (blocked || s.tick-incoming.start>=TRICK_TICKS)) {
        const dodged=(pie && Math.hypot(p.x-incoming.aim,p.y-incoming.aimY)>PIE_RADIUS)
          || (s.id==='hurdles' && p.air>=10) || (s.id==='math' && !!p.answer);
        p.incoming=null;
        p.safeUntil=s.tick+132;
        p.reaction=blocked?'block':dodged?'dodge':'hit';
        p.reactionUntil=s.tick+42;
        if(!blocked && !dodged) apply(s,p,incoming);
        s.signals.push({type:p.reaction,seat:p.i});
      }
      if(use && available && !blocked && !p.hurt) launch.push(p);
    }
    // Resolve every defence first. Ties for the leading eligible rival
    // break clockwise, and two simultaneous attacks cannot pile onto one seat.
    for(const p of launch) {
      let target,best=-1;
      for(let step=1;step<SEATS;step++) {
        const q=s.players[(p.i+step)%SEATS];
        if(q.incoming || s.tick<q.safeUntil || q.markedBy>=0) continue;
        if(s.game.trick==='splash' && Math.hypot(q.x-p.x,q.y-p.y)>s.game.reach) continue;
        const opening=s.id==='treasure' && s.objects.some(o=>o.by===q.i);
        const priority=q.score+(opening?1000:0);
        if(priority>best) {target=q;best=priority;}
      }
      if(!target) continue;
      p.readyAt=s.tick+RECHARGE_TICKS;
      target.incoming={from:p.i,origin:p.x,originY:p.y,aim:target.x,aimY:target.y,start:s.tick};
      s.signals.push({type:s.game.trick==='splash'?'splash':'toss',seat:p.i},{type:'warning',seat:target.i});
    }
  }
  function reveal(s) {
    if(!sealed(s)) return;
    for(const p of s.players) {
      // All four players can finish the memory round early.
      p.incoming=null;p.markedBy=-1;p.hitUntil=0;
    }
  }
  return {register,init,ready,tick,reveal};
}
if(typeof module!=='undefined' && module.exports) module.exports=schoolTricks;
