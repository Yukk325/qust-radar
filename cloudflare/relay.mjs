// Cloudflare Worker relay for QUST hosts that block GitHub Actions runners.
// Deploy this file as a Worker, set a RELAY_TOKEN secret, then point the
// refresh workflow at it via the RELAY_URL / RELAY_TOKEN repository secrets.
// Only https QUST hosts are accepted, redirects are re-validated, and responses
// are capped at 1.5 MB. The token keeps it from becoming an open proxy.

const MAX_BYTES = 1_500_000;
const DEFAULT_UA = 'QUST-Opportunity-Radar/1.0 (public notices; bounded requests)';

const json = (value, status) => new Response(JSON.stringify(value), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const isHtml = type => /text\/html|application\/xhtml\+xml/i.test(type || '');
const allowedHost = host => host === 'qust.edu.cn' || host.endsWith('.qust.edu.cn');

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return new Response('qust relay ok\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    if (url.pathname !== '/fetch') return new Response('Not found', { status: 404 });
    if (!env.RELAY_TOKEN) return json({ error: 'RELAY_TOKEN is not configured' }, 500);
    if (request.headers.get('x-relay-token') !== env.RELAY_TOKEN) return json({ error: 'forbidden' }, 403);

    const raw = url.searchParams.get('url');
    if (!raw) return json({ error: 'url is required' }, 400);
    let target;
    try { target = new URL(raw); } catch { return json({ error: 'invalid url' }, 400); }
    if (target.protocol !== 'https:' || !allowedHost(target.hostname)) return json({ error: 'host not allowed' }, 403);

    try {
      let current = target;
      for (let hop = 0; hop < 3; hop++) {
        const response = await fetch(current.href, {
          redirect: 'manual',
          headers: {
            'user-agent': env.UPSTREAM_UA || DEFAULT_UA,
            accept: 'text/html,application/xhtml+xml'
          }
        });
        if (response.status >= 300 && response.status < 400) {
          const location = response.headers.get('location');
          if (!location) return json({ error: 'redirect without location' }, 502);
          let next;
          try { next = new URL(location, current); } catch { return json({ error: 'invalid redirect' }, 502); }
          if (next.protocol !== 'https:' || !allowedHost(next.hostname)) return json({ error: 'redirect outside whitelist' }, 403);
          current = next;
          continue;
        }
        if (!response.ok) return json({ error: `upstream HTTP ${response.status}` }, 502);
        if (!isHtml(response.headers.get('content-type'))) return json({ error: 'upstream is not HTML' }, 415);
        const length = Number(response.headers.get('content-length'));
        if (length > MAX_BYTES) return json({ error: 'page too large' }, 413);
        const body = await response.arrayBuffer();
        if (body.byteLength > MAX_BYTES) return json({ error: 'page too large' }, 413);
        return new Response(body, {
          status: 200,
          headers: {
            'content-type': response.headers.get('content-type') || 'text/html; charset=utf-8',
            'x-final-url': current.href,
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff'
          }
        });
      }
      return json({ error: 'too many redirects' }, 502);
    } catch (error) {
      return json({ error: `relay failed: ${error?.message || error}` }, 502);
    }
  }
};
