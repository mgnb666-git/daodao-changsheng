import { APP_VERSION, CONTENT_VERSION, FORMAT_VERSION, SCHEMA_VERSION } from '../../app/version';
import { Icon, PageHead, ScreenTabs } from '../components/common';

const P2A_TIPS = [
  ['天下 · 舆图', '七域、十六个子地点、八条跨域路线。点地点或路线查看行程；同域步行 1 日，跨域须到路线端点再出发（3–7 日）。近处看看 1 日，深入探查 3 日。'],
  ['江湖 · 众生', '二十四位人物各有自己的日子。同域可交谈、赠礼、切磋、拜师与请教；人在他乡要先赶路。每次往来都会消耗真实时日。'],
  ['天下纪事', '古修洞府、强者突破、名人陨落、势力冲突会随时间发生。点开事件读详情并抉择；有些事必须亲到其地才能参与，错过的时间不会回来。'],
  ['1v1 战斗', '普攻、技能、守势、回春丹、观察与逃跑。切磋点到为止，野外战败会重伤并损失少许灵石；战斗回合不推进世界时间，刷新后会从存档恢复。'],
  ['本切片范围', '当前可玩七域、二十四人、五类敌人、四类天下事件。不含宗门任务、商店拍卖、装备炼丹、道侣与其余六域；未开放的系统不会冒充可玩。'],
];

const BASICS_TIPS = [
  ['入世', '标题页「开始新一世」：选择名姓风仪与两种性格、出身与出生地、命签或自由命格，再分配 10–12 点自由属性。'],
  ['修炼', '在「修行」页打坐、闭关、淬体、澄心、调息、历练，或服丹、破境。无灵根者走淬体/闭关的体修路线。'],
  ['圆满与破境', '修为达到当前小境需求后自动收功；不会自动破境。打开「推演破境」查看基础率、属性修正与失败风险，再决定是否闯关。'],
  ['状态', '心魔影响修炼与破境；伤势、经脉受损、走火入魔、丹毒会带来实际惩罚。澄心、静养、回春丹与清心丹可缓解；因果会改变事件取向。'],
  ['检定', '事件选项读取真实属性：魅力用于攀谈，悟性/神识用于参悟，体魄/抗性用于采药淬体，心境用于守心，气运给小幅加成。选项上会显示估算概率。'],
  ['寿元', '时间从不倒流。每次行动、赶路、探索、社交都推进日子；寿元耗尽即终。当前主玩凡人 → 炼气 → 筑基，金丹以上数据备而未完调。'],
];

const SAVE_TIPS = [
  ['三类档位', '自动档 3 份轮换，手动档 6 槽，快速档 1 槽。检查点、行动结束与事件选择后自动写入；手动与快速档由你落笔。'],
  ['导出 / 导入', '导出得到完整命簿 JSON；导入会校验格式、版本与校验和，不执行文件内容。导入后需回列表点「读取」才会载入。'],
  ['只在本地', '存档保存在当前浏览器的 IndexedDB，不跨设备、不跨来源；清站点数据或无痕模式会丢失。重要进度请定期导出。'],
  ['刷新恢复', '挂起的事件、突破结果、长行动与进行中的战斗都会写入存档；刷新后可从标题页继续，或直接打开存档管理读取。'],
];

export function HelpPage() {
  return (
    <div className="page help-page">
      <PageHead eyebrow="帮助 · 玄洲行路引" title="行路须知" />
      <ScreenTabs
        ariaLabel="帮助主题"
        initialId="p2a"
        className="help-screen-tabs"
        items={[
          {
            id: 'p2a',
            label: 'P2A 玩法',
            content: (
              <section className="card help-card">
                <h2 className="help-tab-title">P2A 世界一角 · 可玩切片怎么玩</h2>
                <ul className="help-list help-list--compact">
                  {P2A_TIPS.map(([title, text]) => (
                    <li key={title}>
                      <strong>{title}：</strong>
                      {text}
                    </li>
                  ))}
                </ul>
              </section>
            ),
          },
          {
            id: 'basics',
            label: '基本规则',
            content: (
              <section className="card help-card">
                <ul className="help-list help-list--compact">
                  {BASICS_TIPS.map(([title, text]) => (
                    <li key={title}>
                      <strong>{title}：</strong>
                      {text}
                    </li>
                  ))}
                </ul>
              </section>
            ),
          },
          {
            id: 'saves',
            label: '存档',
            content: (
              <section className="card help-card">
                <ul className="help-list help-list--compact">
                  {SAVE_TIPS.map(([title, text]) => (
                    <li key={title}>
                      <strong>{title}：</strong>
                      {text}
                    </li>
                  ))}
                </ul>
              </section>
            ),
          },
          {
            id: 'system',
            label: '版本 · 操作',
            content: (
              <div className="help-system">
                <section className="card help-version">
                  <h2 className="aside-title">P2A · 世界一角 · 可玩切片</h2>
                  <dl className="preview-grid help-version-grid">
                    <div><dt>游戏版本</dt><dd>v{APP_VERSION}</dd></div>
                    <div><dt>内容版本</dt><dd>{CONTENT_VERSION}</dd></div>
                    <div><dt>存档结构</dt><dd>schema v{SCHEMA_VERSION} · format v{FORMAT_VERSION}</dd></div>
                    <div><dt>运行方式</dt><dd>纯静态前端 · 本地离线</dd></div>
                  </dl>
                </section>
                <section className="card help-shortcuts">
                  <h3 className="help-tab-title">键盘与屏幕</h3>
                  <p className="help-inline">手机竖屏：一屏一视图，不滚动；页面之间用页签或点击进入详情。横屏会提示请竖过来。桌面快捷键：</p>
                  <p className="help-keys"><kbd>Alt</kbd>+<kbd>1</kbd> 洞府 · <kbd>2</kbd> 人物 · <kbd>3</kbd> 修行 · <kbd>4</kbd> 行囊 · <kbd>5</kbd> 更多 · <kbd>6</kbd> 舆图 · <kbd>7</kbd> 江湖 · <kbd>8</kbd> 纪事 · <kbd>Esc</kbd> 关闭弹窗</p>
                  <p className="help-inline"><Icon name="eye" size={13} /> 字体只使用系统字体栈；无账号、无联网、无云存档。已部署地址：mgnb666-git.github.io/dadao-changsheng/</p>
                </section>
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
