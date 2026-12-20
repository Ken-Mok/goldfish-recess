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
  assert.equal(Game.practiceCatalog.at(-3).id,'quizZh');
  const cards=tour();
  assert.equal(cards.length,10);
  assert.equal(new Set(cards.map(q=>q.id)).size,10);
  assert.ok(cards.every(q=>new Set(q.options).size===3 && q.options[q.correct]));
  for(const humans of [1,2,3,4]) for(const difficulty of [0,1,2]) {
    assert.deepEqual(tour({humans,difficulty}),cards);
  }
  const other=tour({seed:71});
  assert.notDeepEqual(other.map(q=>q.id),cards.map(q=>q.id));
  assert.ok(other.some(q=>!cards.some(first=>first.id===q.id)));
  const {bank}=require('../src/quiz-zh.js');
  const byId=new Map(bank.map(([id,,options,key])=>[id,options[key]]));
  for(const q of [...cards,...other]) assert.equal(q.options[q.correct],byId.get(q.id));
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

test('neither room mode can select the offline practice quizzes',()=>{
  const {Lobby}=require('../server/rooms.js');
  for(const mode of ['server','webrtc']) {
    const packets=[],host={send:s=>packets.push(JSON.parse(s))};
    const lobby=new Lobby();
    lobby.message(host,{type:'create',mode});
    for(const game of ['quizZh','quizEn','quizFacts']) {
      lobby.message(host,{type:'configure',count:3,difficulty:1,game});
      assert.deepEqual(packets.at(-1),{type:'error',code:'settings'});
      assert.equal(host.room.options.game,'');
    }
    assert.equal(host.room.round,null);
  }
});

test('the Chinese practice bank has 100 unique prompts and balanced source keys',()=>{
  const {bank}=require('../src/quiz-zh.js');
  assert.equal(bank.length,100);
  const sourceSlots=[0,0,0],seenSlots=new Set();
  for(const [id,prompt,options,key,punchline] of bank) {
    assert.ok([prompt,...options,punchline].every(text=>text.trim()===text && text),id);
    assert.equal(options.length,3,id);
    assert.equal(new Set(options).size,3,id);
    assert.ok(Number.isInteger(key) && key>=0 && key<3,id);
    sourceSlots[key]++;
  }
  assert.deepEqual(sourceSlots,[33,33,34]);
  const cards=new Map();
  for(let seed=1;seed<=128 && cards.size<100;seed++) {
    for(const card of tour({seed})) {
      const ordered=card.options.slice().sort();
      assert.equal(ordered.length,3,card.id);
      assert.equal(new Set(ordered).size,3,card.id);
      assert.ok(Number.isInteger(card.correct) && card.correct>=0 && card.correct<3,card.id);
      const entry={prompt:card.prompt,options:ordered,answer:card.options[card.correct]};
      if(cards.has(card.id)) assert.deepEqual(entry,cards.get(card.id));
      cards.set(card.id,entry);
      seenSlots.add(card.correct);
    }
  }
  assert.deepEqual([...cards.keys()].sort(),Array.from({length:100},(_,i)=>'zh-'+String(i+1).padStart(2,'0')).sort());
  assert.equal(new Set([...cards.values()].map(card=>card.prompt)).size,100);
  assert.equal(seenSlots.size,3);
});

test('each reveal outcome is public on reveal only and emits one matching cue',()=>{
  const correct=tour()[0].correct, right=bits[correct], wrong=bits[(correct+1)%3];
  for(const [picks,outcome] of [
    [[right,wrong,0,wrong],'sole'],[[wrong,wrong,wrong,wrong],'all-wrong'],
    [[0,0,0,0],'all-timeout'],[[wrong,0,wrong,0],'mixed'],
    [[right,right,wrong,0],'mixed']
  ]) {
    const s=round();
    Game.step(s,picks.map(pressed=>({pressed})));
    if(picks.includes(0)) {
      assert.ok(!view(s).reveal);
      assert.deepEqual(s.signals,[]);
      advance(s,479);
    }
    assert.equal(view(s).reveal.outcome,outcome);
    assert.deepEqual(s.signals,[{type:'quiz-reveal',outcome}]);
    advance(s,191);
    assert.deepEqual(s.signals,[]);
    Game.step(s);
    assert.ok(!view(s).reveal);
    assert.deepEqual(s.signals,[]);
  }
});

test('English is its own practice round with ten sealed timed questions',()=>{
  const make=seed=>Game.create('quizEn',{humans:4,seed});
  const s=make(52), english=[], other=make(71);
  assert.equal(s.game.title,'爆笑英文版');
  assert.equal(s.game.lang,'en');
  assert.equal(Game.practiceCatalog.at(-3).id,'quizZh');
  assert.equal(Game.practiceCatalog.at(-2).id,'quizEn');
  assert.ok(!Game.catalog.some(({id})=>id==='quizEn'));
  assert.ok(!Game.playlist(15,52).includes('quizEn'));
  for(let i=0;i<10;i++) {
    const q=view(s);
    assert.equal(q.index,i);
    assert.equal(q.left,480);
    assert.equal(q.phase,'answer');
    assert.ok(!('reveal' in q));
    assert.ok(/^en-/.test(q.id));
    english.push(q.id);
    advance(s,480);
    assert.equal(view(s).left,192);
    assert.equal(view(s).reveal.outcome,'all-timeout');
    assert.ok(/[\u3400-\u9fff]/.test(view(s).reveal.punchline));
    advance(s,192);
  }
  assert.equal(new Set(english).size,10);
  assert.deepEqual(make(52).deck.map(q=>q.id),english);
  assert.notDeepEqual(other.deck.map(q=>q.id),english);
  assert.equal(s.tick,6720);
  assert.equal(s.done,true);
});

test('the English bank has 100 distinct English clues with Cantonese explanations',()=>{
  const {bank}=require('../src/quiz-en.js');
  const fields=bank.map(([id,prompt])=>[id,prompt]);
  assert.equal(bank.length,100);
  assert.equal(new Set(fields.map(([id])=>id)).size,100);
  assert.equal(new Set(fields.map(([,prompt])=>prompt.toLowerCase())).size,100);
  const slots=[0,0,0];
  for(const [id,clue,options,key,reveal] of bank) {
    assert.match(id,/^en-(0[1-9]|[1-9][0-9]|100)$/);
    assert.equal(options.length,3,id);
    assert.equal(new Set(options.map(option=>option.toLowerCase())).size,3,id);
    for(const text of [clue,...options]) assert.match(text,/^[A-Za-z0-9 '"?,.-]+$/,id);
    assert.ok(Number.isInteger(key) && key>=0 && key<3,id);
    assert.match(reveal,/[\u3400-\u9fff]/,id);
    assert.match(reveal,/[A-Za-z]+/,id);
    slots[key]++;
  }
  assert.deepEqual(slots.slice().sort(),[33,33,34]);
  for(const seed of [7,52,71,106]) {
    const s=Game.create('quizEn',{humans:4,seed});
    for(let i=0;i<10;i++) {
      const q=view(s);
      const [,clue,options,key,reveal]=bank.find(([id])=>id===q.id);
      assert.equal(q.prompt,clue);
      assert.deepEqual(q.options.toSorted(),options.toSorted());
      advance(s,480);
      const publicReveal=view(s).reveal;
      assert.equal(q.options[publicReveal.correct],options[key]);
      assert.equal(publicReveal.punchline,reveal);
      advance(s,192);
    }
  }
});
