// A repeatable playthrough driven by visible cues. The browser runs the same
// choices via keyboard events. This is an observant player, not a human study.
function playerPolicy(Game) {
  const {LEFT:L,RIGHT:R,UP:U,DOWN:D,ACTION:A,TRICK:T}=Game;
  const value=expr=>{
    const [a,op,b]=expr.split(' ');
    return op==='+'?Number(a)+Number(b):Number(a)-Number(b);
  };
  const move=(distance,minus=L,plus=R)=>Math.abs(distance)<6?0:distance<0?minus:plus;
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const seen=[];
  let next=0,lastNote=-1;
  return s=>{
    const p=s.players[0],time=s.time;
    let held=0,pressed=0;
    const walk=o=>o?move(o.x-p.x)|move(o.y-p.y,U,D):0;
    const first=(items,rank=o=>distance(p,o))=>items.slice().sort((a,b)=>rank(a)-rank(b))[0];
    const fire=(key,delay=.25)=>{
      if(time<next || !key) return;
      pressed|=key;next=time+delay;
    };
    switch(s.id) {
      case 'shells': {
        const w=s.tide;
        if(w && s.tick<w.crest+18 && p.y<w.limit+10) {
          held=D;break;
        }
        const cost=o=>distance(p,o)-(o.gold?25:0);
        const shell=s.objects.filter(o=>o.age>.26 && (!w || o.y>w.edge+7)).sort((a,b)=>cost(a)-cost(b))[0];
        if(shell) held=move(shell.x-p.x)|move(shell.y-p.y,U,D);
        if(p.hasBall || s.players.slice(1).some(q=>distance(p,q)<38)) fire(A,.54);
        break;
      }
      case 'buns': {
        const fall=first(s.objects.filter(o=>o.type!=='bomb'),o=>
          distance(p,o)+Math.max(0,o.land-s.tick)*.65-(o.type==='star'?27:0));
        held=walk(fall);
        if(p.incoming && distance(p,{x:p.incoming.aim,y:p.incoming.aimY})<21) held=p.x>192?L:R;
        else if(p.readyAt<=s.tick) fire(A);
        break;
      }
      case 'lights': {
        if(s.phase==='red' || s.phase==='yellow' && time-s.phaseAt>.45) break;
        const coin=first(s.objects,o=>distance(p,o)-(o.gold?23:0));
        held=walk(coin);
        const cone=first(s.cones);
        if(coin && distance(p,cone)<23 && (coin.x-p.x)*(cone.x-p.x)+(coin.y-p.y)*(cone.y-p.y)>0)
          held=Math.abs(p.x-cone.x)>Math.abs(p.y-cone.y)?(p.y<cone.y?U:D):(p.x<cone.x?L:R);
        if(coin && distance(p,coin)>42 && !p.cd) fire(A);
        break;
      }
      case 'hurdles': {
        const o=s.objects.find(o=>!o.passed[0]);
        if(!o) break;
        held=move(184-p.x);
        if(o.bonus) held|=move(o.gap-p.y,U,D);
        if(o.x>p.x && o.x-p.x<o.v*.46) fire(A,.81);
        break;
      }
      case 'balloons': {
        const rank=o=>Math.abs(o.x-p.x)-(o.gold?23:0)-o.y*.2;
        const o=first(s.objects.filter(o=>o.y>22),rank);
        const item=first(s.items.filter(o=>s.tick>=o.ready && distance(p,o)<68));
        held=A|(!p.power && item?walk(item):o?walk({x:o.x,y:119}):0);break;
      }
      case 'flight': {
        const ring=s.objects.find(o=>o.x>=p.x-6 && o.x<=383 && !o.passes?.[0]);
        if(ring) {
          held=move((ring.gold?185:128)-p.x);
          if(ring.y-p.y>24 && p.vy>=0) held|=D;
          if(p.y+p.vy*.16>ring.y+36) fire(A,.17);
        } else held=move(96-p.x);
        break;
      }
      case 'memory':
        if(s.phase==='show' && s.display>=0) seen[s.display]=s.sequence[s.display];
        if(s.phase==='play') fire(seen[p.answers.length],.31);
        break;
      case 'math':
        if(s.phase==='play' && !p.answer && s.left<1.5) {
          const diff=value(s.question[0])-value(s.question[1]);
          fire(diff===0?A:diff>0?L:R);
        }
        break;
      case 'music': {
        const note=s.objects.find(o=>o.at>lastNote && Math.abs(o.at-time)<.08);
        if(note) {fire(note.key);lastNote=note.at;}
        break;
      }
      case 'parcel': {
        if(s.burst) break;
        const owner=s.players[s.owner];
        if(owner===p) {
          const rival=first(s.players.slice(1),o=>distance(p,o)+(o.shield?77:0));
          held=walk(rival)|A;
        } else {
          held=(p.x<49?R:p.x>335?L:p.x<owner.x?L:R)|(p.y<90?D:p.y>185?U:p.y<owner.y?U:D);
          if(s.recipient===0 && s.flight>7 && !p.cd) fire(A);
        }
        break;
      }
      case 'treasure': {
        const mine=s.objects.find(o=>o.by===0 && !o.warn);
        const chest=mine || first(s.objects.filter(o=>!o.warn && o.by<0),o=>distance(p,o)-(o.value===5?26:0));
        if(chest) held=distance(p,chest)<=21?A:walk(chest);
        break;
      }
      case 'fishing': {
        if(p.reel) break;
        if(s.phase==='bite' && p.cast>=0) fire(A);
        if(s.phase==='wait' && p.cast<0) {
          const fish=first(s.objects.filter(o=>(p.y<125)===(o.y<125)),o=>distance(p,o)-(o.gold?90:0));
          if(p.focus===fish?.id) fire(A);
          else if(fish) held=walk({x:fish.x,y:fish.y<125?75:178});
        }
        break;
      }
      case 'dragon': {
        const water=s.objects.find(o=>o.kind==='current' && o.x>p.x-8);
        const danger=s.objects.find(o=>o.kind==='rock' && o.x>p.x && o.x-p.x<64 && Math.abs(p.y-o.y)<18);
        if(danger) held=danger.y>132?U:D;
        else held=water?walk({x:Math.min(299,water.x+20),y:water.y}):move(113-p.x);
        if(p.incoming || p.readyAt<=s.tick) fire(A,.32);
        break;
      }
      case 'hoops': {
        if(p.hasBall) {if(p.charge<p.target-.04) held=A;break;}
        const ball=first(s.balls);
        const rival=first(s.players.filter(q=>q.hasBall));
        held=walk(ball || rival);
        if(rival && distance(p,rival)<30) fire(A,.44);
        break;
      }
      case 'orders': {
        const food=p.order[p.cursor];
        const spot=food?first(s.objects.filter(o=>o.food===food),o=>distance(p,o)+Math.max(0,o.ready-s.tick)):s.counter;
        held=walk(spot);
        if(!p.cd) fire(A);
        break;
      }
      default:throw new Error(s.id);
    }
    if(s.game.prank && (p.incoming || Game.canTrick(s,p))) pressed|=T;
    return {held,pressed};
  };
}
// Compare the same seeds without a browser for a quick balance check.
// Holding the primary key and rapidly tapping it are separate behaviours.
function review(Game,trials) {
  const styles=['cues','idle','hold','tap','cycle'];
  const rows=[];
  for(const game of Game.catalog) {
    const result={game:game.id};
    for(const style of styles) {
      let total=0,tops=0;
      for(let seed=1;seed<=trials;seed++) {
        const s=Game.create(game.id,{humans:1,difficulty:1,seed});
        const decide=playerPolicy(Game);
        let held=0;
        while(!s.done) {
          let pressed=0;
          if(s.tick%6===0) {
            if(style==='cues') {
              const previous=held;
              ({held,pressed}=decide(s));
              pressed|=held&~previous&s.game.steer;
            }
            if(style==='hold') {
              held=Game.ACTION;pressed=s.tick===0?Game.ACTION:0;
            }
            if(style==='tap') pressed=Game.ACTION;
            if(style==='cycle') pressed=[Game.LEFT,Game.RIGHT,Game.ACTION][(s.tick/6)%3];
          }
          Game.step(s,[{held:held|pressed,pressed}]);
        }
        const score=s.players[0].score;
        total+=score;
        if(s.players.every(q=>q.score<=score)) tops++;
      }
      result[style]=(total/trials).toFixed(1)+' ('+tops+'/'+trials+')';
    }
    rows.push(result);
  }
  return rows;
}
if(typeof module!=='undefined' && module.exports) {
  module.exports=playerPolicy;
  if(require.main===module) {
    const trials=Number(process.argv[2]||16);
    if(!Number.isInteger(trials) || trials<1) throw new Error('Choose a positive number of trials');
    console.log('Mean points and first places, including ties');
    console.table(review(require('../src/game.js'),trials));
  }
}
