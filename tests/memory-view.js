// Check the board passed by each transport before the renderer can change it.
// Keep prompts inside the test page. Only answer inputs or pass flags leave it.
() => {
  const probe=window.memoryProbe={sets:[],safe:true,initial:false,renewed:false,renewals:[]};
  let current,oldSocket,requested=-1;
  const deliver=Online.Connection.prototype.deliver;
  Online.Connection.prototype.deliver=function(packet) {
    const {round:s,...metadata}=packet;
    if(Object.keys(metadata).some(key=>['sequence','patterns','signals','answers','token','handoffKey'].includes(key)))
      probe.safe=false;
    if(s?.id==='memory') {
      const seat=this.seat;
      current=probe.sets[s.index]??={wire:[],paint:[],audio:[]};
      if(location.hash!=='#room='+this.code || this.code.length!==6) probe.safe=false;
      if(packet.stage==='countdown') probe.initial=true;
      if(oldSocket && this.socket!==oldSocket && packet.type==='room') {
        probe.renewals.push([s.index,s.phase,s.display]);
        if(s.signals.length) probe.safe=false;
        probe.renewed=s.phase==='show' && s.display>=0;
        oldSocket=null;
      }
      if(s.phase!=='reveal') {
        const index=s.phase==='show'?s.display:-1;
        const bit=s.sequence[index];
        const previous=probe.sets[s.index-1]?.scores;
        if('patterns' in s || s.sequence.some((x,i)=>i!==index && x!==0) ||
            s.players.some((p,i)=>p.answers.some(Boolean) || p.score!==(previous?.[i]??0)) ||
            s.signals.some(e=>e.type==='cue'||(e.type==='note'&&(!bit||e.pitch!==bit)))) probe.safe=false;
        if(index>=0) {
          if(![1,2,4].includes(bit) || (current.wire[index] && current.wire[index]!==bit)) probe.safe=false;
          current.wire[index]=bit;
          // An acknowledgement can land in the blank gap between symbols.
          // Check that blank board too, then try again on the next symbol.
          if(s.index===1 && seat===1 && !probe.renewed && !oldSocket && index>requested) {
            requested=index;
            oldSocket=this.socket;
            this.connect(true);
          }
        }
      } else {
        current.reveal=s.patterns?.every((row,i)=>row.join()===s.players[i].answers.join()) &&
          new Set(s.patterns.map(row=>row.join())).size===4 &&
          current.wire.join()===s.patterns[seat].join();
        current.scores=s.players.map(p=>p.score);
      }
    }
    return deliver.call(this,packet);
  };
  const draw=Arena.Screen.prototype.draw;
  Arena.Screen.prototype.draw=function(s) {
    draw.call(this,s);
    if(s.id!=='memory'||s.phase!=='show'||s.display<0) return;
    const {paint}=probe.sets[s.index];
    if(paint[s.display]) return;
    // Read the actual blue left arrow, red right arrow or yellow star fill.
    const x=192+(s.display-(s.sequence.length-1)/2)*49;
    const [r,g,b]=this.p.g.getImageData(Math.round(x)-8,65,1,1).data;
    paint[s.display]=({0x55bfff:1,0xff8273:2,0xffdb33:4})[(r<<16)|(g<<8)|b]||0;
  };
  const announce=Sound.announce;
  const frequency=AudioParam.prototype.setValueAtTime;
  let listen=false;
  AudioParam.prototype.setValueAtTime=function(value,time) {
    if(listen && value>100) {
      const midi=Math.round(69+12*Math.log2(value/440));
      current.audio.push(({72:1,76:4,79:2})[midi]||0);
    }
    return frequency.call(this,value,time);
  };
  Sound.announce=function(events,humans) {
    listen=!!current && events.some(e=>e.type==='note');
    try {return announce(events,humans);}
    finally {listen=false;}
  };
}
