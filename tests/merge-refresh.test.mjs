import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeRefreshData } from '../scripts/merge-refresh.mjs';

const row = (id, sourceId, extra = {}) => ({ id, sourceId, title: id, publishedAt: '2026-12-01', ...extra });
const result = (id, status) => ({ id, name: id, url: 'https://example.com/' + id, status, count: 1, error: null });

test('merge keeps the best run per source and rescues sources that failed elsewhere', () => {
  const base = {
    updatedAt: '2026-12-01T00:00:00Z',
    opportunities: [row('base', 'seed')],
    refresh: { results: [result('s1', 'error'), result('s2', 'error')] }
  };
  const runA = {
    updatedAt: '2026-12-02T00:00:00Z',
    opportunities: [row('base', 'seed'), row('a1', 's1')],
    refresh: { lastRun: '2026-12-02T00:00:00Z', selected: 2, results: [result('s1', 'ok'), result('s2', 'error')] }
  };
  const runB = {
    updatedAt: '2026-12-03T00:00:00Z',
    opportunities: [row('base', 'seed'), row('a1', 's1', { title: 'stale' }), row('b1', 's2')],
    refresh: { lastRun: '2026-12-03T00:00:00Z', selected: 2, results: [result('s1', 'error'), result('s2', 'ok')] }
  };
  const runC = {
    updatedAt: '2026-12-04T00:00:00Z',
    opportunities: [row('base', 'seed'), row('c1', 's2')],
    refresh: { lastRun: '2026-12-04T00:00:00Z', selected: 2, results: [result('s1', 'error'), result('s2', 'ok')] }
  };

  const merged = mergeRefreshData(base, [runA, runB, runC]);
  assert.deepEqual(merged.opportunities.map(o => o.id).sort(), ['a1', 'b1', 'base', 'c1']);
  assert.equal(merged.opportunities.find(o => o.id === 'a1').title, 'a1');
  assert.equal(merged.refresh.results.find(r => r.id === 's1').status, 'ok');
  assert.equal(merged.refresh.results.find(r => r.id === 's2').status, 'ok');
  assert.equal(merged.mode, 'snapshot');
  assert.equal(merged.refresh.lastRun, '2026-12-04T00:00:00Z');
});

test('merge preserves the previous snapshot when every run failed', () => {
  const base = {
    updatedAt: '2026-12-01T00:00:00Z',
    opportunities: [row('base', 'seed')],
    refresh: { results: [result('s1', 'ok')] }
  };
  const failed = {
    updatedAt: '2026-12-01T00:00:00Z',
    opportunities: [row('base', 'seed')],
    refresh: { lastRun: '2026-12-02T00:00:00Z', selected: 1, results: [result('s1', 'error')] }
  };
  const merged = mergeRefreshData(base, [failed]);
  assert.deepEqual(merged.opportunities.map(o => o.id), ['base']);
  assert.equal(merged.refresh.results.find(r => r.id === 's1').status, 'error');
});
