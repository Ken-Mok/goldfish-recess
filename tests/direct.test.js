'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {Lobby,Room}=require('../server/rooms.js');

function participant(lobby) {
  return {
    received:[],
    send(data) {this.received.push(JSON.parse(data));},
    close() {},
    post(m){lobby.message(this,m);},
    get state(){return this.received.findLast(m=>m.type==='room');},
    get welcome(){return this.received.findLast(m=>m.type==='welcome');},
    get last(){return this.received.at(-1);}
  };
}
function table(count=2,mode='webrtc') {
  const lobby=new Lobby({now:()=>123456});
  const seats=Array.from({length:count},()=>participant(lobby));
  const [host]=seats;
  host.post({type:'create',mode:mode==='legacy'?undefined:mode});
  for(const seat of seats.slice(1)) seat.post({type:'join',code:host.welcome.code});
  return {lobby,seats,host};
}

test('room creation selects a transport for the whole group, including later arrivals',()=>{
  for(const mode of ['webrtc','server','legacy']){
    const {seats}=table(4,mode);
    for(const seat of seats){
      assert.equal(seat.state.mode,mode==='legacy'?'server':mode);
      assert.equal(seat.welcome.mode,mode==='legacy'?'server':mode);
      assert.deepEqual(seat.state.members,['here','here','here','here']);
      if(mode==='webrtc'){
        assert.equal(new Set(seat.state.peers).size,4);
        assert.deepEqual(seat.state.links,['ready','pending','pending','pending']);
      }else assert.equal(seat.state.peers,undefined);
    }
  }
  const stranger=participant(new Lobby());
  stranger.post({type:'create',mode:'invalid'});
  assert.equal(stranger.last.code,'settings');
});

