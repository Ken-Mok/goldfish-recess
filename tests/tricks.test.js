const test=require('node:test');
const assert=require('node:assert/strict');
const {create,step,ACTION:A,TRICK:T,LEFT:L,RIGHT:R,TRICK_TICKS,RECHARGE_TICKS,FPS}=require('../src/game.js');
const game=id=>create(id,{humans:4,seed:78});
const push=(s,...bits)=>step(s,bits.map(pressed=>({held:pressed,pressed})));
function wait(s,ticks=TRICK_TICKS) {
  for(let i=0;i<ticks;i++) step(s);
}
function hit(s) {
  push(s,T);
  assert.equal(s.players[1].incoming?.from,0);
  wait(s);
  assert.equal(s.players[1].reaction,'hit');
}
test('the plane, fishing and basketball warnings give the actual time limit of a hit',()=>{
  for(const id of ['flight','fishing','hoops']) {
    const s=game(id);
    hit(s);
    const seconds=(s.players[1].hitUntil-s.tick)/FPS;
    assert.ok(s.game.prank.tip.includes(seconds+' 秒'),id);
  }
});
test('a banana slows a rival but a fresh red tap still costs three steps',()=>{
  const s=game('lights'),b=s.players[1];
  assert.equal(T,32);
  assert.equal(s.game.keys,T|A|L|R|8|16);
  while(s.phase!=='green') step(s);
  hit(s);
  const a=s.players[0],startA=a.x,startB=b.x;
  for(let i=0;i<9;i++) push(s,R,R);
  assert.ok(a.x-startA>(b.x-startB)*1.7);
  while(s.phase!=='red') step(s);
  b.score=6;push(s,0,A);
  assert.equal(b.score,3);
});
test('a trick can be blocked even when charging and never replaces the primary action',()=>{
  const s=game('lights'),[a,b,c]=s.players;
  while(s.phase!=='green') step(s);
  b.score=4;c.score=7;c.readyAt=s.tick+100;
  push(s,T);
  assert.equal(c.incoming.from,0);
  assert.equal(a.readyAt,s.tick+RECHARGE_TICKS);
  wait(s,TRICK_TICKS-1);
  s.objects=[{x:c.x+5,y:c.y,gold:false}];push(s,0,0,T|A|R);
  assert.equal(c.score,8);
  assert.equal(c.reaction,'block');
  assert.equal(c.hitUntil,0);
  push(s,T,T);
  assert.equal(c.incoming,null);
  assert.equal(s.players.filter(p=>p.incoming).length,1);
});
test('every extra prank has a separate keyboard key, a counter and a recovery period',()=>{
  const {catalog,canTrick}=require('../src/game.js');
  const {lookup}=require('../src/input.js');
  const games=catalog.filter(g=>!g.quiz && !['shells','dragon','buns'].includes(g.id));
  assert.equal(games.length,12);
  for(const g of games) {
    assert.ok(g.prank && (g.keys&T),g.id);
    assert.equal(lookup(g.bounds?'KeyE':'KeyS',g.keys),T);
    if(!g.bounds) assert.equal(lookup('ArrowDown',g.keys),T);
    const s=game(g.id),[a,b]=s.players;
    while(!s.done && !canTrick(s,a)) step(s);
    assert.equal(s.done,false,g.id);
    push(s,T);
    assert.equal(b.incoming.from,0,g.id);
    push(s,0,T);
    assert.equal(b.reaction,'block',g.id);
    assert.ok(b.safeUntil>s.tick && a.readyAt>s.tick);
    const easy=create(g.id,{humans:1,difficulty:0,seed:123});
    while(!easy.done) {
      step(easy);
      assert.ok(!easy.players.some(p=>p.incoming),g.id);
    }
  }
});
test('a broken shield cannot open for two seconds and never affects the fuse',()=>{
  const s=game('parcel');
  s.rng=()=>.99;s.owner=0;
  Object.assign(s.players[1],{x:100,y:110});
  assert.equal(s.remaining,null);
  push(s,T);wait(s,38);push(s,0,A);
  assert.ok(s.players[1].shield>0);
  wait(s,17);
  assert.equal(s.players[1].shield,0);
  push(s,A);push(s,0,A);
  wait(s,s.game.throwTicks);
  assert.equal(s.owner,1);
  wait(s,125);push(s,0,A);wait(s,s.game.throwTicks);push(s,0,A);
  assert.ok(s.players[1].shield>0);
});
test('a muted beat caps the perfect bonus for a moment without hiding notes',()=>{
  const s=game('music');
  hit(s);wait(s,2*FPS-s.tick-1);
  const note=s.objects[0].key;
  push(s,note,note);
  assert.deepEqual(s.players.map(p=>p.score),[2,1,0,0]);
  wait(s,4*FPS-s.tick-1);
  const next=s.objects.find(o=>o.at===4).key;
  push(s,0,next);
  assert.equal(s.players[1].score,3);
});
test('a bait swap reduces one catch without hiding the reel cue',()=>{
  const s=game('fishing');
  hit(s);
  for(let i=0;i<2;i++) {
    const [a,b]=s.objects.filter(o=>!o.gold);
    for(const [p,o] of [[s.players[0],a],[s.players[1],b]]) {p.x=o.x;p.y=o.y<125?80:171;}
    push(s,A,A);
    wait(s,s.biteAt-s.tick);
    assert.equal(s.phase,'bite');
    push(s,A,A);
    assert.deepEqual(s.players.map(p=>p.score),[2+i*2,1+i*2,0,0]);
    wait(s,s.next-s.tick);
  }
});
test('a narrow hoop changes the margin but the centre is still worth three',()=>{
  for(const off of [false,true]) {
    const s=game('hoops');
    hit(s);
    s.balls=[];
    for(const p of s.players.slice(0,2)) {
      p.hasBall=true;p.catchTick=s.tick;p.charge=p.target+(off?.11:0);
    }
    step(s);
    assert.deepEqual(s.players.slice(0,2).map(p=>p.score),off?[2,0]:[3,3]);
  }
});
test('the order warning names the ticket limit and a full ticket stays full',()=>{
  const s=game('orders'),b=s.players[1];
  b.order=[L,A,R,L,R];
  hit(s);
  assert.equal(b.order.length,5);
  assert.match(s.game.prank.tip,/未夠 5 件/);
});
test('one extra snack can be added without losing the completed prefix',()=>{
  const s=game('orders'),b=s.players[1];
  const order=b.order.slice();
  const collect=key=>{
    const item=s.objects.find(o=>o.food===key && o.ready<=s.tick);
    b.x=item.x;b.y=item.y;step(s);
  };
  collect(order[0]);
  hit(s);
  assert.equal(b.cursor,1);
  assert.deepEqual(b.order,order.concat(A));
  collect(order[1]);collect(A);
  b.x=s.counter.x;b.y=s.counter.y;step(s);
  assert.equal(b.score,3);
});
test('ink never reveals an answer and only costs a point on an imperfect set',()=>{
  for(const perfect of [false,true]) {
    const s=game('memory'),b=s.players[1];
    push(s,T);assert.ok(!b.incoming);
    while(s.phase!=='play') step(s);
    hit(s);
    const keys=s.patterns[1].slice();
    if(!perfect) keys[0]=keys[0]===L?R:L;
    for(const bit of keys) {
      push(s,0,bit);
      assert.equal(b.score,0);
      assert.ok(!b.good && !b.hurt && !s.fx.length);
    }
    while(s.phase==='play') step(s);
    assert.equal(b.score,perfect?5:1);
    assert.equal(b.markedBy,-1);
  }
});
test('a quick answer dodges a chalk prank, a late correct answer still scores one',()=>{
  for(const fast of [true,false]) {
    const s=game('math'),b=s.players[1];
    push(s,T);wait(s,9);
    if(fast) push(s,0,s.answer);
    wait(s,TRICK_TICKS);
    assert.equal(b.reaction,fast?'dodge':'hit');
    if(!fast) push(s,0,s.answer);
    assert.equal(b.score,0);
    while(s.phase==='play') step(s);
    assert.equal(b.score,fast?2:1);
  }
});
test('the chest prank prioritizes an opener, but a block protects the progress',()=>{
  const s=game('treasure'),p=s.players[2],box=s.objects[0];
  s.decoys=[];p.x=box.x;p.y=box.y;
  s.players[1].score=30;
  push(s,0,0,A);push(s,T,0,A);
  assert.equal(p.incoming.from,0);
  push(s,0,0,T|A);
  assert.equal(p.reaction,'block');
  assert.equal(box.work,3);
});
test('a rolling ball trips grounded runners while jumpers can clear it',()=>{
  const grounded=game('hurdles');
  hit(grounded);
  push(grounded,0,A);
  assert.equal(grounded.players[1].air,0);
  const airborne=game('hurdles');
  push(airborne,T);wait(airborne,30);push(airborne,0,A);wait(airborne,24);
  assert.equal(airborne.players[1].reaction,'dodge');
  assert.equal(airborne.players[1].hurt,0);
});
test('a jam blocks only firing, then the water gun recovers',()=>{
  const s=game('balloons'),b=s.players[1];
  hit(s);
  const x=b.x;
  push(s,0,R|A);
  assert.ok(b.x>x && !s.shots.length);
  wait(s,FPS);push(s,0,A);
  assert.ok(s.shots.some(o=>o.i===1));
});
test('sweet potato halves steering for exactly two seconds without changing lift or gravity',()=>{
  const s=game('flight'),[,target,control]=s.players;
  s.next=99;
  push(s,T);wait(s,TRICK_TICKS-1);
  assert.equal(target.incoming.from,0);
  for(const p of [target,control]) {p.x=140;p.y=126;p.vy=0;}
  let puffs=0;
  for(let tick=0;tick<=2*FPS;tick++) {
    const x=target.x,normal=control.x;
    const key=(tick%40<20?R:L)|([7,21,80].includes(tick)?A:0);
    push(s,0,key,key);
    puffs+=s.signals.filter(e=>e.type==='puff').length;
    assert.equal(target.y,control.y,'vertical motion at '+tick);
    assert.equal(target.vy,control.vy);
    const ratio=tick<2*FPS?.5:1;
    assert.ok(Math.abs((target.x-x)/(control.x-normal)-ratio)<1e-9,'speed at '+tick);
  }
  assert.equal(puffs,3);
});

test('sweet potato slows a boosted dive, and a block avoids the whole effect',()=>{
  const {DOWN}=require('../src/game.js');
  const s=game('flight'),[,target,control,idle]=s.players;
  hit(s);
  for(const p of [target,control,idle]) {p.boostUntil=s.tick+180;p.y=90;p.vy=0;}
  push(s,0,DOWN,DOWN);
  assert.ok(control.y>target.y && target.y>idle.y);
  assert.ok(Math.abs((target.y-idle.y)/(control.y-idle.y)-.5)<1e-9);
  const blocked=game('flight');
  push(blocked,T);push(blocked,0,T);
  assert.equal(blocked.players[1].reaction,'block');
  for(let tick=0;tick<3*FPS;tick++) {
    step(blocked);
    assert.equal(blocked.players[1].hitUntil,0);
    assert.ok(!blocked.signals.some(e=>e.type==='puff'));
  }
});
