import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {safeUrl,REGIONS} from '../public/logic.mjs';
const seed=JSON.parse(await readFile(new URL('../data/seed.json',import.meta.url),'utf8'));
const sources=JSON.parse(await readFile(new URL('../data/sources.json',import.meta.url),'utf8'));
test('expanded snapshot has explicit region and participation with working trusted original links',()=>{
  assert.ok(seed.opportunities.length>=35);
  assert.equal(new Set(seed.opportunities.map(o=>o.id)).size,seed.opportunities.length);
  for(const o of seed.opportunities){assert.ok(REGIONS.includes(o.region),o.id);assert.ok(o.participation,o.id);assert.ok(o.eligibility,o.id);assert.ok(safeUrl(o.sourceUrl),o.sourceUrl);}
});
test('all six regions have configured sources and portals do not invent global deadlines',()=>{
  for(const region of REGIONS)assert.ok(sources.some(s=>(s.region||'校内')===region),region);
  for(const o of seed.opportunities.filter(o=>o.entryType==='portal'))assert.equal(o.deadline,null,o.id);
});
