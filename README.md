# 大道长生

> **单机 · 离线 · 移动端优先 · 文字修仙人生模拟器**  
> **P2A「世界一角」公测预览版 · v0.2.0**（含 P1「核心修炼卷」）  
> **在线试玩：https://mgnb666-git.github.io/dadao-changsheng/** · 源码：https://github.com/mgnb666-git/dadao-changsheng  
> 已部署到 GitHub Pages；Actions 记录：验证（typecheck/unit/P2A integration/build）→ 真实浏览器 E2E → 部署，2026-12-25 首轮成功；**2026-12-26 移动端一屏化改版 + 可点击玄洲七域舆图**已上线，仓库已更名为 `dadao-changsheng`。公测边界与反馈见 [docs/07-P2A-公测上传与反馈指引.md](./docs/07-P2A-公测上传与反馈指引.md)。

> **2026-12-26 公测改版（用户试玩反馈）：** ① 仓库/Pages 名由 `daodao-changsheng` 更正为 **`dadao-changsheng`**（旧链接失效，以本页地址为准）；② 手机端改为**固定一屏、一屏一视图**：所有页面/页签/详情/弹窗都不再上下滚动，改由点击页签、翻页、详情面板切换内容；压缩顶栏为「日期 · 地点」，移除各页大标题、长导语与重复日期；淘汰旧的 `P1「核心修炼卷」` 式长文档页面；③ 新增**整屏可交互玄洲七域 SVG 舆图**：七域/十六子地点/八条路线/当前位置/人物与天下事标记，点地点看详情、步行或选路线出行（保留真实耗时/端点规则）。详见 [docs/08-P2A-一屏改版说明-2026-12-26.md](./docs/08-P2A-一屏改版说明-2026-12-26.md)。

> 公测说明：[docs/06-P2A-可玩版说明-v1.0.md](./docs/06-P2A-可玩版说明-v1.0.md) · 上传与试玩反馈：[docs/07-P2A-公测上传与反馈指引.md](./docs/07-P2A-公测上传与反馈指引.md)（开发交接/内部状态文件保留在本地，不随公测仓库上传）。
> **当前进展（2026-12-25）：** P1 已获用户人工试玩验收通过；S0–S7 存档基础设施试验已完成并保留证据。用户随后全权授权并要求直接交付 **P2 可游玩版本**，现进入 **P2A 公测预览版 v0.2.0**：**P2A「世界一角」可玩纵切默认开启**——7 区 / 16 子地点 / 8 路线、24 NPC、探索、关系互动、1v1 回合战斗、四类天下事件、舆图/众生/天下纪事页面与五底导均已可玩。界面版本已更新为 `P2A · v0.2.0`；内容版本 `p2a-1.0.0`；存档结构仍为 **v1 + 附加 `world.p2a` 过渡**（旧 P1 内容版本 `p1-1.0.0` 可读/可导入）。说明与上手路线见 [P2A 可玩版说明](./docs/06-P2A-可玩版说明-v1.0.md)；上传 GitHub 与试玩反馈见 [公测上传与反馈指引](./docs/07-P2A-公测上传与反馈指引.md)；内容契约候选稿见 [P2A-0 内容数据冻结](./docs/05-P2A-0-内容数据冻结-v1.0.md)。完整 P2A v2 schema / 正式迁移 / 全量门禁尚未完成，本版为可玩纵切而非全量验收。

![山居洞府 · 1920 宽屏](./docs/screenshots/home-1920.png)

> 山外有山，道外有道。凡人百年，也可一步一步走出自己的长生。

---

## 1. 当前版本：P1「核心修炼卷」

P1 是一个**真实可玩的最小纵切**，不是页面样机：

