const test=require('node:test');
const assert=require('node:assert/strict');
const {setImmediate:flush,setTimeout:wait}=require('node:timers/promises');
const {RegionalLobby}=require('../server/regional.js');

function cluster() {
  let clock=100_000;
  const now=()=>clock,store=new Map();
  const cache={
    async get(k) {const item=store.get(k);return item?.expires>now()?structuredClone(item.value):null;},
    async set(k,value,{ttl}) {store.set(k,{value:structuredClone(value),expires:clock+ttl*1000});}
  };
  const worker=()=>new RegionalLobby({now});
  const peer=()=>({
    cache,errors:[],closed:[],creds:[],frames:0,
    send(raw) {
      const p=JSON.parse(raw);
      if(p.type==='welcome') this.creds.push(p);
      else if(p.type==='error') this.errors.push(p.code);
      else if(p.type==='frame') {this.frames++;this.board=p.round;}
      else if(p.type==='signal') this.signal=p;
      else if(p.type==='room') this.state=p;
    },
    close(code) {this.closed.push(code);}
  });
  const advance=async (ms,...workers)=>{
    for(let i=0;i<ms/16.67;i++) {
      clock+=1000/60;
      for(const w of workers) w.step();
      await flush();
    }
  };
  return {worker,peer,advance,cache,now};
}

test('multiple workers forward inputs to one game, skip stale frames and relay the same results',async()=>{
  const {worker,peer,advance}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  a.message(host,{type:'create'});
  const {code}=host.creds[0];
  b.message(guest,{type:'join',code});
  await advance(1250,a,b);
  assert.equal(guest.creds.length,1);
  assert.equal(guest.creds[0].seat,1);
  assert.equal(b.rooms.size,0);
  assert.equal(a.rooms.get(code).online(),2);
  a.message(host,{type:'configure',count:5,difficulty:1,game:'dragon'});
  a.message(host,{type:'start'});
  await advance(500,a,b);
  assert.equal(guest.state.stage,'brief');
  a.message(host,{type:'ready',run:1});
  b.message(guest,{type:'ready',run:1});
  await advance(2900,a,b);
  assert.equal(guest.state.stage,'play');
  a.rooms.get(code).round.objects=[];
  a.rooms.get(code).round.next=99; // Test exactly-once strokes without random currents.
  b.message(guest,{type:'input',run:1,held:1,pressed:1});
  b.message(guest,{type:'input',run:1,held:0,pressed:0});
  await advance(600,a,b);
  assert.ok(guest.frames>3);
  assert.equal(host.board.players[1].score,1);
  assert.equal(guest.board.players[1].score,1);
  b.message(guest,{type:'input',run:1,held:2,pressed:2});
  await advance(27000,a,b);
  assert.equal(guest.state.stage,'result');
  assert.deepEqual(guest.state.scores,host.state.scores);
  assert.equal(guest.state.scores[1],2);
  assert.deepEqual(guest.closed,[]);
  assert.deepEqual(guest.errors,[]);
  a.message(host,{type:'next',run:1});
  await advance(500,a,b);
  assert.equal(guest.state.stage,'final');
  b.message(guest,{type:'leave'});
  b.drop(guest);
  await advance(500,a,b);
  assert.equal(host.state.members[1],'cpu');
  assert.equal(a.visitors.size,0);
  assert.equal(b.links.size,0);
});

