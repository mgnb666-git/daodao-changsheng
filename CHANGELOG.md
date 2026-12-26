# Changelog

所有重要变更都记在这里。版本号遵循语义化思路；P1 阶段先以 `0.x` 标注。

## [2026-12-26] 公测 UI 改版：固定一屏不滚动 + 可点击玄洲七域舆图（APP_VERSION 0.2.0）

> 用户手机试玩反馈后的改版；不改变引擎、内容数据、存档格式与版本号。详见 [docs/08-P2A-一屏改版说明-2026-12-26.md](./docs/08-P2A-一屏改版说明-2026-12-26.md)。

- **仓库更名**：`mgnb666-git/daodao-changsheng` → **`mgnb666-git/dadao-changsheng`**；新 Pages 地址 https://mgnb666-git.github.io/dadao-changsheng/ （旧链接失效）。
- **一屏 shell**：固定 100dvh、页面与弹窗均不滚动；顶栏压缩为日期·地点一行；隐藏大标题/长导语/重复日期；帮助/版本/关于改点击页签或模态；横屏手机只显示竖屏提示。
- **所有页面改 deck**：洞府 HUD + 快捷行动 + 记事模态分页；修行四页签（修炼/破境/丹药/状态）与分页破境弹窗；人物四页签 + 身份分页；行囊两页签；存档四页签 + 逐槽翻页（导入后定位目标槽）；帮助四页签；更多四卡 + 关于模态；创建向导四步内子页签 + 自由命格两页 + 下一步自动定位缺项；终页终章/行迹两页签 + 行迹翻页。
- **整屏可点击地图**：新增 `P2WorldMap`（七域 SVG + 16 子地点 + 8 路线 + 当前位置/人物/事件标记），MapPage 重写为地图 + 地点详情面板（行动/风物/行路）；点地点看详情、同域步行、端点路线出行、探索；保留真实耗时/端点规则与核心 testid。
- **江湖/纪事**：NPC 一屏一人卡（区域页签 + 翻页）→ 点开详情三页签（互动/人物/关系）；天下纪事三页签（天下事/纪事/已过）、事件先详情再决断、纪事 4×2 筛选 + 每页 3 条。
- **测试**：新增 `tests/e2e/one-screen.spec.ts`（360×640 全部页面/页签/详情/弹窗：无滚动、无裁剪、≥44px）；重写 responsive 无滚动/旋转门/44px/axe；按新交互更新 core-flow、p2-playable、p2-release、helpers；默认 E2E 与 typecheck/unit/P2A integration 回归、Pages 重新部署验证。
- **不再使用**：旧长页面纵向滚动、手机弹窗内部滚动、事件/纪事整列平铺。

## [0.2.0] — 2026-12-25 · P2A「世界一角」公测预览版（默认开启）

> 应用版本 `0.2.0` · 内容版本 `p2a-1.0.0` · 存档 schema v1 + 附加 `world.p2a`（正式 v2 迁移/备份待后续）。  
> 公测上传与反馈：[docs/07-P2A-公测上传与反馈指引.md](./docs/07-P2A-公测上传与反馈指引.md)。

