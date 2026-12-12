import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeSnapshotCache} from '../server.mjs';
test('upgrading with old local cache retains new regional seed and local discoveries',()=>{
  const seed={updatedAt:'2026-11-29T01:00:00Z',opportunities:[{id:'school',region:'校内',title:'核验更新'},{id:'intl-new',region:'国际'}]};
  const cache={updatedAt:'2026-11-28T00:00:00Z',mode:'live',opportunities:[{id:'school',title:'旧版无地区'},{id:'live-a',title:'本地发现'}]};
  const merged=mergeSnapshotCache(seed,cache);
  assert.equal(merged.opportunities.length,3);
  assert.equal(merged.opportunities.find(o=>o.id==='school').title,'核验更新');
  assert.equal(merged.opportunities.find(o=>o.id==='intl-new').region,'国际');
  assert.ok(merged.opportunities.find(o=>o.id==='live-a'));
});
