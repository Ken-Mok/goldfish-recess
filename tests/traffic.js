// Playwright injects this before the game creates any sockets. Retain only
// aggregate counts and numeric frame sizes, never packets or connection data.
function trafficMeter(win,catalog) {
  const routes=['wsIn','wsOut','rtcIn','rtcOut'];
  const buckets=new Map();
  function start(id) {
    const bucket={ms:0};
    for(const key of routes) bucket[key]={messages:0,bytes:0,sizes:[]};
    buckets.set(id,bucket);
    return bucket;
  }
  let active=null,current=start('setup');
  function playing(on) {
    if(on && active===null) active=win.performance.now();
    if(!on && active!==null) {
      current.ms+=win.performance.now()-active;
      active=null;
    }
  }
  function summary(items) {
    const activeSeconds=items.reduce((sum,b)=>sum+b.ms,0)/1000;
    const result={activeSeconds};
    for(const key of routes) {
      const sizes=items.flatMap(b=>b[key].sizes).sort((a,b)=>a-b);
      const frames=sizes.length,frameBytes=sizes.reduce((sum,n)=>sum+n,0);
      result[key]={
        messages:items.reduce((sum,b)=>sum+b[key].messages,0),
        bytes:items.reduce((sum,b)=>sum+b[key].bytes,0),
        frames,frameBytes,meanFrameBytes:frames?frameBytes/frames:0,
        p95FrameBytes:sizes[Math.ceil(frames*.95)-1]??0,
        fps:activeSeconds?frames/activeSeconds:0
      };
    }
    return result;
  }
  win.trafficReport=()=>({
    games:Object.fromEntries(Array.from(buckets,([id,b])=>[id,summary([b])])),
    totals:summary(Array.from(buckets.values()))
  });
  return (route,packet,bytes)=>{
    // The brief identifies a game before any player can press Ready.
    // Repeated room snapshots and three sends of one board share one clock.
    if(route==='wsIn' && packet.type==='room') {
      if(packet.stage==='brief' && !buckets.has(packet.game) &&
          catalog().some(g=>g.id===packet.game)) current=start(packet.game);
      if(packet.stage==='play') playing(true);
      if(packet.stage==='result') playing(false);
      if(packet.stage==='final' && !buckets.has('final')) current=start('final');
    }
    if(packet.type==='board') playing(!packet.countdown && !packet.paused);
    const bucket=current[route];
    bucket.messages++;
    bucket.bytes+=bytes;
    if(packet.type==='frame') bucket.sizes.push(bytes);
  };
}

function installTraffic(win,detailed=false,catalog=()=>Recess.catalog) {
  const totals=win.wireTotals={wsIn:{},wsOut:{},rtc:{},bytes:0,directBytes:0};
  const record=detailed?trafficMeter(win,catalog):null;
  const encoder=new TextEncoder();
  function measure(route,raw) {
    const packet=JSON.parse(raw),bytes=encoder.encode(raw).length;
    if(route!=='rtcIn') {
      const counts=totals[route==='rtcOut'?'rtc':route];
      counts[packet.type]=(counts[packet.type]||0)+1;
      totals[route==='rtcOut'?'directBytes':'bytes']+=bytes;
    }
    record?.(route,packet,bytes);
  }
  win.WebSocket=class extends win.WebSocket {
    constructor(...args) {
      super(...args);
      this.addEventListener('message',e=>measure('wsIn',e.data));
    }
    send(raw) {super.send(raw);measure('wsOut',raw);}
  };
  if(!win.RTCDataChannel) return;
  const send=win.RTCDataChannel.prototype.send;
  win.RTCDataChannel.prototype.send=function(raw) {
    win.lastGameChannel=this;
    send.call(this,raw);
    measure('rtcOut',raw);
  };
  if(!detailed || !win.RTCPeerConnection) return;
  const seen=new WeakSet();
  function watch(channel) {
    if(!seen.has(channel)) {
      seen.add(channel);
      channel.addEventListener('message',e=>measure('rtcIn',e.data));
    }
    return channel;
  }
  win.RTCPeerConnection=class extends win.RTCPeerConnection {
    constructor(...args) {
      super(...args);
      this.addEventListener('datachannel',e=>watch(e.channel));
    }
    createDataChannel(...args) {return watch(super.createDataChannel(...args));}
  };
}

if(typeof module!=='undefined') module.exports={installTraffic};
