const test=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {Duplex}=require('node:stream');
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
  assert.deepEqual(await (await fetch(origin+'/api/socket')).json(),{ok:true,games:18,seats:4});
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

// Drive the HTTP upgrade boundary in memory. Only the status line matters.
function upgrades(t,{vercel=false,keepOpen=false}={}) {
  const app=makeServer({vercel,page:'',autoTick:false});
  t.after(()=>app.close());
  return (peer,forwarded,other)=>{
    let status;
    const socket=new Duplex({
      read() {},
      write(data,encoding,done) {status=Number(data.toString('ascii',9,12));done();}
    });
    socket.remoteAddress=peer;
    const headers={host:'game.test',origin:vercel?'https://game.test':'http://game.test',
      upgrade:'websocket','sec-websocket-version':'13','sec-websocket-key':'dGhlIHNhbXBsZSBub25jZQ==',
      'x-vercel-forwarded-for':forwarded,'x-forwarded-for':other,'x-real-ip':other};
    app.server.emit('upgrade',{method:'GET',url:'/api/socket',headers},socket,Buffer.alloc(0));
    if(!keepOpen || status!==101) socket.destroy();
    return status;
  };
}

test('local upgrades count only the socket peer and group IPv4-mapped spellings',t=>{
  const open=upgrades(t);
  for(let i=0;i<90;i++) {
    const peer=i%2?'192.0.2.1':'::FFFF:c000:201';
    assert.equal(open(peer,'198.51.100.'+(i+1),'203.0.113.'+(i+1)),101);
  }
  assert.equal(open('::ffff:192.0.2.1'),403);
  assert.equal(open('192.0.2.2'),101);
});

test('Vercel upgrades share a minute across IPv6 spellings while other clients keep their own allowance',t=>{
  const open=upgrades(t,{vercel:true});
  let now=1000;
  t.mock.method(Date,'now',()=>now);
  for(let i=0;i<90;i++) {
    const address=i%2?'2001:db8::a':'2001:0DB8:0:0:0:0:0:000A';
    assert.equal(open('192.0.2.1',address,'198.51.100.'+(i+1)),101);
  }
  now+=59_999;
  assert.equal(open('192.0.2.2','2001:db8::a'),403);
  assert.equal(open('192.0.2.1','2001:db8::b'),101);
  now++;
  assert.equal(open('192.0.2.1','2001:db8::a'),101);
});

test('ambiguous or invalid Vercel addresses fall back to the socket and then a shared anonymous limit',t=>{
  const open=upgrades(t,{vercel:true});
  const bad=[undefined,'','invalid','192.0.2.8, 192.0.2.9','2001:db8::1%eth0','192.0.2.8:443',
    ['192.0.2.8','192.0.2.9'],'[2001:db8::1]','192.0.2.999'];
  for(let i=0;i<90;i++) {
    const value=bad[i%bad.length];
    assert.equal(open('192.0.2.1',value,'198.51.100.'+(i+1)),101);
    assert.equal(open(i%2?undefined:'unavailable',value),101);
  }
  for(const value of bad) assert.equal(open('192.0.2.1',value),403);
  assert.equal(open(undefined,undefined),403);
  assert.equal(open('192.0.2.2',undefined),101);
  assert.equal(open('192.0.2.1','192.0.2.8'),101);
});

test('the active socket cap covers all client buckets together',t=>{
  const open=upgrades(t,{vercel:true,keepOpen:true});
  for(let i=0;i<240;i++) assert.equal(open('192.0.2.1','198.51.100.'+(1+i%3)),101);
  assert.equal(open('192.0.2.1','198.51.100.4'),403);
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
