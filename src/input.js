// The lobby keys stay the same. Each round can opt into a second movement axis.
const Controls = (() => {
  'use strict';
  const {LEFT,RIGHT,UP,DOWN,ACTION,TRICK,SEATS,stickKeys}=typeof module==='undefined'?Recess:require('./game.js');
  const rows=[
    ['KeyA','KeyD','KeyW','KeyS','Space','KeyE'],
    ['KeyJ','KeyL','KeyI','KeyK','KeyU','KeyO'],
    ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','ShiftRight'],
    ['KeyF','KeyH','KeyT','KeyG','KeyR','KeyY'],
    ['Numpad4','Numpad6','Numpad8','Numpad5','Numpad0','Numpad1']
  ];
  const glyph={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Space:'空白',Enter:'Enter',ShiftRight:'右 Shift'};
  const labels=rows.slice(0,SEATS).map(row=>row.map(code=>glyph[code]||code.slice(-1)));
  const bits=[LEFT,RIGHT,ACTION],pranks=[...bits,TRICK],axes=[LEFT,RIGHT,UP,DOWN,ACTION];
  const movingPranks=[...axes,TRICK];
  const vertical=UP|DOWN;
  function layout(mask) {return mask&vertical?(mask&TRICK?movingPranks:axes):mask&TRICK?pranks:bits;}
  // Keep the horizontal component of a diagonal when climbing requires a tap.
  function allowedStick(stick,steer) {
    if(!stick || !stick[1] || (steer&(stick[1]<0?UP:DOWN))) return stick;
    return stick[0]?[stick[0],0]:null;
  }
  class Stick {
    constructor(rect,steer) {
      this.x=rect.left+rect.width/2;
      this.y=rect.top+rect.height/2;
      this.size=Math.min(rect.width,rect.height);
      this.steer=steer;
    }
    move(x,y) {
      const dx=x-this.x,dy=this.steer&vertical?y-this.y:0;
      const length=Math.hypot(dx,dy),radius=length/this.size;
      if(radius<=.04) return null;
      // Integer percentages keep a short message while retaining the angle.
      const power=100*Math.min(1,(radius-.04)/.28)/length;
      const vector=[Math.round(dx*power)||0,Math.round(dy*power)||0];
      return vector[0] || vector[1]?allowedStick(vector,this.steer):null;
    }
  }
  // Measure the pad once, before any of its keys sink under a thumb.
  // Only a drag that started inside gets the extra margin at the edge.
  class Slide {
    constructor(left,right,steer) {
      this.left=left.left;this.right=right.right;
      this.top=left.top;this.bottom=left.bottom;
      this.steer=steer;
      this.value=0;
    }
    contains(x,y,margin=0) {
      return x>=this.left-margin && x<=this.right+margin &&
        y>=this.top-margin && y<=this.bottom+margin;
    }
    axis(offset,limit,negative,positive) {
      // Keep an existing direction over a small amount of finger jitter.
      const bit=offset<0?negative:positive;
      if(this.value&bit) limit-=.04;
      return Math.abs(offset)>limit?bit:0;
    }
    move(x,y) {
      if(!this.contains(x,y,18)) return this.value=0;
      const dx=(x-this.left)/(this.right-this.left)-.5;
      const dy=(y-this.top)/(this.bottom-this.top)-.5;
      if(!(this.steer&vertical)) {
        if(Math.abs(dx)<.035 && this.value) return this.value;
        return this.value=dx<0?LEFT:RIGHT;
      }
      const horizontal=this.axis(dx,.17,LEFT,RIGHT);
      // With no up key the dive button fills the centre column.
      if(!horizontal && !(this.steer&UP)) return this.value=DOWN;
      const v=this.axis(dy,horizontal ? .2 : .11,UP,DOWN);
      return this.value=(horizontal|v)&this.steer;
    }
  }
  function lookup(code,humans,mask=7) {
    if(code==='Space') return [0,ACTION];
    const map=layout(mask);
    for(let i=0;i<rows.length;i++) {
      const seat=humans===1 && i===2?0:Math.min(i,SEATS-1);
      if(seat>=humans) continue;
      const b=rows[i].indexOf(code);
      if(b>=0 && (map[b]&mask)) return [seat,map[b]];
    }
    return null;
  }
  class Hub {
    constructor(changed) {
      this.changed=changed;
      this.sources=new Map();
      this.pressed=Array(SEATS).fill(0);
      this.sticks=Array(SEATS).fill(null);
      this.flicks=Array(SEATS).fill(null);
      this.taps=Array.from({length:SEATS},()=>[]);
      this.padPrev=[];
    }
    set(source,player,value) {
      const previous=this.sources.get(source);
      const old=previous && previous.player===player?previous.value:0;
      if(!value) return this.release(source);
      if(old===value) return;
      const edge=value&~old,choice=edge&(LEFT|RIGHT|ACTION);
      this.pressed[player]|=edge;
      if(choice && this.taps[player].length<6) this.taps[player].push(choice);
      // Iteration order also records which thumb last changed direction.
      if(previous) this.sources.delete(source);
      this.sources.set(source,{player,value});
      this.changed?.(player);
    }
    release(source) {
      const previous=this.sources.get(source);
      if(!previous) return;
      this.sources.delete(source);
      this.changed?.(previous.player);
    }
    tilt(player,stick) {
      const old=this.sticks[player];
      if(old?.[0]===stick?.[0] && old?.[1]===stick?.[1]) return;
      this.sticks[player]=stick;
      if(stick) this.flicks[player]=stick;
      this.changed?.(player);
    }
    clear() {
      this.sources.clear();this.pressed.fill(0);
      this.sticks.fill(null);this.flicks.fill(null);
      for(const row of this.taps) row.length=0;
    }
    held(player,steer=0) {
      let held=0;
      for(const source of this.sources.values()) {
        if(source.player!==player) continue;
        const {value}=source;
        if(value&steer&(LEFT|RIGHT)) held&=~(LEFT|RIGHT);
        if(value&steer&(UP|DOWN)) held&=~(UP|DOWN);
        held|=value;
      }
      const stick=allowedStick(this.sticks[player],steer);
      return stick?(held&~steer)|stickKeys(stick):held;
    }
    scan(ordered=false,steer=0) {
      return this.pressed.map((pressed,i)=>{
        // In memory, two taps on a slow display are two distinct answers.
        // Movement and simultaneous actions elsewhere keep their bitmask.
        if(ordered) pressed=(pressed&TRICK)|(this.taps[i].shift()||0);
        else this.taps[i].length=0;
        this.pressed[i]=0;
        const held=this.held(i,steer);
        const stick=allowedStick(this.sticks[i] || this.flicks[i],steer);
        this.flicks[i]=null;
        if(stick) return {held:((held|pressed)&~steer)|stickKeys(stick),pressed:pressed&~steer,stick};
        // A released tap still gets one tick. A running thumb wins over
        // older directions that arrived before the same tick.
        if(held&steer) pressed&=~steer|held;
        return {pressed,held:held|pressed};
      });
    }
    pads(playing,humans,menu,mask=7) {
      let devices;
      try { devices=Array.from(navigator.getGamepads?.() || []).filter(Boolean); }
      catch { return; }
      for(let i=0;i<SEATS;i++) {
        const pad=devices[i],source='pad'+i;
        if(!pad) { this.release(source);this.padPrev[i]=0;continue; }
        const down=k=>pad.buttons[k]?.pressed;
        const x=pad.axes[0]||0,y=pad.axes[1]||0;
        const value=(x<-.5||down(14)?LEFT:0)|(x>.5||down(15)?RIGHT:0)|
          (down(0)||down(2)?ACTION:0)|(down(12)||y<-.5?UP:0)|(down(13)||y>.5?DOWN:0)|
          (down(1)?TRICK:0)|(down(9)?64:0);
        const edge=value&~(this.padPrev[i]||0);
        this.padPrev[i]=value;
        if(playing && i<humans) this.set(source,i,value&mask);
        else this.release(source);
        if(i!==0 || !edge) continue;
        if(playing) {if(edge&64) menu('Escape'); continue;}
        const map={1:'ArrowLeft',2:'ArrowRight',4:'Enter',8:'ArrowUp',16:'ArrowDown',32:'Escape',64:'Enter'};
        const bit=[32,4,64,1,2,8,16].find(k=>edge&k);
        if(bit) menu(map[bit]);
      }
      return devices.length;
    }
  }
  return {labels,bits,layout,lookup,Hub,Slide,Stick};
})();
if(typeof module!=='undefined' && module.exports) module.exports=Controls;
