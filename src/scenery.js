// Layered pixel scenery for the school and the islands around it.
const Scenery = (() => {
  'use strict';
  const {paint, Pen, random, paper, cream, ink, shine} = Pixels;
  const sky = ['#2798ee','#33a8f6','#3bb4fa','#48bffc','#55cafd','#63d4fe','#75ddff','#85e5ff','#9aeaff','#adf1ff','#c1f6ff'];
  const pick=(a,r)=>a[Math.floor(r()*a.length)];
  function gradient(p,top,end,colors) {
    const h=(end-top)/colors.length;
    colors.forEach((c,i)=>p.rect(0,Math.floor(top+i*h),p.c.width,Math.ceil(h+1),c));
  }
  function cloud(p,x,y,size,rng) {
    const l = [], pale='#ddf5ff', shade='#a3ddfb';
    let max=0;
    for(let i=0;i<size;i+=2+Math.ceil(size*.06*rng())) {
      const r = Math.round((.08+.17*rng())*size*Math.min(1,.36+Math.sin(Math.PI*i/size)));
      max=Math.max(r,max);
      l.push([x+i,y-Math.floor(r*.5),r]);
    }
    // Restrict the bottom of each cumulus to a stepped shelf.
    p.g.save(); p.g.beginPath(); p.g.rect(x-size, y-size, size*3, size+1); p.g.clip();
    for(const [dx,dy,r] of l) p.oval(dx,dy,r,r,shade);
    for(const [dx,dy,r] of l) p.oval(dx-1,dy-2,r,r,pale);
    for(const [dx,dy,r] of l) p.oval(dx-2,dy-4,r,r,paper);
    for(let i=2;i<l.length;i+=2) {
      const [dx,dy,r] = l[i];
      p.oval(dx,y-1,Math.ceil(r*.87),Math.ceil(r*(.15+rng()*.56)),pale);
      p.oval(dx-2,y+2,Math.ceil(r*.76),Math.ceil(r*.48),shade);
    }
    p.g.restore();
    p.rect(x+1,y+1,size-4,1,shade); p.rect(x+4,y+2,size*.73,1,pale);
    for(let k=0;k<4;k++) {
      const offset = Math.floor(rng()*(size+16))-8;
      p.rect(x+offset,y+4+Math.round(rng()*4),3+rng()*max,.8,pale);
    }
  }
  function hills(p,w,sea,rng) {
    const offset = Math.round(sea*.12);
    for(const [hue,shade,light,f] of [['#79ccec','#5fb5e0','#a4e3ee',.82],['#4fb9ce','#379bc4','#71d6c9',1],['#2faea7','#21899b','#68c672',1.33]]) {
      let y = 1, prev=0;
      for(let x=0;x<w;x++) {
        y = (rng()-.5)*1.65+y*.96;
        const u=x/w;
        const v=Math.cos(u*11*f+f*3)*.42+Math.sin(u*24*f+.75)*.3+.5;
        const d = Math.round((offset/f)*(v+.58) + y+1);
        const top=sea-d;
        p.rect(x,top,1,d,hue);
        if(d<prev || x%7===0) p.rect(x,top,1,2+Math.floor(rng()*(Math.min(7,d))),light);
        if(Math.sin(u*80+f*4)>.15) p.rect(x,top+3,1,d-3,shade);
        if(d>0) p.rect(x,sea-2,1,2,shade);
        prev=d;
      }
    }
    // Ferry piers and the distant apartment blocks.
    for(let i=0;i<w/8;i++) {
      const x=Math.floor(rng()*w);
      if((x>w*.63 && x<w*.8) || x<w*.23) continue;
      const h=4+Math.floor(rng()*14), a=4+Math.floor(rng()*6);
      p.rect(x,sea-h,a,h,'#89cfe0');
      p.rect(x,sea-h,2,h,'#bff4f2'); p.rect(x,sea-h,a,1,'#ecfff5');
      for(let y=sea-h+2;y<sea-1;y+=3) p.rect(x+3,y,a-3,1,'#59aecf');
    }
    p.rect(0,sea-1,w,1,'#c3efdb');
  }
  function water(p,sea,end,rng) {
    const w=p.c.width;
    gradient(p,sea,end,['#2e96d0','#29aadd','#2cbde3','#32cde8','#38dae6','#3ce1e0','#60e6d4','#a6f3c9']);
    for(let i=0;i<w*.85;i++) {
      const x=Math.round(rng()*w), y=sea+Math.floor((end-sea)*rng());
      p.rect(x,y,2+Math.round(rng()*10),1,pick(['#aaf8f3','#f9fff1','#65e3f4','#56d8f4','#23b6cc'],rng));
    }
  }
  function sail(p,x,y,s=1) {
    const a=paint(28,28,q=>{
      q.rect(13,2,1,21,'#236294');
      q.poly([4,21,14,3,13,21],paper); q.poly([15,20,15,8,24,20],cream);
      q.poly([6,19,12,9,10,19],'#c1e6f4');
      q.poly([14,2,20,3,14,5],'#ff594b');
      q.poly([2,22,27,22,22,26,7,26],'#1c5791');
      q.rect(7,23,15,1,'#ff9769'); q.rect(1,26,23,1,paper);
    });
    p.image(a,x,y-27*s,s);
  }
  function lighthouse(p,x,y) {
    const wall='#fff7e0', shadow='#b6c6eb', red='#f7564e';
    p.oval(x,y,28,3,'#198489');
    p.oval(x,y-2,20,4,'#45817a');
    p.oval(x,y-4,17,3,'#61c268');
    p.poly([x-10,y-4,x-6,y-42,x+6,y-42,x+10,y-4],'#256391');
    p.poly([x-8,y-4,x-5,y-41,x+5,y-41,x+9,y-4],shadow);
    p.poly([x-8,y-4,x-5,y-41,x+1,y-41,x+4,y-4],wall);
    for (const [a,b] of [[-14,8],[-32,6]]) {
      p.rect(x-b,y+a,b*2+1,8,'#ce414c'); p.rect(x-b,y+a,b+3,8,red);
    }
    p.rect(x-2,y-23,3,5,'#38658a');
    p.rect(x-9,y-44,19,4,'#285386'); p.rect(x-6,y-53,13,10,'#375584');
    p.rect(x-4,y-51,9,7,'#ffeb87'); p.rect(x-1,y-52,2,8,'#ce5e46');
    p.poly([x-9,y-52,x,y-61,x+10,y-52],'#a33d63');
    p.poly([x-7,y-53,x,y-60,x+6,y-53],red);
    p.rect(x,y-64,1,6,'#394e7c');p.dot(x-1,y-65,'#f74353',3);
    p.rect(x-15,y-4,29,1,'#386e8b');
  }
  function windows(p,x,y,n) {
    for(let a=0;a<n;a++) {
      const b=x+a*15;
      p.rect(b,y,12,13,'#d98968'); p.rect(b+1,y+1,10,11,paper);
      p.rect(b+2,y+1,8,10,'#3c70b0'); p.rect(b+3,y+2,7,7,'#64c9e9');
      p.poly([b+3,y+7,b+8,y+2,b+10,y+2,b+3,y+9],'#a5edee');
      p.rect(b+5,y+1,1,11,'#fff1cd'); p.rect(b+2,y+4,8,1,'#315686');
      p.rect(b-1,y+12,14,1,'#fff4d1'); p.rect(b,y+14,12,1,'#edb780');
    }
  }
  function school(p,cx,floor) {
    const red='#dc4454', roof='#fb7050', shadow='#ab3f51', wall='#fff1bf', brick='#edac70';
    const x=cx-106, y=floor-56;
    p.rect(x,y,176,58,'#aa6070'); p.rect(x+1,y,174,56,wall);
    p.rect(x+1,y+1,174,6,brick); p.rect(x+1,y+22,174,3,brick);
    p.rect(x+1,y+40,174,3,brick); p.rect(x+1,y+41,174,1,'#fff9d0');
    p.rect(x+1,y+4,174,1,'#d18064');
    for(let j=0;j<3;j++) windows(p,x+4,y+8+j*18,11);
    p.poly([x-3,y,x+10,y-13,x+166,y-13,x+180,y],shadow);
    p.poly([x,y-2,x+11,y-12,x+163,y-12,x+177,y-2],red);
    p.rect(x+10,y-12,154,2,'#ffad64');
    for(let i=0;i<26;i++) p.line(x+11+i*6,y-10,x+5+i*6,y-4,roof,2);
    p.rect(x-3,y,182,2,'#833f57'); p.rect(x-4,y-2,184,2,roof);
    // Recess time, a gable clock and a waving pennant.
    p.rect(cx-22,y-10,45,66,'#9c5663');
    p.rect(cx-20,y-10,41,65,brick);
    p.rect(cx-17,y-9,35,63,wall);
    p.rect(cx-2,y-52,2,35,'#534371');
    p.rect(cx-1,y-51,1,31,paper);
    p.poly([cx,y-51,cx+8,y-51,cx+15,y-47,cx+24,y-48,cx+19,y-43,cx+21,y-38,cx+15,y-37,cx+7,y-41,cx,y-41],'#be3a5c');
    p.poly([cx,y-50,cx+8,y-50,cx+15,y-46,cx+22,y-47,cx+18,y-43,cx+19,y-39,cx+15,y-39,cx+7,y-42,cx,y-42],'#ff6250');
    p.rect(cx+3,y-48,3,4,'#ffe474');
    p.poly([cx-26,y-5,cx,y-30,cx+27,y-5],shadow);
    p.poly([cx-22,y-5,cx,y-25,cx+23,y-5],brick);
    p.poly([cx-17,y-6,cx,y-22,cx+18,y-6],wall);
    p.path([cx-26,y-8,cx,y-31,cx+25,y-8],red,2);
    p.path([cx-26,y-10,cx,y-33,cx+26,y-10],roof,2);
    p.path([cx-26,y-11,cx,y-34,cx+26,y-11],'#ffba72');
    p.oval(cx,y-4,12,12,'#b8614b'); p.oval(cx,y-5,11,11,'#39619b'); p.oval(cx,y-5,9,9,cream);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      p.dot(cx+Math.cos(a)*7,y-5+Math.sin(a)*7,'#23517c');
    }
    p.path([cx-4,y-9,cx,y-5,cx+4,y-8],'#1d3c68',2); p.dot(cx,y-5,red,2);
    p.rect(cx-20,y+10,41,3,brick);
    windows(p,cx-13,y+15,2);
    p.rect(cx-22,y+30,45,4,shadow); p.rect(cx-22,y+29,45,3,roof);
    p.rect(cx-16,y+34,33,24,brick); p.rect(cx-12,y+36,25,20,'#4279aa');
    p.rect(cx-11,y+37,23,8,'#56c9dc'); p.rect(cx-1,y+35,2,23,wall);
    p.rect(cx-17,y+54,35,2,'#cb876f');
  }
  const greens = [
    ['#207874','#229358','#43b550','#8bd545','#d3ed5d'],
    ['#106a73','#127c65','#1ca45e','#5bc849','#b5e254'],
    ['#166390','#19746c','#12a277','#41bc5a','#7edd5c']
  ];
  function bush(p,x,y,r,rng,colors=greens[0]) {
    p.oval(x,y,r,r*.76,colors[0]);
    p.oval(x,y-2,r-1,r*.7,colors[1]);
    const pieces = [];
    for(let k=0;k<12;k++) {
      const a=Math.PI*2*k/12;
      const size=r*(.22+rng()*.19);
      const xx=Math.round(x+Math.cos(a)*r*.76), yy=Math.round(y+Math.sin(a)*r*.57);
      pieces.push([xx,yy,size]);
      p.oval(xx,yy,size,size*.91,colors[0]);
    }
    for(const [a,b,s] of pieces) {
      p.oval(a,b-1,s*.89,s*.74,b<y+1?colors[2]:colors[1]);
      if(b<y+r*.43) p.oval(a-1,b-s*.52,s*.73,s*.43,b<y?colors[3]:colors[2]);
    }
    p.oval(x-1,y-r*.25,r*.77,r*.45,colors[2]);
    for(let i=0;i<r*1.8;i++) {
      const a=rng()*Math.PI*2, v=rng()*.83;
      const xx=Math.floor(x+Math.cos(a)*r*v), yy=Math.floor(y+Math.sin(a)*r*v*.76-r*.16);
      const j = (yy<y-r*.26?3:2) + (rng()>.76?1:0);
      p.rect(xx,yy,1+rng()*3,1+rng(),colors[j]);
      if(rng()>.55) p.rect(xx+2,yy-1,2,1,colors[j]);
    }
    for(const [a,b,s] of pieces) if(b<y-r*.25) {
      p.rect(a-s*.55,b-s*.83,s*.66,1,colors[4]); p.dot(a-1,b-s*.83-1,colors[4]);
    }
  }
  function tree(p,x,y,r,rng) {
    const a=y-r*1.4;
    p.rect(x-4,a,9,r*1.5,'#654365'); p.rect(x-3,a,5,r*1.5,'#9f6250');
    p.line(x-1,a+r*.8,x+r*.72,a,'#654365',3);
    p.line(x-1,a+r*.88,x-r*.6,a,'#7d514c',2);
    p.rect(x-2,a,1,r*1.25,'#d7864f');
    bush(p,x-r*.52,a,r*.76,rng,greens[2]);
    bush(p,x+r*.48,a,r*.79,rng,greens[1]);
    bush(p,x,a-r*.59,r,rng,greens[0]);
  }
  function fence(p,w,y) {
    for(let i=0;i<w;i+=8) {
      p.rect(i,y-16,2,17,'#2486aa'); p.rect(i,y-15,1,14,'#b4eeee');
    }
    for(let i=0;i<w;i+=32){
      p.rect(i-1,y-20,5,23,'#48739e');
      p.rect(i,y-20,3,22,'#91d1da');p.rect(i,y-19,1,21,paper);
      p.rect(i-1,y-20,5,2,'#fff7ed');
    }
    p.rect(0,y-17,w,3,'#2c759d'); p.rect(0,y-17,w,1,paper);
    p.rect(0,y-5,w,2,'#4194b8'); p.rect(0,y-5,w,1,'#d4fffd');
  }
  function track(p,w,h,y,rng) {
    p.rect(0,y,w,h-y,'#ef9e5f');
    p.rect(0,y,w,3,'#f6bc69');
    gradient(p,y+3,h,['#ffd77d','#ffdb83','#ffdf8f','#ffe296','#ffe79e']);
    for(let i=0;i<(h-y)*w/95;i++) {
      const x=rng()*w, b=y+4+rng()*(h-y-4);
      p.rect(x,b,Math.ceil(rng()*4),1,pick(['#ffc977','#f8b869','#fff0b0','#fff4b8'],rng));
    }
    for (const dy of [.18,.26,.64,.70]) {
      p.rect(0,y+dy*(h-y),w,dy===.64?3:2,'#fff6d6');
    }
    for(let i=-3;i<=3;i++) {
      p.line(w*.5+i*w*.21,y+(h-y)*.26,w*.5+i*w*.23,y+(h-y)*.64,'#fff6d6',2);
    }
  }
  function flowers(p,x,y,w,h,rng) {
    for(let a=0;a<w;a+=4) {
      const b=y+(a/w)*h*(a/w)+Math.round(rng()*5);
      p.rect(x+a-4,b+1,8,h,'#19966a');
      p.oval(x+a,b,7,5,pick(['#9cd93b','#64c53d','#62b936'],rng));
      p.rect(x+a,b-4,4,1,'#ddef60');
      p.line(x+a,b+3,x+a+3,b,'#158f68');
      p.rect(x+a-1,b+6,4,1,'#46b14e');
      if(rng()>.4){
        const hue=pick([paper,'#ff6f67','#ffce33','#ff8ea7'],rng);
        p.rect(x+a-2,b-3,5,3,hue); p.rect(x+a-1,b-4,3,5,hue);
        p.dot(x+a,b-2,'#ffac2e');
      }
    }
  }
  function flags(p,w,h) {
    const k=Math.min(w*.38,235);
    const y=x=>Math.round(11+Math.sin(Math.PI*x/k*.87)*19-45*x/k);
    for(let i=0;i<k;i++) {
      p.rect(i,y(i),1,2,'#4477a7');
      p.rect(w-1-i,y(i),1,2,'#4477a7');
    }
    let i=0;
    for(let a=6;a<k-11;a+=17) {
      for(const flip of [false,true]) {
        const x=flip?w-a-1:a, d=flip?-1:1;
        const c=['#ff665c','#ffdf53','#26cca4','#fff6d6','#f5779d'][(i+(flip?2:0))%5];
        p.poly([x,y(a)+2,x+13*d,y(a+13)+2,x+8*d,y(a+6)+16],c);
        p.line(x+d,y(a)+2,x+11*d,y(a+12)+2,'#fff4c1');
        p.line(x+2*d,y(a)+4,x+6*d,y(a+6)+11,'#fff6d27a');
      }
      i++;
    }
  }
  function landscape(w,h,mode='school') {
    const rng=random(8179);
    const narrow=w/h<1.15, home=mode==='school', beach=mode==='beach';
    const ground=Math.round(h*(home?(narrow?.775:.74):beach?.60:.59));
    const sea=Math.round(h*(home?(narrow?.65:.57):beach?.405:.445));
    const base=paint(w,h,p=>{
      gradient(p,0,sea,sky);
      for(let i=0;i<w/8;i++) {
        const x=rng()*w,y=rng()*sea;
        p.rect(x,y,rng()*7+1,1,'#ffffff45');
      }
      for(let x=-60;x<w+80;x+=Math.ceil(rng()*47+57))
        cloud(p,x,sea-13-Math.round(rng()*33),68+Math.floor(rng()*53),rng);
      cloud(p,-22,sea*.59,Math.round(w*.24),rng);
      cloud(p,Math.round(w*.81),sea*.56,Math.round(w*.24),rng);
      cloud(p,Math.floor(w*.11),sea*.34,Math.min(60,Math.floor(w*.14)),rng);
      cloud(p,Math.floor(w*.75),sea*.21,Math.min(65,Math.floor(w*.15)),rng);
      if(narrow) {
        cloud(p,Math.floor(w*.3),sea*.7,70,rng);
        cloud(p,Math.floor(w*.65),sea*.73,90,rng);
      }
      hills(p,w,sea,rng);
      water(p,sea,ground+2,rng);
      lighthouse(p,w*.868,sea+4);
      sail(p,w*.692,sea+19,w<400?.75:1);
      sail(p,w*.38,sea+9,.52);
      if(!beach) {
        if(home || mode==='field') {
          school(p,Math.round(w*(narrow?.14:.136)),ground-9);
          tree(p,6,ground,home?31:17,rng);
          tree(p,Math.round(w*.253),ground,home?20:13,rng);
          tree(p,w-1,ground,home?35:20,rng);
          tree(p,w*.938,ground,home?17:12,rng);
          for(let x=0;x<w;x+=12) {
            if(x>w*.28 && x<w*.88) continue;
            bush(p,x,ground-8,9+Math.round(4*rng()),rng,greens[x%2]);
          }
        }
        fence(p,w,ground-3);
        p.rect(0,ground-3,w,3,'#67bd40');
        for(let x=0;x<w;x+=4) p.rect(x,ground-4,2+rng()*2,2,'#b0e453');
        track(p,w,h,ground,rng);
        if(home) {
          for(let x=0;x<w;x+=9) {
            if(x>w*.26 && x<w*.93) continue;
            bush(p,x,ground-3,5+Math.round(5*rng()),rng);
          }
          flags(p,w,h);
        }
      } else {
        gradient(p,ground,h,['#ffde96','#ffe69e','#ffdf8f','#fdd47a','#ffc367']);
        for(let x=0;x<w;x++){
          const a=Math.sin(x*.1)*2+Math.sin(x*.32)*1.2;
          p.rect(x,ground-4,1,7+a,'#a2f4e6');
          p.rect(x,ground+a,1,3,paper);
        }
        for(let i=0;i<w/2;i++) p.rect(rng()*w,ground+8+rng()*(h-ground-8),1+rng()*4,1,pick(['#f9b75e','#fff3bb','#ffc270'],rng));
      }
    });
    return {base,ground,sea};
  }
  function twinkle(p,scene,t) {
    const w=p.c.width;
    for(let i=0;i<9;i++){
      const a=Math.sin(t*2.6+i*4.7);
      if(a>.35) shine(p,w*(.32+((i*13)%31)/56),scene.sea+5+(17*i)%(scene.ground-scene.sea-11),Math.round(a*2));
    }
    for(const [x,y] of [[.065,.28],[.31,.22],[.696,.27],[.93,.4]]) {
      const u=Math.round(t*1.7)%5;
      const a=Math.round(x*w)+u,b=Math.round(y*scene.sea)+Math.round(1.6*Math.sin(t*3+x*10));
      p.path([a-4,b,a-2,b,a,b+2,a+2,b,a+4,b],paper);
    }
  }
  class Home {
    constructor(canvas) {
      this.canvas=canvas;
    }
    resize(width,height) {
      const unit = Math.min(width/306,height/320);
      // Preserve square pixels while leaving room for the menu on very tall phones.
      const h = Math.min(780,Math.round(height/unit)), w=Math.min(1160,Math.round(width/unit));
      if (this.scene && this.canvas.width===w && this.canvas.height===h) return;
      this.canvas.width=w; this.canvas.height=h;
      this.p = new Pen(this.canvas);
      this.scene=landscape(w,h);
      const rng=random(228);
      this.edge = paint(Math.ceil(w*.19),40,q=>flowers(q,-2,9,q.c.width,33,rng));
    }
    confetti(time) {
      const p=this.p, w=p.c.width,h=p.c.height;
      const colors=['#fff397','#ff7663','#fffaf4','#42ebca','#77c5ff','#ff78ae'];
      const rng=random(4905);
      for(let i=0;i<130;i++) {
        const x=rng()*w+Math.cos(i+time*4)*8;
        const y=h*((.34+rng()*.19)*time-rng()*1.1);
        if(y<0||y>h+6) continue;
        if(i%11===0) shine(p,x,y,4,'#fff2a1');
        else p.rect(x,y,Math.round(1+3*Math.abs(Math.cos(time*7+i))),5,colors[i%colors.length]);
      }
    }
    draw(t,showClassmates,still) {
      const p=this.p, w=p.c.width,h=p.c.height;
      p.image(this.scene.base,0,0);
      twinkle(p,this.scene,t);
      if(showClassmates) {
        const portrait=w/h<.815;
        const inside=w/h<1.15?.215:.231;
        const floor = Math.round(h*(portrait?.892:.875));
        const scale = portrait ? Math.min(1.37,w/264) : Math.min(1.43,w/(w/h<1.15?441:381));
        const positions = portrait ?
          [[0,.14,scale*.78,0],[3,.38,scale*.74,5],[2,.62,scale*.7,6],[1,.86,scale*.77,0]] :
          [[3,.082,scale*.78,5],[0,inside,scale*.94,-2],[2,.918,scale*.78,6],[1,1-inside,scale*.94,-3]];
        for(const [n,u,k,offset] of positions) {
          const x=Math.round(u*w), y=floor+offset;
          const phase=(t+n*.83)%4.3;
          const jumping=!still && phase<.67;
          const lift=jumping ? Math.round(12*Math.sin(phase*Math.PI/.67)) : 0;
          const pose=jumping?'yay':phase>3.8 && phase<3.98?'blink':'idle';
          const dy=!still&& Math.sin(t*3+u*7)>.33 ? 1 : 0;
          p.oval(x,y,Math.round(21*k)-lift*.44,4*k,'#e59a58');
          p.oval(x,y,Math.round(13*k)-lift*.34,2*k,'#ce815a');
          Classmates.draw(p,n,x,y-lift-dy,k,pose,u>.5);
          if(lift>1) {
            shine(p,x+26*k,y-53*k,4,'#fff39a');
            shine(p,x-28*k,y-34*k,3,paper);
          }
        }
      }
      p.image(this.edge,0,h-32);p.image(this.edge,w-this.edge.width,h-32,1,true);
    }
  }
  return {landscape,twinkle,gradient,cloud,tree,flags,Home};
})();
