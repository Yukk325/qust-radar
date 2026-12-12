import test from 'node:test';
import assert from 'node:assert/strict';
import { createService, pruneLiveRecords } from '../lib/service.mjs';
import { allowedUrl, parseListing, parseArticle, decodeHtml, htmlText } from '../lib/crawler.mjs';

const source = {id:'student',name:'学生工作部',url:'https://student.qust.edu.cn/tzgg.htm',category:'通知公告',enabled:true};
const listing = `<ul><li><span>2026-11-24</span><a href="info/1001/123.htm" title="关于报名创新竞赛的通知">关于报名创新竞赛的通知</a></li><li><a href="info/1001/123.htm#top">关于报名创新竞赛的通知</a></li><a href="https://evil.example/info/1/1.htm">报名外部比赛</a><a href="javascript:alert(1)">比赛报名</a></ul>`;
const article = `<html><head><meta name="Article_PublishDate" content="2026-11-24"></head><body><h1>关于报名创新竞赛的通知</h1><div class="v_news_content"><p>面向本校本科生，组织创新竞赛。</p><p>活动时间：2026年12月10日。</p><p>请于2026年12月5日前完成报名。</p><script>alert('bad')</script></div></body></html>`;
const seed = {snapshotDate:'2026-11-28',updatedAt:'2026-11-28T00:00:00Z',opportunities:[{id:'kept',title:'已保存机会',sourceUrl:'https://student.qust.edu.cn/info/1/2.htm',deadline:null,eventDate:null}]};

