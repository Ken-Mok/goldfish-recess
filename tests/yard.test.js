const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../src/game.js');
const {create,step,LEFT:L,RIGHT:R,UP:U,DOWN:D,ACTION:A,TRICK:T}=Game;
const {lookup,layout}=require('../src/input.js');

test('four classmates can move down, act and prank without sharing a key',()=>{
  const mask=L|R|U|D|A|T;
  assert.deepEqual(layout(mask),[L,R,U,D,A,T]);
  for(const [i,keys] of [
    ['KeyS','Space','KeyE'],['KeyK','KeyU','KeyO'],['ArrowDown','Enter','ShiftRight'],['KeyG','KeyR','KeyY']
  ].entries()) {
    assert.deepEqual(keys.map(key=>lookup(key,4,mask)),[[i,D],[i,A],[i,T]]);
  }
  assert.deepEqual(lookup('KeyS',1,L|R|A|T),[0,T]);
  assert.deepEqual(lookup('ArrowDown',1,mask),[0,D]);
});

const start=id=>create(id,{humans:4,seed:88});
const press=(s,...keys)=>step(s,keys.map(pressed=>({pressed,held:pressed})));
function move(s,key,ticks) {
  for(let i=0;i<ticks;i++) step(s,[{held:key,pressed:i===0?key:0}]);
}

test('the chase starts out of reach, allows a diagonal pursuit and passes only to a close rival',()=>{
  const s=start('parcel');
  s.owner=0;
  const [p,q,near]=s.players;
  const {x,y}=p;
  press(s,A);
  assert.equal(s.recipient,-1);
  move(s,R|D,14);
  assert.ok(p.y>y+12 && p.x>x+12,'diagonal run');
  assert.equal(s.recipient,-1);
  q.x=p.x+34;q.y=p.y;
  near.x=p.x;near.y=p.y-18;
  press(s,A);
  assert.equal(s.recipient,2);
  assert.equal(s.owner,0);
  assert.equal(p.score,0);
  move(s,L,s.game.throwTicks);
  assert.equal(s.owner,2);
  assert.equal(p.score,1);
});

test('every activity gets extra play, including full questions, beats and random blasts',()=>{
  const seconds={shells:36,buns:28,lights:28,hurdles:30,balloons:30,flight:29,math:32,music:30,
    treasure:34,fishing:34,dragon:27,hoops:30,orders:30};
  for(const [id,duration] of Object.entries(seconds)) assert.equal(start(id).remaining,duration,id);
  assert.equal(start('parcel').game.bombs,8);
  assert.equal(start('memory').game.sets,5);
  assert.ok(start('music').objects.at(-1).at>=29);
  const math=start('math');
  move(math,0,31*60);
  assert.equal(math.index,9);
});

test('the carrier gets exactly 25 percent extra speed only while carrying the bomb',()=>{
  const s=start('parcel'),[a,b]=s.players;
  s.owner=0;
  function ratio() {
    const x=a.x,u=b.x;
    press(s,R,R);
    return (a.x-x)/(b.x-u);
  }
  assert.ok(Math.abs(ratio()-1.25)<1e-9);
  b.x=a.x+30;b.y=a.y;
  press(s,A);
  assert.equal(s.recipient,1);
  assert.ok(Math.abs(ratio()-1)<1e-9);
  move(s,0,s.game.throwTicks);
  assert.equal(s.owner,1);
  assert.ok(Math.abs(ratio()-.8)<1e-9);
});

test('one falling snack has one landing spot for the entire yard and no duplicate award',()=>{
  const s=start('buns'),[a,b]=s.players;
  assert.ok(s.objects.some(o=>o.land>0),'show the first landing spots before play');
  s.objects=[{x:144,y:123,start:0,land:3,type:'star'}];s.next=99;
  a.x=142;a.y=123;b.x=148;b.y=125;
  step(s);step(s);
  assert.deepEqual(s.players.map(p=>p.score),[0,0,0,0]);
  step(s);
  assert.deepEqual(s.players.map(p=>p.score),[3,0,0,0]);
  assert.equal(s.objects.length,0);
  move(s,R|D,22);
  assert.ok(a.y>144 && a.x>164);
});

test('running across the square shoves a rival and a vertical sidestep dodges a pie',()=>{
  const s=start('buns'),[a,b]=s.players;
  s.next=99;s.objects=[];
  a.x=120;b.x=141;
  move(s,R,6);
  assert.ok(b.x>148);
  press(s,A);
  const y=b.y;
  for(let t=0;t<60;t++)step(s,[null,{held:U,pressed:0}]);
  assert.ok(b.y<y-30);
  assert.equal(b.reaction,'dodge');
});

