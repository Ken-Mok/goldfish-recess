// Keep warnings next to their target, clear of the question, rhythm rail,
// power meter or incoming food. The red arc runs out at the dodge deadline.
function prankArt({stamp,beachBall,dark,pale,gold}) {
  const {ink,paper,cream,star}=Pixels;
  const {seatX,laneY,TRICK_TICKS}=Recess;
  function symbol(p,id,x,y,t) {
    switch(id) {
      case 'lights':
        p.path([x-7,y+4,x-3,y+2,x,y-2,x+2,y+1,x+6,y+3],ink,4);
        p.path([x,y,x+2,y-7],ink,4);p.path([x,y,x-2,y+6],ink,4);
        p.path([x-6,y+5,x-2,y+3,x+1,y-1,x+3,y+2,x+7,y+4],gold,2);
        p.path([x+1,y,x+3,y-6],gold,2);p.path([x+1,y,x-1,y+7],'#ffbf26',2);
        p.dot(x+2,y-7,'#8b4235',3);p.dot(x+1,y-2,cream,2);
        break;
      case 'hurdles':beachBall(p,x,y,7,t*8);break;
      case 'balloons':
        bubblePlug(p,x,y);
        break;
      case 'flight':
        // Purple skin, a split golden centre and a curl of steam.
        p.poly([x-8,y+4,x-6,y-2,x+1,y-6,x+8,y-5,x+6,y+2,x,y+6,x-6,y+6],ink);
        p.poly([x-6,y+4,x-5,y-1,x+2,y-5,x+6,y-4,x+4,y+2,x-1,y+5], '#a63761');
        p.path([x-4,y+1,x,y-2,x+4,y-3],gold,3);
        p.path([x-4,y+1,x,y-2,x+3,y-3],cream);
        p.dot(x-2,y+3,'#ff92a1',2);
        p.path([x-4,y-3,x-5,y-5,x-4+Math.sin(12*t),y-7],paper,2);
        break;
      case 'memory':
        for(let i=0;i<5;i++) p.oval(x+6*Math.cos(i*5),y+6*Math.sin(i*5),2,2,'#4f2682');
        p.oval(x,y,6,6,ink);p.oval(x,y-1,5,5,'#783bb9');p.dot(x-3,y-4,'#efc9fe',3);
        break;
      case 'math':
        p.line(x-7,y+3,x+2,y-6,ink,6);p.line(x-6,y+4,x+3,y-5,paper,4);
        p.dot(x-6,y+5,'#ff9ba8',4);
        break;
      case 'music':stamp(p,'note',x,y,15);p.line(x-6,y-7,x+6,y+5,'#e32747',2);break;
      case 'parcel':
        shield(p,x,y,'#3d78de');
        p.path([x+1,y-6,x-3,y,x+2,y,x-1,y+6],ink,2);break;
      case 'treasure':
        p.oval(x,y,6,8,ink);p.oval(x,y,5,7,'#e7812c');
        p.oval(x-1,y,4,6,gold);star(p,x-1,y,4,cream,null);
        break;
      case 'fishing':stamp(p,'float',x,y,17);break;
      case 'hoops':stamp(p,'basket',x,y,16);break;
      case 'orders':stamp(p,'bun',x,y,17);break;
    }
  }
  function bubblePlug(p,x,y) {
    p.oval(x,y,7,7,ink);p.oval(x,y,6,6,'#4bd3f3');
    p.dot(x-3,y-4,paper,3);p.line(x-6,y+4,x+4,y-6,'#d91f46',3);
  }
  function shield(p,x,y,color) {
    p.poly([x-7,y-6,x,y-8,x+7,y-6,x+7,y+2,x,y+9,x-7,y+2],ink);
    p.poly([x-5,y-4,x,y-6,x+5,y-4,x+5,y+1,x,y+6,x-5,y+1],color);
    p.path([x-3,y-3,x,y-4,x+2,y-3],paper,1);
  }
  function anchor(s,q,t) {
    if(s.id==='hurdles') return [q.x+(q.x>262?-1:1)*(12+99*(1-t)),q.y-8];
    if(s.game.bounds) return [q.x+(q.x>350?-20:20),Math.max(13,q.y-20-(q.air||0))];
    if(s.id==='music') return [49,laneY(q.i)-17];
    return [seatX(q.i)+30,150];
  }
  return function draw(p,s) {
    for(const q of s.players) {
      const inc=q.incoming,react=q.reactionUntil>s.tick,hit=s.tick<q.hitUntil;
      if(!inc && !react && !hit) continue;
      const t=inc?(s.tick-inc.start)/TRICK_TICKS:1;
      let [x,y]=anchor(s,q,t);
      if(inc && !['lights','hurdles','balloons'].includes(s.id)) y-=Math.sin(t*Math.PI)*6;
      if(!inc && react && q.reaction!=='hit') {
        shield(p,x,y,'#23d595');
        star(p,x+7,y-5,4,gold,null);
        continue;
      }
      // The pilot and green clouds show the hit. Keep this space for a timer.
      if(s.id==='flight' && hit) {
        p.text('慢',x,y-2,12,'#d6ff79','center',2);
        p.rect(x-9,y+5,18,4,ink);
        p.rect(x-8,y+6,16*(q.hitUntil-s.tick)/s.game.slowTicks,2,'#b2f858');
        continue;
      }
      if(inc) {
        p.oval(x,y,11,11,ink);p.oval(x,y,10,10,pale[inc.from]);
        const remaining=Math.ceil(14*(1-t));
        for(let j=0;j<remaining;j++) {
          const a=(j/7-.5)*Math.PI;
          p.rect(x+10*Math.cos(a)-1,y+10*Math.sin(a)-1,3,3,'#fb203f');
        }
      } else {
        star(p,x,y,12,'#ff8358',dark[q.i]);
      }
      symbol(p,s.id,x,y,s.time);
    }
  };
}
if(typeof module!=='undefined' && module.exports) module.exports=prankArt;
