const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../src/game.js');
const Sync=require('../src/round.js');
const {Lobby,Room}=require('../server/rooms.js');

const ids=['quizZh','quizEn','quizFacts'];
const bits=[Game.LEFT,Game.ACTION,Game.RIGHT];
function fixture(mode='server',count=2) {
  let now=0;
  const lobby=new Lobby({now:()=>now});
  const peer=()=>{
    const packets=[];
    return {packets,send:text=>packets.push(JSON.parse(text)),close(){},get last(){return packets.at(-1);}};
  };
  const players=Array.from({length:count},peer);
  const [host,guest]=players;
  const send=(client,type,fields={})=>lobby.message(client,{type,...fields});
  send(host,'create',{mode});
  const room=host.room;
  for(const member of players.slice(1)) send(member,'join',{code:room.code});
  const ready=()=>players.forEach(client=>send(client,'ready',{run:room.run}));
  const select=game=>send(host,'configure',{game,count:3,difficulty:1});
  const step=(n=1)=>{for(let i=0;i<n;i++){now+=1000/60;lobby.step();}};
  return {host,guest,players,room,ready,select,send,step,lobby,peer};
}

test('only the host can select each quiz without adding it to the random pool',()=>{
  for(const mode of ['webrtc','server']) for(const id of ids) {
    const {host,guest,room,select,send,ready}=fixture(mode);
    send(guest,'configure',{game:id,count:3,difficulty:1});
    assert.equal(guest.last.code,'host');
    assert.equal(room.options.game,'');
    select(id);
    assert.equal(room.options.game,id);
    if(mode==='webrtc') send(host,'wire',{to:1,peer:room.slots[1].peer,state:'ready'});
    send(host,'start');
    assert.deepEqual(room.games,[id]);
    ready();
    assert.equal(room.stage,mode==='server'?'countdown':'direct');
  }
  assert.equal(Game.catalog.length,15);
  assert.equal(Game.playlist(18,52).length,15);
  assert.ok(!Game.playlist(18,52).some(id=>ids.includes(id)));
});

function peerRound(id) {
  return new Sync.PeerRound({game:id,run:9,options:{difficulty:1},links:Array(4).fill('ready'),
    peers:[1,2,3,4],assisted:Array(4).fill(false),partyAssisted:Array(4).fill(false)},52);
}
const wire=packet=>JSON.parse(JSON.stringify(packet));
const envelope=['id','players','quiz','signals'];
const answerKeys=['count','index','left','options','phase','prompt','ready'];
function publicBoard(state,phase) {
  assert.deepEqual(Object.keys(state).sort(),envelope);
  for(const player of state.players) assert.deepEqual(Object.keys(player).sort(),['cpu','i','score']);
  if(phase==='countdown') {
    assert.equal(state.quiz,null);
    assert.deepEqual(state.signals,[]);
    return;
  }
  assert.equal(state.quiz.phase,phase);
  assert.deepEqual(Object.keys(state.quiz).sort(),phase==='reveal'?[...answerKeys,'reveal']:answerKeys);
  if(phase==='answer') assert.deepEqual(state.signals,[]);
}
test('the countdown and live peer boards expose only the permitted phase fields',()=>{
  for(const id of ids) {
    const match=peerRound(id);
    publicBoard(wire(match.board()).round,'countdown');
    for(let j=0;j<Sync.COUNTDOWN;j++) match.advance(j);
    publicBoard(wire(match.board()).round,'answer');
    const correct=match.round.deck[0].correct;
    for(let i=0;i<4;i++) match.input(i,{type:'input',run:9,question:0,taps:[bits[correct]]},1000);
    const reveal=wire(match.advance(1000));
    publicBoard(reveal.round,'reveal');
    assert.equal(reveal.optional,false);
    assert.deepEqual(reveal.round.quiz.reveal.gains,[150,150,150,150]);
    assert.deepEqual(reveal.round.quiz.reveal.bonuses,Array.from({length:4},()=>({base:100,speed:50,streak:0,multiplier:1})));
    assert.deepEqual(reveal.round.quiz.reveal.streaks,[1,1,1,1]);
  }
});

function serverRound(id,count=4) {
  const f=fixture('server',count);
  f.select(id);
  f.send(f.host,'start');
  f.ready();
  for(const p of f.players) publicBoard(p.last.round,'countdown');
  f.step(Sync.COUNTDOWN);
  for(const p of f.players) publicBoard(p.last.round,'answer');
  return f;
}

