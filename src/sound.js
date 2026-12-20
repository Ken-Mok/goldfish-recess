// Original short phrases, built from square and triangle waves after a user gesture.
const Sound = (() => {
  'use strict';
  const level=.72;
  let ctx,out,next=0,index=0,current='',on=true,confirm=false;
  let changed=()=>{},previousSession;
  const active=()=>on && ctx?.state==='running';
  const watch=fn=>{changed=fn;};
  const tunes={
    menu:[76,79,81,83,84,0,83,79,76,0,72,74,76,0,0,0,77,81,84,86,88,0,86,84,83,79,74,76,79,0,0,0],
    play:[72,76,79,0,81,79,76,0,74,77,81,0,83,81,79,77,76,79,84,0,83,79,76,72,74,76,77,81,79,0,74,0]
  };
  function stateChanged() {
    if(active() && confirm) {
      confirm=false;
      effect('go');
    }
    changed();
  }
  function unlock() {
    if(!on) return;
    try {
      if(!ctx || ctx.state==='closed') {
        const AC=window.AudioContext || window.webkitAudioContext;
        if(!AC) return;
        const fresh=new AC();
        out=fresh.createGain();out.gain.value=level;out.connect(fresh.destination);
        ctx=fresh;current='';next=0;
        ctx.onstatechange=stateChanged;
        if(active()) stateChanged();
      }
      if(ctx.state==='suspended' || ctx.state==='interrupted')
        ctx.resume().then(stateChanged,changed);
    } catch { changed(); }
  }
  function restore() {
    if(ctx && !document.hidden) unlock();
  }
  function enable(value) {
    on=value;
    confirm=on;
    // Request media playback only when the player explicitly requests sound.
    try {
      const session=navigator.audioSession;
      if(session && on && previousSession===undefined) {
        previousSession=session.type;
        session.type='playback';
      } else if(session && !on && previousSession!==undefined) {
        session.type=previousSession;
        previousSession=undefined;
      }
    } catch {} // The optional audio session may be read-only.
    if(out && ctx.state!=='closed') out.gain.setTargetAtTime(on?level:0,ctx.currentTime,.012);
    if(on) unlock();
    stateChanged();
  }
  function tone(note,length=.09,delay=0,volume=.12,type='square',slide=0) {
    if(!ctx || !on || !note || ctx.state!=='running') return;
    const now=ctx.currentTime+delay, o=ctx.createOscillator(), v=ctx.createGain();
    o.type=type;
    const hz=440*Math.pow(2,(note-69)/12);
    o.frequency.setValueAtTime(hz,now);
    if(slide) o.frequency.exponentialRampToValueAtTime(hz*Math.pow(2,slide/12),now+length);
    v.gain.setValueAtTime(.0001,now);
    v.gain.exponentialRampToValueAtTime(volume,now+.007);
    v.gain.exponentialRampToValueAtTime(volume*.45,now+length*.55);
    v.gain.exponentialRampToValueAtTime(.0001,now+length);
    o.connect(v);v.connect(out);
    o.start(now);o.stop(now+length+.01);
  }
  function effect(name) {
    if(name==='go') {tone(74);tone(81,.17,.075);}
    if(name==='back') tone(65,.12,0,.065,'triangle',-5);
    if(name==='move') tone(81,.07,0,.06);
    if(name==='count') tone(69,.14);
    if(name==='start') {tone(81,.24);tone(88,.23,.03,.07);}
    if(name==='end') [76,79,84].forEach((n,i)=>tone(n,.23,.09*i));
    if(name==='win') [72,76,79,84,0,79,84,88,91].forEach((n,i)=>tone(n,.29,.112*i,.09));
    if(name==='pause') {tone(79,.15);tone(74,.22,.1);}
  }
  function announce(events,humans) {
    for(const e of events) {
      if(e.seat>=humans) continue;
      switch(e.type) {
        case 'quiz-reveal':
          if(e.outcome==='all-timeout') {
            tone(64,.09,0,.06,'triangle');tone(59,.19,.13,.06,'triangle');
          } else if(e.outcome==='all-wrong') {
            tone(59,.105,0,.09,'square',-3);tone(50,.21,.11,.095,'triangle',-8);
          } else if(e.outcome==='sole') {
            tone(76,.11,0,.09,'triangle');tone(81,.12,.085,.08,'triangle');tone(88,.2,.17,.075,'triangle');
          } else tone(76,.14,0,.078,'triangle',4);
          break;
        case 'entry': tone(72,.065,0,.075,'triangle');break;
        case 'cue': tone(76,.15,0,.11,'triangle');break;
        case 'pickup': tone(72,.1);tone(79,.17,.06,.08,'triangle');break;
        case 'miss': tone(52,.16,0,.085,'triangle',-9);break;
        case 'point': tone(83,.09,0,.063,'triangle',4);break;
        case 'bonus': tone(84,.13,0,.08);tone(88,.15,.07,.07);break;
        case 'jump': case 'bubble': tone(62,.18,0,.12,'triangle',18);break;
        case 'flap': case 'water': tone(65,.1,0,.07,'triangle',7);break;
        case 'puff':
          tone(50,.19,0,.095,'sawtooth',-14);
          tone(44,.15,.045,.12,'triangle',-7);
          tone(55,.085,.135,.065,'square',-16);
          break;
        case 'toss': tone(62,.16,0,.11,'triangle',12);break;
        case 'splash': tone(83,.16,0,.10,'triangle',-14);tone(74,.13,.07,.08,'triangle',-8);break;
        case 'warning': tone(82,.09);tone(82,.09,.13);break;
        case 'surf': tone(60,.28,0,.1,'triangle',7);tone(67,.38,.28,.1,'triangle',8);break;
        case 'hit': tone(55,.22,0,.12,'square',-9);break;
        case 'block': case 'dodge': tone(76,.09);tone(88,.18,.055,.09,'triangle');break;
        case 'boom': tone(56,.29,0,.17,'triangle',-26);tone(43,.32,.03,.10,'square',-17);break;
        case 'note': tone(({1:72,4:76,2:79})[e.pitch],.21,0,.11);break;
        case 'green': tone(81,.25);break;
        case 'yellow': tone(70,.13);break;
        case 'red': tone(57,.21);break;
      }
    }
  }
  function music(mode) {
    if(!ctx || !on || ctx.state!=='running') return;
    if(current!==mode) {current=mode; next=ctx.currentTime;index=0;}
    if(!tunes[mode]) return;
    if(ctx.currentTime-next>.15) next=ctx.currentTime;
    if(next>ctx.currentTime+.045) return;
    const delay=Math.max(0,next-ctx.currentTime);
    tone(tunes[mode][index],.16,delay,mode==='menu'?.073:.055);
    if(index%2===0) {
      const root=[48,48,53,55,53,57,55,55][index>>2];
      tone(root+(index%4===2?7:0),.22,delay,.084,'triangle');
    }
    next+=mode==='menu'?.169:.135;
    index=(index+1)%32;
  }
  return {unlock,enable,effect,announce,music,watch,active,restore};
})();