test('two basketballs can be picked up, stolen, shot and rebounded without a third ball',()=>{
  const s=start('hoops'),[a,b,c,d]=s.players;
  assert.equal(s.balls?.length,2);
  for(const [p,o] of [[a,s.balls[0]],[d,s.balls[1]]]) {p.x=o.x;p.y=o.y;}
  step(s);
  assert.ok(a.hasBall && d.hasBall && !b.hasBall && !c.hasBall);
  b.x=a.x;b.y=a.y+15;
  press(s,0,A);
  assert.ok(a.hasBall,'a catch is protected briefly');
  move(s,0,45);
  press(s,0,A);
  assert.ok(b.hasBall && !a.hasBall);
  for(let t=0;t<60;t++) if(b.charge<b.target) press(s,0,A);
  step(s);
  assert.ok(!b.hasBall && b.score===3);
  assert.equal(s.balls.length,1);
  const ball=s.balls[0];
  c.x=ball.x;c.y=ball.y;
  move(s,0,60);
  assert.ok(c.hasBall);
  assert.equal(s.balls.length+s.players.filter(p=>p.hasBall).length,2);
});

test('a shared serving can only fill one ticket, then a runner must reach the counter to score',()=>{
  const s=start('orders'),[a,b]=s.players;
  assert.ok(s.objects.length>=6);
  const bun=s.objects.find(o=>o.food===A),drink=s.objects.find(o=>o.food===R);
  a.order=b.order=[A,R];
  for(const p of [a,b]) {p.x=bun.x;p.y=bun.y;}
  b.x+=4;
  step(s);
  assert.deepEqual([a.cursor,b.cursor],[1,0]);
  a.x=drink.x;a.y=drink.y;step(s);
  assert.equal(a.score,0);
  assert.equal(a.cursor,2);
  a.x=s.counter.x;a.y=s.counter.y;step(s);
  assert.equal(a.score,3);
  assert.equal(a.orders,1);
  assert.equal(a.cursor,0);
});

test('a banana stays on the kitchen floor to trip one rival, and the food they collected survives',()=>{
  const s=start('orders'),[a,b]=s.players;
  b.cursor=1;
  press(s,A);
  move(s,0,20);
  assert.ok(!a.hurt);
  b.x=a.x;b.y=a.y;step(s);
  assert.ok(b.hurt>0);
  assert.equal(b.cursor,1);
  assert.equal(s.peels.length,0);
  press(s,A);
  assert.equal(s.peels.length,0);
});

test('running on yellow can steal a shared coin, but holding that direction into red costs three',()=>{
  const s=start('lights'),[p,q]=s.players;
  while(s.phase!=='yellow') step(s);
  p.score=5;p.x=120;p.y=110;q.x=120;q.y=145;s.next=99;
  s.objects=[{x:120,y:128,gold:true}];
  move(s,D,3);
  assert.equal(p.score,8);
  assert.ok(p.y>110);
  while(s.phase==='yellow') step(s,[{held:U,pressed:0}]);
  assert.equal(p.score,5);
  const spot=p.y;
  move(s,0,12);
  assert.equal(p.y,spot);
  assert.equal(p.score,5);
});

test('a cone deflects runners and a dash does not carry them through a red light',()=>{
  const s=start('lights'),p=s.players[0];
  while(s.phase!=='green') step(s);
  s.objects=[];s.next=99;
  const cone=s.cones[0];
  p.x=cone.x-27;p.y=cone.y;
  press(s,R|A);
  move(s,R,13);
  assert.ok(p.x<=cone.x-14);
  assert.equal(p.score,0);
});

test('a treasure opening takes sustained contact and stepping away resets it',()=>{
  const s=start('treasure'),p=s.players[0];
  assert.ok(s.objects.length>=4);
  const box=s.objects[0];
  s.decoys=[];
  p.x=box.x;p.y=box.y;
  move(s,A,40);
  assert.ok(box.work>0 && box.by===0 && !p.score);
  move(s,R,2);
  assert.equal(box.work,0);
  move(s,A,s.game.unlock);
  assert.equal(p.score,box.value);
  assert.ok(!s.objects.includes(box));
});