- **完整角色创建**：姓名/随机取名、性别、年龄 18–45、风仪 7 种、性格 12 选 2、出身 9 种、出生地、灵根 9 类 + 5 档品质、体质 9 种、标准命签 3 选 1 / 重求、自由命格、自由属性分配（10–12 点）、完整预览。
- **数值真实生效**：七项主属性、生命/灵力/攻击/防御、12 项五行与异种抗性、寿元、心魔、因果、丹毒、4 种负面状态；所有数值在修炼、破境、事件检定或伤害减免里都有落点，可在人物页展开查看来源。
- **时间与寿元**：360 日/年、四季显示；年龄、生日、寿元耗尽死亡；行动按日推进，不依赖真实时间挂机。
- **修炼**：打坐 / 闭关 / 淬体 / 澄心 / 调息静养 / 服丹 / 破境 / 尘缘历练；凡人 → 炼气 → 筑基 完整可玩；无灵根可走淬体/闭关体修路线（以体入道）。
- **破境**：小境基础 85%；大境基础率 65/40/32/…；悟性/根骨/心境/气运、法门、体质、性格、心魔、伤势、丹毒全部参与成功率。可选**筑基丹**（+20 个百分点、失败严重度 −1）与**强行冲关**（+10 个百分点、失败严重度 +1）。失败分档：修为倒退、轻伤、重伤、经脉受损、寿元亏空、心魔增长、走火入魔、身死。
- **个人事件**：8 个数据驱动事件（行商问路、古碑残文、寒潭灵草、地火余烬、心魔低语、山野妖兽、溪畔药农、洞府遗珍）；条件/权重/冷却/因果偏置/属性检定/失败后果/一次性事件；尘缘历练必遇，30 日修炼块末概率遇事。
- **完整本地存档**：IndexedDB；自动档 3 份轮换、手动档 6 槽、快速档 1 份；读取、覆盖确认、删除确认、导出 JSON、导入校验、SHA-256 校验和、版本/结构校验、挂起事件与待确认结果恢复、长行动检查点。
- **一屏式移动优先 UI（2026-12-26 公测改版）**：360×640 起固定一屏，页面与弹窗不滚动；洞府/修行/人物/行囊/存档/帮助用点击页签、翻页或详情切换；顶栏只保留日期·地点与入口；触控目标 ≥44px；安全区；横屏手机显示「请竖屏」提示。≥768 保留底部导航，≥1024 左侧栏，≥1440 右侧人物/近事栏。
- **可访问性与键盘**：语义标签、focus-visible、弹窗 focus trap、Esc 关闭可关闭对话框；Alt+1…5 页面切换；axe-core 关键页扫描通过。
- **死亡与结局**：寿元耗尽、伤重不治、突破身死；展示终页、生平纪要；可读档或另起新一世。

**P1 不含**（不进导航，不做假按钮）：地图/旅行/探索、NPC 关系、完整战斗、功法学习/槽位、任务、宗门、秘境、道侣、轮回/继承、PWA 离线壳、云存档/账号/联网功能。

---

## 1.5 P2A「世界一角」可玩切片（当前默认开启）

> 上手路线、玩法、设计边界与证据：[docs/06-P2A-可玩版说明-v1.0.md](./docs/06-P2A-可玩版说明-v1.0.md)  
> 上传 GitHub、开启 Pages 与试玩反馈清单：[docs/07-P2A-公测上传与反馈指引.md](./docs/07-P2A-公测上传与反馈指引.md)

入世后底导为 **洞府 / 修行 / 天下 / 江湖 / 更多**：

- **天下 · 舆图**：7 区域、16 子地点、8 条跨区域路线；步行 1 日，Route 3–7 日；1 日浅探 / 3 日深探真实产出碎灵石、丹药并可能遭遇敌人；灵气接入修炼倍率。
- **天下 · 天下纪事**：四类天下事件（强者突破、名人陨落、势力冲突、古修洞府）与玄洲纪事筛选；可参与、可旁观、可错过。
- **江湖 · 众生**：24 名 NPC 各自有目标、近况与行程；交谈 / 赠礼 / 请教 / 切磋 / 拜师，有向四轴、记忆、Bond 与冷却；NPC 之间也会往来。
- **战斗**：1v1 回合制，普攻、两条路径技能、守势、回春丹、观察、逃跑；5 类敌人、3 类 AI；刷新可续战；野遇败退不直接死亡。
- **世界在走**：你打坐/闭关/赶路/社交时，NPC 与天下事件随日推进，写进纪事；不强制打断长行动。
- **存档**：继续沿用 P1 主库/槽位/导入导出；P2A 状态是同一存档内的附加 `p2a` 状态。P1 旧档自动补齐 P2A 初始状态。