- **用户授权**：S0–S7 完成后，用户全权授权继续并要求「只要看到 p2 能游玩版本」。在既有 P1 之上交付并默认开启 **P2A 可玩纵向切片**。
- **引擎/内容**：`src/content/p2a.ts`（7 区/16 子地点/8 显式路线、24 NPC、5 敌人模板、2 路径技能、初始关系与 Bond）；`src/engine/p2a/*`（状态/关系/RNG/编年史、日 tick 与 NPC 自主活动/移动/往来、4 类世界事件导演、1v1 回合战斗、探索 1/3 日掉落/衰减/遭遇、交谈/赠礼/切磋/拜师/请教、`executePlayableCommand`）。
- **接入**：`WorldState.p2a?` 附加层、`Command | P2ACommand`、`Character.currentQiMult?`；当前区域灵气接入 P1 修炼倍率（出生地初始与 P1 相同）；P1 命令仍走未改动的 `executeCommand`，随后按实际经过天数推进 P2A；P1 行为/三条 RNG/既有测试保持。
- **UI**：底导五项 **洞府/修行/天下/江湖/更多**；新增 `MapPage`、`NpcPage`、`WorldLogPage`、`CombatModal`、`P2HomeStrip`；更新 Home/App/GameShell/Help/More 与样式；P1 页面、导航入口、slot 数量与 Alt+1..5 保留。
- **存档**：沿用 P1 主库/10 槽/导入导出/校验；P2A 状态以 `world.p2a` 随存档保存；旧 P1 档加载时自动补齐 P2A 初始状态。**未切 v2 schema/正式迁移/备份**（S0–S7 实验基础设施仍在，默认关闭）。
- **测试/证据**：新增 `tests/unit/p2a-playable.test.ts`（9 tests）与 `tests/e2e/p2-playable.spec.ts`（2 真实 Chrome 闭环）；完整 P1/S0–S7/P2A/响应式/axe 回归通过；实验 S7 E2E 通过；证据 `test-results/p2-playable/`，S0–S7 证据保留。
- **边界**：可玩纵切，不是 v0.2.5 全量门禁；未实现 v2 schema/迁移/备份、dedupeLedger/信号/`BreakthroughRun` 全量权威、30 年 NPC soak、势力经济/复杂 traveling/P2B 等。说明：[docs/06-P2A-可玩版说明-v1.0.md](./docs/06-P2A-可玩版说明-v1.0.md)。

## [Unreleased] — 2026-12-24 · P2A「世界一角」方案 v0.2.5（方案修订完成，等待用户独立审核；未开始）

