// One-time, repeatable integration of the reviewed regional research batches.
import {readFile,writeFile} from 'node:fs/promises';
import {TRUSTED_HOSTS} from '../public/trusted-hosts.mjs';
const read=async p=>JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'));
const write=(p,data)=>writeFile(new URL('../'+p,import.meta.url),JSON.stringify(data,null,2)+'\n');
const seed=await read('data/seed.json'),domestic=await read('data/domestic-additions.json'),international=await read('data/international-additions.json');
const old=seed.opportunities.filter(o=>!o.id.startsWith('external-')&&!o.id.startsWith('intl-')).map(o=>o.region?o:({...o,
  region:o.category==='交流交换'||/qust-cambridge|qust-mit-online|qust-chinese-volunteer|qust-winter-exchange-date-review/.test(o.id)?'国际':'校内',
  participation:o.statusHint==='archived'?'历史参考':o.verification==='needs-review'?'资格待确认':'有条件参与',
  eligibility:o.audience+(o.deadlineLabel==='学院报送'?'；个人申请截止需向所在学院确认。':'')
}));
const currentById=new Map(seed.opportunities.map(o=>[o.id,o]));
const extra=[...domestic.opportunities,...international.opportunities].map(o=>currentById.get(o.id)||({...o,...(/常设入口/.test(o.title)?{entryType:'portal'}:{})}));
const cern=extra.find(o=>o.id==='intl-cern-summer-2027');
if(cern){cern.deadline='2027-01-22';cern.deadlineAt='2027-01-21T22:59:00Z';cern.deadlineLabel='申请截止（北京时间06:59）';}
seed.opportunities=[...old,...extra];seed.snapshotDate='2026-11-29';seed.updatedAt=new Date().toISOString();seed.provenance='2026-11-29扩展核验快照：学校、政府、主办方及国际机构官方公开页面。地区与校区分离，常设入口不等于当期开放。';
await write('data/seed.json',seed);
const school=(await read('data/sources.json')).filter(s=>!s.id.startsWith('external-')&&!s.id.startsWith('intl-')).map(s=>s.adapter?s:({...s,region:['exchange','international'].includes(s.id)?'国际':'校内',adapter:'listing'}));
const external=domestic.sources.map(s=>({...s,adapter:'page',scope:'不限校区',title:s.name+'（常设入口）'}));
const regional=[
  {id:'external-qingdao-culture',name:'青岛市文化公共服务官方说明',url:domestic.opportunities.find(o=>o.id==='external-qingdao-art-night').sourceUrl,category:'本地生活',region:'青岛',adapter:'page',scope:'不限校区',enabled:true,title:'青岛公共文化服务（常设入口）',note:'曾出现TLS读取失败；仅核验说明页可访问性，当前班次请另查'},
  {id:'external-shandong-volunteer',name:'志愿山东平台迁移官方公告',url:domestic.opportunities.find(o=>o.id==='external-volunteer-shandong').sourceUrl,category:'志愿活动',region:'山东',adapter:'page',scope:'不限校区',enabled:true,title:'志愿山东注册渠道说明（常设入口）',note:'公告可读不代表具体志愿岗位开放，须进入小程序核对'}
];
const sources=[...school,...external,...regional,...international.sources.map(s=>({...s,scope:'不限校区',title:s.name+'（常设入口）'}))];
await write('data/sources.json',sources);
const hosts=[...new Set([...TRUSTED_HOSTS,...seed.opportunities.map(o=>new URL(o.sourceUrl).hostname),...sources.map(s=>new URL(s.url).hostname),'home.web.cern.ch'])].sort();
await writeFile(new URL('../public/trusted-hosts.mjs',import.meta.url),'/** Exact HTTPS hosts reviewed for the regional opportunity sources. */\nexport const TRUSTED_HOSTS = Object.freeze('+JSON.stringify(hosts,null,2)+');\n');
console.log(JSON.stringify({records:seed.opportunities.length,regions:Object.fromEntries(['校内','青岛','山东','全国','国际','线上'].map(r=>[r,seed.opportunities.filter(o=>o.region===r).length])),sources:sources.length,hosts:hosts.length}));