const offer={type:'signal',kind:'offer',id:'bac01234',sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'};
function address(to) {return {to:to.seat,peer:to.state.peers[to.seat]};}

test('signaling goes only between the host and the addressed current peer',()=>{
  const {lobby,seats:[a,b,c]}=table(3);
  a.post({...offer,...address(b),from:3,token:'unexpected',scores:[9]});
  assert.deepEqual(b.last,{...offer,from:0,peer:a.state.peers[0]});
  assert.equal(c.last.type,'room');
  const answer={...offer,kind:'answer'};
  b.post({...answer,...address(a)});
  assert.deepEqual(a.last,{...answer,from:1,peer:b.state.peers[1]});
  const ice={type:'signal',kind:'ice',id:offer.id,candidate:'candidate:1 1 UDP 123 127.0.0.1 5555 typ host'};
  b.post({...ice,...address(a)});
  assert.deepEqual(a.last,{...ice,from:1,peer:b.state.peers[1]});
  const sent=[a,b,c].map(s=>s.received.length);
  b.post({...ice,...address(c)});
  b.post({...offer,...address(a)});
  a.post({...answer,...address(b)});
  a.post({...offer,...address(c),sdp:'x'.repeat(9000)});
  a.post({...ice,...address(b),candidate:'candidate:bad\r\n'});
  a.post({...ice,...address(b),peer:999});
  b.post({...ice,to:-1});
  assert.deepEqual([a,b,c].map(s=>s.received.length),sent);
  const retired=address(b);
  const replacement=participant(lobby);
  replacement.post({type:'resume',token:b.welcome.token,code:a.welcome.code});
  assert.notEqual(retired.peer,address(replacement).peer);
  a.post({...offer,...retired});
  assert.equal(replacement.last.type,'room');
  const {seats:[x,y]}=table(2,'server');
  x.post({...offer,to:1,peer:1});
  assert.equal(y.last.type,'room');
});

function wire(host,guest,state='ready') {
  host.post({type:'wire',...address(guest),state});
}

test('a direct party needs confirmed channels and only its host can move it to Vercel',()=>{
  const {host,seats:[,b,c]}=table(3);
  host.post({type:'start'});
  assert.equal(host.state.stage,'lobby');
  assert.equal(host.last.code,'linking');
  wire(host,b);
  wire(b,c);
  assert.deepEqual(c.state.links,['ready','ready','pending',null]);
  wire(host,c,'failed');
  assert.equal(b.state.links[2],'failed');
  const old=address(c);
  c.post({type:'retry-direct'});
  assert.notEqual(old.peer,address(c).peer);
  assert.equal(c.state.links[2],'pending');
  host.post({type:'wire',...old,state:'ready'});
  assert.equal(c.state.links[2],'pending');
  wire(host,c,'failed');
  b.post({type:'use-server'});
  assert.equal(b.state.mode,'webrtc');
  const {code}=b.state;
  host.post({type:'use-server'});
  assert.equal(c.state.mode,'server');
  assert.equal(c.state.code,code);
  assert.deepEqual(b.state.members,['here','here','here','cpu']);
  host.post({type:'start'});
  for(const s of [host,b,c]) s.post({type:'ready',run:1});
  assert.equal(c.state.stage,'countdown');
  assert.equal(c.state.round.players.length,4);
});

function peerBoundary(t,seat,hooks={}) {
  const {readFileSync}=require('node:fs'),{runInNewContext}=require('node:vm');
  const peers=[],sent=[],received=[],timers=new Set();
  let serial=0;
  class FakePeer {
    constructor() {
      this.remote=Promise.withResolvers();
      this.candidates=[];this.local=[];this.descriptions=[];
      this.channel={label:'goldfish-v1',readyState:'connecting',send() {},close() {this.onclose?.();}};
      peers.push(this);
    }
    createDataChannel() {return this.channel;}
    createOffer() {return hooks.offer?.(this)??Promise.resolve({type:'offer',sdp:offer.sdp});}
    createAnswer() {return hooks.answer?.(this)??Promise.resolve({type:'answer',sdp:offer.sdp});}
    setLocalDescription(description) {this.local.push(description.type);return Promise.resolve();}
    setRemoteDescription(description) {this.descriptions.push(description.type);return this.remote.promise;}
    addIceCandidate({candidate}) {this.candidates.push(candidate);return hooks.add?.(this)??Promise.resolve();}
    close() {this.closed=true;}
  }
  const Links=runInNewContext(readFileSync(require.resolve('../src/peers.js'),'utf8')+'\nPeerLinks.Links',{
    RTCPeerConnection:FakePeer,crypto:{getRandomValues:bytes=>bytes.fill(++serial)},
    setTimeout(fn) {timers.add(fn);return fn;},
    clearTimeout(fn) {timers.delete(fn);}
  });
  const links=new Links(seat,m=>sent.push(structuredClone(m)),(from,m)=>received.push([from,m.type]));
  t.after(()=>links.close());
  return {links,peers,sent,received,timers};
}

const settle=()=>new Promise(setImmediate);
const peerInfo=(host=0)=>({host,peers:[1,2],links:['ready','pending']});
const iceSignal=(from,peer,id,n)=>({from,peer,id,kind:'ice',candidate:'candidate:fixture-'+n});

test('pending ICE accepts 31 or 32 candidates and fails the current attempt at 33 on either seat',async t=>{
  for(const seat of [0,1]) for(const count of [31,32,33]) {
    const {links,peers,sent,timers}=peerBoundary(t,seat);
    links.update(peerInfo());
    await settle();
    const from=1-seat,peer=from+1,id=seat?offer.id:sent.find(m=>m.kind==='offer').id;
    const pending=links.accept({...offer,from,peer,id,kind:seat?'offer':'answer'});
    const pc=peers[0],expected=[];
    for(let n=0;n<count;n++) {
      const ice=iceSignal(from,peer,id,n);
      expected.push(ice.candidate);
      await links.accept(ice);
    }
    assert.deepEqual(pc.candidates,[]);
    if(count===33) {
      assert.equal(pc.closed,true,'overflow should close the pending connection');
      assert.equal(timers.size,0);
      assert.deepEqual(sent.filter(m=>m.state==='failed'||m.kind==='failed'),
        [seat?{type:'signal',to:from,peer,id,kind:'failed'}:{type:'wire',to:from,peer,state:'failed'}]);
      const sentBefore=sent.length;
      pc.onicecandidate({candidate:iceSignal(from,peer,id,count)});
      pc.remote.resolve();
      await pending;
      assert.deepEqual(pc.candidates,[]);
      assert.equal(sent.length,sentBefore);
      links.update(peerInfo());
      assert.equal(peers.length,1,'an earlier pending roster should not restart an overflowed attempt');
    } else {
      pc.remote.resolve();
      await pending;
      assert.deepEqual(pc.candidates,expected);
      assert.equal(pc.closed,undefined);
      assert.equal(sent.filter(m=>m.kind==='answer').length,seat);
    }
    links.close();
  }
});

test('local ICE gathering is bounded before a delayed offer can be signaled',async t=>{
  const making=Promise.withResolvers();
  const {links,peers,sent,timers}=peerBoundary(t,0,{offer:()=>making.promise});
  links.update(peerInfo());
  const [pc]=peers;
  for(let i=0;i<32;i++) pc.onicecandidate({candidate:iceSignal(1,2,offer.id,i)});
  assert.deepEqual(sent,[]);
  pc.onicecandidate({candidate:iceSignal(1,2,offer.id,32)});
  assert.equal(pc.closed,true);
  assert.equal(timers.size,0);
  assert.deepEqual(sent,[{type:'wire',to:1,peer:2,state:'failed'}]);
  making.resolve({type:'offer',sdp:offer.sdp});
  await settle();
  assert.deepEqual(pc.local,[]);
  assert.equal(sent.length,1);
});

test('replacement and closing discard stale candidates and stop an in-flight ICE drain on either seat',async t=>{
  for(const seat of [0,1]) {
    const adding=Promise.withResolvers();
    const {links,peers,sent,timers,received}=peerBoundary(t,seat,{
      add:pc=>pc===peers[0]?adding.promise:Promise.resolve()
    });
    links.update(peerInfo());
    await settle();
    const from=1-seat,peer=from+1;
    const id=seat?offer.id:sent.find(m=>m.kind==='offer').id;
    const first=links.accept({...offer,from,peer,id,kind:seat?'offer':'answer'});
    const [old]=peers;
    await links.accept(iceSignal(from,peer,id,1));
    await links.accept(iceSignal(from,peer,id,2));
    old.remote.resolve();
    await settle();
    assert.deepEqual(old.candidates,['candidate:fixture-1']);

    const newPeer=seat?peer:3;
    const nextId='abc12345';
    let next;
    if(seat) next=links.accept({...offer,from,peer,id:nextId});
    else links.update({...peerInfo(),peers:[1,newPeer]});
    await settle();
    const currentId=seat?nextId:sent.findLast(m=>m.kind==='offer').id;
    if(!seat) next=links.accept({...offer,from,peer:newPeer,id:currentId,kind:'answer'});
    const current=peers[1];
    assert.equal(old.closed,true);
    const previouslySent=sent.length;
    old.onicecandidate({candidate:iceSignal(from,peer,id,3)});
    old.onconnectionstatechange();
    if(!seat) {
      old.channel.onclose();
      old.channel.onmessage({data:'{"type":"hello"}'});
    }
    await links.accept(iceSignal(from,peer,id,4));
    await links.accept(iceSignal(from,newPeer,id,5));
    await links.accept({kind:'failed',from,peer:newPeer,id});
    adding.resolve();
    await first;
    assert.equal(sent.length,previouslySent);
    assert.deepEqual(received,[]);
    assert.deepEqual(old.candidates,['candidate:fixture-1']);
    await links.accept(iceSignal(from,newPeer,currentId,6));
    current.remote.resolve();
    await next;
    assert.deepEqual(current.candidates,['candidate:fixture-6']);

    links.close();
    assert.equal(timers.size,0);
    const afterClose=sent.length;
    const late=links.accept({...offer,from,peer:newPeer,id:'abc67890'});
    await settle();
    assert.equal(peers.length,2);
    await late;
    await links.accept(iceSignal(from,newPeer,currentId,7));
    assert.equal(sent.length,afterClose);
  }
});

test('a guest answers only the current offer after a delayed answer and duplicate offer',async t=>{
  const making=Promise.withResolvers();
  const {links,peers,sent}=peerBoundary(t,1,{answer:pc=>pc===peers[0]?making.promise:undefined});
  links.update(peerInfo());
  const first=links.accept({...offer,from:0,peer:1});
  const [old]=peers;
  old.remote.resolve();
  await settle();
  const next=links.accept({...offer,from:0,peer:1,id:'abc12345'});
  const fresh=peers[1];
  const duplicate=links.accept({...offer,from:0,peer:1,id:'abc12345'});
  await settle();
  assert.equal(peers.length,2);
  await duplicate;
  making.resolve({type:'answer',sdp:offer.sdp});
  await first;
  assert.deepEqual(old.local,[]);
  assert.deepEqual(sent,[]);
  fresh.remote.resolve();
  await next;
  assert.deepEqual(sent.map(m=>[m.id,m.kind]),[['abc12345','answer']]);
});

test('an in-flight description rejected after disconnect cannot report a failure or send an answer',async t=>{
  for(const seat of [0,1]) {
    const {links,peers,sent}=peerBoundary(t,seat);
    links.update(peerInfo());
    await settle();
    const id=seat?offer.id:sent.find(m=>m.kind==='offer').id;
    const pending=links.accept({...offer,from:1-seat,peer:2-seat,id,kind:seat?'offer':'answer'});
    links.close();
    const count=sent.length;
    peers[0].remote.reject(new Error('fixture description rejected'));
    await pending;
    assert.equal(sent.length,count);
  }
});

test('a guest description failure reaches the host recovery controls or the host deadline handles a lost notice',async t=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const linkHelp=vm.runInNewContext(fs.readFileSync(require.resolve('../src/room-ui.js'),'utf8')+
    '\nroomPanels({button:(action)=>action}).linkHelp',{Recess:{},Classmates:{}});
  for(const deliver of [true,false]) {
    const {host,seats:[,guest]}=table();
    const owner=peerBoundary(t,0),joiner=peerBoundary(t,1);
    owner.links.update(host.state);
    joiner.links.update(guest.state);
    await settle();
    host.post(owner.sent.find(m=>m.kind==='offer'));
    const pending=joiner.links.accept(guest.last);
    joiner.peers[0].remote.reject(new Error('fixture description rejected'));
    await pending;
    const failure=joiner.sent.find(m=>m.kind==='failed');
    assert.deepEqual(failure,{type:'signal',kind:'failed',to:0,peer:guest.state.peers[0],id:guest.last.id});
    assert.equal(joiner.peers[0].closed,true);
    assert.equal(host.state.links[1],'pending');

    if(deliver) {
      const received=guest.received.length;
      host.post({...failure,...address(guest)});
      assert.equal(guest.received.length,received);
      guest.post({...failure,candidate:'extra fixture',sdp:'extra fixture',reason:'extra fixture'});
      assert.deepEqual(host.last,{type:'signal',kind:'failed',from:1,peer:host.state.peers[1],id:failure.id});
      await owner.links.accept(host.last);
    } else {
      const [deadline]=owner.timers;
      deadline();
    }
    assert.equal(owner.peers[0].closed,true);
    if(!deliver) {
      // The first host status was lost too. A pending roster should only
      // renew the same status, leaving the failed negotiation closed.
      const failed=owner.sent.at(-1),sent=owner.sent.length;
      owner.links.update(host.state);
      assert.equal(owner.peers.length,1);
      assert.equal(owner.sent.length,sent+1);
      assert.deepEqual(owner.sent.at(-1),failed);
    }
    host.post(owner.sent.at(-1));
    assert.equal(host.state.links[1],'failed');
    const notified=owner.sent.length;
    owner.links.update(host.state);
    assert.equal(owner.sent.length,notified);
    assert.match(linkHelp(host.state,0).actions,/retry-direct.*use-server/);

    if(deliver) {
      const retiredPeer=host.state.peers[1];
      host.post({type:'retry-direct'});
      assert.notEqual(host.state.peers[1],retiredPeer);
      owner.links.update(host.state);
      joiner.links.update(guest.state);
      await settle();
      const retry=owner.sent.findLast(m=>m.kind==='offer');
      assert.notEqual(retry.id,failure.id);
      host.post(retry);
      const answer=joiner.links.accept(guest.last);
      joiner.peers[1].remote.resolve();
      await answer;
      guest.post(joiner.sent.at(-1));
      const accepted=owner.links.accept(host.last);
      owner.peers[1].remote.resolve();
      await accepted;
      owner.peers[1].channel.onmessage({data:'{"type":"hello"}'});
      host.post(owner.sent.at(-1));
      assert.equal(host.state.links[1],'ready');
      host.post({type:'start'});
      assert.equal(host.state.stage,'brief');
    } else {
      const code=host.state.code;
      host.post({type:'use-server'});
      assert.equal(guest.state.mode,'server');
      assert.equal(guest.state.code,code);
      host.post({type:'start'});
      for(const seat of [host,guest]) seat.post({type:'ready',run:1});
      assert.equal(guest.state.stage,'countdown');
    }
  }
});

