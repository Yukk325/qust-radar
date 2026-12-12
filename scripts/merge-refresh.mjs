// Merge several refresh runs (one per GitHub runner) into a single snapshot.
// A runner that reaches a source contributes that source's records; sources that
// failed on every runner keep the previous data. The best run per source wins.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OK = status => status === 'ok' || status === 'partial';

export function mergeRefreshData(base, artifacts) {
  const baseRows = Array.isArray(base?.opportunities) ? base.opportunities : [];
  const runs = (artifacts || []).filter(a => Array.isArray(a?.opportunities));
  const okCount = run => (run.refresh?.results || []).filter(r => OK(r.status)).length;
  runs.sort((a, b) => okCount(b) - okCount(a) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

  const primary = runs[0] || null;
  const byId = new Map(baseRows.map(row => [row.id, row]));
  for (const row of primary?.opportunities || []) byId.set(row.id, row);
  // Keep new records discovered only by non-primary runs, even when their source
  // already succeeded on the primary run.
  for (const run of runs.slice(1)) {
    for (const row of run.opportunities) if (!byId.has(row.id)) byId.set(row.id, row);
  }

  const results = new Map();
  for (const row of base?.refresh?.results || []) results.set(row.id, row);
  for (const row of primary?.refresh?.results || []) results.set(row.id, row);
  for (const run of runs) {
    for (const row of run.refresh?.results || []) if (!results.has(row.id)) results.set(row.id, row);
  }

  const rescued = [];
  for (const [id, current] of results) {
    if (OK(current.status)) continue;
    for (const run of runs) {
      const candidate = (run.refresh?.results || []).find(row => row.id === id);
      if (!candidate || !OK(candidate.status)) continue;
      for (const row of run.opportunities) if (row.sourceId === id) byId.set(row.id, row);
      results.set(id, candidate);
      rescued.push(id);
      break;
    }
  }

  const opportunities = [...byId.values()].sort((a, b) => (b.publishedAt || '').localeCompare(a.publishedAt || ''));
  const updatedAt = [base?.updatedAt, ...runs.map(run => run.updatedAt)].filter(Boolean).sort().pop() || null;
  const lastRun = [base?.refresh?.lastRun, ...runs.map(run => run.refresh?.lastRun)].filter(Boolean).sort().pop() || null;
  const lead = primary?.refresh || base?.refresh || {};

  return {
    ...(base || {}),
    opportunities,
    updatedAt,
    mode: 'snapshot',
    refresh: {
      running: false,
      lastRun,
      results: [...results.values()],
      discovered: lead.discovered ?? 0,
      region: lead.region ?? null,
      selected: lead.selected ?? 0
    }
  };
}

async function collectJson(dir) {
  const files = [];
  async function walk(path) {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      const full = join(path, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.name.endsWith('.json')) files.push(full);
    }
  }
  await walk(dir);
  return files.sort();
}

async function main() {
  const artifactsDir = process.argv[2];
  if (!artifactsDir) {
    console.error('usage: node scripts/merge-refresh.mjs <artifacts-dir> [output=public/data.json]');
    process.exit(1);
  }
  const output = process.argv[3] || 'public/data.json';
  const base = JSON.parse(await readFile('public/data.json', 'utf8'));

  const artifacts = [];
  for (const file of await collectJson(artifactsDir)) {
    try { artifacts.push(JSON.parse(await readFile(file, 'utf8'))); }
    catch { console.log(`[merge] skip invalid JSON: ${file}`); }
  }

  const merged = mergeRefreshData(base, artifacts);
  await writeFile(output, JSON.stringify(merged, null, 2), 'utf8');

  const ok = run => (run.refresh?.results || []).filter(r => OK(r.status)).length;
  console.log(`[merge] runs=${artifacts.length} base=${base.opportunities?.length || 0} merged=${merged.opportunities.length}`);
  artifacts.forEach((run, i) => console.log(`[merge] run${i + 1}: ok=${ok(run)} records=${run.opportunities.length}`));
  const okSources = merged.refresh.results.filter(r => OK(r.status)).map(r => r.id);
  console.log(`[merge] ok sources=${okSources.length}/${merged.refresh.results.length}`);
  console.log(`[merge] ok: ${okSources.join(', ')}`);
}

const isMain = process.argv[1] && resolve(process.argv[1]).toLowerCase() === fileURLToPath(import.meta.url).toLowerCase();
if (isMain) {
  main().catch(error => {
    console.error('[merge] failed:', error.message);
    process.exit(1);
  });
}
