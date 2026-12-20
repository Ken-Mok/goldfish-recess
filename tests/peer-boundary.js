'use strict';
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

const source=readFileSync(require.resolve('../src/peers.js'),'utf8')+'\nPeerLinks.Links';
const offer={type:'signal',kind:'offer',id:'bac01234',sdp:'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\n'};
const settle=()=>new Promise(setImmediate);
const peerInfo=(host=0,peers=[1,2])=>({host,peers,links:peers.map((peer,i)=>!peer?null:i===host?'ready':'pending')});
const iceSignal=(from,peer,id,n)=>({from,peer,id,kind:'ice',candidate:'candidate:fixture-'+n});

class Channel {
  constructor(label='goldfish-v1',readyState='connecting') {
    this.label=label;
    this.readyState=readyState;
    this.sent=[];
    this.closes=0;
  }
  open() {this.readyState='open';this.onopen?.();}
  close() {this.closes++;this.readyState='closed';this.onclose?.();}
  send(data) {this.sent.push(data);}
  message(packet) {this.onmessage?.({data:JSON.stringify(packet)});}
}

function peerBoundary(t,seat,hooks={}) {
  const peers=[],sent=[],received=[],timers=new Set();
  let serial=0,now=0;
  class FakePeer {
    constructor() {
      this.remote=Promise.withResolvers();
      this.candidates=[];this.local=[];this.descriptions=[];
      this.connectionState=this.iceConnectionState='new';
      this.closes=0;
      peers.push(this);
    }
    createDataChannel(label,options) {
      this.channel=new Channel(label);
      this.ordered=options.ordered;
      return this.channel;
    }
    incoming(channel=new Channel()) {
      this.ondatachannel({channel});
      return channel;
    }
    createOffer() {return hooks.offer?.(this)??Promise.resolve({type:'offer',sdp:offer.sdp});}
    createAnswer() {return hooks.answer?.(this)??Promise.resolve({type:'answer',sdp:offer.sdp});}
    setLocalDescription(description) {
      this.local.push(description.type);
      return hooks.local?.(this)??Promise.resolve();
    }
    setRemoteDescription(description) {this.descriptions.push(description.type);return this.remote.promise;}
    addIceCandidate({candidate}) {this.candidates.push(candidate);return hooks.add?.(this)??Promise.resolve();}
    close() {this.closed=true;this.closes++;}
  }
  const Links=runInNewContext(source,{
    RTCPeerConnection:FakePeer,crypto:{getRandomValues:bytes=>bytes.fill(++serial)},
    setTimeout(fn,delay) {
      const task=()=>{timers.delete(task);fn();};
      task.at=now+delay;
      timers.add(task);
      return task;
    },
    clearTimeout(task) {timers.delete(task);}
  });
  function advance(ms) {
    const end=now+ms;
    while(timers.size) {
      const [next]=[...timers].sort((a,b)=>a.at-b.at);
      if(next.at>end) break;
      now=next.at;
      next();
    }
    now=end;
  }
  const links=new Links(seat,m=>sent.push(structuredClone(m)),(from,m)=>received.push([from,m.type]));
  t.after(()=>links.close());
  return {links,peers,sent,received,timers,advance};
}

module.exports={Channel,offer,settle,peerInfo,iceSignal,peerBoundary};
