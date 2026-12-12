import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {latestRounds} from '../public/tuiming.mjs';
import {filterItems, safeUrl, statusOf} from '../public/logic.mjs';

const read = async name => JSON.parse(await readFile(new URL('../data/'+name,import.meta.url),'utf8'));
const {records} = await read('tuiming.json');
const {opportunities} = await read('seed.json');

test('archives point to trusted official originals and retain distinct recommendation cycles', () => {
  assert.equal(new Set(records.map(r => r.id)).size, records.length);
  for (const record of records) {
    assert.ok(safeUrl(record.url), record.url);
    assert.match(record.collectedAt, /^\d{4}-\d{2}-\d{2}$/);
    if (record.year) assert.match(record.publishedAt, /^\d{4}-\d{2}-\d{2}$/);
  }
  const school = records.filter(r => r.group === '青科大教务处 · 校内推荐');
  assert.deepEqual(latestRounds([...school, school[0]]).map(r => r.year), [2027, 2026]);
  assert.ok(records.some(r => r.year === 2025));
});

test('recommendations put verified opportunities ahead of portals and ended items', () => {
  const ids = ['qust-job-platform','cern-openlab-2027','qust-ai-work-2026'];
  const items = opportunities.filter(o => ids.includes(o.id)).map(o => ({...o, deadlineAt:null}));
  assert.deepEqual(filterItems(items,{sort:'recommended'},'2026-11-29').map(o => o.id),
    ['cern-openlab-2027','qust-ai-work-2026','qust-job-platform']);
  const work = items.find(o => o.id === 'qust-ai-work-2026');
  assert.equal(statusOf(work,'2026-11-29').text,'作品准备中');
  assert.equal(statusOf(work,'2026-12-16').closed,true);
});
