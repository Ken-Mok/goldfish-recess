// Inline every runtime dependency, including the unmodified font and its licence.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { reportSizes } from './sizes.mjs';

const root = new URL('../', import.meta.url);
const read = (name, encoding='utf8') => readFile(new URL(name, root),encoding);
const font = (await read('assets/Cubic_11.woff2',null)).toString('base64');
const license = await read('assets/OFL.txt');
const css = await read('src/style.css');
const source = await read('index.html');
// Only the hosted game can enter a room. Bundle its QR encoder locally so
// room invitations never need an external service or an extra request.
const qrPath = createRequire(import.meta.url).resolve('qrcode-generator');
const qr = '/*!\n'+await read('assets/qrcode-license.txt')+'*/\n'+await readFile(qrPath,'utf8');
const scripts = [];
for (const [,src] of source.matchAll(/<script src="([^"]+)"><\/script>/g)) {
  scripts.push(await read(src));
}
if(!scripts.length) throw new Error('Missing game scripts');
scripts.unshift(qr);
if(scripts.some(code=>/<\/script/i.test(code))) throw new Error('Unexpected closing tag in game bundle');
let html = source.replace(/  <script src="[^"]+"><\/script>\n/g,'')
  .replace('</body>',() => '<script>\n'+scripts.join('\n')+'\n</script>\n'+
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
const offlineBytes=await save('goldfish-recess.html',html,css);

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
  'game.js':scripts.join('\n'),
  'style.css':css.replace('../assets/Cubic_11.woff2','/Cubic_11.woff2'),
  'Cubic_11.woff2':Buffer.from(font,'base64'),
  'OFL.txt':license
};
await Promise.all(Object.entries(assets).map(([name,data])=>writeFile(new URL(name,web),data)));
await reportSizes(offlineBytes,assets);
