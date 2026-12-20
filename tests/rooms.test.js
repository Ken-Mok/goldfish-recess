const test=require('node:test');
const assert=require('node:assert/strict');
const {Lobby,Room,COUNTDOWN,REJOIN_MS,IDLE_MS}=require('../server/rooms.js');
const Game=require('../src/game.js');
const RoundSync=require('../src/round.js');

function peer() {
  return {
    packets:[],closures:[],
    send(text,optional=false) {
      const packet=JSON.parse(text);
      if(packet.type==='frame') {
        assert.ok(!('optional' in packet));
        this.frame=packet.round;
        this.optional=optional;
      }
      else this.packets.push(packet);
    },
    get welcome() {return this.packets.find(p=>p.type==='welcome');},
    get last() {return this.packets.at(-1);},
    close(code) {this.closures.push(code);}
  };
}
function group(n=4) {
  let now=0;
  const lobby=new Lobby({now:()=>now});
  const players=Array.from({length:n},peer);
  const host=players[0];
  lobby.message(host,{type:'create'});
  const {code}=host.welcome;
  const room=host.room;
  for(const client of players.slice(1)) lobby.message(client,{type:'join',code});
  const tick=n=>{for(let i=0;i<n;i++) {now+=1000/60;lobby.step();}};
  const send=(client,type,data={})=>lobby.message(client,{type,run:room.run,...data});
  const start=(game='',count=3)=>{
    send(host,'configure',{count,difficulty:1,game});
    send(host,'start');
  };
  const launch=()=>{
    for(const client of players) send(client,'ready');
    tick(COUNTDOWN);
    assert.equal(room.stage,'play');
  };
  return {lobby,players,room,host,send,tick,start,launch,advance:ms=>{now+=ms;lobby.sweep();}};
}
test('rooms have four seats, distinct codes, isolated settings and private credentials',()=>{
  const {lobby,players,host,room,send}=group();
  assert.match(room.code,/^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(new Set(players.map(p=>p.welcome.token)).size,4);
  for(const p of players) {
    assert.deepEqual(p.last.members,['here','here','here','here']);
    for(const other of players.filter(q=>q!==p))
      assert.ok(!JSON.stringify(p.packets).includes(other.welcome.token));
  }
  const other=peer();
  send(other,'join',{code:room.code});
  assert.equal(other.last.code,'full');
  send(other,'join',{code:'BAD123'});
  assert.equal(other.last.code,'missing');
  send(other,'create');
  assert.notEqual(room.code,other.room.code);
  send(other,'start');
  assert.equal(other.last.code,'alone');
  send(players[2],'configure',{count:9,difficulty:0,game:'buns'});
  assert.equal(players[2].last.code,'host');
  send(host,'configure',{count:5,difficulty:0,game:'buns'});
  assert.equal(room.options.game,'buns');
  assert.equal(other.room.options.game,'');
  send(host,'configure',{count:100,difficulty:0,game:'bogus'});
  assert.equal(host.last.code,'settings');
  assert.equal(room.options.count,5);
  send(other,'leave');
  assert.equal(lobby.rooms.size,1);
});

test('only ready seats launch and the server applies each tap to its sender exactly once',()=>{
  const {players,host,send,room,tick,start,advance}=group(2);
  start('dragon');
  send(players[1],'start');
  assert.equal(players[1].last.code,'host');
  send(host,'ready');
  send(players[1],'ready',{run:0});
  assert.equal(room.stage,'brief');
  const late=peer();send(late,'join',{code:room.code});
  assert.equal(late.last.code,'started');
  send(players[1],'ready');
  assert.equal(room.stage,'countdown');
  send(host,'input',{pressed:1,held:1});
  tick(COUNTDOWN);
  assert.deepEqual(room.round.players.map(p=>p.cpu),[false,false,true,true]);
  send(host,'input',{pressed:64,held:1}); // Outside all six valid control bits.
  send(players[1],'input',{held:1,pressed:1,seat:0,score:999,stars:999});
  tick(10);
  assert.deepEqual(host.frame.players.slice(0,2).map(p=>p.score),[0,1]);
  assert.deepEqual(room.stars,[0,0,0,0]);
  assert.equal(room.slots[1].held,1);
  advance(1500);tick(1);
  assert.equal(room.slots[1].held,0);
  send(players[1],'input',{run:0,pressed:2,held:2});tick(8);
  assert.equal(room.round.players[1].score,1);
});

test('a shared sky rejects upward steering and transmits dives and individual flaps',()=>{
  const {host,players,room,send,start,launch,tick}=group();
  const {UP,DOWN,LEFT,RIGHT,ACTION}=Game;
  start('flight');launch();
  const [a,b,c,d]=room.round.players;
  const y=a.y;
  send(host,'input',{held:UP|ACTION,pressed:UP|ACTION});
  send(players[1],'input',{held:RIGHT,pressed:ACTION,stick:[60,-80]});
  send(players[2],'input',{held:LEFT|DOWN,pressed:0,stick:[-60,80]});
  send(players[3],'input',{held:RIGHT|ACTION,pressed:ACTION,stick:[70,0]});
  tick(6);
  assert.ok(a.y>y && a.y===b.y && !b.dir);
  assert.equal(c.dy,.8);
  assert.ok(d.dir===.7 && d.vy<0);
  tick(30);
  assert.ok(d.vy>0,'holding does not repeat the climb');
  send(players[3],'input',{held:0,pressed:0});
  send(players[3],'input',{held:ACTION,pressed:ACTION});
  tick(2);
  for(const client of players) assert.ok(client.frame.players[3].vy<0);
});

test('the beach accepts diagonal input per seat and reveals tides only at the warning',()=>{
  const {host,room,tick,start,launch,send,players}=group();
  start('shells');launch();tick(4);
  const [a,b,c]=room.round.players;
  const {x,y}=a;
  send(host,'input',{held:9,pressed:9,seat:1});
  send(players[1],'input',{held:16,pressed:16});
  send(players[2],'input',{held:17,pressed:128});
  tick(12);
  assert.ok(a.x<x && a.y<y && b.y>y && c.y===y);
  assert.equal(host.frame.nextWave,undefined);
  assert.equal(host.frame.tide,null);
  while(!host.frame.tide && !room.round.done) tick(2);
  assert.ok(host.frame.tide.limit>120 && host.frame.tide.rise>room.round.tick);
});
test('an older one-axis beach checkpoint keeps its score and accepts a new wave',()=>{
  const {room,tick,start,launch}=group(2);
  start('shells');launch();tick(155);
  const old=room.snapshot(),s=old.round;
  delete s.tide;delete s.nextWave;delete s.throws;delete s.balls;
  s.players[0].score=6;
  for(const p of s.players) {delete p.vy;delete p.goalY;}
  for(const o of s.objects) delete o.y;
  const r=Room.restore(old,100).round;
  assert.equal(r.players[0].score,6);
  assert.ok(r.balls?.length);
  while(!r.tide && !r.done) Game.step(r);
  assert.ok(r.tide && r.players.every(p=>Number.isFinite(p.y)));
});
test('a past memory checkpoint retains earned points without grading partially scored answers twice',()=>{
  const {room,start,launch,tick}=group();
  start('memory');launch();tick(140);
  const old=room.snapshot(),r=old.round;
  delete r.patterns;
  const a=r.players[0],key=r.sequence[0];
  a.score=4;a.answers=[key];a.good=.3;
  r.fx=[{value:1,seat:0}];
  const migrated=Room.restore(old,100).snapshot();
  const reloaded=Room.restore(migrated,100);
  assert.deepEqual(reloaded.snapshot().round,migrated.round);
  const s=reloaded.round;
  assert.equal(s.players[0].score,3);
  assert.equal(s.players[0].good,0);
  assert.deepEqual(s.fx,[]);
  while(s.phase==='play') Game.step(s);
  assert.equal(s.players[0].score,4);
});
test('traffic switches stay private and old races can finish after a renewal',()=>{
  const {host,room,tick,start,launch}=group();
  start('lights');launch();tick(136);
  assert.equal(host.frame.phase,'green');
  assert.equal(host.frame.switch,undefined);
  assert.equal(host.frame.lightPlan,undefined);
  const old=room.snapshot();
  delete old.round.lightPlan;delete old.round.phaseAt;
  const r=Room.restore(old,100).round;
  while(!r.done) Game.step(r);
  assert.equal(r.phase,'red');
});

test('a dropped seat is reserved, computer-controlled and restored with a single-use key',()=>{
  const {lobby,players,host,send,room,tick,start,launch,advance}=group();
  const token=host.welcome.token;
  start('shells');launch();tick(4);
  lobby.drop(host);
  assert.equal(room.host,1);
  assert.equal(players[1].last.members[0],'away');
  assert.equal(room.round.players[0].cpu,false);
  assert.equal(players[1].last.assisted[0],false);
  tick(91);
  assert.equal(room.round.players[0].cpu,true);
  assert.equal(players[1].last.assisted[0],true);
  advance(REJOIN_MS-1700);
  const replacement=peer();
  send(replacement,'resume',{code:room.code,token});
  assert.equal(replacement.welcome.seat,0);
  assert.notEqual(replacement.welcome.token,token);
  assert.equal(room.round.players[0].cpu,false);
  assert.equal(room.host,1);
  const stray=peer();send(stray,'resume',{code:room.code,token});
  assert.equal(stray.last.code,'expired');
  send(stray,'resume',{code:room.code,token:replacement.welcome.token});
  assert.deepEqual(replacement.closures,[4001]);
  assert.equal(stray.seat,0);
  lobby.drop(stray);
  advance(REJOIN_MS);
  assert.equal(room.slots[0],null);
  send(host,'resume',{code:room.code,token:stray.welcome.token});
  assert.equal(host.last.code,'expired');
});

test('a quick server rejoin leaves the next stroke to the player and keeps the round unassisted',()=>{
  const {lobby,players,room,start,launch,tick,send}=group();
  const guest=players[1];
  start('dragon');launch();
  room.round.next=99; // Isolate paddles from a random current during reconnection.
  send(guest,'input',{held:Game.LEFT,pressed:Game.LEFT});
  tick(2);
  const p=room.round.players[1];
  assert.equal(p.score,1);
  lobby.drop(guest);
  tick(60);
  assert.equal(p.cpu,false);
  assert.equal(p.score,1);
  const replacement=peer();
  send(replacement,'resume',{code:room.code,token:guest.welcome.token});
  send(replacement,'input',{held:Game.RIGHT,pressed:Game.RIGHT});
  tick(38);
  assert.equal(p.score,2);
  assert.equal(p.cpu,false);
  assert.equal(room.partyAssisted[1],false);
  send(replacement,'leave');
  assert.equal(p.cpu,true);
  assert.equal(room.assisted[1],true);
});

test('a dropped phone immediately releases its joystick and fire before the takeover timer expires',()=>{
  const {lobby,players,room,start,launch,tick,send}=group();
  start('balloons');launch();
  const p=room.round.players[2];
  send(players[2],'input',{held:6,pressed:4,stick:[80,0]});
  tick(1);
  assert.ok(p.x>240);
  const x=p.x;
  lobby.drop(players[2]);
  tick(90);
  assert.equal(p.x,x);
  assert.equal(p.dir,0);
  assert.equal(p.cpu,false);
  assert.ok(!room.round.shots.some(shot=>shot.i===2));
  tick(1);
  assert.equal(p.cpu,true);
  assert.equal(room.assisted[2],true);
});

test('departing a brief cannot block ready players, timed-out rooms and empty rooms disappear',()=>{
  const {lobby,room,host,players,start,advance,send}=group(2);
  start('orders');send(host,'ready');
  send(players[1],'leave');
  assert.equal(room.stage,'countdown');
  lobby.drop(host);
  advance(REJOIN_MS);
  assert.equal(lobby.rooms.size,0);
  const idle=group(1);
  idle.advance(IDLE_MS+1);
  assert.equal(idle.lobby.rooms.size,0);
  assert.deepEqual(idle.host.closures,[4002]);
});
test('memory, maths and quizzes reduce routine frames, with every cue and gap sent immediately',()=>{
  for(const {id,quiz} of Game.catalog) {
    const {host,room,start,launch,tick}=group();
    start(id);launch();
    const period=quiz || id==='memory' || id==='math'?5:2;
    assert.deepEqual(host.packets.filter(p=>p.type==='count').map(p=>p.countdown),[96,56,17]);
    for(let t=1;t<=60;t++) {
      tick(1);
      const event=id==='memory' && [1,31,36].includes(t);
      assert.equal(room.round.tick,t);
      const sent=quiz?host.frame?.quiz.left===480-t:host.frame?.tick===t;
      assert.equal(sent,event || t%period===0,id+' at tick '+t);
      if(sent) assert.equal(host.optional,!event,id+' at tick '+t);
      if(event) assert.equal(host.frame.display,t===1?0:t===31?-1:1);
    }
  }
});

test('simultaneous maths answers, reveal and the next question arrive on the same simulation tick',()=>{
  const {players,room,start,launch,tick,send}=group();
  start('math');launch();
  const choices=[Game.ACTION,Game.RIGHT,Game.LEFT,Game.RIGHT];
  tick(4);
  for(const [i,p] of players.entries()) send(p,'input',{held:0,pressed:choices[i]});
  tick(1); // Acceptance and a routine update coincide.
  for(const p of players) {
    assert.equal(p.frame.tick,5);
    assert.equal(p.optional,false);
    assert.ok(!('answer' in p.frame));
    assert.deepEqual(p.frame.players.map(q=>q.answer),[true,true,true,true]);
  }
  const current=peer(),{code,handoffKey}=players[1].welcome;
  send(current,'resume',{code,token:handoffKey,renew:true});
  assert.equal(current.last.round.tick,5);
  assert.ok(current.last.round.players.every(p=>p.answer===true));
  tick(136);
  assert.equal(current.frame.tick,141);
  assert.equal(current.optional,false);
  assert.equal(current.frame.phase,'reveal');
  assert.deepEqual(current.frame.players.map(p=>p.answer),choices);
  assert.deepEqual(current.frame.players.map(p=>p.score),choices.map(c=>c===room.round.answer?2:0));
  tick(51);
  assert.equal(current.frame.tick,192);
  assert.equal(current.optional,false);
  assert.equal(current.frame.index,1);
  assert.equal(current.frame.phase,'play');
  assert.deepEqual(current.frame.question,room.round.question);
  assert.ok(current.frame.players.every(p=>p.answer===false));
});

test('a silent computer answer reaches both players before the next routine maths frame',()=>{
  const {host,players,room,start,launch,tick}=group(2);
  start('math');launch();
  room.round.players[2].think=0;
  tick(1);
  assert.deepEqual(room.round.signals,[]);
  assert.equal(host.frame.tick,1);
  for(const player of players) {
    assert.equal(player.optional,false);
    assert.deepEqual(player.frame.players.map(p=>p.answer),[false,false,true,false]);
  }
});

test('a relay can deliver several ordered memory taps in one simulation tick',()=>{
  const {host,room,start,launch,send,tick}=group();
  start('memory');launch();
  const s=room.round;
  while(s.phase==='show') tick(1);
  for(const pressed of [2,2,4]) {
    send(host,'input',{held:pressed,pressed});
    send(host,'input',{held:0,pressed:0});
  }
  tick(1);
  assert.deepEqual(s.players[0].answers,[2,2,4]);
  assert.equal(host.frame.tick,s.tick);
  assert.equal(host.optional,false);
  assert.deepEqual(host.frame.players[0].answers,[0,0,0]);
  assert.equal(s.players[0].score,0);
});
test('all five server memory sets deliver only the viewer’s symbol and pitch until reveal',()=>{
  const {players,room,start,launch,send,tick,lobby}=group();
  start('memory');launch();
  const s=room.round;
  const check=(view,i)=>{
    assert.ok(!('patterns' in view));
    const row=s.patterns[i].map((key,j)=>s.phase==='show' && s.display===j?key:0);
    assert.deepEqual(view.sequence,row);
    for(const p of view.players) assert.deepEqual(p.answers,s.players[p.i].answers.map(()=>0));
    for(const cue of view.signals) {
      assert.notEqual(cue.type,'cue');
      if(cue.type==='note') assert.deepEqual(cue,{type:'note',pitch:row[s.display]});
    }
  };
  for(const [i,client] of players.entries()) {
    for(const {round,...meta} of client.packets) {
      assert.doesNotMatch(JSON.stringify(meta),/"(patterns|sequence|answers|pitch)":/);
      if(round) check(round,i);
    }
  }
  let score=0;
  for(let set=0;set<5;set++) {
    const seen=players.map(()=>[]),notes=players.map(()=>[]);
    while(s.index<set || s.phase==='show') {
      tick(1);
      assert.ok(!s.done);
      if(s.index<set) continue;
      assert.equal(s.index,set);
      for(const [i,{frame}] of players.entries()) {
        check(frame,i);
        if(frame.tick!==s.tick) continue;
        if(frame.display>=0) seen[i][frame.display]=frame.sequence[frame.display];
        for(const cue of frame.signals) if(cue.type==='note') notes[i].push(cue.pitch);
      }
    }
    assert.deepEqual(seen,s.patterns);
    assert.deepEqual(notes,seen);
    for(let j=0;j<s.sequence.length;j++) {
      for(const [i,client] of players.entries()) send(client,'input',{held:0,pressed:seen[i][j]});
      tick(1);
      for(const player of players) {
        assert.equal(player.frame.tick,s.tick);
        assert.equal(player.optional,false);
      }
      if(s.phase==='play') for(const [i,client] of players.entries()) check(client.frame,i);
      if(!j && !set) {
        const {token}=players[2].welcome;
        lobby.drop(players[2]);players[2]=peer();
        send(players[2],'resume',{token,code:room.code});
        check(players[2].last.round,2);
      }
    }
    score+=s.sequence.length+2;
    for(const {frame} of players) {
      assert.equal(frame.phase,'reveal');
      assert.deepEqual(frame.patterns,seen);
      assert.deepEqual(frame.players.map(p=>p.answers),seen);
      assert.ok(frame.players.every(p=>p.score===score));
    }
  }
});
test('rejoining a memory checkpoint plays only an unsent legacy note, once per seat',()=>{
  const {room,start,launch,tick,players}=group();
  start('memory');launch();tick(1);
  const {patterns}=room.round;
  assert.deepEqual(room.pendingSounds,[]);
  for(const legacy of [false,true]) {
    const saved=room.snapshot();
    // The former 30 Hz sender held odd-tick sounds for the next frame.
    if(legacy) saved.pendingSounds=saved.round.signals.slice();
    const lobby=new Lobby({now:()=>100});
    lobby.rooms.set(room.code,Room.restore(saved,100));
    const clients=players.map((old,i)=>{
      const client=peer();
      lobby.message(client,{type:'resume',code:room.code,token:old.welcome.token});
      const {round}=client.last;
      assert.ok(!('patterns' in round));
      assert.deepEqual(round.sequence,[patterns[i][0],0,0]);
      assert.deepEqual(round.signals,[]);
      return client;
    });
    lobby.step();
    for(const [i,client] of clients.entries()) {
      if(!legacy) assert.equal(client.frame,undefined);
      else {
        assert.deepEqual(client.frame.sequence,[patterns[i][0],0,0]);
        assert.deepEqual(client.frame.signals,[{type:'note',pitch:patterns[i][0]}]);
        assert.equal(client.optional,false);
      }
    }
    for(let i=0;i<3;i++) lobby.step();
    for(const client of clients) assert.deepEqual(client.frame.signals,[]);
  }
});

test('a shared memory frame exposes no seat-zero fallback row or pitched note',()=>{
  const s=Game.create('memory',{humans:4,seed:28});
  Game.step(s);
  const sounds=[{type:'note',pitch:s.sequence[0]}];
  const common=RoundSync.frame(s,sounds);
  assert.deepEqual(common.sequence,[0,0,0]);
  assert.ok(!('patterns' in common));
  assert.deepEqual(common.signals,[{type:'cue'}]);
  const encode=RoundSync.encoder({type:'frame',round:common},s);
  for(const [i,row] of s.patterns.entries()) {
    const {round}=JSON.parse(encode(i));
    assert.deepEqual(round.sequence,[row[0],0,0]);
    assert.deepEqual(round.signals,[{type:'note',pitch:row[0]}]);
  }
  assert.deepEqual(JSON.parse(encode()).round.sequence,[0,0,0]);
  delete s.patterns[2];
  assert.deepEqual(JSON.parse(encode(2)).round.sequence,[0,0,0]);

  const solo=Game.create('memory',{seed:28});
  Game.step(solo);
  assert.deepEqual(solo.signals,[{type:'note',pitch:solo.sequence[0]}]);
  const fallback=RoundSync.frame(solo,solo.signals,0);
  assert.deepEqual(fallback.sequence,[solo.sequence[0],0,0]);
  assert.deepEqual(fallback.signals,solo.signals);
});

test('copying the public answer row cannot earn points in memory',()=>{
  const {players,host,room,start,launch,send,tick}=group();
  start('memory');launch();
  room.round=Game.create('memory',{seed:18,humans:4});
  const seen=[];
  while(host.frame?.phase!=='play') {
    tick(2);
    const {phase,display,sequence}=host.frame;
    if(phase==='show' && display>=0) seen[display]=sequence[display];
  }
  assert.equal(seen.length,3);
  for(const key of seen) {
    send(host,'input',{held:0,pressed:key});tick(2);
    const copied=players[1].frame.players[0].answers?.at(-1);
    if(copied) send(players[1],'input',{held:0,pressed:copied});
    tick(2);
  }
  while(host.frame.phase==='play') tick(2);
  assert.deepEqual(host.frame.players.map(p=>p.score),[5,0,0,0]);
  assert.deepEqual(host.frame.players[0].answers,seen);
});

test('all four public tickets keep their checks and pending items without the future menu',()=>{
  const {players,room,start,launch,tick}=group();
  start('orders');launch();
  for(const [i,p] of room.round.players.entries()) {
    p.order=[Game.RIGHT,Game.ACTION,Game.LEFT];
    p.cursor=i;
  }
  tick(2);
  room.announce();
  for(const client of players) for(const view of [client.frame,client.last.round]) {
    assert.ok(!('menu' in view));
    assert.deepEqual(view.players.map(p=>p.cursor),[0,1,2,3]);
    assert.deepEqual(view.players.map(p=>p.order),[[2,4,1],[0,4,1],[0,0,1],[0,0,0]]);
    assert.ok(view.players.every(p=>!('orders' in p)));
  }
  assert.deepEqual(room.round.players[3].order,[2,4,1]);
  assert.ok(room.round.menu.length>4);
});

test('each server viewer sees the live gauge, then only the shooter receives release feedback',()=>{
  const {players,room,start,launch,tick,send}=group();
  start('hoops');launch();
  const empty=p=>{
    for(const key of ['target','charge','catchTick','shots','power','lastTarget','made','narrow'])
      assert.ok(!(key in p),key);
  };
  for(const client of players) client.last.round.players.forEach(empty);
  send(players[3],'input',{held:0,pressed:Game.ACTION});tick(2);
  for(const [i,client] of players.entries()) {
    const thief=client.frame.players[3];
    empty(thief);
    assert.equal(thief.reachAt,i===3?25:undefined);
  }
  const shooter=room.round.players[1];
  Object.assign(shooter,{x:96,y:133,target:.42,hitUntil:200});
  tick(2);
  send(players[1],'input',{held:Game.ACTION,pressed:Game.ACTION});
  tick(30);
  for(const client of players) {
    const p=client.frame.players[1];
    assert.equal(p.target,.42);
    assert.ok(Math.abs(p.charge-.42)<.001);
    assert.equal(p.catchTick,3);
    assert.ok(!('power' in p) && !('lastTarget' in p));
  }
  send(players[1],'input',{held:0,pressed:0});
  tick(2);
  room.announce();
  assert.equal(shooter.target,room.round.targets[1]);
  for(const client of players) for(const view of [client.frame,client.last.round]) {
    assert.ok(!('targets' in view));
    const p=view.players[1];
    assert.ok(!('target' in p) && !('shots' in p));
    if(client!==players[1]) empty(p);
    else {
      assert.equal(p.lastTarget,.42);
      assert.equal(p.narrow,true);
      assert.ok(p.cd>0 && Math.abs(p.power-.42)<.001);
      assert.equal(p.made,3);
    }
  }
  // Leave rebound range before the release meter expires. A new catch
  // would legitimately expose a fresh target on the same frame.
  send(players[1],'input',{held:Game.LEFT,pressed:0});
  tick(48);
  assert.equal(shooter.score,3);
  for(const client of players) empty(client.frame.players[1]);
});

test('round snapshots do not leak sealed choices, future cues or private AI state',()=>{
  for(const id of ['math','treasure','fishing','memory','music','orders','hoops','parcel']) {
    const {host,room,start,launch,send,tick}=group(2);
    start(id);launch();
    send(host,'input',{held:2,pressed:2});tick(2);
    const view=host.frame;
    for(const key of ['rng','botRng','menu','targets','biteAt','answer','phaseTick','fuse']) assert.equal(key in view,false);
    if(id==='parcel') assert.equal(view.remaining,null);
    for(const p of view.players) {
      for(const key of ['plan','think','goal','goalY','catchAt','aim']) assert.equal(key in p,false);
    }
    if(id==='treasure') {
      assert.ok(room.round.decoys.length>0);
      assert.equal(view.decoys,undefined);
      assert.ok(view.objects.every(o=>!o.warn));
    }
    if(id==='math') {
      assert.equal(view.players[0].answer,true);
      assert.equal(room.round.players[0].answer,2);
      tick(144);
      assert.equal(host.frame.players[0].answer,2);
    }
    if(id==='memory') assert.equal(view.sequence.filter(Boolean).length,1);
    if(id==='music') assert.ok(view.objects.length<room.round.objects.length);
  }
});

test('the server assigns a wave to the leading rival and accepts a block only from their seat',()=>{
  const {host,players,start,send,launch,tick,room}=group();
  start('dragon');launch();
  send(players[2],'input',{held:1,pressed:1});tick(2);
  send(host,'input',{held:4,pressed:4,seat:2});tick(2);
  for(const player of players) {
    assert.equal(player.frame.players[2].incoming.from,0);
    assert.equal(player.frame.players[0].incoming,null);
  }
  send(players[3],'input',{held:4,pressed:4,seat:2});tick(6);
  assert.ok(room.round.players[2].incoming);
  send(players[2],'input',{held:4,pressed:4});tick(4);
  for(const player of players) {
    assert.equal(player.frame.players[2].reaction,'block');
    assert.equal(player.frame.players[2].chain,1);
  }
});

for(const count of [15,18]) test(`${count}-round online party awards stars once and reuses the room`,()=>{
  const {players,room,start,host,send,launch,tick}=group();
  start('',count);
  assert.equal(new Set(room.games).size,count);
  if(count===18) assert.deepEqual(new Set(room.games),new Set(Game.catalog.map(g=>g.id)));
  const runOrder=room.games.slice();
  let expected=[0,0,0,0];
  for(let i=0;i<count;i++) {
    assert.equal(room.turn,i);
    launch();
    assert.equal(room.round.id,runOrder[i]);
    tick(Math.ceil((room.round.game.seconds??90)*60)+2);
    assert.equal(room.stage,'result');
    if(room.round.game.quiz) assert.deepEqual(room.scores,[0,0,0,0]);
    expected=Game.addScores(expected,room.scores);
    for(const p of players) assert.deepEqual(p.last.stars,expected);
    send(players[1],'next');
    assert.equal(room.stage,'result');
    const completed=room.run;
    send(host,'next');
    send(host,'next',{run:completed});
    assert.deepEqual(room.stars,expected);
  }
  assert.equal(room.stage,'final');
  assert.equal(room.turn,count-1);
  send(host,'lobby');
  assert.equal(room.stage,'lobby');
  assert.deepEqual(room.stars,[0,0,0,0]);
  assert.equal(room.online(),4);
});
test('checkpoints preserve both random streams and the exact mid-game simulation for all games',()=>{
  for(const game of Game.catalog) {
    const {room,start,launch,tick}=group(2);
    start(game.id);launch();tick(380);
    const snapshot=room.snapshot();
    const restored=Room.restore(snapshot,100);
    assert.ok(restored.slots.every(slot=>!slot || !slot.client));
    assert.ok(!JSON.stringify(snapshot).includes('packets'));
    for(let i=0;i<300;i++) {
      Game.step(room.round);Game.step(restored.round);
    }
    assert.deepEqual(restored.snapshot().round,room.snapshot().round,game.id);
  }
});

function seededReplay(id,seed) {
  const {room,start,tick}=group(2);
  start(id);
  RoundSync.begin(room,id,room.options.difficulty,seed);
  tick(COUNTDOWN);
  const round=room.round;
  let restored;
  // Compare the live fields, including anything a faulty snapshot might omit.
  const state=({rng,botRng,...data})=>({...data,rng:rng.state(),botRng:botRng.state()});
  const compare=()=>assert.deepEqual(state(restored),state(round));
  function checkpoint() {
    restored=Room.restore(room.snapshot(),round.time*1000).round;
    compare();
  }
  function advance(ticks,held=0) {
    for(let i=0;i<ticks;i++) {
      const input=[{held,pressed:i===0?held:0}];
      Game.step(round,input);
      if(restored) {
        Game.step(restored,input);
        compare();
      }
    }
  }
  return {round,advance,checkpoint};
}

test('a fishing checkpoint during a bite keeps the cast, reel and next school',()=>{
  const {round:s,advance,checkpoint}=seededReplay('fishing',321);
  const player=s.players[0];
  function castUntilBite() {
    advance(1,Game.ACTION);
    advance(s.biteAt+6-s.tick);
    assert.equal(s.phase,'bite');
    assert.ok(player.cast>=0);
  }
  castUntilBite();
  advance(1,Game.ACTION);
  advance(s.next-s.tick);
  castUntilBite();
  assert.equal(player.score,2);
  const fish=s.objects[player.cast];
  assert.ok(fish.gold && !fish.caught);
  checkpoint();
  advance(1,Game.ACTION);
  assert.ok(fish.caught);
  assert.equal(player.cast,-1);
  assert.equal(player.score,6);
  advance(300);
  assert.ok(s.index>1);
});

test('a checkpoint with a falling bun preserves its landing, catch and next spawn',()=>{
  const {round:s,advance,checkpoint}=seededReplay('buns',88);
  advance(24,Game.RIGHT|Game.UP);
  advance(66);
  const bun=s.objects.find(o=>o.type==='bun' && o.start>0 && o.start<s.tick && s.tick<o.land);
  assert.ok(bun);
  const next=s.next;
  checkpoint();
  advance(28,Game.RIGHT);
  assert.ok(s.next>next);
  advance(bun.land-s.tick-1);
  assert.ok(s.objects.includes(bun));
  assert.equal(s.players[0].score,1);
  advance(1);
  assert.equal(s.tick,bun.land);
  assert.ok(!s.objects.includes(bun));
  assert.equal(s.players[0].score,2);
  advance(300);
});

test('older bomb and racing checkpoints resume under the new rules without losing scores',()=>{
  for(const id of ['parcel','dragon','buns']) {
    const {room,start,launch,tick}=group(2);
    start(id);launch();tick(10);
    const snapshot=room.snapshot(),r=snapshot.round;
    r.players[0].score=7;
    if(id==='parcel') {
      delete r.phaseTick;delete r.flight;delete r.recipient;
      Object.assign(r,{remaining:25.2,fuse:2.93,previous:0,arrival:0});
    } else {
      for(const p of r.players) {
        delete p.readyAt;delete p.safeUntil;delete p.hitUntil;delete p.incoming;
      }
    }
    const restored=Room.restore(snapshot,100).round;
    assert.equal(restored.players[0].score,7);
    assert.equal(restored.owner,r.owner);
    assert.equal('fuse' in restored,false);
    if(id!=='parcel') assert.equal(restored.players[0].readyAt,0);
    for(let i=0;i<90*Game.FPS && !restored.done;i++) Game.step(restored);
    assert.ok(restored.done);
  }
});

test('socket renewals do not prevent an unused lobby from expiring',()=>{
  const {host,room,lobby,advance,send}=group(1);
  let current=host;
  for(let i=0;i<5;i++) {
    advance(230_000);
    const next=peer();
    send(next,'resume',{code:room.code,token:current.welcome.token});
    assert.equal(next.seat,0);
    current=next;
  }
  advance(51_000);
  assert.equal(lobby.rooms.size,0);
  assert.deepEqual(current.closures,[4002]);
});

test('an automatic handoff can retry a lost welcome without reusing a tab rejoin key',()=>{
  const {lobby,host,room,send,players,advance}=group(2);
  const {code,token,handoffKey}=host.welcome;
  assert.equal(typeof handoffKey,'string');
  assert.notEqual(handoffKey,token);
  assert.ok(!JSON.stringify(players[1].packets).includes(handoffKey));
  const wrong=peer();
  send(wrong,'resume',{code,token,renew:true});
  assert.equal(wrong.last.code,'expired');
  send(wrong,'resume',{code,token:handoffKey});
  assert.equal(wrong.last.code,'expired');
  const request={code,token:handoffKey,renew:true};
  const lost=peer(),again=peer();
  send(lost,'resume',request);
  // The tab never received this welcome. Retry with the same in-memory key.
  lobby.drop(lost);
  advance(500);
  send(again,'resume',request);
  assert.equal(again.welcome.seat,0);
  assert.equal(again.welcome.token,token);
  assert.equal(again.welcome.handoffKey,handoffKey);
  assert.equal(room.online(),2);
  const reload=peer();
  send(reload,'resume',{code,token});
  assert.notEqual(reload.welcome.token,token);
  assert.notEqual(reload.welcome.handoffKey,handoffKey);
  send(wrong,'resume',request);
  assert.equal(wrong.last.code,'expired');
  const current=reload.welcome.handoffKey;
  send(reload,'leave');
  const afterLeave=peer();
  send(afterLeave,'resume',{code,token:current,renew:true});
  assert.equal(afterLeave.last.code,'expired');
  assert.equal(room.online(),1);
});

test('healthy handoffs retain the active seat, ready choice, input and host role',()=>{
  const {room,host,players,send,start,tick}=group(2);
  const {code,handoffKey}=host.welcome;
  const request={code,token:handoffKey,renew:true};
  start('dragon');
  send(host,'ready');
  const first=peer();
  send(first,'resume',request);
  assert.equal(room.ready[0],true);
  send(players[1],'ready');
  tick(COUNTDOWN);
  send(first,'input',{pressed:1,held:1});
  const second=peer();
  send(second,'resume',request);
  tick(2);
  assert.equal(second.frame.players[0].score,1);
  assert.equal(room.host,0);
  assert.equal(room.online(),2);
  assert.equal(room.assisted[0],false);
  assert.deepEqual(first.closures,[1012]);
});

test('a remote turn before the next game tick replaces both old axes and keeps an action tap',()=>{
  const {room,tick,start,launch,send,players}=group();
  start('shells');launch();
  const p=room.round.players[1],{x,y}=p;
  send(players[1],'input',{held:Game.UP|Game.LEFT|Game.ACTION,pressed:Game.UP|Game.LEFT|Game.ACTION});
  send(players[1],'input',{held:Game.RIGHT,pressed:Game.RIGHT});
  tick(1);
  assert.ok(p.x>x);
  assert.equal(p.y,y);
  assert.ok(p.cd>0);
});

test('remote sticks preserve angle, tap and release on the assigned seat and reject malformed vectors',()=>{
  const {room,tick,start,launch,send,players,advance}=group();
  start('shells');launch();
  const p=room.round.players[1],initial={x:p.x,y:p.y};
  const steer=stick=>send(players[1],'input',{seat:3,held:Game.RIGHT|Game.UP,pressed:0,stick});
  const stop=()=>send(players[1],'input',{held:0,pressed:0});
  for(const bad of [[0,0],[400,-1],[60,-60.5],[60],[-60,80],[50,-60,23],{},'right',null]) steer(bad);
  tick(1);
  assert.equal(p.x,initial.x);
  steer([30,-40]);
  tick(15);
  assert.ok(Math.abs(p.x-initial.x-8.7)<.00001);
  assert.ok(Math.abs(p.y-initial.y+11.6)<.00001);
  assert.equal(room.round.players[3].x,336);
  stop();tick(1);
  const x=p.x;
  steer([60,-80]);stop();tick(2);
  assert.ok(Math.abs(p.x-x-1.16)<.00001);
  steer([60,-80]);tick(2);
  const final=p.x;
  advance(1500);tick(2);
  assert.equal(p.x,final);
});

// Project only the legacy fields described by the migration at the first
// published commit. All room, player and rejoin values are synthetic.
function laneCheckpoint(round) {
  return {
    code:'LEGACY',stage:'play',host:1,run:2,turn:1,games:['buns',round.id,'lights'],
    stars:[4,2,3,1],
    slots:[null,{token:'fixture-seat-one'.padEnd(32,'-')},{token:'fixture-seat-two'.padEnd(32,'-')},null],
    round:{humans:4,difficulty:0,rng:321,botRng:118,signals:[],fx:[],objects:[],
      players:[3,5,7,11].map((score,i)=>({i,score,cpu:i===0||i===3,x:48+i*96})),...round}
  };
}

function resumeCheckpoint(room,savedAt) {
  let now=savedAt;
  const lobby=new Lobby({now:()=>now});
  lobby.rooms.set(room.code,room);
  const players=room.slots.map((slot,i)=>{
    if(!slot) return null;
    const client=peer();
    lobby.message(client,{type:'resume',code:room.code,token:slot.token});
    assert.equal(client.welcome?.seat,i);
    return client;
  });
  return {
    players,
    time:()=>now,
    tick(n) {for(let i=0;i<n;i++) {now+=1000/Game.FPS;lobby.step();}},
    input(i,held) {lobby.message(players[i],{type:'input',run:room.run,held,pressed:held});}
  };
}

test('a reconstructed fixed-fuse lane room keeps its holder and resumes a new pass through a second checkpoint',()=>{
  const savedAt=10_000;
  const old=laneCheckpoint({id:'parcel',tick:180,time:3,remaining:25,index:2,
    owner:1,previous:0,arrival:3.2,fuse:5.5});
  const room=Room.restore(old,savedAt),s=room.round;
  const first=resumeCheckpoint(room,savedAt);
  assert.equal(room.host,1);
  assert.deepEqual(first.players[2].last.members,['cpu','here','here','cpu']);
  assert.deepEqual(first.players[2].last.stars,[4,2,3,1]);
  assert.deepEqual(first.players[2].last.round.players.map(p=>p.score),[3,5,7,11]);
  assert.deepEqual(s.players.map(p=>p.cpu),[true,false,false,true]);
  assert.equal(s.fieldVersion,1);
  assert.equal(s.tick,180);
  assert.equal(s.time,3);
  assert.equal(s.remaining,null);
  assert.equal(s.phaseTick,180);
  assert.equal(s.index,2);
  assert.equal(s.owner,1);
  assert.equal(s.recipient,-1);
  assert.equal(s.flight,0);
  assert.ok(['previous','arrival','fuse'].every(field=>!Object.hasOwn(s,field)));

  first.input(1,Game.RIGHT|Game.UP|Game.ACTION);
  first.tick(23);
  assert.equal(first.players[2].frame.owner,1);
  assert.equal(first.players[2].frame.recipient,2);
  assert.ok(s.flight>0 && s.flight<s.game.throwTicks);

  const next=room.snapshot(),restored=Room.restore(next,first.time());
  assert.deepEqual(restored.snapshot().round,next.round);
  const second=resumeCheckpoint(restored,first.time());
  assert.equal(second.players[2].last.round.recipient,2);
  assert.equal(second.players[2].last.round.flight,s.flight);
  second.tick(s.game.throwTicks-s.flight+1);
  const board=second.players[2].frame;
  assert.equal(board.tick,222);
  assert.equal(board.owner,2);
  assert.equal(board.recipient,-1);
  assert.deepEqual(board.players.map(p=>p.score),[3,6,7,11]);
});

test('a reconstructed fishing lane room resumes its clock and a new catch through a second checkpoint',()=>{
  const savedAt=10_000;
  const old=laneCheckpoint({id:'fishing',tick:408,time:6.8,remaining:27.2,phase:'bite',
    objects:[{x:106,gold:false}]});
  const room=Room.restore(old,savedAt),s=room.round;
  const first=resumeCheckpoint(room,savedAt);
  assert.deepEqual(first.players[2].last.round.players.map(p=>p.score),[3,5,7,11]);
  assert.equal(s.fieldVersion,1);
  assert.equal(s.tick,408);
  assert.equal(s.time,6.8);
  assert.equal(s.remaining,27.2);
  assert.equal(s.phase,'wait');
  assert.equal(s.index,2);
  assert.equal(s.next,612);
  assert.ok(s.biteAt>s.tick && s.biteAt<s.next);
  assert.ok(s.objects.every(fish=>Number.isFinite(fish.y)));

  first.input(2,Game.ACTION);
  first.tick(2);
  const cast=first.players[2].frame.players[2].cast;
  assert.ok(cast>=0 && s.objects[cast].gold);
  first.tick(s.biteAt-s.tick);

  const next=room.snapshot(),restored=Room.restore(next,first.time());
  assert.deepEqual(restored.snapshot().round,next.round);
  const second=resumeCheckpoint(restored,first.time());
  assert.equal(second.players[2].last.round.phase,'bite');
  assert.equal(second.players[2].last.round.players[2].cast,cast);
  second.input(2,Game.ACTION);
  second.tick(2);
  const board=second.players[2].frame;
  assert.equal(board.players[2].cast,-1);
  assert.equal(board.players[2].reel,1);
  assert.deepEqual(board.players.map(p=>p.score),[3,5,11,11]);
  assert.equal(board.objects[cast].caught,true);
});

test('a former lane checkpoint rebuilds the shared field without losing the clock, points or bomb holder',()=>{
  for(const game of Game.catalog.filter(g=>g.bounds)) {
    const {room,start,launch,tick}=group(2);
    start(game.id);launch();tick(186);
    const old=room.snapshot();
    const {id,humans,difficulty,rng,botRng,tick:elapsed,time,remaining}=old.round;
    const players=old.round.players.map(({i,cpu})=>({i,cpu,score:i+3,x:48+i*96,y:0}));
    old.round={id,humans,difficulty,rng,botRng,tick:elapsed,time,remaining,players,
      objects:[{x:14,y:0,oldLane:true}],fx:[],signals:[],index:2};
    if(id==='parcel') Object.assign(old.round,{owner:3,phaseTick:elapsed-30});
    const restored=Room.restore(old,100).round;
    assert.equal(restored.tick,elapsed,id);
    assert.ok(!restored.objects.some(o=>o.oldLane),id);
    assert.deepEqual(restored.players.map(p=>p.score),[3,4,5,6],id);
    assert.deepEqual(restored.players.map(p=>p.cpu),[false,false,true,true],id);
    if(id==='parcel') {
      assert.equal(restored.owner,3);
      assert.equal(restored.index,2);
    }
    for(let i=0;i<90*Game.FPS && !restored.done;i++) Game.step(restored);
    assert.ok(restored.done,id);
    assert.ok(restored.players.every(p=>[p.x,p.y,p.score].every(Number.isFinite)),id);
  }
});


test('a short online joystick flick on red counts once just like the local stick',()=>{
  const {room,start,launch,players,send,tick}=group();
  start('lights');launch();
  const player=room.round.players[2];
  player.score=6;
  send(players[2],'input',{held:Game.RIGHT|Game.UP,pressed:0,stick:[80,-60]});
  send(players[2],'input',{held:0,pressed:0});
  tick(3);
  assert.equal(player.score,3);
  assert.equal(room.round.players[0].score,0);
  assert.equal(player.redHeld,false);
});


test('restoring a shorter music checkpoint appends playable notes and preserves the old results',()=>{
  const {room,start,launch,tick}=group(2);
  start('music');launch();tick(1100);
  const snapshot=room.snapshot(),r=snapshot.round;
  r.objects=r.objects.filter(o=>o.at<=21);
  const restored=Room.restore(snapshot,100).round;
  assert.equal(restored.objects.at(-1).at,29);
  assert.deepEqual(restored.objects.filter(o=>o.at<=21),r.objects);
  assert.deepEqual(restored.players,r.players);
  assert.equal(restored.tick,1100);
});
