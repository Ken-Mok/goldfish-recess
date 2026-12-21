'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext,createContext}=require('node:vm');
const {Lobby}=require('../server/rooms.js');

const connection=readFileSync(require.resolve('../src/online.js'),'utf8');
const click=readFileSync(require.resolve('../src/app.js'),'utf8').match(/case 'next-room':(.*?)break;/)[1];

function result(t,{last=false}={}) {
  t.mock.timers.enable({apis:['Date','setTimeout','setInterval'],now:100_000});
  const lobby=new Lobby();
  const sockets=[];
  class Socket {
    static OPEN=1;
    static CLOSED=3;
    readyState=0;
    next=0;
    pongs=0;
    constructor() {sockets.push(this);}
    open() {
      this.readyState=Socket.OPEN;
      this.onopen();
    }
    close() {this.readyState=Socket.CLOSED;}
    disconnect() {
      this.close();
      this.onclose({code:1012});
    }
    send(raw) {
      const m=JSON.parse(raw);
      if(m.type==='next') this.next++;
      if(!this.retired && this.dropCommand!==m.type) lobby.message(this.peer,m);
    }
    receive(raw) {
      const m=JSON.parse(raw);
      if(m.type==='pong') this.pongs++;
      if(this.delay) this.queued.push(raw);
      else if(!(this.dropBrief && m.type==='room' && ['brief','final'].includes(m.stage))) this.onmessage({data:raw});
    }
    flush() {
      this.delay=false;
      for(const raw of this.queued.splice(0)) this.receive(raw);
    }
  }
  const env=createContext({
    URL,location:new URL('http://127.0.0.1/'),history:{replaceState(){}},window:{WebSocket:Socket},
    WebSocket:Socket,PeerLinks:{supported:()=>true},Date,setTimeout,clearTimeout,setInterval,clearInterval
  });
  const Connection=runInNewContext(connection+'\nOnline.Connection',env);
  const errors=[];
  const host=new Connection('',{room(){},count(){},frame(){},retry(){},end(){},error:code=>errors.push(code)},'server');
  env.net=host;
  function open(socket,delay=false) {
    socket.delay=delay;
    socket.queued=[];
    socket.peer={
      send:raw=>socket.receive(raw),
      close:()=>{socket.retired=true;}
    };
    socket.open();
    return socket;
  }
  host.connect();
  const old=open(host.socket);
  const room=old.peer.room;
  const guest={packets:0,send(){this.packets++;},close(){}};
  lobby.message(guest,{type:'join',code:room.code});
  room.games=last?['shells']:['shells','buns'];
  room.run=17;
  room.finish([4,3,2,1],Date.now());
  const stars=room.stars.slice();
  assert.equal(host.room.stage,'result');
  return {host,old,room,lobby,guest,stars,open,errors,sockets,
    click:()=>runInNewContext(click,env),
    tick(ms=2500){t.mock.timers.tick(ms);}
  };
}

test('one click survives a closed socket while renewal is pending',t=>{
  const f=result(t);
  f.host.connect(true);
  const pending=f.host.pending;
  f.old.disconnect();
  f.click();
  assert.equal(f.old.next,0);
  f.open(pending);
  assert.equal(f.host.room.stage,'result');
  f.tick();
  assert.equal(f.host.room.stage,'brief');
  assert.equal(f.room.run,18);
  assert.deepEqual(f.room.stars,f.stars);
  assert.equal(f.room.ready.some(Boolean),false);
  f.tick(10_000);
  assert.equal(pending.next,1);
});

test('one click survives a retired socket before replacement welcome',t=>{
  const f=result(t,{last:true});
  f.host.connect(true);
  const pending=f.open(f.host.pending,true);
  assert.ok(f.old.retired);
  f.click();
  assert.equal(f.old.next,1);
  pending.flush();
  f.tick();
  assert.equal(f.room.stage,'final');
  assert.equal(f.host.room.stage,'final');
  assert.equal(f.room.run,17);
  assert.deepEqual(f.room.stars,f.stars);
  f.tick(10_000);
  assert.equal(pending.next,1);
});

