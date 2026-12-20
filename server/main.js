'use strict';

const http = require('node:http');
const {isIP,SocketAddress} = require('node:net');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {WebSocketServer,WebSocket} = require('ws');
const {Lobby,FPS} = require('./rooms.js');
const {RegionalLobby} = require('./regional.js');
const {catalog,SEATS} = require('../src/game.js');

function clientIP(value) {
  if(typeof value!=='string' || value.includes('%')) return;
  const family=isIP(value);
  if(family===4) return value;
  if(family!==6) return;
  const ip=new SocketAddress({address:value,family:'ipv6'}).address;
  const mapped=ip.slice(7);
  return ip.startsWith('::ffff:') && isIP(mapped)===4?mapped:ip;
}

function makeServer({origin='',page,autoTick=true,vercel=false,cacheForRequest=null}={}) {
  const html=page??readFileSync(path.join(__dirname,'../dist/goldfish-recess.html'),'utf8');
  const hashes=Array.from(html.matchAll(/<script>([\s\S]*?)<\/script>/g),([,s])=>
    "'sha256-"+createHash('sha256').update(s).digest('base64')+"'");
  const site=origin?new URL(origin):null;
  const connect=site?site.origin.replace(/^http/,'ws'):"'self'";
  const headers={
    'Cache-Control':'no-store',
    'Content-Security-Policy':"default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; "+
      "script-src "+hashes.join(' ')+"; font-src data:; style-src 'unsafe-inline'; img-src data:; connect-src "+connect,
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'X-Robots-Tag':'noindex, nofollow','X-Frame-Options':'DENY',
    'Permissions-Policy':'camera=(), microphone=(), geolocation=()'
  };
  const server=http.createServer((req,res)=>{
    const end=(status,type,body,more={})=>{
      res.writeHead(status,{...headers,'Content-Type':type,...more});
      res.end(req.method==='HEAD'?'':body);
    };
    if(!['GET','HEAD'].includes(req.method)) return end(405,'text/plain','Method not allowed');
    const target=req.url.split('?')[0];
    if(site?.protocol==='https:' && req.headers['x-forwarded-proto']==='http')
      return end(308,'text/plain','Use HTTPS',{Location:site.origin+'/'});
    if(target==='/health' || target==='/api/socket') return end(200,'application/json',JSON.stringify({ok:true,games:catalog.length,seats:SEATS}));
    if(target==='/' || target==='/index.html') return end(200,'text/html; charset=utf-8',html);
    end(404,'text/plain','Not found');
  });
  const lobby=cacheForRequest?new RegionalLobby():new Lobby();
  // Session descriptions can span several kilobytes. Other messages keep
  // the original 1 KiB limit, including the initial room request.
  const sockets=new WebSocketServer({noServer:true,maxPayload:12*1024,perMessageDeflate:false});
  const limits=new Map(), peers=new Set();
  server.on('upgrade',(request,socket,head)=>{
    const reject=()=>socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    const expected=site?.origin || (vercel?'https://':'http://')+request.headers.host;
    if(request.url.split('?')[0]!=='/api/socket' || request.headers.origin!==expected || peers.size>=240) return reject();
    // Only the platform entry point delegates client identification. A
    // missing or ambiguous value must not create an arbitrary limit bucket.
    const forwarded=vercel && clientIP(request.headers['x-vercel-forwarded-for']);
    const address=forwarded || clientIP(socket.remoteAddress) || 'unknown';
    const now=Date.now();
    let bucket=limits.get(address);
    if(!bucket || now-bucket.since>=60_000) {
      bucket={since:now,attempts:0};
      limits.set(address,bucket);
    }
    if(++bucket.attempts>90) return reject();
    const cache=cacheForRequest?.();
    sockets.handleUpgrade(request,socket,head,ws=>sockets.emit('connection',ws,cache));
  });
  sockets.on('connection',(ws,cache)=>{
    const client={
      cache,
      alive:true,ws,connected:Date.now(),window:Date.now(),messages:0,joins:0,
      send(data,optional=false) {
        if(ws.readyState!==WebSocket.OPEN) return;
        if(ws.bufferedAmount>512*1024) return ws.terminate();
        if(optional && ws.bufferedAmount>32*1024) return;
        ws.send(data);
      },
      close(code,reason) {ws.close(code,reason);}
    };
    peers.add(client);
    ws.on('pong',()=>{client.alive=true;});
    ws.on('error',()=>ws.terminate());
    ws.on('close',()=>{peers.delete(client);lobby.drop(client);});
    ws.on('message',(data,binary)=>{
      if(ws.readyState!==WebSocket.OPEN) return;
      const now=Date.now();
      if(now-client.window>=1000) {client.window=now;client.messages=0;}
      if(binary || ++client.messages>100 || (!client.room && ++client.joins>10))
        return ws.close(1008,'Request limit');
      let m;
      try {m=JSON.parse(data.toString('utf8'));}
      catch {return ws.close(data.length>1024?1009:1007,'Invalid JSON');}
      if(data.length>1024 && (client.room?.mode!=='webrtc' || m?.type!=='signal' ||
         !['offer','answer'].includes(m.kind) || typeof m.sdp!=='string' || m.sdp.length>8192))
        return ws.close(1009,'Too large');
      lobby.message(client,m);
    });
  });
  const pulse=setInterval(()=>{
    const now=Date.now();
    for(const [address,limit] of limits) if(now-limit.since>60_000) limits.delete(address);
    for(const peer of peers) {
      if(!peer.alive || (!peer.room && now-peer.connected>12_000)) peer.ws.terminate();
      else if(peer.ws.readyState===WebSocket.OPEN) {peer.alive=false;peer.ws.ping();}
    }
  },15_000);
  const sweep=setInterval(()=>lobby.sweep(),1000);
  let last=performance.now(),credit=0;
  const clock=autoTick?setInterval(()=>{
    const now=performance.now();
    credit+=Math.min(180,now-last)*FPS/1000;last=now;
    while(credit>=1) {lobby.step();credit--;}
  },1000/FPS):null;
  function close() {
    clearInterval(clock);clearInterval(sweep);clearInterval(pulse);
    for(const peer of peers) peer.ws.terminate();
    sockets.close();
    return new Promise(resolve=>server.close(resolve));
  }
  return {server,lobby,close};
}

if(require.main===module) {
  const app=makeServer({origin:process.env.PUBLIC_ORIGIN});
  const port=Number(process.env.PORT||46734);
  const host=process.env.HOST||'127.0.0.1';
  app.server.listen(port,host,()=>console.log('Goldfish Recess listening on '+host+':'+port));
  for(const event of ['SIGINT','SIGTERM']) process.once(event,()=>app.close());
}
module.exports={makeServer};
