import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {access,appendFile,cp,mkdir,mkdtemp,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const scratch=join(root,'.scratch');
const standalone='dist/goldfish-recess.html';
const inline='dist/inline.html';
const hosted='dist/web';
const fontFile='Cubic_11.woff2';
const fontSource='assets/'+fontFile;
const fontLicense='assets/OFL.txt';
const qrLicense='assets/qrcode-license.txt';
const require=createRequire(import.meta.url);

async function checkout(t) {
  // The copied builder uses its normal dist path and resolves installed
  // dependencies through the checkout's ancestor node_modules directory.
  await mkdir(scratch,{recursive:true});
  const folder=await mkdtemp(join(scratch,'build-output-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  for(const entry of ['index.html','assets','src','tools/build.mjs','tools/sizes.mjs'])
    await cp(join(root,entry),join(folder,entry),{recursive:true});
  return folder;
}

function build(folder,args=[],nodeArgs=[]) {
  const result=spawnSync(process.execPath,[...nodeArgs,'tools/build.mjs',...args],{
    cwd:folder,encoding:'utf8',env:{...process.env,GITHUB_STEP_SUMMARY:''}
  });
  if(result.error) throw result.error;
  return result;
}
const text=(folder,name)=>readFile(join(folder,name),'utf8');
const bytes=(folder,name)=>readFile(join(folder,name));
const hasNoFile=filename=>assert.rejects(access(filename),{code:'ENOENT'});

function scriptParts(html) {
  return [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)]
    .map(([,attributes,body])=>({attributes,body}));
}

function htmlAssets(html) {
  // Inspect markup, so references in JS and CSS text cannot be mistaken
  // for HTML attributes. CSS URLs are checked separately.
  const markup=html.replace(/(<(script|style)\b[^>]*>)[\s\S]*?<\/\2\s*>/gi,'$1');
  return [...markup.matchAll(/\s(?:src|href|srcset|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)]
    .map(([,double,single,bare])=>double??single??bare);
}

function cssAssets(css,name) {
  assert.doesNotMatch(css,/@import\b/i,name+' should not load another stylesheet');
  return [...css.matchAll(/\burl\(\s*([^)]*?)\s*\)/gi)].map(([,url])=>url.replace(/^(['"])(.*)\1$/,'$2'));
}

async function checkStandalone(folder,name,bundle,font,license) {
  const page=await text(folder,name);
  assert.deepEqual(htmlAssets(page),['data:,'],name+' must resolve entirely offline');
  const parts=scriptParts(page);
  assert.equal(parts.length,2,name+' must have one executable script and one inert licence');
  assert.equal(parts[0].attributes,'',name+' game script attributes');
  assert.ok(parts[0].body==='\n'+bundle+'\n',name+' must embed the hosted game scripts in the same order');
  assert.equal(parts[1].attributes,' type="text/plain" id="font-license"',name+' font licence attributes');
  assert.ok(parts[1].body==='\n'+license+'\n',name+' must include the full font licence');
  const styles=[...page.matchAll(/<style>([\s\S]*?)<\/style>/gi)];
  assert.equal(styles.length,1,name+' must include its stylesheet');
  const refs=cssAssets(styles[0][1],name);
  assert.equal(refs.length,1,name+' must load only its embedded font in CSS');
  const embedded=/^data:font\/woff2;base64,([A-Za-z0-9+/]+={0,2})$/.exec(refs[0]);
  assert.ok(embedded,name+' must embed the WOFF2 as a data URL');
  assert.ok(Buffer.from(embedded[1],'base64').equals(font),name+' embedded font must match '+fontSource);
  return page;
}

test('a fresh build resolves all assets in its standalone and hosted outputs',async t=>{
  const folder=await checkout(t);
  await hasNoFile(join(folder,'dist'));
  const result=build(folder);
  assert.equal(result.status,0,result.stderr);
  assert.deepEqual((await readdir(join(folder,'dist'))).sort(),['goldfish-recess.html','web']);
  assert.deepEqual((await readdir(join(folder,hosted))).sort(),
    [fontFile,'OFL.txt','game.js','index.html','style.css'].sort());

  const [source,page,css,bundle,license,notice,font]=await Promise.all([
    text(folder,'index.html'),text(folder,hosted+'/index.html'),text(folder,hosted+'/style.css'),
    text(folder,hosted+'/game.js'),text(folder,fontLicense),text(folder,qrLicense),bytes(folder,fontSource)
  ]);
  assert.deepEqual(htmlAssets(page),['data:,','/style.css','/game.js'],hosted+'/index.html references');
  assert.doesNotMatch(page,/<style\b/i,hosted+'/index.html must use its stylesheet');
  assert.deepEqual(scriptParts(page),[{attributes:' src="/game.js"',body:''}],hosted+'/index.html script');
  assert.deepEqual(cssAssets(css,hosted+'/style.css'),['/'+fontFile],hosted+'/style.css font URL');
  assert.ok((await bytes(folder,hosted+'/'+fontFile)).equals(font),hosted+' font must match '+fontSource);
  assert.match(license,/SIL Open Font License, Version 1\.1/);
  assert.equal(await text(folder,hosted+'/OFL.txt'),license,hosted+' must include the full font licence');
  assert.match(notice,/MIT License/);
  const qr=await readFile(require.resolve('qrcode-generator'),'utf8');
  assert.ok(bundle.startsWith('/*!\n'+notice+'*/'),hosted+'/game.js must include the full QR licence first');
  const scripts=await Promise.all(scriptParts(source).map(({attributes})=>{
    const reference=/^ src="([^"]+)"$/.exec(attributes);
    assert.ok(reference,'index.html must give each game script a local src');
    return text(folder,reference[1]);
  }));
  const original=['/*!\n'+notice+'*/\n'+qr,...scripts].join('\n');
  assert.ok(Buffer.byteLength(bundle)<Buffer.byteLength(original),hosted+'/game.js must be smaller than concatenated scripts');
  assert.match(bundle,/紅綠燈衝刺/,hosted+'/game.js must retain literal Cantonese');
  assert.doesNotMatch(bundle,/<\/script|sourceMappingURL=/i,hosted+'/game.js must be safe to inline');
  await checkStandalone(folder,standalone,bundle,font,license);
  assert.ok(result.stdout.includes(standalone+'\x60 uses '+(await bytes(folder,standalone)).length+' raw bytes'),
    'the report must count the actual standalone bytes');
});

test('rebuilding with --inline preserves unrelated files in existing output',async t=>{
  const folder=await checkout(t);
  const first=build(folder);
  assert.equal(first.status,0,first.stderr);
  const extras=['dist/local-notes.txt',hosted+'/local-notes.txt'];
  for(const file of extras) await writeFile(join(folder,file),'existing file');
  const before=await bytes(folder,standalone);
  const result=build(folder,['--inline']);
  assert.equal(result.status,0,result.stderr);
  assert.ok((await bytes(folder,standalone)).equals(before),'--inline must leave the standalone bytes identical');
  const page=await checkStandalone(folder,inline,await text(folder,hosted+'/game.js'),
    await bytes(folder,fontSource),await text(folder,fontLicense));
  assert.ok(page.includes('<div id="game-frame"><main id="arcade">'),inline+' must include the preview frame');
  assert.ok(page.includes('container-type:size'),inline+' must scope styles to the preview frame');
  for(const file of extras) assert.equal(await text(folder,file),'existing file',file);
});

test('a missing local font names its source and blocked output before writing files',async t=>{
  const folder=await checkout(t);
  await rm(join(folder,fontSource));
  const result=build(folder);
  assert.notEqual(result.status,0);
  assert.ok(result.stderr.includes(`Cannot build ${standalone}: Cannot read ${fontSource} (ENOENT)`),result.stderr);
  await hasNoFile(join(folder,'dist'));
});

test('an unsafe mixed-case closing script tag names its source and preserves existing output',async t=>{
  const folder=await checkout(t);
  await mkdir(join(folder,'dist'));
  await writeFile(join(folder,standalone),'existing standalone');
  const source='src/title.js';
  await appendFile(join(folder,source),'\nconst markerFixture = "</sCrIpT >";\n');
  const result=build(folder,['--inline']);
  assert.notEqual(result.status,0);
  assert.ok(result.stderr.includes(`Cannot build ${standalone}: Unexpected closing script tag in ${source}`),result.stderr);
  assert.equal(await text(folder,standalone),'existing standalone');
  assert.deepEqual(await readdir(join(folder,'dist')),['goldfish-recess.html']);
});

test('the inert font licence must also reject an HTML closing script tag',async t=>{
  const folder=await checkout(t);
  await appendFile(join(folder,fontLicense),'\n</ScRiPt\t>\n');
  const result=build(folder);
  assert.notEqual(result.status,0,'a closing tag in the licence must not end its text element');
  assert.ok(result.stderr.includes(`Cannot build ${standalone}: Unexpected closing script tag in ${fontLicense}`),result.stderr);
  await hasNoFile(join(folder,'dist'));
});

test('compact output keeps classic script order, shared globals and public property names',async t=>{
  const folder=await checkout(t);
  const source=await text(folder,'index.html');
  const files=[...source.matchAll(/<script src="([^"]+)"><\/script>/g)].map(([,file])=>file);
  const first='const BuildOrder = [typeof qrcode];\n';
  for(const [index,file] of files.entries()) {
    await writeFile(join(folder,file),(index===0?first:'')+
      'BuildOrder.push('+index+');\n'+
      'globalThis.orderReport = { publicOrder: BuildOrder };\n');
  }
  const result=build(folder);
  assert.equal(result.status,0,result.stderr);
  const sandbox={};
  runInNewContext(await text(folder,hosted+'/game.js'),sandbox);
  assert.deepEqual(Array.from(sandbox.orderReport.publicOrder),['function',...files.keys()]);
});

test('an unsafe tag in minifier output is rejected before replacing the standalone page',async t=>{
  const folder=await checkout(t);
  await mkdir(join(folder,'dist'));
  await writeFile(join(folder,standalone),'existing standalone');
  // Intercept only this child build so the final guard sees a bad result
  // even though Terser normally escapes closing tags.
  const data=source=>'data:text/javascript,'+encodeURIComponent(source);
  const minifier=data('export async function minify(){return {code:'+
    JSON.stringify('const marker = "</sCrIpT >";')+'}}');
  const loader=data(`export function resolve(name, context, next) {
    if(name==='terser') return {url:${JSON.stringify(minifier)},shortCircuit:true};
    return next(name,context);
  }`);
  const preload=data(`import {register} from 'node:module'; register(${JSON.stringify(loader)});`);
  const result=build(folder,['--inline'],['--import',preload]);
  assert.notEqual(result.status,0);
  assert.ok(result.stderr.includes(`Cannot build ${standalone}: Unexpected closing script tag in minified game bundle`),
    result.stderr);
  assert.equal(await text(folder,standalone),'existing standalone');
  assert.deepEqual(await readdir(join(folder,'dist')),['goldfish-recess.html']);
});