function controls(transport,id) {
  if(transport==='server') {
    const f=serverRound(id);
    return {state:f.room.round,run:f.room.run,step:f.step,
      board:i=>f.players[i].last.round,
      send:(i,fields)=>f.send(f.players[i],'input',{run:f.room.run,...fields}),
      finish:()=>f.host.last};
  }
  const m=peerRound(id);
  let packet;
  const step=(n=1)=>{for(let i=0;i<n;i++) packet=m.advance(i);};
  step(Sync.COUNTDOWN);
  return {state:m.round,run:m.run,step,board:()=>wire(m.board()).round,
    send:(i,fields)=>m.input(i,{type:'input',run:m.run,...fields},100),
    finish:()=>packet};
}

test('room and peer votes bind to seat, run and question, preserving the first valid edge',()=>{
  for(const mode of ['server','webrtc']) {
    const {state,run,send,step,board}=controls(mode,'quizZh');
    const correct=state.deck[0].correct,wrong=(correct+1)%3;
    for(const fields of [
      {question:0,taps:[bits[correct]],run:run+1},
      {question:0,taps:[bits[correct]],run:run-1},
      {question:-1,taps:[bits[correct]]},{question:1,taps:[bits[correct]]},
      {question:'0',taps:[bits[correct]]},{question:0,held:bits[correct],pressed:bits[correct]},
      {question:0,taps:[]},{question:0,taps:Array(1)},{question:0,taps:[3]},
      {question:0,taps:[bits[correct],null]},
      {question:0,taps:Array(7).fill(bits[correct])},{question:0,taps:'4'}
    ]) send(1,fields);
    step(5);
    assert.deepEqual(state.players.map(p=>p.pick),[null,null,null,null]);
    send(1,{question:0,taps:[bits[wrong],bits[correct]],seat:0,pickAt:-100});
    send(1,{question:0,taps:[bits[correct]]});
    step(5);
    assert.deepEqual(state.players.map(p=>p.pick),[null,wrong,null,null]);
    assert.equal(state.players[1].pickAt,6);
    publicBoard(board(0),'answer');
    assert.deepEqual(board(0).quiz.ready,[false,true,false,false]);
    assert.deepEqual(board(0).players.map(p=>p.score),[0,0,0,0]);
    send(1,{question:0,taps:[bits[correct]]});
    step(470);
    assert.equal(state.phase,'reveal');
    assert.deepEqual(board(0).quiz.reveal.picks,[null,wrong,null,null]);
    send(0,{question:1,taps:[bits[correct]]});
    step(192);
    assert.equal(state.index,1);
    send(0,{question:0,taps:[bits[correct]]});
    step(5);
    publicBoard(board(0),'answer');
    assert.deepEqual(state.players.map(p=>p.pick),[null,null,null,null]);
  }
});

test('both room simulations award same-tick ties, streaks and the finale once',()=>{
  for(const mode of ['server','webrtc']) {
    const {state,send,step,finish,board}=controls(mode,'quizEn');
    for(let i=0;i<10;i++) {
      assert.equal(state.index,i);
      const correct=state.deck[i].correct;
      for(const seat of [0,1]) send(seat,{question:i,taps:[bits[correct]],time:seat?999:-999});
      step();
      send(2,{question:i,taps:[bits[correct]]});
      send(3,{question:i,taps:[bits[(correct+1)%3]]});
      step();
      const shown=board(1);
      publicBoard(shown,'reveal');
      const {gains,bonuses,streaks}=shown.quiz.reveal;
      assert.equal(gains[0],gains[1]);
      assert.deepEqual(bonuses[0],bonuses[1]);
      assert.equal(bonuses[0].speed,50);
      assert.equal(bonuses[2].speed,0);
      assert.deepEqual(streaks,[i+1,i+1,i+1,0]);
      if(i===2) assert.equal(gains[0],200);
      if(i===9) {
        // Missing question nine resets the streak in the separate rules
        // test. This perfect run doubles just the base and fastest gain.
        assert.equal(gains[0],300);
        assert.equal(bonuses[0].multiplier,2);
      }
      for(let ticks=0;ticks<191;ticks++) step();
      assert.equal(state.phase,'reveal');
      step();
    }
    const result=finish();
    assert.deepEqual(result.scores,[1800,1800,1250,0]);
    if(mode==='server') assert.deepEqual(result.stars,[4,4,2,1]);
  }
});