test('outgoing URLs require HTTPS, explicit official hosts, no credentials or alternate ports', () => {
  assert.equal(allowedUrl('https://student.qust.edu.cn/info/1/1.htm'),true);
  for(const url of ['http://student.qust.edu.cn/','https://student.qust.edu.cn.evil.test/','https://unknown.qust.edu.cn/','https://user@localhost/','https://student.qust.edu.cn:444/']) assert.equal(allowedUrl(url),false,url);
});
test('listing extracts official detail URLs and deduplicates fragments without navigation',()=>{
  const rows=parseListing(listing,source);
  assert.equal(rows.length,1);
  assert.equal(rows[0].url,'https://student.qust.edu.cn/info/1001/123.htm');
  assert.equal(rows[0].publishedAt,'2026-11-24');
});
test('article separates deadline from event date and strips scripts',()=>{
  const row=parseArticle(article,{title:'关于报名创新竞赛的通知',url:'https://student.qust.edu.cn/info/1001/123.htm'},source,new Date('2026-11-28T00:00:00Z'));
  assert.equal(row.deadline,'2026-12-05');
  assert.equal(row.eventDate,'2026-12-10');
  assert.equal(row.publishedAt,'2026-11-24');
  assert.equal(row.verification,'needs-review');
  assert.equal(row.category,'竞赛比赛');
  assert.doesNotMatch(row.summary,/alert|bad|script/);
});
test('event dates and yearless or invalid dates never become invented deadlines',()=>{
  const row=parseArticle('<div class="v_news_content">活动时间：2026年12月10日。报名截止：12月5日。</div>',{title:'讲座通知',url:'https://student.qust.edu.cn/info/1/3.htm'},source,new Date('2026-11-28'));
  assert.equal(row.deadline,null);
  assert.equal(row.eventDate,'2026-12-10');
  const invalid=parseArticle('<div class="v_news_content">报名截止：2026年2月30日。</div>',{title:'报名通知',url:'https://student.qust.edu.cn/info/1/4.htm'},source,new Date('2026-11-28'));
  assert.equal(invalid.deadline,null);
});
test('GBK-declared HTML decodes Chinese',()=>{
  assert.equal(decodeHtml(new Uint8Array([0xb1,0xa8,0xc3,0xfb]),'text/html; charset=gb2312'),'报名');
});
test('museum listings decode ellipses and details recover the full title and article body',()=>{
  const museum={...source,listingKind:'museum',url:'https://www.qingdaomuseum.cn/'};
  const [item]=parseListing('<a href="/news/detail/8151" title="红陶修复活动预告&hellip;">红陶修复活动预告&hellip;</a>',museum);
  assert.equal(item.title,'红陶修复活动预告…');
  const page='<body><div>搜索 讲解服务 回到顶部</div><h1>红陶修复活动预告 &amp; 体验半日营</h1><div class="article-content"><p>面向公众，认识新石器时代陶器。</p></div></body>';
  const row=parseArticle(page,item,museum);
  assert.equal(row.title,'红陶修复活动预告 & 体验半日营');
  assert.equal(row.summary,'面向公众，认识新石器时代陶器。');
});
test('a listing detail without an article body omits page navigation and dates',()=>{
  const museum={...source,listingKind:'museum',url:'https://www.qingdaomuseum.cn/'};
  const page='<body><nav>活动时间：2026年12月10日</nav><div>搜索 讲解服务 回到顶部</div></body>';
  const item={title:'红陶修复活动预告',url:'https://www.qingdaomuseum.cn/news/detail/8151'};
  const row=parseArticle(page,item,museum);
  assert.match(row.summary,/正文暂未解析/);
  assert.equal(row.eventDate,null);
});
test('snapshot remains on upstream failure and refresh exposes source error',async()=>{
  const service=createService({seed,sources:[source],fetchImpl:async()=>new Response('blocked',{status:503}),now:()=>new Date('2026-11-28')});
  const initial=await (await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(initial.mode,'snapshot');
  let work;
  const accepted=await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>{work=p;}});
  assert.equal(accepted.status,202);
  await work;
  const state=await (await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.opportunities[0].id,'kept');
  assert.equal(state.mode,'snapshot');
  assert.equal(state.refresh.results[0].status,'error');
  assert.match(state.refresh.results[0].error,/503/);
});
test('refresh parses real HTML path, preserves seed, persists and exposes live data',async()=>{
  let saved;
  const service=createService({seed,sources:[source],save:async s=>{saved=s;},fetchImpl:async url=>new Response(url===source.url?listing:article,{headers:{'content-type':'text/html; charset=utf-8'}}),now:()=>new Date('2026-11-28')});
  let work;
  await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>{work=p;}});
  await work;
  const state=await (await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.mode,'live');
  assert.equal(state.opportunities.length,2);
  assert.equal(state.refresh.discovered,1);
  assert.equal(saved.opportunities.length,2);
  assert.equal(state.refresh.running,false);
});
test('refresh rejects cross-origin submissions and has no arbitrary URL proxy',async()=>{
  const service=createService({seed,sources:[source]});
  const cross=await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST',headers:{origin:'https://evil.test'}}));
  assert.equal(cross.status,403);
  assert.equal(await service.handleApi(new Request('http://localhost/anything')),null);
  const proxy=await service.handleApi(new Request('http://localhost/api/fetch?url=http://localhost/'));
  assert.equal(proxy.status,404);
});
test('upstream redirect outside whitelist is rejected and cannot fetch target',async()=>{
  const service=createService({seed,sources:[source],fetchImpl:async()=>new Response('',{status:302,headers:{location:'https://evil.test/'}})});
  let work;
  await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>{work=p;}});
  await work;
  const status=await (await service.handleApi(new Request('http://localhost/api/status'))).json();
  assert.equal(status.refresh.results[0].status,'error');
  assert.match(status.refresh.results[0].error,/白名单|allowed/i);
});