test('decoys stay hidden until the lid shakes and a rival can interrupt an opening',()=>{
  const {frame}=require('../src/round.js');
  const s=start('treasure'),p=s.players[0],box=s.objects[0];
  s.decoys=[box.id];
  p.x=box.x;p.y=box.y;p.score=5;
  move(s,A,36);
  assert.ok(!('decoys' in frame(s)));
  assert.ok(!box.warn);
  move(s,A,4);
  assert.ok(box.warn);
  step(s);
  assert.equal(p.score,5);
  press(s,A,T);
  move(s,A,56);
  assert.equal(box.work,0);
  assert.ok(p.hurt>0);
});

test('pool pickups are contested, spread shots fan out, and a front swimmer is pushed off line',()=>{
  const s=start('balloons'),[p,q]=s.players;
  assert.ok(s.items?.length>=2);
  const spread=s.items.find(o=>o.kind==='spread');
  p.x=spread.x;p.y=spread.y;q.x=p.x+3;q.y=p.y;
  press(s,A);
  assert.equal(p.power,'spread');
  assert.ok(!q.power);
  assert.equal(s.shots.length,3);
  assert.ok(new Set(s.shots.map(o=>o.x)).size===3);
  p.x=q.x=132;p.y=191;q.y=148;
  s.objects=[];s.shots=[];s.next=10;p.power='';p.cd=0;
  press(s,A);
  move(s,0,9);
  assert.ok(q.y<145 && Math.abs(q.x-132)>2);
  assert.equal(s.shots.length,0);
});

test('a shortcut pays the leading runner once while other players can jump the same barrier',()=>{
  const s=start('hurdles'),[a,b,c,d]=s.players;
  s.next=99;
  const bar={x:130,v:130,gap:108,bonus:true,passed:[0,0,0,0]};
  s.objects=[bar];
  for(const p of s.players) {p.x=87;p.y=168;}
  a.y=108;a.x=92;b.y=108;
  press(s,0,0,A);
  move(s,0,23);
  assert.deepEqual(s.players.map(p=>p.score),[4,1,2,0]);
  assert.ok(d.hurt>0);
  move(s,U|L,20);
  assert.ok(a.x<76 && a.y<92);
  assert.equal(a.score,4);
});

test('flight leaves Up unassigned and keeps Down, flap and prank on their normal keys',()=>{
  const {keys,steer}=start('flight').game;
  assert.equal(steer,L|R|D);
  assert.equal(keys,L|R|D|A|T);
  for(const [i,row] of [
    ['KeyW','KeyS','Space','KeyE'],['KeyI','KeyK','KeyU','KeyO'],
    ['ArrowUp','ArrowDown','Enter','ShiftRight'],['KeyT','KeyG','KeyR','KeyY'],
    ['Numpad8','Numpad5','Numpad0','Numpad1']
  ].entries()) {
    const seat=Math.min(i,3);
    assert.deepEqual(row.map(code=>lookup(code,4,keys)),[null,[seat,D],[seat,A],[seat,T]]);
  }
  assert.equal(lookup('ArrowUp',1,keys),null);
  assert.deepEqual(lookup('ArrowDown',1,keys),[0,D]);
});

test('pilots can steer forward, back and down, but only a flap gains height',()=>{
  const s=start('flight'),[a,b,c,d]=s.players;
  for(const p of s.players) {p.x=130;p.y=130;}
  for(let i=0;i<10;i++) step(s,[
    {held:U,pressed:0},{held:L|U,pressed:0,stick:[-60,-80]},
    {held:R|D,pressed:0,stick:[60,80]},{held:D,pressed:0}
  ]);
  assert.ok(a.x===130 && a.y>130);
  assert.ok(b.x<130 && b.y===a.y);
  assert.ok(c.x>130 && c.y>a.y);
  assert.ok(d.x===130 && d.y>c.y);
  const before=a.y;
  press(s,R|A,A);
  assert.ok(a.x>130 && a.y<before && b.y<before);
  for(let i=0;i<80;i++) step(s,[{held:A,pressed:0}]);
  assert.ok(a.y>before,'the plane comes back down even with the button held');
  assert.equal(a.y,b.y,'holding the action button gives just one flap');
  const y=a.y;
  press(s,A);
  assert.ok(a.y<y);
});