test('all themes keep sole correct, all wrong and all timeouts sealed until reveal',()=>{
  for(const id of ids) for(const outcome of ['sole','all-wrong','all-timeout']) {
    const {state,send,step,board}=controls('webrtc',id);
    const key=state.deck[0].correct,miss=(key+1)%3;
    if(outcome!=='all-timeout') for(let i=0;i<4;i++)
      send(i,{question:0,taps:[bits[i===1 && outcome==='sole'?key:miss]]});
    publicBoard(board(1),'answer');
    step(outcome==='all-timeout'?480:1);
    const visible=board(1);
    publicBoard(visible,'reveal');
    assert.equal(visible.quiz.reveal.outcome,outcome);
    assert.equal(visible.quiz.reveal.correct,key);
    assert.equal(visible.quiz.reveal.punchline,state.deck[0].punchline);
    assert.deepEqual(visible.quiz.reveal.gains,outcome==='sole'?[0,150,0,0]:[0,0,0,0]);
    step(192);
    publicBoard(board(1),'answer');
  }
});

test('a server quiz keeps the first answer through a rejoin before the next tick',()=>{
  const {lobby,room,players,peer,send,step}=serverRound('quizZh');
  const guest=players[1];
  const {code,token}=guest.packets.find(m=>m.type==='welcome');
  const answer=room.round.deck[0].correct;
  const vote=(client,pick)=>send(client,'input',{run:room.run,question:0,taps:[bits[pick]]});
  vote(guest,answer);
  lobby.drop(guest);
  const resumed=peer();
  send(resumed,'resume',{code,token});
  publicBoard(resumed.last.round,'answer');
  assert.deepEqual(resumed.last.round.quiz.ready,[false,false,false,false]);
  assert.deepEqual(resumed.last.round.players.map(p=>p.score),[0,0,0,0]);
  vote(resumed,(answer+1)%3);
  assert.equal(room.round.tick,0);
  step(5);
  assert.equal(room.round.players[1].pickAt,1);
  assert.equal(room.round.players[1].pick,answer);
  assert.deepEqual(resumed.last.round.quiz.ready,[false,true,false,false]);
  assert.equal(room.assisted[1],false);
});

test('a server checkpoint on the last answer tick keeps first choices and their speed tie',()=>{
  const {room,players,peer,send,step}=serverRound('quizFacts');
  const answer=room.round.deck[0].correct;
  step(479);
  for(const client of players.slice(0,2))
    send(client,'input',{run:room.run,question:0,taps:[bits[answer]]});
  const saved=room.snapshot(),now=10000;
  const lobby=new Lobby({now:()=>now}),restored=Room.restore(saved,now);
  lobby.rooms.set(room.code,restored);
  const clients=saved.slots.map(slot=>{
    const client=peer();
    lobby.message(client,{type:'resume',code:room.code,token:slot.token});
    publicBoard(client.last.round,'answer');
    assert.deepEqual(client.last.round.quiz.ready,[false,false,false,false]);
    assert.equal(client.last.round.quiz.left,1);
    return client;
  });
  for(const client of clients.slice(0,2)) lobby.message(client,
    {type:'input',run:room.run,question:0,taps:[bits[(answer+1)%3]],pickAt:-1});
  lobby.step();
  const revealed=clients[0].last.round;
  publicBoard(revealed,'reveal');
  assert.deepEqual(revealed.quiz.reveal.picks,[answer,answer,null,null]);
  assert.deepEqual(revealed.quiz.reveal.gains,[150,150,0,0]);
  assert.deepEqual(restored.round.players.map(p=>p.pickAt),[480,480,null,null]);
  for(let i=0;i<192;i++) lobby.step();
  assert.equal(restored.round.index,1);
  assert.deepEqual(restored.round.players.map(p=>p.pick),[null,null,null,null]);
  assert.deepEqual(restored.round.players.map(p=>p.score),[150,150,0,0]);
  publicBoard(clients[0].last.round,'answer');
});

test('a direct quiz keeps its first answers through channel replacement and immediate bot takeover',()=>{
  const match=peerRound('quizEn');
  for(let i=0;i<Sync.COUNTDOWN;i++) match.advance(i);
  const answer=match.round.deck[0].correct;
  const vote=(seat,pick)=>match.input(seat,{type:'input',run:match.run,question:0,taps:[bits[pick]]},0);
  vote(1,answer);
  vote(2,answer);
  match.roster({links:['ready','pending',null,'ready'],peers:[1,2,null,4]});
  match.roster({links:['ready','ready',null,'ready'],peers:[1,10,null,4]});
  publicBoard(wire(match.board()).round,'answer');
  assert.deepEqual(match.board().round.quiz.ready,[false,false,false,false]);
  assert.equal(match.round.players[2].cpu,true);
  vote(1,(answer+1)%3);
  assert.equal(match.round.tick,0);
  match.advance(0);
  assert.deepEqual(match.round.players.map(p=>p.pick),[null,answer,answer,null]);
  assert.deepEqual(match.round.players.map(p=>p.pickAt),[null,1,1,null]);
  assert.deepEqual(match.board().round.quiz.ready,[false,true,true,false]);
});