test('verified projects sharing a source URL survive coarse refresh without losing IDs or dates',async()=>{
  const url='https://student.qust.edu.cn/info/1001/123.htm';
  const verified=[{id:'project-a',title:'项目甲',sourceUrl:url,verification:'verified',deadline:'2026-12-01'},{id:'project-b',title:'项目乙',sourceUrl:url,verification:'verified',deadline:'2026-12-08'}];
  const service=createService({seed:{opportunities:verified},sources:[source],fetchImpl:async u=>new Response(u===source.url?listing:article,{headers:{'content-type':'text/html'}})});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.deepEqual(state.opportunities.map(r=>[r.id,r.title,r.deadline]),[['project-a','项目甲','2026-12-01'],['project-b','项目乙','2026-12-08']]);
  assert.equal(state.refresh.discovered,0);
});
test('listing excludes after-the-fact reports, published results and administrative tasks',()=>{
  const html=['学校成功举办创新创业大赛','关于创新大赛获奖名单的公示','关于本周学工值班安排的通知','关于举办创新创业大赛报名的通知'].map((title,i)=>`<li><a href="info/1/${i}.htm">${title}</a></li>`).join('');
  assert.deepEqual(parseListing(html,source).map(r=>r.title),['关于举办创新创业大赛报名的通知']);
});
test('listing removes embedded publication date from display title',()=>{
  const rows=parseListing('<li><a href="info/1/9.htm">关于开展学生竞赛报名的通知 2026年11月28日</a></li>',source);
  assert.equal(rows[0].title,'关于开展学生竞赛报名的通知');
  assert.equal(rows[0].publishedAt,'2026-11-28');
});


test('readable official column with no remaining invitations completes without false source failure',async()=>{
  const service=createService({seed,sources:[source],fetchImpl:async()=>new Response('<li><a href="info/1/1.htm">关于获奖名单的公示</a></li>',{headers:{'content-type':'text/html'}})});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.refresh.results[0].status,'ok');
  assert.equal(state.refresh.results[0].count,0);
  assert.equal(state.opportunities[0].id,'kept');
});

test('teaching administration and staff-only notices do not enter student opportunity feed',()=>{
  const titles=['关于开展课程教学改革专项课题申报的通知','关于研究生学位授予工作的通知','2026年端午节放假研究生教学调整通知','关于组织学生会工作考核评价的通知','关于开展学生竞赛报名的通知'];
  const html=titles.map((title,i)=>`<li><a href="info/1/${i}.htm">${title}</a></li>`).join('');
  assert.deepEqual(parseListing(html,source).map(r=>r.title),['关于开展学生竞赛报名的通知']);
});

test('refresh has an overall budget so a slow upstream cannot leave Worker status running forever',async()=>{
  const service=createService({seed,sources:[source],refreshTimeoutMs:20,fetchImpl:async(_url,{signal})=>new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('upstream timeout')),{once:true}))});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});
  await Promise.race([task,new Promise((_,reject)=>setTimeout(()=>reject(new Error('refresh exceeded budget')),200))]);
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.refresh.running,false);
  assert.equal(state.refresh.results[0].status,'error');
  assert.equal(state.opportunities[0].id,'kept');
});

test('cached automatic records refresh in place while manually curated records stay protected',async()=>{
  const url='https://student.qust.edu.cn/info/1001/123.htm';
  const automatic={id:'live-oldstable',title:'旧自动摘要',sourceUrl:url,verification:'needs-review',deadline:null};
  const service=createService({seed:{opportunities:[automatic]},sources:[source],fetchImpl:async u=>new Response(u===source.url?listing:article,{headers:{'content-type':'text/html'}})});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.opportunities.length,1);
  assert.equal(state.opportunities[0].id,'live-oldstable');
  assert.equal(state.opportunities[0].deadline,'2026-12-05');
  assert.equal(state.refresh.discovered,0);
});

test('unknown audience is explicitly uncertain instead of guessed to be students',()=>{
  const row=parseArticle('<div class="v_news_content">欢迎有兴趣者参加。</div>',{title:'项目申请通知',url:'https://student.qust.edu.cn/info/1/5.htm'},source);
  assert.equal(row.audience,'参加对象待核验；具体学院、年级和资格以原文为准');
});
test('teacher-only eligibility in article body cannot enter student feed',async()=>{
  const page='<div class="v_news_content">申请对象为本校在职专任教师。申请截止：2026年12月15日。</div>';
  const row=parseArticle(page,{title:'关于组织海外访学项目申请的通知',url:'https://student.qust.edu.cn/info/1/5.htm'},source);
  assert.match(row.audience,/教师/);
  assert.equal(row.studentEligible,false);
  const list='<li><a href="info/1/5.htm">关于组织海外访学项目申请的通知</a></li>';
  const service=createService({seed:[],sources:[source],fetchImpl:async url=>new Response(url===source.url?list:page,{headers:{'content-type':'text/html'}})});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.opportunities.length,0);
});
test('explicit mixed student and teacher eligibility stays visible with truthful audience',()=>{
  const row=parseArticle('<div class="v_news_content">参加对象为全校师生，欢迎本科生和研究生报名。</div>',{title:'关于海外访学项目申请的通知',url:'https://student.qust.edu.cn/info/1/6.htm'},source);
  assert.match(row.audience,/师生/);
  assert.notEqual(row.studentEligible,false);
});

