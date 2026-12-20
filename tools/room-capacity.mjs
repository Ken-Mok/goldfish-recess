import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import Game from '../src/game.js';
import Server from '../server/main.js';

const {values,positionals}=parseArgs({
  allowPositionals:true,
  options:{regional:{type:'boolean'},'stall-ms':{type:'string',default:'0'}}
});
const [mode,count]=positionals, rooms=Number(count), stall=Number(values['stall-ms']);
assert(positionals.length===2 && Number.isInteger(rooms) &&
  (mode==='idle'?rooms===0:['server','direct'].includes(mode) && rooms>=1 && rooms<=48) &&
  Number.isInteger(stall) && stall>=0 && stall<=400,
  'Usage: node tools/room-capacity.mjs idle 0 | server N | direct N [--regional] [--stall-ms=350]');

const {FPS,SEATS,LEFT,RIGHT,UP,DOWN,ACTION}=Game;
const period=1000/FPS;
const games=['shells','balloons','flight','math'];
const directions=[RIGHT,DOWN,LEFT,UP];
const clockGaps=[];
const rssMiB=()=>process.memoryUsage.rss()/1024**2;
const baselineRss=rssMiB();
const checkpoints=new Map();
let cacheReads=0,cacheWrites=0;
const cache={
  async get(key) {cacheReads++;return checkpoints.get(key);},
  async set(key,value) {cacheWrites++;checkpoints.set(key,value);}
};

let collecting=false,lastClock=0;
function openWorker() {
  // Observe starts of the real clock callback. Restore the timer API before
  // any callbacks run so input, cache and housekeeping timers are untouched.
  const schedule=globalThis.setInterval;
  let observed=0;
  globalThis.setInterval=(callback,ms,...args)=>{
    if(ms!==period) return schedule(callback,ms,...args);
    observed++;
    return schedule(()=>{
      const now=performance.now();
      if(collecting) clockGaps.push(now-lastClock);
      lastClock=now;
      callback(...args);
    },ms);
  };
  let app;
  try {
    app=Server.makeServer({page:'',cacheForRequest:values.regional?()=>cache:undefined});
  } finally {
    globalThis.setInterval=schedule;
  }
  assert.equal(observed,1,'The server clock was not observed exactly once');
  return app;
}

const app=openWorker();
const send=(peer,type,fields)=>app.lobby.message(peer,{type,...fields});

function makeMatch(index) {
  const game=games[index%games.length];
  const started=Promise.withResolvers(), finished=Promise.withResolvers();
  let start,finish;
  const seats=Array.from({length:SEATS},(_,i)=>({
    cache,frames:0,frameBytes:0,signals:0,inputs:0,
    send(data) {
      if(data.startsWith('{"type":"frame",')) {
        this.frames++;this.frameBytes+=Buffer.byteLength(data);
      } else if(data.startsWith('{"type":"signal",')) this.signals++;
      else if(i===0 && data.startsWith('{"type":"room",')) {
        const {stage}=JSON.parse(data);
        if(stage==='play' && start===undefined) {
          start=performance.now();started.resolve();
        } else if(stage==='result' && finish===undefined) {
          finish=performance.now();finished.resolve();
        }
      }
    }
  }));
  const [host,...guests]=seats;
  send(host,'create',{mode:mode==='direct'?'webrtc':'server'});
  assert(host.room,'The lobby refused the room');
  const room=host.room;
  guests.forEach(guest=>send(guest,'join',{code:room.code}));
  seats.forEach((peer,i)=>assert.equal(peer.seat,i));
  if(mode==='direct') {
    const sdp='v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n';
    for(const guest of guests) {
      const id='0000000'+guest.seat;
      const guestRoute={to:guest.seat,peer:room.slots[guest.seat].peer};
      const hostRoute={to:host.seat,peer:room.slots[host.seat].peer};
      send(host,'signal',{...guestRoute,id,kind:'offer',sdp});
      send(guest,'signal',{...hostRoute,id,kind:'answer',sdp});
      send(host,'signal',{...guestRoute,id,kind:'ice',candidate:'candidate:fixture'});
      send(guest,'signal',{...hostRoute,id,kind:'ice',candidate:'candidate:fixture'});
      send(host,'wire',{...guestRoute,state:'ready'});
    }
    assert.equal(host.signals,2*guests.length);
    assert(guests.every(peer=>peer.signals===2));
  }
  send(host,'configure',{count:3,difficulty:1,game});
  send(host,'start');
  assert.equal(room.stage,'brief');
  seats.forEach(peer=>send(peer,'ready',{run:room.run}));
  assert.equal(room.stage,mode==='direct'?'direct':'countdown');
  return {
    room,seats,started:started.promise,finished:finished.promise,
    roundTiming() {
      const {tick,game}=room.round;
      assert.equal(tick,Math.round(game.seconds*FPS));
      const wall=finish-start,simulated=tick*period;
      return {game:game.id,wallMs:wall,simulatedMs:simulated,driftMs:wall-simulated};
    }
  };
}

