// Loaded by direct_frame_profile.py in a passive Chromium page.
const DirectFrameProfile=(()=>{
  const {FPS,LEFT,RIGHT,UP,DOWN,ACTION}=Recess;
  const period=1000/FPS, seed=415;
  const stringify=JSON.stringify, parse=JSON.parse;
  const now=performance.now.bind(performance);
  const check=(ok,label)=>{if(!ok) throw new Error(label);};
  const same=(a,b,label)=>check(stringify(a)===stringify(b),label);
  const nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve));

  // Candidate for plain public data. Keep JSON's treatment of missing fields
  // and numeric values while making a new object at every nesting level.
  function cloneJSON(value) {
    if(value===null || typeof value!=='object') {
      if(typeof value!=='number') return value;
      return Number.isFinite(value)?value||0:null;
    }
    if(Array.isArray(value)) return value.map(item=>item===undefined?null:cloneJSON(item));
    const clone={};
    for(const key of Object.keys(value)) {
      if(value[key]!==undefined) clone[key]=cloneJSON(value[key]);
    }
    return clone;
  }

  let timedClone=cloneJSON;
  const copy=value=>timedClone(value);

  function host(game,display=()=>{},wire=()=>{},alternative=false) {
    const Play=alternative?AlternativeDirectPlay:DirectPlay;
    const play=new Play(0,()=>{},display);
    const info={stage:'direct',mode:'webrtc',game,run:1,host:0,
      links:Array(4).fill('ready'),peers:[1,2,3,4],
      assisted:Array(4).fill(false),partyAssisted:Array(4).fill(false),options:{difficulty:1}};
    play.info=play.links.info=info;
    // Keep the production broadcast and send methods. Only the final three
    // data channels are replaced, so each still requests its seat's encoding.
    for(const seat of [1,2,3]) play.links.links.set(seat,{ready:true,channel:{
      readyState:'open',bufferedAmount:0,send:data=>wire(seat,data)
    }});
    play.hidden=false;
    play.match=new RoundSync.PeerRound(info,seed);
    play.time=play.credit=0;
    play.publish(play.board());
    let time=0;
    function tick(controls) {
      const actual=performance.now;
      time+=period;
      performance.now=()=>time;
      try {
        for(const [seat,held,pressed] of controls) {
          const packet={type:'input',run:1,held,pressed};
          if(seat) play.receive(seat,packet);
          else play.input(packet);
        }
        play.step();
      } finally {performance.now=actual;}
    }
    for(let n=0;n<RoundSync.COUNTDOWN;n++) tick([]);
    check(play.match.stage==='play','Count down to play');
    return {tick,round:play.match.round};
  }

  function balloonControls(tick) {
    const path=[RIGHT,LEFT,DOWN,UP];
    return path.map((_,seat)=>{
      const held=ACTION|path[(Math.floor(tick/45)+seat)%path.length];
      return [seat,held,tick%45===0?held:0];
    });
  }

  async function profile({allocate=false,alternative=false}={}) {
    const rows={intermediate:[],broadcast:[]};
    let active,shown,lastWire,wires=0,maxProjectiles=0;
    const match=host('balloons',packet=>{shown=packet;},(_,data)=>{
      lastWire=data;wires++;
    },alternative);
    if(!allocate) {
      timedClone=value=>{
        if(!active) return cloneJSON(value);
        const start=now(),clone=cloneJSON(value);
        active.cloneMs+=now()-start;
        active.clones++;
        return clone;
      };
      JSON.stringify=function timedStringify(...args) {
        if(!active) return stringify(...args);
        const start=now(),value=stringify(...args);
        active.stringifyMs+=now()-start;
        active.stringUnits+=value.length;
        active.strings++;
        return value;
      };
      JSON.parse=function timedParse(...args) {
        if(!active) return parse(...args);
        const start=now(),value=parse(...args);
        active.parseMs+=now()-start;
        active.parses++;
        return value;
      };
    }
    try {
      for(let n=1;n<=1800;n++) {
        const row={stringifyMs:0,parseMs:0,cloneMs:0,stringUnits:0,strings:0,parses:0,clones:0};
        const measured=n>180 && n<1800;
        active=measured && !allocate?row:null;
        wires=0;
        const start=now();
        match.tick(balloonControls(n));
        row.stepMs=now()-start;
        active=null;
        maxProjectiles=Math.max(maxProjectiles,match.round.shots.length);
        if(measured) {
          const kind=n%2?'intermediate':'broadcast';
          check(shown.round.tick===n && wires===(n%2?0:3),'One local update per tick and three copies on a broadcast');
          if(allocate) {
            // Count the JSON-decoded containers separately from the timing run.
            // The host decodes only a round on intermediate steps and the
            // whole frame packet on broadcast steps.
            const decoded=n%2?shown.round:parse(lastWire);
            row.stringUnits=n%2?stringify(decoded).length:lastWire.length;
            row.containers=0;
            const pending=[decoded];
            while(pending.length) {
              const item=pending.pop();
              if(item && typeof item==='object') {
                row.containers++;
                pending.push(...Object.values(item));
              }
            }
          } else if(alternative) {
            check(row.strings===(n%2?0:1) && row.clones===1 && row.parses===0,'One experimental clone per host tick');
          } else check(row.strings===1 && row.parses===1,'One encoded string and one parsed graph per host tick');
          rows[kind].push(row);
        }
        // Yield in short bursts. The clock still advances exactly one
        // simulation tick at a time, independent of Chromium scheduling.
        if(n%30===0) await nextFrame();
      }
    } finally {
      JSON.stringify=stringify;JSON.parse=parse;timedClone=cloneJSON;
    }
    check(match.round.done && maxProjectiles>=8,'Profile a completed round with a busy pool');
    return {rows,maxProjectiles};
  }

  function screen(game) {
    const canvas=document.createElement('canvas');
    const definition=Recess.catalog.find(g=>g.id===game);
    let renderer;
    return round=>{
      renderer??=new Arena.Screen(canvas,{...round,game:definition},[0,1,2,3],0);
      renderer.draw({...round,game:definition});
      return canvas.toDataURL();
    };
  }

  function commands(game,round,n) {
    if(game==='balloons') return balloonControls(n);
    if(game==='memory' && round.phase==='play' && !round.players[0].answers.length)
      return round.patterns.flatMap((row,seat)=>row.map(bit=>[seat,0,bit]));
    if(game==='orders' && n===1) return [[0,0,ACTION]];
    if(game==='hoops' && n>=2 && n<=32) return [[0,ACTION,ACTION],[1,ACTION,ACTION]];
    if(game==='hoops' && n===33) return [[0,0,0],[1,0,0]];
    return [];
  }

  function prime(game,round) {
    if(game==='orders') {
      const p=round.players[0],food=round.objects.find(o=>o.food===p.order[0]);
      Object.assign(p,{x:food.x,y:food.y});
    }
    if(game==='hoops') {
      Object.assign(round.players[0],{x:96,y:133,target:.42});
      Object.assign(round.players[1],{x:288,y:133,target:.73});
    }
  }

  function privacy(view,room,seat) {
    check(['rng','botRng','menu','targets'].every(key=>!(key in view)),'Private simulation fields');
    if(room.id==='memory' && view.phase!=='reveal') {
      check(!('patterns' in view) && view.players.every(p=>p.answers.every(bit=>bit===0)),'Sealed choice');
      same(view.sequence,room.patterns[seat].map((bit,i)=>view.phase==='show' && i===view.display?bit:0),
        'Only this seat’s current prompt');
    }
    if(room.id==='orders') for(const [i,p] of view.players.entries()) {
      check(!('orders' in p),'Hide delivery count');
      same(p.order,room.players[i].order.map((bit,j)=>j<p.cursor?0:bit),'Hide collected ingredients');
    }
    if(room.id==='hoops') for(const [i,p] of view.players.entries()) {
      check(!('shots' in p) && (p.hasBall===('target' in p)),'Hide next shot');
      check(('lastTarget' in p)===(i===seat && Boolean(room.players[i].cd)),'Only the shooter’s release meter');
    }
  }

  function poison(round) {
    for(const item of [...round.objects,...round.signals,...round.fx,
      ...(round.shots??[]),...(round.balls??[]),...(round.peels??[])]) item.profilePoison=true;
    for(const row of round.patterns??[]) row[0]=-9;
    for(const p of round.players) {
      p.score=-99;
      if(p.order) p.order[0]=-7;
      if(p.answers?.length) p.answers[0]=-8;
    }
    if(round.sequence) round.sequence[0]=-6;
  }

  async function verify({aliasProbe=0,alternative=false}={}) {
    const totals={};
    for(const [game,limit] of Object.entries({balloons:360,memory:305,orders:210,hoops:90})) {
      let plain,painted,n=0,normal,edited;
      const outbound=()=>[[],[]], raster=[screen(game),screen(game)];
      let frames=outbound(),renders=[],heard=0,publications=0,pictures=0;
      const keys=new Set();
      function viewer(index) {
        return packet=>{
          if(packet.type!=='frame') return;
          const r=packet.round;
          if(index===0) plain=stringify(r);
          else painted=stringify(r);
          if(n===1 || n%60===0 || (game==='hoops' && n===33))
            renders[index]=raster[index](r);
          if(index===1) {
            if(aliasProbe && game==='balloons' && n===aliasProbe) r.objects=edited.round.objects;
            poison(r);
          }
        };
      }
      normal=host(game,viewer(0),(seat,data)=>frames[0].push({seat,data}));
      edited=host(game,viewer(1),(seat,data)=>frames[1].push({seat,data}),alternative);
      prime(game,normal.round);prime(game,edited.round);
      const privateState=r=>({...r,rng:r.rng.state(),botRng:r.botRng.state()});
      for(n=1;n<=limit;n++) {
        frames=outbound();
        const r=normal.round, before=[r.phase,r.index,r.display];
        const control=commands(game,r,n);
        normal.tick(control);edited.tick(control);
        same(privateState(edited.round),privateState(r),'Private state changed after display at '+game+' tick '+n);
        same(plain,painted,'Rendered input after mutation');
        same(frames[0],frames[1],'Guest payload changed after display');
        if(renders.length) {
          check(renders.length===2 && renders[0]===renders[1],'Canvas pixels changed after earlier paint or mutation');
          pictures++;renders=[];
        }
        const local=parse(plain);
        check(local.tick===n,'Host did not draw its data for every tick');
        const source=game==='memory'?r.signals.map(s=>s.type==='cue'?
          {type:'note',pitch:r.patterns[0][r.display]}:s):r.signals;
        same(local.signals,source,'Exactly one local delivery of each step’s sound cues');
        heard+=source.length;
        const event=game==='memory' && (source.length>0 || before[0]!==r.phase || before[1]!==r.index || before[2]!==r.display);
        const sent=event || n%(game==='memory'?5:2)===0;
        check(frames[0].length===(sent?3:0),'Publication cadence '+game+' at '+n);
        if(sent) publications++;
        privacy(local,r,0);
        for(const {seat,data} of frames[0]) {
          const view=parse(data).round;
          privacy(view,r,seat);
          if(game==='balloons') same({...view,signals:[]},{...local,signals:[]},'Host and guest board at the same tick');
          if(game==='memory' && source.some(s=>s.type==='note'))
            same(view.signals,[{type:'note',pitch:r.patterns[seat][r.display]}],'One personal note for a guest');
        }
        if(game==='memory' && 'patterns' in local) keys.add('reveal');
        if(game==='orders' && local.players[0].order[0]===0) keys.add('collected');
        if(game==='hoops' && 'lastTarget' in local.players[0]) keys.add('meter');
        if(n%30===0) await nextFrame();
      }
      check(heard>0,'Exercise real sound cues');
      if(game!=='balloons') check(keys.size===1,'Exercise the actual privacy boundary for '+game);
      totals[game]={localSteps:limit,publications,heard,pictures};
    }
    return totals;
  }
  return {copy,profile,verify};
})();