test('one click recovers a dropped Next on the same open socket even with pongs',t=>{
  const f=result(t);
  f.old.dropCommand='next';
  f.click();
  f.tick(7500);
  assert.ok(f.old.pongs);
  assert.equal(f.room.stage,'result');
  f.old.dropCommand=null;
  f.tick();
  assert.equal(f.host.socket,f.old);
  assert.equal(f.host.room.stage,'brief');
  assert.equal(f.room.run,18);
  f.tick();
  assert.equal(f.host.room.run,18);
  assert.deepEqual(f.room.stars,f.stars);
});

for(const last of [false,true]) test('a repeated Next recovers the lost '+(last?'final standings':'brief')+' privately',t=>{
  const f=result(t,{last});
  f.old.dropBrief=true;
  f.click();
  assert.equal(f.room.stage,last?'final':'brief');
  assert.equal(f.host.room.stage,'result');
  const broadcasts=f.guest.packets;
  const {revision,updated}=f.room;
  f.old.dropBrief=false;
  f.tick();
  assert.equal(f.host.room.stage,last?'final':'brief');
  assert.equal(f.room.run,last?17:18);
  assert.equal(f.guest.packets,broadcasts);
  assert.equal(f.room.revision,revision);
  assert.equal(f.room.updated,updated);
  assert.deepEqual(f.room.stars,f.stars);
});

test('an unacknowledged click is discarded after transfer and after leave',t=>{
  const f=result(t);
  f.host.connect(true);
  const pending=f.host.pending;
  f.old.disconnect();
  f.click();
  f.lobby.drop(f.old.peer);
  f.open(pending);
  assert.equal(f.host.room.host,1);
  f.tick(10_000);
  assert.equal(pending.next,0);
  assert.equal(f.room.stage,'result');
  f.host.leave();
  f.tick(10_000);
  assert.equal(f.sockets.length,2);
});

test('Next retries are bounded, even if the open socket continues to answer pings',t=>{
  const f=result(t);
  f.old.dropCommand='next';
  f.click();
  for(let i=0;i<18;i++) f.tick();
  const attempts=f.old.next;
  assert.ok(attempts>1 && attempts<20);
  f.old.dropCommand=null;
  f.tick(10_000);
  assert.equal(f.room.stage,'result');
  assert.equal(f.old.next,attempts);
  f.click();
  assert.equal(f.room.stage,'brief');
});

test('delayed duplicate replies settle the intent without advancing or readying twice',t=>{
  const f=result(t);
  f.old.delay=true;
  f.click();
  f.tick(7500);
  assert.ok(f.old.next>1);
  assert.equal(f.host.room.stage,'result');
  assert.equal(f.room.stage,'brief');
  f.old.flush();
  assert.equal(f.host.room.stage,'brief');
  const attempts=f.old.next;
  f.tick(7500);
  assert.equal(f.old.next,attempts);
  assert.equal(f.room.run,18);
  assert.equal(f.room.ready.some(Boolean),false);
  assert.deepEqual(f.room.stars,f.stars);
});

test('ending a seat clears its Next even if the original room is later reached',t=>{
  const f=result(t);
  f.old.dropCommand='next';
  f.click();
  f.old.close();
  f.old.onclose({code:4001});
  f.host.connect();
  const replacement=f.open(f.host.socket);
  assert.equal(f.host.room.stage,'result');
  f.tick(5000);
  assert.equal(replacement.next,0);
  assert.equal(f.room.run,17);
});

test('a stale Next snapshot keeps the next quiz sealed and leaves Ready alone',t=>{
  const f=result(t);
  f.room.games[1]='quizZh';
  f.click();
  f.host.send({type:'ready',run:18});
  f.lobby.message(f.guest,{type:'ready',run:18});
  assert.equal(f.room.stage,'countdown');
  const broadcasts=f.guest.packets;
  const ready=f.room.ready.slice();
  f.host.send({type:'next',run:17});
  assert.equal(f.host.room.stage,'countdown');
  assert.equal(f.host.room.run,18);
  assert.equal(f.host.room.round.quiz,null);
  assert.equal(f.host.room.round.signals.length,0);
  assert.deepEqual(Object.keys(f.host.room.round).sort(),['id','players','quiz','signals']);
  assert.deepEqual(f.room.ready,ready);
  assert.equal(f.guest.packets,broadcasts);
});
