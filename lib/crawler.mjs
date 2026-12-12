/** Fixed public-source crawler. Never accepts client supplied URLs. */
import { TRUSTED_HOSTS } from '../public/trusted-hosts.mjs';
import { classifyTitle } from '../public/topics.mjs';
export const ALLOWED_HOSTS = new Set(TRUSTED_HOSTS);
export function allowedUrl(input) {
  try { const u=new URL(input); return u.protocol==='https:' && ALLOWED_HOSTS.has(u.hostname) && !u.username && !u.password && (!u.port || u.port==='443'); } catch { return false; }
}
export function canonicalUrl(input,base) {
  try { const u=new URL(input,base); u.hash=''; return allowedUrl(u.href)?u.href:null; } catch{return null;}
}
// Optional read-only relay (Cloudflare Worker) for hosts that block GitHub runners.
// Only configured hosts use it; every other source keeps the direct fetch.
let relayConfig=null;
export function configureRelay(config) {
  relayConfig=config?.url?{
    url:String(config.url),
    token:String(config.token||''),
    hosts:(config.hosts||['qust.edu.cn']).map(host=>String(host).trim()).filter(Boolean)
  }:null;
}
function relayHost(hostname) {
  return relayConfig&&relayConfig.hosts.some(host=>hostname===host||hostname.endsWith('.'+host));
}
const namedTextEntities = {
  nbsp:' ', ensp:' ', emsp:' ', thinsp:' ', amp:'&', lt:'<', gt:'>', quot:'"', apos:"'",
  hellip:'…', ndash:'–', mdash:'—', lsquo:'‘', rsquo:'’', ldquo:'“', rdquo:'”',
  middot:'·', bull:'•', times:'×', copy:'©', reg:'®'
};
function decodeTextEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|[a-z]+);/gi,(entity,key)=>{
    if(key[0]!=='#')return Object.hasOwn(namedTextEntities,key.toLowerCase())?namedTextEntities[key.toLowerCase()]:entity;
    const codePoint=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
    return codePoint>0&&codePoint<=0x10ffff&&!(codePoint>=0xd800&&codePoint<=0xdfff)?String.fromCodePoint(codePoint):' ';
  });
}
const gluePattern=/[\u4e00-\u9fa5\d]/;
// Nearest visible character, stepping over whole tags so that runs like "</span><span>" are seen
// through rather than mistaken for the text boundary.
function nearestText(source,index) {
  let at=index;
  while(at>=0&&at<source.length) {
    const char=source[at];
    if(char==='>') {const open=source.lastIndexOf('<',at);if(open<0)return '';at=open-1;continue;}
    if(char==='<') {const close=source.indexOf('>',at);if(close<0)return '';at=close+1;continue;}
    return char;
  }
  return '';
}
export function htmlText(html='') {
  // Block tags become line breaks. Inline tags are glued only when the visible text on both sides
  // is CJK or a digit, so "202</span><span>6</span>年度" reads "2026年度" while
  // "Volunteer<b>Now</b>" keeps its word break.
  const text=String(html).replace(/<!--[\s\S]*?-->/g,' ')
    .replace(/<(script|style|noscript|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<\/?(?:p|div|li|br|tr|td|th|h[1-6]|section|table|caption|ul|ol|dl|dt|dd)\b[^>]*>/gi,'\n')
    .replace(/<[^>]+>/g,(tag,offset,whole)=>{
      const before=nearestText(whole,offset-1),after=nearestText(whole,offset+tag.length);
      return gluePattern.test(before)&&gluePattern.test(after)?'':' ';
    });
  return decodeTextEntities(text).replace(/[ \t\r]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
}
const missingArticleSummary='已发现官方入口，正文暂未解析；请打开原文核对参加条件和时间。';
export function normalizeCachedOpportunity(row) {
  if(row.verification!=='needs-review'||!String(row.id).startsWith('live-'))return row;
  const title=typeof row.title==='string'?decodeTextEntities(row.title):row.title;
  // Legacy rows may carry page navigation as the summary. Both the spaced and the glued form are
  // accepted, because inline tags are no longer translated into a space.
  if(!/^搜索\s*讲解服务(?:\s|$)/.test(row.summary||''))return title===row.title?row:{...row,title};
  return {
    ...row,title,summary:missingArticleSummary,
    evidence:'旧版抓取的摘要包含页面导航，已移除。参加条件和时间请以原文为准。'
  };
}
export function decodeHtml(bytes,contentType='') {
  const head=new TextDecoder('windows-1252').decode(bytes.slice(0,4096));
  const encoding=(contentType.match(/charset\s*=\s*["']?([\w-]+)/i)||head.match(/charset\s*=\s*["']?([\w-]+)/i))?.[1]||'utf-8';
  try { return new TextDecoder(/^(?:gb2312|gbk|gb18030)$/i.test(encoding)?'gb18030':encoding).decode(bytes); } catch {return new TextDecoder().decode(bytes);}
}
const DATE='(20\\d{2})[年./-]\\s*(\\d{1,2})[月./-]\\s*(\\d{1,2})日?';
function normalizedDate(match) {
  if(!match)return null;
  const y=Number(match[1]),m=Number(match[2]),d=Number(match[3]);
  const candidate=new Date(Date.UTC(y,m-1,d));
  return candidate.getUTCFullYear()===y&&candidate.getUTCMonth()===m-1&&candidate.getUTCDate()===d?`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`:null;
}
function firstDate(text) {return normalizedDate(text.match(new RegExp(DATE)));}
function attr(tag,name) {return tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`,'i'))?.[1]||'';}
const listingPaths={
  museum:/^\/news\/detail\/\d+\/?$/i,
  library:/^\/html\/huodongyugao\/(?:[^/]+\/)*\d{8}_\d+\.html$/i,
  culture:/^\/html\/(?:huodongyugao|feiwuzhiwenhuayichan)\/(?:[^/]+\/)*\d+\.html$/i
};
function isDetailUrl(path,source) {
  const custom=listingPaths[source.listingKind];
  return (custom||/\/info\/\d+\/[^/]+\.html?$/i).test(path);
}
export function parseListing(html,source) {
  const rows=[],seen=new Set();
  for(const match of html.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const url=canonicalUrl(attr(match[1],'href').replace(/&amp;/g,'&'),source.url);
    const title=htmlText(attr(match[1],'title')||match[2]).replace(/\s+/g,' ').replace(/\s*20\d{2}[年./-]\s*\d{1,2}[月./-]\s*\d{1,2}日?\s*$/,'').trim();
    if(!url||title.length<6||seen.has(url))continue;
    const detail=new URL(url);
    if(!isDetailUrl(detail.pathname,source)||source.listingKind&&detail.hostname!==new URL(source.url).hostname)continue;
    // Public results and retrospective news are not invitations to participate.
    if(/公示|获奖名单|表彰.*决定|考核结果|结果通报|结果的通报|入选名单|工作安排|值班|考察预告|填报.*教学|教学任务|毕业审核|医保|医疗保险|导师的一封信|课堂教学|因公临时出国|采购|招标|中标/.test(title))continue;
    if(/教师|教职工/.test(title)&&!/师生|学生|本科生|研究生/.test(title))continue;
    if(/教学改革|教学调整|教学.*项目|教学资源|课程.*建设|学位授予|论文答辩|工程教育专业认证|毕业设计.*管理系统|结项考核|工作考核|教材|成绩录入|补课|放假|教学执行计划/.test(title))continue;
    if(/(?:成功举办|圆满|举行了|开展了|举办了|获评|荣获|喜获|获佳绩|欢送)/.test(title))continue;
    const invitation=/(?:通知|报名|招募|征集|申请|申报|邀请|选拔|评选|评审|讲座|培训|宣讲|研学|竞赛)/.test(title);
    const publicEvent=source.listingKind&&/活动预告|活动预约|展览|展演|音乐会|市集|读书会|演出|公益课/.test(title);
    if(!invitation&&!publicEvent)continue;
    const start=html.lastIndexOf('<li',match.index),end=html.indexOf('</li',match.index);
    const nearby=start>=0&&match.index-start<2500&&end>=0?html.slice(start,end):html.slice(Math.max(0,match.index-130),match.index+match[0].length+130);
    rows.push({url,title,publishedAt:firstDate(htmlText(nearby))}); seen.add(url);
  }
  return rows.slice(0,12);
}
// Containers are matched on whole class/id tokens. A bare substring test would also match sidebar
// ids such as "sub_nav_content" (it contains "v_content"), which sits earlier in the page and
// would win the first match, leaving the real article body unread.
const CONTENT_MARKER=/<(?:div|td|article|section)\b[^>]*(?:class|id)\s*=\s*["'](?:[^"']*\s)?(?:v_news_content|vsb_content|v_content|article[-_]content|news[-_]content|detail[-_]content|contentstyle)[^"']*["'][^>]*>/i;
const FALLBACK_MIN_TEXT=120;
function balancedSlice(html,openEnd,tag) {
  let depth=1;
  const re=new RegExp(`<\\/?${tag}\\b[^>]*>`,'gi');re.lastIndex=openEnd;let next;
  while((next=re.exec(html))) {depth+=next[0][1]==='/'?-1:1;if(!depth)return html.slice(openEnd,next.index);}
  return null;
}
// Last resort for pages without a known container: the article body has the highest ratio of
// visible text to markup, while navigation and footer wrappers are mostly tags and score low.
function densestBlock(html) {
  if(html.length>400_000)return '';
  let best='',bestScore=0,bestText=0,seen=0;
  for(const match of html.matchAll(/<(div|td|section|article)\b[^>]*>/gi)) {
    if(++seen>600)break;
    const start=match.index+match[0].length,slice=balancedSlice(html,start,match[1].toLowerCase());
    if(!slice||slice.length<FALLBACK_MIN_TEXT||slice.length>80_000)continue;
    const text=htmlText(slice).replace(/\s+/g,' ').trim();
    if(text.length<FALLBACK_MIN_TEXT)continue;
    const score=text.length/slice.length;
    if(score>bestScore||(score===bestScore&&text.length>bestText)){best=slice;bestScore=score;bestText=text.length;}
  }
  return best;
}
function bodyContent(html,allowPageFallback=false) {
  // VSB websites expose article body in one of these containers; scan to the matching close.
  const marker=CONTENT_MARKER.exec(html);
  if(marker) {
    const start=marker.index+marker[0].length;
    return balancedSlice(html,start,marker[0].match(/^<(\w+)/)[1])??html.slice(start,start+60000);
  }
  const main=html.match(/<(main|article)\b[^>]*>([\s\S]*?)<\/\1>/i)?.[2];
  if(main)return main;
  // Only listing details need the density guess. Single-page sources already have the whole-body
  // fallback below, which beats it on pages whose densest block is a filter widget.
  if(!allowPageFallback) {
    const dense=densestBlock(html);
    if(dense)return dense;
  }
  if(allowPageFallback)return (html.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i)?.[1]||html).replace(/<(header|nav|footer|form)\b[^>]*>[\s\S]*?<\/\1>/gi,' ');
  return '';
}
function articleTitle(html,listingTitle) {
  const prefix=listingTitle.replace(/(?:…+|\.{3,})$/,'').trimEnd();
  if(prefix===listingTitle)return listingTitle;
  const meta=[...html.matchAll(/<meta\b[^>]*>/gi)]
    .find(([tag])=>attr(tag,'property').toLowerCase()==='og:title');
  const headings=[...html.matchAll(/<h[12]\b[^>]*>([\s\S]*?)<\/h[12]>/gi)].map(match=>match[1]);
  const candidates=[...headings,meta&&attr(meta[0],'content'),html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]];
  return candidates.map(candidate=>htmlText(candidate).replace(/\s+/g,' '))
    .find(title=>title.startsWith(prefix)&&title.length>listingTitle.length&& !/(?:…+|\.{3,})$/.test(title))
    ||listingTitle;
}
function stableId(url) {let n=2166136261;for(const c of url)n=Math.imul(n^c.charCodeAt(0),16777619);return `live-${(n>>>0).toString(36)}`;}
function articleAudience(text) {
  const eligibility=text.split(/[。；;\n]/).filter(sentence=>/(?:对象|范围|人群|资格|人员|面向)/.test(sentence)).join('；');
  const staff=/教师|教职工|教学科研人员|在职人员/.test(eligibility);
  const students=/师生|学生|本科生|研究生/.test(eligibility);
  if(staff&&!students)return {audience:`教师或教职工；${eligibility.slice(0,160)}；具体资格以原文为准`,studentEligible:false};
  if(/师生/.test(eligibility)||(staff&&students))return {audience:`师生；${eligibility.slice(0,160)}；具体资格以原文为准`,studentEligible:true};
  if(students)return {audience:`${eligibility.slice(0,160)}；具体学院、年级和资格以原文为准`,studentEligible:true};
  return {audience:'参加对象待核验；具体学院、年级和资格以原文为准',studentEligible:null};
}
export function parseArticle(html,item,source,now=new Date()) {
  const entryPage=source.adapter==='page';
  const title=entryPage?item.title:articleTitle(html,item.title);
  const text=htmlText(bodyContent(html,entryPage));
  const meta=[...html.matchAll(/<meta\b[^>]*>/gi)].find(m=>/Article_PublishDate|publishdate|pubdate/i.test(m[0]));
  const publishedAt=(meta&&firstDate(attr(meta[0],'content')))||firstDate(htmlText(html).match(/(?:发布日期|发布时间|发布于|时间)[：:\s]*([^\n]{0,40})/)?.[1]||'')||item.publishedAt||null;
  const deadlineMatches=[];
  for(const sentence of text.split(/[。；;\n]/)) {
    if(!/(?:报名|申报|申请|提交|报送|材料)/.test(sentence))continue;
    const m=sentence.match(new RegExp(`(?:报名|申报|申请|提交|报送|材料)[^。；\\n]{0,22}(?:截止(?:时间|日期)?[为是：:\\s]*|最晚[于为：:\\s]*)${DATE}`)) || sentence.match(new RegExp(`(?:请|须|务必|应)[^。；\\n]{0,6}于${DATE}[^。；\\n]{0,15}前[^。；\\n]{0,20}(?:报名|申报|申请|提交|报送)`));
    const date=normalizedDate(m);if(date)deadlineMatches.push(date);
  }
  const unique=[...new Set(deadlineMatches)];
  const deadline=!entryPage&&unique.length===1?unique[0]:null;
  const eventDate=entryPage?null:normalizedDate(text.match(new RegExp(`(?:活动|比赛|讲座|培训|宣讲|会议|报告)(?:时间|日期)[：:\\s]*${DATE}`)));
  const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const ended=deadline?deadline<today:eventDate?eventDate<today:false;
  const audience=articleAudience(text);
  const category=entryPage?source.category||classifyTitle(title):classifyTitle(title,source.category);
  return {
    id:stableId(item.url),title,category,region:source.region||'校内',scope:source.scope||'全校',
    participation:'资格待确认',eligibility:audience.audience,source:source.name,sourceId:source.id,sourceUrl:item.url,
    publishedAt:entryPage?null:publishedAt,deadline,eventDate,
    ...(entryPage?{entryType:'portal'}:{}),
    summary:text?text.replace(/\s+/g,' ').slice(0,156):missingArticleSummary,
    ...audience,
    location:text.match(/(?:活动地点|讲座地点|举办地点|地点)[：:]\s*([^。\n]{2,48})/)?.[1]?.trim()||null,
    tags:[category,...(/研究生/.test(title)?['研究生']:[])],verification:'needs-review',
    evidence:[
      '自动抓取于 '+now.toISOString()+'。',
      text?'摘要摘自官方正文，抽取结果尚需核验。':'正文结构未识别。',
      entryPage?'请核验当期项目要求，统一报名截止未知。':'',
      unique.length>1?'原文存在多个申报日期，请打开原文分别核对。':''
    ].join(''),
    statusHint:ended?'archived':deadline?'open':'needs-review'
  };
}
// Low-level fetch failures surface as internal English strings ("This operation was aborted",
// "fetch failed"). Translate them so the source panel never shows raw runtime text to readers.
function networkFailureText(error,parentAborted) {
  if(parentAborted)return '刷新达到总时间上限，已保留已有数据';
  const chain=[error?.message,error?.cause?.code,error?.cause?.message].filter(Boolean).join(' ');
  if(error?.name==='AbortError'||/\babort/i.test(chain))return '请求超时未响应，已跳过该页面';
  if(/fetch failed|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ENETUNREACH|socket hang up|certificate|TLS/i.test(chain))return '无法连接到该来源（域名不可用或网络受限）';
  return null;
}
async function fetchViaRelay(url,{fetchImpl=fetch,timeoutMs=9000,signal}={}) {
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  const abortFromParent=()=>controller.abort();
  if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',abortFromParent,{once:true});
  try {
    const endpoint=new URL(relayConfig.url);
    endpoint.searchParams.set('url',url);
    const response=await fetchImpl(endpoint.href,{headers:{'x-relay-token':relayConfig.token},signal:controller.signal});
    if(!response.ok)throw new Error(`中继读取失败（HTTP ${response.status}）`);
    const finalUrl=response.headers.get('x-final-url')||url;
    if(!canonicalUrl(finalUrl))throw new Error('中继返回的地址不在官方白名单内');
    if(Number(response.headers.get('content-length'))>1_500_000)throw new Error('页面超过大小限制');
    const bytes=new Uint8Array(await response.arrayBuffer());
    if(bytes.byteLength>1_500_000)throw new Error('页面超过大小限制');
    return {html:decodeHtml(bytes,response.headers.get('content-type')||''),url:finalUrl};
  } catch(error) {
    const readable=networkFailureText(error,signal?.aborted===true);
    throw readable?new Error(readable):error;
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',abortFromParent);}
}
export async function fetchPage(url,{fetchImpl=fetch,timeoutMs=9000,signal}={}) {
  if(!allowedUrl(url))throw new Error('URL 不在官方白名单内');
  if(relayConfig&&relayHost(new URL(url).hostname))return fetchViaRelay(url,{fetchImpl,timeoutMs,signal});
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeoutMs);
  const abortFromParent=()=>controller.abort();
  if(signal?.aborted)controller.abort();else signal?.addEventListener('abort',abortFromParent,{once:true});
  const combinedSignal=controller.signal;
  try {
    for(let redirects=0;redirects<3;redirects++) {
      combinedSignal.throwIfAborted();
      const response=await fetchImpl(url,{redirect:'manual',signal:combinedSignal,headers:{'User-Agent':'QUST-Opportunity-Radar/1.0 (public notices; bounded requests)','Accept':'text/html,application/xhtml+xml'}});
      if(response.status>=300&&response.status<400) {const next=canonicalUrl(response.headers.get('location'),url);if(!next)throw new Error('重定向目标不在官方白名单内');url=next;continue;}
      if(!response.ok)throw new Error(`HTTP ${response.status}`);
      if(!/text\/html|application\/xhtml\+xml/i.test(response.headers.get('content-type')||'text/html'))throw new Error('上游未返回HTML');
      if(Number(response.headers.get('content-length'))>1_500_000)throw new Error('页面超过大小限制');
      const reader=response.body?.getReader();const chunks=[];let size=0;
      if(reader) {while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1_500_000){await reader.cancel();throw new Error('页面超过大小限制');}chunks.push(value);}}
      const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
      return {html:decodeHtml(bytes,response.headers.get('content-type')||''),url};
    }
    throw new Error('重定向次数超过限制');
  } catch(error) {
    const readable=networkFailureText(error,signal?.aborted===true);
    throw readable?new Error(readable):error;
  } finally {clearTimeout(timer);signal?.removeEventListener('abort',abortFromParent);}
}
export async function crawlSource(source,options={}) {
  const listing=await fetchPage(source.url,options);
  if(source.adapter==='page') {
    const title=source.title||htmlText(listing.html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]||listing.html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]||source.name).replace(/\s+/g,' ').slice(0,180);
    const opportunity=parseArticle(listing.html,{title,url:listing.url},source,options.now?.()||new Date());
    return {opportunities:opportunity.studentEligible===false?[]:[opportunity],errors:[],candidates:1};
  }
  const items=parseListing(listing.html,{...source,url:listing.url}).slice(0,3),opportunities=[],errors=[];
  const hasDetail=[...listing.html.matchAll(/<a\b([^>]*)>/gi)].some(match=>{
    const href=canonicalUrl(attr(match[1],'href').replace(/&amp;/g,'&'),listing.url);
    return href&&isDetailUrl(new URL(href).pathname,source);
  });
  if(!items.length&&!hasDetail)throw new Error('栏目未识别到官方详情链接，已保留已有数据');
  for(const item of items) {
    try {const page=await fetchPage(item.url,options);const opportunity=parseArticle(page.html,{...item,url:page.url},source,options.now?.()||new Date());if(opportunity.studentEligible!==false)opportunities.push(opportunity);}
    catch(error){errors.push({url:item.url,error:String(error.message||error).slice(0,180)});}
  }
  return {opportunities,errors,candidates:items.length};
}