function launch(host,guests,first=true) {
  for(const guest of guests) wire(host,guest);
  if(first) host.post({type:'start'});
  for(const player of [host,...guests]) player.post({type:'ready',run:host.state.run});
}

test('WebRTC keeps the live game off the coordinator and settles a round once',()=>{
  const {lobby,host,seats:[,b,c,d]}=table(4);
  launch(host,[b,c,d]);
  assert.equal(b.state.stage,'direct');
  assert.equal(b.state.round,undefined);
  const run=b.state.run;
  const count=b.received.length;
  for(let j=0;j<2400;j++){
    if(j%6===0)b.post({type:'input',run,held:4,pressed:4});
    lobby.step();
  }
  assert.equal(b.received.length,count);
  const finish={type:'finish',run,scores:[9,5,9,2],assisted:[false,false,true,false]};
  b.post(finish);
  host.post({...finish,run:4});
  for(const scores of [[9,5,8],[-1,1,2,0],[0,0,'4',0],[1,0,1000000,3]])
    host.post({...finish,scores});
  assert.equal(host.state.stage,'direct');
  host.post(finish);
  assert.equal(b.state.stage,'result');
  assert.deepEqual(b.state.stars,[4,2,4,1]);
  assert.deepEqual(c.state.scores,[9,5,9,2]);
  assert.equal(d.state.partyAssisted[2],true);
  host.post(finish);
  host.post({type:'next',run});
  assert.equal(c.state.stage,'brief');
  assert.deepEqual(d.state.stars,[4,2,4,1]);
});

test('renewal keeps live links, but a new host rematches the unfinished game and keeps earlier awards',()=>{
  const {lobby,host,seats:[,b,c]}=table(3);
  launch(host,[b,c]);
  host.post({type:'finish',run:1,scores:[1,2,3,4],assisted:[false,false,false,true]});
  host.post({type:'next',run:1});
  launch(host,[b,c],false);
  const {code,peers,game}=b.state;
  const renewed=participant(lobby);
  renewed.post({type:'resume',token:host.welcome.handoffKey,renew:true,code});
  assert.deepEqual(b.state.peers,peers);
  assert.equal(b.state.stage,'direct');
  renewed.post({type:'leave'});
  assert.equal(b.state.host,1);
  assert.equal(b.state.stage,'brief');
  assert.equal(b.state.game,game);
  assert.deepEqual(b.state.stars,[1,2,3,4]);
  assert.equal(b.state.rematch,true);
  assert.deepEqual(b.state.links,[null,'ready','pending',null]);
  for(const p of [b,c])p.post({type:'ready',run:3});
  assert.equal(c.state.stage,'brief');
  wire(b,c);
  assert.equal(c.state.stage,'direct');
  b.post({type:'finish',run:2,scores:[5,5,5,5],assisted:[false,false,false,true]});
  assert.equal(c.state.stage,'direct');
  const next=participant(lobby);
  next.post({type:'resume',token:b.welcome.token,code});
  assert.equal(c.state.host,1);
  assert.equal(next.state.stage,'brief');
  assert.equal(next.state.run,4);
  assert.equal(next.state.links[2],'pending');
});

