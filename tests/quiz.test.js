const test=require('node:test');
const assert=require('node:assert/strict');
const Game=require('../src/game.js');
const {LEFT,RIGHT,ACTION}=Game;
const bits=[LEFT,ACTION,RIGHT];
const round=(settings={})=>Game.create('quizZh',{humans:4,seed:52,...settings});
const view=s=>Game.quizView(s);
const advance=(s,n,inputs)=>{for(let t=0;t<n;t++) Game.step(s,inputs);};
function tour(settings) {
  const s=round(settings),cards=[];
  while(!s.done) {
    const q=view(s);
    if(q.phase==='answer' && q.left===480) cards.push({id:q.id,options:q.options,prompt:q.prompt});
    Game.step(s);
    if(view(s).phase==='reveal') cards.at(-1).correct=view(s).reveal.correct;
  }
  return cards;
}

test('the practice bank is distinct and preserves the released catalogue and seeded order',()=>{
  assert.equal(Game.catalog.length,15);
  assert.deepEqual(Game.rounds,[3,5,9,15]);
  assert.ok(!Game.playlist(16,52).includes('quizZh'));
  assert.equal(Game.practiceCatalog.at(-1).id,'quizZh');
  const cards=tour();
  assert.equal(cards.length,10);
  assert.equal(new Set(cards.map(q=>q.id)).size,10);
  assert.ok(cards.every(q=>new Set(q.options).size===3 && q.options[q.correct]));
  for(const humans of [1,2,3,4]) for(const difficulty of [0,1,2]) {
    assert.deepEqual(tour({humans,difficulty}),cards);
  }
  const other=tour({seed:71});
  assert.notDeepEqual(other.map(q=>q.id),cards.map(q=>q.id));
  const byId=new Map(cards.map(q=>[q.id,q]));
  assert.ok(other.some(q=>q.options.join('/')!==byId.get(q.id).options.join('/')));
  for(const q of other) {
    const original=byId.get(q.id);
    assert.equal(q.options[q.correct],original.options[original.correct]);
  }
});

test('the three computer classmates answer every question at each difficulty',()=>{
  for(const [difficulty,latest] of [410,307,214].entries()) {
    const s=round({humans:1,difficulty});
    let locks=0,reveals=0;
    while(!s.done) {
      const before=view(s);
      Game.step(s);
      const after=view(s);
      if(before.phase!=='answer') continue;
      for(let i=1;i<4;i++) if(after.ready[i] && !before.ready[i]) {
        const elapsed=481-before.left;
        assert.ok(elapsed>=45 && elapsed<=latest,{difficulty,elapsed});
        locks++;
      }
      if(after.phase==='reveal') {
        assert.equal(after.reveal.picks[0],null);
        assert.ok(after.reveal.picks.slice(1).every(pick=>Number.isInteger(pick)));
        reveals++;
      }
    }
    assert.equal(locks,30);
    assert.equal(reveals,10);
  }
});

test('ten idle questions run for 6720 ticks with complete silent locks and reveals',()=>{
  const s=round();
  for(let i=0;i<10;i++) {
    const q=view(s);
    assert.equal(q.index,i);assert.equal(q.left,480);
    assert.deepEqual(q.ready,[false,false,false,false]);
    assert.ok(!('reveal' in q));
    advance(s,479);
    assert.equal(view(s).left,1);
    Game.step(s);
    assert.deepEqual(view(s).reveal.picks,[null,null,null,null]);
    assert.deepEqual(view(s).reveal.gains,[0,0,0,0]);
    assert.equal(view(s).left,192);
    advance(s,191);
    assert.equal(view(s).left,1);
    assert.equal(s.done,false);
    Game.step(s);
  }
  assert.equal(s.tick,6720);
  assert.ok(s.done);
  assert.deepEqual(s.players.map(p=>p.score),[0,0,0,0]);
});