这是**可玩纵切**：v2 schema/正式迁移与独立备份、完整信号账本、NPC 全量同规则模拟、30 年 soak 等仍未完成；S0–S7 实验存档基础设施证据保留在 `test-results/p2a-save-exp/`。P2A 可玩层证据在 `test-results/p2-playable/`。

---

## 2. 快速开始

环境：**Node.js ≥ 22.12**（本机实测 24.22.3；`@axe-core/playwright` 要求 ≥22.12）、**pnpm 11.28.5**（`package.json` 已声明 packageManager）。开发/构建均不依赖任何服务端或外网接口。

```bash
pnpm install
pnpm dev
# 打开 http://127.0.0.1:4173
```

构建与本地预览：

```bash
pnpm build          # tsc --noEmit && vite build → dist/
pnpm preview        # 根路径静态预览 http://127.0.0.1:4173
pnpm serve:dist     # 模拟 GitHub Pages 项目子路径 http://127.0.0.1:4174/dadao-changsheng/
```

GitHub Pages 子路径验证（在 `pnpm build`、`pnpm serve:dist` 已启动的情况下）：

```bash
node scripts/verify-subpath.mjs
# 本机验证时若使用系统 Chrome：
# PLAYWRIGHT_CHROMIUM_EXECUTABLE="C:\...\chrome.exe" 环境变量可指定可执行文件
```

### 测试

```bash
pnpm typecheck      # TypeScript 严格模式
pnpm test           # Vitest：内容/引擎/存档/进度/属性，共 58 项
pnpm test:e2e       # Playwright：创建、事件、破境、无灵根、存档、终局、六视口、axe，共 6 项
pnpm check          # typecheck + unit + build
pnpm check:all      # typecheck + unit + build + e2e
```

首次跑 E2E 需要浏览器二进制：

```bash
pnpm exec playwright install chromium        # 本地/CI 安装浏览器；Linux/CI 可加 --with-deps
# 或者使用系统 Chrome（本机验证方式）：
$env:PLAYWRIGHT_CHROMIUM_EXECUTABLE = "C:\Users\<你>\AppData\Local\Google\Chrome\Application\chrome.exe"
pnpm test:e2e
```

E2E 的 `playwright.config.ts` 会自动复用已运行的 dev server；若未启动，会自动执行 `vite`（端口 4173）。

> 本机环境没有 `git`、`gh`；本仓库的本地文件与 ZIP 已备好，Git 提交/建仓/推送由你后续执行。详见 [发布与 GitHub Pages 说明](./docs/03-发布与GitHub-Pages说明.md)。

---

## 3. 怎么玩（一分钟版）

1. 标题页“开始新一世”→ 四步创建：**身份**（名姓/年龄/风仪/性格）→ **身世**（出身/出生地）→ **命格**（标准三签或自由命格）→ **定命**（分自由属性并确认）。
2. 入世后从**洞府**进入；快捷“打坐 7 日”或“尘缘历练 7 日”最省事，完整操作见“修行”。
3. 修为到当前小境上限自动收功；去“修炼”点“推演破境”，看清成功率、灵力消耗、失败风险再确认。
4. **无灵根**不能打坐：请用“淬体”或“闭关”走体修；宗门弟子+无灵根会成为“外门杂役”，从凡人起步，法门为淬体诀。
5. 心魔会拖慢修炼、降低破境成功率；“澄心”“清心丹”“静养”可缓解。丹毒拖累丹药与破境，每日自然 −1。
6. 30 日及以上的修炼行动每 30 日一个检查点；修为满/闭关心魔≥60/重伤/走火入魔自动收功。长行动和待决策都会自动存档。
7. 事件选项显示实时检定概率（魅力/悟性/神识/体魄/心境/攻击/防御/五行抗性 + 气运 + 性格）。选择后弹出结果；待决策期间刷新页面会原样恢复。
8. 存档在“更多 → 存档管理”；导出/导入 JSON 可跨设备迁移。清站点数据/无痕模式会丢本地档，重要进度请定期导出。