test('a browser host runs the shared countdown and moves only the seat that sent the command',()=>{
  const {host,seats:[,b,c,d]}=table(4);
  host.post({type:'configure',count:3,difficulty:1,game:'dragon'});
  launch(host,[b,c,d]);
  const {PeerRound}=require('../src/round.js');
  const match=new PeerRound(host.state,459);
  assert.equal(match.board().countdown,136);
  const ticks=()=>match.advance(0);
  match.input(3,{type:'input',run:1,held:1,pressed:1},0);
  for(let j=0;j<135;j++) ticks();
  assert.equal(ticks().type,'board');
  match.input(1,{type:'input',seat:0,run:1,held:1,pressed:1},0);
  match.input(0,{type:'input',run:0,held:1,pressed:1},0);
  match.input(3,{type:'input',run:1,held:1,pressed:257},0);
  ticks();
  const frame=ticks();
  assert.equal(frame.type,'frame');
  assert.deepEqual(frame.round.players.map(p=>p.score),[0,1,0,0]);
  assert.equal(frame.round.rng,undefined);
  assert.equal(frame.round.players[1].think,undefined);
  assert.equal(JSON.stringify(frame).includes(host.welcome.token),false);
  const packets=[];
  for(let i=0;i<match.round.game.seconds*60;i++) {
    const m=ticks();
    if(m?.type==='finish') packets.push(m);
  }
  assert.deepEqual(packets,[{type:'finish',run:1,scores:[0,1,0,0],assisted:[false,false,false,false]}]);
});


test('a guest without WebRTC can join and keep their seat when the host switches to Vercel',()=>{
  const {lobby,host}=table(1);
  const guest=participant(lobby);
  guest.post({type:'join',code:host.welcome.code,rtc:false});
  assert.deepEqual(host.state.links,['ready','unsupported',null,null]);
  host.post({type:'start'});
  assert.equal(host.last.code,'linking');
  host.post({type:'retry-direct'});
  assert.equal(host.state.links[1],'unsupported');
  host.post({type:'use-server'});
  assert.equal(guest.state.mode,'server');
  assert.equal(guest.state.members[1],'here');
});

test('renewal after a real disconnect needs a new handshake, including when the old socket is still open',()=>{
  const {lobby,host,seats:[,b]}=table();
  wire(host,b);
  const old=address(b);
  lobby.drop(b);
  const returned=participant(lobby);
  const {code,handoffKey:token}=b.welcome;
  returned.post({type:'resume',renew:true,code,token});
  assert.notEqual(address(returned).peer,old.peer);
  assert.equal(host.state.links[1],'pending');
  wire(host,returned);
  const again=participant(lobby);
  again.post({type:'resume',renew:true,code,token,relink:true});
  assert.notEqual(address(again).peer,address(returned).peer);
  assert.equal(host.state.links[1],'pending');
});


function signalingClock(mode='webrtc',seat=0) {
  const vm=require('node:vm'), fs=require('node:fs');
  let now=100,heartbeat;
  const context=vm.createContext({
    Date:{now:()=>now}, WebSocket:{OPEN:1,CLOSED:3}, clearInterval,clearTimeout,
    setInterval(fn) {heartbeat=fn;}
  });
  const Connection=vm.runInContext(fs.readFileSync(require.resolve('../src/online.js'),'utf8')+
    '\nOnline.Connection',context);
  const events=[];
  const session=new Connection('',{end:reason=>events.push(reason)},mode);
  session.seat=seat;
  const socket={readyState:1,send:m=>events.push(JSON.parse(m).type),close:()=>events.push('close')};
  session.room={stage:'play'};
  session.monitor(socket);
  return {session,events,socket,advance(ms,reply=false) {
    now+=ms;
    if(reply) session.received=now;
    heartbeat();
  }};
}

test('a delayed browser timer probes the open socket before abandoning a hosted game',()=>{
  const {session,events,socket,advance}=signalingClock();
  advance(19000);
  assert.deepEqual(events,['ping']);
  advance(2500,true);
  assert.equal(session.socket,socket);
  for(let i=0;i<5;i++) advance(2500);
  assert.equal(session.socket,null);
  assert.deepEqual(events.slice(-2),['close','network']);
});

test('direct seats stagger automatic socket renewals even during play',()=>{
  const ticks=[];
  for(let i=0;i<4;i++) {
    const {session,advance}=signalingClock('webrtc',i);
    let renewing=false;
    session.connect=renew=>{renewing=renew;};
    for(let age=2500;age<300000;age+=2500) {
      advance(2500,true);
      if(renewing) {ticks.push(age);break;}
    }
  }
  assert.equal(new Set(ticks).size,4);
  assert.ok(ticks.every(t=>t>220000 && t<260000));
  const {session,advance}=signalingClock('server');
  let renewing=false;
  session.connect=renew=>{renewing=renew;};
  advance(255000,true);
  assert.equal(renewing,false);
  session.room.stage='result';
  advance(2500,true);
  assert.equal(renewing,true);
});


test('a live host renewing onto a restored coordinator keeps the current game and open channels',()=>{
  const {lobby,host,seats:[,guest]}=table();
  launch(host,[guest]);
  const {code,run,peers}=host.state;
  const checkpoint=lobby.rooms.get(code).snapshot();
  const next=new Lobby({now:()=>124000});
  next.rooms.set(code,Room.restore(checkpoint,123456));
  const renew=old=>{
    const socket=participant(next);
    socket.post({type:'resume',code,renew:true,token:old.welcome.handoffKey});
    return socket;
  };
  const sameHost=renew(host);
  const sameGuest=renew(guest);
  assert.equal(sameHost.state.stage,'direct');
  assert.equal(sameGuest.state.run,run);
  assert.deepEqual(sameGuest.state.peers,peers);
  assert.deepEqual(sameHost.state.links,['ready','ready',null,null]);
});


test('a short signaling gap preserves a live host, but an absent host still hands off the game',()=>{
  const {lobby,host,seats:[,guest]}=table();
  launch(host,[guest]);
  const {code,run,peers}=host.state;
  lobby.drop(host);
  assert.equal(guest.state.stage,'direct');
  assert.equal(guest.state.host,0);
  const back=participant(lobby);
  back.post({type:'resume',code,renew:true,token:host.welcome.handoffKey});
  assert.equal(back.state.run,run);
  assert.equal(back.state.stage,'direct');
  assert.deepEqual(back.state.peers,peers);
  lobby.drop(back);
  lobby.rooms.get(code).sweep(123456+21000);
  assert.equal(guest.state.stage,'brief');
  assert.equal(guest.state.host,1);
  assert.equal(guest.state.rematch,true);
  assert.equal(guest.state.members[0],'away');
});

