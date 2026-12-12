// Headless refresh: crawl the configured fixed sources, merge into the previous snapshot and
// write public/data.json (plus the local data/cache.json). Used by GitHub Actions and by
// 刷新并发布.cmd; no HTTP server is started.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createService } from '../lib/service.mjs';
import { mergeSnapshotCache } from '../server.mjs';
import { configureRelay } from '../lib/crawler.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REGIONS = ['校内', '青岛', '山东', '全国', '国际', '线上'];

const readJson = async (path, fallback = null) => {
  try { return JSON.parse((await readFile(resolve(root, path), 'utf8')).replace(/^\uFEFF/, '')); }
  catch { return fallback; }
};

const seed = await readJson('data/seed.json', { opportunities: [] });
const previous = await readJson('public/data.json', null);
const sources = await readJson('data/sources.json', []);
const timeout = Math.max(5000, Number(process.env.REFRESH_TIMEOUT_MS || 180000));

// Optional first argument restricts the run to one region, e.g. `node scripts/refresh.mjs 线上`.
const regionArg = process.argv.slice(2).find(arg => !arg.startsWith('--')) || null;
const region = regionArg && REGIONS.includes(regionArg) ? regionArg : null;

// Optional free Cloudflare Worker relay for hosts that block GitHub runners.
if (process.env.RELAY_URL) {
  const relayHosts = (process.env.RELAY_HOSTS || 'qust.edu.cn').split(',').map(host => host.trim()).filter(Boolean);
  configureRelay({ url: process.env.RELAY_URL, token: process.env.RELAY_TOKEN || '', hosts: relayHosts });
  console.log(`[refresh] relay enabled for ${relayHosts.join(', ')}${process.env.RELAY_TOKEN ? '' : ' (no token!)'}`);
}

const save = async state => {
  await mkdir(resolve(root, 'data'), { recursive: true });
  await writeFile(resolve(root, 'data/cache.json'), JSON.stringify(state, null, 2), 'utf8');
  await writeFile(resolve(root, 'public/data.json'), JSON.stringify({ ...state, mode: 'snapshot' }, null, 2), 'utf8');
};

const service = createService({
  seed: previous ? mergeSnapshotCache(seed, previous) : seed,
  sources,
  save,
  refreshTimeoutMs: timeout
});

const started = Date.now();
let task;
const response = await service.handleApi(
  new Request(`http://localhost/api/refresh${region ? `?region=${encodeURIComponent(region)}` : ''}`, { method: 'POST' }),
  { waitUntil: promise => { task = promise; } }
);
if (!response.ok) {
  console.error(`[refresh] 被拒绝：HTTP ${response.status} ${await response.text()}`);
  process.exit(1);
}
if (!task) {
  console.error('[refresh] 没有启动抓取任务。');
  process.exit(1);
}
await task;

const status = await (await service.handleApi(new Request('http://localhost/api/status'))).json();
const results = (status.refresh?.results || []).filter(row => row.id !== 'refresh' && row.id !== 'persistence');
const count = state => results.filter(row => row.status === state).length;
console.log(`[refresh] ${new Date().toISOString()} 完成，用时 ${((Date.now() - started) / 1000).toFixed(1)}s`);
console.log(`[refresh] 成功 ${count('ok')} · 部分 ${count('partial')} · 失败 ${count('error')} · 未检索 ${count('not-run')} · 新增 ${status.refresh?.discovered ?? 0}`);
for (const row of results.filter(row => row.status === 'error').slice(0, 8)) {
  console.log(`[refresh] 失败 ${row.id}：${row.error || ''}`);
}
