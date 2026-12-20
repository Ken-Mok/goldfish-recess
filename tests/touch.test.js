const test=require('node:test');
const assert=require('node:assert/strict');
const {Hub,Slide,Stick}=require('../src/input.js');
const Recess=require('../src/game.js');
const {create,step,LEFT,RIGHT,UP,DOWN,ACTION}=Recess;
const Phone=require('node:vm').runInNewContext(
  require('node:fs').readFileSync(require.resolve('../src/phone.js'),'utf8')+'\nPhone',{Recess});
const axes=LEFT|RIGHT|UP|DOWN;

test('phone instructions keep the catalogue scores and times while naming touch controls',()=>{
  const facts=g=>(g.rule+g.tip).match(/\d+(?:\.\d+)?\s*(?:分|秒|組|題|粒|%)/g)?.sort();
  for(const game of Recess.catalog) {
    const phone=Phone.instructions(game),copy=phone.rule+phone.tip;
    assert.ok(facts(game),game.id);
    assert.deepEqual(facts(phone),facts(game),game.id);
    assert.doesNotMatch(copy,/★|動作掣|空白鍵/,game.id);
  }
});

test('the English reference lists each game with its simulation length',()=>{
  const readme=require('node:fs').readFileSync(require.resolve('../README.md'),'utf8');
  const table=readme.split('## Mini-games\n')[1].split('\n## ')[0];
  const rows=new Map(table.split('\n').filter(line=>line.startsWith('| ')).slice(2).map(line=>{
    const [,title,length]=line.split('|');
    return [title.trim(),length.trim()];
  }));
  assert.equal(rows.size,Recess.catalog.length);
  for(const game of Recess.catalog) {
    const length=game.sets?game.sets+' sets':game.bombs?game.bombs+' bombs':game.seconds+' s';
    assert.equal(rows.get(game.title),length,game.id);
  }
});

test('lights, memory and flight describe the round counter, action and scoring for both devices',()=>{
  const examples=[
    ['lights',28,'衝刺',/金幣 1 分，大金幣 3 分.*紅燈.*扣 3 分/],
    ['memory',5,'星星',/5 組.*(?:夠鐘|時間到).*1 分.*全啱.*2 分/],
    ['flight',29,'飛高',/急降.*慢慢滑落.*向上.*唔會升.*撳實.*一次.*白環.*2 分.*第一.*金環.*5 分.*閃電.*3 秒/]
  ];
  for(const [id,count,action,description] of examples) {
    const game=create(id).game,phone=Phone.instructions(game);
    assert.equal(game.sets??game.seconds,count,id);
    assert.equal(game.action,action,id);
    assert.ok(phone.rule.includes(action),id);
    for(const g of [game,phone]) assert.match(g.rule+g.tip,description,id);
  }
});

test('a gamepad held over a network pause needs a fresh press to act again',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const pad={buttons:[{pressed:true}],axes:[1,0]};
  const Hub=vm.runInNewContext(fs.readFileSync(require.resolve('../src/input.js'),'utf8')+'\nControls.Hub',
    {navigator:{getGamepads:()=>[pad]},Recess:require('../src/game.js')});
  const hub=new Hub();
  const read=()=>{hub.gamepad(true,()=>{});return hub.scan().held;};
  assert.equal(read(),RIGHT|ACTION);
  hub.clear(true);
  assert.equal(read(),0);
  pad.buttons[0].pressed=false;
  pad.axes[0]=0;
  assert.equal(read(),0);
  pad.buttons[0].pressed=true;
  assert.equal(read(),ACTION);
});

test('a quick reversal moves on the very next step while the second thumb fires',()=>{
  for(const id of ['shells','buns','balloons']) {
    const s=create(id,{humans:4,seed:172});
    const hub=new Hub();
    const run=()=>step(s,[hub.scan(false,s.game.steer)]);
    const player=s.players[0],start=player.x;
    hub.set('left thumb',LEFT);
    hub.set('right thumb',ACTION);
    hub.set('left thumb',RIGHT);
    run();
    assert.ok(player.x>start,id+' did not turn immediately');
    assert.ok(hub.scan(false,s.game.steer).held&ACTION);
    hub.set('second arrow',LEFT);
    run();
    assert.equal(player.dir,-1,id);
    run();
    assert.equal(player.dir,-1,id);
    hub.release('second arrow');
    run();
    assert.equal(player.dir,1,id);
  }
});

test('minor thumb movement at a diagonal or left-right boundary does not change lanes or add strokes',()=>{
  const left={left:0,top:0,bottom:120},right={right:180};
  const pad=new Slide(left,right,axes);
  assert.deepEqual([35,37,35,55,87,85,62].map(y=>pad.move(30,y)),[
    LEFT|UP,LEFT|UP,LEFT|UP,LEFT,LEFT|DOWN,LEFT|DOWN,LEFT
  ]);
  assert.deepEqual([123,119,90,56,60,90].map(x=>pad.move(x,12)),[
    RIGHT|UP,RIGHT|UP,UP,LEFT|UP,LEFT|UP,UP
  ]);
  assert.equal(pad.move(90,60),0);
  const oars=new Slide(left,right,LEFT|RIGHT);
  assert.deepEqual([45,89,91,89,112,91,89,56].map(x=>oars.move(x,55)),[
    LEFT,LEFT,LEFT,LEFT,RIGHT,RIGHT,RIGHT,LEFT
  ]);
  assert.equal(oars.move(210,60),0);
});

