const test=require('node:test');
const assert=require('node:assert/strict');

function browser(detail=true,rtc=true) {
  const {installTraffic}=require('./traffic.js');
  let time=0;
  class Socket extends EventTarget {
    send() {}
    receive(packet) {this.dispatchEvent(new MessageEvent('message',{data:JSON.stringify(packet)}));}
  }
  class Channel extends Socket {}
  class Peer extends EventTarget {
    createDataChannel() {return new Channel();}
    accept(channel) {this.dispatchEvent(Object.assign(new Event('datachannel'),{channel}));}
  }
  const win={WebSocket:Socket,
    Recess:{catalog:[{id:'math'},{id:'memory'}]},performance:{now:()=>time}};
  if(rtc) Object.assign(win,{RTCDataChannel:Channel,RTCPeerConnection:Peer});
  installTraffic(win,detail,()=>win.Recess.catalog);
  return {win,ws:new win.WebSocket(),peer:rtc && new win.RTCPeerConnection(),advance(ms) {time+=ms;}};
}

test('default browser checks retain only the existing counters and the most recent sending channel',()=>{
  const {win,peer,ws}=browser(false);
  const channel=peer.createDataChannel();
  const input=JSON.stringify({type:'input',held:2});
  const ping=JSON.stringify({type:'ping'});
  ws.send(ping);
  ws.receive({type:'pong'});
  channel.send(input);
  channel.receive({type:'frame'});
  assert.equal(win.trafficReport,undefined);
  assert.equal(win.lastGameChannel,channel);
  assert.deepEqual(win.wireTotals,{wsIn:{pong:1},wsOut:{ping:1},rtc:{input:1},
    bytes:Buffer.byteLength(ping)+Buffer.byteLength('{"type":"pong"}'),directBytes:Buffer.byteLength(input)});
});

test('a browser without WebRTC keeps both WebSocket directions and ignores unknown labels',()=>{
  const {win,ws}=browser(true,false);
  ws.send(JSON.stringify({type:'join',code:'private-room'}));
  ws.receive({type:'room',stage:'brief',game:'private-room'});
  const {games,totals}=win.trafficReport();
  assert.deepEqual(Object.keys(games),['setup']);
  assert.equal(totals.wsIn.messages,1);
  assert.equal(totals.wsOut.messages,1);
  assert.equal(totals.rtcIn.bytes+totals.rtcOut.bytes,0);
  assert.equal(win.RTCPeerConnection,undefined);
});

test('party traffic counts UTF-8 payloads by game, excludes setup from fps and exports only aggregates',()=>{
  const {win,ws,advance}=browser();
  const setup=JSON.stringify({type:'join',code:'private-room'});
  ws.send(setup);
  ws.receive({type:'welcome',token:'secret-key'});
  const state=stage=>ws.receive({type:'room',game:'math',stage});
  advance(500);state('brief');
  advance(500);state('countdown');
  advance(2000);state('play');
  const bytes=[];
  for(let i=1;i<=20;i++) {
    const packet={type:'frame',round:{id:'math',question:'點算？'.repeat(i)}};
    ws.receive(packet);
    bytes.push(Buffer.byteLength(JSON.stringify(packet)));
    advance(100);
    if(i===10) state('play'); // renewal in mid-round
  }
  state('result');advance(500);state('final');
  const report=win.trafficReport();
  const {games,totals}=report;
  assert.deepEqual(Object.keys(games),['setup','math','final']);
  assert.equal(games.setup.wsOut.bytes,Buffer.byteLength(setup));
  assert.equal(totals.rtcOut.bytes,0);
  assert.equal(games.final.wsIn.messages,1);
  assert.equal(games.math.activeSeconds,2);
  const route=games.math.wsIn;
  assert.equal(route.frames,20);
  assert.equal(route.fps,10);
  assert.equal(route.frameBytes,bytes.reduce((a,b)=>a+b));
  assert.equal(route.p95FrameBytes,bytes[18]);
  assert.equal(route.meanFrameBytes,route.frameBytes/20);
  assert.equal(totals.wsIn.messages,27);
  assert.equal(totals.wsIn.bytes+totals.wsOut.bytes,win.wireTotals.bytes);
  assert.doesNotMatch(JSON.stringify(report),/private-room|secret-key|點算/);
});

test('each RTC send and delivery counts once on both ends, including new channels and pauses',()=>{
  const host=browser(),guest=browser();
  const created=host.peer.createDataChannel();
  const received=new guest.win.RTCDataChannel();
  guest.peer.accept(received);guest.peer.accept(received);
  const send=packet=>{created.send(JSON.stringify(packet));received.receive(packet);};
  const both=fn=>[host,guest].forEach(fn);
  both(({ws})=>ws.receive({type:'room',stage:'brief',game:'memory'}));
  send({type:'board',countdown:0});
  both(({advance})=>advance(500));
  send({type:'frame',round:{tick:2}});
  send({type:'board',countdown:0,paused:true});
  both(({advance})=>advance(4000));
  send({type:'board',countdown:0});
  const input={type:'input',held:2};
  received.send(JSON.stringify(input));created.receive(input);
  both(({advance})=>advance(500));
  send({type:'frame',round:{tick:4}});
  both(({ws})=>ws.receive({type:'room',stage:'result'}));
  const a=host.win.trafficReport().games.memory,b=guest.win.trafficReport().games.memory;
  assert.equal(a.activeSeconds,1);
  assert.equal(a.rtcOut.fps,2);
  assert.equal(a.rtcOut.messages,5);
  assert.equal(b.rtcOut.messages,1);
  assert.deepEqual(a.rtcOut,b.rtcIn);
  assert.deepEqual(b.rtcOut,a.rtcIn);
  assert.equal(a.rtcOut.bytes,host.win.wireTotals.directBytes);
});
