const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const Game=require('../src/game.js');

test('the facts practice runs ten sealed questions with the shared clock and a separate deck',()=>{
  const make=seed=>Game.create('quizFacts',{humans:4,seed});
  const s=make(52), replay=make(71);
  assert.equal(s.game.title,'爆笑常識版');
  assert.deepEqual(Game.practiceCatalog.slice(-3).map(g=>g.id),['quizZh','quizEn','quizFacts']);
  assert.equal(Game.catalog.length,15);
  assert.ok(!Game.playlist(15,52).includes('quizFacts'));
  const {bank}=require('../src/quiz-facts.js');
  const answers=new Map(bank.map(([id,,options,key])=>[id,options[key]]));
  const ids=[];
  for(let i=0;i<10;i++){
    const q=Game.quizView(s);
    assert.deepEqual([q.index,q.left,q.phase],[i,480,'answer']);
    assert.match(q.id,/^facts-/);
    assert.ok(!('reveal' in q));
    ids.push(q.id);
    for(let j=0;j<479;j++) Game.step(s);
    assert.equal(Game.quizView(s).left,1);
    Game.step(s);
    const shown=Game.quizView(s);
    assert.equal(shown.left,192);
    assert.equal(shown.reveal.outcome,'all-timeout');
    assert.equal(shown.options[shown.reveal.correct],answers.get(q.id));
    for(let j=0;j<191;j++) Game.step(s);
    assert.equal(Game.quizView(s).left,1);
    assert.equal(s.done,false);
    Game.step(s);
  }
  assert.equal(new Set(ids).size,10);
  assert.notDeepEqual(replay.deck.map(card=>card.id),ids);
  assert.equal(s.done,true);
});

test('every facts prompt has a distinct answer set, fact and gag, and matching editorial source',()=>{
  const {bank}=require('../src/quiz-facts.js');
  const doc=readFileSync(require.resolve('../docs/facts-quiz-sources.md'),'utf8');
  const refs=[...doc.matchAll(/^\[([\w-]+)\]: (https:\/\/\S+) "([^"]+)"$/gm)];
  const citations=new Map(refs.map(([,key,url,name])=>[key,{url,name}]));
  const rows=[...doc.matchAll(/^\| (facts-\d{3}) \| ([^|]+) \| \[([^\]]+)\]\[([\w-]+)\] \| ([^|]+) \|$/gm)];
  const byId=new Map(rows.map(([,id,answer,label,source,evidence])=>[id,{answer,label,source,evidence}]));
  assert.equal(bank.length,100);
  assert.equal(new Set(bank.map(([,prompt])=>prompt)).size,100);
  assert.equal(citations.size,refs.length);
  assert.equal(byId.size,rows.length);
  assert.equal(byId.size,bank.length);
  assert.deepEqual(new Set(rows.map(row=>row[4])),new Set(citations.keys()));
  // The OpenStax spectrum section supports the surrounding questions.
  // NASA's infrared section supplies the TV remote example.
  for(const id of ['facts-093','facts-095']) assert.equal(byId.get(id)?.source,'m42444',id);
  assert.equal(citations.get(byId.get('facts-094')?.source)?.url,
    'https://science.nasa.gov/ems/07_infraredwaves/','facts-094');
  for(const [index,[id,prompt,options,key,reveal]] of bank.entries()){
    assert.equal(id,'facts-'+String(index+1).padStart(3,'0'));
    assert.equal(options.length,3,id);
    assert.equal(new Set(options).size,3,id);
    assert.ok(Number.isInteger(key) && key>=0 && key<3,id);
    assert.ok([prompt,...options,reveal].every(text=>text && text.trim()===text && !/https?:\/\//.test(text)),id);
    assert.match(prompt,/[\u3400-\u9fff].*[？。]$/u,id);
    assert.match(reveal,/^[^。]+。[^。]+[。！？」]$/u,id);
    const row=byId.get(id);
    assert.equal(row?.answer,options[key],id);
    assert.equal(row.label,citations.get(row.source)?.name,id);
    assert.ok(row.evidence.trim().length>15,id);
  }
});
