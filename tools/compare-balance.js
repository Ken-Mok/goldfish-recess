const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const Game=require('../src/game.js');
const {review,strategies,summarize}=require('../tests/player.js');

const trials=16;
const keys=Game.catalog.flatMap(({id})=>strategies.map(strategy=>id+'/'+strategy));

function readBaseline(path) {
  try {
    return JSON.parse(readFileSync(path,'utf8'));
  } catch(error) {
    const detail=error instanceof SyntaxError?'invalid JSON':error.message;
    throw new Error('Cannot read balance baseline '+path+' ('+detail+')');
  }
}

function indexReport(report,label) {
  const {from,to,step}=report?.seedRange??{};
  if(from!==1 || to!==trials || step!==1 || !Array.isArray(report.rows))
    throw new Error(label+' must contain rows for seeds 1–'+trials+' with step 1');
  const index=new Map();
  for(const row of report.rows) {
    const key=row?.game+'/'+row?.strategy;
    if(!keys.includes(key)) throw new Error(label+' has an unexpected game/strategy '+key);
    if(index.has(key)) throw new Error(label+' has a duplicate '+key);
    const rounds=row.rounds;
    if(!Array.isArray(rounds) || rounds.length!==trials || !rounds.every(round=>
      Array.isArray(round) && round.length===2 && round.every(Number.isSafeInteger) &&
      round[0]>=0 && round[1]>=0 && round[1]<=Game.SEATS))
      throw new Error(label+' '+key+' needs '+trials+' valid rounds');
    for(const [metric,value] of Object.entries(summarize(rounds))) {
      if(row[metric]!==value) throw new Error(label+' '+key+' has an inconsistent '+metric);
    }
    index.set(key,row);
  }
  for(const key of keys) if(!index.has(key)) throw new Error(label+' is missing '+key);
  return index;
}

function compare(baseline,observed) {
  const expected=indexReport(baseline,'Balance baseline');
  const actual=indexReport(observed,'Balance observed report');
  const {from,step}=baseline.seedRange;
  const changes=[];
  for(const key of keys) {
    const before=expected.get(key),after=actual.get(key);
    const seeds=[];
    for(const [i,[score,leaders]] of after.rounds.entries()) {
      if(score!==before.rounds[i][0] || leaders!==before.rounds[i][1]) seeds.push(from+i*step);
    }
    if(seeds.length) changes.push({before,after,seeds});
  }
  return changes;
}

function format(changes) {
  const lines=['## Seeded player comparison','',
    keys.length*trials+' scripted rounds across '+Game.catalog.length+' games and '+strategies.length+
    ' strategies. Seeds 1–'+trials+' in steps of 1.',''];
  if(!changes.length) return lines.concat('Every seeded score and first place matches the baseline.').join('\n');
  lines.push('Values show baseline → observed. First places include ties.','',
    '| Game | Strategy | Total score | Mean score | First places | Tied firsts | Changed seeds | Observation |',
    '| --- | --- | ---: | ---: | ---: | ---: | --- | --- |');
  for(const {before,after,seeds} of changes) {
    const metrics=['totalScore','meanScore','firstPlaces','tiedFirstPlaces'].map(key=>before[key]+' → '+after[key]);
    const note=after.strategy!=='cues' && after.totalScore>before.totalScore?'Simple-strategy score gain':'';
    lines.push('| '+[after.game,after.strategy,...metrics,seeds.join(', '),note].join(' | ')+' |');
  }
  return lines.join('\n');
}

module.exports={compare,format,readBaseline};

if(require.main===module) {
  try {
    const args=process.argv.slice(2);
    const strict=args[0]==='--strict';
    if(strict) args.shift();
    if(args.length>1 || args[0]?.startsWith('--'))
      throw new Error('Usage: node tools/compare-balance.js [--strict] [baseline.json]');
    const baseline=readBaseline(args[0]??join(__dirname,'../tests/player-baseline.json'));
    const observed=review(Game,trials);
    const changes=compare(baseline,observed);
    console.log(format(changes));
    if(strict && changes.length) process.exitCode=1;
  } catch(error) {
    console.error(error.message);
    process.exitCode=1;
  }
}
