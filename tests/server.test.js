const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {WebSocket}=require('ws');
const {makeServer}=require('../server/main.js');

async function serve(t,options={}) {
  const instance=makeServer({page:'<html><body><script>void 0</script></body></html>',autoTick:false,...options});
  const {server}=instance;
  const ready=once(server,'listening');
  server.listen(0,'127.0.0.1');
  await ready;
  t.after(()=>instance.close());
  const origin='http://127.0.0.1:'+server.address().port;
  return {...instance,origin,ws:origin.replace('http','ws')+'/api/socket'};
}
const send=(ws,packet)=>ws.send(JSON.stringify(packet));
function until(ws,kind) {
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>{ws.off('message',receive);reject(new Error('Missing '+kind));},2500);
    function receive(data) {
      const m=JSON.parse(data.toString());
      if(m.type!==kind) return;
      clearTimeout(timeout);ws.off('message',receive);
      resolve(m);
    }
    ws.on('message',receive);
  });
}

test('only the game and health routes are public, and HTML uses a script hash',async t=>{
  const {origin}=await serve(t);
  const result=await fetch(origin+'/');
  assert.equal(result.status,200);
  assert.match(result.headers.get('content-security-policy'),/script-src 'sha256-/);
  assert.deepEqual(await (await fetch(origin+'/api/socket')).json(),{ok:true,games:15,seats:4});
  assert.equal((await fetch(origin+'/server/main.js')).status,404);
  assert.equal((await fetch(origin+'/.env')).status,404);
  assert.equal((await fetch(origin+'/',{method:'POST'})).status,405);
});
test('upgrades require a matching origin and socket endpoint',async t=>{
  const {origin,ws}=await serve(t);
  for(const [url,options] of [[ws,{}],[ws,{origin:'http://example.com'}],[ws+'-other',{origin}]]) {
    const socket=new WebSocket(url,options);
    await assert.rejects(once(socket,'open'),/403/);
  }
  const valid=new WebSocket(ws,{origin});
  await once(valid,'open');
  const response=until(valid,'welcome');
  send(valid,{type:'create'});
  assert.equal((await response).seat,0);
  valid.close();
});
test('malformed, binary and oversized messages end the individual connection',async t=>{
  const {origin,ws}=await serve(t);
  for(const [body,code] of [['{',1007],[Buffer.from('hello'),1008],['x'.repeat(1200),1009]]) {
    const socket=new WebSocket(ws,{origin});
    await once(socket,'open');
    const closed=once(socket,'close');
    socket.send(body);
    assert.equal((await closed)[0],code);
  }
});
test('four real WebSockets join a room and a seat resumes on the same board',async t=>{
  const {origin,ws,lobby}=await serve(t);
  const sockets=Array.from({length:5},()=>new WebSocket(ws,{origin}));
  await Promise.all(sockets.map(socket=>once(socket,'open')));
  const join=async (i,request,type='welcome')=>{
    const response=until(sockets[i],type);
    send(sockets[i],request);
    return response;
  };
  const {code}=await join(0,{type:'create'});
  const joined=await Promise.all([1,2,3].map(i=>join(i,{type:'join',code})));
  assert.deepEqual(joined.map(j=>j.seat).sort(),[1,2,3]);
  assert.equal((await join(4,{type:'join',code},'error')).code,'full');
  const replaced=once(sockets[2],'close');
  const again=await join(4,{type:'resume',code,token:joined[1].token});
  assert.equal(again.seat,joined[1].seat);
  assert.equal((await replaced)[0],4001);
  assert.equal(lobby.rooms.get(code).online(),4);
  for(const s of sockets) if(s.readyState===WebSocket.OPEN) {send(s,{type:'leave'});s.close();}
});

test('the WebSocket endpoint carries a large data-channel offer only in a direct room',async t=>{
  const {origin,ws}=await serve(t);
  const host=new WebSocket(ws,{origin}),guest=new WebSocket(ws,{origin});
  await Promise.all([host,guest].map(s=>once(s,'open')));
  const welcome=until(host,'welcome');
  send(host,{type:'create',mode:'webrtc'});
  const {code}=await welcome;
  const state=until(guest,'room');
  send(guest,{type:'join',code});
  const {peers}=await state;
  const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'+'a=example:abc\r\n'.repeat(105);
  const outcome=Promise.race([until(guest,'signal'),once(host,'close').then(([status])=>status)]);
  send(host,{type:'signal',kind:'offer',to:1,peer:peers[1],id:'01234567',sdp});
  const reply=await outcome;
  assert.equal(reply?.type,'signal',String(reply));
  assert.equal(reply.sdp,sdp);
  const rejected=once(guest,'close');
  send(guest,{type:'input',notes:sdp});
  assert.equal((await rejected)[0],1009);
});
