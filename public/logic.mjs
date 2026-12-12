import {TRUSTED_HOSTS} from './trusted-hosts.mjs';
import {LIFE_CATEGORIES,categoryOf,matchesCategory} from './topics.mjs';
export const CATEGORIES=['竞赛比赛','讲座培训','奖学金评优','实习就业','志愿活动','保研推免','交流交换','科研项目','研学实践','通知公告',...LIFE_CATEGORIES];
export const COLORS=['#d94f30','#2f6fb0','#a77921','#1f8a63','#7a5cc4','#3a6ea5','#0e7d7d','#475eac','#6b8129','#5a6b7d','#a55531','#9c426d','#317152','#9b682b','#65677c'];
export const REGIONS=['校内','青岛','山东','全国','国际','线上'];
export const regionOf=item=>item.region||'校内';
export const participationOf=item=>item.participation||(item.statusHint==='archived'?'历史参考':item.verification==='needs-review'?'资格待确认':'有条件参与');
export const chinaToday=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export function dayDiff(date,today=chinaToday()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return null;
  const ms=Date.parse(date+'T00:00:00Z');
  if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==date)return null;
  return Math.round((ms-Date.parse(today+'T00:00:00Z'))/86400000);
}
export function statusOf(item,today=chinaToday(),now=Date.now()){
  const days=dayDiff(item.deadline,today), eventDays=dayDiff(item.eventDate,today);
  const endDays=dayDiff(item.eventEndDate,today)??eventDays;
  const monthEnded=/^\d{4}-(0[1-9]|1[0-2])$/.test(item.eventEndMonth||'')&&item.eventEndMonth<today.slice(0,7);
  const ongoingEvent=eventDays!==null&&eventDays<=0&&(!monthEnded&&(!!item.eventEndMonth||endDays>=0));
  const exact=Date.parse(item.deadlineAt||'');
  const keepEvent=item.statusHint==='ongoing'&&eventDays!==null&&!monthEnded&&(!!item.eventEndMonth||endDays>=0);
  const deadlinePassed=Number.isFinite(exact)?now>=exact:days!==null&&days<0;
  if(item.statusHint==='archived'||monthEnded||(deadlinePassed&&!keepEvent)||(days===null&&!item.eventEndMonth&&endDays!==null&&endDays<0))return {text:'已结束',closed:true,kind:'closed',days};
  if(item.verification==='needs-review')return {text:'待核验',closed:false,kind:'neutral',days:null};
  if(item.statusHint==='prepare')return {text:'可先准备',closed:false,kind:'neutral',days:null};
  const eventLabel=()=>ongoingEvent?(item.eventEndMonth&&today.startsWith(item.eventEndMonth)?'场次见原文':item.eventEndDate||item.eventEndMonth?'活动期间':'今日活动'):`${eventDays} 天后活动`;
  if(keepEvent&&deadlinePassed)return {text:eventLabel(),closed:false,kind:'soon',days:null};
  const untilOpen=dayDiff(item.opensAt,today);
  if(untilOpen!==null&&untilOpen>0)return {text:item.deadlineLabel==='作品提交截止'?'作品准备中':'尚未开始',closed:false,kind:'soon',days:null};
  if(days!==null&&/学院报送|审核节点|材料报送|院系提报/.test(item.deadlineLabel||''))return {text:/审核/.test(item.deadlineLabel)?'审核节点':'学院报送节点',closed:false,kind:'neutral',days:null};
  if(days!==null)return {text:days===0?'今天截止':`剩 ${days} 天`,closed:false,kind:days<=3?'urgent':days<=7?'soon':'open',days};
  if(eventDays!==null)return {text:eventLabel(),closed:false,kind:eventDays>=0&&eventDays<=7?'soon':'neutral',days:null};
  if(item.entryType==='portal'||/常设入口/.test(item.title||''))return {text:'常设入口',closed:false,kind:'neutral',days:null};
  if(item.statusHint==='ongoing')return {text:'持续开展',closed:false,kind:'neutral',days:null};
  return {text:'待核验',closed:false,kind:'neutral',days:null};
}
export function safeUrl(value){
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&(!u.port||u.port==='443')&&TRUSTED_HOSTS.includes(u.hostname)?u.href:'';}catch{return '';}
}
export const isStanding=item=>item.entryType==='portal'||/常设入口/.test(item.title||'');
function opportunityView(item,status,today){
  if(status.closed)return 'archive';
  if(item.verification!=='verified'||status.text==='待核验')return 'pending';
  if(isStanding(item))return 'explore';
  const opensIn=dayDiff(item.opensAt,today);
  if(status.days!==null||dayDiff(item.eventDate,today)!==null||(opensIn!==null&&opensIn>=0))return 'current';
  return 'other';
}
function actionRank(item,today){
  const status=statusOf(item,today);
  if(status.closed)return 4;
  if(status.kind==='neutral'&&status.text==='待核验')return 3;
  if(isStanding(item))return 2;
  const eventDays=dayDiff(item.eventDate,today);
  if(item.verification==='verified'&&(status.days!==null||(eventDays!==null&&eventDays>=0)||dayDiff(item.opensAt,today)>0)&&!/提交|报送|审核/.test(item.deadlineLabel||''))return 0;
  return 1;
}
export function filterItems(items,filters={},today=chinaToday()){
  const q=(filters.q||'').trim().toLocaleLowerCase();
  return items.filter(o=>{
    const status=statusOf(o,today);
    if(!filters.includeClosed&&status.closed)return false;
    if(filters.view&&filters.view!=='all'&&opportunityView(o,status,today)!==filters.view)return false;
    if(filters.interest&&o.interest!==filters.interest)return false;
    if(filters.category&&filters.category!=='全部'&&!matchesCategory(o,filters.category))return false;
    if(filters.region&&filters.region!=='全部地区'&&regionOf(o)!==filters.region)return false;
    if(filters.participation&&filters.participation!=='全部参与条件'&&participationOf(o)!==filters.participation)return false;
    if(filters.scope&&!['全部范围','全部校区'].includes(filters.scope)&&![filters.scope,'全校','不限校区'].includes(o.scope))return false;
    if(filters.favoritesOnly&&!filters.favorites?.includes(o.id))return false;
    return !q||[o.title,o.summary,o.firstStep,o.interest,o.source,o.audience,o.eligibility,o.location,o.scope,categoryOf(o),o.price,regionOf(o),...(o.relatedCategories||[]),...(o.tags||[])].join(' ').toLocaleLowerCase().includes(q);
  }).sort((a,b)=>{
    if(filters.sort==='latest')return (b.publishedAt||'').localeCompare(a.publishedAt||'');
    if(filters.sort==='recommended'){
      if(filters.view==='explore'){
        const nextStep=Number(Boolean(b.firstStep))-Number(Boolean(a.firstStep));
        if(nextStep)return nextStep;
      }
      const priority=actionRank(a,today)-actionRank(b,today);
      if(priority)return priority;
    }
    const da=statusOf(a,today),db=statusOf(b,today);
    if(da.closed!==db.closed)return da.closed?1:-1;
    const sortDate=o=>o.deadline||o.eventEndDate||(o.eventEndMonth&&o.eventEndMonth+'-99')||o.eventDate||'9999';
    return sortDate(a).localeCompare(sortDate(b))||(b.publishedAt||'').localeCompare(a.publishedAt||'');
  });
}