test('the stick adds dive speed only while held and repeated taps can climb from the floor',()=>{
  const s=start('flight'),[idle,up,dive]=s.players;
  for(const p of s.players) p.y=95;
  for(let i=0;i<14;i++) step(s,[{}, {held:U,stick:[0,-100]}, {held:D}]);
  assert.ok(idle.y>95 && dive.y>idle.y+20);
  assert.equal(idle.y,up.y);
  const gap=dive.y-idle.y;
  move(s,0,10);
  assert.ok(Math.abs(dive.y-idle.y-gap)<1e-6);
  while(idle.y<s.game.bounds[3] && !s.done) step(s);
  assert.ok(!s.done);
  const startX=idle.x,otherX=up.x;
  press(s,A,A);
  move(s,0,12);
  press(s,L|A,R);
  move(s,0,18);
  assert.ok(idle.y<up.y-10 && idle.x<startX && up.x>otherX);
});

test('four unattended planes stay visible as they settle at the bottom',()=>{
  const s=create('flight',{humans:4,seed:1});
  move(s,0,120);
  const positions=s.players.map(p=>p.x).sort((a,b)=>a-b);
  assert.ok(s.players.every(p=>p.y===s.game.bounds[3]));
  for(let i=1;i<positions.length;i++) assert.ok(positions[i]-positions[i-1]>=42);
});

test('parking at either edge of the sky cannot collect rings or lightning',()=>{
  const s=create('flight',{humans:4,seed:1});
  while(!s.done) step(s,[{held:U},{held:A,pressed:s.tick?0:A},{pressed:A},{held:D}]);
  for(const p of s.players) {
    assert.equal(p.score,0);
    assert.equal(p.boostUntil,0);
  }
});

test('four planes fly for the same rings and only one wins the gold or the boost',()=>{
  const s=start('flight'),[a,b,c,d]=s.players;
  s.next=99;
  for(const p of s.players){p.x=120;p.y=118;}
  c.x=115;d.y=168;
  s.objects=[{x:122,y:118,kind:'ring',gold:true,passes:[]},{x:122,y:168,kind:'boost'}];
  press(s);
  assert.equal(a.score+b.score,5);
  assert.equal(c.score+d.score,0);
  assert.ok(d.boostUntil>s.tick && !c.boostUntil);
  assert.equal(s.objects.length,0);
  press(s,R|U,0,0,R|U);
  assert.ok(d.x>a.x && a.x>120 && a.y>118 && d.y>168);
  assert.ok(Math.abs(d.y-a.y-50)<1e-6,'lightning boosts steering, not gravity');
  const y=a.y;
  press(s,A);
  assert.ok(a.vy<0 && a.y<y);
});


test('dragon boats can turn into one shared current, collide, hit rocks and only splash within range',()=>{
  const s=start('dragon'),[a,b,c,d]=s.players;
  s.next=99;
  for(const [p,x,y] of [[a,55,106],[b,300,185],[c,292,75],[d,340,120]]) {p.x=x;p.y=y;}
  s.objects=[{kind:'current',x:80,y:130},{kind:'rock',x:315,y:185,hit:[]}];
  press(s,A,R);
  assert.equal(a.readyAt,0,'no target in range');
  assert.ok(b.hurt>0 && b.speed<0);
  move(s,R|D,9);
  assert.ok(a.x>65 && a.y>116 && a.score>=5 && a.boostUntil>s.tick);
  assert.equal(s.objects.filter(o=>o.kind==='current').length,0);
  c.x=a.x+25;c.y=a.y;b.score=100;
  press(s,R|A);
  assert.equal(c.incoming.from,0);
  assert.ok(c.speed>0 && a.speed<0);
  assert.ok(!b.incoming && !d.incoming);
});


test('anglers round the pond, cast at the same shadow and race for one gold fish',()=>{
  const s=start('fishing'),[a,b,c,d]=s.players;
  const gold=s.objects.find(o=>o.gold);
  assert.ok(gold && s.objects.length>=4);
  for(const p of s.players) {p.x=gold.x;p.y=gold.y<124?80:171;}
  press(s,A,A,A,A);
  assert.ok(s.players.every(p=>p.cast===gold.id));
  press(s,0,0,A,0);
  assert.equal(c.reel,-1,'early reel');
  for(let n=0;n<41;n++) press(s,0,0,0,d.x>192?L:R);
  assert.equal(d.cast,-1,'walking out of range releases the line');
  while(s.phase==='wait' && s.tick<175) step(s);
  assert.equal(s.phase,'bite');
  press(s,0,A,A,A);press(s,A);
  assert.deepEqual(s.players.map(p=>p.score),[0,4,0,0]);
  a.x=180;a.y=65;
  move(s,D,30);assert.equal(a.y,80);
  move(s,L,65);move(s,D,42);
  assert.ok(a.y>=171,'can reach the other bank by the side path');
});