test('a regional relay preserves important chalkboard frames under socket backpressure',async()=>{
  for(const game of ['memory','math']) {
    const {worker,peer,advance}=cluster();
    const a=worker(),b=worker(),host=peer(),guest=peer();
    const delivered=[],send=guest.send.bind(guest);
    let dropped=0;
    guest.send=(raw,optional)=>{
      if(optional) {dropped++;return;}
      const packet=JSON.parse(raw);
      if(packet.type==='frame') delivered.push(packet.round);
      send(raw);
    };
    a.message(host,{type:'create'});
    const {code}=host.creds[0];
    b.message(guest,{type:'join',code});
    await advance(1250,a,b);
    a.message(host,{type:'configure',count:3,difficulty:0,game});
    a.message(host,{type:'start'});
    await advance(500,a,b);
    a.message(host,{type:'ready',run:1});
    b.message(guest,{type:'ready',run:1});
    await advance(2900,a,b);
    const round=a.rooms.get(code).round;
    if(game==='math') a.message(host,{type:'input',run:1,held:0,pressed:round.answer});
    await advance(5400,a,b);
    assert.ok(dropped>0);
    const reveal=delivered.find(s=>s.index===0 && s.phase==='reveal');
    assert.ok(reveal);
    if(game==='memory') {
      const notes=delivered.flatMap(s=>s.signals.filter(e=>e.type==='note').map(e=>e.pitch));
      assert.deepEqual(notes,reveal.patterns[1]);
      assert.deepEqual(delivered.filter(s=>s.phase==='show').map(s=>s.display),[0,-1,1,-1,2,-1]);
      assert.ok(delivered.some(s=>s.signals.some(e=>e.type==='green')));
    } else {
      assert.equal(delivered[0].players[0].answer,true);
      assert.equal(reveal.players[0].score,2);
      assert.ok(delivered.some(s=>s.tick===192 && s.index===1 && s.phase==='play'));
    }
  }
});

test('a restored WebRTC coordinator can settle the live host result after a guest comes back first',async()=>{
  const {worker,peer,advance,cache}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  a.message(host,{type:'create',mode:'webrtc'});
  const {code}=host.creds[0];
  a.message(guest,{type:'join',code});
  const {peers}=host.state;
  a.message(host,{type:'wire',state:'ready',to:1,peer:peers[1]});
  a.message(host,{type:'start'});
  for(const p of [host,guest]) a.message(p,{type:'ready',run:1});
  await advance(2700,a);
  assert.equal((await cache.get('room-'+code)).room.stage,'direct');
  await advance(7400);
  const resume=old=>{
    const next=peer();
    b.message(next,{type:'resume',code,token:old.creds[0].handoffKey,renew:true});
    return next;
  };
  const second=resume(guest);
  await wait(590);
  assert.equal(second.state.host,0);
  assert.deepEqual(second.state.peers,peers);
  const first=resume(host);
  assert.equal(first.state.stage,'direct');
  assert.equal(first.state.run,1);
  const scores=[3,6,0,2];
  const result={type:'finish',run:1,scores,assisted:[false,false,true,true]};
  b.message(first,result);
  b.message(first,result);
  assert.equal(second.state.stage,'result');
  assert.deepEqual(second.state.stars,[3,4,1,2]);
  assert.deepEqual(second.state.scores,scores);
  assert.equal(first.frames+second.frames,0);
});

test('cross-worker direct rooms exchange signaling and results without relaying live play',async()=>{
  const {worker,peer,advance,cache}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  a.message(host,{type:'create',mode:'webrtc'});
  const {code}=host.creds[0];
  b.message(guest,{type:'join',code});
  await advance(1250,a,b);
  assert.equal(guest.room.mode,'webrtc');
  const [x,y]=guest.state.peers;
  const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
  const id='ab1023fe';
  a.message(host,{type:'signal',kind:'offer',sdp,id,to:1,peer:y});
  await advance(360,a,b);
  assert.equal(guest.signal.kind,'offer');
  b.message(guest,{type:'signal',kind:'answer',sdp,id,to:0,peer:x});
  await advance(360,a,b);
  assert.equal(host.signal.kind,'answer');
  a.message(host,{type:'wire',to:1,peer:y,state:'ready'});
  a.message(host,{type:'configure',count:5,difficulty:1,game:'dragon'});
  a.message(host,{type:'start'});
  a.message(host,{type:'ready',run:1});
  b.message(guest,{type:'ready',run:1});
  await advance(840,a,b);
  assert.equal(guest.state.stage,'direct');
  const get=cache.get;
  let reads=0;
  cache.get=async key=>{
    if(/^(up|down)-/.test(key)) reads++;
    return get(key);
  };
  await advance(12000,a,b);
  assert.equal(guest.frames+host.frames,0);
  assert.equal((await get('room-'+code)).room.round,null);
  assert.deepEqual(guest.closed,[]);
  assert.ok(reads<60,reads+' mailbox reads during 12 seconds of direct play');
  a.message(host,{type:'finish',run:1,scores:[2,3,0,0],assisted:[false,false,true,true]});
  await advance(820,a,b);
  assert.equal(guest.state.stage,'result');
  assert.deepEqual(guest.state.stars,host.state.stars);
  a.message(host,{type:'next',run:1});
  a.message(host,{type:'lobby'});
  a.message(host,{type:'use-server'});
  await advance(820,a,b);
  assert.equal(guest.room.mode,'server');
  assert.equal(guest.state.mode,'server');
});