test('a restored room waits for its browser host when a guest renews first',()=>{
  const {lobby,host,seats:[,guest]}=table();
  launch(host,[guest]);
  const {code,peers}=host.state;
  const restored=Room.restore(lobby.rooms.get(code).snapshot(),123456);
  const next=new Lobby({now:()=>132456});
  next.rooms.set(code,restored);
  const returned=participant(next);
  returned.post({type:'resume',code,renew:true,token:guest.welcome.handoffKey});
  assert.equal(returned.state.host,0);
  assert.equal(returned.state.stage,'direct');
  assert.deepEqual(returned.state.peers,peers);
  const refreshed=participant(next);
  refreshed.post({type:'resume',code,token:host.welcome.token});
  assert.equal(refreshed.state.stage,'brief');
  assert.equal(refreshed.state.rematch,true);
});


test('a broken peer channel during a signaling gap still gives that guest a computer substitute',()=>{
  const {lobby,host,seats:[,guest]}=table();
  launch(host,[guest]);
  const peer=address(guest);
  lobby.drop(guest);
  assert.equal(host.state.links[1],'ready');
  host.post({type:'wire',...peer,state:'pending'});
  assert.equal(host.state.links[1],'pending');
  const match=new (require('../src/round.js').PeerRound)(host.state,132);
  assert.equal(match.round.players[1].cpu,true);
  assert.doesNotThrow(()=>host.post({...offer,...peer}));
  const back=participant(lobby);
  back.post({type:'resume',code:host.welcome.code,token:guest.welcome.handoffKey,renew:true});
  assert.notEqual(address(back).peer,peer.peer);
  wire(host,back);
  assert.equal(host.state.stage,'direct');
  assert.equal(host.state.links[1],'ready');
});

test('a brief direct reconnect clears held keys and lets a player finish their own next stroke',()=>{
  const {host,seats:[,guest]}=table();
  host.post({type:'configure',count:3,difficulty:1,game:'dragon'});
  launch(host,[guest]);
  const {PeerRound,COUNTDOWN}=require('../src/round.js');
  const match=new PeerRound(host.state,550);
  const tick=n=>{for(let j=0;j<n;j++) match.advance(0);};
  tick(COUNTDOWN);
  const row=pressed=>match.input(1,{type:'input',pressed,held:pressed,run:1},0);
  const update=state=>{wire(host,guest,state);match.roster(host.state);};
  row(1);tick(2);
  assert.equal(match.round.players[1].score,1);
  update('pending');
  tick(50);
  assert.equal(match.round.players[1].score,1);
  assert.equal(match.assisted[1],false);
  update('ready');
  row(2);tick(2);
  assert.equal(match.round.players[1].score,2);
  assert.equal(match.assisted[1],false);
  update('pending');
  tick(60);
  match.roster(host.state);
  tick(60);
  assert.equal(match.round.players[1].cpu,true);
  assert.equal(match.assisted[1],true);
  update('ready');
  guest.post({type:'leave'});
  match.roster(host.state);
  assert.equal(match.round.players[1].cpu,true);
});

test('the host sees each steering step and hears each sound once without additional network frames',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const {host,seats:[,b,c,d]}=table(4);
  host.post({type:'configure',count:3,difficulty:1,game:'balloons'});
  launch(host,[b,c,d]);
  const sent=[],seen=[];
  let timer,now=0;
  class Channel {
    update() {}
    broadcast(encode) {sent.push(JSON.parse(encode(1)));}
    close() {}
  }
  const context=vm.createContext({
    Recess:require('../src/game.js'),RoundSync:require('../src/round.js'),PeerLinks:{Links:Channel},
    performance:{now:()=>now},crypto:{getRandomValues:()=>[415]},
    setInterval(fn) {timer=fn;},clearInterval(){}
  });
  const Play=vm.runInContext(fs.readFileSync(require.resolve('../src/direct.js'),'utf8')+
    '\nDirectPlay',context);
  const play=new Play(0,()=>{},m=>seen.push(m));
  play.update(host.state);
  const advance=tick=>{now=tick*1000/60+.01;timer();};
  for(let i=1;i<=136;i++) advance(i);
  play.input({type:'input',held:6,pressed:6,run:1});
  for(let i=137;i<=196;i++) advance(i);
  const local=seen.filter(m=>m.type==='frame'),remote=sent.filter(m=>m.type==='frame');
  assert.equal(local.length,60);
  assert.equal(remote.length,30);
  assert.deepEqual(local.map(m=>m.round.tick),Array.from({length:60},(_,i)=>i+1));
  for(const m of remote) assert.equal(m.round.players[0].x,local[m.round.tick-1].round.players[0].x);
  assert.ok(local[0].round.players[0].x>48);
  assert.equal(local[0].round.signals[0].type,'water');
  assert.equal(local[1].round.signals.length,0);
  const sounds=messages=>messages.flatMap(m=>m.round.signals.map(e=>e.type));
  assert.deepEqual(sounds(local),sounds(remote));
  assert.equal(local[0].round.rng,undefined);
  assert.ok(local[0].round.shots[0].y>local[1].round.shots[0].y);
  play.close();
});

function directTabs(game='balloons',{hidden=false,count=2,wakeLock,dropRoutine=false}={}) {
  const vm=require('node:vm'),fs=require('node:fs');
  const {host,seats}=table(count),guests=seats.slice(1);
  host.post({type:'configure',count:3,difficulty:1,game});
  launch(host,guests);
  const views=seats.map(()=>[]),sent=seats.map(()=>[]),tabs=[],results=[],commands=[];
  let now=0,timer,dropBoard=false;
  class Channel {
    constructor(seat) {this.seat=seat;}
    update() {}
    broadcast(encode,optional) {
      if(dropRoutine && optional) return;
      for(const guest of guests) this.send(guest.seat,encode(guest.seat));
    }
    send(i,data) {
      const packet=JSON.parse(data);
      if(this.seat===0) sent[i].push(packet);
      if(packet.type==='input') commands.push(packet);
      if(dropBoard && packet.type==='board') {dropBoard=false;return;}
      if(tabs[i].info) tabs[i].receive(this.seat,packet);
    }
    close() {}
  }
  const context=vm.createContext({
    Recess:require('../src/game.js'),RoundSync:require('../src/round.js'),PeerLinks:{Links:Channel},
    performance:{now:()=>now},crypto:{getRandomValues:()=>[415]},document:{hidden},navigator:{wakeLock},
    setInterval(fn) {timer=fn;},clearInterval(){}
  });
  const Play=vm.runInContext(fs.readFileSync(require.resolve('../src/direct.js'),'utf8')+
    '\nDirectPlay',context);
  for(const [i,view] of views.entries()) tabs.push(new Play(i,m=>results.push(m),m=>view.push(m)));
  for(const guest of guests) tabs[guest.seat].update(guest.state);
  tabs[0].update(host.state);
  return {host:tabs[0],guest:tabs[1],tabs,views,sent,commands,results,
    tick(n) {for(let j=0;j<n;j++) {now+=1000/60;timer();}},
    wait(ms) {now+=ms;return now;},
    loseNextBoard() {dropBoard=true;},
    rejoin(i=1) {tabs[i].update(seats[i].state);}
  };
}

