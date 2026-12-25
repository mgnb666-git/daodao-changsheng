import { APP_VERSION, CONTENT_VERSION, FORMAT_VERSION, SCHEMA_VERSION } from '../../app/version';
import { Collapsible, Icon, PageHead } from '../components/common';

export function HelpPage() {
  return (
    <div className="page help-page">
      <PageHead
        eyebrow="帮助 · 玄洲行路引"
        title="初入此道，须知几事"
        lead="这一卷讲 P1 与 P2A「世界一角」可玩切片真正生效的内容。未完成的系统不会在这里冒充可玩。"
      />

      <div className="help-grid">
        <div className="help-main">
          <section className="card help-card">
            <Collapsible summary="零、P2A 世界一角 · 可玩切片怎么玩" open>
              <ul className="help-list">
                <li><strong>天下 → 舆图：</strong>底导新增“天下”。区域由 7 域、16 个子地点与 8 条跨区域路线组成。同区域子地点步行固定 1 日；跨区域必须先到路线端点，再走路线（3–7 日）。每次出发都会真实消耗时日并推进世界。</li>
                <li><strong>探索与机缘：</strong>在舆图“近处看看（1 日）”或“深入探查（3 日）”，可能得到碎灵石、丹药、线索或遭遇战；同一地点反复搜刮会衰减。古修洞府、灵矿谷风波、天骄破境等天下事会在“天下纪事”出现，部分选项需亲至其地。</li>
                <li><strong>江湖 → 众生：</strong>24 名 NPC 会按自己的目标活动、移动与往来。同区域可交谈（3 日冷却）、赠礼 60 灵石（7 日冷却）、切磋（7 日冷却）、拜师（陆守拙 / 云鹤真人）与请教（拜师后，7 日冷却）。关系四轴与记忆会在人物卡中留下痕迹。</li>
                <li><strong>战斗：</strong>普攻、两条路径技能、守势、回春丹、观察、逃跑；与 NPC 切磋为点到为止，野外遭遇战败会重伤并遗失少许灵石（不会直接死亡）。战斗回合不推进世界时间；中途刷新页面会从存档恢复当前战斗。</li>
                <li><strong>世界在走：</strong>你打坐、闭关、赶路、探索或社交时，NPC 的计划、地点与天下事件随日推进；闭关期间的世界变化会进入天下纪事，不会强制打断你的长行动。</li>
                <li><strong>存档：</strong>P2A 可玩层沿用当前本地存档槽位与导出/导入；P2A 状态保存在存档内，P1 旧档读取时会自动补齐 P2A 初始状态。P2A 专用 v2 schema 迁移/独立备份仍作为后续硬化项，不在本次可玩切片内。</li>
                <li><strong>范围：</strong>P2A 可玩切片含 7 区/16 子地点/8 路线、24 NPC、四类天下事件、5 类敌人、1v1 战斗与三张新页面；不含宗门任务、商店/拍卖、装备/炼丹、道侣、P2B 其余六域。</li>
              </ul>
            </Collapsible>

            <Collapsible summary="一、从入世到第一次破境">
              <ol className="help-steps">
                <li>
                  <strong>入世。</strong> 在标题页“开始新一世”，依次选择身份与性格、身世、命格，再分配 10–12 点自由属性（18 岁为 10 点；满 28/38 岁各 +1 点与 100 碎灵石）。
                </li>
                <li>
                  <strong>积累修为。</strong> 在“修炼”页或洞府快捷操作中打坐、闭关、淬体；无灵根者不能打坐，应使用“淬体”或“闭关”，走体修路线。
                </li>
                <li>
                  <strong>修为圆满。</strong> 修为达到当前小境需求后自动收功。此时不能继续积累，也不会自动替你破境。
                </li>
                <li>
                  <strong>推演破境。</strong> 打开“推演破境”，查看基础率、各属性修正、心魔/伤势/丹毒惩罚、灵力消耗与失败风险，再决定是否尝试。
                </li>
                <li>
                  <strong>凡人 → 炼气 → 筑基。</strong> 每个大境都有 3 或 4 个小境（凡人三境、炼气九层、筑基四境）。突破大境需要先走到当前大境最后一个小境，并耗时 3 日。
                </li>
              </ol>
            </Collapsible>

            <Collapsible summary="二、修为、状态与行动规则">
              <h3>修为</h3>
              <p>
                引气路径：每日基础 × 地域灵气 × 灵根效率 × 法门倍率 × 悟性修正 × 体质/性格 × 状态。体修路径：每日基础 × 0.85 ×（1
                + 体魄修正 + 根骨修正）× 体修法门 × 性格 × 状态。
              </p>
              <h3>状态</h3>
              <p>
                心魔分六档（0–19 / 20–39 / 40–59 / 60–79 / 80–99 / 100），影响修炼速度与破境率；心魔 100 时不可破境。心魔来源记录在人物页，可通过“澄心”、清心丹与成功守心降低。
              </p>
              <p>
                伤势与负面状态：轻伤、重伤、经脉受损、走火入魔。它们会降低修炼效率与破境率；走火入魔期间无法尝试突破。可通过静养、回春丹恢复。丹毒会削弱丹药效果与破境率，每日自然 −1。因果 −100..+100，会改变遇到善缘/业缘事件的权重，并受“仁厚/重情”等性格放大。
              </p>
              <h3>行动与检查点</h3>
              <p>
                长行动按 30 日分块，每块结束与行动结束都会自动存档。修为圆满、闭关时心魔达到 60、出现重伤/经脉受损/走火入魔等会自动收功；7 日以内行动不会触发随机事件，30 日及以上修炼行动在块末有概率遇事，“尘缘历练”则必定遇事。
              </p>
            </Collapsible>

            <Collapsible summary="三、事件与属性到底怎么用">
              <p>事件不是纯文字。每个事件选项的检定会读取真实属性：</p>
              <ul className="help-list">
                <li>魅力：行商攀谈、向药农求药。</li>
                <li>悟性 / 神识：参悟古碑、拓印残文、学采药、探查洞府禁制。</li>
                <li>体魄 / 五行抗性：寒潭采灵草、地火淬体。</li>
                <li>攻击 / 防御：山野妖兽迎战与固守；防御还用于所有事件伤害减免。</li>
                <li>心境：心魔低语时守心；心魔档位还持续影响修炼与破境。</li>
                <li>气运：对每个事件检定提供小加成；因果会偏向善缘或业缘事件的抽取权重。</li>
              </ul>
              <p>
                事件检定 = 基础 +（属性 − 难度）× 系数 +（气运 − 10）× 0.25 + 性格事件检定加成，限制在 5%–95%。检定失败才会按选项承受对应后果；可在选项上看到当前估算概率。
              </p>
              <p>
                破境失败分严重程度：小境失败只损失修为、小概率轻伤或心魔；大境失败按“强行冲关 / 心魔≥60 / 差距≥25 / 筑基丹”计算严重度档位，可能修为倒退、重伤、经脉受损、寿元亏空、心魔增长、走火入魔，最高档有 10% 概率身死。
              </p>
            </Collapsible>

            <Collapsible summary="四、存档：本地、备份与导入">
              <ul className="help-list">
                <li>自动存档 3 份轮换；手动 6 槽；快速 1 档。每次检查点、行动结束、事件选择后都会写入自动档；手动槽会保留到被覆盖或删除。</li>
                <li>标题页“继续此世”读取最新一份存档；在存档管理可以读取任意槽位。刷新页面后可从标题页继续；若直接刷新在游戏页地址，会自动读取最新存档。</li>
                <li>导出得到完整 JSON 文件，包含世界状态、摘要和 SHA-256 校验和。导入时校验格式版本、内容版本、校验和与结构；校验不通过会拒绝，不会执行文件内容。</li>
                <li>存档只保存在当前浏览器的 IndexedDB 中，不自动跨浏览器、跨来源、跨设备同步。清站点数据、无痕模式、换设备前请导出备份。</li>
                <li>挂起的事件选择/结果、突破结果、进行中的行动与检查点都会写入存档；读取后会恢复并继续。</li>
              </ul>
            </Collapsible>

            <Collapsible summary="五、界面、键盘与屏幕">
              <ul className="help-list">
                <li>手机为单列，底部导航（洞府 / 修行 / 更多）固定并适配安全区；≥1024px 显示左侧栏；≥1440px 另显示右侧人物与近事。</li>
                <li>触控目标至少 44px；弹窗在手机上接近全屏，内容内部滚动；不依赖鼠标悬停。</li>
                <li>桌面快捷键：Alt+1 洞府，Alt+2 人物属性，Alt+3 修炼，Alt+4 行囊，Alt+5 更多。Tab/Shift+Tab 在弹窗内循环；Esc 关闭可关闭的对话框。</li>
                <li>长文本（身世背景、事件、帮助）可折叠或内部滚动；所有操作都有按钮或键盘入口。</li>
              </ul>
            </Collapsible>

            <Collapsible summary="六、P1 / P2A 范围与已知限制">
              <ul className="help-list">
                <li>P1 是“核心修炼卷”，验收范围为凡人→炼气→筑基。P2A 可玩切片在 P1 修炼、事件与存档之上叠加世界一角；金丹及以上数据仍按统一规则备好，但未作完整调校或验收。</li>
                <li>P2A 已提供舆图/探索/旅行、24 名 NPC、关系四轴与 Bond、1v1 回合战斗、四类天下事件与三张新页面。仍未包含功法学习与槽位、宗门任务、商店/拍卖、装备/炼丹、道侣、P2B 其余六域、PWA 离线壳；未实现入口不进入导航。</li>
                <li>P2A 当前为可玩纵切：NPC 与事件为轻量自主模拟，存档沿用 v1 信封内嵌 P2A 状态；v2 schema、独立备份与正式迁移链尚未启用（S0–S7 实验存档基础设施仍独立保留）。</li>
                <li>无云存档、无账号、无联网；D10 约束下 GitHub 仓库/Pages 尚未上线，仓库中保留工作流与发布说明。</li>
                <li>字体使用系统字体栈（不加载外链字体/图片/统计脚本）；不同系统的中文字体观感可能略有差异。</li>
              </ul>
            </Collapsible>
          </section>
        </div>

        <aside className="help-side">
          <section className="card help-version">
            <p className="kicker">版本信息</p>
            <h2 className="aside-title">P2A · 世界一角 · 可玩切片</h2>
            <div className="aside-rule" aria-hidden="true" />
            <dl className="preview-grid preview-grid--one">
              <div>
                <dt>游戏版本</dt>
                <dd>v{APP_VERSION}</dd>
              </div>
              <div>
                <dt>内容版本</dt>
                <dd>{CONTENT_VERSION}</dd>
              </div>
              <div>
                <dt>存档结构</dt>
                <dd>schema v{SCHEMA_VERSION} · format v{FORMAT_VERSION}</dd>
              </div>
              <div>
                <dt>运行方式</dt>
                <dd>纯静态前端 · 浏览器本地运行</dd>
              </div>
              <div>
                <dt>发布状态</dt>
                <dd>P2A 公测预览版 · 本地离线运行</dd>
              </div>
            </dl>
            <p className="field-hint">
              <Icon name="eye" size={14} /> P1 基础数值沿用 docs/01-P0；P2A 可玩层说明与边界以 docs/06-P2A-可玩版说明-v1.0.md 为准。
            </p>
          </section>

          <section className="card help-shortcuts">
            <p className="kicker">快捷键</p>
            <ul className="shortcut-list">
              <li><kbd>Alt</kbd> + <kbd>1</kbd><span>洞府</span></li>
              <li><kbd>Alt</kbd> + <kbd>2</kbd><span>人物属性</span></li>
              <li><kbd>Alt</kbd> + <kbd>3</kbd><span>修炼</span></li>
              <li><kbd>Alt</kbd> + <kbd>4</kbd><span>行囊</span></li>
              <li><kbd>Alt</kbd> + <kbd>5</kbd><span>更多</span></li>
              <li><kbd>Alt</kbd> + <kbd>6</kbd><span>舆图</span></li>
              <li><kbd>Alt</kbd> + <kbd>7</kbd><span>众生</span></li>
              <li><kbd>Alt</kbd> + <kbd>8</kbd><span>天下纪事</span></li>
              <li><kbd>Esc</kbd><span>关闭对话框</span></li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
