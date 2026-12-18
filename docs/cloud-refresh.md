# 云端刷新（口令）

线上静态站右上角的“检索更新”默认提示需要本地 Node。配置云端刷新后，任何访客只要输入正确的刷新口令，就能通过 GitHub Actions 触发一次新的抓取并更新全站共享数据。

## 安全模型

- 浏览器里只有一段**用口令加密过的 GitHub Token 密文**（`public/refresh-config.json`，可公开）。
- 口令不会发送到任何服务器；它只在本机用于解密 Token。
- Token 只授予当前仓库的 **Actions: Read and write**，不能改代码或数据；抓取、提交、部署仍由 Actions 自己的 `GITHUB_TOKEN` 完成。
- 任何同时拿到密文和口令的人都能触发刷新；口令泄露后请撤销旧 Token、重新生成密文并部署。
- 密文公开意味着可以在离线环境猜口令，因此口令必须足够强（建议 20 个字符以上或 4–6 个随机词）。
- 页面会在已有 `workflow_dispatch` 运行进行中时等待该运行，不再重复触发；没有服务端限流，依赖 GitHub API 与 Actions 并发队列。

## 一次性设置

1. 在 GitHub 创建 fine-grained token（Settings → Developer settings → Personal access tokens → Fine-grained tokens）：
   - Repository access 只选当前仓库（例如 `Yukk325/qust-radar`）；
   - 权限只给 **Actions: Read and write**，保留默认 Metadata read；
   - 设置 30–90 天有效期。
2. 打开线上（或本地服务下）的 [`refresh-setup.html`](../public/refresh-setup.html)：
   - 粘贴 Token，设置强口令并确认；
   - 点击“生成刷新密文”，页面会在本机用 PBKDF2 + AES-GCM 加密并校验；
   - 复制生成的 JSON（不要把 Token 或口令发给别人）。
3. 用这段 JSON **整体替换** `public/refresh-config.json`，然后构建并部署。`public/refresh-config.json` 只是密文，可以提交。
4. 回到首页点击“检索更新”，输入口令；口令正确后浏览器触发 `pages.yml` 的 `workflow_dispatch`，页面轮询运行状态并在部署完成后重新读取 `data.json`。

## 配置格式

```json
{
  "version": 1,
  "configured": true,
  "repo": "Yukk325/qust-radar",
  "workflow": "pages.yml",
  "ref": "main",
  "kdf": { "algo": "PBKDF2", "hash": "SHA-256", "iterations": 600000, "salt": "..." },
  "cipher": { "algo": "AES-GCM", "iv": "...", "data": "..." }
}
```

没有配置时文件为 `{ "version": 1, "configured": false }`，页面继续显示“需要本地 Node”的提示。

## 使用与维护

- 每次刷新会触发 3 路并行抓取与合并，耗时通常 1–3 分钟；
- 刷新会更新**所有访客**看到的共享数据，不是只更新当前浏览器；
- Token 过期后按钮会提示“刷新凭据无效或已过期”，重新生成 Token、重新加密并替换配置即可；6 小时定时任务不受影响；
- 本地版 `启动网站.cmd` 的“检索更新”仍走本地 `/api/refresh`，不需要口令。

## 构建与测试

`node --test` 覆盖加密/解密、GitHub API 触发与轮询逻辑；`node scripts/build-pages.mjs` 会复制 `refresh-config.json`、`refresh-setup.html` 以及 `refresh-auth.js`、`refresh-client.js`。`public/refresh-setup.html` 在本地服务下直接可访问，在 Pages 构建里模块导入会改写为 `.js`。