test('pilots can compete with normal classmates and neither side monopolises all river currents',()=>{
  const policy=require('./player.js');
  const results={};
  for(const id of ['flight','dragon']) {
    let wins=0,ours=0,total=0;
    for(let seed=1;seed<=12;seed++) {
      const s=create(id,{seed,humans:1,difficulty:1});
      const play=policy(Game);
      let held=0;
      while(!s.done) {
        const cmd=s.tick%6===0?play(s):{held,pressed:0};
        const pressed=cmd.pressed|(cmd.held&~held&s.game.steer);
        held=cmd.held;
        step(s,[{held:held|pressed,pressed}]);
      }
      if(s.players.every(p=>p.score<=s.players[0].score)) wins++;
      ours+=s.players[0].score;
      total+=s.players.reduce((n,p)=>n+p.score,0);
    }
    results[id]={wins,share:ours/total};
  }
  const detail=JSON.stringify(results);
  assert.ok(results.flight.wins>=4,detail);
  assert.ok(results.dragon.share>.25 && results.dragon.share<.7,detail);
});


test('a forming current gives nearby boats a visible chance to reach it before it moves',()=>{
  const s=start('dragon'),p=s.players[0];
  s.next=99;
  const water={kind:'current',x:168,y:91,forms:30};
  s.objects=[water];
  move(s,R,25);
  assert.equal(s.objects[0].x,168);
  assert.ok(p.score<=1);
  move(s,R,6);
  assert.ok(p.score>=5 && p.boostUntil>s.tick);
  assert.equal(s.objects.length,0);
});


test('arriving early at the ripple still wins the current after releasing the stick',()=>{
  const s=start('dragon'),p=s.players[0];
  s.next=99;s.objects=[{x:151,y:91,kind:'current',forms:44}];
  move(s,R,24);
  move(s,0,20);
  assert.equal(p.score,6);
  assert.ok(p.boostUntil>s.tick);
});


test('a basketball stays in hand until a charged shot is released',()=>{
  const s=start('hoops'),a=s.players[0];
  a.x=96;a.y=133;
  press(s);
  assert.ok(a.hasBall);
  move(s,0,260);
  assert.ok(a.hasBall && !a.shots && !a.hurt);
  move(s,A,42);
  assert.ok(a.hasBall && !a.shots && a.charge>0);
  press(s);
  assert.equal(a.shots,1);
  assert.ok(!a.hasBall);
});

test('simultaneous steals use proximity even when the farther rival sits first',()=>{
  const s=start('hoops'),[a,b,holder]=s.players;
  holder.x=96;holder.y=133;
  press(s);move(s,0,36);
  assert.ok(holder.hasBall);
  a.x=holder.x-31;a.y=holder.y;
  b.x=holder.x+1;b.y=holder.y;
  press(s,A,A);
  assert.ok(b.hasBall && !a.hasBall && !holder.hasBall);
  assert.equal(s.balls.length+s.players.filter(p=>p.hasBall).length,2);
});

test('one held stroke across a current pays the same on stick and keyboard',()=>{
  for(const stick of [null,[100,0]]) {
    const s=start('dragon'),p=s.players[0];
    s.next=99;s.objects=[{kind:'current',x:151,y:91,forms:24}];
    for(let i=0;i<26;i++) step(s,[{held:R,pressed:i===0 && !stick?R:0,stick}]);
    assert.equal(p.score,6);
    press(s);press(s,L);
    assert.equal(p.score,7);
  }
});

test('an idle boat does not collect a current just for being under it',()=>{
  const s=start('dragon'),p=s.players[0];
  s.next=99;s.objects=[{kind:'current',x:p.x,y:p.y,forms:44}];
  move(s,0,64);
  assert.equal(p.score,0);
});

test('reversing on red starts a new penalty while a steady thumb with jitter does not',()=>{
  const s=start('lights'),p=s.players[0];
  p.score=15;
  press(s,L);press(s,R);
  assert.equal(p.score,9);
  for(const stick of [[98,-4],[78,25],[90,-11],[68,44]]) step(s,[{held:Game.stickKeys(stick),pressed:0,stick}]);
  assert.equal(p.score,9);
  step(s,[{held:L|D,pressed:0,stick:[-80,60]}]);
  assert.equal(p.score,6);
});
