import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {reportSizes} from '../tools/sizes.mjs';

test('the exact offline limit passes and hosted estimates use bytes for text and binary assets',async()=>{
  let report;
  const assets={'index.html':'金魚'.repeat(100),'Cubic_11.woff2':Buffer.alloc(17)};
  await reportSizes(1_000_000,assets,{summary:null,log:text=>{report=text;}});
  assert.match(report,/dist\/goldfish-recess\.html.*1000000 raw bytes.*0 bytes available/);
  assert.match(report,/gzip \(level 9\).*Brotli \(quality 6\)/);
  const text=report.match(/index\.html` \| 600 \| (\d+) \| (\d+) \|/);
  assert.ok(text && +text[1]>0 && +text[1]<600 && +text[2]>0 && +text[2]<600);
  assert.match(report,/Cubic_11\.woff2` \| 17 \| \d+ \| \d+ \|/);
});

test('an oversized standalone file reports its exact excess before the build fails',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'recess-sizes-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const summary=join(dir,'summary.md');
  await writeFile(summary,'Earlier check\n\n');
  let report;
  const over=/dist\/goldfish-recess\.html.*1000017 raw bytes.*17 bytes over.*1000000/;
  await assert.rejects(reportSizes(1_000_017,{'game.js':'void 0'},{summary,log:text=>{report=text;}}),over);
  assert.match(report,over);
  assert.match(report,/dist\/web\/game\.js/);
  assert.equal(await readFile(summary,'utf8'),'Earlier check\n\n'+report+'\n\n');
});