- **用户确认**：2026-12-24 完成 P1 人工试玩并确认 P1「核心修炼卷」验收通过。
- **P2A v0.1 独立审查**：用户审查后未批准 v0.1，提出七项必须修改（统一 NPC 突破/强者突破时间线、ActiveCombat/Character 数据所有权、快速战斗复用真实回合模拟器、固定优先级日 tick/同日排序/重入限制、Region→Sublocation→Route 三层拓扑与显式端点、迁移写入前 CAS 复核/逐槽/回滚/备份恢复、先地图最小原语再 NPC）与三项建议（不强制每名 NPC 30 年内有显著变化、领域信号统一传播、七区分层内容深度）；C1–C8 初步决策：C1–C6 确认，**C7 不引入 ESLint**，**C8 懒迁移+独立备份并须加并发保护与恢复测试**。
- **新增文档（v0.2，历史稿）**：`docs/04-P2A-开发方案-v0.2.md`：完整 v0.2（`BreakthroughRun` 唯一时间线、`DomainSignal`、无 HP/QI 副本的 `ActiveCombat`、唯一 CombatEngine + headless 复用、固定优先级日 tick、三层地图/显式端点 Route、迁移 CAS/备份恢复矩阵、P2A-0～8 阶段、更新后的测试与验收）及逐项修改前后对照。
- **P2A v0.2 独立复审（未通过）**：用户复审 v0.2 后要求修订为 v0.2.1，六项必改：① CAS 空槽（`expectedExisting`/`expectedAbsent`、空槽同事务确认后新增、抢先写入 `SLOT_CHANGED`）；② 事务内 checksum 与异步 `crypto.subtle` 冲突（事务外 await 校验/迁移/封印，事务内仅同步 canonical snapshot 等值 → put/add）；③ 战斗 RNG 中断恢复（`ActiveCombat.rng/drawCount` 可序列化，每回合存档，刷新前后一致）；④ DomainSignal 持久幂等凭据（`signalReceipts`、按订阅者判重、效果/凭据/outbox 同提交、上限/清理/sourceKey 兜底）；⑤ 独立 `cancelGuard{runId}`、不改 P1 `cancelAction`；⑥ NPC P0 day-start 寿元检查 + BreakthroughRun 外部死亡中断（interrupted 无骰/无 outcome、清锁、投影收束）。
- **新增文档（v0.2.1，历史稿）**：`docs/04-P2A-开发方案-v0.2.1.md` + 修订摘要追加 v0.2→v0.2.1 逐项前后对照与交叉一致性检查。
- **第三轮独立审查 v0.2.1（未通过：两阻断 + 一边界）**：总体架构认可、四项基本通过；仍要求 R1 T3 读回精确一致性（必须 `valid && canonicalJson(readBack)===canonicalJson(nextEnvelope)`；合法但不同→并发冲突不覆盖/不返回旧 next；损坏仅新短事务确认 current===next 后恢复/删除；内存不分歧）、R2 永久幂等凭据（独立 `signalTombstones`，receipt 清理/记忆裁剪/传闻过期/目标调整/投影归档后旧信号不重复；同 key 不同 payload 拒绝诊断；增长有界不删除旧凭据）、R3 明确 P0 寿元排除 `isTransient` 临时战斗 Character。
- **新增文档（v0.2.2，历史稿）**：`docs/04-P2A-开发方案-v0.2.2.md` + 修订摘要追加 `## S` v0.2.1→v0.2.2 逐项对照。
- **第四轮独立审查 v0.2.2（暂不批准）**：总体架构认可；R1 仍有 T3 异步校验期间跨标签页并发窗口；R2a 指纹 SHA-256/FNV 回退跨环境一致性未定义；R2b tombstone 硬上限下必需信号原子性与 16k/20k 体积预算未解决；R3 需补 transient 死亡信号边界（寿元筛选通过）。
- **新增文档（v0.2.3，历史稿）**：`docs/04-P2A-开发方案-v0.2.3.md` + 修订摘要追加 `## T` v0.2.2→v0.2.3 逐项对照。
- **第五轮独立审查 v0.2.3（暂不批准）**：总体架构认可；R1 activeSlotId 与自动存档目标锁协议歧义（命令按 active 取锁，自动档可能写其他 auto 槽，目标未持锁）；R2a canonical JSON 规范不够严格；**R2b、R3 通过并冻结**。
- **新增文档（v0.2.4，历史稿）**：`docs/04-P2A-开发方案-v0.2.4.md` + 修订摘要追加 `## U` v0.2.3→v0.2.4 逐项对照。
- **第六轮独立审查 v0.2.4（暂不批准）**：R1 尚未通过——多标签页时间线分叉风险（候选级观察门禁允许跳过变化候选、换另一个 auto 槽继续；非候选/非目标 auto 变化未被发现）；R2a 方案层面已通过并冻结；R2b、R3 保持冻结；P2A-0 尚未获得批准。
- **新增文档（当前方案）**：`docs/04-P2A-开发方案-v0.2.5.md` + 更新 `docs/04-P2A-v0.2-修订摘要.md`（追加 `## V` v0.2.4→v0.2.5 逐项前后对照与交叉一致性检查）；`v0.1`/`v0.2`/`v0.2.1`/`v0.2.2`/`v0.2.3`/`v0.2.4` 保留历史稿；README/PROJECT_STATE/P1 报告/v0.3 注记同步。
- **v0.2.5 修订（仅 R1；R2a/R2b/R3 冻结未改）**：**彻底删除** v0.2.4 的 `observedAutoRevisions` 候选级观察、候选变化跳过/重选与 `AUTO_TARGET_CHANGED`。新增**完整 auto revision 基线**（`auto_1..3` 全部；`absent/valid/invalid/unreadable`；按现有 SaveEnvelope 字段与 P1 `canonicalJson` + 信封 SHA-256 派生 `revisionDigest`/token；`loadedRevision` 单独维护；不新增持久字段）。**取得完整 W lease 后、任何 draft/命令/写之前**：active fence + 全量 auto 基线门禁；**任一外部 auto 槽变化（候选/非候选/目标/非目标/空槽/删除/覆盖/损坏；active 未变也同）→ `SESSION_STALE`，不得跳过/重选**；stale 失败原子性、粘滞、UI 重读；pending/战斗/继续/autosave/显式保存不得绕过。**自身 T2/T3/T4 成功并提交后才更新目标 auto 槽基线、其余保持；失败/超时/异常/T3 回滚/未提交/锁失败均不推进基线**；多检查点分别更新；显式保存不改 auto 基线；刷新/重载/新建/载入/迁移/导入/恢复后重建完整基线；W 必要扩展（显式保存、载入/迁移/导入恢复接管含全部 auto）；新增 `AUTO_TARGET_UNAVAILABLE`；invalid/unreadable 不隐式覆盖；**A–E 测试矩阵（含 B1/B2/B3、D1/D2、E）** 与旧候选跳过测试替换（§6.4.0 H/§6.4.3/§6.5/§8.7/§8.10 第 10 条）。**R2a（RFC 8785 JCS/向量/纯 JS SHA-256/Base64URL）、R2b（容量/回滚/预算）、R3（transient 死亡信号边界）全部保持冻结未改。**
- **状态**：仅方案文档修订；**v0.2.4 第六轮审查 R1 尚未通过；v0.2.5 方案修订完成（R1 已修订、尚未获得独立审核通过），等待用户独立审核；P2A-0 未获批准、未开始，P2A 尚未批准**；未进入 P2A-0/P2A-1、未创建 P1/P2A fixtures、未写 P2A 业务代码、未改 `src/`/`tests/`、未进入 P2B；D10 仍有效（无 GitHub/授权/Token/推送/部署操作）；未重新生成 ZIP/构建产物。C1–C8 已确认，版本规划仍为 `SCHEMA_VERSION=2`、`CONTENT_VERSION=p2a-1.0.0`、`APP_VERSION=0.2.0`（未实现）。

