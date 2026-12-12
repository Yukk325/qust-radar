// Bundled by scripts/build.mjs with school snapshot, sources and static assets.
const service=createService({seed:SEED,sources:SOURCES});
export default {
  async fetch(request,env,ctx){
    const api=await service.handleApi(request,{waitUntil:promise=>ctx.waitUntil(promise)});
    if(api)return api;
    if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
    const url=new URL(request.url),path=url.pathname==='/'?'/index.html':url.pathname;
    const asset=ASSETS[path];
    if(!asset)return new Response('Not found',{status:404});
    return new Response(request.method==='HEAD'?null:asset.body,{headers:{
      'content-type':asset.type,'cache-control':'no-cache','x-content-type-options':'nosniff',
      'referrer-policy':'strict-origin-when-cross-origin',
      'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'self'; form-action 'none'"
    }});
  }
};