test('mixed teacher and student title is not rejected by staff-only title filter',()=>{
  const rows=parseListing('<li><a href="info/1/8.htm">关于组织教师和学生报名海外访学项目的通知</a></li>',source);
  assert.equal(rows.length,1);
});

const pageSource={id:'unv',name:'UN Volunteers',title:'UNV Online Volunteering',url:'https://www.unv.org/become-online-volunteer',category:'志愿活动',adapter:'page',region:'国际',scope:'不限校区',enabled:true};
const pageHtml='<html><head><title>UN Volunteers</title></head><body><nav>Footer distraction</nav><main><h1>Online volunteering</h1><p>Discover remote volunteering assignments. Check the age, language and location requirements for each assignment.</p><a href="https://evil.example/opportunities">Other website</a></main><footer>Copyright</footer></body></html>';
test('expanded trusted hosts accept official domestic and international HTTPS and reject private or unknown targets',()=>{
  for(const url of ['https://qust.edu.cn/','https://hg.qust.edu.cn/','https://gmxq.qust.edu.cn/','https://yzs.qust.edu.cn/','https://www.unv.org/','https://www.ncss.cn/','https://education.ec.europa.eu/','https://www.kaggle.com/'])assert.equal(allowedUrl(url),true,url);
  for(const url of ['https://127.0.0.1/','https://10.0.0.1/','https://[::1]/','https://www.unv.org.evil.example/','http://www.unv.org/','https://unknown.unv.org/'])assert.equal(allowedUrl(url),false,url);
});
test('page adapter fetches only configured official entry page and preserves conservative participation fields',async()=>{
  const requested=[];
  const {crawlSource}=await import('../lib/crawler.mjs');
  const result=await crawlSource(pageSource,{fetchImpl:async url=>{requested.push(url);return new Response(pageHtml,{headers:{'content-type':'text/html'}});}});
  assert.deepEqual(requested,[pageSource.url]);
  assert.equal(result.opportunities.length,1);
  const row=result.opportunities[0];
  assert.equal(row.title,'UNV Online Volunteering');
  assert.equal(row.sourceUrl,pageSource.url);
  assert.equal(row.region,'国际');
  assert.equal(row.scope,'不限校区');
  assert.equal(row.participation,'资格待确认');
  assert.equal(row.eligibility,row.audience);
  assert.equal(row.verification,'needs-review');
  assert.equal(row.deadline,null);
  assert.equal(row.statusHint,'needs-review');
  assert.match(row.summary,/Discover remote volunteering assignments/);
  assert.doesNotMatch(row.summary,/Footer distraction|Copyright/);
});
test('page adapter uses visible English heading and body fallback without Chinese title keywords',async()=>{
  const {crawlSource}=await import('../lib/crawler.mjs');
  const result=await crawlSource({...pageSource,title:undefined},{fetchImpl:async()=>new Response('<body><header>Navigation</header><h1>Remote assignments</h1><p>Review individual assignment eligibility.</p><script>bad()</script></body>',{headers:{'content-type':'text/html'}})});
  assert.equal(result.opportunities[0].title,'Remote assignments');
  assert.match(result.opportunities[0].summary,/Review individual assignment eligibility/);
  assert.doesNotMatch(result.opportunities[0].summary,/bad\(\)|Navigation/);
});
test('article exposes configured region and campus scope without claiming universal eligibility',()=>{
  const row=parseArticle(article,{title:'关于报名创新竞赛的通知',url:'https://student.qust.edu.cn/info/1001/123.htm'},{...source,region:'山东',scope:'不限校区'});
  assert.equal(row.region,'山东');assert.equal(row.scope,'不限校区');assert.equal(row.participation,'资格待确认');assert.equal(row.eligibility,row.audience);
});
test('region refresh selects configured matching sources only and every other source stays visibly not searched',async()=>{
  const calls=[];
  const service=createService({seed,sources:[{...source,region:'校内'},pageSource],fetchImpl:async url=>{calls.push(url);return new Response(pageHtml,{headers:{'content-type':'text/html'}});}});
  const initial=await(await service.handleApi(new Request('http://localhost/api/sources'))).json();
  assert.equal(initial.sources[1].lastResult.status,'not-run');
  assert.match(initial.sources[1].lastResult.message,/未检索/);
  let task;const response=await service.handleApi(new Request('http://localhost/api/refresh?region='+encodeURIComponent('国际')+'&url=https://127.0.0.1/',{method:'POST'}),{waitUntil:p=>task=p});
  assert.equal(response.status,202);await task;
  assert.deepEqual(calls,[pageSource.url]);
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.refresh.region,'国际');
  assert.equal(state.refresh.results.find(r=>r.id==='student').status,'not-run');
  assert.equal(state.refresh.results.find(r=>r.id==='unv').status,'ok');
  assert.equal(state.opportunities.some(r=>r.region==='国际'),true);
});
test('invalid region is rejected without fetching client supplied URLs',async()=>{
  const service=createService({sources:[pageSource],fetchImpl:async()=>{throw new Error('must not fetch');}});
  const response=await service.handleApi(new Request('http://localhost/api/refresh?region=https://127.0.0.1/',{method:'POST'}));
  assert.equal(response.status,400);
});
test('refresh visits up to 32 configured sources with concurrency at most three and reports overflow',async()=>{
  let active=0,maxActive=0,calls=0;
  const sources=Array.from({length:34},(_,i)=>({...pageSource,id:'page-'+i,url:'https://www.unv.org/entry/'+i}));
  const service=createService({sources,fetchImpl:async()=>{active++;calls++;maxActive=Math.max(maxActive,active);await new Promise(r=>setTimeout(r,1));active--;return new Response(pageHtml,{headers:{'content-type':'text/html'}});}});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  assert.equal(calls,32);assert.ok(maxActive<=3);assert.ok(maxActive>1);
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.equal(state.refresh.results.length,34);
  assert.equal(state.refresh.results.find(r=>r.id==='page-33').status,'not-run');
  assert.match(state.refresh.results.find(r=>r.id==='page-33').message,/32/);
});
test('manual multi-project entries from new official hosts survive page refresh',async()=>{
  const manual=[{id:'unv-a',title:'项目A',sourceUrl:pageSource.url,verification:'verified',deadline:'2026-12-01'},{id:'unv-b',title:'项目B',sourceUrl:pageSource.url,verification:'needs-review',deadline:null}];
  const service=createService({seed:manual,sources:[pageSource],fetchImpl:async()=>new Response(pageHtml,{headers:{'content-type':'text/html'}})});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const state=await(await service.handleApi(new Request('http://localhost/api/opportunities'))).json();
  assert.deepEqual(state.opportunities.map(r=>r.id),['unv-a','unv-b']);assert.equal(state.refresh.discovered,0);
  assert.equal(state.refresh.results[0].status,'ok');
});

