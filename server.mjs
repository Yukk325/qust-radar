import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, realpath, stat } from 'node:fs/promises';
import { resolve, dirname, extname, relative, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createService } from './lib/service.mjs';
const root=dirname(fileURLToPath(import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.ico':'image/x-icon','.webmanifest':'application/manifest+json'};
async function loadJson(path,fallback) {try{return JSON.parse((await readFile(resolve(root,path),'utf8')).replace(/^\uFEFF/,''));}catch{return fallback;}}
export function mergeSnapshotCache(seed,cache){
  if(!Array.isArray(cache?.opportunities))return seed;
  const seedIds=new Set(seed.opportunities.map(o=>o.id));
  return {...seed,mode:cache.mode==='live'?'live':'snapshot',updatedAt:(cache.updatedAt||'')>(seed.updatedAt||'')?cache.updatedAt:seed.updatedAt,refresh:cache.refresh,
    opportunities:[...seed.opportunities,...cache.opportunities.filter(o=>!seedIds.has(o.id))]};
}
export async function makeServer() {
  const seed=await loadJson('data/seed.json',await loadJson('public/data.json',{opportunities:[]}));
  const cache=await loadJson('data/cache.json',null);
  const sources=await loadJson('data/sources.json',[]);
  const publicRoot=resolve(root,'public');await mkdir(publicRoot,{recursive:true});
  const service=createService({seed:mergeSnapshotCache(seed,cache),sources,save:async state=>{
    await mkdir(resolve(root,'data'),{recursive:true});
    await writeFile(resolve(root,'data/cache.json'),JSON.stringify(state,null,2),'utf8');
    await writeFile(resolve(publicRoot,'data.json'),JSON.stringify({...state,mode:'snapshot'},null,2),'utf8');
  }});
  return createServer(async(req,res)=>{
    try {
      const base=`http://127.0.0.1:${req.socket.localPort}`;
      // Host is not trusted for same-origin checks or file resolution.
      if(req.headers.host&&!['127.0.0.1','localhost','[::1]'].some(host=>req.headers.host===`${host}:${req.socket.localPort}`)) {res.writeHead(403);res.end('Forbidden host');return;}
      const requestUrl=new URL(req.url||'/',base);
      const origin=req.headers.origin;
      const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
      // localhost and 127.0.0.1 are both accepted local origins when navigating the server.
      const hostBase=`http://${req.headers.host||`127.0.0.1:${req.socket.localPort}`}`;
      const request=new Request(new URL(requestUrl.pathname+requestUrl.search,hostBase),{method:req.method,headers});
      const response=await service.handleApi(request);
      if(response){res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;}
      if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end('Method not allowed');return;}
      let pathname;try{pathname=decodeURIComponent(requestUrl.pathname);}catch{res.writeHead(400);res.end('Bad path');return;}
      if(pathname.includes('\0')||pathname.includes('\\')){res.writeHead(400);res.end('Bad path');return;}
      let target=resolve(publicRoot,`.${pathname==='/'?'/index.html':pathname}`);
      const rel=relative(publicRoot,target);if(rel.startsWith('..')||isAbsolute(rel)){res.writeHead(403);res.end('Forbidden');return;}
      let actual;try{actual=await realpath(target);const actualRel=relative(publicRoot,actual);if(actualRel.startsWith('..')||isAbsolute(actualRel))throw new Error('outside');if(!(await stat(actual)).isFile())throw new Error('not file');}catch{res.writeHead(404);res.end('Not found');return;}
      const data=await readFile(actual);res.writeHead(200,{'content-type':types[extname(actual)]||'application/octet-stream','x-content-type-options':'nosniff','cache-control':'no-cache','referrer-policy':'strict-origin-when-cross-origin'});res.end(req.method==='HEAD'?undefined:data);
    } catch(error) {console.error('Request failed:',error.message);if(!res.headersSent)res.writeHead(500,{'content-type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:'服务器暂时无法处理请求'}));}
  });
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  const server=await makeServer();const port=Number(process.env.PORT||4173);
  server.listen(port,'127.0.0.1',()=>console.log(`青科机会雷达运行于 http://127.0.0.1:${port}`));
}
