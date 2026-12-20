// Pixel scenery and animated props for the six school festival events.
function festivalArt({stamp,box,pose,colors,pale,dark,gold,yard}) {
  const {ink,paper,cream,paint,shine,bubble,star,random}=Pixels;
  const {LEFT,ACTION,RIGHT}=Recess;

  const {ribbon,ring,people}=yard;
  function school() {
    return {base:paint(384,216,p=>{
      yard.lawn(p,55);
      const chalk='#caf4b5';
      p.path([9,207,9,66,374,66,374,207,9,207],chalk,2);
      p.rect(191,66,2,141,chalk);
      ring(p,192,137,43,32,chalk);
      p.oval(192,137,4,3,chalk);
      for(const x of [10,374]) {
        const dx=x<192?1:-1;
        p.path([x,98,x+37*dx,98,x+37*dx,175,x,175],chalk,2);
      }
    })};
  }
  function parcel(p,s,order) {
    const {owner,recipient,passTo}=s,flying=recipient>=0;
    const q=s.players[owner],to=s.players[recipient];
    const label=s.burst?'嘭！'+(owner+1)+'P 中招！':flying?
      (recipient+1)+'P　開盾擋！':(owner+1)+'P　'+(passTo>=0?'傳畀 '+(passTo+1)+'P！':'追人傳炸彈！');
    ribbon(p,label,16,150,s.burst?'#bf3441':dark[owner]);
    if(!flying && !s.burst) {
      ring(p,q.x,q.y,s.game.reach,s.game.reach,'#8a312e80',3,true);
      ring(p,q.x,q.y,s.game.reach,s.game.reach,'#fff7b6',1,true);
      if(passTo>=0) {
        const t=s.players[passTo];
        p.line(q.x,q.y-9,t.x,t.y-9,ink,4);
        p.line(q.x+1,q.y-8,t.x+1,t.y-8,gold,2);
        ring(p,t.x,t.y-14,17,18,'#ff4930',3);
      }
    }
    people(p,s,order,a=>{
      if(a.shield) {
        ring(p,a.x,a.y-16,18,18,'#0983ca',4);
        ring(p,a.x,a.y-16,18,18,'#cfffff');
        shine(p,a.x-12,a.y-29,3);
      }
    });
    const v=flying?s.flight/s.game.throwTicks:0;
    const x=flying?q.x+(to.x-q.x)*v:q.x;
    const y=Math.max(16,(flying?q.y+(to.y-q.y)*v:q.y)-44-26*Math.sin(Math.PI*v));
    if(s.burst) {
      star(p,x,y+12,33,'#fa6742');star(p,x,y+12,20,gold);
      for(let i=0;i<9;i++) shine(p,x+Math.cos(i*2.4)*36,y+12+Math.sin(i*2.4)*29,3);
    } else {
      stamp(p,'bomb',x,y,27);
      shine(p,x+7,y-9,3,gold);
      if(!flying) p.poly([x-4,y+11,x+5,y+11,x,y+16],ink);
    }
  }
  function cave() {
    const rng=random(123);
    return {base:paint(384,216,p=>{
      Scenery.gradient(p,0,216,['#201d47','#392d67','#4f4279','#725079','#d07965']);
      for(let i=0;i<25;i++) {
        const x=i*17,y=rng()*45;
        p.poly([x-4,0,x+10,y,x+20,0],'#281e4c');
        p.poly([x+1,0,x+10,y-5,x+9,0],'#443061');
      }
      for(let i=0;i<55;i++) {
        const x=rng()*384,y=rng()*132;
        p.rect(x,y,rng()*6+1,1,'#b586bf7d');
      }
      for(let y=49;y<216;y+=23) for(let x=(y%2?-16:0);x<384;x+=38) {
        p.rect(x,y,38,23,'#453055');
        p.round(x+1,y+1,36,21,3,'#594069');
        p.round(x+1,y+1,36,18,3,rng()<.42?'#926484':'#856080');
        p.rect(x+4,y+1,31,1,'#b37791');
        p.rect(x+5+13*rng(),y+7,6,2,'#704d71');
      }
      for(const x of [0,23,65,305,350,370]) {
        const h=rng()*21+10;
        p.poly([x,52,x-4,40,x+4,42-h,x+11,39,x+8,51],ink);
        p.poly([x+1,50,x-2,39,x+4,46-h,x+9,39,x+7,49],'#41d9dc');
        p.poly([x,40,x+4,46-h,x+4,49],'#c8fcfa');
        shine(p,x+5,45-h,3);
      }
      ribbon(p,'紅骷髏就放手！',17,138,'#672e79');
    })};
  }
  function treasure(p,s,order) {
    for(const o of s.objects) {
      const x=o.x+(o.warn?Math.round(Math.sin(s.time*31)*2):0),y=o.y;
      const tint=o.value===5?gold:'#baedff';
      p.oval(o.x,y,17,6,'#44273b88');
      ring(p,o.x,y,21,9,o.warn?'#ff7251':tint,2,true);
      stamp(p,'chest',x,y-12,31);
      if(o.value===5) {star(p,x+10,y-23,6,gold);shine(p,x-10,y-21,3);}
      if(o.by<0) p.text('+'+o.value,x,y-33,12,tint,'center',2);
    }
    people(p,s,order);
    for(const o of s.objects) if(o.by!==-1) {
      const q=s.players[o.by],x=Math.max(23,Math.min(361,q.x)),y=q.y-39;
      box(p,x-22,y-5,44,10,pale[q.i]);
      p.rect(x-20,y-3,Math.ceil(o.work/s.game.unlock*40),6,o.warn?'#da2048':dark[q.i]);
      if(o.warn) {
        const a=x+(x>320?-32:32);
        box(p,a-11,y-11,23,22,'#e62a38',5);
        p.oval(a,y-2,7,6,cream);p.rect(a-4,y+2,9,5,cream);
        for(const k of [-4,1]) p.rect(a+k,y-3,4,4,ink);
        p.rect(a,y+3,1,4,ink);
      }
    }
  }
  function pier() {
    const rng=random(451);
    const scene=Scenery.landscape(384,178,'beach');
    return {base:paint(384,216,p=>{
      p.image(scene.base,0,-23);
      p.rect(0,42,384,174,ink);
      for(let i=0;i<26;i++) {
        const y=44+i*7;
        p.rect(0,y,384,6,i%2?'#e89c57':'#fac273');
        p.rect(0,y,384,1,'#ffe199');
        for(let j=i*11%46;j<384;j+=49) {
          p.rect(j,y,1,6,'#a25531');p.rect(j+3,y+2,2,1,'#c57843');
        }
      }
      box(p,49,78,286,96,'#116694',5);
      p.g.save();p.g.beginPath();p.g.rect(52,83,280,87);p.g.clip();
      Scenery.gradient(p,83,170,['#2198c3','#25bdd6','#48d9db','#36ccdd','#179ac7']);
      p.g.restore();
      for(let i=0;i<115;i++) p.rect(56+rng()*265,86+rng()*80,2+rng()*11,1,'#b2fcff75');
      for(const x of [43,341]) for(const y of [75,171]) {
        p.oval(x,y,6,6,ink);p.oval(x,y-1,5,4,'#c46b3b');p.oval(x,y-3,4,3,'#ffdf95');
      }
    })};
  }
  function fish(p,s,order) {
    const me=s.players[p.viewer],bite=s.phase==='bite';
    ribbon(p,bite?'收絲！':s.phase==='end'?'換餌喇':'魚影入圈就拋竿',15,145,bite?'#008866':'#125aa3');
    p.text((s.index+1)+' / 10',41,18,14,cream,'center',2);
    stamp(p,'goldFish',322,15,25);p.text('+4',351,16,13,gold,'center',2);
    if(me && me.cast<0 && !me.reel && s.phase==='wait')
      ring(p,me.x,me.y,s.game.reach,s.game.reach,'#fffdd69c',1,true);
    for(const o of s.objects) {
      const {x,y}=o;
      if(o.caught) {ring(p,x,y,12,4,'#d2ffff',1);continue;}
      const aim=me && !me.reel && (me.cast===o.id || me.cast<0 && me.focus===o.id && s.phase==='wait');
      if(aim) ring(p,x,y,20,14,gold,2,true);
      const shade=o.gold?'#a67528':'#106895';
      p.oval(x,y+2,12,6,shade);
      p.poly([x+7,y+2,x+16,y-4,x+15,y+8],shade);
      p.g.globalAlpha=o.gold?.94:.62;
      stamp(p,o.gold?'goldFish':'fish',x,y+Math.sin(s.time*5+o.id)*2,24);
      p.g.globalAlpha=1;
      if(o.gold) shine(p,x-10,y-6,4,cream);
      if(!s.players.some(q=>q.cast===o.id)) continue;
      p.oval(x,y,11,3,'#cffff8');p.oval(x,y,9,2,'#1abecd');
      stamp(p,'float',x,y-(bite?0:6+Math.sin(s.time*7)*2),16);
      if(bite) {
        p.text('!',x,y-17,19,gold,'center',2);
        bubble(p,x-15,y-3,3);bubble(p,x+14,y-4,2);
      }
    }
    for(const q of s.players) if(q.cast>=0) {
      const o=s.objects[q.cast],dx=o.x>q.x?13:-13;
      p.line(q.x,q.y-9,q.x+dx,q.y-25,ink,3);
      p.line(q.x,q.y-9,q.x+dx,q.y-25,'#ffe49b',1);
      p.line(q.x+dx,q.y-25,o.x,o.y-4,ink,3);
      p.line(q.x+dx,q.y-25,o.x,o.y-4,q===me?gold:pale[q.i]);
    }
    people(p,s,order,q=>{
      if(q.reel===1) stamp(p,'fish',q.x+(q.x>350?-18:18),q.y-14,20);
    });
  }
  function river() {
    const bg=Scenery.landscape(384,94,'beach');
    return {base:paint(384,216,p=>{
      p.image(bg.base,0,0);Scenery.flags(p,384,90);
      Scenery.gradient(p,50,216,['#25b5d6','#3ac5e2','#41cbe5','#38c3e0','#23b3d5']);
      for(const y of [49,209]) {
        p.rect(0,y,384,6,ink);
        for(let x=0;x<384;x+=16) p.rect(x+1,y+1,15,4,x%32?cream:'#ef5654');
      }
      ribbon(p,'搶順流 +5　避開石頭',18,177);
    })};
  }
  function dragon(p,s,order) {
    for(let j=0;j<66;j++) {
      const x=394-((s.time*(74+11*(j%4))+j*47)%415),y=59+(j*19)%146;
      p.rect(x,y,6+j%7,1,j%3?'#a5fff887':'#0e9ac1');
    }
    const me=s.players[p.viewer];
    if(me && s.tick>=me.readyAt) ring(p,me.x,me.y,s.game.reach,s.game.reach,'#fff6cfaa',1,true);
    for(const o of s.objects) {
      const {x,y}=o;
      if(o.kind==='current') {
        if(o.forms>s.tick) {
          const radius=23+(o.forms-s.tick)*.31;
          ring(p,x,y,radius,radius-7,cream,2,true);
        }
        p.oval(x,y,24,15,'#007565');p.oval(x,y,22,13,o.forms>s.tick?'#44c7a5':'#07bd74');
        for(let j=-1;j<=1;j++) {
          const a=x+j*11;
          p.path([a-4,y-7,a+3,y,a-4,y+7],j===0?gold:paper,4);
        }
        for(let i=0;i<3;i++) p.rect(x-29-((i*8+s.time*41)%16),y-8+8*i,14,2,'#b5ffd4');
      } else {
        p.oval(x,y+3,20,6,paper);
        p.poly([x-16,y+3,x-11,y-12,x-2,y-18,x+11,y-14,x+16,y+2,x+7,y+5,x-8,y+5],ink);
        p.poly([x-13,y+2,x-9,y-11,x-1,y-16,x+9,y-12,x+13,y+1,x+6,y+3], '#63758d');
        p.poly([x-12,y-1,x-8,y-10,x-1,y-16,x+7,y-13,x+1,y-8],'#acbfd1');
        p.rect(x-9,y-1,6,2,'#8ea6b8');
      }
    }
    people(p,s,order,null,(q,mine)=>{
      const {x,y,i}=q,fast=q.boostUntil>s.tick;
      p.oval(x,y,30,4,mine?gold:'#157dba');
      for(let j=0;j<3;j++) {
        const a=(s.time*49+j*3)%10;
        p.rect(x-28-a-(fast?18:0),y-5+j*3,fast?22:7,2,fast?gold:paper);
      }
      Classmates.draw(p,order[i],x-4,y-4,.4,pose(q,s.time));
      p.poly([x-30,y-14,x-22,y-9,x+21,y-9,x+30,y-16,x+23,y,x-21,y],ink);
      p.poly([x-27,y-12,x-21,y-8,x+21,y-8,x+26,y-12,x+22,y-2,x-20,y-2],colors[i]);
      p.rect(x-21,y-7,43,2,gold);
      stamp(p,'boat',x+21,y-14,21);
      const d=8*Math.sin(s.time*(fast?21:12)+i);
      p.line(x-6,y-13,x-5+d,y+3,ink,3);p.line(x-5,y-13,x-4+d,y+3,'#ffbb67',2);
    });
  }
  function court() {
    return {base:paint(384,216,p=>{
      yard.skyline(p,54);
      for(let y=54;y<216;y+=10) {
        p.rect(0,y,384,10,'#cf7746');
        for(let x=y%20===4?-40:0;x<384;x+=80) {
          p.rect(x,y+1,79,9,y%20===4?'#f7b468':'#febe73');
          p.rect(x+3,y+3,42,1,'#ffce86');
        }
      }
      p.rect(126,56,133,76,'#ee7962');
      ring(p,192,131,66,27,cream,2);
      p.path([126,55,126,131,258,131,258,55],cream,2);
      ring(p,192,61,152,128,cream,2);
      p.rect(0,52,384,4,ink);p.rect(0,56,384,3,cream);
      p.rect(0,210,384,2,cream);
      box(p,157,4,70,40,cream,3);box(p,174,13,36,26,cream,1,'#d52b45');
      for(let k=0;k<=5;k++){
        p.line(171+8*k,38,183+k*4,56,ink,3);
        p.line(172+8*k,38,184+k*4,56,paper,1);
      }
      box(p,169,34,47,6,'#fd4a3a',2);
      p.rect(183,55,23,2,cream);
    })};
  }
  function hoops(p,s,order) {
    for(const b of s.balls) {
      if(b.land>s.tick) {
        ring(p,b.x,b.y,15,7,cream,3,true);
        ring(p,b.x,b.y,8,4,'#a14c31');
      } else {
        p.oval(b.x,b.y,10,3,'#753c3788');
        stamp(p,'basket',b.x,b.y-9-4*Math.abs(Math.sin(s.time*5)),21);
      }
    }
    people(p,s,order,q=>{
      if(!q.hasBall) return;
      const x=Math.max(22,Math.min(362,q.x));
      const y=q.y-39,side=q.lastDir<0?-1:1;
      const width=42,margin=q.hitUntil>s.tick?s.game.range.narrow:s.game.range.normal;
      box(p,x-22,y-3,44,9,'#d35c40',2);
      p.rect(x-21+width*(q.target-margin),y-2,2*margin*width,7,'#24be77');
      p.rect(x-23+width*q.target,y-2,4,7,gold);
      p.rect(x-22+width*q.charge,y-4,3,11,ink);
      p.rect(x-21+width*q.charge,y-3,1,9,paper);
      stamp(p,'basket',q.x+side*11,q.y-(q.charge?20:8+Math.abs(Math.sin(s.time*12))*8),16);
      if(s.tick-q.catchTick<33) ring(p,q.x,q.y-14,17,18,'#fff9a9',1,true);
    });
    for(const b of s.balls) if(b.land>s.tick) {
      const u=(s.tick-b.start)/(b.land-b.start),t=Math.min(1,u/.58),v=Math.max(0,(u-.58)/.42);
      const rim=b.hit?192:b.x<192?169:215;
      const x=b.ox+(rim-b.ox)*t+(b.x-rim)*v;
      const y=(b.oy-23)*(1-t)+36*t-48*Math.sin(t*Math.PI)+(b.y-46)*v-18*Math.sin(v*Math.PI);
      stamp(p,'basket',x,Math.max(10,y),17);
      if(b.hit && u>.54 && u<.74) shine(p,204,31,6,gold);
    }
  }
  const food=key=>({[LEFT]:'skewer',[ACTION]:'bun',[RIGHT]:'tea'})[key];
  function kitchen() {
    return {base:paint(384,216,p=>{
      p.rect(0,0,384,216,'#973e40');
      for(let y=52;y<216;y+=21) for(let x=0;x<384;x+=24) {
        p.rect(x,y,24,21,'#d39d70');
        p.rect(x,y,23,20,((y-52)/21+x/24)%2?'#fff0bd':'#ffdc9b');
        p.rect(x+2,y+2,13,1,'#fffcdf');
      }
      p.rect(0,29,384,33,'#673742');
      p.rect(0,31,384,14,'#f8ae62');p.rect(0,44,384,3,cream);
      for(let x=1;x<384;x+=32) {
        p.rect(x,48,30,12,'#b65f42');p.rect(x+7,51,16,2,'#ffcf7c');
      }
      for(const x of [12,104,240,332]) {
        p.oval(x+20,41,20,4,'#964744');
        for(let j=0;j<3;j++) p.oval(x+20,40-3*j,15,2,j%2?'#79cadd':cream);
      }
      box(p,151,31,82,31,'#038270');
      p.text('交餐 ↓',192,47,15,paper);
      p.path([169,64,169,88,215,88,215,64],'#10ad7c',3);
    })};
  }
  function orders(p,s,order) {
    const me=s.players[p.viewer],next=me?.order[me.cursor];
    for(const q of s.players) {
      const x=q.i*96,local=p.viewer===q.i;
      box(p,x,0,96,30,local?gold:dark[q.i]);
      p.text((q.i+1)+'P',x+12,15,12,local?ink:paper);
      const step=Math.min(22,70/q.order.length);
      q.order.forEach((key,j)=>{
        const a=x+24+(j+.5)*step;
        if(j===q.cursor) box(p,a-step/2,3,step,24,cream);
        if(j<q.cursor) p.path([a-5,14,a-1,18,a+5,10],local?'#068c62':'#97ffcd',2);
        else stamp(p,food(key),a,15,Math.min(21,step+2));
      });
    }
    if(me && !next) {
      ring(p,192,82,29,15,'#13ac70',4);
      ring(p,192,82,29,15,cream,2,true);
    }
    for(const o of s.objects) {
      const ready=s.tick>=o.ready;
      const x=o.x,y=o.y;
      p.oval(x,y,19,8,'#b0705a');
      p.oval(x,y-3,18,8,'#659aae');p.oval(x,y-4,17,7,paper);
      if(!ready) {
        p.rect(x-11,y-6,22,4,ink);p.rect(x-10,y-5,20*(1-(o.ready-s.tick)/103),2,'#41deb5');
      } else {
        if(next===o.food) {ring(p,x,y-10,20,20,'#138362',4);ring(p,x,y-10,20,20,gold,2,true);}
        stamp(p,food(o.food),x,y-14,26);
      }
    }
    for(const o of s.peels) {
      const x=o.x,y=o.y;
      p.oval(x,y,12,4,'#86452088');
      const shape=[x-10,y-5,x-6,y-1,x-1,y-4,x+2,y-11,x,y-3,x+7,y,x+11,y-4];
      p.path(shape,ink,4);p.path(shape,'#ffe532',2);
      p.line(x+1,y-5,x-2,y+2,ink,4);p.line(x+1,y-5,x-2,y+2,gold,2);
    }
    people(p,s,order,q=>{
      if(q.cursor===q.order.length) {box(p,q.x-15,q.y-47,30,15,'#067c60');p.text('交餐',q.x,q.y-39,12,paper);}
    });
  }
  return {
    parcel:[school,parcel],treasure:[cave,treasure],fishing:[pier,fish],
    dragon:[river,dragon],hoops:[court,hoops],orders:[kitchen,orders]
  };
}