test('sources API prioritizes current pending status over an unsearched fallback',async()=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  const sources=Array.from({length:4},(_,i)=>({...pageSource,id:'waiting-'+i,url:'https://www.unv.org/entry/'+i}));
  const service=createService({sources,fetchImpl:async()=>{await gate;return new Response(pageHtml,{headers:{'content-type':'text/html'}});}});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});
  try {
    const status=await(await service.handleApi(new Request('http://localhost/api/status'))).json();
    const rows=await(await service.handleApi(new Request('http://localhost/api/sources'))).json();
    assert.equal(status.refresh.results.find(row=>row.id==='waiting-3').status,'pending');
    assert.equal(rows.sources.find(row=>row.id==='waiting-3').lastResult.status,'pending');
  } finally {release();await task;}
});
test('sources API reports not-run for unselected current region instead of a previous successful run',async()=>{
  const local={...pageSource,id:'local-portal',url:'https://www.ncss.cn/',region:'全国'};
  const sources=[local,pageSource];
  const service=createService({sources,fetchImpl:async()=>new Response(pageHtml,{headers:{'content-type':'text/html'}})});
  let first;await service.handleApi(new Request('http://localhost/api/refresh?region='+encodeURIComponent('全国'),{method:'POST'}),{waitUntil:p=>first=p});await first;
  const previous=await(await service.handleApi(new Request('http://localhost/api/sources'))).json();
  assert.equal(previous.sources[0].lastResult.status,'ok');
  const originalNow=Date.now;
  let second;
  try {
    Date.now=()=>originalNow()+61_000;
    const accepted=await service.handleApi(new Request('http://localhost/api/refresh?region='+encodeURIComponent('国际'),{method:'POST'}),{waitUntil:p=>second=p});
    assert.equal(accepted.status,202);await second;
  } finally {Date.now=originalNow;}
  const status=await(await service.handleApi(new Request('http://localhost/api/status'))).json();
  const rows=await(await service.handleApi(new Request('http://localhost/api/sources'))).json();
  assert.equal(status.refresh.results.find(row=>row.id==='local-portal').status,'not-run');
  assert.equal(rows.sources.find(row=>row.id==='local-portal').lastResult.status,'not-run');
});