test('a remote seat keeps receiving frames when the original host request expires',async()=>{
  const {worker,peer,advance,cache}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  let expired=false,staleReads=0;
  const oldCache={
    async get(key) {
      if(expired) {staleReads++;throw new Error('Old request ended');}
      return cache.get(key);
    },
    async set(...args) {
      if(expired) {staleReads++;throw new Error('Old request ended');}
      return cache.set(...args);
    }
  };
  host.cache=oldCache;
  a.message(host,{type:'create'});
  const {code,handoffKey}=host.creds[0];
  b.message(guest,{type:'join',code});
  await advance(1250,a,b);
  assert.equal(guest.creds[0].seat,1);
  const replacement=peer();
  a.message(replacement,{type:'resume',code,renew:true,token:handoffKey});
  a.drop(host);
  expired=true;
  // A failed resume must not replace the working cache context.
  const stale=peer();
  stale.cache=oldCache;
  a.message(stale,{type:'resume',code,token:'x'.repeat(32)});
  assert.deepEqual(stale.errors,['expired']);
  a.message(replacement,{type:'configure',game:'dragon',count:3,difficulty:1});
  a.message(replacement,{type:'start'});
  a.message(replacement,{type:'ready',run:1});
  await advance(450,a,b);
  assert.equal(guest.state.stage,'brief');
  b.message(guest,{type:'ready',run:1});
  await advance(300,a,b);
  const round=a.rooms.get(code).round;
  assert.equal(round.tick,0);
  // Keep rocks and currents out of the input and score relay check.
  round.next=round.game.seconds;
  await advance(10200,a,b);
  assert.equal(staleReads,0);
  assert.deepEqual(guest.closed,[]);
  assert.equal(guest.state.stage,'play');
  assert.ok(guest.frames>80);
  b.message(guest,{type:'input',run:1,pressed:1,held:1});
  await advance(350,a,b);
  assert.equal(replacement.board.players[1].score,1);
  assert.equal(guest.board.players[1].score,1);
});

test('a lost worker restores a live room from a regional checkpoint and rejects the previous token',async()=>{
  const {worker,peer,advance,cache}=cluster();
  const a=worker(),b=worker(),first=peer(),second=peer();
  a.message(first,{type:'create'});
  const {code,token}=first.creds[0];
  a.message(second,{type:'join',code});
  a.message(first,{type:'configure',game:'dragon',difficulty:1,count:5});
  a.message(first,{type:'start'});
  for(const p of [first,second]) a.message(p,{type:'ready',run:1});
  await advance(2600,a);
  a.message(first,{type:'input',run:1,held:1,pressed:1});
  await advance(2350,a);
  const saved=await cache.get('room-'+code);
  assert.equal(saved.room.round.players[0].score,1);
  await advance(7100);
  const returning=peer();
  b.message(returning,{type:'resume',code,token});
  await wait(310);
  assert.equal(returning.state.stage,'play');
  assert.equal(returning.state.round.tick,saved.room.round.tick);
  assert.equal(returning.state.round.players[0].score,1);
  assert.equal(returning.creds[0].seat,0);
  assert.notEqual(returning.creds[0].token,token);
  const bad=peer();
  b.message(bad,{type:'resume',code,token});
  assert.deepEqual(bad.errors,['expired']);
  await advance(120,a,b);
  assert.equal(a.rooms.has(code),false);
  assert.deepEqual(first.closed,[1012]);
  assert.equal(b.rooms.get(code).online(),1);
});

