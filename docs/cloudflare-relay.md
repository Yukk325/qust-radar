# Cloudflare Worker 中继（免费）

GitHub Actions 的共享 runner 访问 `qust.edu.cn` 时好时坏（同一轮 3 台 runner 可能全被拦）。一个免费的 Cloudflare Worker 可以只做“转发”：Actions → Worker → 青科大。Worker 的出口在香港/新加坡/东京，有可能不在学校 WAF 拦截的网段里。

这只影响 `qust.edu.cn` 来源；其他来源仍然直连。

## 1. 部署 Worker

1. 注册/登录 <https://dash.cloudflare.com>（免费账号即可）；
2. Workers & Pages → Create application → Worker → 名称 `qust-relay` → Deploy；
3. Edit code，把仓库里的 [`cloudflare/relay.mjs`](../cloudflare/relay.mjs) 全文粘贴进去 → Deploy；
4. 进入该 Worker 的 Settings → Variables and Secrets，添加：
   - `RELAY_TOKEN`：自己生成的一个随机字符串（类型选 Secret）；
   - 可选 `UPSTREAM_UA`：默认使用项目自己的 UA；
5. 复制 Worker 地址，形如 `https://qust-relay.<你的子域>.workers.dev`。

## 2. 先测试出口能不能访问

PowerShell：

```powershell
$token = '<你的 RELAY_TOKEN>'
$target = [uri]::EscapeDataString('https://student.qust.edu.cn/tzgg.htm')
$url = "https://qust-relay.<你的子域>.workers.dev/fetch?url=$target"
$r = Invoke-WebRequest -Uri $url -Headers @{ 'x-relay-token' = $token } -UseBasicParsing
"$($r.StatusCode) $($r.RawContentLength)"
$r.Content.Substring(0, 200)
```

- 返回 **200** 且能看到通知公告 HTML：成功；
- `403`：token 不对，或目标不在白名单；
- `502`：Worker 连不上青科大（说明 Cloudflare 出口也被拦，换手机/云函数方案）；
- `413`：页面超过 1.5 MB（不会出现）。

也可以直接用 Worker 根路径检查：

```powershell
Invoke-WebRequest "https://qust-relay.<你的子域>.workers.dev/" -UseBasicParsing
```

## 3. 接入 GitHub Actions

仓库 Settings → Secrets and variables → Actions → New repository secret：

| 名称 | 值 |
|---|---|
| `RELAY_URL` | `https://qust-relay.<你的子域>.workers.dev/fetch` |
| `RELAY_TOKEN` | 与 Worker 里的 `RELAY_TOKEN` 完全一致 |

然后 Actions → pages → Run workflow。刷新日志里应出现：

```
[refresh] relay enabled for qust.edu.cn
```

再打开线上站点的“信息来源”，`qust.edu.cn` 各来源应从“读取失败”变成“读取成功”。

## 4. 说明

- Worker 只允许 `qust.edu.cn` 及其子域；要测试其他来源，改 `relay.mjs` 里的 `allowedHost` 和仓库 Secret `RELAY_HOSTS`；
- 每次请求都带 token，Worker 不会被当成公开代理；
- Worker 手动跟随重定向，并重新校验每一跳的主机，防止开放重定向；
- 免费版 Workers 每天 10 万次请求，本项目的 3 路 × 每天 4 次约 1,000 次/天；
- 如果 Worker 出口仍被拦，可以尝试把 `UPSTREAM_UA` 设置为普通浏览器标识，但请遵守站点条款；仍然不行就换「闲置手机 + Termux」或国内云函数。
- 中继只解决“连不上”，不解决博物馆/市南等解析 bug，那些仍需单独修。
