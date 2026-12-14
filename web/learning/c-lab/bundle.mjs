import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join} from 'node:path';
import {drivers} from './drivers.mjs';

const read=name=>readFileSync(new URL(name,import.meta.url),'utf8');
const added=JSON.parse(read('examples.json'));
const boundaries=JSON.parse(read('boundaries.json'));
export function attachLab(site){
  const entries=Object.entries(site.c).filter(([,q])=>q.code);
  for(const [id,q] of entries){
    if(added[id]){
      if(q.samples?.length)throw Error('Duplicate samples: '+id);
      q.samples=[added[id]];
      q.supplement=true;
    }
    if(boundaries[id])q.samples.push(...boundaries[id]);
    if(drivers[id])q.judge=drivers[id];
    if(!q.samples?.length||!q.samples.every(pair=>pair.length===2&&pair.every(x=>typeof x==='string')))throw Error('Missing C sample: '+id);
  }
  for(const id of [...Object.keys(added),...Object.keys(drivers),...Object.keys(boundaries)])if(!site.c[id]?.code)throw Error('Unknown C program: '+id);
  console.log('C lab:',entries.length,'programs,',entries.reduce((n,[,q])=>n+q.samples.length,0),'sample tests');
}

export function buildLab(bundle){
  const license=['xcc','wasi'].map(name=>read('vendor/'+name+'-LICENSE.txt')).join('\n');
  const worker=[read('vendor/shim.js'),'const xcc='+read('vendor/xcc.json')+';',
    'const scanfSource='+JSON.stringify(read('vendor/vfscanf.c'))+';',read('worker.js')].join('\n');
  // Classic script + Blob keeps file:// usable without fetch, imports or a local server.
  writeFileSync(join(bundle,'c-toolchain.js'),'/*\n'+license+'\n*/\nglobalThis.cWorkerSource='+JSON.stringify(worker)+';\n');
  for(const name of ['c-lab.js','c-lab.css'])copyFileSync(new URL(name,import.meta.url),join(bundle,name));
}
