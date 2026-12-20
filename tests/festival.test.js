const test=require('node:test');
const assert=require('node:assert/strict');
const {create,step,FPS,LEFT:L,RIGHT:R,ACTION:A}=require('../src/game.js');

const command=pressed=>({held:pressed,pressed});
const push=(s,...bits)=>step(s,bits.map(command));
const tickTo=(s,seconds)=>{while(s.tick<Math.round(seconds*FPS) && !s.done) step(s);};
const points=s=>s.players.map(p=>p.score);
const game=id=>create(id,{seed:88,humans:4});

test('the bomb reaches nearby classmates across seat numbers, can be blocked in flight and only scores on delivery',()=>{
  const s=game('parcel');
  s.owner=0;
  Object.assign(s.players[3],{x:94,y:107});
  push(s,A);
  assert.equal(s.recipient,3);
  tickTo(s,.25);
  push(s,0,0,0,A);
  tickTo(s,.5);
  assert.equal(s.owner,0);
  assert.equal(s.players[3].shield,0);
  assert.ok(s.players[3].cd>0);
  assert.deepEqual(points(s),[0,0,0,0]);
  tickTo(s,.70);
  s.rng=()=>.99;
  push(s,A);
  assert.equal(s.owner,0);
  assert.equal(s.recipient,3);
  tickTo(s,1.15);
  assert.equal(s.owner,3);
  assert.deepEqual(points(s),[1,0,0,0]);
  s.rng=()=>0;
  push(s,0,0,0,R);
  assert.equal(s.burst,true);
  assert.deepEqual(points(s),[3,2,2,0]);
  tickTo(s,2.1);
  assert.equal(s.burst,false);
  assert.equal(s.index,1);
});

test('a throw cannot reset the risk or transfer it before the bomb arrives',()=>{
  const s=game('parcel');
  s.owner=0;
  Object.assign(s.players[1],{x:95,y:110});
  tickTo(s,.8);
  push(s,A);
  assert.equal(s.recipient,1);
  s.rng=()=>0;
  tickTo(s,.90);
  assert.equal(s.burst,true);
  assert.equal(s.owner,0);
  assert.equal(s.recipient,-1);
  assert.deepEqual(points(s),[0,2,2,2]);
  assert.equal(s.signals.filter(e=>e.type==='boom').length,1);
});

test('eight unpredictable blasts are replayable and unaffected by throw spam or bots',()=>{
  function play(seed,humans) {
    const s=create('parcel',{seed,humans}),blasts=[];
    assert.equal(s.remaining,null);
    while(!s.done && s.tick<90*FPS) {
      if(humans===4) push(s,R|A,L|A,R|A,L|A);
      else step(s);
      if(s.signals.some(e=>e.type==='boom')) blasts.push(s.tick);
    }
    assert.equal(blasts.length,8);
    assert.equal(s.done,true);
    assert.equal(s.remaining,0);
    return blasts;
  }
  const first=[];
  for(let seed=1;seed<=48;seed++) {
    const blasts=play(seed,4);
    assert.deepEqual(play(seed,0),blasts);
    first.push(blasts[0]);
  }
  assert.ok(new Set(first).size>24);
  assert.ok(Math.min(...first)<2*FPS && Math.max(...first)>4*FPS);
});

test('a contested real chest pays one winner once and holding a fake chest loses a point',()=>{
  const s=game('treasure'),box=s.objects[0];
  s.decoys=[];
  for(const p of s.players) {p.x=box.x;p.y=box.y;}
  for(let i=0;i<78;i++) push(s,A,A,A,A);
  assert.equal(points(s).reduce((a,b)=>a+b,0),box.value);
  const p=s.players[0],decoy=s.objects[0];
  s.decoys=[decoy.id];
  p.x=decoy.x;p.y=decoy.y;p.score=4;
  for(let i=0;i<78;i++) push(s,A);
  assert.equal(p.score,3);
  assert.ok(p.hurt>0);
});

test('fishing counts one reel per cast, rejects false starts and doubles a golden catch',()=>{
  const s=game('fishing');
  const target=o=>{const p=s.players[o.id];p.x=o.x;p.y=o.y<125?77:173;};
  s.objects.forEach(target);
  push(s,A,A,A,A);
  assert.deepEqual(s.players.map(p=>p.cast),[0,1,2,3]);
  const early=s.objects.find(o=>!o.gold).id;
  push(s,...s.players.map(p=>p.i===early?A:0));
  tickTo(s,s.biteAt/FPS+.1);
  push(s,A,A,A,A);
  push(s,A,A,A,A);
  assert.deepEqual(points(s),s.objects.map(o=>o.id===early?0:o.gold?4:2));
  tickTo(s,3.4);
  assert.equal(s.index,1);
  assert.ok(s.players.every(p=>p.reel===0 && p.cast===-1));
});

