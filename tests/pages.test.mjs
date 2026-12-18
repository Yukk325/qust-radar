import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const page = name => resolve(root, 'dist/pages', name);

test('pages build emits a static bundle with relative paths and the static flag', async () => {
  execFileSync(process.execPath, [resolve(root, 'scripts/build-pages.mjs')], { stdio: 'pipe' });
  const html = await readFile(page('index.html'), 'utf8');
  assert.match(html, /window\.__RADAR_STATIC__=true/);
  assert.match(html, /src="\.\/app\.js"/);
  assert.doesNotMatch(html, /src="\/app\.mjs"/);
  assert.match(html, /href="\.\/style\.css"/);

  const app = await readFile(page('app.js'), 'utf8');
  assert.match(app, /__RADAR_STATIC__/);
  assert.doesNotMatch(app, /\.mjs['"]/);
  const logic = await readFile(page('logic.js'), 'utf8');
  assert.doesNotMatch(logic, /\.mjs['"]/);
  const css = await readFile(page('style.css'), 'utf8');
  assert.doesNotMatch(css, /#filterbar\{[^}]*position:sticky/);
  const auth = await readFile(page('refresh-auth.js'), 'utf8');
  assert.doesNotMatch(auth, /\.mjs['"]/);
  const client = await readFile(page('refresh-client.js'), 'utf8');
  assert.doesNotMatch(client, /\.mjs['"]/);
  const setup = await readFile(page('refresh-setup.html'), 'utf8');
  assert.doesNotMatch(setup, /\.mjs['"]/);
  assert.match(setup, /refresh-auth\.js/);
  const refreshConfig = JSON.parse(await readFile(page('refresh-config.json'), 'utf8'));
  assert.equal(refreshConfig.version, 1);

  const data = JSON.parse(await readFile(page('data.json'), 'utf8'));
  assert.equal(data.mode, 'snapshot');
  assert.ok(data.opportunities.length > 0);

  const sources = JSON.parse(await readFile(page('sources.json'), 'utf8'));
  assert.equal(sources.sources.length, 29);
  assert.ok(sources.sources.every(source => source.lastResult && typeof source.lastResult.status === 'string'));

  await access(page('.nojekyll'));
});
