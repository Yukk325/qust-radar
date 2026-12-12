import test from 'node:test';
import assert from 'node:assert/strict';
import { parseListing } from '../lib/crawler.mjs';

const source = {
  id: 'city-shinan-culture',
  name: '市南区文化馆',
  url: 'https://www.qdsnqwhg.cn/html/huodongyugao/',
  category: '城市活动',
  region: '青岛',
  listingKind: 'culture'
};

test('shinan culture accepts /www-admin links and plus/view.php details', () => {
  const html = [
    '<a href="/www-admin/html/huodongyugao/2026/1104/5978.html" title="【活动预告】中秋假期，来奥帆中心听一场海风里的音乐会吧！">【活动预告】中秋假期，来奥帆中心听一场海风里的音乐会吧！</a>',
    '<a href="/www-admin/plus/view.php?aid=5991">【2026庭院艺术季】老城庭院，精彩继续！本周活动预告来啦~</a>'
  ].join('');
  const rows = parseListing(html, source);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].url, 'https://www.qdsnqwhg.cn/www-admin/html/huodongyugao/2026/1104/5978.html');
  assert.match(rows[1].url, /\/www-admin\/plus\/view\.php\?aid=5991$/);
});