test('between remote boards a held direction shows one legal step without guessing scores or crossing a wall',()=>{
  const game=require('../src/game.js'),{frame}=require('../src/round.js');
  for(const id of ['shells','buns','balloons']) {
    const round=create(id,{humans:4,seed:872});
    const held=id==='shells'?RIGHT|UP:RIGHT;
    const play=()=>step(round,[,{held,pressed:0}]);
    play();play();
    const board=JSON.parse(JSON.stringify(frame(round)));
    board.game=round.game;
    const snapshot=JSON.stringify(board);
    const view=game.motionView(board,1,held);
    assert.equal(JSON.stringify(board),snapshot);
    assert.equal(view.tick,2);
    assert.equal(view.players[1].score,0);
    assert.equal(view.signals.length,0);
    play();
    assert.equal(view.players[1].x,round.players[1].x);
    assert.equal(view.players[1].y,round.players[1].y);
    assert.equal(game.motionView(board,1,0),null,'a released key must not keep sliding');
    assert.equal(game.motionView(board,1,LEFT),null,'never show the old direction during a reversal');
    board.players[1].hurt=.1;
    assert.equal(game.motionView(board,1,held),null);
    for(let i=0;i<230;i++) step(round,[,{held:RIGHT,pressed:0}]);
    assert.equal(game.motionView(round,1,RIGHT),null,'stop at the edge of the lane');
  }
});

test('a shallow analog angle and pressure are preserved without a diagonal speed advantage',()=>{
  const s=create('shells',{humans:4,seed:82});
  const start=s.players.map(p=>[p.x,p.y]);
  for(let i=0;i<15;i++) step(s,[[60,-80],[30,-40],[100,-100],[100,0]].map(stick=>({held:RIGHT|UP,pressed:0,stick})));
  const delta=s.players.map((p,i)=>[p.x-start[i][0],p.y-start[i][1]]);
  const near=(x,y)=>assert.ok(Math.abs(x-y)<.0001,x+' should be '+y);
  near(delta[0][0],17.4);
  near(delta[0][1],-23.2);
  near(delta[1][0],8.7);
  near(delta[1][1],-11.6);
  near(Math.hypot(...delta[2]),29);
  near(delta[3][0],29);
  near(delta[3][1],0);
  for(const id of ['balloons','buns']) {
    const stage=create(id,{humans:4,seed:72});
    step(stage,[{held:RIGHT,pressed:0,stick:[25,0]},{held:RIGHT,pressed:0}]);
    near(stage.players[0].x-48,(stage.players[1].x-144)/4);
  }
});

test('a seeded beach and field trace preserves pressure, heading and prediction at a corner',()=>{
  const {motionView}=require('../src/game.js');
  for(const [id,x,y,left,top] of [
    ['shells',55.00121933088197,138.0321140024513,16,76],
    ['buns',55.96690475583119,135.93309524416884,17,78]
  ]) {
    const s=create(id,{humans:4,seed:117}),p=s.players[0];
    const move=(n,held,stick)=>{for(let i=0;i<n;i++) step(s,[{held,stick,pressed:0}]);};
    move(5,RIGHT|UP,[30,-40]);
    assert.deepEqual([p.dir,p.dy],[.3,-.4]);
    // A full diagonal rounds just outside the circle in integer percentages.
    move(3,RIGHT|UP,[71,-71]);
    const diagonal=id==='shells'?71/Math.hypot(71,71):.71/Math.hypot(.71,.71);
    assert.deepEqual([p.x,p.y,p.dir,p.dy],[x,y,diagonal,-diagonal]);
    assert.equal(motionView(s,0,LEFT|DOWN),null);
    move(4,LEFT|DOWN);
    const key=id==='shells'?1:1/Math.SQRT2;
    assert.deepEqual([p.dir,p.dy,p.lastDir],[-key,key,-key]);
    const preview=motionView(s,0,LEFT|DOWN).players[0];
    move(1,LEFT|DOWN);
    assert.deepEqual([p.x,p.y],[preview.x,preview.y]);
    assert.equal(motionView(s,0,0),null);
    move(1,0);
    assert.deepEqual([p.x,p.y,p.dir,p.dy,p.lastDir],[preview.x,preview.y,0,0,-key]);
    move(60,LEFT|UP);
    assert.deepEqual([p.x,p.y],[left,top]);
    assert.equal(motionView(s,0,LEFT|UP),null);
  }
});

