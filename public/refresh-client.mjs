// Triggers the existing GitHub Actions refresh workflow from the static site.
// The GitHub token is decrypted in the browser; it is never placed in the repository.
export const GITHUB_API = 'https://api.github.com';
const ACTIVE = new Set(['queued', 'in_progress', 'waiting', 'requested', 'pending']);
const defaultSleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export async function githubRequest(fetchImpl, path, token, options = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    Authorization: `Bearer ${token}`,
    ...(options.headers || {})
  };
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  const response = await fetchImpl(GITHUB_API + path, {
    ...options,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(25000)
  });
  if (response.status === 204) return null;
  let body = null;
  try { body = await response.json(); } catch {}
  if (!response.ok) {
    if (response.status === 401) throw new Error('刷新凭据无效或已过期，请更新云端刷新密文');
    if (response.status === 403) throw new Error(body?.message || '刷新凭据权限不足（需要 Actions 读写权限）');
    if (response.status === 404) throw new Error('找不到仓库或工作流，请检查云端刷新配置');
    throw new Error(body?.message || `GitHub 请求失败（${response.status}）`);
  }
  return body;
}

/**
 * Dispatches pages.yml (or reuses an already running workflow_dispatch run) and waits for it.
 * Returns the completed run object. Throws when the run fails or times out.
 */
export async function triggerRefresh(config, token, options = {}) {
  const {
    fetchImpl = fetch,
    onStatus = () => {},
    sleepImpl = defaultSleep,
    timeoutMs = 6 * 60 * 1000,
    pollMs = 3500
  } = options;
  const base = `/repos/${config.repo}/actions/workflows/${encodeURIComponent(config.workflow)}`;
  const runsPath = `${base}/runs?event=workflow_dispatch&per_page=5`;
  const before = await githubRequest(fetchImpl, runsPath, token);
  let run = (before?.workflow_runs || []).find(row => ACTIVE.has(row.status)) || null;
  if (!run) {
    const triggeredAt = Date.now();
    await githubRequest(fetchImpl, `${base}/dispatches`, token, {
      method: 'POST',
      body: JSON.stringify({ ref: config.ref })
    });
    onStatus(null);
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const runs = await githubRequest(fetchImpl, runsPath, token);
      run = (runs?.workflow_runs || []).find(row =>
        new Date(row.created_at).getTime() >= triggeredAt - 15000
      ) || null;
      if (run) break;
      await sleepImpl(pollMs);
    }
    if (!run) throw new Error('等待云端刷新启动超时，请稍后重新打开页面查看。');
  } else {
    onStatus(run);
  }

  const runPath = `/repos/${config.repo}/actions/runs/${run.id}`;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    run = await githubRequest(fetchImpl, runPath, token);
    onStatus(run);
    if (run.status === 'completed') {
      if (run.conclusion !== 'success') {
        const link = run.html_url ? ` 可在 Actions 查看：${run.html_url}` : '';
        throw new Error(`云端刷新未成功（${run.conclusion || '未知'}）。${link}`.trim());
      }
      return run;
    }
    await sleepImpl(pollMs);
  }
  throw new Error('等待云端刷新超时，请稍后重新打开页面查看，或到 GitHub Actions 查看进度。');
}