游戏内“更多 → 帮助与版本”有更完整说明、快捷键与 P1 限制。

---

## 4. 界面截图（2026-12-26 一屏改版）

| 手机 · 洞府 390 | 手机 · 可点击舆图 390 | 手机 · 江湖 390 |
| --- | --- | --- |
| ![home 390](./docs/screenshots/home-390.png) | ![map 390](./docs/screenshots/map-390.png) | ![npcs 390](./docs/screenshots/npcs-390.png) |

| 手机 · 修行 390 | 手机 · 天下纪事 390 | 创建 · 命格 390 |
| --- | --- | --- |
| ![cultivation 390](./docs/screenshots/cultivation-390.png) | ![worldlog 390](./docs/screenshots/worldlog-390.png) | ![create fate](./docs/screenshots/create-fate-390.png) |

| 宽屏 · 洞府 1366 | 破境推演 390 | 手机横屏提示 |
| --- | --- | --- |
| ![home 1366](./docs/screenshots/home-1366.png) | ![breakthrough modal](./docs/screenshots/breakthrough-modal-390.png) | ![landscape gate](./docs/screenshots/home-landscape.png) |

其余改版后截图见 [docs/screenshots](./docs/screenshots)：`map-360.png`、`npc-detail-360.png`、`worldlog-360.png`、`saves-360.png`、`create-traits-390.png`、`create-attributes-390.png` 等。手机端固定一屏、不滚动，详情靠点击/翻页；横屏显示「请竖屏」提示；1920 宽屏含右侧人物与近事栏。部分旧版截图保留为历史记录（见 `docs/08`）。

---

## 5. 数据与逻辑分离 · 目录结构

```
dadao-changsheng/
├─ docs/
│  ├─ 00-策划案与技术架构-v0.3.md          # 当前需求与总体设计（v0.2 为旧版快照）
│  ├─ 01-P0-数值与契约冻结-v1.0.md          # P0 冻结包（P1 唯一实现依据）
│  ├─ 02-P1-验收报告.md                    # 测试结果、验收对照、已知限制
│  ├─ 03-发布与GitHub-Pages说明.md          # 后续自行发布/备份步骤
│  └─ screenshots/                          # 本地实测截图
├─ src/
│  ├─ content/                              # 静态定义与文本（无逻辑、无 DOM）
│  │  ├─ realms.ts / roots.ts / physiques.ts / traits.ts
│  │  ├─ appearances.ts / origins.ts / methods.ts / items.ts
│  │  ├─ events.ts / names.ts / fateWeights.ts / validate.ts
│  ├─ engine/                               # 纯 TS 规则内核（无 DOM / 无 IndexedDB / 无真实时钟）
│  │  ├─ core/ (rng, calendar, ids)
│  │  ├─ character/ (stats, conditions, creation)
│  │  ├─ cultivation/ (progress, actions, breakthrough)
│  │  ├─ events/events.ts
│  │  ├─ items/assets.ts
│  │  └─ world/ (newWorld, commands, history, ending, run)
│  ├─ app/                                  # 命令循环、IndexedDB、信封印章/校验、session store
│  │  ├─ session.ts
│  │  ├─ version.ts
│  │  └─ save/ (format, db, coordinator)
│  ├─ ui/                                   # React 页面与组件
│  │  ├─ App.tsx / pages/* / components/* / styles/*
│  └─ main.tsx
├─ tests/
│  ├─ unit/                                 # 58 项：内容、RNG/日历、行动、破境、事件、存档、进度、属性
│  └─ e2e/                                  # 6 项：真实 Chrome 端到端、六视口+横屏、axe
├─ scripts/ (serve-dist.mjs, verify-subpath.mjs, axe-extra.mjs)
├─ public/ (.nojekyll, favicon.svg)
├─ .github/workflows/ (deploy-pages.yml, release.yml)
├─ package.json / pnpm-lock.yaml / pnpm-workspace.yaml
├─ CHANGELOG.md / README.md / .gitignore
```

