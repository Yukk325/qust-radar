import test from 'node:test';
import assert from 'node:assert/strict';
import {statusOf, filterItems, safeUrl, dayDiff, regionOf, participationOf} from '../public/logic.mjs';

const today='2026-11-28';
test('opportunity views distinguish events, standing activities, and unverified findings',()=>{
  const rows=[
    {id:'dated',title:'校园讲座',verification:'verified',eventDate:'2026-12-01'},
    {id:'portal',title:'地图志愿',verification:'verified',entryType:'portal',firstStep:'完成卫星影像教程'},
    {id:'discovery',title:'招募公告',verification:'needs-review',deadline:'2026-12-01'},
    {id:'historical',title:'旧活动',verification:'verified',eventDate:'2026-11-01'},
  ];
  const ids=filters=>filterItems(rows,filters,today).map(row=>row.id);
  assert.deepEqual(ids({view:'current',includeClosed:true}),['dated']);
  assert.deepEqual(ids({view:'explore',q:'卫星影像'}),['portal']);
  assert.deepEqual(ids({view:'pending'}),['discovery']);
  assert.equal(ids({includeClosed:true}).length,4);
});
test('same day is not expired; yesterday is expired, with exact China calendar dates',()=>{
  assert.equal(statusOf({deadline:today},today).text,'今天截止');
  assert.equal(statusOf({deadline:'2026-11-27'},today).closed,true);
  assert.equal(dayDiff('2026-12-01',today),3);
});
test('missing deadline and past event are not advertised as open',()=>{
  assert.equal(statusOf({},today).text,'待核验');
  assert.equal(statusOf({eventDate:'2026-11-26'},today).closed,true);
  assert.equal(statusOf({statusHint:'archived'},today).closed,true);
});
test('filter combines keyword, category, campus, favorites, and expiration',()=>{
  const items=[{id:'a',title:'国际交流',category:'交流交换',scope:'全校',deadline:'2026-12-01'}, {id:'b',title:'国际交流',category:'交流交换',scope:'高密',deadline:'2026-11-01'}];
  assert.deepEqual(filterItems(items,{q:'国际',category:'交流交换',scope:'全校',favoritesOnly:true,favorites:['a'],includeClosed:false},today).map(x=>x.id),['a']);
  assert.equal(filterItems(items,{includeClosed:true},today).length,2);
});
test('only public https links to school hosts are rendered',()=>{
  assert.equal(safeUrl('javascript:alert(1)'),'');
  assert.equal(safeUrl('https://qust.edu.cn.evil.com/a'),'');
  assert.equal(safeUrl('https://jw.qust.edu.cn/info/a'),'https://jw.qust.edu.cn/info/a');
});
test('unknown deadlines sort after known, without inventing due dates',()=>{
  const a=filterItems([{id:'a'},{id:'b',deadline:'2026-12-01'}],{},today);
  assert.deepEqual(a.map(x=>x.id),['b','a']);
});
test('unverified extracted future deadlines are not presented as confirmed countdowns',()=>{
  assert.equal(statusOf({deadline:'2026-12-01',verification:'needs-review'},today).text,'待核验');
});
test('ongoing event after closed selection shows current event instead of hiding it',()=>{
  const status=statusOf({deadline:'2026-11-12',eventDate:today,statusHint:'ongoing'},today);
  assert.equal(status.closed,false);
  assert.equal(status.text,'今日活动');
});
test('administrative reporting and academic audit are not personal signup alerts',()=>{
  const s=statusOf({deadline:'2026-11-30',deadlineLabel:'学院报送',statusHint:'ongoing'},today);
  assert.equal(s.text,'学院报送节点');
  assert.equal(s.days,null);
});
test('trusted international originals work without permitting lookalike or private hosts',()=>{
  assert.equal(safeUrl('https://ocw.mit.edu/'),'https://ocw.mit.edu/');
  assert.equal(safeUrl('https://ocw.mit.edu.evil.com/'),'');
  assert.equal(safeUrl('https://127.0.0.1/'),'');
  assert.equal(safeUrl('https://ocw.mit.edu:444/'),'');
});
test('region and eligibility filters combine while campus-wide and external offers remain accessible',()=>{
  const items=[{id:'a',region:'国际',scope:'不限校区',participation:'有条件参与'}, {id:'b',region:'校内',scope:'高密',participation:'可直接参与'}, {id:'c',region:'校内',scope:'全校',participation:'有条件参与'}];
  assert.deepEqual(filterItems(items,{region:'国际',scope:'高密',participation:'有条件参与'},today).map(x=>x.id),['a']);
  assert.deepEqual(filterItems(items,{region:'校内',scope:'崂山'},today).map(x=>x.id),['c']);
});
test('unknown eligibility is never converted into direct participation',()=>{
  assert.equal(regionOf({}),'校内');
  assert.equal(participationOf({verification:'needs-review'}),'资格待确认');
});
test('standing portals and dated calls have distinct labels',()=>{
  assert.equal(statusOf({title:'公开课程（常设入口）',statusHint:'ongoing'},today).text,'常设入口');
});
test('international exact deadlines expire at their actual instant after China date normalization',()=>{
  const o={deadline:'2027-01-22',deadlineAt:'2027-01-21T22:59:00Z'};
  assert.equal(statusOf(o,'2027-01-22',Date.parse('2027-01-21T22:58:00Z')).closed,false);
  assert.equal(statusOf(o,'2027-01-22',Date.parse('2027-01-21T23:00:00Z')).closed,true);
});
test('cached announcement titles can be found under their project category',()=>{
  const item={title:'寒假短期交流第一批：部分项目日期待确认',region:'国际',category:'通知公告'};
  assert.equal(filterItems([item],{region:'国际',category:'交流交换'},today).length,1);
  assert.equal(filterItems([item],{region:'国际',category:'通知公告'},today).length,0);
});
test('an exhibit stays visible through its date or month and expires afterward',()=>{
  const exhibit={eventDate:'2026-10-16',eventEndMonth:'2027-03',statusHint:'ongoing'};
  assert.equal(statusOf(exhibit,today).text,'活动期间');
  assert.equal(statusOf(exhibit,'2027-03-20').text,'场次见原文');
  assert.equal(statusOf(exhibit,'2027-04-01').closed,true);
  assert.equal(statusOf({...exhibit,eventEndMonth:null,eventEndDate:'2026-12-12'},'2026-12-12').closed,false);
  assert.equal(statusOf({eventDate:'2026-12-12',eventEndDate:'2026-12-12'},'2026-12-13').closed,true);
});
test('an explicitly discounted performance appears in both related results',()=>{
  const item={title:'巡演',category:'展览演出',relatedCategories:['学生优惠']};
  assert.equal(filterItems([item],{category:'展览演出'},today).length,1);
  assert.equal(filterItems([item],{category:'学生优惠'},today).length,1);
  assert.equal(filterItems([item],{category:'全部'},today).length,1);
});
