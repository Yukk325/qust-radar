import {CATEGORIES,COLORS,chinaToday,statusOf,filterItems,isStanding,safeUrl,regionOf,participationOf} from './logic.mjs';
import {categoryOf,LIFE_CATEGORIES,matchesCategory} from './topics.mjs';
import {mountTuiming} from './tuiming.mjs';
import {decryptToken} from './refresh-auth.mjs';
import {triggerRefresh} from './refresh-client.mjs';
const $=id=>document.getElementById(id);
// Set by scripts/build-pages.mjs when the site is hosted as a static GitHub Pages snapshot.
const STATIC=window.__RADAR_STATIC__===true;
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let data={opportunities:[]},sources=[],category='全部',favoritesOnly=false,polling=false,toastTimer;
let refreshConfig=null,refreshConfigLoaded=false,refreshBusy=false;
let view='current',interest='';
const viewDescriptions={
  current:'优先看日期已核验的报名、活动和开放项目。',
  explore:'按兴趣找可以尝试的任务、课程和活动。详情里有第一步和延伸入口。',
  pending:'这些线索尚待核验。请打开原文确认参加条件和日期。',
  all:'校区筛选会保留全校与不限校区的机会。'
};
const firstPage=6;
let visibleLimit=firstPage;
let favorites=[];try{const stored=JSON.parse(localStorage.getItem('qust-radar-favorites')||'[]');favorites=Array.isArray(stored)?stored.filter(x=>typeof x==='string'):[];}catch{}
const activityDays=o=>[o.eventDate,o.eventEndDate||o.eventEndMonth].filter(Boolean).join(' 至 ');
const colors=c=>COLORS[CATEGORIES.indexOf(c)]||'#5a6b7d';
const filters=()=>({q:$('q').value,region:$('region').value,scope:$('scope').value,participation:$('participation').value,sort:$('sort').value,includeClosed:$('include-closed').checked,category,favoritesOnly,favorites,view,interest:view==='explore'?interest:''});
const formatDate=value=>new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(value));
async function request(path,options={}){const res=await fetch(path,{...options,signal:AbortSignal.timeout(15000)});if(!res.ok){let error;try{error=(await res.json()).error;}catch{}throw new Error(error||`请求未完成（${res.status}）`);}return res.json();}
function toast(text){clearTimeout(toastTimer);$('toast').textContent=text;$('toast').hidden=false;toastTimer=setTimeout(()=>$('toast').hidden=true,3200);}
function notice(text,error=false){$('notice').hidden=!text;$('notice').textContent=text;$('notice').classList.toggle('error',error);}
function setBusy(busy){$('refresh-btn').disabled=busy;$('refresh-btn').textContent=busy?'正在检索…':'↻ 检索更新';}
function save(id){favorites=favorites.includes(id)?favorites.filter(x=>x!==id):[...favorites,id];try{localStorage.setItem('qust-radar-favorites',JSON.stringify(favorites));}catch{toast('浏览器限制了本地保存，收藏仅本次有效');}render();}
function render(){
  const items=data.opportunities,today=chinaToday(),current=filters(),display=filterItems(items,current,today);
  const visible=display.slice(0,visibleLimit);
  $('total').textContent=items.length;
  $('active').textContent=items.filter(o=>{const s=statusOf(o,today);return !s.closed&&s.days!==null;}).length;
  $('urgent').textContent=items.filter(o=>{const s=statusOf(o,today);return !s.closed&&s.days!==null&&s.days>=0&&s.days<=7;}).length;
  $('source-count').textContent=new Set([...sources.map(s=>{try{return new URL(s.url).hostname;}catch{return s.name;}}),...items.map(o=>{try{return new URL(o.sourceUrl).hostname;}catch{return o.source;}})]).size;
  const date=data.updatedAt?formatDate(data.updatedAt):data.snapshotDate||'未提供';
  const lastRun=data.refresh?.lastRun;
  $('updated').textContent=`${data.mode==='live'?'记录更新':'收录快照'} ${date} · ${lastRun?'最近检索 '+formatDate(lastRun):'暂无检索记录'}${STATIC?' · 云端自动更新':''}`;
  for(const button of $('opportunity-views').querySelectorAll('[data-view]')){
    const selected=button.dataset.view;
    button.setAttribute('aria-pressed',String(view===selected&&!favoritesOnly));
    button.querySelector('[data-view-count]').textContent=filterItems(items,{...current,view:selected,interest:'',favoritesOnly:false},today).length;
  }
  $('interests').hidden=view!=='explore'||favoritesOnly;
  for(const button of $('interests').querySelectorAll('[data-interest]')){
    button.setAttribute('aria-pressed',String(interest===button.dataset.interest));
  }
  $('view-description').textContent=favoritesOnly?'查看当前浏览器保存的机会。':viewDescriptions[view];
  const counts=filterItems(items,{...current,category:'全部'},today);
  const chips=list=>list.map(c=>`<button class="chip${c===category?' on':''}" aria-pressed="${c===category}" data-category="${escape(c)}" style="--c:${colors(c)}">${c!=='全部'?'<span class="dot" aria-hidden="true"></span>':''}${c}<span class="count">${c==='保研推免'?'专题':c==='全部'?counts.length:counts.filter(o=>matchesCategory(o,c)).length}</span></button>`).join('');
  const study=['全部',...CATEGORIES.filter(c=>!LIFE_CATEGORIES.includes(c))];
  $('categories').innerHTML=`<div class="category-line"><span>学业与发展</span><div class="chips" role="group" aria-label="学业与发展">${chips(study)}</div></div><div class="category-line"><span>城市与生活</span><div class="chips" role="group" aria-label="城市与生活">${chips(LIFE_CATEGORIES)}</div></div>`;
  const savedCount=favorites.filter(id=>items.some(o=>o.id===id)).length;
  $('favorites-btn').textContent=(favoritesOnly?'★':'☆')+` 我的收藏${savedCount?' '+savedCount:''}`;$('favorites-btn').setAttribute('aria-pressed',String(favoritesOnly));
  $('result-count').textContent=`${display.length} 条${favoritesOnly?'已收藏的':''}机会${display.length>visible.length?' · 已显示 '+visible.length+' 条':''}${current.region!=='全部地区'?' · '+current.region:''}${category!=='全部'?' · '+category:''}`;
  $('list').innerHTML=visible.map(o=>{
    const s=statusOf(o,today),url=safeUrl(o.sourceUrl),saved=favorites.includes(o.id);
    const eligibility=o.eligibility||o.audience||'具体参加对象与条件请核对原文';
    const dateLine=o.verification==='needs-review'?'日期请查看原文':
      o.deadline?(o.deadlineLabel||'截止')+' '+o.deadline:activityDays(o)?'活动 '+activityDays(o):isStanding(o)?'查看当期安排':'日期见原文';
    return `<article class="card${s.closed?' closed':''}" style="--c:${colors(categoryOf(o))}">
      <div class="ctop"><span class="type">${escape(categoryOf(o))}</span><span class="status ${s.kind}">${s.text}</span></div>
      <h2><button data-detail="${escape(o.id)}">${escape(o.title)}</button></h2>
      <div class="meta"><span class="region-badge">${escape(regionOf(o))}</span><span>${escape(o.scope||'范围见原文')}</span><span class="source">${escape(o.source)}</span></div>
      <p class="summary">${escape(o.summary)}</p>
      ${o.firstStep?`<p class="first-step"><b>第一步</b> ${escape(o.firstStep)}</p>`:''}
      <div class="eligibility"><span class="participation">${escape(participationOf(o))}</span><p>${escape(eligibility.length>100?eligibility.slice(0,100)+'…':eligibility)}</p>${o.price?`<p class="price">${escape(o.price)}</p>`:''}</div>
      <div class="cfoot"><span class="deadline">${escape(dateLine)}</span><div class="actions">
        <button class="save-btn" data-save="${escape(o.id)}" aria-label="${saved?'取消收藏':'收藏'}：${escape(o.title)}" aria-pressed="${saved}">${saved?'★':'☆'}</button>
        <button class="btn" data-detail="${escape(o.id)}">详情</button>
        ${url?`<a class="btn" href="${escape(url)}" target="_blank" rel="noopener noreferrer" aria-label="查看原文：${escape(o.title)}">原文</a>`:''}
      </div></div></article>`;
  }).join('');
  $('empty').hidden=display.length>0;
  $('more-row').hidden=visible.length>=display.length;
  $('footer-sources').innerHTML=sources.slice(0,9).map(s=>safeUrl(s.url)?`<a href="${escape(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${escape(s.name)}</a>`:'').join('');
}
function showDialog(html,color){$('detail-dialog').style.setProperty('--c',color||'#d94f30');$('dialog-body').innerHTML=html;if(!$('detail-dialog').open)$('detail-dialog').showModal();}
function detail(id){const o=data.opportunities.find(x=>x.id===id);if(!o)return;const url=safeUrl(o.sourceUrl);
  const rows=[
    ['参加条件',o.eligibility||o.audience||'具体条件待核验'],
    [o.deadlineLabel||'截止',o.deadlineAt?formatDate(o.deadlineAt)+'（北京时间）':o.deadline],
    ['活动日期',activityDays(o)],['地点',o.location],['费用',o.price],['来源',o.source],
    ['地区',regionOf(o)],['适用校区',o.scope],['原文发布',o.publishedAt]
  ].filter(([,value])=>value);
  const related=(o.relatedLinks||[]).map(link=>{
    const href=safeUrl(link.url);
    return href?`<li><a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(link.label)}</a></li>`:'';
  }).filter(Boolean);
  showDialog(`<span class="type">${escape(categoryOf(o))}</span><h2 id="detail-title">${escape(o.title)}</h2>
    <p class="msum">${escape(o.summary)}</p>
    ${o.firstStep?`<p class="first-step"><b>第一步</b> ${escape(o.firstStep)}</p>`:''}
    <dl>${rows.map(([label,value])=>`<div class="mrow"><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join('')}</dl>
    ${related.length?`<section class="related-links"><h3>接着探索</h3><ul>${related.join('')}</ul></section>`:''}
    <p class="evidence"><b>${o.verification==='verified'?'核验说明':'待进一步核验'}</b><br>${escape(o.evidence||'自动抓取公开页面，尚未人工核验。请在报名前确认原文中的条件和日期。')}</p>
    <div class="mactions">${url?`<a class="btn solid" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${isStanding(o)?'打开官方入口':'查看官方原文'}</a>`:''}<button class="btn" id="copy-title">复制标题</button></div>`,colors(categoryOf(o)));
  $('copy-title').onclick=async()=>{try{await navigator.clipboard.writeText(o.title);toast('已复制标题');}catch{toast('浏览器未允许复制，请手动选中标题复制');}};
}
async function showSources(){
  try{sources=(await request(STATIC?'./sources.json':'/api/sources')).sources;}catch{}
  const resultText=r=>!r||r.status==='not-run'?'未检索'+(r?.message?' · '+escape(r.message):''):r.status==='pending'?'等待检索':r.status==='running'?'正在检索':`${r.status==='ok'?'读取成功':r.status==='partial'?'部分成功':'读取失败'} · ${r.count||0} 条${r.error?' · '+escape(r.error):''}`;
  showDialog(`<span class="type">公开来源</span><h2 id="detail-title">信息从哪里来</h2><p class="msum">读取学校、政府、赛事主办方和国际机构的固定公开页面。先选地区，再点击检索更新，可只读取该地区来源。常设入口需进入原站选择当前岗位或项目；页面可访问不代表当期开放。自动发现的信息需核验参加条件。线上缓存可能在服务重启后恢复为初始快照；本地版保存更新。</p>${sources.map(s=>`<div class="source-row">${safeUrl(s.url)?`<a href="${escape(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${escape(s.name)}</a>`:escape(s.name)}<p>${escape(s.region||'校内')} · ${escape(s.category||'通知公告')} · ${s.adapter==='page'?'官方项目入口':'近期通知栏目'}</p><span class="source-result">${resultText(s.lastResult)}</span></div>`).join('')||'<p>暂无来源配置，请使用完整服务版本。</p>'}`);
}
function exportCsv(){const rows=filterItems(data.opportunities,filters()),keys=['标题','类型','地区','适用校区','参与状态','参加条件','来源','发布日期','日期含义','截止日期','活动日期','面向','摘要','原文链接','核验说明'];const cell=v=>{let s=String(v??'');if(/^[=+@\-\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const table=[keys,...rows.map(o=>[o.title,categoryOf(o),regionOf(o),o.scope,participationOf(o),o.eligibility||o.audience,o.source,o.publishedAt,o.deadlineLabel||'截止',o.deadline,activityDays(o),o.audience,o.summary,safeUrl(o.sourceUrl),o.evidence])];const blob=new Blob(['\uFEFF'+table.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});const href=URL.createObjectURL(blob),a=document.createElement('a');a.href=href;a.download=`青科大机会雷达-${chinaToday()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);toast(`已导出 ${rows.length} 条结果`);}
async function poll(){
  if(polling)return;polling=true;setBusy(true);const started=Date.now();
  try{
    while(Date.now()-started<300000){
      const {refresh}=await request('/api/status');
      const results=(refresh?.results||[]).filter(row=>row.id!=='persistence'&&row.id!=='refresh');
      const count=status=>results.filter(row=>row.status===status).length;
      if(!refresh?.running){
        data=await request('/api/opportunities');
        try{sources=(await request('/api/sources')).sources;}catch{}
        render();
        const discovered=refresh?.discovered||0;
        notice(`成功读取 ${count('ok')} 个来源 · 部分读取 ${count('partial')} 个 · 失败 ${count('error')} 个 · 新增 ${discovered} 条待核验线索。${discovered?'可在「待核验」查看。':''}`,count('ok')+count('partial')===0);
        return;
      }
      notice(`正在检索。已处理 ${count('ok')+count('partial')+count('error')} / ${refresh.selected} 个来源。`);
      await new Promise(resolve=>setTimeout(resolve,1800));
    }
    notice('本次检索耗时较长，可稍后重新打开页面查看结果。');
  }catch(e){notice('检索状态读取失败：'+e.message+'。当前保留已有数据。',true);}
  finally{polling=false;setBusy(false);}
}
const openTuiming=mountTuiming();
function renderFirstPage(){visibleLimit=firstPage;render();}
function selectView(next){
  view=next;
  interest='';
  favoritesOnly=false;
  renderFirstPage();
}
$('opportunity-views').addEventListener('click',event=>{
  const button=event.target.closest('[data-view]');
  if(button)selectView(button.dataset.view);
});
$('interests').addEventListener('click',event=>{
  const button=event.target.closest('[data-interest]');
  if(button){interest=button.dataset.interest;renderFirstPage();}
});
$('q').addEventListener('input',()=>{
  if(view==='current'&&$('q').value.trim())selectView('all');
  else renderFirstPage();
});
for(const id of ['region','scope','participation','sort'])$(id).addEventListener('change',renderFirstPage);
$('include-closed').addEventListener('change',()=>{
  if($('include-closed').checked&&!favoritesOnly)selectView('all');
  else renderFirstPage();
});
$('categories').addEventListener('click',e=>{const b=e.target.closest('[data-category]');if(b){category=b.dataset.category;renderFirstPage();if(category==='保研推免')openTuiming();}});
$('more-btn').onclick=()=>{const oldLimit=visibleLimit;visibleLimit+=12;render();$('list').children[oldLimit]?.querySelector('[data-detail]')?.focus();};
$('list').addEventListener('click',e=>{const d=e.target.closest('[data-detail]'),s=e.target.closest('[data-save]');if(d)detail(d.dataset.detail);if(s)save(s.dataset.save);});
$('favorites-btn').onclick=()=>{
  if(favoritesOnly){selectView('current');return;}
  view='all';interest='';favoritesOnly=true;renderFirstPage();
};
$('export-btn').onclick=exportCsv;$('sources-btn').onclick=showSources;
$('show-all-btn').onclick=()=>selectView('all');
$('reset-btn').onclick=()=>{$('q').value='';$('region').value='全部地区';$('scope').value='全部校区';$('participation').value='全部参与条件';$('sort').value='recommended';$('include-closed').checked=false;category='全部';selectView('current');};
$('close-dialog').onclick=()=>$('detail-dialog').close();$('detail-dialog').addEventListener('click',e=>{if(e.target===$('detail-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
function staticRefreshHint(){
  showDialog(`<span class="type">提示</span><h2 id="detail-title">检索更新需要本地运行</h2><p class="msum">当前是云端静态快照，数据由 GitHub Actions 定时自动更新。若要在本机立即抓取：</p><ol class="static-steps"><li>安装 Node.js 20 或更高版本；</li><li>解压项目并双击“启动网站.cmd”；</li><li>浏览器打开 http://127.0.0.1:4173 后点击“检索更新”。</li></ol><p class="evidence">云端抓取受网络环境限制，本地更新的成功率更高。</p>`,'#3a6ea5');
}
const refreshDialog=$('refresh-dialog');
const sleepCloud=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function loadRefreshConfig(){
  if(refreshConfigLoaded)return refreshConfig;
  try{
    const response=await fetch('./refresh-config.json',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(response.ok){
      const config=await response.json();
      if(config?.configured===true&&config.repo&&config.workflow&&config.kdf&&config.cipher)refreshConfig=config;
      refreshConfigLoaded=true;
    }else if(response.status===404){
      refreshConfigLoaded=true;
    }
  }catch{}
  if(STATIC&&refreshConfig)$('refresh-btn').title='输入刷新口令后可在云端立即刷新';
  return refreshConfig;
}
function openRefreshDialog(){
  const status=$('refresh-status');
  status.textContent='';status.classList.remove('error');
  $('refresh-passphrase').value='';$('refresh-submit').disabled=false;
  if(refreshDialog.open)refreshDialog.close();
  refreshDialog.showModal();
  setTimeout(()=>$('refresh-passphrase').focus(),0);
}
$('refresh-close').onclick=()=>{if(!refreshBusy)refreshDialog.close();};
refreshDialog.addEventListener('click',event=>{if(event.target===refreshDialog&&!refreshBusy)refreshDialog.close();});
async function waitForCloudData(){
  const previous=data.refresh?.lastRun||'';
  for(let attempt=0;attempt<20;attempt++){
    const next=await request('./data.json?ts='+Date.now());
    if(next.refresh?.lastRun&&next.refresh.lastRun!==previous){
      data=next;data.mode='snapshot';
      try{sources=(await request('./sources.json?ts='+Date.now())).sources||[];}catch{}
      render();
      const results=data.refresh.results||[];
      const count=status=>results.filter(row=>row.status===status).length;
      notice(`云端刷新完成：成功 ${count('ok')} 个来源 · 部分 ${count('partial')} 个 · 失败 ${count('error')} 个 · 新增 ${data.refresh.discovered||0} 条待核验线索。`,count('ok')+count('partial')===0);
      return;
    }
    await sleepCloud(3000);
  }
  try{
    data=await request('./data.json?ts='+Date.now());data.mode='snapshot';
    try{sources=(await request('./sources.json?ts='+Date.now())).sources||[];}catch{}
    render();
  }catch{}
  notice('云端刷新已结束，但页面数据尚未更新；请稍后刷新页面查看。');
}
$('refresh-form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(refreshBusy)return;
  const passphrase=$('refresh-passphrase').value;
  const status=$('refresh-status');
  if(!passphrase){status.textContent='请输入刷新口令';return;}
  refreshBusy=true;$('refresh-submit').disabled=true;setBusy(true);
  status.classList.remove('error');status.textContent='正在验证口令…';
  let token=null;
  try{
    token=await decryptToken(refreshConfig,passphrase);
  }catch(error){
    status.classList.add('error');status.textContent=error.message;
    refreshBusy=false;$('refresh-submit').disabled=false;setBusy(false);
    return;
  }
  $('refresh-passphrase').value='';
  refreshDialog.close();
  notice('口令正确，正在触发云端刷新…');
  try{
    await triggerRefresh(refreshConfig,token,{onStatus:run=>{
      if(!run)notice('已触发云端刷新，正在等待 GitHub Actions 启动…');
      else if(run.status==='completed')notice('云端刷新已完成，正在更新页面数据…');
      else notice(`云端刷新进行中：${run.status==='in_progress'?'正在抓取来源':'排队中'}，请稍候…`);
    }});
    await waitForCloudData();
  }catch(error){
    notice('云端刷新失败：'+error.message,true);
  }finally{
    token=null;refreshBusy=false;$('refresh-submit').disabled=false;setBusy(false);
  }
});
$('refresh-btn').onclick=async()=>{
  if(STATIC){
    await loadRefreshConfig();
    if(refreshConfig){openRefreshDialog();return;}
    staticRefreshHint();return;
  }
  setBusy(true);const region=$('region').value;try{await request('/api/refresh'+(region!=='全部地区'?'?region='+encodeURIComponent(region):''),{method:'POST'});poll();}catch(e){const offline=/Failed to fetch|Load failed|NetworkError|network error/i.test(e.message);notice('无法开始检索：'+e.message+(offline?'。请确认本地服务仍在运行（启动网站.cmd），已有快照仍可使用。':''),true);setBusy(false);}};
if(STATIC){$('refresh-btn').title='需要本地 Node 服务才能检索更新';}
if(STATIC){
  try{data=await request('./data.json');data.mode='snapshot';try{sources=(await request('./sources.json')).sources||[];}catch{}render();await loadRefreshConfig();}
  catch{$('result-count').textContent='暂时无法读取数据';notice('数据文件未能读取。请确认静态站点已完整部署。',true);$('empty').hidden=false;}
}else{
  try{data=await request('/api/opportunities');try{sources=(await request('/api/sources')).sources;}catch{}render();if(data.refresh?.running)poll();}
  catch{try{data=await request('/data.json');data.mode='snapshot';try{sources=(await request('/sources.json')).sources||[];}catch{}render();notice('当前显示收录快照。运行配套服务后可检索更新。');}catch{$('result-count').textContent='暂时无法读取数据';notice('数据文件未能读取。请解压完整项目并运行“启动网站.cmd”。',true);$('empty').hidden=false;}}
}