function feed({room,seats},cycle) {
  if(room.stage!=='play') return;
  const {keys,steer}=room.round.game;
  for(const [i,seat] of seats.entries()) {
    const direction=directions[(Math.floor(cycle/5)+i)%directions.length];
    const held=direction&keys;
    const pressed=cycle%9===i?ACTION&keys:0;
    const stick=steer && held?[held===LEFT?-100:held===RIGHT?100:0,held===UP?-100:held===DOWN?100:0]:undefined;
    send(seat,'input',{run:room.run,held,pressed,stick});
    if(!seat.inputs) assert.equal(room.slots[i].held,held);
    seat.inputs++;
  }
}

const setupAt=performance.now();
let feeder,waitTimer,stallTimer,deadline;
const wait=ms=>new Promise(resolve=>{waitTimer=setTimeout(resolve,ms);});
const meanCPU=(usage,ms)=>(usage.user+usage.system)/(ms*1000)*100;
const round3=value=>Number(value.toFixed(3));

async function measure() {
  const matches=Array.from({length:rooms},(_,i)=>makeMatch(i));
  const peers=matches.flatMap(match=>match.seats);
  const setupMs=performance.now()-setupAt;
  let cycle=0,peakRss=rssMiB();
  feeder=setInterval(()=>{
    if(collecting) peakRss=Math.max(peakRss,rssMiB());
    for(const match of matches) feed(match,cycle);
    cycle++;
  },100);
  if(mode==='server') await Promise.all(matches.map(match=>match.started));
  else await wait(2000);

  const began=performance.now(),cpuStart=process.cpuUsage();
  const reads=cacheReads,writes=cacheWrites;
  collecting=true;
  if(stall) stallTimer=setTimeout(()=>{
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,stall);
  },600);
  if(mode==='server') await Promise.race(matches.map(match=>match.finished));
  else await wait(30000);
  const elapsed=performance.now()-began,cpu=process.cpuUsage(cpuStart);
  collecting=false;
  const peak=Math.max(peakRss,rssMiB());
  const cacheOps={reads:cacheReads-reads,writes:cacheWrites-writes};

  if(mode==='server') await Promise.all(matches.map(match=>match.finished));
  if(mode==='direct') for(const {room,seats:[host]} of matches) {
    assert.equal(room.round,null);
    send(host,'finish',{run:room.run,scores:[3,2,1,0],assisted:[false,false,false,false]});
    assert.deepEqual(room.stars,[4,3,2,1]);
  }
  const frames=peers.reduce((n,p)=>n+p.frames,0);
  const frameBytes=peers.reduce((n,p)=>n+p.frameBytes,0);
  const inputs=peers.reduce((n,p)=>n+p.inputs,0);
  if(mode==='server') assert(peers.every(p=>p.frames>0 && p.inputs>0),'All seats must receive frames and send input');
  else assert.equal(frames,0,'Direct and idle workers should not publish live boards');
  assert(clockGaps.length>0,'No clock callbacks measured');
  const gaps=clockGaps.sort((a,b)=>a-b);
  const p99=gaps[Math.ceil(gaps.length*.99)-1];
  const capped=gaps.filter(ms=>ms>180);
  if(stall>180) assert(capped.length,'The induced pause should exceed the catch-up cap');
  return {
    mode,rooms,scope:values.regional?'regional-memory-owner':'local',stallMs:stall,setupMs,setupSignals:peers.reduce((n,p)=>n+p.signals,0),
    elapsedMs:elapsed,cpuCorePercent:meanCPU(cpu,elapsed),rssMiB:{baseline:baselineRss,peak},
    callback:{samples:gaps.length,p99GapMs:p99,maxGapMs:gaps.at(-1),maxDelayMs:Math.max(0,gaps.at(-1)-period),
      capped:capped.length,discardedMs:capped.reduce((sum,gap)=>sum+gap-180,0)},
    cacheOps,frames,frameBytes,inputs,rounds:mode==='server'?matches.map(match=>match.roundTiming()):[]
  };
}

try {
  const safetyStop=new Promise((_,reject)=>{
    deadline=setTimeout(()=>reject(new Error('Trial did not finish within 70 seconds')),70000);
  });
  const result=await Promise.race([measure(),safetyStop]);
  console.log(JSON.stringify(result,(_,value)=>typeof value==='number'?round3(value):value));
} finally {
  clearInterval(feeder);clearTimeout(waitTimer);clearTimeout(stallTimer);clearTimeout(deadline);
  await app.close();
}
