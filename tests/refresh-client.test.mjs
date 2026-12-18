import test from 'node:test';
import assert from 'node:assert/strict';
import { triggerRefresh, githubRequest } from '../public/refresh-client.mjs';

const config = { repo: 'Yukk325/qust-radar', workflow: 'pages.yml', ref: 'main' };
const json = body => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const calls = [];
const makeRun = (id, status, conclusion = null) => ({
  id,
  status,
  conclusion,
  event: 'workflow_dispatch',
  html_url: `https://github.com/Yukk325/qust-radar/actions/runs/${id}`,
  created_at: new Date().toISOString()
});

test('dispatches the workflow, finds the new run and waits for success', async () => {
  calls.length = 0;
  let listed = 0;
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.endsWith('/dispatches')) {
      assert.equal(init.method, 'POST');
      assert.equal(init.headers.Authorization, 'Bearer token-1');
      assert.deepEqual(JSON.parse(init.body), { ref: 'main' });
      return new Response(null, { status: 204 });
    }
    if (url.includes('/runs?event=workflow_dispatch')) {
      listed++;
      return json({ workflow_runs: listed === 1 ? [] : [makeRun(42, 'queued')] });
    }
    if (url.endsWith('/actions/runs/42')) return json(makeRun(42, 'completed', 'success'));
    throw new Error('unexpected request ' + url);
  };
  const run = await triggerRefresh(config, 'token-1', { fetchImpl, sleepImpl: async () => {}, pollMs: 1 });
  assert.equal(run.conclusion, 'success');
  assert.equal(calls.filter(call => call.url.endsWith('/dispatches')).length, 1);
});

test('reuses an already running workflow_dispatch run instead of dispatching again', async () => {
  calls.length = 0;
  const active = makeRun(7, 'in_progress');
  const fetchImpl = async (url, init = {}) => {
    calls.push({ url, init });
    if (url.includes('/runs?event=workflow_dispatch')) return json({ workflow_runs: [active] });
    if (url.endsWith('/actions/runs/7')) return json(makeRun(7, 'completed', 'success'));
    throw new Error('unexpected request ' + url);
  };
  const run = await triggerRefresh(config, 'token-2', { fetchImpl, sleepImpl: async () => {}, pollMs: 1 });
  assert.equal(run.conclusion, 'success');
  assert.equal(calls.some(call => call.url.endsWith('/dispatches')), false);
});

test('failed runs and GitHub auth errors surface readable messages', async () => {
  const failing = async (url) => {
    if (url.includes('/runs?event=workflow_dispatch')) return json({ workflow_runs: [makeRun(9, 'in_progress')] });
    if (url.endsWith('/actions/runs/9')) return json(makeRun(9, 'completed', 'failure'));
    throw new Error('unexpected request ' + url);
  };
  await assert.rejects(triggerRefresh(config, 'token', { fetchImpl: failing, sleepImpl: async () => {}, pollMs: 1 }), /云端刷新未成功/);

  const unauthorized = async () => new Response(JSON.stringify({ message: 'Bad credentials' }), { status: 401 });
  await assert.rejects(githubRequest(unauthorized, '/repos/a/b', 'token'), /刷新凭据无效或已过期/);
});