核心原则：`content` 只写定义/文案；`engine` 是纯函数与可序列化草稿状态；`app` 负责命令循环、自动存档与浏览器存储；`ui` 只展示与触发命令。时间只读取 `state.clock.absoluteDay`；随机数全部来自存档中的三条 RNG 流（事件/破境/杂项）；同种子 + 同命令 + 同决策可逐字节重放。

### 关键契约

- **存档信封**：`formatVersion=1`、`schemaVersion=1`、`contentVersion=p1-1.0.0`、`appVersion=0.1.0`、`meta`、`checksum:{algorithm,digest}`、`createdAt/updatedAt`、`world`。
- **校验**：规范化 JSON（键排序）→ SHA-256（无 WebCrypto 时回退 FNV-1a 并记录算法）；导入/读取校验格式、版本、结构、校验和；拒绝 `__proto__/constructor/prototype` 键；不执行任何文件内容；8MB 上限；不匹配 `contentVersion` 的存档拒绝并提示。
- **检查点**：每个动作最多 30 日一块；块末/动作结束/待决策自动写自动档；`currentAction` 存进度，刷新后自动从最后检查点续行；事件/突破结果未确认时先恢复弹窗。
- **存档槽**：自动 `auto_1..3` 轮换、手动 `manual_1..6`、快速 `quick_1`。覆盖/删除/读取切换在 UI 中二次确认；标题页“继续此世”读最新更新的一份。
- **数值冻结**：完整公式与表见 [P0 冻结包](./docs/01-P0-数值与契约冻结-v1.0.md)。所有数值修改请同步更新 `docs/01-...`、`src/content/*` 与测试。

---

## 6. 存档、隐私与离线

- **只存在当前浏览器**（IndexedDB `daodao_changsheng` / `saves`）。没有后端、账号、统计、广告、外部字体、外链图片；构建产物运行时零网络请求。
- 跨设备/跨浏览器/不同来源（localhost、Pages 域名、`file://`）**不会自动同步**；请用“导出/导入”JSON 迁移。
- 无痕模式、清站点数据、换浏览器配置会丢失本地存档；页内“更多 → 存档管理”有提示。
- 导入校验通过后写入你选的手动槽，不自动读取；读取后即成为当前命簿，自动档继续轮转保护新进度。
- 存档/导出文件绝不提交 Git；`.gitignore` 已排除 `dist/`、`release/`、`screenshots/`、`*.save.json`、`daodao-save-*.json`、`saves/`、`.env*` 等。

---

## 7. 测试与验收摘要（2026-12-23 本机）