test('a missing, expired or incorrectly authenticated room cannot be reconstructed by its code',async()=>{
  const {worker,peer,advance}=cluster();
  const a=worker(),b=worker(),first=peer();
  a.message(first,{type:'create'});
  const {code,token}=first.creds[0];
  await advance(6800);
  const stranger=peer();
  b.message(stranger,{type:'resume',code,token:'X'.repeat(32)});
  await flush();
  assert.deepEqual(stranger.errors,['expired']);
  assert.equal(b.rooms.size,0);
  await advance(60000);
  const expired=peer();
  b.message(expired,{type:'resume',code,token});
  await wait(260);
  assert.deepEqual(expired.errors,['missing']);
  assert.equal(b.rooms.size,0);
});

test('a renewal survives a worker change even if only the preceding checkpoint was saved',async()=>{
  const {worker,peer,advance}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  a.message(host,{type:'create'});
  const {code,handoffKey}=host.creds[0];
  a.message(guest,{type:'join',code});
  await advance(500,a);
  const request={type:'resume',code,token:handoffKey,renew:true};
  const replacing=peer();
  a.message(replacing,request);
  assert.equal(replacing.creds[0]?.seat,0);
  // Worker A disappears before the next checkpoint. B has the previous state.
  await advance(7500);
  const recovered=peer();
  b.message(recovered,request);
  await wait(320);
  assert.equal(recovered.creds[0]?.seat,0);
  assert.equal(recovered.creds[0].handoffKey,handoffKey);
  assert.deepEqual(recovered.errors,[]);
  assert.equal(b.rooms.get(code).online(),1);
  assert.equal(recovered.state.members[1],'away');
});

test('a relay can renew a ready guest and return the same seat to the original worker',async()=>{
  const {worker,peer,advance}=cluster();
  const a=worker(),b=worker(),host=peer(),guest=peer();
  a.message(host,{type:'create'});
  const {code}=host.creds[0];
  a.message(guest,{type:'join',code});
  a.message(host,{type:'configure',game:'dragon',count:3,difficulty:1});
  a.message(host,{type:'start'});
  a.message(guest,{type:'ready',run:1});
  await advance(500,a,b);
  const request={type:'resume',code,renew:true,token:guest.creds[0].handoffKey};
  const relay=peer();
  b.message(relay,request);
  await advance(1700,a,b);
  assert.equal(relay.creds.length,1);
  assert.equal(relay.creds[0].seat,1);
  assert.equal(relay.state.ready[1],true);
  assert.equal(host.state.ready[1],true);
  assert.equal(host.state.host,0);
  assert.deepEqual(guest.closed,[1012]);
  a.message(host,{type:'ready',run:1});
  await advance(2750,a,b);
  assert.equal(relay.state.stage,'play');
  b.message(relay,{type:'input',run:1,held:1,pressed:1});
  await advance(250,a,b);
  assert.equal(host.board.players[1].score,1);
  const direct=peer();
  a.message(direct,request);
  await advance(500,a,b);
  assert.deepEqual(relay.closed,[1012]);
  b.drop(relay);
  assert.equal(direct.creds[0].seat,1);
  assert.equal(direct.board.players[1].score,1);
  assert.equal(host.state.assisted[1],false);
  assert.equal(a.rooms.get(code).online(),2);
  assert.equal(a.visitors.size,0);
  assert.equal(b.links.size,0);
});