test('server quiz checkpoints preserve the deck, applied locks, scores and both clocks',()=>{
  const control=serverRound('quizFacts');
  const {room,players,send,step}=control;
  const answer=bits[room.round.deck[0].correct];
  send(players[0],'input',{run:room.run,question:0,taps:[answer]});
  step(23);
  const restore=f=>{
    const saved=f.room.snapshot(),now=2000;
    const lobby=new Lobby({now:()=>now}),room=Room.restore(saved,now);
    lobby.rooms.set(room.code,room);
    const players=saved.slots.map(slot=>{
      const client=f.peer();
      lobby.message(client,{type:'resume',code:room.code,token:slot.token});
      publicBoard(client.last.round,room.round.phase);
      assert.deepEqual(client.last.round.signals,[]);
      return client;
    });
    assert.deepEqual(room.snapshot().round,saved.round);
    assert.deepEqual(room.assisted,[false,false,false,false]);
    return {room,lobby,players,peer:f.peer};
  };
  let restored=restore(control);
  assert.equal(restored.room.round.players[0].pickAt,1);
  for(let i=1;i<4;i++) {
    const vote={type:'input',run:room.run,question:0,taps:[answer]};
    restored.lobby.message(restored.players[i],vote);
    send(players[i],'input',vote);
  }
  step(51);
  for(let i=0;i<51;i++) restored.lobby.step();
  assert.deepEqual(restored.room.snapshot().round,room.snapshot().round);
  assert.equal(restored.room.round.phase,'reveal');
  assert.deepEqual(restored.room.round.players.map(p=>p.score),[150,100,100,100]);
  restored=restore(restored);
  step(170);
  for(let i=0;i<170;i++) restored.lobby.step();
  assert.deepEqual(restored.room.snapshot().round,room.snapshot().round);
  publicBoard(restored.players[1].last.round,'answer');
});

test('quick server rejoins preserve eligibility, late ones never replace locked picks',()=>{
  const {lobby,room,players,peer,send,step}=serverRound('quizZh');
  const [,guest,quick]=players;
  const credentials=client=>client.packets.find(m=>m.type==='welcome');
  const reclaim=(client,renew=false)=>{
    const {code,token,handoffKey}=credentials(client);
    const fresh=peer();
    send(fresh,'resume',{code,renew,token:renew?handoffKey:token});
    return fresh;
  };
  const choice=room.round.deck[0].correct;
  send(guest,'input',{run:room.run,question:0,taps:[bits[choice]]});
  step();
  lobby.drop(quick);
  step(45);
  const online=reclaim(quick);
  assert.equal(online.seat,2);
  assert.equal(room.assisted[2],false);
  lobby.drop(guest);
  step(Sync.RECONNECT_TICKS+1);
  assert.equal(room.assisted[1],true);
  assert.equal(room.round.players[1].pickAt,1);
  const returned=reclaim(guest);
  assert.equal(room.round.players[1].cpu,false);
  assert.equal(returned.last.round.quiz.ready[1],true);
  const renewed=reclaim(returned,true);
  assert.equal(renewed.seat,1);
  send(returned,'input',{run:room.run,question:0,taps:[bits[(choice+1)%3]]});
  for(const p of [players[0],online,players[3]]) send(p,'input',{run:room.run,question:0,taps:[bits[choice]]});
  step();
  assert.equal(room.round.phase,'reveal');
  assert.equal(room.round.players[1].score,150);
  lobby.drop(renewed);
  step(Sync.RECONNECT_TICKS+1);
  const duringReveal=reclaim(renewed);
  publicBoard(duringReveal.last.round,'reveal');
  assert.equal(room.round.players[1].score,150);
  assert.deepEqual(room.assisted,[false,true,false,false]);
});