## [0.1.0] — 2026-12-23 · P1「核心修炼卷」

**状态：本地开发验证版；D10 约束下未建仓、未推送、未发布。**

### Added

- **P0 冻结包**：`docs/01-P0-数值与契约冻结-v1.0.md`（数值、内容、公式、事件、行动、存档、UI/测试/发布契约），以及策划案 v0.3 存档。
- **角色创建**：四步向导；9 出身、9 灵根类型、5 档品质、9 体质、12 性格选 2、7 风仪、年龄 18–45；标准 3 命签 + 重求；自由命格；自由属性分配；完整命途预览/校验/背景；无灵根变体（外门杂役/魔道弃徒/残忆凡身）。
- **纯 TS 规则内核**：360 日太虚历；15 境 63 小境；修为公式与日取整；灵根/品质/法门/悟性/地域/状态乘区；体质、性格、出身、风仪全部来源；生命/灵力/攻击/防御/抗性与心魔/因果/丹毒/负面状态；寿元。
- **行动系统**：打坐、闭关、淬体、澄心、调息静养、尘缘历练、服丹、破境、停止行动；7 日与 1 日短行动、30 日检查点、自动收功、资源校验、自动存档；行动内事件打断/恢复。
- **破境**：小境 85%；大境基础率表；悟性/根骨/心境/气运/法门/体质/性格/心魔/伤势/丹毒修正；可选的筑基丹与强行冲关；成功成长包；小境/大境失败分档、走火入魔、寿元亏空、身死；破境结果待确认。
- **事件**：8 个数据驱动事件（含属性检定、条件、冷却、一次性、因果权重、伤害减免、丹药/物品/条件/永久体魄/修为/心魔/因果效果）；事件选择/结果/存档恢复。
- **存档**：IndexedDB 自动 3 档轮换 + 手动 6 槽 + 快速档；保存、读取、覆盖确认、删除确认、导出、导入、预览、SHA-256 校验、版本/结构校验、大小与危险键限制、待决策/行动检查点恢复；标题页继续/读取存档/返回标题。
- **移动优先界面**：深墨金朱古典视觉；洞府、修炼、人物属性、行囊、存档管理、更多、帮助、创建流程、终局页；底部导航/侧栏/右栏断点；14 个页面状态；toast、确认对话框、focus trap、Esc、Alt+1…5。
- **发布资产**：`README.md`、`.github/workflows/deploy-pages.yml`、`.github/workflows/release.yml`、本地 `scripts/serve-dist.mjs`、`scripts/verify-subpath.mjs`、`scripts/axe-extra.mjs`、`public/.nojekyll`。
- **测试**：58 项 Vitest（内容校验、RNG/日历、行动/破境/事件、属性/丹药/状态、存档格式与 IndexedDB、基准节奏与整段通关/无灵根路线/确定性重放）；6 项 Playwright E2E（真实 Chrome：创建校验、事件刷新恢复、小境突破、无灵根自由命格、存档导出导入与读取回滚、终局/读档/返回标题/新一世、七视口+横屏、触控目标、弹窗内部滚动、axe 扫描）。
- **文档**：`docs/02-P1-验收报告.md`、`docs/03-发布与GitHub-Pages说明.md`、`docs/screenshots/`。