| 项目 | 结果 |
|---|---|
| `tsc --noEmit` | 通过（严格模式，无 `any` 逃逸要求） |
| Vitest 单元/内容/存档/进度 | **58 / 58 通过**（5 个文件） |
| Playwright E2E（真实 Chrome） | **6 / 6 通过**（创建校验、事件刷新恢复、筑基前小境突破、无灵根/自由命格、存档全流程、终局/读档/新一世、七视口） |
| axe-core（wcag2a/aa/21a/21aa） | E2E 自动扫描标题、洞府、修炼；扩展本地扫描另覆盖创建四步、人物、行囊、更多、存档、帮助：均 **0 违规** |
| 七视口 + 横屏 | 360×800、390×844、430×932、768×1024、1366×768、1920×1080、844×390：无横向溢出；底导/侧栏/右栏断点正确；触控目标 ≥44px |
| 手机弹窗 | 360×800 全屏、高度不超视口、`.modal-body` 内部滚动、背景锁滚；Esc/焦点循环 |
| 子路径构建 | `dist/` 经 `scripts/serve-dist.mjs` 挂在 `/dadao-changsheng/`：标题/创建页正常，**0 失败请求 / 0 console error** |
| 长周期模拟 | 基准：凡人 1400 日→22 岁、炼气 2431 日→29 岁、筑基 5235 日→43 岁；种子化实际通关 凡人→筑基 可达（含失败/恢复），无灵根体修可达炼气；同种子重放 JSON 全等 |
| 构建 | `vite build` 通过；`dist/index.html`、`assets/*.js`/`*.css`、`favicon.svg`、`.nojekyll` |

详细对照、测试矩阵、偏差说明与遗留项见 [P1 验收报告](./docs/02-P1-验收报告.md)。