test('direct chalkboard changes survive dropped routine frames and play each sound once',()=>{
  for(const id of ['memory','math']) {
    const {host,tabs,views,tick,rejoin}=directTabs(id,{count:4,dropRoutine:true});
    const s=host.match.round;
    const press=(i,pressed)=>tabs[i].input({type:'input',run:1,held:0,pressed});
    const sounds=(view,type)=>view.flatMap(m=>m.round?.signals.filter(e=>e.type===type)??[]);
    tick(136);
    for(const view of views) {
      assert.deepEqual(view.filter(m=>m.type==='count').map(m=>m.countdown),[96,56,17]);
      assert.equal(view.at(-1).stage,'play');
    }
    if(id==='memory') {
      tick(132);
      for(const [i,view] of views.entries()) {
        assert.deepEqual(sounds(view,'note').map(e=>e.pitch),s.patterns[i]);
        assert.equal(view.at(-1).round.phase,'play');
        if(i) assert.deepEqual(view.filter(m=>m.type==='frame').map(m=>m.round.display),[0,-1,1,-1,2,-1,-1]);
      }
      for(let i=0;i<3;i++) for(const key of s.patterns[i]) press(i,key);
      tick(1);
      rejoin(2);
      for(const view of views) {
        assert.equal(view.at(-1).round.tick,133);
        assert.deepEqual(Array.from(view.at(-1).round.players,p=>p.answers.length),[3,3,3,0]);
        assert.ok(view.at(-1).round.players.every(p=>p.answers.every(n=>n===0)));
      }
      for(const key of s.patterns[3]) press(3,key);
      tick(1);
    } else {
      for(let i=0;i<4;i++) press(i,s.answer);
      tick(1);
      for(const view of views) {
        const board=view.at(-1).round;
        assert.equal(board.tick,1);
        assert.ok(board.players.every(p=>p.answer===true));
        assert.ok(!('answer' in board));
      }
      tick(140);
    }
    rejoin();
    for(const view of views) {
      const board=view.at(-1).round;
      assert.equal(board.phase,'reveal');
      assert.ok(board.players.every(p=>p.score===(id==='memory'?5:2)));
      assert.equal(sounds(view,'bonus').length,4);
      if(id==='memory') assert.equal(sounds(view,'entry').length,4);
    }
    assert.equal(views[0].filter(m=>m.type==='frame').length,s.tick);
    if(id==='math') {
      tick(51);
      for(const view of views) assert.equal(view.at(-1).round.index,1);
    }
  }
});

test('direct memory sends each guest and the local host one prompt and one note per symbol',()=>{
  const {host,views,sent,results,tick,rejoin}=directTabs('memory',{count:4});
  assert.doesNotMatch(JSON.stringify(host.info),/"(round|patterns|sequence|answers|pitch)":/);
  tick(138);
  for(let i=1;i<4;i++) {
    rejoin(i);
    const sync=sent[i].at(-1);
    assert.equal(sync.type,'board');
    assert.equal(sync.round.display,0);
    assert.deepEqual(sync.round.signals,[]);
  }
  host.visibility(true);
  host.visibility(false);
  tick(43*60);
  assert.equal(results.length,1);
  assert.doesNotMatch(JSON.stringify(results),/"(round|patterns|sequence|answers|pitch)":/);
  for(const [i,messages] of views.entries()) {
    const boards=messages.filter(m=>m.round).map(m=>m.round);
    if(i) assert.deepEqual(sent[i].filter(m=>m.round).map(m=>m.round),boards);
    for(let set=0;set<5;set++) {
      const frames=boards.filter(s=>s.index===set);
      const row=frames.find(s=>s.phase==='reveal').patterns[i];
      const notes=[];
      for(const s of frames) {
        if(s.phase==='reveal') continue;
        assert.ok(!('patterns' in s));
        assert.deepEqual(s.sequence,row.map((key,j)=>s.phase==='show' && s.display===j?key:0));
        for(const sound of s.signals) {
          assert.notEqual(sound.type,'cue');
          if(sound.type==='note') {
            assert.equal(sound.pitch,s.sequence[s.display]);
            notes.push(sound.pitch);
          }
        }
      }
      assert.deepEqual(notes,[...row]);
    }
  }
});

test('direct boards, live frames and sync responses keep future events and CPU plans private',()=>{
  for(const id of ['orders','hoops','treasure','fishing']) {
    const {host,views,tick,rejoin}=directTabs(id);
    const check=()=>{
      for(const view of views) {
        const board=view.at(-1).round;
        for(const key of ['menu','targets','biteAt','decoys','rng','botRng']) assert.ok(!(key in board),key);
        for(const p of board.players) {
          for(const key of ['plan','think','goal','goalY','catchAt','aim']) assert.ok(!(key in p),key);
          if(id==='orders') assert.ok(!('orders' in p));
        }
      }
    };
    check();
    tick(136);
    if(id==='orders') Object.assign(host.match.round.players[1],{order:[4,2,1],cursor:1});
    tick(2);check();
    rejoin();check();
    if(id==='orders') for(const view of views) {
      const ticket=view.at(-1).round.players[1];
      assert.equal(ticket.cursor,1);
      assert.deepEqual(Array.from(ticket.order),[0,2,1]);
    }
  }
});

test('direct gauges reveal possession to everyone and keep release details on each shooter’s device',()=>{
  const {host,guest,views,tick,rejoin}=directTabs('hoops');
  const last=i=>views[i].at(-1).round;
  for(const i of [0,1]) assert.ok(last(i).players.every(p=>!('target' in p)));
  tick(136);
  const {players}=host.match.round;
  Object.assign(players[0],{x:96,y:133,target:.42});
  Object.assign(players[1],{x:288,y:133,target:.73});
  tick(2);
  const input=held=>({type:'input',run:1,held,pressed:held});
  host.input(input(4));guest.input(input(4));
  tick(30);
  for(const i of [0,1]) {
    assert.equal(last(i).players[0].target,.42);
    assert.equal(last(i).players[1].target,.73);
    assert.ok(last(i).players[0].charge>0);
  }
  host.input(input(0));guest.input(input(0));
  const check=i=>{
    const me=last(i).players[i],other=last(i).players[1-i];
    assert.equal(me.lastTarget,i?.73:.42);
    assert.equal(me.made,i?0:3);
    assert.ok(me.power>.41 && me.power<.43);
    assert.ok(!('target' in me) && !('target' in other));
    assert.ok(!('lastTarget' in other) && !('power' in other));
    assert.ok(!('targets' in last(i)));
  };
  tick(1);check(0); // host-only intermediate step
  tick(1);check(0);check(1);
  rejoin();check(1);
  tick(48);
  for(const i of [0,1]) assert.ok(!('lastTarget' in last(i).players[i]));
});

