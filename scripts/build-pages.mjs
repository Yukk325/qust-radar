// Build a GitHub Pages friendly copy of public/: .mjs -> .js, relative paths, static flag,
// and a sources.json that carries the last refresh result for the source panel.
import { readFile, writeFile, mkdir, rm, copyFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'dist/pages');
const read = p => readFile(resolve(root, p), 'utf8');

const modules = ['app', 'logic', 'topics', 'tuiming', 'trusted-hosts', 'refresh-auth', 'refresh-client'];

const data = JSON.parse(await read('public/data.json'));
const sources = JSON.parse(await read('public/sources.json')).sources;
const lastResults = new Map((data.refresh?.results || []).map(row => [row.id, row]));
const fallback = source => ({
  id: source.id, name: source.name, url: source.url, region: source.region || '校内',
  status: 'not-run', count: 0, error: null,
  message: data.refresh?.lastRun ? '上一轮未检索' : '等待云端检索'
});
const sourcesOut = {
  sources: sources.map(source => ({ ...source, lastResult: lastResults.get(source.id) || fallback(source) }))
};

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

for (const file of ['style.css', 'favicon.svg', 'tuiming.json']) {
  await copyFile(resolve(root, 'public', file), resolve(out, file));
}
await copyFile(resolve(root, 'public', 'refresh-config.json'), resolve(out, 'refresh-config.json'));

let setup = await read('public/refresh-setup.html');
setup = setup.replace(/(\bfrom\s+['"]\.\/[A-Za-z0-9_-]+)\.mjs(['"])/g, '$1.js$2');
await writeFile(resolve(out, 'refresh-setup.html'), setup, 'utf8');

for (const name of modules) {
  const code = (await read(`public/${name}.mjs`))
    .replace(/(\bfrom\s+['"]\.\/[A-Za-z0-9_-]+)\.mjs(['"])/g, '$1.js$2');
  await writeFile(resolve(out, `${name}.js`), code, 'utf8');
}

let html = await read('public/index.html');
html = html
  .replace('href="/style.css"', 'href="./style.css"')
  .replace('href="/favicon.svg"', 'href="./favicon.svg"')
  .replace('/app.mjs', './app.js')
  .replace('<script type="module" src="./app.js"></script>',
    '<script>window.__RADAR_STATIC__=true;</script>\n  <script type="module" src="./app.js"></script>');
await writeFile(resolve(out, 'index.html'), html, 'utf8');

data.mode = 'snapshot';
await writeFile(resolve(out, 'data.json'), JSON.stringify(data, null, 2), 'utf8');
await writeFile(resolve(out, 'sources.json'), JSON.stringify(sourcesOut, null, 2), 'utf8');
await writeFile(resolve(out, '.nojekyll'), '', 'utf8');

console.log(`Built Pages bundle: ${data.opportunities.length} records, ${sourcesOut.sources.length} sources -> dist/pages`);
