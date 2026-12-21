// Inline every runtime dependency, including the unmodified font and its licence.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { minify } from 'terser';
import { reportSizes } from './sizes.mjs';

const root = new URL('../', import.meta.url);
const standalone = 'goldfish-recess.html';
const cannotBuild = (message, options) => new Error(`Cannot build dist/${standalone}: ${message}`, options);
async function read(name, encoding='utf8') {
  try {
    return await readFile(new URL(name, root),encoding);
  } catch(error) {
    throw cannotBuild(`Cannot read ${name} (${error.code})`,{cause:error});
  }
}

const font = (await read('assets/Cubic_11.woff2',null)).toString('base64');
const licensePath = 'assets/OFL.txt';
const license = await read(licensePath);
const css = await read('src/style.css');
const source = await read('index.html');
// Only the hosted game can enter a room. Bundle its QR encoder locally so
// room invitations never need an external service or an extra request.
const qrPath = createRequire(import.meta.url).resolve('qrcode-generator');
const qrCode = await readFile(qrPath,'utf8');
const qrNoticePath = 'assets/qrcode-license.txt';
const qrNotice = await read(qrNoticePath);
const qr = '/*!\n'+qrNotice+'*/\n'+qrCode;
const scripts = [];
for (const [,src] of source.matchAll(/<script src="([^"]+)"><\/script>/g)) {
  scripts.push([src,await read(src)]);
}
if(!scripts.length) throw cannotBuild('Missing game scripts in index.html');
const raw = [qr,...scripts.map(([,code])=>code)].join('\n');

// Reject unsafe sources before minification so errors identify the input.
// HTML looks for a closing tag even in strings or inert text.
const closingScript = /<\/script/i;
if(closingScript.test(raw)) {
  const input = [[qrNoticePath,qrNotice],['qrcode-generator',qrCode],...scripts]
    .find(([,code])=>closingScript.test(code))?.[0] ?? 'assembled game bundle';
  throw cannotBuild('Unexpected closing script tag in '+input);
}
if(closingScript.test(license)) throw cannotBuild('Unexpected closing script tag in '+licensePath);

// Compact one classic script in page order. Preserve shared globals, property
// names and the QR notice. Check the exact text that will go into both pages.
const {code:bundle} = await minify(raw,{
  compress:false,
  mangle:false,
  sourceMap:false,
  format:{ascii_only:false,comments:'some',inline_script:true}
});
if(closingScript.test(bundle)) throw cannotBuild('Unexpected closing script tag in minified game bundle');

let html = source.replace(/  <script src="[^"]+"><\/script>\n/g,'')
  .replace('</body>',() => '<script>\n'+bundle+'\n</script>\n'+
    '<script type="text/plain" id="font-license">\n'+license+'\n</script>\n</body>');
const out = new URL('dist/',root);
await mkdir(out,{recursive:true});

async function save(name,template,styles) {
  styles=styles.replace('../assets/Cubic_11.woff2','data:font/woff2;base64,'+font);
  const result=template.replace('<link rel="stylesheet" href="src/style.css">',()=>'<style>\n'+styles+'\n</style>');
  if (/(?:src|href)="(?:src|assets)\//.test(result)||!result.includes(font)) throw new Error('Unbundled asset in '+name);
  const url=new URL(name,out);
  await writeFile(url,result);
  const bytes=Buffer.byteLength(result);
  console.log(fileURLToPath(url)+' ('+bytes+' bytes)');
  return bytes;
}
const offlineBytes=await save(standalone,html,css);

// Optional fixed-height frame for an inline interactive preview in a longer page.
if (process.argv.includes('--inline')) {
  const frame = html.replace('<main id="arcade">','<div id="game-frame"><main id="arcade">')
    .replace('</main>','</main></div>');
  const scoped=css
    .replace(/^html,body \{.*\}\nbody \{.*\}/m,'')
    .replaceAll(':root {','#arcade {')
    .replaceAll('dvh','cqh').replaceAll('vw','cqw')
    .replaceAll(/@media \((m(?:in|ax)-(?:width|height|aspect-ratio))/g,'@container ($1');
  await save('inline.html',frame,scoped+'\n#game-frame { container-type:size; height:560px; width:100%; }\n');
}

// Serve the same game on Vercel with a cacheable font and no inline JavaScript.
const web = new URL('web/',out);
await mkdir(web,{recursive:true});
const webPage = source.replace(/  <script src="[^"]+"><\/script>\n/g,'')
  .replace('</body>', '  <script src="/game.js"></script>\n</body>')
  .replace('src/style.css','/style.css');
const assets={
  'index.html':webPage,
  'game.js':bundle,
  'style.css':css.replace('../assets/Cubic_11.woff2','/Cubic_11.woff2'),
  'Cubic_11.woff2':Buffer.from(font,'base64'),
  'OFL.txt':license
};
await Promise.all(Object.entries(assets).map(([name,data])=>writeFile(new URL(name,web),data)));
await reportSizes(offlineBytes,assets);