function screenLocks() {
  const requests=[];
  return {
    requests,
    request(type) {
      const pending=Promise.withResolvers();
      requests.push({type,...pending});
      return pending.promise;
    },
    async grant(index) {
      const lock=Object.assign(new EventTarget(),{
        released:false,releases:0,
        revoke() {this.released=true;this.dispatchEvent(new Event('release'));},
        async release() {this.releases++;this.revoke();}
      });
      requests[index].resolve(lock);
      await new Promise(resolve=>setImmediate(resolve));
      return lock;
    }
  };
}

test('a screen wake lock follows only a visible direct host through countdown and play',async()=>{
  const wakeLock=screenLocks();
  const {host,guest,tick,rejoin,results}=directTabs('balloons',{wakeLock,hidden:true});
  guest.visibility(false);
  rejoin();
  assert.equal(wakeLock.requests.length,0);
  host.visibility(false);
  assert.deepEqual(wakeLock.requests.map(r=>r.type),['screen']);
  const first=await wakeLock.grant(0);
  tick(142);
  rejoin();
  host.update(host.info);
  assert.equal(wakeLock.requests.length,1);
  host.visibility(true);
  assert.equal(first.releases,1);
  host.visibility(false);
  const second=await wakeLock.grant(1);
  second.revoke();
  host.update(host.info);
  tick(12);
  assert.equal(wakeLock.requests.length,2,'OS revocation must not start a retry loop');
  host.visibility(true);host.visibility(false);
  assert.equal(second.releases,0);
  const last=await wakeLock.grant(2);
  tick(1800);
  assert.equal(results.length,1);
  assert.equal(last.releases,1);
  host.visibility(true);host.visibility(false);
  host.close();
  assert.equal(last.releases,1);
  assert.equal(wakeLock.requests.length,3);
});

test('a delayed screen wake lock cannot outlive a host, replace a new lock or block play',async()=>{
  const wakeLock=screenLocks();
  const {host,views,results,tick}=directTabs('balloons',{wakeLock});
  const info=host.info;
  tick(140);
  assert.equal(views[1].at(-1).round.tick,4);
  host.visibility(true);host.visibility(false);
  const current=await wakeLock.grant(1),late=await wakeLock.grant(0);
  assert.equal(late.releases,1);
  assert.equal(current.releases,0);
  host.update({...info,host:1});
  assert.equal(current.releases,1);
  for(const stage of ['lobby','brief','result','final']) host.update({...info,stage});
  host.update({...info,mode:'server',stage:'play'});
  assert.equal(wakeLock.requests.length,2);
  host.update({...info,run:2});
  tick(136+1800);
  assert.equal(results[0].run,2);
  assert.equal((await wakeLock.grant(2)).releases,1);
  host.update({...info,run:3});
  host.close();
  assert.equal((await wakeLock.grant(3)).releases,1);
});

test('a late screen wake lock release event cannot clear a replacement when leaving',async()=>{
  const wakeLock=screenLocks();
  const {host}=directTabs('balloons',{wakeLock});
  const old=await wakeLock.grant(0);
  old.release=async()=>{throw new Error('Already released');};
  host.visibility(true);host.visibility(false);
  const current=await wakeLock.grant(1);
  old.revoke();
  host.close();
  assert.equal(current.releases,1);
});

test('unsupported or denied screen wake locks never interrupt the game or retry on updates',async()=>{
  for(const failure of ['unsupported','throw','reject']) {
    let attempts=0;
    const wakeLock=failure==='unsupported'?undefined:{request() {
      attempts++;
      const error=new Error('Denied');
      if(failure==='throw') throw error;
      return Promise.reject(error);
    }};
    const {host,tick,views}=directTabs('balloons',{wakeLock});
    await new Promise(resolve=>setImmediate(resolve));
    host.update(host.info);
    tick(140);
    assert.equal(views[1].at(-1).round.tick,4);
    assert.equal(attempts,failure==='unsupported'?0:1);
    host.close();
  }
});

test('hiding the direct host freezes the countdown and a reconnect sees that same pause',()=>{
  const {host,guest,views,tick,wait,rejoin}=directTabs();
  tick(58);
  host.visibility(true);
  for(const view of views) {
    assert.equal(view.at(-1).paused,true);
    assert.equal(view.at(-1).stage,'countdown');
    assert.equal(view.at(-1).countdown,78);
  }
  wait(12000);tick(3);rejoin();
  assert.equal(views[1].at(-1).paused,true);
  assert.equal(views[1].at(-1).countdown,78);
  wait(20000);host.visibility(false);
  assert.equal(views[1].at(-1).paused,false);
  assert.equal(views[1].at(-1).countdown,78);
  tick(77);
  assert.equal(views[1].at(-1).type,'count');
  tick(1);
  assert.equal(views[1].at(-1).stage,'play');
  assert.equal(views[1].at(-1).round.tick,0);
  guest.visibility(true);
  tick(8);
  assert.equal(views[1].at(-1).round.tick,8);
  guest.visibility(false);
  assert.equal(guest.waiting(wait(3000)),true);
  assert.equal(views[1].some(m=>m.round?.tick>0 && m.paused),false);
  tick(2);
  assert.equal(guest.waiting(wait(0)),false);
});

test('returning resumes the same direct round with fresh controls and one final score',()=>{
  const {host,guest,views,commands,results,tick,wait,rejoin}=directTabs();
  tick(142);
  const move={type:'input',run:1,held:6,pressed:4,stick:[100,0]};
  const before=views[1].at(-1).round;
  const positions=round=>Array.from(round.players.slice(0,2),p=>p.x);
  guest.input(move);
  host.input(move);
  host.visibility(true);
  wait(25000);tick(3);
  rejoin();
  guest.input(move);
  host.input(move);
  assert.equal(commands.length,1,'guests ignore controls during a pause');
  assert.equal(views[1].at(-1).round.tick,before.tick);
  wait(15000);host.visibility(false);
  host.receive(1,commands[0]); // a delayed packet from before the break
  tick(2);
  for(const view of views) {
    const after=view.at(-1).round;
    assert.equal(after.tick,before.tick+2);
    assert.deepEqual(positions(after),positions(before));
    assert.equal(after.shots.some(shot=>shot.i<2),false);
  }
  guest.input(move);
  tick(2);
  assert.ok(views[1].at(-1).round.players[1].x>before.players[1].x);
  tick(1800);
  host.visibility(true);host.visibility(false);tick(2);
  assert.equal(results.length,1);
  assert.equal(results[0].type,'finish');
  assert.equal(results[0].run,1);
});

