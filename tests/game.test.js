const test = require('node:test');
const assert = require('node:assert/strict');
const {catalog, create, step, playlist, rounds, awards, ranks, addScores, LEFT:L, RIGHT:R, ACTION:A, FPS} = require('../src/game.js');
const {Hub, lookup} = require('../src/input.js');

function tick(s,key=0,pressed=key) {
  step(s,[{held:key,pressed}]);
}
function skip(s,seconds) {
  for(let i=0;i<Math.round(seconds*FPS);i++) step(s);
}

test('3, 5, 9, 15 and 18 game parties draw from the same 18 distinct IDs',()=>{
  const ids=['shells','buns','lights','hurdles','balloons','flight','memory','math','music',
    'parcel','treasure','fishing','dragon','hoops','orders','quizZh','quizEn','quizFacts'];
  assert.deepEqual(catalog.map(g=>g.id),ids);
  assert.deepEqual(rounds,[3,5,9,15,18]);
  const seenInShort=new Set();
  for(let seed=0;seed<50;seed++) {
    const full=playlist(18,seed);
    assert.deepEqual(new Set(full),new Set(ids));
    assert.equal(full.length,18);
    for(const count of rounds) assert.deepEqual(playlist(count,seed),full.slice(0,count));
    for(const id of playlist(15,seed)) seenInShort.add(id);
  }
  assert.deepEqual(seenInShort,new Set(ids));
});
test('equal scores share a place and the award, including a three-way tie',()=>{
  assert.deepEqual(ranks([5,3,4,2]),[1,3,2,4]);
  assert.deepEqual(awards([3,3,3,1]),[4,4,4,1]);
  assert.deepEqual(awards([0,0,0,0]),[4,4,4,4]);
  assert.deepEqual(awards([20,15,15,10]),[4,3,3,1]);
  assert.deepEqual(addScores([2,1,3,1],[8,9,8,0]),[5,5,6,2]);
  assert.deepEqual(awards([3,3,0]),[3,3,1]);
  assert.deepEqual(awards([0,0,0]),[3,3,3]);
  assert.deepEqual(addScores([2,1,3],[8,9,8]),[4,4,5]);
});
for (const g of catalog) {
  test(g.id+' runs to its exact end, with reproducible bots and no points after time',()=>{
    const run=()=>{
      const s=create(g.id,{seed:344,humans:0,difficulty:1});
      const duration=Math.round((g.seconds??90)*FPS);
      while(!s.done && s.tick<duration) {
        step(s);
        for(const p of s.players) {
          assert.ok(Number.isInteger(p.score) && p.score>=0);
          assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
        }
      }
      assert.equal(s.done,true);
      assert.equal(s.remaining,0);
      if(g.bombs) assert.equal(s.index+1,g.bombs);
      else if(g.sets || g.quiz) assert.equal(s.tick+(s.skipped||0),duration);
      else assert.equal(s.tick,duration);
      const endedAt=s.tick;
      const scores=s.players.map(q=>q.score);
      assert.ok(scores.some(x=>x>0));
      tick(s,A);
      assert.deepEqual(s.players.map(p=>p.score),scores);
      assert.equal(s.tick,endedAt);
      return {scores,endedAt};
    };
    assert.deepEqual(run(),run());
  });
}
test('every game accepts one set of controls and ignores other keyboard layouts',()=>{
  for(const {keys,id} of catalog) {
    for(const key of ['KeyJ','KeyL','KeyI','KeyK','KeyU','KeyO','KeyF','KeyH','KeyT','KeyG','KeyR','KeyY',
      'Numpad4','Numpad6','Numpad8','Numpad5','Numpad0','Numpad1','Enter','ShiftRight']) {
      assert.equal(lookup(key,keys),0,id+' '+key);
    }
    const available=['KeyW','KeyA','KeyS','KeyD','KeyE','Space'].reduce((mask,key)=>mask|lookup(key,keys),0);
    assert.equal(available,keys,id);
    assert.equal(lookup('Space',keys),A);
    for(const [letter,arrow] of [['A','Left'],['D','Right'],['W','Up'],['S','Down']])
      assert.equal(lookup('Key'+letter,keys),lookup('Arrow'+arrow,keys),id);
  }
  const hub=new Hub();
  hub.set('key',L);hub.set('touch',A);hub.release('touch');
  assert.deepEqual(hub.scan(),{held:L|A,pressed:L|A});
  assert.deepEqual(hub.scan(),{held:L,pressed:0});
  hub.clear();
  assert.deepEqual(hub.scan(),{held:0,pressed:0});
});
test('three quick memory taps between frames keep their order, including a repeated symbol',()=>{
  const hub=new Hub();
  for(const key of [R,R,L]) {hub.set('finger',key);hub.release('finger');}
  assert.deepEqual(Array.from({length:4},()=>hub.scan(true).pressed),[R,R,L,0]);
  hub.set('finger',L);hub.release('finger');hub.scan();
  assert.equal(hub.scan(true).pressed,0);
});
test('solo and room controls keep four directions separate from the beach throw',()=>{
  const {UP,DOWN}=require('../src/game.js'),mask=create('shells').game.keys;
  assert.deepEqual(['KeyA','KeyD','KeyW','KeyS','Space'].map(key=>lookup(key,mask)),[L,R,UP,DOWN,A]);
  assert.equal(lookup('ArrowUp',7),A);
});
test('beach movement uses both axes at a fixed speed and only collects nearby shells',()=>{
  const {UP,DOWN}=require('../src/game.js');
  const s=create('shells',{humans:4});
  const a=s.players[0],x=a.x,y=a.y;
  s.objects=[{x,y:y-39,age:1,gold:true}];
  step(s);
  assert.equal(a.score,0);
  for(let i=0;i<20;i++) tick(s,UP);
  assert.equal(a.score,3);
  const moved=y-a.y;
  assert.ok(moved>30);
  const middle=a.y;
  for(let i=0;i<20;i++) tick(s,DOWN|R);
  assert.ok(a.x>x && a.y>middle);
  assert.ok(Math.abs(Math.hypot(a.x-x,a.y-middle)-moved)<.01);
  const oldY=a.y;
  for(let i=0;i<20;i++) tick(s,UP|DOWN);
  assert.equal(a.y,oldY);
});
test('shells are collected on contact, simultaneous claims are fair, bubbles have a cooldown',()=>{
  const s=create('shells',{humans:4});
  const [a,b,c]=s.players;
  a.x=b.x=42;c.x=76;
  s.objects=[{x:42,y:a.y,age:1,gold:true}];
  step(s);
  assert.deepEqual(s.players.map(p=>p.score),[3,3,0,0]);
  tick(s,A);
  assert.ok(a.cd>2 && c.hurt>0 && c.x>76);
  const cd=a.cd;
  tick(s,A);
  assert.ok(a.cd<cd);
  skip(s,2.7);
  assert.equal(a.cd,0);
});
test('a beach ball targets the nearest position only once and a player can run clear',()=>{
  for(const dodge of [false,true]) {
    const s=create('shells',{humans:4,seed:9});
    const [a,b,c]=s.players;
    s.balls=[{x:a.x,y:a.y,ready:0}];s.objects=[];
    step(s);
    assert.equal(a.hasBall,true);
    assert.equal(s.balls.length,0);
    tick(s,A);
    assert.equal(a.hasBall,false);
    assert.equal(s.throws[0].to,b.i);
    assert.equal(s.throws[0].x,b.x);
    assert.equal(s.throws[0].y,b.y);
    assert.equal(b.hurt,0);
    const aim=b.x;
    for(let t=0;t<50;t++) step(s,[null,{held:dodge?R:0,pressed:0}]);
    assert.equal(s.throws.length,0);
    assert.equal(b.hurt>0,!dodge);
    assert.ok(b.x>aim);
    assert.equal(c.hurt,0);
    assert.equal(s.balls.length,1);
    assert.equal(b.score,0);
  }
});
test('random tides warn before flooding and carry a swimmer back without awarding pickups',()=>{
  const warnings=new Set(),depths=new Set();
  for(let seed=1;seed<=18;seed++) {
    const s=create('shells',{seed,humans:4});
    const [a,b]=s.players;
    a.y=b.y=80;
    while(!s.tide && !s.done) step(s);
    assert.ok(s.tide);
    warnings.add(s.tick);depths.add(s.tide.limit);
    const start=s.tick;
    while(!a.wash && !s.done) step(s,[null,{held:16,pressed:0}]);
    assert.ok(a.wash && s.tick-start>=1.3*FPS);
    assert.ok(!b.wash && b.y>s.tide.limit);
    const caught=s.tick,x=a.x,before=a.score;
    let wentToSea=false;
    while(a.wash && !s.done) {
      s.objects=[{x:a.x,y:a.y,gold:true,age:1}];
      tick(s,R|A);
      if(a.y<67) wentToSea=true;
      assert.equal(a.wave,0);
      assert.equal(a.score,before);
    }
    assert.ok(wentToSea && s.tick-caught>=2*FPS && s.tick-caught<=3*FPS);
    assert.ok(!a.wash && a.y>=170 && Math.abs(a.x-x)<32);
    const returned=a.x;tick(s,R);assert.ok(a.x>returned);
    let count=1;
    while(!s.done) {step(s);if(s.signals.some(v=>v.type==='surf')) count++;}
    assert.ok(count>=2 && count<=4);
  }
  assert.ok(warnings.size>8 && depths.size>6);
});
test('the beach offers new routes after a rush and a fresh gold shell after every tide',()=>{
  const s=create('shells',{humans:4,seed:8});
  s.objects=[];
  skip(s,.33);
  assert.ok(s.objects.length>=5);
  let returns=0;
  while(!s.done) {
    const flood=s.tide;
    step(s);
    if(flood && !s.tide) {
      returns++;
      assert.ok(s.objects.some(o=>o.gold && o.age<.1 && o.y<125));
    }
  }
  assert.ok(returns>=2);
});
test('a snack and a star go to one runner and a bomb hits everyone in range without negative scores',()=>{
  const s=create('buns',{humans:4});
  s.next=99;
  const [a,b]=s.players;
  b.x=a.x+22;b.score=1;
  for(const [type,total] of [['bomb',0],['bun',1],['star',4],['bomb',2]]) {
    a.x=48;b.x=70;
    s.objects=[{type,x:a.x,y:a.y,start:s.tick,land:s.tick+1}];
    skip(s,.6);
    assert.deepEqual(s.players.map(p=>p.score),[total,0,0,0]);
    assert.equal(s.objects.length,0);
  }
});
test('a yellow dash keeps moving until release and a new red sprint still costs three',()=>{
  const s=create('lights',{humans:4});
  while(s.phase!=='yellow') step(s);
  const p=s.players[0];p.score=7;p.x=28;p.y=82;s.next=99;s.objects=[];
  tick(s,A|R);
  for(let i=0;i<8;i++) tick(s,R,0);
  assert.ok(p.x>55);
  while(s.phase==='yellow') step(s);
  assert.equal(p.score,7);
  tick(s,A);assert.equal(p.score,4);
  for(let i=0;i<8;i++) tick(s,A,0);
  assert.equal(p.score,4);
});
test('every new red tap costs three even during the stumble, holding one never repeats',()=>{
  const s=create('lights',{humans:4});
  const a=s.players[0];a.score=15;
  tick(s,A);tick(s,A,0);tick(s,A);tick(s,A,0);tick(s,A);
  assert.equal(a.score,6);
  for(let i=0;i<8;i++) tick(s,A,0);
  assert.equal(a.score,6);
  for(let i=0;i<5;i++) tick(s,A);
  assert.equal(a.score,0);
});
test('stopping on yellow beats running blindly across the colour change',()=>{
  for(let seed=0;seed<16;seed++) {
    const s=create('lights',{humans:4,seed});
    for(const p of s.players) p.score=12;
    s.next=99;s.objects=[];
    while(!s.done) {
      const sprint=s.phase==='green' || (s.phase==='yellow' && s.time-s.phaseAt<.32);
      step(s,[{held:sprint?R:0,pressed:0},{held:s.time>1.2?R:0,pressed:0}]);
    }
    assert.equal(s.players[0].score,12);
    assert.equal(s.players[1].score,0);
  }
});
test('every green including the last lasts at least three seconds with varied timings',()=>{
  const lengths=new Set(),warnings=new Set();
  for(let seed=0;seed<48;seed++) {
    const s=create('lights',{humans:4,seed});
    let phase=s.phase,begin=0,greens=0;
    while(!s.done) {
      step(s);
      if(s.phase===phase && !s.done) continue;
      const duration=s.tick-begin;
      if(phase==='green') {
        assert.ok(duration>=3*FPS && duration<=5.5*FPS,'green ticks '+duration);
        assert.equal(s.phase,'yellow');
        lengths.add(duration);greens++;
      } else if(phase==='yellow') {
        assert.ok(duration>=.65*FPS);
        assert.equal(s.phase,'red');
        warnings.add(duration);
      }
      phase=s.phase;begin=s.tick;
    }
    assert.equal(greens,4);
    assert.equal(s.phase,'red');
  }
  assert.ok(lengths.size>=25 && warnings.size>=10);
});
test('a correctly timed jump clears the hurdle while the other runners hit it',()=>{
  const s=create('hurdles',{humans:4});
  s.next=99;
  for(const p of s.players) p.x=66;
  s.objects=[{x:125,v:168,gap:0,passed:[0,0,0,0]}];
  tick(s,A);skip(s,.5);
  assert.deepEqual(s.players.map(p=>p.score),[2,0,0,0]);
  assert.ok(s.players[1].hurt>0);
});
test('a water drop can only pop one balloon and credits the shooter',()=>{
  const s=create('balloons',{humans:4});
  s.next=55;
  s.objects=[{x:48,y:116,v:10,u:1,gold:true},{x:48,y:81,v:7,u:1,gold:false}];
  tick(s,A);skip(s,.2);
  assert.deepEqual(s.players.map(p=>p.score),[3,0,0,0]);
  assert.equal(s.objects.length,1);
});
test('planes can flap and only score for rings crossed within the opening',()=>{
  const s=create('flight',{humans:4});
  s.next=55;
  for(const p of s.players) {p.x=108;p.y=105;}
  s.players[1].y=155;
  s.objects=[{x:112,y:105,kind:'ring',gold:false,passes:[]}];
  tick(s,A);
  assert.ok(s.players[0].y<105);
  assert.deepEqual(s.players.map(p=>p.score),[2,0,2,2]);
  skip(s,.5);
  assert.equal(s.players[0].score,2);
});
test('a complete class gets a short review and the last player always has their full time',()=>{
  for(const quick of [true,false]) {
    const s=create('memory',{humans:4});
    let review=0;
    while(!s.done) {
      while(s.phase==='show') step(s);
      const start=s.tick;
      for(let j=0;j<s.sequence.length;j++) {
        step(s,s.patterns.map((row,i)=>({pressed:quick || i!==3?row[j]:0})));
      }
      while(s.phase==='play') step(s);
      if(!quick) assert.ok(s.tick-start>=(s.sequence.length*.62+1.2)*FPS-1);
      const locked=s.tick;
      while(s.phase==='reveal' && !s.done) step(s);
      assert.ok(s.tick-locked>=1.3*FPS && s.tick-locked<=2*FPS);
      review++;
    }
    assert.equal(review,5);
    assert.equal(s.players[0].score,33);
    assert.equal(s.players[3].score,quick?33:0);
  }
});
test('copying a neighbour by watching their hands can never finish a multiplayer set',()=>{
  for(let seed=1;seed<=12;seed++) {
    const s=create('memory',{seed,humans:4});
    let set=-1;
    while(!s.done) {
      if(s.phase!=='play' || set===s.index) {step(s);continue;}
      set=s.index;
      const rows=s.patterns;
      for(const [i,row] of rows.entries()) for(const other of rows.slice(i+1))
        assert.ok(row.filter((key,k)=>key===other[k]).length<=1);
      for(let j=0;j<s.sequence.length;j++) {
        step(s,rows.map((row,i)=>({pressed:(i===1?rows[0]:row)[j]})));
      }
    }
    assert.ok(s.players[1].score<=s.game.sets);
    assert.deepEqual(s.players.filter(p=>p.i!==1).map(p=>p.score),[33,33,33]);
  }
});
test('memory submission gives no correctness feedback until the reveal, then scores once',()=>{
  const s=create('memory',{seed:9,humans:4});
  while(s.phase==='show') step(s);
  const first=s.patterns[2][0];
  for(const [i,key] of s.sequence.entries()) {
    step(s,[{pressed:key},{pressed:s.patterns[1][i]===L?R:L}]);
    assert.deepEqual(s.players.map(p=>p.score),[0,0,0,0]);
    assert.ok(s.players.every(p=>!p.good && !p.hurt));
    assert.deepEqual(s.fx,[]);
    assert.ok(s.signals.every(e=>e.type==='entry' && !e.pitch));
  }
  step(s,[null,null,{pressed:first}]);
  while(s.phase==='play') step(s);
  assert.deepEqual(s.players.map(p=>p.score),[5,0,1,0]);
  for(let i=0;i<30;i++) tick(s,R);
  assert.deepEqual(s.players.map(p=>p.score),[5,0,1,0]);
});
test('memory ignores early answers and awards one bonus per perfect sequence',()=>{
  const s=create('memory',{humans:4});
  tick(s,L);
  assert.equal(s.players[0].answers.length,0);
  let prev=-1;
  while(!s.done) {
    if(s.phase==='play' && prev!==s.index) {
      prev=s.index;
      for(const key of s.sequence) tick(s,key);
      tick(s,R);
      assert.equal(s.players[0].answers.length,s.sequence.length);
    } else step(s);
  }
  assert.equal(s.players[0].score,33);
});
test('math questions have the right comparison and only allow the first choice',()=>{
  const s=create('math',{humans:4});
  const calculate=part=>{
    const [a,op,b]=part.split(' ');
    return op==='+'?Number(a)+Number(b):Number(a)-Number(b);
  };
  let prev=-1;
  while(!s.done) {
    if(s.phase==='play' && s.index!==prev) {
      prev=s.index;
      const [a,b]=s.question.map(calculate);
      const key=a>b?L:a<b?R:A;
      assert.equal(s.answer,key);
      tick(s,key);tick(s,key===A?L:A);
      assert.equal(s.players[0].answer,key);
    } else step(s);
  }
  assert.equal(s.players[0].score,20);
});
test('rhythm rewards perfect hits once and ignores off-beat taps',()=>{
  const s=create('music',{humans:4});
  const first=s.objects[0];
  tick(s,first.key);
  assert.equal(s.players[0].score,0);
  for(const o of s.objects) {
    while(s.tick+1<o.at*FPS) step(s);
    tick(s,o.key);tick(s,o.key);
  }
  assert.equal(s.players[0].score,s.objects.length*2);
});
test('flight assistance is stronger at each higher computer difficulty',()=>{
  const totals=[0,1,2].map(difficulty=>{
    let total=0;
    for(let seed=1;seed<=20;seed++) {
      const s=create('flight',{humans:0,difficulty,seed});
      skip(s,s.game.seconds);
      for(const p of s.players) total+=p.score;
    }
    return total;
  });
  assert.ok(totals[0]<totals[1] && totals[1]<totals[2]);
});

