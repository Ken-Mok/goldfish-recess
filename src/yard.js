// Foot coordinates are shared by the simulation and the one-step motion view.
// Never integrate pickups or consume a random draw while predicting movement.
function schoolYard({LEFT,RIGHT,UP,DOWN,ACTION,DT,clamp}) {
  const axes=LEFT|RIGHT|UP|DOWN;
  function field(speed,bounds=[17,78,367,199],steer=axes) {
    return {keys:steer|ACTION,steer,moveLabel:'上下左右走',bounds,speed};
  }
  function place(p,x,y) {
    Object.assign(p,{x,y,goal:x,goalY:y,dir:0,dy:0,speed:0,vy:0});
  }
  function keyAxes(held) {
    return [Number(!!(held&RIGHT))-Number(!!(held&LEFT)),
      Number(!!(held&DOWN))-Number(!!(held&UP))];
  }
  function direction(held,stick) {
    const [dx,dy]=stick?[stick[0]/100,stick[1]/100]:keyAxes(held);
    const m=Math.max(1,Math.hypot(dx,dy));
    return [dx/m,dy/m];
  }
  function nextPosition(p,rate,[left,top,right,bottom]) {
    return [clamp(p.x+(p.dir*rate+p.speed)*DT,left,right),
      clamp(p.y+(p.dy*rate+p.vy)*DT,top,bottom)];
  }
  function walk(p,held,stick,s) {
    const {bounds:[left,top,right,bottom],glide}=s.game;
    [p.dir,p.dy]=direction(held&s.game.steer,stick);
    // A plane can only gain height from a flap, even on a diagonal stick.
    if(!(s.game.steer&UP) && p.dy<0) p.dy=0;
    if(p.dir) p.lastDir=p.dir;
    const rate=p.pace??s.game.speed;
    // Gravity acts on lift alone. A dive adds speed for this step only.
    if(glide) p.vy=Math.min(glide.fallSpeed,p.vy+glide.gravity*DT);
    let [x,y]=nextPosition(p,rate,s.game.bounds);
    // Slide along the edge of the pier, including on a diagonal at a corner.
    if(s.game.pond) {
      const [l,t,r,b]=s.game.pond;
      if(p.y>t && p.y<b && x>l && x<r) x=p.x<=l?l:r;
      if(x>l && x<r && y>t && y<b) y=p.y<=t?t:b;
    }
    p.x=x;p.y=y;
    if(s.cones) for(const o of s.cones) {
      const d=distance(p,o);
      if(d>=16) continue;
      p.x=clamp(o.x+16*(d?(p.x-o.x)/d:1),left,right);
      p.y=clamp(o.y+16*(d?(p.y-o.y)/d:0),top,bottom);
    }
    p.speed*=.87;
    if(Math.abs(p.speed)<1) p.speed=0;
    if(glide) {
      if(y===top || y===bottom) p.vy=0;
    } else {
      p.vy*=.87;
      if(Math.abs(p.vy)<1) p.vy=0;
    }
  }
  function move(s,p,c,pace=s.game.speed) {
    p.pace=pace*(p.cpu && !s.game.equalSpeed?[.65,.78,.92][s.difficulty]:1);
    if(!p.pace || p.hurt) walk(p,0,null,s);
    else walk(p,c.held,c.stick,s);
  }
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  function closest(list,origin,radius=Infinity,accept=()=>true) {
    let target=null;
    for(const item of list) {
      if(item===origin || !accept(item)) continue;
      const d=distance(origin,item);
      if(d<=radius && (!target || d<radius)) {target=item;radius=d;}
    }
    return target;
  }
  // A single item can have exactly one owner, including an exact tie.
  function claim(s,o,radius,eligible=()=>true) {
    const near=closest(s.players,o,radius,eligible);
    if(!near) return null;
    const d=distance(o,near);
    const tied=s.players.filter(p=>eligible(p) && distance(o,p)<=d+.001);
    return tied.length===1?near:tied[Math.floor(s.rng()*tied.length)];
  }
  function push(from,p,power) {
    const d=distance(from,p);
    p.speed=power*(d?(p.x-from.x)/d:(p.x<192?1:-1));
    p.vy=d?power*(p.y-from.y)/d:0;
  }
  function seek(p,pressed=0,r=3) {
    const x=p.goal-p.x,y=p.goalY-p.y;
    const h=Math.abs(x)<r?0:x<0?LEFT:RIGHT,v=Math.abs(y)<r?0:y<0?UP:DOWN;
    return {pressed,held:h|v|pressed};
  }
  return {field,place,keyAxes,direction,nextPosition,walk,move,distance,closest,claim,push,seek};
}
if(typeof module!=='undefined' && module.exports) module.exports=schoolYard;
