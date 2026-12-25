# 发布与 GitHub Pages 说明（D10：留给用户自行执行）

> **2026-12-25 更新：** P2A「世界一角」公测预览版 v0.2.0 已准备好上传；**最新上传步骤、版本说明与试玩反馈清单请看 [07-P2A-公测上传与反馈指引.md](./07-P2A-公测上传与反馈指引.md)**。本文档保留为 P1 时期的通用发布手册与工作流说明；其中 `v0.1.0` 的示例文件名/标签为历史内容，当前版本请用 `v0.2.0`。

**当前状态：** 本地开发、构建与测试完成；**未创建 GitHub 仓库、未推送、未运行 Actions、未部署、未生成任何线上地址**。  
**原因：** 用户确认的 D10 —— 暂不提供 GitHub 用户名/仓库、不授权使用 GitHub 凭据、不索取 Token；先本地完成并保留完整工作流、README 与发布说明，后续由用户自行发布。

本文档是操作手册，不表示这些步骤已经执行。本机环境没有 `git`/`gh`，因此下面的 Git 命令需要你在自己机器上执行。

---

## 1. 发布前检查（本地）

```powershell
# 在 daodao-changsheng/ 目录
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm test:e2e        # 首次需要：pnpm exec playwright install chromium
pnpm build
```

可选：验证 GitHub Pages 子路径形态。

```powershell
pnpm build
pnpm serve:dist       # http://127.0.0.1:4174/daodao-changsheng/
# 另开终端：
node scripts/verify-subpath.mjs
```

确认产物里存在：

- `dist/index.html`
- `dist/assets/index-*.js`、`dist/assets/index-*.css`
- `dist/favicon.svg`
- `dist/.nojekyll`

本地发布产物（本次已生成，位于 `release/`，不随 Git 提交）：

- `release/daodao-changsheng-v0.1.0-dist.zip`：`dist/` 全量（可直接解压为一个静态站点；**不能直接双击 `file://` 打开**，需用静态服务器）。
- `release/daodao-changsheng-v0.1.0-source.zip`：源码、测试、文档、截图与工作流的完整备份（不含 `node_modules/`、`dist/`、`release/`）。
- `release/README.txt`：以上两个 ZIP 的使用摘要。

GitHub Actions 的 Release 工作流会重新构建并压缩 `dist/`。

**提交前请确认没有带入**：

- `node_modules/`、`dist/`、`release/`、`screenshots/`、`playwright-report/`、`test-results/`
- 任何存档 `*.save.json`、`daodao-save-*.json`、`saves/`、`exports/`
- 任何 `.env*`、Token、私钥、私人截图
- `tests/fixtures/ending-v1.json` 是**测试夹具**，可提交（用于 E2E 终局用例），不是玩家存档。

`.gitignore` 已覆盖上述忽略项。

---

## 2. 第一次把源码上传到 GitHub（由你执行）

> 以下假设仓库名为 `daodao-changsheng`；如用其他名字，项目 Pages 子路径会自动变为 `/<仓库名>/`，构建已用相对 `base: './'`，无需改代码。若部署在用户站点根仓库 `<用户名>.github.io`，同样可用。

### 2.1 新建空仓库

在 GitHub 网页：**New repository** → 名称 `daodao-changsheng` → **Private 或 Public 均可**（Pages 在私有仓库上的可用性取决于你的账户计划；公开仓库最直接）→ 不初始化 README/.gitignore/License（本地已有）→ Create。

### 2.2 本地 Git 与首次推送

```bash
cd daodao-changsheng
git init -b main
git add .
git status            # 检查不包含 node_modules、dist、release、存档、密钥
git commit -m "feat(p1): 大道长生 P1 核心修炼卷 v0.1.0"
git remote add origin https://github.com/<你的用户名>/daodao-changsheng.git
git push -u origin main
```

如果本地 Git 尚未配置用户名/邮箱：

```bash
git config user.name "<你的名字>"
git config user.email "<你的 GitHub 邮箱>"
```

**不要**把 Token 写入文件/命令行历史/仓库；推送到 HTTPS 时让 Git Credential Manager 或 SSH 登录处理。仓库中不需要也不要放任何 Actions 密钥：部署 Pages 使用内置的 `GITHUB_TOKEN`（由 Actions 运行时注入）。