test('a hidden host starts paused and a guest missing the resume board can recover',()=>{
  const {host,guest,views,loseNextBoard,tick}=directTabs('balloons',{hidden:true});
  const last=()=>views[1].at(-1);
  tick(150);
  assert.equal(last().paused,true);
  assert.equal(last().countdown,136);
  guest.visibility(false);
  host.visibility(false);tick(142);
  assert.equal(last().round.tick,6);
  host.visibility(true);
  loseNextBoard();
  host.visibility(false);
  assert.equal(last().paused,true);
  tick(2);
  assert.equal(last().paused,false);
  assert.equal(last().round.tick,8);
  guest.input({type:'input',run:1,held:2,pressed:2});
  tick(2);
  assert.ok(last().round.players[1].x>144);
});

test('a missed pause cannot carry old or in-flight memory taps into the next tick',()=>{
  const {host,guest,views,commands,loseNextBoard,tick,wait}=directTabs('memory');
  const board=()=>views[1].at(-1).round;
  tick(136);
  for(let i=0;i<180 && board().phase!=='play';i++) tick(2);
  assert.equal(board().phase,'play');
  const tap=()=>guest.input({type:'input',run:1,held:1,pressed:1});
  tap();tap();
  loseNextBoard();
  host.visibility(true);
  assert.equal(guest.waiting(wait(3000)),true);
  tap();
  host.visibility(false);
  host.receive(1,commands.at(-1));
  tick(2);
  assert.equal(board().players[1].answers.length,0);
  tap();tick(2);
  assert.equal(board().players[1].answers.length,1);
});

test('a guest ignores a held stick during a pause and sends a fresh angle immediately on return',()=>{
  const {session}=signalingClock('webrtc',1);
  const sent=[];
  session.direct={input:m=>sent.push(m.stick)};
  session.handlers.room=()=>{};
  const state={type:'room',stage:'play',run:3,host:0,round:{game:{steer:27}}};
  const move=x=>session.control({held:2,pressed:0,stick:[x,0]},10);
  session.deliver(state);move(80);
  session.deliver({...state,paused:true});move(75);
  session.deliver({...state,epoch:1,paused:false});move(90);
  assert.deepEqual(sent,[[80,0],[90,0]]);
});

test('a moving joystick sends the latest angle at 30 Hz but never delays fire, a reversal or a stop',()=>{
  const {session,socket}=signalingClock('server');
  const sent=[];
  socket.send=data=>sent.push(JSON.parse(data));
  session.room={stage:'play',run:5,round:{game:{steer:27}}};
  session.control({held:10,pressed:0,stick:[60,-80]},10);
  session.control({held:10,pressed:0,stick:[62,-78]},16);
  session.control({held:10,pressed:0,stick:[75,-65]},45);
  session.control({held:14,pressed:4,stick:[75,-65]},46);
  session.control({held:10,pressed:0,stick:[75,-65]},48);
  session.control({held:17,pressed:0,stick:[-75,65]},50);
  session.control({held:0,pressed:0,stick:null},51);
  assert.deepEqual(sent.map(m=>[m.held,m.stick]),[
    [10,[60,-80]],[10,[75,-65]],[14,[75,-65]],[10,[75,-65]],[17,[-75,65]],[0,undefined]
  ]);
  assert.equal(sent[2].pressed,4);
});

test('only a local WebRTC host can sample every joystick update without sending traffic',()=>{
  for(const seat of [0,1]) {
    const {session,events}=signalingClock('webrtc',seat);
    const angles=[];
    session.direct={input:message=>angles.push(message.stick)};
    session.room={stage:'play',run:6,host:1,round:{game:{steer:27}}};
    for(let i=0;i<3;i++)session.control({held:10,pressed:0,stick:[60+i,-80+i]},12+8*i);
    assert.deepEqual(angles,seat===1?[[60,-80],[61,-79],[62,-78]]:[[60,-80]]);
    assert.deepEqual(events,[]);
  }
});

test('a direct guest moves equally with arrow keys and full stick through a reversal and release',()=>{
  const {Hub,Stick,lookup}=require('../src/input.js');
  for(const id of ['shells','buns']) {
    const keyboard=directTabs(id,{count:4}),touch=directTabs(id,{count:4});
    const {keys,steer}=keyboard.host.match.round.game;
    const pad=new Stick({left:0,top:0,width:200,height:200},steer);
    const arrows=new Hub(),thumb=new Hub();
    const position=game=>{
      const {x,y}=game.views[1].at(-1).round.players[1];
      return [x,y];
    };
    keyboard.tick(136);touch.tick(136);
    for(const [x,y] of [[1,0],[1,-1],[-1,1],[-1,0],[0,0]]) {
      arrows.set('horizontal',x && lookup(x>0?'ArrowRight':'ArrowLeft',keys));
      arrows.set('vertical',y && lookup(y>0?'ArrowDown':'ArrowUp',keys));
      thumb.tilt(pad.move(100+80*x,100+80*y));
      const before=position(keyboard);
      for(const [game,hub] of [[keyboard,arrows],[touch,thumb]]) {
        game.guest.input({type:'input',run:1,...hub.scan(false,steer)});
        game.tick(2);
      }
      const after=position(keyboard);
      assert.deepEqual(position(touch),after,id);
      assert.deepEqual(after.map((v,i)=>Math.sign(v-before[i])),[x,y]);
    }
  }
});

test('four individual devices reproduce the reference simulation on every shared field',()=>{
  const game=require('../src/game.js'),{Hub}=require('../src/input.js');
  const {PeerRound,COUNTDOWN,frame}=require('../src/round.js');
  const fields=game.catalog.filter(g=>g.bounds);
  assert.equal(fields.length,11);
  const directions=[[80,60],[100,0],[60,-80],null,[-80,60],[-50,-30],[0,75],null];
  for(const g of fields) {
    const {host,seats:[,b,c,d]}=table(4);
    host.post({type:'configure',count:3,difficulty:1,game:g.id});
    launch(host,[b,c,d]);
    const peer=new PeerRound(host.state,356);
    const local=game.create(g.id,{humans:4,seed:356});
    const devices=Array.from({length:4},()=>new Hub());
    for(let i=0;i<COUNTDOWN;i++) peer.advance(0);
    for(let n=0;!local.done && n<5400;n++) {
      const now=n*1000/game.FPS;
      if(n%17===0) {
        for(let seat=0;seat<4;seat++) {
          const phase=n/17+seat*2;
          const hub=devices[seat];
          hub.tilt(directions[phase%directions.length]);
          hub.set('primary',phase%5<3?game.ACTION:0);
          hub.set('trick',g.prank && phase%11===4?game.TRICK:0);
        }
      }
      const controls=devices.map(hub=>hub.scan(false,g.steer));
      if(n%17===0) controls.forEach((cmd,i)=>peer.input(i,{type:'input',run:host.state.run,...cmd},now));
      game.step(local,controls);
      peer.advance(now);
      if(local.done || n%120===0) assert.deepEqual(frame(peer.round),frame(local),g.id+' at tick '+n);
    }
    assert.equal(peer.stage,'result',g.id);
  }
});
