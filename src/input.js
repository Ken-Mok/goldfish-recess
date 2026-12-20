// The lobby keys stay the same. Each round can opt into a second movement axis.
const Controls = (() => {
  'use strict';
  const {LEFT,RIGHT,UP,DOWN,ACTION,TRICK,stickKeys}=typeof module==='undefined'?Recess:require('./game.js');
  const labels=['A','D','W','S','空白','E'];
  const keyIndex={KeyA:0,ArrowLeft:0,KeyD:1,ArrowRight:1,KeyW:2,ArrowUp:2,KeyS:3,ArrowDown:3,KeyE:5};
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
  function lookup(code,mask=7) {
    const bit=code==='Space'?ACTION:layout(mask)[keyIndex[code]];
    return bit&mask;
  }
  // A device produces one command. The room assigns it to the connected seat.
  class Hub {
    constructor(changed) {
      this.changed=changed;
      this.sources=new Map();
      this.padPrev=0;
      this.clear();
    }
    set(source,value) {
      if(!value) return this.release(source);
      const old=this.sources.get(source)||0;
      if(old===value) return;
      const edge=value&~old,choice=edge&(LEFT|RIGHT|ACTION);
      this.pressed|=edge;
      if(choice && this.taps.length<6 && (!this.quiz || !(choice&this.held()))) this.taps.push(choice);
      // Iteration order also records which thumb last changed direction.
      this.sources.delete(source);
      this.sources.set(source,value);
      this.changed?.();
    }
    release(source) {
      if(this.sources.delete(source)) this.changed?.();
    }
    tilt(stick) {
      if(this.stick?.[0]===stick?.[0] && this.stick?.[1]===stick?.[1]) return;
      this.stick=stick;
      if(stick) this.flick=stick;
      this.changed?.();
    }
    clear(waitForPad=false) {
      this.waitForPad=waitForPad;
      this.sources.clear();
      this.pressed=0;
      this.stick=this.flick=null;
      this.taps=[];
    }
    held(steer=0) {
      let held=0;
      for(const value of this.sources.values()) {
        if(value&steer&(LEFT|RIGHT)) held&=~(LEFT|RIGHT);
        if(value&steer&(UP|DOWN)) held&=~(UP|DOWN);
        held|=value;
      }
      const stick=allowedStick(this.stick,steer);
      return stick?(held&~steer)|stickKeys(stick):held;
    }
    scan(ordered=false,steer=0) {
      // In memory, two taps on a slow display are two distinct answers.
      // Movement and simultaneous actions elsewhere keep their bitmask.
      let pressed=this.pressed;
      if(ordered) pressed=(pressed&TRICK)|(this.taps.shift()||0);
      else this.taps.length=0;
      this.pressed=0;
      const held=this.held(steer);
      const stick=allowedStick(this.stick || this.flick,steer);
      this.flick=null;
      if(stick) return {held:((held|pressed)&~steer)|stickKeys(stick),pressed:pressed&~steer,stick};
      // A released tap still gets one tick. A running thumb wins over
      // older directions that arrived before the same tick.
      if(held&steer) pressed&=~steer|held;
      return {pressed,held:held|pressed};
    }
    scanQuiz() {
      const taps=this.taps.splice(0);
      this.pressed=0;
      return {taps,held:this.held()};
    }
    gamepad(playing,menu,mask=7) {
      let pad;
      try {pad=Array.from(navigator.getGamepads?.() || []).find(p=>p && p.connected!==false);}
      catch {} // A browser can block gamepad access.
      if(!pad) {this.release('pad');this.padPrev=0;this.waitForPad=false;return false;}
      const down=k=>pad.buttons[k]?.pressed;
      const x=pad.axes[0]||0,y=pad.axes[1]||0;
      const value=(x<-.5||down(14)?LEFT:0)|(x>.5||down(15)?RIGHT:0)|
        (down(0)||down(2)?ACTION:0)|(down(12)||y<-.5?UP:0)|(down(13)||y>.5?DOWN:0)|
        (down(1)?TRICK:0)|(down(9)?64:0);
      const edge=value&~this.padPrev;
      this.padPrev=value;
      if(this.waitForPad) {this.waitForPad=!!value;return true;}
      this.set('pad',playing?value&mask:0);
      if(playing) {
        if(edge&64) menu('Escape');
      } else if(edge) {
        const map={1:'ArrowLeft',2:'ArrowRight',4:'Enter',8:'ArrowUp',16:'ArrowDown',32:'Escape',64:'Enter'};
        const bit=[32,4,64,1,2,8,16].find(k=>edge&k);
        if(bit) menu(map[bit]);
      }
      return true;
    }
  }
  return {labels,bits,layout,lookup,Hub,Slide,Stick};
})();
if(typeof module!=='undefined' && module.exports) module.exports=Controls;