---

## 3. 开启 GitHub Pages（只做一次）

1. 打开仓库 **Settings → Pages**。
2. **Build and deployment → Source** 选择 **GitHub Actions**（不要选 Deploy from a branch）。
3. 保存后无需选主题；`deploy-pages.yml` 会构建并发布 `dist/`。

推送到 `main` 或手动触发 **Actions → Verify and deploy to GitHub Pages → Run workflow** 后，工作流会：

1. `verify`：checkout → pnpm → Node 24 → `pnpm install --frozen-lockfile` → `pnpm typecheck` → `pnpm test` → `pnpm build` → 上传 `web-dist`。
2. `e2e`：Playwright Chromium 安装 → `pnpm test:e2e`（七个视口、存档、axe）。
3. `deploy`：只在 `verify` 与 `e2e` 都通过后运行 → configure Pages → upload-pages-artifact → deploy-pages。

站点地址在 Actions 的 deploy job 输出中，通常为：

```
https://<你的用户名>.github.io/daodao-changsheng/
```

> 如果仓库是用户站点 `<用户名>.github.io`，地址会是 `https://<用户名>.github.io/`；构建的 `base: './'`、hash 路由和 `favicon` 同样适用。

### 3.1 首次上线核验清单

- [ ] 打开站点 → 标题页能见“大道长生”与“开始新一世”；
- [ ] 浏览器 Network：`index.html`、`assets/*.js`、`assets/*.css`、`favicon.svg` 全部 200，无外链、无 404；
- [ ] 创建角色 → 打坐 → 尘缘历练 → 事件弹窗；刷新后事件仍在；
- [ ] 存档管理：保存手动档、导出 JSON、导入 JSON、读取；
- [ ] 在手机宽度（360/390）与桌面宽度（1366/1920）查看无横向滚动；底部导航/侧栏/右栏互换正确；
- [ ] 页面 URL 带 `#/home` 等 hash，刷新同页可恢复最新自动档；
- [ ] Pages 环境使用 HTTPS，`crypto.subtle` 可用（SHA-256 校验）；如浏览器禁用 WebCrypto，会退回 FNV-1a 并在存档 `checksum.algorithm` 标注；
- [ ] 记住：**Pages 域名与 localhost 的 IndexedDB 不互通**。从本地迁移到 Pages 请用“导出/导入”JSON。

---

## 4. 阶段备份：Tag 与 GitHub Release

仓库已带 `.github/workflows/release.yml`：仅当推送 `v*` tag 时触发，验证/测试/构建后，把 `dist/` ZIP 与 CHANGELOG 副本附到 GitHub Release。

```bash
git tag -a v0.1.0 -m "P1 核心修炼卷 v0.1.0"
git push origin v0.1.0
```

或在 GitHub **Releases → Draft a new release** 选择 tag 并发布。Release 工作流产物：

- `daodao-changsheng-release.zip`（`dist/` 全量，可直接解压到任意静态主机子目录）；
- `daodao-changsheng-CHANGELOG.md`；
- GitHub 自动生成的 Release Notes。

**手动备份（无 Actions 时）：**

```bash
pnpm build
# Windows PowerShell:
Compress-Archive -Path dist\* -DestinationPath release\daodao-changsheng-v0.1.0-dist.zip -Force
```

`release/` 在 `.gitignore` 里，不随源码提交。本次本地已放置 dist ZIP、source ZIP 与 `release/README.txt`。

**回滚思路：**

- 已部署站点回滚：在仓库 Actions 中找到上一个成功的 Pages 部署，或 `git revert` 提交后重新触发 workflow；
- 内容回滚：用 Release 里的 ZIP 替换静态主机文件；
- 玩家存档兼容：`contentVersion` 必须匹配当前构建；跨内容版本迁移器在 P1 尚未实现，因此**不要在一个需要保留旧档的版本上直接上调 `contentVersion`**，应先补迁移与 fixtures。P1 的存档/契约变更必须同步更新 `docs/01-...` 与测试。

---

## 5. 本地静态部署与子路径

项目使用：