test('a saved random stream has a stable unsigned state even before its next draw',()=>{
  const {random}=require('../src/game.js');
  const sequence=random(1234);
  for(let i=0;i<40;i++) {
    const n=sequence.state();
    assert.ok(n>=0 && n<=0xffffffff);
    const copy=random(n);
    assert.equal(copy.state(),n);
    assert.equal(copy(),sequence());
  }
});


test('normal rivals stay closer to easy and expert scores stay below the original difficulty spike',()=>{
  // Seeded averages for the previous normal level provide a fixed reference.
  // Exclude games in which opponents share a finite pool of items or passes.
  // Compare the same number of opportunities after extending the rounds.
  const previous={memory:17.75*33/26,math:12.06*10/8,music:40.95*30/22};
  for(const [id,baseline] of Object.entries(previous)) {
    const [easy,normal,expert]=[0,1,2].map(difficulty=>{
      let points=0;
      for(let seed=1;seed<=24;seed++) {
        const s=create(id,{seed,difficulty,humans:0});
        skip(s,s.game.seconds);
        for(const p of s.players) points+=p.score;
      }
      return points/(24*4);
    });
    const detail=id+' averages '+[easy,normal,expert].join(' / ');
    assert.ok(easy<normal && normal<expert,detail);
    assert.ok(normal<baseline*.95 && normal<easy*1.32,detail);
    assert.ok(expert<baseline*1.22,detail);
  }
});