test('direct guest grace, fresh sync and host loss preserve the quiz and earlier stars',()=>{
  const {room,host,guest,select,send,ready}=fixture('webrtc');
  select('quizFacts');
  send(host,'wire',{to:1,peer:room.slots[1].peer,state:'ready'});
  send(host,'start');
  ready();
  const info=()=>host.last;
  const match=new Sync.PeerRound(info(),52);
  const tick=n=>{for(let j=0;j<n;j++) match.advance(j);};
  tick(Sync.COUNTDOWN);
  const links=info().links, peers=info().peers;
  const pending={...info(),links:[links[0],'pending',...links.slice(2)]};
  match.roster(pending);
  tick(25);
  match.roster(info());
  assert.equal(match.assisted[1],false);
  const first=match.round.deck[0];
  match.input(1,{type:'input',run:match.run,question:0,taps:[bits[first.correct]]},10);
  tick(1);
  match.roster(pending);
  tick(Sync.RECONNECT_TICKS+1);
  assert.equal(match.assisted[1],true);
  match.roster({...info(),peers:[peers[0],999,...peers.slice(2)]});
  const sync=JSON.parse(Sync.encoder(match.board(),match.round)(1));
  publicBoard(sync.round,'answer');
  assert.equal(sync.round.quiz.ready[1],true);
  assert.equal(match.round.players[1].pickAt,26);
  room.stars=[4,3,2,1];
  const run=room.run;
  send(host,'leave');
  assert.equal(room.host,1);
  assert.equal(room.stage,'brief');
  assert.equal(room.run,run+1);
  assert.equal(room.rematch,true);
  assert.deepEqual(room.stars,[4,3,2,1]);
  send(guest,'finish',{run,scores:[0,900,0,0],assisted:[false,false,false,false]});
  assert.deepEqual(room.stars,[4,3,2,1]);
});

test('a trusted host result is awarded once across coordinator snapshot and renewal',()=>{
  const {room,host,guest,select,send,ready,peer,lobby}=fixture('webrtc');
  select('quizEn');
  send(host,'wire',{to:1,peer:room.slots[1].peer,state:'ready'});
  send(host,'start');
  ready();
  const message={run:room.run,scores:[1550,1400,850,900],assisted:[false,true,true,true]};
  send(guest,'finish',message);
  assert.deepEqual(room.stars,[0,0,0,0]);
  send(host,'finish',message);
  send(host,'finish',message);
  const saved=room.snapshot(),restored=Room.restore(saved,100);
  lobby.rooms.set(restored.code,restored);
  const next=peer();
  send(next,'resume',{code:restored.code,renew:true,token:saved.slots[0].handoffKey});
  send(next,'finish',message);
  assert.equal(restored.stage,'result');
  assert.deepEqual(restored.stars,[4,3,1,2]);
  assert.deepEqual(restored.assisted,[false,true,true,true]);
});

test('takeover fills an unlocked seat after grace even past its usual bot answer time',()=>{
  for(const mode of ['server','webrtc']) {
    let state,send,advance,drop;
    const seat=2;
    if(mode==='server') {
      const f=serverRound('quizZh');
      state=f.room.round;
      send=()=>f.send(f.host,'input',{run:f.room.run,question:0,taps:[bits[state.deck[0].correct]]});
      advance=f.step;
      drop=()=>f.lobby.drop(f.players[seat]);
    } else {
      const m=peerRound('quizZh');
      state=m.round;
      const tick=n=>{for(let j=0;j<n;j++) m.advance(j);};
      tick(Sync.COUNTDOWN);
      send=()=>m.input(0,{type:'input',run:m.run,question:0,taps:[bits[state.deck[0].correct]]},0);
      advance=tick;
      drop=()=>m.roster({links:['ready','ready','pending','ready'],peers:[1,2,3,4]});
    }
    send();
    advance(350);
    drop();
    advance(Sync.RECONNECT_TICKS);
    const p=state.players[seat];
    assert.equal(p.pick,null);
    assert.equal(p.cpu,false);
    advance(1);
    assert.equal(p.cpu,true);
    assert.equal(p.pickAt,441);
    assert.notEqual(p.pick,null);
    advance(1);
    assert.equal(p.pickAt,441);
    assert.equal(p.score,0);
  }
});

test('the final question doubles both speed and the third-answer streak bonus',()=>{
  for(const mode of ['server','webrtc']) {
    const {state,send,step,board,finish}=controls(mode,'quizFacts');
    for(let i=0;i<10;i++) {
      const correct=state.deck[i].correct;
      for(let seat=0;seat<4;seat++)
        send(seat,{question:i,taps:[bits[seat===0 && i!==6?correct:(correct+1)%3]]});
      step();
      if(i===9) {
        const reveal=board(0).quiz.reveal;
        assert.equal(reveal.gains[0],400);
        assert.deepEqual(reveal.bonuses[0],{base:100,speed:50,streak:50,multiplier:2});
        assert.equal(reveal.streaks[0],3);
      }
      step(192);
    }
    assert.deepEqual(finish().scores,[1700,0,0,0]);
  }
});