- Vite `base: './'`（构建产物资源相对路径；项目 Pages 子路径无需改 base）；
- **Hash 路由**（`#/home`、`#/cultivation` 等），因此 Pages 不需要 404 重写规则，服务器只负责返回 `index.html` 与静态资源；
- `public/.nojekyll`（输出到 `dist/.nojekyll`；`actions/deploy-pages` 直接发布 artifact，不经过 Jekyll，但该文件可兼容其它静态托管）；
- 无运行时服务端、无环境变量、无运行时外部请求。

本地模拟 Pages 子路径：

```bash
pnpm build
pnpm serve:dist
# 打开 http://127.0.0.1:4174/daodao-changsheng/
node scripts/verify-subpath.mjs
```

Nginx/Apache/对象存储部署：将 `dist/` 内容放在 `/daodao-changsheng/` 路径下即可；无需 rewrite。注意保留 `.nojekyll` 与 `favicon.svg`。

> 不支持直接 `file://` 打开：ES module、IndexedDB 与 Hash 路由在 `file://` 下不可靠/受限。本地请用 `pnpm preview` 或 `pnpm serve:dist`。

---

## 6. 常见问题

| 现象 | 处理 |
|---|---|
| Actions `verify` 在 `pnpm install` 报 lockfile 不匹配 | 确认使用的是仓库同版本 pnpm（`packageManager: pnpm@11.28.5`）；已提交 `pnpm-lock.yaml` 与 `pnpm-workspace.yaml`（`nodeLinker: hoisted`）。 |
| Actions `e2e` 找不到浏览器 | 工作流已执行 `pnpm exec playwright install --with-deps chromium`；确保 `PLAYWRIGHT_CHROMIUM_EXECUTABLE` 未在 CI 中被设置成不存在的路径。 |
| 部署成功但页面空白 | 确认 Pages Source 是 **GitHub Actions**；确认部署 artifact 内容为 `dist`（不是 `dist/dist`）；打开浏览器 Network 看是否 404；项目 `base: './'` 应能适配子路径。 |
| 刷新后读不到旧存档 | 确认同源（同一域名/端口/协议）；Pages 与 localhost 不共享；确认没有开无痕；检查存储是否被清理；可导入之前导出的 JSON。 |
| 导入被拒绝“校验和不匹配/内容版本不一致” | 文件被修改或来自不同内容版本；使用同一版本的导出档；P1 无迁移器，详见验收报告。 |
| 手机上底部导航被浏览器工具栏遮挡 | 布局使用 `100dvh` 与 `env(safe-area-inset-*)`；如个别旧浏览器不支持 `dvh`，请升级浏览器。 |
| 系统没有中文字体 | 应用使用常见 CJK 系统字体回退；若显示方框，请安装中文字体或使用现代浏览器。 |
| 想暂停自动轮换 | 自动档最多 3 份、最新覆盖最旧；重要节点请手动保存到 6 个手动槽并导出备份。 |

---

## 7. 密钥与隐私清单

- 不需要、也不应在仓库/对话中保存：GitHub Token、密码、SSH 私钥、云服务凭据；
- Actions 中部署 Pages 使用内置 `GITHUB_TOKEN` 与 `pages: write`/`id-token: write` 权限；无需自建 secret；
- 玩家数据只存在浏览器 IndexedDB，导出文件由玩家自行保管；仓库没有任何真实玩家存档；
- 不接入分析、广告、字体 CDN、外链图片或后端 API；
- `tests/fixtures/ending-v1.json` 为合成测试数据（角色“顾长生”，非真实用户）。

---

## 8. D10 完成记录（本次不做）

- [x] 完整源码与本地验证；
- [x] `.github/workflows/deploy-pages.yml` 与 `release.yml`；
- [x] README、CHANGELOG、P0/P1 文档、发布说明、截图；
- [x] 本地构建与子路径验证、E2E、axe；
- [ ] GitHub 仓库创建（未执行，由你决定）
- [ ] 首次 push / Actions 运行（未执行，由你决定）
- [ ] Pages 上线与线上 URL 验证（未执行，由你决定）
- [ ] Tag/Release 备份（未执行，由你决定）

完成上面四项后，可把线上 URL 和 Pages 实际结果记录到 Release Notes；这属于你的发布动作，不是 P1 本地验收的要求。
