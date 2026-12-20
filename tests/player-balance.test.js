const assert=require('node:assert/strict');
const test=require('node:test');
const {review,strategies}=require('./player.js');

test('the scripted comparison uses identical consecutive seeds and counts tied firsts',()=>{
  const seen=[];
  const Game={
    catalog:[{id:'music'}],ACTION:4,LEFT:1,RIGHT:2,
    create(game,{seed,humans,difficulty}){
      seen.push(seed);
      assert.deepEqual([game,humans,difficulty],['music',1,1]);
      return {id:game,tick:0,game:{},objects:[],players:[{score:seed},{score:2}]};
    },
    step(state){state.done=true;}
  };
  const result=review(Game,3);
  assert.deepEqual(result.seedRange,{from:1,to:3,step:1});
  assert.deepEqual(seen,strategies.flatMap(()=>[1,2,3]));
  assert.deepEqual(result.rows,strategies.map(strategy=>({
    game:'music',strategy,totalScore:6,meanScore:2,firstPlaces:2,tiedFirstPlaces:1,
    rounds:[[1,0],[2,2],[3,1]]
  })));
});

const baseline=require('./player-baseline.json');
const {summarize}=require('./player.js');

test('the comparison identifies the exact seed of an idle score gain',()=>{
  const {compare,format}=require('../tools/compare-balance.js');
  const observed=structuredClone(baseline);
  const idle=observed.rows.find(row=>row.game==='math' && row.strategy==='idle');
  assert.deepEqual(idle.rounds[6],[0,0]);
  idle.rounds[6]=[1,0];
  Object.assign(idle,summarize(idle.rounds));

  assert.deepEqual(compare(baseline,baseline),[]);
  const changes=compare(baseline,observed);
  assert.equal(changes.length,1);
  const [{before,after,seeds}]=changes;
  assert.deepEqual([before.game,before.strategy,before.totalScore,after.totalScore,seeds],
    ['math','idle',0,1,[7]]);
  assert.match(format(changes),/math \| idle \| 0 → 1 \| 0 → 0\.0625 .*\| 7 \| Simple-strategy score gain/);
});

test('a sole first becoming a tied first is visible with an unchanged score and win count',()=>{
  const {compare}=require('../tools/compare-balance.js');
  const observed=structuredClone(baseline);
  const cues=observed.rows.find(row=>row.game==='memory' && row.strategy==='cues');
  const i=cues.rounds.findIndex(([,leaders])=>leaders===1);
  assert.ok(i>=0);
  cues.rounds[i][1]=2;
  Object.assign(cues,summarize(cues.rounds));
  const [{before,after,seeds}]=compare(baseline,observed);
  assert.equal(after.totalScore,before.totalScore);
  assert.equal(after.firstPlaces,before.firstPlaces);
  assert.equal(after.tiedFirstPlaces,before.tiedFirstPlaces+1);
  assert.deepEqual(seeds,[i+1]);
});

test('invalid baselines and missing, duplicate or malformed rows fail explicitly',()=>{
  const {compare,readBaseline}=require('../tools/compare-balance.js');
  const bad=structuredClone(baseline);
  const first=bad.rows.shift();
  assert.throws(()=>compare(bad,baseline),/baseline.*missing shells\/cues/);
  assert.throws(()=>compare(baseline,bad),/observed.*missing shells\/cues/);
  bad.rows.unshift({...first,game:'unknown'});
  assert.throws(()=>compare(bad,baseline),/baseline.*unexpected game\/strategy/);
  bad.rows[0]={...first,strategy:'unknown'};
  assert.throws(()=>compare(bad,baseline),/baseline.*unexpected game\/strategy/);
  bad.rows[0]=bad.rows[1];
  assert.throws(()=>compare(bad,baseline),/baseline.*duplicate shells\/idle/);
  bad.rows[0]={...first,totalScore:-1};
  assert.throws(()=>compare(bad,baseline),/baseline.*shells\/cues.*totalScore/);
  bad.rows[0]={...first,rounds:first.rounds.slice(1)};
  assert.throws(()=>compare(bad,baseline),/baseline.*shells\/cues.*rounds/);
  bad.rows[0]=first;
  bad.seedRange.step=2;
  assert.throws(()=>compare(bad,baseline),/baseline.*seeds 1–16/);
  assert.throws(()=>readBaseline(__filename),/Cannot read balance baseline.*JSON/);
  assert.throws(()=>readBaseline(__filename+'/missing'),/Cannot read balance baseline/);
});
