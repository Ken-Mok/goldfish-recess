import {appendFile} from 'node:fs/promises';
import {brotliCompressSync,constants,gzipSync} from 'node:zlib';

const budget=1_000_000;
const gzipLevel=9,quality=6;

export async function reportSizes(bytes,assets,{log=console.log,summary=process.env.GITHUB_STEP_SUMMARY}={}) {
  const remaining=budget-bytes;
  const delta=Math.abs(remaining);
  const margin=remaining<0?'over':'available under';
  const status=`\`dist/goldfish-recess.html\` uses ${bytes} raw bytes. `+
    `${delta} ${delta===1?'byte':'bytes'} ${margin} the ${budget}-byte limit.`;
  const lines=[
    '## Build sizes', '', status, '',
    'Hosted files in bytes, with each compressed size estimated independently.', '',
    `| File | Raw | gzip (level ${gzipLevel}) | Brotli (quality ${quality}) |`,
    '| --- | ---: | ---: | ---: |'
  ];
  for(const [name,data] of Object.entries(assets)) {
    const gzip=gzipSync(data,{level:gzipLevel}).length;
    const brotli=brotliCompressSync(data,{params:{[constants.BROTLI_PARAM_QUALITY]:quality}}).length;
    lines.push(`| \`dist/web/${name}\` | ${Buffer.byteLength(data)} | ${gzip} | ${brotli} |`);
  }
  const report=lines.join('\n');
  log(report);
  if(summary) await appendFile(summary,report+'\n\n');
  if(remaining<0) throw new Error(status);
}
