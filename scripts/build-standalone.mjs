// Builds one self-contained HTML file that opens straight from disk (no server, read-only).
// ES modules cannot load over file://, so the frontend modules are flattened into one classic
// script and the JSON payloads are inlined behind a fetch shim.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const read=path=>readFile(resolve(root,path),'utf8');
const json=value=>JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');

// Drop the module boundaries; everything ends up in one function scope.
const strip=code=>code.replace(/^import\s[^;]*;\s*$/gm,'').replace(/^export\s+/gm,'');

const modules=['public/trusted-hosts.mjs','public/topics.mjs','public/logic.mjs','public/tuiming.mjs'];
const parts=[];
for(const file of modules)parts.push({file,code:strip(await read(file))});

// app.mjs declares its own `escape` helper, which would collide with the one in tuiming.mjs.
const appCode=strip(await read('public/app.mjs'))
  .replace(/const escape=/g,'const escapeApp=')
  .replace(/\bescape\(/g,'escapeApp(');
parts.push({file:'public/app.mjs',code:appCode});

const data=JSON.parse(await read('public/data.json'));
const sources=JSON.parse(await read('public/sources.json'));
const tuiming=JSON.parse(await read('public/tuiming.json'));
const sourceList=sources.sources||sources;

const shim=`const OFFLINE_PAYLOAD={'/api/opportunities':${json(data)},'/data.json':${json(data)},'/api/sources':{sources:${json(sourceList)}},'/sources.json':{sources:${json(sourceList)}},'/tuiming.json':${json(tuiming)}};
const offlineJson=(body,status)=>new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json; charset=utf-8'}});
const nativeFetch=window.fetch.bind(window);
window.fetch=(input,init={})=>{
  const raw=typeof input==='string'?input:input instanceof URL?input.pathname:String(input&&input.url||'');
  const key=raw.split('?')[0];
  if(Object.hasOwn(OFFLINE_PAYLOAD,key))return Promise.resolve(offlineJson(OFFLINE_PAYLOAD[key],200));
  if(key.startsWith('/api/'))return Promise.resolve(offlineJson({error:'这是离线单文件版本，不能检索更新。完整功能请运行 启动网站.cmd。'},400));
  return nativeFetch(input,init);
};`;

const bundle=`(async()=>{\n${shim}\n${parts.map(part=>part.code).join('\n')}\n})();`;
if(/^\s*(?:import|export)\s/m.test(bundle))throw new Error('module syntax survived the flatten step');
if(/\bconst escape=/.test(bundle))throw new Error('duplicate escape helper survived the rename');

const css=await read('public/style.css');
const favicon=(await read('public/favicon.svg')).trim();
let html=await read('public/index.html');
html=html.replace(/<link rel="icon"[^>]*>/,`<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,${Buffer.from(favicon,'utf8').toString('base64')}">`);
html=html.replace(/<link rel="stylesheet"[^>]*>/,`<style>\n${css}\n</style>`);
html=html.replace(/<script type="module"[^>]*><\/script>\s*/,'');
html=html.replace('</body>',`<script>\n${bundle}\n</script>\n</body>`);

const out=resolve(root,'dist/standalone/机会雷达-单文件版.html');
await mkdir(dirname(out),{recursive:true});
await writeFile(out,html,'utf8');
console.log(`Standalone: ${(Buffer.byteLength(html)/1024).toFixed(1)} KB · ${data.opportunities.length} records · ${sourceList.length} sources · ${tuiming.records.length} tuiming records`);
console.log(out);
