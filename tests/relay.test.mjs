import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { fetchPage, configureRelay } from '../lib/crawler.mjs';

test('relay mode uses the Worker and validates the final URL', async () => {
  let seenToken = null;
  let seenUrl = null;
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    seenToken = req.headers['x-relay-token'];
    seenUrl = url.searchParams.get('url');
    res.writeHead(200, {
      'content-type': 'text/html; charset=utf-8',
      'x-final-url': 'https://student.qust.edu.cn/tzgg.htm'
    });
    res.end('<div class="v_news_content">中继正文</div>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    configureRelay({ url: `http://127.0.0.1:${port}/fetch`, token: 'secret', hosts: ['qust.edu.cn'] });
    const page = await fetchPage('https://student.qust.edu.cn/tzgg.htm', { timeoutMs: 5000 });
    assert.equal(seenToken, 'secret');
    assert.equal(seenUrl, 'https://student.qust.edu.cn/tzgg.htm');
    assert.match(page.html, /中继正文/);
    assert.equal(page.url, 'https://student.qust.edu.cn/tzgg.htm');
  } finally {
    configureRelay(null);
    await new Promise(resolve => server.close(resolve));
  }
});