### Changed / fixed during verification

- 交接维护（2026-12-24）：补回 `package.json` 的 `dependencies`/`devDependencies` 清单（与已安装的 `pnpm-lock.yaml`/`node_modules` 对齐），并将 Node engines 调整为 ≥22.12（匹配 `@axe-core/playwright` 要求）；`pnpm install --frozen-lockfile --offline` 已复核通过。同步校对 README/文档与代码现状，新增 `PROJECT_STATE.md`。
- TypeScript 7 平台二进制缺失 → 固定使用稳定版 TypeScript 5.9.3。
- pnpm 链接布局在当前 Node/Windows 环境解析失败 → `pnpm-workspace.yaml` 设置为 `nodeLinker: hoisted`。
- axe：修正顶部品牌链接可访问名，保证可见文本包含在名称中；等待页面/弹窗入场动画结束后再测对比度。
- 触控：移动端顶部快捷链接与属性加减按钮统一 ≥44×44px。
- 弹窗打开与导航时清理旧 toast，避免遮挡选择与标题；弹窗 z-index 高于 toast。
- 详情页/创建页法门与品质改为中文显示（黄品等），不再泄露内部 ID。
- 构建移除无效动态导入警告；`vite build` 干净退出。

### Known limitations

- P1 只验收凡人 → 炼气 → 筑基；更高境界数据按统一规则准备好但未调校/未验收。
- 不含地图/NPC/战斗/功法学习/宗门/任务/秘境/道侣/轮回/PWA。
- 存档 `contentVersion` 需严格一致；P1 仅有 v1 校验框架，不含旧版迁移器（更高/更低版本会明确拒绝）。
- axe 自动断言覆盖标题/洞府/修炼页；扩展本地扫描另覆盖创建四步、人物、行囊、更多、存档、帮助（10 个状态均 0 违规），终页与弹窗内部状态为人工检查。
- 本机 E2E 用系统 Chrome；Firefox/Safari 未验证。浏览器本地存储清空即丢档，需导出备份。
- 未创建远程仓库/未推送/未部署（D10）；无线上 URL 可验证。

### Docs / decisions

- 采纳 P0 冻结包全部数值与契约；D1–D9 推荐默认；D10：本地开发验证、保留工作流/README/发布说明，GitHub 授权与发布由用户后续完成。
- 与 v0.3 初版探索公式不一致处，一律以 P0 冻结包为准（详见 `docs/01-...`）。