// --- regressions from the 2026-12 review ---

test('article body is read from the real container, not the sidebar that also contains "v_content"',()=>{
  const jw={...source,id:'academic',url:'https://jw.qust.edu.cn/tzgg.htm'};
  const page='<body><div id="sub_nav_content"><ul class="sidebar"></ul></div><div id="vsb_content"><p>各学院、校区：现就报送本科教学实验室信息有关事项通知如下。</p></div></body>';
  const row=parseArticle(page,{title:'关于做好本科教学实验室信息报送的通知',url:'https://jw.qust.edu.cn/info/1069/10248.htm'},jw,new Date('2026-11-28'));
  assert.match(row.summary,/本科教学实验室信息/);
  assert.doesNotMatch(row.summary,/正文暂未解析/);
});
test('inline tags no longer split numbers and words inside the extracted text',()=>{
  const page='<div class="v_news_content"><p>为做好202<span>6</span>年度本科<b>教学</b>实验室统计工作。</p></div>';
  const row=parseArticle(page,{title:'关于开展统计工作的通知',url:'https://jw.qust.edu.cn/info/1/9.htm'},source,new Date('2026-11-28'));
  assert.match(row.summary,/2026年度本科教学实验室/);
});
test('pages without a known container use the densest text block instead of navigation',()=>{
  const nav='<div id="nav">'+'<a href="/notice/1.htm">通知公告</a>'.repeat(60)+'</div>';
  const body='<div class="maintext2"><p>'+'青岛市图书馆联合启文堂书画社推出明德学堂传统国学课，本周四开讲，报名请扫码入场。'.repeat(4)+'</p></div>';
  const row=parseArticle('<body>'+nav+body+'</body>',{title:'明德学堂传统国学课',url:'https://qdlib.net/html/huodongyugao/yuedu/20261103_5346.html'},{...source,id:'city-library',listingKind:'library',url:'https://qdlib.net/html/huodongyugao/'},new Date('2026-11-28'));
  assert.match(row.summary,/明德学堂传统国学课/);
  assert.doesNotMatch(row.summary,/通知公告/);
});
test('connection failures are reported in Chinese instead of raw runtime text',async()=>{
  const failing=Object.assign(new TypeError('fetch failed'),{cause:{code:'ENOTFOUND'}});
  const service=createService({seed,sources:[source],fetchImpl:async()=>{throw failing;}});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const status=await(await service.handleApi(new Request('http://localhost/api/status'))).json();
  assert.equal(status.refresh.results[0].status,'error');
  assert.match(status.refresh.results[0].error,/无法连接/);
  assert.doesNotMatch(status.refresh.results[0].error,/fetch failed|ENOTFOUND/);
});
test('an aborted page read is described as a timeout, not "This operation was aborted"',async()=>{
  const service=createService({seed,sources:[source],fetchImpl:async()=>{throw Object.assign(new Error('This operation was aborted'),{name:'AbortError'});}});
  let task;await service.handleApi(new Request('http://localhost/api/refresh',{method:'POST'}),{waitUntil:p=>task=p});await task;
  const status=await(await service.handleApi(new Request('http://localhost/api/status'))).json();
  assert.match(status.refresh.results[0].error,/超时|时间上限/);
  assert.doesNotMatch(status.refresh.results[0].error,/abort/i);
});
test('refreshing one region does not stand in the way of a different region',async()=>{
  const local={...source,id:'local',region:'校内'};
  const service=createService({sources:[local,pageSource],fetchImpl:async url=>new Response(url===local.url?listing:pageHtml,{headers:{'content-type':'text/html'}})});
  const start=async region=>{let task;const response=await service.handleApi(new Request('http://localhost/api/refresh?region='+encodeURIComponent(region),{method:'POST'}),{waitUntil:p=>task=p});if(task)await task;return response;};
  assert.equal((await start('校内')).status,202);
  assert.equal((await start('国际')).status,202);
  assert.equal((await service.handleApi(new Request('http://localhost/api/refresh?region='+encodeURIComponent('校内'),{method:'POST'}))).status,429);
});
test('stale automatic discoveries are pruned while curated and still-open records stay',()=>{
  const rows=[
    {id:'curated',title:'人工核验',verification:'verified',publishedAt:'2020-01-01'},
    {id:'live-old',title:'过期线索',verification:'needs-review',publishedAt:'2020-01-01'},
    {id:'live-open',title:'仍可报',verification:'needs-review',publishedAt:'2020-01-01',deadline:'2027-01-01'},
    {id:'live-new',title:'新线索',verification:'needs-review',publishedAt:'2026-11-20'}
  ];
  assert.deepEqual(pruneLiveRecords(rows,new Date('2026-11-28')).map(r=>r.id),['curated','live-open','live-new']);
});