test('a circular thumbstick centres quietly, tracks every angle and allows a second finger to act',()=>{
  const box={left:0,top:0,width:200,height:200};
  const pad=new Stick(box,axes);
  assert.equal(pad.move(100,100),null);
  assert.equal(pad.move(104,98),null);
  assert.deepEqual(pad.move(121.6,71.2),[30,-40]);
  assert.deepEqual(pad.move(280,-140),[60,-80]);
  for(let degree=0;degree<360;degree++) {
    const a=degree*Math.PI/180;
    const [x,y]=pad.move(100+80*Math.cos(a),100+80*Math.sin(a));
    assert.ok(Math.abs(x/100-Math.cos(a))<=.0051 && Math.abs(y/100-Math.sin(a))<=.0051,degree);
  }
  const lane=new Stick(box,LEFT|RIGHT);
  assert.deepEqual(lane.move(136,40),[50,0]);
  assert.equal(lane.move(100,20),null);
  const hub=new Hub();
  const read=()=>hub.scan(false,LEFT|RIGHT|UP|DOWN);
  hub.tilt(pad.move(121.6,71.2));
  hub.set('fire',ACTION);
  assert.deepEqual(read(),{held:UP|RIGHT|ACTION,pressed:ACTION,stick:[30,-40]});
  hub.tilt(null);
  assert.deepEqual(read(),{held:ACTION,pressed:0});
  hub.tilt([60,-80]);hub.tilt(null);
  assert.deepEqual(read().stick,[60,-80]);
  assert.equal(read().stick,undefined);
  hub.clear();
  assert.deepEqual(read(),{held:0,pressed:0});
});

test('the flight stick keeps the horizontal part of upward diagonals and all downward motion',()=>{
  const {steer}=create('flight').game;
  const pad=new Stick({left:0,top:0,width:200,height:200},steer);
  assert.equal(pad.move(100,20),null);
  assert.deepEqual(pad.move(160,20),[60,0]);
  assert.deepEqual(pad.move(40,180),[-60,80]);
  assert.deepEqual(pad.move(100,180),[0,100]);
  const slide=new Slide({left:0,top:0,bottom:120},{right:180},steer);
  // The desktop pad has a single full-height dive button between the arrows.
  assert.equal(slide.move(90,60),DOWN);
  assert.equal(slide.move(90,10),DOWN);
  assert.equal(slide.move(150,10),RIGHT);
  assert.equal(slide.move(145,110),RIGHT|DOWN);
});

test('remote movement follows the analog bearing and speed until the next update',()=>{
  const {motionView}=require('../src/game.js');
  const s=create('shells',{humans:4,seed:923});
  const cmd={held:UP|RIGHT,pressed:0,stick:[30,-40]};
  step(s,[cmd]);
  const view=motionView(s,0,cmd.held,cmd.stick);
  step(s,[cmd]);
  assert.equal(view.players[0].x,s.players[0].x);
  assert.equal(view.players[0].y,s.players[0].y);
  assert.equal(motionView(s,0,cmd.held,[80,-20]),null);
  assert.equal(new Stick({left:0,top:0,width:200,height:200},axes).move(108.01,100),null);
});

test('one diagonal visual step agrees with the next live board in every shared contest',()=>{
  const game=require('../src/game.js'),{frame}=require('../src/round.js');
  const moving=game.catalog.filter(g=>g.steer);
  assert.equal(moving.length,12);
  for(const g of moving) {
    const round=create(g.id,{humans:4,seed:872});
    if(g.id==='lights') while(round.phase==='red' && !round.done) step(round);
    const vertical=g.steer&UP?UP:DOWN;
    const held=RIGHT|vertical,stick=[60,vertical===UP?-80:80];
    const advance=()=>step(round,[,{held,pressed:0,stick}]);
    advance();
    const board=JSON.parse(JSON.stringify(frame(round)));
    board.game=g;
    const before=JSON.stringify(board);
    const preview=game.motionView(board,1,held,stick);
    assert.ok(preview,g.id);
    assert.equal(JSON.stringify(board),before,g.id);
    assert.equal(preview.tick,board.tick,g.id);
    assert.equal(preview.players[1].score,board.players[1].score,g.id);
    for(const view of [game.motionView(board,1,0),game.motionView(board,1,LEFT|vertical,[-60,stick[1]])]) {
      // Other planes can still be gliding after our thumb has lifted.
      if(g.id==='flight') assert.equal(view.players[1],board.players[1]);
      else assert.equal(view,null,g.id);
    }
    advance();
    for(const axis of ['x','y']) assert.ok(Math.abs(preview.players[1][axis]-round.players[1][axis])<1e-6,g.id+' '+axis);
  }
});

test('between online updates, a plane glides for one visual step without a thumb on the stick',()=>{
  const {motionView}=require('../src/game.js');
  const s=create('flight',{humans:4});
  for(const pressed of [0,ACTION,0]) {
    step(s,[{pressed}]);
    const before=JSON.stringify(s);
    const preview=motionView(s,0,0);
    assert.ok(preview);
    assert.equal(JSON.stringify(s),before);
    step(s);
    assert.equal(preview.players[0].y,s.players[0].y);
  }
});
