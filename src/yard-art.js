// Shared pixel art. A player's feet, shadow, pickups and warning circles all
// use the same coordinates, including during an intermediate movement frame.
function yardArt({tag,box,actor,colors,pale,dark,gold}) {
  const {ink,paper,cream,paint,random}=Pixels;
  function skyline(p,y) {
    const scene=Scenery.landscape(384,190,'field');
    p.image(scene.base,0,y-scene.ground);
    Scenery.flags(p,384,216);
  }
  function lawn(p,top=56) {
    const rng=random(96);
    skyline(p,top);
    for(let x=0;x<384;x+=32) p.rect(x,top,32,216-top,x%64?'#5dca83':'#66d28a');
    for(let i=0;i<160;i++) {
      const x=rng()*384,y=top+rng()*(216-top);
      p.rect(x,y,3,1,i%2?'#99e98c':'#49bb7c');
      if(!(i%5)) p.rect(x+3,y-2,1,2,'#acf190');
    }
    p.rect(0,top,384,4,'#299666');
    p.rect(0,top+4,384,2,'#98f178');
    p.rect(0,213,384,3,'#39a870');
  }
  function ring(p,x,y,rx,ry,color,width=2,dashed=false) {
    const g=p.g;
    g.beginPath();g.ellipse(x,y,rx,ry,0,0,Math.PI*2);
    g.lineWidth=width;g.strokeStyle=color;
    if(dashed) g.setLineDash([5,4]);
    g.stroke();
    if(dashed) g.setLineDash([]);
  }
  function ribbon(p,label,y=16,width=152,color='#125aa3') {
    box(p,192-width/2,y-13,width,25,color,5);
    p.rect(195-width/2,y-12,width-6,1,'#ffffff75');
    p.text(label,192,y,14,cream);
  }
  function people(p,s,order,adorn,custom) {
    const sorted=s.players.slice().sort((a,b)=>
      Number(a.i===p.viewer)-Number(b.i===p.viewer) || a.y-b.y || a.i-b.i);
    for(const q of sorted) {
      const me=q.i===p.viewer;
      if(!custom) {
        p.oval(q.x,q.y,15,5,ink);
        p.oval(q.x,q.y,14,4,me?gold:colors[q.i]);
        p.oval(q.x,q.y-1,11,3,me?cream:pale[q.i]);
        actor(p,s,q,order[q.i],q.x,q.y-1,.48,!!(q.dir || q.dy),q.air||0);
      } else custom(q,me);
      if(adorn) adorn(q,me);
    }
    // The local marker stays anchored. Offset other chips if a chase bunches up.
    const used=[];
    for(let i=sorted.length-1;i>=0;i--) {
      const q=sorted[i],y=Math.min(206,q.y+10);
      let x=q.x;
      for(const dx of [0,24,-24,48,-48,72,-72]) {
        const left=q.x+dx;
        if(left<11 || left>373 || used.some(b=>Math.abs(b.x-left)<22 && Math.abs(b.y-y)<16)) continue;
        x=left;break;
      }
      if(x!==q.x) p.line(q.x,y-6,x,y,dark[q.i],2);
      tag(p,q.i,x,y);used.push({x,y});
    }
  }
  return {skyline,lawn,ring,ribbon,people};
}