test('a dragon boat can steer without a penalty while tapping alone only earns two strokes',()=>{
  const s=game('dragon');
  for(let i=0;i<8;i++) {
    push(s,i%2?R:L);
    for(let j=0;j<6;j++) step(s,[{held:i%2?R:L,pressed:0}]);
  }
  assert.deepEqual(points(s),[2,0,0,0]);
  push(s,L);
  push(s,L);
  assert.equal(s.players[0].hurt,0);
  assert.equal(s.players[0].score,2);
});

test('a wave cancels the leader’s boost but a timely block works during recharge',()=>{
  for(const defend of [false,true]) {
    const s=game('dragon'),victim=s.players[2];
    victim.score=8;victim.boostUntil=125;victim.readyAt=300;
    push(s,A);
    assert.equal(victim.incoming.from,0);
    const ready=s.players[0].readyAt;
    tickTo(s,.4);
    push(s,A,0,defend?A:0);
    assert.equal(s.players[0].readyAt,ready);
    tickTo(s,1);
    assert.equal(victim.incoming,null);
    assert.equal(victim.score,8);
    assert.equal(victim.boostUntil,defend?125:0);
    assert.equal(victim.reaction,defend?'block':'hit');
    assert.equal(victim.readyAt,300);
    push(s,0,0,L,A);
    assert.equal(victim.incoming,null);
    assert.equal(victim.score,defend?9:8);
    tickTo(s,1.7);
    push(s,0,0,defend?R:L);
    assert.equal(victim.score,defend?10:9);
  }
});

test('a pie locks onto the old tray position, misses a sidestep and blocks catches briefly',()=>{
  for(const dodge of [false,true]) {
    const s=game('buns'),victim=s.players[1];
    s.next=99;s.objects=[];
    push(s,A);
    const old=victim.x;
    assert.equal(victim.incoming.aim,old);
    for(let i=0;i<25;i++) push(s,0,dodge?R:0);
    assert.equal(victim.incoming.aim,old);
    tickTo(s,1);
    assert.equal(victim.reaction,dodge?'dodge':'hit');
    const bun=()=>({x:victim.x,y:victim.y,start:s.tick-60,land:s.tick+1,type:'bun'});
    s.objects=[bun()];push(s);
    assert.equal(victim.score,dodge?1:0);
    s.objects=[];
    tickTo(s,2);
    s.objects=[bun()];push(s);
    assert.equal(victim.score,dodge?2:1);
  }
});

test('simultaneous tricks do not stack or hit the sender and easy bots leave players alone',()=>{
  for(const id of ['dragon','buns']) {
    const s=game(id);
    push(s,A,A,A,A);
    assert.deepEqual(s.players.map(p=>p.incoming.from),[3,0,1,2]);
    const easy=create(id,{humans:1,difficulty:0,seed:9});
    while(!easy.done) {
      step(easy);
      assert.ok(easy.players.every(p=>!p.incoming));
    }
  }
});

test('basketball shoots on release, awards two or three and changes target only after a shot',()=>{
  const s=game('hoops');
  const [a,b,c]=s.players;
  s.balls=[];
  for(const p of [a,b]) {p.hasBall=true;p.catchTick=0;}
  a.target=.42;b.target=.51;c.target=.62;
  for(let i=0;i<30;i++) push(s,A,A,A);
  assert.deepEqual(points(s),[0,0,0,0]);
  step(s);
  assert.deepEqual(points(s),[3,2,0,0]);
  assert.equal(a.target,s.targets[1]);
  assert.equal(c.shots,0,'a runner without a ball cannot shoot');
  assert.equal(a.shots,1);
  push(s,A);step(s);
  assert.equal(a.shots,1);
});

function visit(s,p,location) {
  p.x=location.x;p.y=location.y;
  step(s);
}
test('running past the wrong ingredient cannot finish a ticket or consume the item',()=>{
  const s=game('orders'),p=s.players[0];
  p.order=[A,L,R];
  const drink=s.objects.find(o=>o.food===R);
  visit(s,p,s.objects.find(o=>o.food===A));
  visit(s,p,drink);
  assert.equal(p.cursor,1);
  assert.equal(drink.ready,0);
  visit(s,p,s.counter);
  assert.equal(p.score,0);
  visit(s,p,s.objects.find(o=>o.food===L));
  visit(s,p,drink);
  visit(s,p,s.counter);
  assert.equal(p.score,3);
});
test('the kitchen restocks and orders grow after three deliveries',()=>{
  const s=game('orders'),p=s.players[0];
  for(let i=0;i<3;i++) {
    for(const key of p.order) {
      const station=s.objects.find(o=>o.food===key);
      visit(s,p,station);
      assert.ok(station.ready>s.tick);
    }
    visit(s,p,s.counter);
    tickTo(s,s.time+1.9);
  }
  assert.equal(p.orders,3);
  assert.equal(p.order.length,3);
  assert.equal(p.score,9);
});
