const Classmates = (() => {
  'use strict';
  const {ink, paper, cream, outline, paint, star} = Pixels;
  const names = ['阿柑','小雪球','波仔','紫薯'];
  const uniforms = [
    {main:'#fc5548', mid:'#ce3050', dark:'#92274c', light:'#ff9972', tint:'#ffe2ca', fur:'#ffa639'},
    {main:'#4695fa', mid:'#335ace', dark:'#523f9c', light:'#8bdeff', tint:'#d4edff', fur:'#fff9ed'},
    {main:'#24c596', mid:'#138597', dark:'#215178', light:'#7dedd0', tint:'#d4ffdc', fur:'#294473'},
    {main:'#bc66ed', mid:'#8744bc', dark:'#593391', light:'#e2a8fc', tint:'#f1dcff', fur:'#ca92e0'}
  ];
  const gold = '#ffcc31', pink = '#ff8878';
  const frames = new Map();
  function shoe(p,x,y,color,forward) {
    p.rect(x+2,y-2,5,5,paper);
    p.rect(x+1,y,7,2,color);
    p.round(x,y+2,forward?12:10,6,2,ink);
    p.round(x+1,y+2,forward?10:8,4,1,'#735472');
    p.rect(x+2,y+3,3,1,'#cf9f95');
    p.rect(x+1,y+6,forward?10:8,1,'#efac70');
  }
  function outfit(who,pose) {
    const u = uniforms[who];
    const run = pose==='step', jump = pose==='jump', cheer = pose==='yay' || jump;
    return outline(paint(60,66,p=>{
      if(who===0) {
        // A curled, cream-tipped tail.
        const path=[19,51,12,53,7,50,5,45,6,41];
        p.path(path,ink,6); p.path([19,52,12,54,8,51,6,46,7,42],'#fa8424',4);
        p.oval(8,42,3,4,ink); p.oval(8,42,2,3,cream); p.dot(10,49,'#e75625',2);
      } else if(who===1) {
        p.oval(15,49,5,5,'#c7d9ef'); p.oval(14,48,4,4,paper);
      }
      // Book bag with a clasp.
      p.round(11,36,13,17,3,ink);
      p.round(12,37,11,15,3,u.dark);
      p.round(12,38,9,6,2,u.main);
      p.rect(13,39,6,1,u.light); p.rect(14,44,3,3,gold);
      p.rect(13,50,7,1,u.mid);
      if(run || jump) {
        shoe(p,13,52,u.main,false);
        shoe(p,36,51,u.main,true);
      } else {
        shoe(p,19,55,u.main,false);
        shoe(p,32,55,u.main,true);
      }
      p.round(18,49,23,8,2,ink);
      p.rect(20,51,19,4,'#375993');
      p.rect(29,53,3,4,ink);
      // Jacket, hem and neckerchief.
      p.round(17,36,25,18,5,ink);
      p.round(18,37,23,16,4,u.mid);
      p.round(21,38,20,14,3,u.main);
      p.rect(20,50,21,1,u.light);
      p.rect(29,42,2,11,u.dark);
      p.rect(31,42,1,10,u.light);
      p.poly([19,38,40,39,31,49,26,45],ink);
      p.poly([21,38,39,39,31,47],paper);
      p.poly([25,40,36,40,31,45],u.dark);
      p.rect(30,45,3,3,gold); p.rect(31,45,2,1,cream);
      p.dot(35,48,'#ffe767',2);
      const arm = (x,y,right,up)=>{
        const dx = right ? 1 : -1;
        const sx=right?39:17, sy=43;
        p.path([sx,sy,x-2,y-2],ink,6);
        p.path([sx+1,sy,x-1,y-1],u.mid,4);
        p.path([sx+1,sy,x,y],u.main,3);
        p.rect(x-1-2*dx,y+(up?2:-3),4,3,paper);
        p.oval(x,y,5,5,ink);
        p.oval(x,y,4,4,who===2?u.fur:cream);
        p.rect(x-2,y+2,5,2,who===2?'#203456':'#ffcd9b');
        if(up && who!==2) {
          p.oval(x,y+1,2,1,pink);
          p.dot(x-2,y-1,pink); p.dot(x,y-2,pink); p.dot(x+2,y-1,pink);
        }
      };
      if(cheer || run) arm(10,cheer?35:45,false,cheer);
      else arm(17,49,false,false);
      if(cheer || run) arm(49,cheer?32:42,true,cheer);
      else arm(43,48,true,false);
    }),ink,1);
  }
  function eyes(p,x,y,pose,wide=3) {
    if(pose==='ouch') {
      p.line(x-2,y-2,x+2,y+2,ink,2);
      p.line(x+2,y-2,x-2,y+2,ink,2);
    } else if(pose==='blink') p.rect(x-3,y,6,2,ink);
    else if(pose==='yay') p.path([x-3,y,x-1,y-3,x+1,y-3,x+3,y],ink,2);
    else {
      p.oval(x,y,wide,5,ink);
      p.rect(x-1,y+2,3,2,'#3a5685');
      p.rect(x-1,y-3,2,2,paper); p.dot(x+1,y+1,paper);
    }
  }
  function smile(p,y,pose) {
    if(pose==='ouch') {
      p.oval(32,y+1,2,3,ink); p.dot(32,y+2,pink);
    } else {
      p.poly([27,y,37,y,36,y+4,34,y+6,30,y+6,28,y+4],ink);
      p.rect(30,y+3,5,2,'#ff7481');
      p.rect(31,y+3,3,1,'#ffbb99');
    }
  }
  function cheeks(p,x,y,colors) {
    for (const cx of [x,63-x]) {
      p.oval(cx,y,4,2,colors[0]);
      p.rect(cx-2,y-1,3,1,colors[1]);
    }
  }
  function cat(p,pose) {
    const orange='#ffa536', dark='#e76825', pale='#ffd780';
    p.poly([10,25,10,8,12,5,14,5,23,12,36,12,46,5,48,5,50,8,50,27],ink);
    p.poly([11,23,11,8,13,6,25,15,36,14,47,6,49,9,49,25],orange);
    p.poly([14,9,22,17,13,22],dark);
    p.poly([14,11,20,17,14,20],pink);
    p.poly([40,16,47,9,47,21],dark);
    p.poly([41,17,46,12,46,20],pink);
    p.oval(30,27,21,16,dark);
    p.oval(30,26,21,15,orange);
    p.rect(22,13,16,3,pale);
    p.rect(19,15,4,2,pale);
    p.rect(16,17,3,2,pale);
    for(const [x,h] of [[24,4],[29,6],[34,4]]) {
      p.rect(x,13,3,h,dark); p.dot(x+1,13+h,dark);
    }
    p.oval(30,34,18,9,'#ffce93');
    p.oval(31,33,18,8,cream);
    p.oval(31,27,6,6,cream);
    p.oval(30,22,3,3,cream);
    for(const x of [10,46]) {
      p.rect(x,24,5,2,dark); p.rect(x+1,28,4,2,dark);
    }
    cheeks(p,18,33,[pink,'#ffbf96']);
    eyes(p,23,27,pose); eyes(p,40,27,pose);
    smile(p,34,pose);
    p.rect(30,30,4,2,'#9a4331'); p.rect(31,32,2,2,ink);
    p.path([28,32,29,33,31,33,32,32,34,33,35,33,36,32],ink);
    p.line(8,32,14,33,ink); p.line(8,37,14,35,ink);
    p.line(49,33,54,32,ink); p.line(49,35,54,37,ink);
  }
  function bunny(p,pose) {
    const shade='#c2cdef', rose='#ff91aa';
    p.oval(21,13,6,12,shade); p.oval(21,12,5,11,paper);
    p.oval(20,12,2,8,rose);
    p.oval(38,13,6,12,shade); p.oval(38,12,5,11,paper);
    p.oval(38,12,2,8,rose);
    p.oval(30,29,21,15,shade);
    p.oval(30,28,20,14,paper); p.oval(31,34,16,8,cream);
    p.rect(13,36,3,2,'#ffdfd2'); p.rect(46,36,2,2,'#ffdfd2');
    cheeks(p,17,34,['#ff93a1','#ffc5b3']);
    eyes(p,23,29,pose); eyes(p,40,29,pose);
    p.rect(30,31,3,2,'#c14e6c'); smile(p,35,pose);
    if(pose!=='ouch') p.rect(31,35,2,2,paper);
    const bow=paint(60,66,q=>{
      q.poly([15,16,9,12,7,13,7,19,10,21,16,19,21,23,24,22,24,15,21,14], '#eb405d');
      q.rect(9,15,3,2,'#ff9894'); q.rect(20,16,3,2,'#ff9894');
      q.oval(16,18,3,3,ink); q.oval(16,18,2,2,gold);
    });
    p.image(outline(bow),0,0);
  }
  function penguin(p,pose) {
    p.oval(30,28,20,16,'#172e5e');
    p.oval(30,26,20,15,'#30568b');
    p.oval(30,29,19,14,'#244474');
    p.oval(31,35,17,9,'#c5e9ff');
    p.oval(31,34,17,8,cream);
    p.oval(23,30,9,10,cream); p.oval(39,30,9,10,cream);
    cheeks(p,18,35,[pink,'#ffbb8a']);
    eyes(p,24,30,pose,2); eyes(p,40,30,pose,2);
    p.oval(32,36,6,4,ink);
    p.oval(32,36,5,3,'#f97c28'); p.oval(32,35,5,2,gold);
    p.rect(29,36,7,1,'#bb5130');
    // The class swimmer wears old brass goggles.
    p.rect(10,16,40,5,ink); p.rect(10,17,40,2,'#ed6343');
    for(const x of [22,39]) {
      p.oval(x,16,9,7,ink); p.oval(x,16,8,6,gold);
      p.oval(x,16,6,5,'#954728'); p.oval(x,16,5,4,'#1777b3');
      p.oval(x,15,5,3,'#53cce5'); p.line(x-3,16,x,13,paper,2);
      p.dot(x+3,16,cream);
    }
  }
  function panda(p,pose) {
    // A red panda with a tiny gold leaf clip and a plum jacket.
    const ginger='#ca6241', chestnut='#843d47', milk='#fff1c9';
    for(const x of [15,45]) {
      p.oval(x,15,8,9,chestnut);p.oval(x,14,7,8,milk);
      p.oval(x,15,5,6,'#c07a78');p.oval(x,16,3,4,'#83405a');
    }
    p.oval(30,28,22,16,chestnut);
    p.oval(30,27,21,16,ginger);
    p.oval(29,20,15,8,'#ef8852');
    p.oval(30,33,21,11,milk);
    p.oval(30,31,12,9,cream);
    for(const [x,d] of [[22,-1],[40,1]]) {
      p.oval(x,27,7,6,chestnut); p.oval(x+d*2,30,6,4,chestnut);
      p.line(x,22,x+d*5,20,milk,2);
      eyes(p,x,27,pose,2);
    }
    cheeks(p,16,35,['#f49988','#ffb291']);
    p.rect(29,30,5,2,ink);p.rect(30,32,3,1,ink);smile(p,35,pose);
    const pin=paint(60,66,q=>{
      q.poly([43,15,42,8,46,5,48,9,46,15],'#9adb59');
      q.poly([43,16,49,11,54,11,52,15,48,17],gold);
      q.dot(42,14,'#ffd550',4);q.dot(43,15,cream);
    });
    p.image(outline(pin),0,0);
  }
  function sprite(who,pose='idle') {
    const k = who+pose;
    if(!frames.has(k)) {
      const head = outline(paint(60,66,p=>[cat,bunny,penguin,panda][who](p,pose)),ink,1);
      frames.set(k,paint(60,66,p=>{
        p.image(outfit(who,pose),0,0);
        p.image(head,0,(pose==='step'||pose==='ouch')?1:0);
        if(pose==='ouch') { star(p,12,10,3); star(p,46,5,3); }
      }));
    }
    return frames.get(k);
  }
  function draw(p,who,x,feet,scale,pose='idle',left=false) {
    const a = sprite(who,pose);
    p.image(a,x-Math.round(a.width*scale/2),feet-Math.round(64*scale),scale,left);
  }
  return { sprite, draw, names, uniforms };
})();