> 说明：自动 axe 断言在标题、洞府、修炼页；扩展本地扫描（`scripts/axe-extra.mjs`，2026-12-23）覆盖创建四步、人物、行囊、更多、存档、帮助，全部 0 违规。E2E 在本机使用系统 Chrome（通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE`），CI 使用 `playwright install chromium`。

---

## 8. 在线公测与后续发布

- **在线试玩：** https://mgnb666-git.github.io/dadao-changsheng/
- **源码仓库：** https://github.com/mgnb666-git/dadao-changsheng
- **部署方式：** GitHub Pages（Source: GitHub Actions）。`.github/workflows/deploy-pages.yml` 在推送到 `main` 时运行：`typecheck → unit → P2A integration → build → Playwright E2E → 上传 Pages artifact → 部署`。
- **2026-12-25 首轮部署：** `verify`、`e2e`、`deploy` 三个作业全部成功，站点已上线（公测预览版）。
- **2026-12-26 更名与改版：** 仓库/Pages 改为 `dadao-changsheng`（旧 `daodao-changsheng` 链接失效）；一屏不滚动 UI 与整屏可点击七域舆图已合并并重新部署。
- **使用指引：** 上传/反馈步骤与给试玩者的话术见 [docs/07-P2A-公测上传与反馈指引.md](./docs/07-P2A-公测上传与反馈指引.md)；发布/回滚/迁移说明见 [docs/03-发布与GitHub-Pages说明.md](./docs/03-发布与GitHub-Pages说明.md)。
- **注意：** `node_modules/`、`dist/`、`release/`、`test-results/`、`screenshots/`、玩家存档与密钥不随仓库上传；Pages 由 Actions 在云端重新构建。
- 本次上传与部署由用户授权、在用户 Edge 浏览器会话内完成；未使用/未保存任何 Token 或密码。

---

## 9. 已知限制

- P1 验收只覆盖 **凡人 → 炼气 → 筑基**；金丹及以上数据可运算但未调校/未验收（帮助页已注明 P1 范围；界面没有硬性境界上限提示）。不要用高境体验评价 P1 完整度。
- P1 的 8 个个人事件保留；P2A 公测版新增 7 区/16 子地点/8 路线、24 NPC、1v1 战斗与 4 类天下事件，但仍是可玩纵切：不含宗门/任务/功法/百艺/装备/道侣/轮回等，也不是 v0.2.5 全量 P2A 验收。
- 当前为 **P2A 公测预览版**：`CONTENT_VERSION=p2a-1.0.0`、`APP_VERSION=0.2.0`；存档 schema 仍为 **v1 + 附加 `world.p2a`**（正式 v2 迁移/备份尚未实现）。旧 P1 内容版本 `p1-1.0.0` 可读/可导入，读入后补齐 P2 状态，下一次保存写 P2A 内容版本；未知/更高版本会被清晰拒绝。
- 自动 axe 断言覆盖标题/洞府/修炼/舆图/江湖/纪事；`one-screen.spec.ts` 逐页/逐页签/详情/弹窗检查无上下滚动、无裁剪、无 <44px 触控目标；`responsive.spec.ts` 覆盖 360×640～1920×1080 七种竖屏/桌面视口与横屏旋转提示。E2E 使用系统 Chrome 131 本机验证；其它浏览器（Firefox/Safari）未在本次验证范围。
- 字体只使用系统字体栈（无外链加载）；不同系统字形略有差异。
- PWA 离线壳、云存档、导入旧版存档、装备/交易/炼丹属于后续阶段。
- 公测源码由用户授权上传 GitHub；Playwright 的 `webServer` 在 CI 自动启动 dev server；本机验证时复用了已启动的 Vite 服务。开发交接/内部状态文件（PROJECT_STATE 等）保留在本地，不随公测仓库上传。

---

## 10. 文档与变更

  - [P2A 一屏改版与七域舆图说明（2026-12-26）](./docs/08-P2A-一屏改版说明-2026-12-26.md) — 用户反馈、仓库更名、一屏 UI、地图、验证
  - [P2A「世界一角」公测预览版 v0.2.0 说明](./docs/06-P2A-可玩版说明-v1.0.md) — 当前可玩范围、上手路线、边界与证据
- [P2A 公测上传与反馈指引](./docs/07-P2A-公测上传与反馈指引.md) — 上传 GitHub / Pages / 给试玩者的说明与反馈清单
- [P2A-0 内容数据冻结候选稿](./docs/05-P2A-0-内容数据冻结-v1.0.md) — 从 v0.2.5 提取的内容/契约候选；实际落地以 docs/06 为准
- [v0.3 策划案与技术架构](./docs/00-策划案与技术架构-v0.3.md) — 需求与总体设计
- [P0 数值与契约冻结包 v1.0](./docs/01-P0-数值与契约冻结-v1.0.md) — P1 基础数值依据
- [P1 验收报告](./docs/02-P1-验收报告.md) — P1 对照、测试、偏差、遗留
- [发布与 GitHub Pages 说明](./docs/03-发布与GitHub-Pages说明.md) — 通用发布手册（最新步骤见 docs/07）
- [P2A「世界一角」开发方案 v0.2.5](./docs/04-P2A-开发方案-v0.2.5.md) — 历史方案基线；P2A 可玩纵切据此落地，完整正式门禁尚未完成
- [P2A 修订摘要（v0.1→…→v0.2.5）](./docs/04-P2A-v0.2-修订摘要.md) — 逐项修改前后对照与交叉一致性检查
- [P2A 开发方案 v0.2.4](./docs/04-P2A-开发方案-v0.2.4.md) — 历史稿（第六轮 R1 未通过；R2a 通过并冻结；R2b/R3 冻结）
- [P2A 开发方案 v0.2.3](./docs/04-P2A-开发方案-v0.2.3.md) — 历史稿（第五轮审查未通过；保留对照）
- [P2A 开发方案 v0.2.2](./docs/04-P2A-开发方案-v0.2.2.md) — 历史稿（第四轮审查未通过；保留对照）
- [P2A 开发方案 v0.2.1](./docs/04-P2A-开发方案-v0.2.1.md) — 历史稿（第三轮审查未通过；保留对照）
- [P2A 开发方案 v0.2](./docs/04-P2A-开发方案-v0.2.md) — 历史稿（复审未通过；保留对照）
- [P2A 开发方案 v0.1](./docs/04-P2A-开发方案-v0.1.md) — 历史稿（未获批准；保留对照，不删除）
- [CHANGELOG](./CHANGELOG.md) — v0.1.0 变更

**许可**：项目当前未声明开源许可证；在明确许可证之前保留所有权利。若你要公开仓库，请先自行选择并添加 LICENSE。

---

*感谢你把这一世写进此间。愿你走得远，也走得自在。*
