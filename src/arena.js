// Game artwork uses the same 384 x 216 playfield on every display.
const Arena = (() => {
  'use strict';
  const {ink, paper, cream, Pen, paint, random, star, shine, bubble}=Pixels;
  const {SEATS,seatX,laneY,LEFT,RIGHT,ACTION,FPS,TRICK_TICKS,RECHARGE_TICKS,PIE_RADIUS}=Recess;
  const colors=['#ef484f','#2479e8','#0aab86','#b063e3'];
  const dark=['#ac2a43','#2248a1','#057267','#7132a4'];
  const pale=['#ffd3c6','#c1e6ff','#c2fbdc','#f4dbff'];
  const gold='#ffdd41';
  const stamp=(p,id,x,y,size=24)=>p.image(Icons.get(id),x-size/2,y-size/2,size/24);
  function box(p,x,y,w,h,color,r=3,border=ink) {
    p.round(x,y,w,h,r,border);
    p.round(x+1,y+1,w-2,h-2,Math.max(1,r-1),color);
  }
  function tag(p,i,x,y,wide=false) {
    if(i===p.viewer) {
      const w=wide?32:23;
      y=Math.min(206,Math.max(10,y));
      box(p,x-w/2,y-9,w,18,gold,4);
      p.rect(x-w/2+3,y-8,w-6,2,cream);
      p.text('你',x,y+1,14,ink);
      return;
    }
    numberTag(p,i,x,y,wide);
  }
  function numberTag(p,i,x,y,wide) {
    const w=wide?31:20;
    box(p,x-w/2,y-7,w,14,dark[i]);
    p.rect(x-w/2+2,y-6,w-4,1,colors[i]);
    p.text((i+1)+'P',x,y+1,12,paper);
  }
  // Highlight the lane on this screen's own background once. Targets,
  // question panels and characters are then drawn in front of it.
  function markLane(base,id,seat) {
    if(seat===undefined) return;
    const p=new Pen(base);
    const row=id==='music',top=124;
    if(!row && id!=='memory' && id!=='math') return;
    const x=row?0:seatX(seat)-48, y=row?laneY(seat)-33:top;
    const width=row?384:96,height=row?42:216-top;
    p.rect(x,y,width,height,'#fff18925');
    for(const edge of [0,1]) {
      const ax=x+(width-3)*edge, ay=y+(height-3)*edge;
      p.rect(ax,y,3,height,ink);
      p.rect(x,ay,width,3,ink);
      p.rect(ax+1,y+1,1,height-2,gold);
      p.rect(x+1,ay+1,width-2,1,gold);
    }
  }
  function action(p,bit,x,y,r=12) {
    const shade=bit===LEFT?'#2671db':bit===RIGHT?'#e6475d':'#ffb02c';
    p.oval(x,y+1,r+1,r+1,ink);p.oval(x,y,r,r,shade);
    p.oval(x,y-1,r-2,r-2,bit===LEFT?'#55bfff':bit===RIGHT?'#ff8273':'#ffdb33');
    if(bit===ACTION) star(p,x,y,r*.7,cream,null);
    else {
      const d=bit===LEFT?-1:1;
      p.poly([x+d*r*.67,y,x,y-r*.64,x,y-r*.25,x-d*r*.57,y-r*.25,x-d*r*.57,y+r*.25,x,y+r*.25,x,y+r*.64],paper);
    }
  }
  function pose(q,t,moving=false) {
    return q.hurt?'ouch':q.good?'yay':moving && Math.floor(t*9)%2?'step':(t+q.i*.6)%4>3.85?'blink':'idle';
  }
  function actor(p,s,q,who,x,y,scale,move,bounce=0) {
    const step=move?Math.floor(2*Math.abs(Math.sin(s.time*17))):0;
    p.oval(x,y,Math.round(21*scale),Math.round(4*scale),'#68364f66');
    Classmates.draw(p,who,x,y-step-bounce,scale,pose(q,s.time,move),q.lastDir<0);
  }
  function sparkle(p,x,y,t) {
    for(let i=0;i<5;i++) {
      const a=i*2*Math.PI/5;
      const r=4+t*26;
      p.dot(x+Math.cos(a)*r,y+Math.sin(a)*r,t<.28?gold:paper,t<.3?2:1);
    }
  }
  function pie(p,x,y) {
    p.poly([x-13,y-1,x+13,y-1,x+8,y+8,x-8,y+8],ink);
    p.poly([x-10,y+1,x+10,y+1,x+7,y+6,x-7,y+6],'#f17b37');
    for(let i=-1;i<=1;i++) p.oval(x+i*6,y-3+2*Math.abs(i),6,5,ink);
    for(let i=-1;i<=1;i++) p.oval(x+i*6,y-3+2*Math.abs(i),5,4,cream);
    p.rect(x-7,y+3,14,2,gold);
    p.oval(x+1,y-8,3,3,'#dc2151');p.dot(x,y-9,paper,2);
  }
  function tricks(p,s) {
    const food=s.game.trick==='pie';
    for(const q of s.players) {
      const x=q.x+(q.x>335?-1:1)*(food?20:32),y=q.y-13;
      if(s.tick>=q.readyAt && s.remaining>TRICK_TICKS/FPS) star(p,x,y,6,gold);
      else {
        box(p,x-10,y-3,20,6,ink);
        p.rect(x-9,y-2,18*(1-Math.max(0,q.readyAt-s.tick)/RECHARGE_TICKS),4,gold);
      }
      if(q.incoming) {
        const {origin,originY,aim,aimY,start}=q.incoming,t=(s.tick-start)/TRICK_TICKS;
        if(food) {
          // The reticle stays where the tray was at launch. Step clear of it.
          for(let i=0;i<16;i++) {
            const a=i*Math.PI/8;
            const dx=aim+PIE_RADIUS*Math.cos(a),dy=aimY+PIE_RADIUS*Math.sin(a);
            p.rect(dx-2,dy-2,5,5,paper);p.rect(dx-1,dy-1,3,3,'#ee1c32');
          }
          p.text('閃開',q.x,q.y-40,13,paper,'center',2,'#bc2239');
          pie(p,origin+(aim-origin)*t,originY+(aimY-originY)*t-15-46*Math.sin(t*Math.PI));
        } else {
          const dx=origin+(q.x-origin)*t,dy=originY+(q.y-originY)*t-8-18*Math.sin(Math.PI*t);
          for(let j=0;j<6;j++) {
            const offset=(j-2.5)*5;
            const h=6*Math.sin(6*t+j*.85);
            p.oval(dx+offset,dy+h,6,6,'#0660bf');
            p.oval(dx+offset,dy+h-2,5,5,'#5cdeff');
            p.oval(dx+offset,dy+h-5,4,3,paper);
          }
          const marker=q.x>270?q.x-61:q.x+61;
          box(p,marker-24,q.y-25,48,20,'#be2443');
          star(p,marker-13,q.y-15,6,gold);
          p.text('擋！',marker+10,q.y-14,13,paper);
        }
      }
      if(q.hitUntil>s.tick) {
        for(let j=0;j<6;j++) {
          const cx=q.x+6*j-15,cy=q.y-(food?21:6)+Math.sin(j*3+s.time*13)*2;
          p.oval(cx,cy,5,5,food?cream:'#e2fdff');
          p.rect(cx-2,cy,4,5+j%3*3,food?paper:'#22a4f6');
        }
      }
      if(q.reactionUntil>s.tick) {
        const label=q.reaction==='block'?'擋到':q.reaction==='dodge'?'閃到':'中招';
        const cx=food?Math.max(20,Math.min(364,q.x)):q.x>270?q.x-61:q.x+61;
        const cy=food?q.y-39:q.y-15;
        box(p,cx-19,cy-9,38,18,q.reaction==='hit'?'#b9274d':'#057660');
        p.text(label,cx,cy+1,13,paper);
      }
    }
  }
  function umbrella(p,x,y,flip=false) {
    p.rect(x-1,y-31,3,32,'#b8664d');p.rect(x-1,y-31,1,32,cream);
    p.oval(x,y,24,3,'#c7876352');
    p.oval(x,y-39,2,2,ink);
    p.poly([x-26,y-24,x-19,y-32,x-10,y-37,x,y-39,x+10,y-37,x+19,y-32,x+26,y-24],ink);
    const c=flip?'#11bc9e':'#ff6361',d=flip?'#177c99':'#bd3b56';
    p.poly([x-25,y-24,x-18,y-31,x-10,y-36,x,y-38,x+10,y-36,x+18,y-31,x+25,y-24],c);
    p.poly([x-15,y-24,x-11,y-31,x,y-38,x-5,y-24],cream);
    p.poly([x+15,y-24,x+11,y-31,x,y-38,x+5,y-24],cream);
    for(let i=0;i<5;i++) {
      p.oval(x-20+i*10,y-24,5,3,ink);
      p.oval(x-20+i*10,y-25,5,3,i%2?'#ffedc1':d);
    }
  }
  function beach() {
    const landscape=Scenery.landscape(384,107,'beach');
    const base=paint(384,216,p=>{
      p.image(landscape.base,0,0);
      p.rect(0,67,384,149,'#ffe49a');
      const rng=random(412);
      for(let x=0;x<384;x+=3) {
        const wash=90+Math.sin(x*.08)*2+Math.sin(x*.021)*6;
        p.rect(x,67,3,wash-67,'#f7c579');
        p.rect(x,wash,3,2,'#fff0ac');
        const ridge=178+Math.sin(x*.055)*4+Math.cos(x*.022)*5;
        p.rect(x,ridge,3,216-ridge,'#ffda85');
        p.rect(x,ridge+20,3,20,'#ffcc73');
      }
      for(let i=0;i<410;i++) {
        const x=rng()*384,y=72+rng()*144;
        p.rect(x,y,1+rng()*3,1,i%3?'#dfa1607a':'#fff3ba');
        if(i%7===0) p.rect(x+3,y-2,2,1,'#efaf69');
      }
      umbrella(p,7,72);umbrella(p,378,72,true);
      for(let i=0;i<5;i++) {
        const x=14+86*i,y=210+i%2*3;
        p.oval(x+2,y+2,8,2,'#e89b55');
        star(p,x,y,6,'#fc8864','#de6442');p.dot(x-1,y-1,'#fff8c9',2);
      }
    });
    return {base,landscape};
  }
  function beachBall(p,x,y,r,a) {
    p.oval(x,y,r+1,r+1,ink);
    p.oval(x,y,r,r,paper);
    const cx=x-r*.13,cy=y-r*.19;
    for(const c of ['#fa4a4a','#0885ce','#ffb619']) {
      const arc=[cx,cy];
      for(let j=0;j<=4;j++) {
        const t=a+j*.28;arc.push(x+Math.cos(t)*r,y+Math.sin(t)*r);
      }
      p.poly(arc,c);a+=Math.PI*2/3;
    }
    p.oval(cx,cy,2,2,cream);p.dot(x-r*.43,y-r*.63,paper,2);
    p.rect(x-r*.39,y+r*.68,r*.8,1,'#23468e55');
  }
  function surf(p,s) {
    const w=s.tide,edge=w?w.edge:64;
    if(w && edge>64) {
      p.rect(0,63,384,edge-62,'#1bb5e0');
      p.rect(0,63,384,(edge-63)*.68,'#129bd4');
      for(let i=0;i<64;i++) {
        const y=64+((i*37+s.time*28)%110);
        if(y<edge-4) p.rect((i*71)%384,y,4+i%9,1,i%3?'#84edf8':'#4dd3e7');
      }
    }
    for(let x=-4;x<390;x+=4) {
      const y=edge+Math.sin(x*.12+s.time*3)*1.6+Math.sin(x*.37-s.time*2)*1.1;
      p.rect(x,y-5,4,7,'#71e8e8');p.rect(x,y,4,3,paper);p.rect(x,y+3,4,1,'#ffeeb4');
      if(x%12===0) p.rect(x,y-3,6,2,'#d6fff6');
      if(w && s.tick>=w.rise && x%16===0) {
        const h=Math.sin(s.time*12+x)*4;
        p.oval(x,y-h-3,6,4,cream);p.oval(x,y-h-5,4,2,'#c1f8ff');
        p.rect(x+5,y-h-9,2,2,paper);
      }
    }
    if(!w || s.tick>w.crest+16) return;
    for(let x=0;x<384;x+=15) {
      p.rect(x,w.limit-2,11,5,cream);p.rect(x+1,w.limit-1,9,3,'#e72a49');
    }
    for(let x=12;x<384;x+=72) {
      const y=w.limit+6+2*Math.sin(9*s.time);
      p.path([x-4,y,x,y+4,x+4,y],'#bc2848',3);
    }
    box(p,115,3,154,23,'#bf2447',6);
    p.text('大浪！向下過紅線',192,16,15,paper);
    const left=1-Math.min(1,(s.tick-w.start)/(w.rise-w.start));
    p.rect(121,23,142*left,2,gold);
  }
  function drawShells(p,s,order,art) {
    Scenery.twinkle(p,art.landscape,s.time);
    for(const o of s.objects) {
      const y=o.y-7+Math.sin(s.time*4+o.x);
      if(o.age<.26) {bubble(p,o.x,y,Math.round(4+o.age*14));continue;}
      p.oval(o.x,o.y,9,2,'#e9a55f');
      stamp(p,o.gold?'goldShell':'shell',o.x,y,21);
      if(o.gold) shine(p,o.x+8,y-7,3+Math.round(Math.sin(s.time*7)),cream);
    }
    for(const b of s.balls) {
      const bounce=Math.max(0,b.ready-s.tick);
      p.oval(b.x,b.y,9,2,'#df955b');
      beachBall(p,b.x,b.y-10-Math.sin(s.time*4+b.x)-6*Math.sin(bounce*.136),9,s.time*.9+b.x);
    }
    surf(p,s);
    for(const t of s.throws) {
      for(let j=0;j<20;j++) {
        const a=j*Math.PI/10+s.time*2,x=t.x+19*Math.cos(a),y=t.y+19*Math.sin(a);
        p.oval(x,y,2,2,paper);p.oval(x,y,1,1,'#fd2349');
      }
    }
    const sorted=s.players.slice().sort((a,b)=>a.y-b.y);
    // Each phone sees its own collector in front when feet overlap.
    // Leave both the simulation order and the shared screen untouched.
    const me=s.players[p.viewer];
    if(me) {
      sorted.splice(sorted.indexOf(me),1);
      sorted.push(me);
    }
    for(const q of sorted) {
      const {x,y}=q,move=q.dy||q.dir;
      if(q.wave) {
        const r=(.35-q.wave)*137;
        for(let j=0;j<8;j++) bubble(p,x+r*Math.cos(j*.785),y-10+r*Math.sin(j*.785),5);
      }
      if(!q.wash && q.hurt) bubble(p,x,y-14,16);
      if(move) for(let j=1;j<=2;j++) {
        p.oval(x-7*q.dir*j+(j===1?-2:2),y-q.dy*j*7,2,1,'#dd9659');
      }
      if(p.viewer===q.i) {
        p.oval(x,y,17,6,ink);p.oval(x,y,16,5,gold);
        p.poly([x-9,y-43,x+9,y-43,x,y-33],ink);
        p.poly([x-6,y-42,x+6,y-42,x,y-36],gold);
      }
      p.oval(x,y,12,4,dark[q.i]);p.oval(x,y,10,3,colors[q.i]);
      actor(p,s,q,order[q.i],x,y,.48,move,q.hurt?3:0);
      if(q.wash) {
        for(let j=-2;j<=2;j++) {
          const dy=y-4+2*Math.sin(s.time*11+j*2);
          p.oval(x+j*6,dy,6,5,'#0ab1da');p.oval(x+j*6,dy-3,5,3,paper);
          p.dot(x+j*7,dy-9,paper,2);
        }
      } else if(q.hasBall) {
        beachBall(p,x+(x>360?-12:12),y-19,8,s.time*1.8);
      }
    }
    const labels=[];
    const rows=me?[10,27,43,59,-38,-53,-69,-85]:[10,25,40,-38,-53,-68];
    for(const q of sorted) {
      const x=q.x;
      // Reserve the space from the gold arrow down to our own badge.
      const nearMe=me && Math.abs(me.x-x)<25;
      const y=q===me?Math.min(206,q.y+10):rows.map(d=>q.y+d).find(row=>
        row>=8 && row<=209 && (!nearMe || row<=me.y-53 || row>=me.y+27) &&
        !labels.some(v=>Math.abs(v.x-x)<21 && Math.abs(v.y-row)<14)
      )??q.y+10;
      labels.push({x,y});
      tag(p,q.i,x,y);
      if(q.wash) {
        p.text(Math.ceil((q.wash.end-s.tick)/FPS)+'秒',x,y+14,12,paper,'center',1);
      } else if(q.hasBall || (!q.hurt && !q.cd)) star(p,x+10,y-6,4,gold);
      else if(q.cd) {
        p.rect(x-9,y+5,18,3,ink);p.rect(x-8,y+6,16*(1-q.cd/2.6),1,gold);
      }
    }
    for(const t of s.throws) {
      const u=(s.tick-t.start)/(t.end-t.start),x=t.ox+(t.x-t.ox)*u,y=t.oy+(t.y-t.oy)*u;
      p.oval(x,y,7,2,'#693f7844');
      beachBall(p,x,y-18+u*10-49*Math.sin(u*Math.PI),9,u*8);
    }
  }
  function plaza() {
    return {base:paint(384,216,p=>{
      const rng=random(49);
      yard.skyline(p,51);
      for(let y=51;y<216;y+=20) for(let x=(y%40<20?-20:0);x<384;x+=40) {
        p.rect(x,y,40,20,'#db9973');
        p.rect(x+1,y+1,39,19,rng()<.4?'#ffcf8f':'#f7c285');
        p.rect(x+1,y+1,38,2,'#ffe2a5');
        p.rect(x+4+rng()*24,y+9,4,1,'#e7a977');
      }
      for(const x of [0,276]) {
        p.rect(x,0,108,55,ink);p.rect(x+2,2,104,50,'#a24942');
        p.rect(x+4,10,100,33,'#ffc574');
        for(let i=0;i<6;i++) {
          const a=x+2+i*17;
          p.round(a,0,17,18,4,ink);
          p.round(a+1,0,15,16,4,i%2?cream:'#ff6155');
          p.rect(a+2,4,13,2,i%2?'#ffeeb4':'#ffb18c');
        }
        for(let i=0;i<4;i++) stamp(p,i%2?'tea':'bun',x+16+i*25,33,22);
        p.rect(x,43,108,4,'#fff0b1');
      }
      yard.ribbon(p,'小息茶點檔',19,112,'#c03552');
    })};
  }
  function drawBuns(p,s,order) {
    for(const o of s.objects) {
      const danger=o.type==='bomb',bonus=o.type==='star';
      const color=danger?'#df2949':bonus?'#ffba13':'#087e87',r=danger?26:18;
      const fall=Math.max(0,(o.land-s.tick)/(o.land-o.start));
      p.oval(o.x,o.y,12,4,'#75432955');
      if(fall) {
        yard.ring(p,o.x,o.y,r,r,paper,4);
        yard.ring(p,o.x,o.y,r,r,color,2,true);
        p.oval(o.x,o.y,3,2,color);
      }
      const h=9+fall*Math.min(o.y-20,100);
      for(let y=o.y-7;y>o.y-h;y-=6) p.rect(o.x-1,y,2,3,color);
      stamp(p,o.type,o.x,o.y-h,bonus?26:23);
      if(bonus) shine(p,o.x-10,o.y-h-7,3);
    }
    yard.people(p,s,order);
  }
  function track() {
    return {base:paint(384,216,p=>{
      yard.skyline(p,51);
      p.rect(0,51,384,165,'#ffad72');
      p.rect(0,54,384,155,'#f59366');
      const rng=random(109);
      for(let i=0;i<162;i++) p.rect(rng()*384,62+rng()*143,3,1,i%2?'#ffbb84':'#e98158');
      for(const y of [51,210]) {
        p.rect(0,y,384,3,cream);
        p.rect(0,y+3,384,2,'#cb514f');
      }
    })};
  }
  function square() {
    return {base:paint(384,216,p=>{
      yard.lawn(p,51);
      const chalk='#e5f9bd';
      p.path([8,206,8,62,375,62,375,206,8,206],chalk,2);
      for(let i=0;i<48;i++) p.rect(9+i*8,65,4,3,'#ffffcd');
    })};
  }
  function drawLights(p,s,order) {
      box(p,146,2,92,36,'#2d4164',7);
      for(let i=0;i<3;i++) {
        const on=['red','yellow','green'][i]===s.phase;
        p.oval(163+29*i,20,12,12,ink);
        p.oval(163+29*i,20,10,10,(on?['#ff4044','#ffe33d','#26ed75']:['#8a415b','#93804c','#267069'])[i]);
        if(on) {
          p.rect(159+29*i,14,5,3,paper);
          p.rect(157+29*i,17,3,3,cream);
        }
      }
      const label={green:'搶金幣！',yellow:'仲衝得！',red:'停低！'}[s.phase];
      p.text(label,281,23,17,paper,'center',2);
      const glow={green:'#63ffbf',yellow:'#ffe452',red:'#ff3935'}[s.phase];
      for(const x of [1,379]) p.rect(x,55,4,160,glow);
      for(const o of s.cones) {
        const {x,y}=o;
        p.oval(x,y,14,4,'#366161aa');
        box(p,x-12,y-5,25,7,'#db431d',2);
        p.poly([x-10,y-3,x-2,y-24,x+3,y-24,x+11,y-3],ink);
        p.poly([x-8,y-4,x-1,y-23,x+2,y-23,x+9,y-4],'#ff632b');
        p.rect(x-4,y-16,9,4,cream);p.rect(x-6,y-10,13,3,cream);
      }
      for(const o of s.objects) {
        const r=o.gold?10:7,x=o.x,y=o.y-r+Math.sin(6*s.time+o.x);
        p.oval(x,o.y,7,2,'#18474f70');
        p.oval(x,y,r,r+1,ink);p.oval(x,y,r-1,r,'#f99624');
        p.oval(x,y-1,r-2,r-2,'#ffdf43');
        if(o.gold) {star(p,x,y-2,6,cream,'#ed8712');shine(p,x+8,y-9,3);}
        else {p.rect(x-1,y-4,2,6,'#de8017');p.rect(x-3,y-5,2,2,paper);}
      }
      for(const q of s.players) if(s.tick<q.dash && s.phase!=='red') {
        for(let k=1;k<=3;k++) p.oval(q.x-k*q.dir*9,q.y-k*q.dy*9,6-k,4-k,'#fff9beaf');
      }
      yard.people(p,s,order);
  }
  function drawRunning(p,s,order) {
    for(let x=0;x<425;x+=42) {
      const a=x-(s.time*136)%42;
      for(const y of [60,202]) p.path([a,y-3,a+6,y,a,y+3],cream,2);
    }
    for(const o of s.objects) {
      const x=o.x,y=o.gap;
      for(const [top,end] of [[63,y-20],[y+20,205]]) {
        if(end<=top) continue;
        p.rect(x-5,top,14,end-top,'#a0454388');
        p.rect(x-5,top-6,10,end-top+6,ink);
        p.rect(x-3,top-5,6,end-top+4,cream);
        for(let i=top;i<end-4;i+=14) p.rect(x-3,i-3,6,7,'#f24543');
        for(const i of [top-5,end-1]) {
          p.rect(x-7,i-2,14,5,ink);p.rect(x-5,i-1,10,3,'#68bbcd');
        }
      }
      p.oval(x,y,15,13,'#007e6490');
      for(const dx of [-12,6]) p.path([x+dx,y-6,x+dx+6,y,x+dx,y+6],'#b0ff99',3);
      if(o.bonus) {star(p,x,y-1,10,gold,ink);shine(p,x+5,y-9,3,cream);}
    }
    yard.people(p,s,order,q=>{
      if(!q.air && !q.hurt) {
        const a=(s.time*26+q.i)%5;
        p.oval(q.x-14-a,q.y-2-a,3,2,'#ffdf9a');
        p.oval(q.x-19-a,q.y-1,2,1,'#ffedbb');
      }
    });
  }
  function balloons() {
    return {base:paint(384,216,p=>{
      yard.skyline(p,97);
      const rng=random(91);
      for(let i=0;i<32;i++) p.rect(12*i,95,12,7,i%2?'#f05353':paper);
      p.rect(0,102,384,4,'#0960a2');
      Scenery.gradient(p,106,216,['#1399cd','#2abbd6','#44d4da','#31bdea']);
      for(let i=0;i<175;i++) {
        const x=rng()*384,y=106+rng()*109;
        p.rect(x,y,3+rng()*6,1,i%3?'#b5faff85':'#0c7fb881');
        if(i%4===0) p.rect(x-4,y+1,4,1,'#d9ffff');
      }
      for(const x of [0,379]) for(let i=0;i<12;i++) p.rect(x,104+10*i,5,10,i%2?'#fd8987':paper);
      p.rect(0,211,384,5,'#167bb8');
    })};
  }
  function drawBalloons(p,s,order) {
    for(const q of s.players) {
      for(let y=7;y<q.y-14;y+=9) p.rect(q.x,y,1,3,dark[q.i]+'b5');
    }
    if(p.viewer!==undefined) {
      const q=s.players[p.viewer];
      for(let y=4;y<q.y-18;y+=10) {
        p.rect(q.x-2,y,5,7,ink);p.rect(q.x-1,y+1,3,5,gold);
      }
    }
    for(const o of s.objects) {
      stamp(p,o.gold?'goldBalloon':'balloon',o.x,o.y,29);
      if(o.gold) shine(p,o.x+9,o.y-9,3,cream);
    }
    for(const o of s.items) if(s.tick>=o.ready) {
      const x=o.x,y=o.y-6+2*Math.sin(s.time*5);
      const rapid=o.kind==='rapid';
      box(p,x-12,y-12,25,25,rapid?'#fa653b':'#8a40d3',6);
      if(rapid) p.poly([x,y-9,x+7,y-9,x+1,y-2,x+7,y-2,x-5,y+10,x-1,y+2,x-7,y+2],gold);
      else for(const d of [-1,0,1]) bubble(p,x+6*d,y+6*Math.abs(d)-3,3);
      shine(p,x-10,y-9,3);
    }
    for(const shot of s.shots) {
      p.rect(shot.x-1,shot.y,3,8,pale[shot.i]);
      p.oval(shot.x,shot.y,4,4,ink);p.oval(shot.x,shot.y,3,3,colors[shot.i]);
      p.dot(shot.x-1,shot.y-1,cream,2);
    }
    // The gold barrel is the last one painted. The label travels underneath
    // even when four swimmers cross the same horizontal and vertical point.
    yard.people(p,s,order,null,(q,me)=>{
      const {x,y}=q,tint=me?gold:colors[q.i],side=x<24?1:-1;
      p.oval(x,y-5,21,8,'#0e62a7');
      p.oval(x,y-7,20,8,paper);p.oval(x,y-7,18,7,colors[q.i]);
      Classmates.draw(p,order[q.i],x+side*10,y-6,.36,pose(q,s.time),side>0);
      p.rect(x-3,y-16,7,10,ink);p.rect(x-2,y-15,5,8,tint);
      p.rect(x-4,y-16,9,4,ink);p.rect(x-3,y-15,7,2,cream);
      p.round(x-8,y-9,17,7,3,ink);p.round(x-7,y-8,15,5,2,tint);
      p.rect(x-4,y-7,9,3,'#0878b2');p.rect(x-3,y-7,7,2,'#62edff');
      if(q.power) {
        const dx=x-side*12;
        p.text(q.power==='rapid'?'快':'散',dx,y-19,12,gold,'center',2);
        p.rect(dx-7,y-13,14*(q.powerUntil-s.tick)/240,2,gold);
      }
      if(s.tick<q.sprayUntil) for(const d of [-1,1]) bubble(p,x+d*15,y-29,3);
    });
  }
  function flight() {
    const rng=random(51);
    const base=paint(384,216,p=>{
      Scenery.gradient(p,0,216,['#277dd7','#319afb','#4db5fb','#6bcafb','#7edcff','#8fe5fc','#bdfaff']);
      box(p,96,7,192,26,'#175ca6',5);
      p.text('穿過光環',139,21,14,paper);
      for(let i=0;i<2;i++){
        const x=189+48*i;
        p.oval(x,20,7,8,i?gold:paper);p.oval(x,20,5,6,'#175ca6');
        p.text('+'+(i?5:2),x+20,21,14,i?gold:paper);
      }
    });
    const cloud=paint(120,55,p=>Scenery.cloud(p,4,42,102,rng));
    return {base,cloud};
  }
  function puff(p,x,y,t) {
    // One expanding puff per sound. Drift up at the left edge of the field.
    const cx=Math.max(14,x-20-40*t),cy=y-4-(x<64?35:13)*t;
    const r=3+7*Math.sin(t*2.3);
    p.g.globalAlpha=Math.min(1,(1-t)*3);
    for(const [pad,color] of [[1,'#22684d'],[0,'#b3f360']]) {
      p.oval(cx-r*.54,cy,r*.74+pad,r*.75+pad,color);
      p.oval(cx,cy-r*.44,r*.73+pad,r*.63+pad,color);
      p.oval(cx+r*.55,cy+r*.1,r*.66+pad,r*.64+pad,color);
    }
    p.oval(cx,cy+r*.38,r*.82,r*.35,'#80cf43');
    p.oval(cx-r*.45,cy-r*.45,r*.32,r*.18,'#efffc0');
    p.oval(cx+r*1.45,cy+5,2,2,'#a5ed55');
    if(t>.15 && t<.85) p.text('噗',cx,cy-1,12,ink);
    p.g.globalAlpha=1;
  }
  function drawFlight(p,s,order,art) {
    p.g.globalAlpha=.64;
    for(let i=0;i<8;i++) {
      const x=390-((s.time*(14+i%3*3)+i*238)%530);
      p.image(art.cloud,x,46+(i%4)*42,.8+i%2*.32);
    }
    p.g.globalAlpha=1;
    for(let i=0;i<19;i++) p.rect(392-((s.time*82+i*56)%420),46+(i*17)%165,6+i%5,1,'#ffffffa0');
    for(const o of s.objects) {
      const {x,y}=o;
      if(o.kind==='boost') {
        p.oval(x,y,13,13,ink);p.oval(x,y,11,11,'#00a56e');
        p.poly([x,y-9,x+7,y-9,x+2,y-2,x+7,y-2,x-4,y+10,x-1,y+2,x-7,y+2],gold);
        shine(p,x+9,y-8,3,paper);
        continue;
      }
      const passed=o.passes[p.viewer];
      yard.ring(p,x,y,12,16,ink,7);
      yard.ring(p,x,y,12,16,o.gold?'#f18a27':'#0278b0',5);
      yard.ring(p,x,y-1,12,16,o.gold?gold:passed?'#84efac':paper,3);
      if(o.gold) {
        star(p,x,y,7,gold,'#b95a23');
        shine(p,x+8,y-13,4,paper);
      }
    }
    yard.people(p,s,order,null,(q,me)=>{
      const x=q.x,y=q.y-3,fast=s.tick<q.boostUntil;
      for(let i=0;i<3;i++) {
        const n=(fast?32:8)+3*Math.sin(s.time*10+i);
        p.rect(x-14-n,y-3+i*4,n,2,fast?gold:pale[q.i]);
      }
      if(fast) {shine(p,x-26,y-6,4,gold);shine(p,x-42,y+3,3,paper);}
      const slow=q.hitUntil-s.tick;
      if(slow>0) {
        const period=s.game.puffTicks;
        // The belly fills before the first sound, then refills between puffs.
        const delay=s.game.slowTicks%period,elapsed=s.game.slowTicks-slow;
        const swell=elapsed<delay?elapsed/delay:((elapsed-delay)%period)/period;
        if(elapsed>=delay) puff(p,x,y,swell);
        const belly=5+4*swell;
        Classmates.draw(p,order[q.i],x-3,y-4-belly*.4,.38,'ouch');
        p.oval(x,y-9,belly+1,belly,ink);
        p.oval(x,y-9,belly,belly-1,colors[q.i]);
        p.oval(x+2,y-11,2,1,pale[q.i]);
      } else Classmates.draw(p,order[q.i],x-3,y+2,.30,'idle');
      p.poly([x-19,y-4,x+22,y-6,x-2,y+12,x-7,y+5],ink);
      p.poly([x-15,y-3,x+17,y-5,x-2,y+9,x-6,y+4],colors[q.i]);
      p.poly([x-14,y-2,x+16,y-4,x-6,y+3],me?gold:paper);
      p.poly([x-4,y+4,x+16,y-4,x+5,y+8],pale[q.i]);
    });
  }
  function classroom() {
    return {base:paint(384,216,p=>{
      p.rect(0,0,384,216,'#ffcc75');
      for(let i=0;i<24;i++){
        p.rect(i*16,0,2,216,'#e7a65b');
        p.rect(i*16+2,0,2,216,'#ffe5a2');
      }
      box(p,8,5,368,123,'#a35139',5);
      p.rect(11,7,362,117,'#ffc168');
      p.rect(14,10,356,111,ink);
      p.rect(16,12,352,107,'#185451');
      p.rect(18,16,349,102,'#21655f');
      p.rect(18,85,349,33,'#20605a');
      p.rect(6,119,372,4,'#ec8845');
      p.rect(7,119,370,2,'#ffe699');
      p.rect(302,115,18,4,cream);p.rect(302,118,18,1,'#b9abe4');
      p.rect(325,110,23,9,ink);p.rect(326,111,21,5,'#37a3df');p.rect(326,116,21,2,cream);
      p.rect(32,115,12,4,'#ffc2cf');p.rect(47,115,14,4,gold);
      for(const x of [30,354]) {
        shine(p,x,25,3,'#86bda1');
        shine(p,x-6,36,2,'#86bda1');
      }
      p.rect(0,176,384,40,'#ad5c46');
      p.rect(0,179,384,37,'#db8649');
      for(let i=0;i<SEATS;i++){
        const x=i*96;
        p.rect(x+4,170,88,45,ink);
        p.rect(x+5,172,86,44,'#df8447');
        p.rect(x+5,174,86,4,'#f7b45e');
        p.rect(x+6,178,84,35,'#ffda89');
        p.rect(x+6,180,84,2,'#ffe8a9');
      }
    })};
  }
  function memoryBoard(p,s,seat) {
    const reveal=s.phase==='reveal',ready=s.phase==='play';
    const row=s.patterns?.[seat]||s.sequence,len=row.length;
    if(s.patterns && seat===undefined) {
      for(const [i,pattern] of s.patterns.entries()) {
        const x=63+i*86;
        box(p,x-41,47,82,49,'#133e42',4,colors[i]);
        tag(p,i,x,54,true);
        if(reveal) for(const [j,key] of pattern.entries()) {
          action(p,key,x+(j-(len-1)/2)*12.5,79,5);
        } else if(!ready && s.display>=0) action(p,pattern[s.display],x,78,13);
        else p.text(ready?'？':'…',x,79,16,pale[i]);
      }
      const progress=s.display>=0?(s.display+1)+' / '+len:'';
      p.text(ready?'各自照次序撳，答完先揭曉':reveal?'上面係答案，下面係你揀嘅圖案':'望自己嗰格　'+progress,192,106,12,cream);
      return;
    }
    if(s.patterns) tag(p,seat,105,31,true);
    for(let i=0;i<len;i++) {
      const x=192+(i-(len-1)/2)*49;
      box(p,x-20,54,40,39,'#174c4a',5,'#a4e9c1');
      if(reveal || (!ready && s.display===i)) action(p,row[i],x,73,14);
      else p.text('?',x,75,19,'#6fb096');
    }
    p.text(ready?'圓點代表已填，揭曉先計分':reveal?'綠色答啱，紅色答錯':'睇清楚先，唔使撳',192,105,12,cream);
  }
  function chalk(p,s,order,art,seat) {
    const math=s.id==='math',reveal=s.phase==='reveal',ready=s.phase==='play';
    const title=math?reveal?'答案係…':'邊邊大啲？':reveal?'對答案':ready?'到你喇！':'記住次序！';
    p.text(math?(s.index+1)+' / '+s.game.questions:s.sequence.length+' 個',58,31,12,'#affddc');
    p.text(title,192,32,18,ready?gold:paper);
    if(ready) {
      const duration=math?2.35:s.sequence.length*.62+1.2;
      p.rect(293,28,48,6,'#153f4d');
      p.rect(294,29,46*Math.min(1,s.left/duration),4,s.left<.7?'#ff7156':'#8befb8');
    }
    if(math) {
      p.text(s.question[0],96,73,24,paper);
      p.text(s.question[1],288,73,24,paper);
      p.text(reveal?({1:'>',2:'<',4:'='})[s.answer]:'?',192,72,30,gold);
      for(const [i,bit] of [LEFT,ACTION,RIGHT].entries()) {
        const x=96+i*96;
        if(reveal && s.answer===bit) p.oval(x,102,13,13,gold);
        action(p,bit,x,101,9);
      }
    } else memoryBoard(p,s,seat);
    for(const q of s.players) {
      const x=seatX(q.i);
      Classmates.draw(p,order[q.i],x,177,.68,pose(q,s.time));
      tag(p,q.i,x-35,151);
      if(math) {
        if(q.answer && reveal) {
          action(p,q.answer,x-18,195,11);
          const ok=q.answer===s.answer;
          p.text(ok?'答啱':'答錯',x+13,197,13,ok?'#006345':'#a4283b');
        } else p.text(q.answer?'揀好喇！':reveal?'未作答':'諗緊…',x,196,14,ink);
      } else {
        const n=s.sequence.length;
        for(let i=0;i<n;i++) {
          const a=x+(i-(n-1)/2)*13;
          p.oval(a,195,6,6,'#d49b5c');
          if(reveal && q.answers[i]) {
            action(p,q.answers[i],a,194,5);
            const correct=q.answers[i]===(s.patterns?.[q.i]||s.sequence)[i];
            p.rect(a-5,204,10,3,correct?'#0b9261':'#b51e41');
          } else if(ready && i<q.answers.length) {
            p.oval(a,195,5,5,dark[q.i]);p.oval(a,195,2,2,paper);
          } else if(i===q.answers.length && ready) p.oval(a,195,6,6,paper);
        }
      }
    }
  }
  function stage() {
    const rng=random(842);
    return {base:paint(384,216,p=>{
      Scenery.gradient(p,0,216,['#332c77','#583599','#783f9e','#9f4694','#c75a8b','#f48984']);
      for(let i=0;i<80;i++) p.dot(rng()*384,rng()*216,'#ffe5a97d',1);
      for (const x of [27,357]) {
        p.poly([x-6,0,x+6,0,x+68,210,x-68,210],'#ffaa7452');
        p.rect(x-9,0,18,10,ink);p.rect(x-7,8,14,4,gold);
      }
      for(let i=0;i<SEATS;i++){
        const y=laneY(i)-13;
        p.round(57,y-18,342,36,8,ink);
        p.round(59,y-16,342,32,7,'#26316a');
        p.rect(85,y,300,1,'#535393');
        for(let j=0;j<9;j++) p.rect(93+j*32,y-3,2,7,'#6661a0');
      }
      p.text('跟住拍子撳！',192,25,18,cream,'center',2);
      stamp(p,'note',117,24,20); stamp(p,'note',267,24,20);
    })};
  }
  function rhythm(p,s,order) {
    for(const q of s.players) {
      const y=laneY(q.i)-13;
      const pulse=.5+.5*Math.cos(s.time*4*Math.PI);
      Classmates.draw(p,order[q.i],31,y+17,.55,pose(q,s.time),false);
      tag(p,q.i,14,y+12);
      p.oval(86,y,16+Math.round(pulse*2),16+Math.round(pulse*2),q.hurt?'#ff7873':q.good?'#ffeb64':paper);
      p.oval(86,y,14,14,ink);
      if(q.cd>0) action(p,q.key,86,y,10);
      for (const o of s.objects) {
        const x=86+(o.at-s.time)*128;
        if(x<53 || x>398 || o.taken[q.i]) continue;
        action(p,o.key,x,y,11);
      }
      for(let i=0;i<36;i++) {
        const height=1+Math.round(3*pulse+Math.sin(s.time*7+i)*1.7);
        p.rect(62+i*9,y+22-height,6,height,pale[q.i]);
      }
    }
  }
  const drawPranks=prankArt({stamp,beachBall,dark,pale,gold});
  const yard=yardArt({tag,box,actor,colors,pale,dark,gold});
  const renderers={
    ...festivalArt({stamp,box,pose,colors,pale,dark,gold,yard}),
    shells:[beach,drawShells],buns:[plaza,drawBuns],lights:[square,drawLights],
    hurdles:[track,drawRunning],balloons:[balloons,drawBalloons],flight:[flight,drawFlight],
    memory:[classroom,chalk],math:[classroom,chalk],music:[stage,rhythm]
  };
  class Screen {
    constructor(canvas,s,order,seat,viewer) {
      this.p=new Pen(canvas);
      this.p.viewer=viewer;
      this.seat=seat;
      this.order=order.slice();
      this.art=renderers[s.id][0](viewer);
      if(!s.game.bounds) markLane(this.art.base,s.id,viewer);
      this.paint=renderers[s.id][1];
    }
    draw(s) {
      const p=this.p;
      p.image(this.art.base,0,0);
      this.paint(p,s,this.order,this.art,this.seat);
      if(s.game.trick) tricks(p,s);
      if(s.game.prank) drawPranks(p,s);
      for(const f of s.fx) {
        const y=Math.max(9,f.y-f.age*30),x=Math.max(10,Math.min(374,f.x));
        if(f.value>0) sparkle(p,x,y,f.age);
        const color=f.value<0?'#ffb1ac':f.value>1?gold:paper;
        p.text((f.value>0?'+':'')+f.value,x,y,14,color,'center',2,dark[f.seat]);
      }
    }
  }
  return { Screen };
})();