test('ordered taps lock the first valid choice and early finish preserves full reveals',()=>{
  const s=round(),cards=tour();
  for(let i=0;i<10;i++) {
    const bit=bits[cards[i].correct],wrong=bits[(cards[i].correct+1)%3];
    Game.step(s,[{taps:[LEFT|RIGHT,bit,wrong]},{taps:[bit]},{taps:[wrong]},{taps:[wrong]}]);
    const q=view(s);
    assert.equal(q.left,192);
    assert.deepEqual(q.reveal.picks,[cards[i].correct,cards[i].correct,(cards[i].correct+1)%3,(cards[i].correct+1)%3]);
    const points=(150+((i+1)%3===0?50:0))*(i===9?2:1);
    assert.deepEqual(q.reveal.gains,[points,points,0,0]);
    advance(s,192,[{taps:[wrong]}]);
  }
  assert.ok(s.done);
  assert.equal(s.tick,1930);
  assert.deepEqual(s.players.map(p=>p.score),[1800,1800,0,0]);
});

test('holds, ambiguous presses and reveal taps never lock, and a miss resets the streak',()=>{
  const s=round(),cards=tour();
  Game.step(s,[{held:LEFT}]);
  Game.step(s,[{held:LEFT,pressed:LEFT},{pressed:LEFT|RIGHT}]);
  assert.deepEqual(view(s).ready,[false,false,false,false]);
  advance(s,478);
  advance(s,192,[{held:RIGHT,pressed:RIGHT,taps:[RIGHT]}]);
  Game.step(s,[{held:RIGHT,pressed:RIGHT}]);
  assert.equal(view(s).ready[0],false);
  for(let i=1;i<10;i++) {
    const bit=bits[cards[i].correct],wrong=bits[(cards[i].correct+1)%3];
    Game.step(s,[{taps:[i===6?wrong:bit]},{taps:[wrong]},{taps:[wrong]},{taps:[wrong]}]);
    assert.equal(view(s).reveal.gains[0],[0,150,150,200,150,150,0,150,150,400][i]);
    advance(s,192);
  }
});

test('the controller emits physical edges in order and drops repeats and ambiguous pad presses',()=>{
  const {Hub}=require('../src/input.js');
  const hub=new Hub();
  hub.quiz=true;
  hub.set('keyboard',LEFT);
  hub.set('keyboard-repeat',LEFT);
  hub.release('keyboard-repeat');
  hub.release('keyboard');
  hub.set('touch',ACTION);
  hub.release('touch');
  hub.set('pad',LEFT|RIGHT);
  assert.deepEqual(hub.scanQuiz(),{taps:[LEFT,ACTION,LEFT|RIGHT],held:LEFT|RIGHT});
  hub.set('pad',LEFT|RIGHT);
  assert.deepEqual(hub.scanQuiz(),{taps:[],held:LEFT|RIGHT});
  hub.clear(true);
  assert.deepEqual(hub.scanQuiz(),{taps:[],held:0});
  assert.ok(hub.waitForPad);
});

test('the last answer tick can score and a later correct seat misses the speed bonus',()=>{
  const s=round(),bit=bits[tour()[0].correct];
  Game.step(s,[{taps:[bit]}]);
  assert.deepEqual(view(s).ready,[true,false,false,false]);
  assert.deepEqual(Object.keys(view(s)).sort(),['count','id','index','left','options','phase','prompt','ready']);
  assert.ok(s.players.every(p=>p.score===0));
  assert.deepEqual(s.signals,[]);
  advance(s,478);
  Game.step(s,[{},{taps:[bit]},{taps:[bit]}]);
  assert.deepEqual(view(s).reveal.gains,[150,100,100,0]);
  assert.equal(view(s).left,192);
});

test('neither room mode can select the offline practice quiz',()=>{
  const {Lobby}=require('../server/rooms.js');
  for(const mode of ['server','webrtc']) {
    const packets=[],host={send:s=>packets.push(JSON.parse(s))};
    const lobby=new Lobby();
    lobby.message(host,{type:'create',mode});
    lobby.message(host,{type:'configure',count:3,difficulty:1,game:'quizZh'});
    assert.deepEqual(packets.at(-1),{type:'error',code:'settings'});
    assert.equal(host.room.options.game,'');
    assert.equal(host.room.round,null);
  }
});
