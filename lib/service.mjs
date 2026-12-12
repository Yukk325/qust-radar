import { allowedUrl, canonicalUrl, crawlSource, normalizeCachedOpportunity } from './crawler.mjs';
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
const REGIONS=new Set(['校内','青岛','山东','全国','国际','线上']);
const REFRESH_COOLDOWN_MS=60_000;
const LIVE_LIMIT=300,LIVE_MAX_AGE_DAYS=120;
// Automatically discovered records accumulate on every refresh and are never re-read once they
// scroll off a listing. Drop the stale ones and cap the remainder; curated records are untouched.
export function pruneLiveRecords(rows,nowDate=new Date()) {
  const cutoff=new Date(nowDate.getTime()-LIVE_MAX_AGE_DAYS*86_400_000).toISOString().slice(0,10);
  const today=new Date(nowDate.getTime()+8*3_600_000).toISOString().slice(0,10);
  const kept=rows.filter(row=>{
    if(!String(row.id).startsWith('live-')||row.verification!=='needs-review')return true;
    const dates=[row.deadline,row.eventEndDate,row.eventDate].filter(value=>typeof value==='string');
    if(dates.some(date=>date>=today))return true;
    return !(typeof row.publishedAt==='string'&&row.publishedAt<cutoff);
  });
  // The cap only trims automatic unreviewed rows; a live- id that was later verified is curated.
  const live=kept.filter(row=>String(row.id).startsWith('live-')&&row.verification==='needs-review');
  if(live.length<=LIVE_LIMIT)return kept;
  const drop=new Set(live.slice().sort((a,b)=>(a.publishedAt||'').localeCompare(b.publishedAt||''))
    .slice(0,live.length-LIVE_LIMIT).map(row=>row.id));
  return kept.filter(row=>!drop.has(row.id));
}
const sourceResult=(source,status,message)=>({id:source.id,name:source.name,url:source.url,region:source.region||'校内',status,message,count:0,error:null});
export function createService({seed=[],sources=[],save,fetchImpl=fetch,now=()=>new Date(),refreshTimeoutMs=24000}={}) {
  const initial=Array.isArray(seed)?{opportunities:seed}:seed;
  let state={opportunities:(initial.opportunities||[]).map(normalizeCachedOpportunity),updatedAt:initial.updatedAt||null,snapshotDate:initial.snapshotDate||null,mode:initial.mode==='live'?'live':'snapshot'};
  let refresh={running:false,lastRun:initial.refresh?.lastRun||null,results:[],discovered:0,region:null,selected:0};
  // Cooldowns are tracked per region so the documented one-region-at-a-time workflow is not
  // blocked by a refresh that only read a different region. Refreshing everything blocks all.
  const regionCooldowns=new Map();
  const cooldownUntil=key=>Math.max(regionCooldowns.get('all')||0,regionCooldowns.get(key)||0);
  const lastResults=new Map();
  const notRun=source=>sourceResult(source,'not-run',source.enabled===false?'未检索：来源已停用':!allowedUrl(source.url)?'未检索：来源不在HTTPS可信主机列表':'未检索');
  const snapshot=()=>({...state,refresh:{...refresh,results:[...refresh.results]}});
  async function runRefresh(selected,region) {
    const found=[];let cursor=0;
    const selectedIds=new Set(selected.map(source=>source.id));
    const results=sources.map(source=>{
      if(selectedIds.has(source.id))return sourceResult(source,'pending','等待检索');
      const result=notRun(source);
      if(source.enabled!==false&&allowedUrl(source.url))result.message=region&&(source.region||'校内')!==region?'本轮未检索：不属于所选地区':'本轮未检索：单次最多检索32个来源';
      return result;
    });
    const updateResult=result=>{const index=results.findIndex(row=>row.id===result.id);if(index>=0)results[index]=result;lastResults.set(result.id,result);refresh.results=[...results];};
    refresh.results=[...results];
    // Interactive requests keep the 24s default; scripts/refresh.mjs passes a larger budget
    // for scheduled batch runs. The Worker still uses the default because it never overrides it.
    const controller=new AbortController(),budget=setTimeout(()=>controller.abort(),Math.max(1,refreshTimeoutMs));
    const worker=async()=>{
      while(cursor<selected.length){
        const source=selected[cursor++];
        try {
          if(controller.signal.aborted)throw new Error('刷新达到总时间上限，本轮未继续访问');
          updateResult(sourceResult(source,'running','正在检索'));
          const data=await crawlSource(source,{fetchImpl,now,signal:controller.signal});
          found.push(...data.opportunities);
          updateResult({...sourceResult(source,data.errors.length?'partial':'ok',data.errors.length?'部分详情读取失败':'已检索'),count:data.opportunities.length,error:data.errors.length?`${data.errors.length} 条详情读取失败`:null,errors:data.errors,checkedAt:now().toISOString()});
        } catch(error) {
          updateResult({...sourceResult(source,'error','检索失败，已保留已有数据'),error:controller.signal.aborted?'刷新达到总时间上限，已保留已有数据':String(error.message||error).slice(0,180),checkedAt:now().toISOString()});
        }
      }
    };
    try {
      await Promise.all([worker(),worker(),worker()]);
      // A single notice can contain multiple manually reviewed projects. Protect each saved ID.
      const merged=[...state.opportunities],knownURLs=new Set(merged.map(row=>canonicalUrl(row.sourceUrl)).filter(Boolean));let discovered=0,updated=0;
      const protectedURLs=new Set(merged.filter(row=>row.verification==='verified'||!String(row.id).startsWith('live-')).map(row=>canonicalUrl(row.sourceUrl)).filter(Boolean));
      for(const row of found){
        const key=canonicalUrl(row.sourceUrl);if(key&&protectedURLs.has(key))continue;
        const existing=key&&knownURLs.has(key)?merged.findIndex(old=>canonicalUrl(old.sourceUrl)===key):-1;
        if(existing>=0){merged[existing]={...row,id:merged[existing].id};updated++;continue;}
        merged.push(row);if(key)knownURLs.add(key);discovered++;
      }
      if(discovered||updated) {
        const ordered=merged.sort((a,b)=>(b.publishedAt||'').localeCompare(a.publishedAt||''));
        state={...state,opportunities:pruneLiveRecords(ordered,now()),updatedAt:now().toISOString(),mode:'live'};
      }
      refresh={...refresh,running:false,lastRun:now().toISOString(),results,discovered};
      if(save)try{await save(snapshot());}catch(error){refresh.results.push({id:'persistence',name:'本地缓存',status:'error',count:0,error:`缓存写入失败：${error.message}`});}
    } catch(error) {
      refresh={...refresh,running:false,lastRun:now().toISOString(),results:[...results,{id:'refresh',status:'error',error:String(error.message||error)}]};
    } finally {clearTimeout(budget);}
  }
  return {async handleApi(request,env={}) {
    const url=new URL(request.url);if(!url.pathname.startsWith('/api/'))return null;
    if(url.pathname==='/api/refresh') {
      if(request.method!=='POST')return json({error:'Method not allowed'},405);
      const origin=request.headers.get('origin');if((origin&&origin!==url.origin)||request.headers.get('sec-fetch-site')==='cross-site')return json({error:'不接受跨站刷新请求'},403);
      const region=url.searchParams.get('region');
      if(region!==null&&!REGIONS.has(region))return json({error:'地区参数无效；可选：校内、青岛、山东、全国、国际、线上'},400);
      if(refresh.running)return json({message:'刷新正在进行',refresh},202);
      const cooldownKey=region||'all',waitUntil=cooldownUntil(cooldownKey);
      if(Date.now()<waitUntil)return json({error:`请稍后再刷新（约 ${Math.ceil((waitUntil-Date.now())/1000)} 秒后）`,refresh},429);
      const selected=sources.filter(source=>source.enabled!==false&&allowedUrl(source.url)&&(!region||(source.region||'校内')===region)).slice(0,32);
      regionCooldowns.set(cooldownKey,Date.now()+REFRESH_COOLDOWN_MS);
      refresh={running:true,lastRun:refresh.lastRun,results:[],discovered:0,region:region||'全部',selected:selected.length};
      const promise=runRefresh(selected,region);env.waitUntil?.(promise);
      return json({message:'已开始读取可信来源公开页面',refresh},202);
    }
    if(request.method!=='GET')return json({error:'Method not allowed'},405);
    if(url.pathname==='/api/opportunities')return json(snapshot());
    if(url.pathname==='/api/status')return json({updatedAt:state.updatedAt,mode:state.mode,refresh});
    if(url.pathname==='/api/sources')return json({sources:sources.map(source=>({...source,lastResult:refresh.results.find(result=>result.id===source.id)||lastResults.get(source.id)||notRun(source)}))});
    return json({error:'Unknown API route'},404);
  }};
}