test('publication dates wrapped in an inline tag are still stripped from the display title',()=>{
  const rows=parseListing('<li><a href="info/1/9.htm">关于开展学生竞赛报名的通知<span>2026年11月28日</span></a></li>',source);
  assert.equal(rows[0].title,'关于开展学生竞赛报名的通知');
  assert.equal(rows[0].publishedAt,'2026-11-28');
  const emph=parseListing('<li><a href="info/1/10.htm"><em>关于开展学生竞赛报名的通知</em><span>2026-11-28</span></a></li>',source);
  assert.equal(emph[0].title,'关于开展学生竞赛报名的通知');
});
test('latin text split by inline tags keeps a word break while CJK text is rejoined',()=>{
  assert.match(htmlText('<p>Volunteer<b>Now</b> program</p>'),/Volunteer Now program/);
  assert.match(htmlText('<p>为做好202<span>6</span>年度本科<b>教学</b>工作</p>'),/2026年度本科教学工作/);
});
test('the size cap never trims a live row that a reviewer verified',()=>{
  const rows=Array.from({length:305},(_,i)=>({id:'live-'+i,title:'自动'+i,verification:'needs-review',publishedAt:'2026-12-0'+(i%9+1)}));
  rows.push({id:'live-verified',title:'已核验',verification:'verified',publishedAt:'2020-01-01'});
  const kept=pruneLiveRecords(rows,new Date('2026-12-09'));
  assert.ok(kept.some(row=>row.id==='live-verified'));
  assert.equal(kept.filter(row=>row.verification==='needs-review').length,300);
});

test('digits split across a run of adjacent tags are rejoined',()=>{
  assert.equal(htmlText('<p>为做好202</span><span style="font-size:19px">6</span><span>年度工作</span></p>'),'为做好2026年度工作');
});
