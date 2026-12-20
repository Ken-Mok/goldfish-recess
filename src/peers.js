// One data-only WebRTC link per guest, with the host as the sole offerer.
// WebSocket signaling is addressed by seat, occupant and negotiation attempt.
const PeerLinks = (() => {
  'use strict';
  const label='goldfish-v1';
  const iceServers=[{urls:'stun:stun.cloudflare.com:3478'}];
  const supported=()=>typeof RTCPeerConnection==='function' &&
    typeof RTCPeerConnection.prototype.createDataChannel==='function';
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>b.toString(16).padStart(2,'0')).join('');

  class Links {
    constructor(seat,notify,receive) {
      this.seat=seat;
      this.notify=notify;
      this.receive=receive;
      this.links=new Map();
    }
    current(link) {return this.links.get(link.seat)===link;}
    remove(link) {
      if(!this.current(link)) return;
      this.links.delete(link.seat);
      clearTimeout(link.timer);
      clearTimeout(link.grace);
      link.channel?.close();
      link.pc?.close();
    }
    close() {for(const link of this.links.values()) this.remove(link);}
    update(info) {
      const host=info.host===this.seat;
      if(this.host!==host || this.info?.peers[this.seat]!==info.peers[this.seat]) this.close();
      this.host=host;this.info=info;
      if(info.links[this.seat]==='unsupported' || info.links[info.host]==='unsupported') return this.close();
      for(const [i,link] of this.links) {
        if(info.peers[i]!==link.peer || (!host && i!==info.host) ||
           ['failed','unsupported'].includes(info.links[host?i:this.seat])) this.remove(link);
      }
      if(host) for(const [i,peer] of info.peers.entries()) {
        if(i===this.seat || !peer || this.links.has(i) || ['failed','unsupported'].includes(info.links[i])) continue;
        this.open(i,nonce());
      }
    }
    report(link,state) {
      if(this.host && this.current(link))
        this.notify({type:'wire',to:link.seat,peer:link.peer,state});
    }
    failed(link) {
      if(!this.current(link)) return;
      if(this.host && link.ready) {
        // Rebuild an interrupted channel once. A failed initial connection
        // stays visible until the group retries or selects the server.
        this.report(link,'pending');
        this.remove(link);
        this.open(link.seat,nonce());
        return;
      }
      this.report(link,'failed');
      this.remove(link);
    }
    open(i,id) {
      if(this.links.has(i)) this.remove(this.links.get(i));
      const link={seat:i,id,peer:this.info.peers[i],remote:[],local:[],ready:false};
      this.links.set(i,link);
      try {
        const pc=link.pc=new RTCPeerConnection({iceServers});
        link.timer=setTimeout(()=>this.failed(link),10000);
        pc.onicecandidate=({candidate})=>{
          if(!candidate?.candidate || !this.current(link)) return;
          const item={kind:'ice',candidate:candidate.candidate};
          if(link.local) link.local.push(item);
          else this.signal(link,item);
        };
        const watch=()=>{
          if(!this.current(link)) return;
          clearTimeout(link.grace);
          if(pc.connectionState==='failed' || pc.iceConnectionState==='failed') this.failed(link);
          else if(pc.connectionState==='disconnected' || pc.iceConnectionState==='disconnected')
            link.grace=setTimeout(()=>this.failed(link),3000);
        };
        pc.onconnectionstatechange=pc.oniceconnectionstatechange=watch;
        if(this.host) {
          this.attach(link,pc.createDataChannel(label,{ordered:true}));
          this.describe(link,'offer').catch(()=>this.failed(link));
        } else pc.ondatachannel=({channel})=>{
          if(!this.current(link) || link.channel || channel.label!==label) channel.close();
          else this.attach(link,channel);
        };
        return link;
      } catch {this.failed(link);}
    }
    signal(link,detail) {
      if(this.current(link)) this.notify({type:'signal',to:link.seat,peer:link.peer,id:link.id,...detail});
    }
    async describe(link,kind) {
      const {pc}=link;
      const description=kind==='offer'?await pc.createOffer():await pc.createAnswer();
      await pc.setLocalDescription(description);
      this.signal(link,{kind,sdp:description.sdp});
      const local=link.local;link.local=null;
      for(const item of local) this.signal(link,item);
    }
    async accept(m) {
      const {from,peer,id,kind}=m;
      if(this.info.peers[from]!==peer || from===this.seat || (!this.host && from!==this.info.host)) return;
      let link=this.links.get(from);
      if(!this.host && kind==='offer') link=this.open(from,id);
      if(!link || id!==link.id) return;
      try {
        if(kind==='ice') {
          const ice={candidate:m.candidate,sdpMLineIndex:0};
          if(link.remote) {
            if(link.remote.length<32) link.remote.push(ice);
          } else await link.pc.addIceCandidate(ice).catch(()=>{});
          return;
        }
        if(kind!==(this.host?'answer':'offer') || link.setting) return;
        link.setting=true;
        await link.pc.setRemoteDescription({type:kind,sdp:m.sdp});
        if(!this.current(link)) return;
        const remote=link.remote;link.remote=null;
        for(const ice of remote) await link.pc.addIceCandidate(ice).catch(()=>{});
        if(!this.host && this.current(link)) await this.describe(link,'answer');
      } catch {this.failed(link);}
    }
    attach(link,channel) {
      link.channel=channel;
      channel.onclose=channel.onerror=()=>this.failed(link);
      channel.onopen=()=>{
        if(!this.current(link) || this.host || link.ready) return;
        link.ready=true;clearTimeout(link.timer);
        this.send(link.seat,JSON.stringify({type:'hello'}));
      };
      // Some engines dispatch datachannel after readyState is already open.
      if(channel.readyState==='open') channel.onopen();
      channel.onmessage=({data})=>{
        if(!this.current(link) || typeof data!=='string' || data.length>(this.host?512:65536)) return;
        let packet;
        try {packet=JSON.parse(data);} catch {return;}
        if(!packet || typeof packet!=='object') return;
        if(this.host && !link.ready && packet.type==='hello') {
          link.ready=true;clearTimeout(link.timer);
          this.report(link,'ready');
        } else if(link.ready) this.receive(link.seat,packet);
      };
    }
    broadcast(encode,optional=false) {
      for(const seat of this.links.keys()) if(this.info.links[seat]==='ready') this.send(seat,encode(seat),optional);
    }
    send(i,data,optional=false) {
      const link=this.links.get(i),dc=link?.channel;
      if(!link?.ready || dc?.readyState!=='open') return;
      if(dc.bufferedAmount>512*1024) return this.failed(link);
      if(optional && dc.bufferedAmount>32*1024) return;
      try {dc.send(data);} catch {this.failed(link);}
    }
  }
  return {Links,supported};
})();
