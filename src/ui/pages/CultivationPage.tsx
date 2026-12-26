import { useEffect, useState } from 'react';
import { ITEM_BY_ID, REALM_BY_ID } from '../../content';
import {
  ACTION_DURATIONS,
  analyzeBreakthrough,
  canTakePill,
  getAge,
  getClarifyReduction,
  getConditionCultMult,
  getCultivationBreakdown,
  getCultivationRate,
  getHeartDemonBand,
  getLifespanYears,
  getMaxHp,
  getMaxQi,
  getPillEffectMultiplier,
  getRealmFor,
  getRemainingLifespanDays,
  getStageRequirement,
  isCultivationFull,
} from '../../engine';
import type { ActionKind, Character, WorldState } from '../../engine/types';
import { useSession } from '../../app/session';
import { Chip, ConfirmDialog, Icon, Modal, PageHead, Pager, ProgressBar, ScreenTabs, type IconName } from '../components/common';
import { getHeartDemonLabel, getLifespanWarning, signed } from '../helpers';
import '../styles/practice-screens.css';

interface ActionCardConfig {
  kind: Exclude<ActionKind, 'takePill' | 'breakthrough'>;
  title: string;
  icon: IconName;
  /** Short caption for the compact action row. Full lead/detail live in the action detail dialog. */
  short: string;
  lead: string;
  detail: string;
  durations: number[];
  disabledReason?: string;
}

const ACTION_PAGE_SIZE = 3;
const PILL_PAGE_SIZE = 2;
/** Height threshold at which all six action rows fit on one deck page. */
const TALL_ACTION_VIEWPORT = 761;

function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) pages.push(items.slice(index, index + size));
  return pages;
}

function useTallLayout(): boolean {
  const [tall, setTall] = useState(() => (typeof window === 'undefined' ? false : window.innerHeight >= TALL_ACTION_VIEWPORT));
  useEffect(() => {
    const onResize = () => setTall(window.innerHeight >= TALL_ACTION_VIEWPORT);
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
    };
  }, []);
  return tall;
}

export function CultivationPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  const [btOpen, setBtOpen] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [actionPage, setActionPage] = useState(0);
  const [pillPage, setPillPage] = useState(0);
  const [statusPage, setStatusPage] = useState(0);
  const [detailKind, setDetailKind] = useState<ActionCardConfig['kind'] | null>(null);
  const tallLayout = useTallLayout();
  if (!world) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const realm = getRealmFor(player);
  const req = getStageRequirement(player);
  const full = isCultivationFull(player);
  const info = analyzeBreakthrough(world, player);
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const lifespanWarning = getLifespanWarning(player, world.clock.absoluteDay);
  const age = getAge(player, world.clock.absoluteDay);
  const lifespan = getLifespanYears(player);
  const remainingDays = getRemainingLifespanDays(player, world.clock.absoluteDay);
  const heartBand = getHeartDemonBand(player.heartDemon);
  const pillEffect = getPillEffectMultiplier(player);
  const pathIsBody = player.method.path === 'body';
  const pillCountByDef = new Map<string, number>();
  for (const item of world.items) {
    if (item.ownerRef.id !== player.id) continue;
    pillCountByDef.set(item.defId, (pillCountByDef.get(item.defId) ?? 0) + item.qty);
  }
  const ownedPills = [...pillCountByDef.keys()].map((defId) => {
    const def = ITEM_BY_ID[defId as keyof typeof ITEM_BY_ID];
    return {
      defId,
      def,
      qty: pillCountByDef.get(defId) ?? 0,
      disabledReason: canTakePill(world, player, defId as keyof typeof ITEM_BY_ID),
    };
  });
  const restDisabled = player.hp >= maxHp && player.qi >= maxQi && player.conditions.length === 0;
  const mainRate = pathIsBody ? getCultivationRate(player, 'temper') : getCultivationRate(player, 'meditate');
  const actionCards: ActionCardConfig[] = [
    {
      kind: 'meditate',
      title: '打坐',
      icon: 'moon',
      short: '收束心念',
      lead: '收束心念，引灵入体。',
      detail: pathIsBody
        ? '无灵根无法感应灵气，打坐不可用；请以淬体或闭关修行。'
        : `每日约 ${getCultivationRate(player, 'meditate').toFixed(1)} 修为；修为圆满时自动收功。`,
      durations: ACTION_DURATIONS.meditate,
      disabledReason: pathIsBody ? '无灵根无法引气' : full ? '修为已圆满，先破境' : undefined,
    },
    {
      kind: 'seclusion',
      title: '闭关',
      icon: 'hourglass',
      short: '昼夜苦修',
      lead: '闭门谢客，昼夜苦修。',
      detail: `每日约 ${getCultivationRate(player, 'seclusion').toFixed(1)} 修为（+20%）；每 30 个闭关日心魔 +1。心魔≥60、重伤或走火入魔时自动出关。`,
      durations: ACTION_DURATIONS.seclusion,
      disabledReason: full ? '修为已圆满，先破境' : undefined,
    },
    {
      kind: 'temper',
      title: '淬体',
      icon: 'shield',
      short: '打熬筋骨',
      lead: '以气血打熬筋骨。',
      detail: `体修公式每日约 ${getCultivationRate(player, 'temper').toFixed(1)} 修为；每累计 30 个淬体日体魄 +1（不超过当前境界上限）。当前淬体进度 ${player.bodyTemperDays % 30}/30。`,
      durations: ACTION_DURATIONS.temper,
      disabledReason: full ? '修为已圆满，先破境' : undefined,
    },
    {
      kind: 'clarify',
      title: '澄心',
      icon: 'sparkle',
      short: '静观心念',
      lead: '静观心念，不随魔转。',
      detail: `每日约降 ${getClarifyReduction(player)} 点心魔；心魔归零时提前收功。可恢复少量气血与灵力。`,
      durations: ACTION_DURATIONS.clarify,
      disabledReason: player.heartDemon <= 0 ? '心魔已净，无需澄心' : undefined,
    },
    {
      kind: 'rest',
      title: '调息静养',
      icon: 'heart',
      short: '养伤复气',
      lead: '养伤复气，暂歇修行。',
      detail: '每日恢复 6% 生命与 12% 灵力；伤势等负面状态的持续时间额外流逝 1 日。',
      durations: ACTION_DURATIONS.rest,
      disabledReason: restDisabled ? '身心无恙，无需静养' : undefined,
    },
    {
      kind: 'journey',
      title: '尘缘历练',
      icon: 'leaf',
      short: '必遇因果',
      lead: '行于山径，见众生，也见自己。',
      detail: '耗时 7 日，必遇一段因果；魅力、攻击、防御、抗性等属性会在事件中真实生效。',
      durations: [7],
    },
  ];

  // Taller phones show the whole action list at once; short phones page it 3 + 3.
  const actionPages = chunk(actionCards, tallLayout ? actionCards.length : ACTION_PAGE_SIZE);
  const safeActionPage = Math.min(actionPage, actionPages.length - 1);
  const visibleActions = actionPages[safeActionPage] ?? [];
  const pillPages = chunk(ownedPills, PILL_PAGE_SIZE);
  const safePillPage = Math.min(pillPage, Math.max(0, pillPages.length - 1));
  const visiblePills = pillPages[safePillPage] ?? [];
  const detailCard = detailKind ? actionCards.find((card) => card.kind === detailKind) ?? null : null;

  const startAction = (kind: ActionKind, days: number) => {
    if (busy) return;
    void runCommand({ type: 'startAction', action: kind, days });
  };

  const warningStrip = (lifespanWarning || player.conditions.length > 0 || player.heartDemon >= 40) && (
    <div className="warning-strip cult-warning" role="status">
      <Icon name="warning" size={15} />
      <div>
        {lifespanWarning && <p>{lifespanWarning}</p>}
        {player.heartDemon >= 40 && (
          <p>
            心魔 {player.heartDemon}（{getHeartDemonLabel(player.heartDemon)}）：修炼 ×{heartBand.cultMult.toFixed(2)}，破境 −{heartBand.breakthroughPenalty}。
          </p>
        )}
        {player.conditions.map((condition) => (
          <p key={condition.id}>
            {condition.label}：余 {condition.remainingDays} 日（{condition.source}）
          </p>
        ))}
      </div>
    </div>
  );

  const realmPanel = (
    <section className="card realm-panel" aria-label="当前境界与修为">
      <div className="realm-top">
        <div className="realm-hero">
          <p className="kicker">当前境界</p>
          <h2 className="realm-title">
            {realm.name}
            <span>·</span>
            {realm.stages[player.realm.stageIndex]}
          </h2>
          <p className="realm-sub">
            {player.method.name} · {pathIsBody ? '以体入道' : '引气入体'} · {age} 岁
          </p>
        </div>
        <button
          type="button"
          className={`realm-bt-cta ${full && info.canAttempt ? 'is-ready' : ''}`}
          onClick={() => setBtOpen(true)}
          disabled={busy}
          data-testid="open-breakthrough"
          title="打开破境推演"
        >
          <span className="realm-bt-kicker">
            破境推演 <Icon name="chevronRight" size={10} />
          </span>
          <strong className="realm-bt-chance">{info.chance > 0 ? `${Math.round(info.chance)}%` : '—'}</strong>
          <span className="realm-bt-sub">
            {info.isMajor ? '大境突破' : info.minor ? '小境突破' : '前路已尽'}
            {info.minor ? ' · 基础 85%' : ` · 基础 ${info.baseChance}%`}
          </span>
        </button>
      </div>

      <div className="realm-progress">
        <div className="realm-progress-head">
          <span>
            修为 {Math.floor(player.realm.cultivation).toLocaleString('zh-CN')} / {req.toLocaleString('zh-CN')}
            {full && <Chip tone="jade">圆满</Chip>}
          </span>
          <span className="muted">每日常规约 {mainRate.toFixed(1)}</span>
        </div>
        <ProgressBar value={player.realm.cultivation} max={req} tone={full ? 'jade' : 'gold'} label="修为进度" />
        <div className="realm-meters">
          <div className="realm-meter-row">
            <span>生命</span>
            <ProgressBar value={player.hp} max={maxHp} tone="cinnabar" label="生命" />
            <small>
              {Math.floor(player.hp)} / {maxHp}
            </small>
          </div>
          <div className="realm-meter-row">
            <span>灵力</span>
            <ProgressBar value={player.qi} max={maxQi} tone="jade" label="灵力" />
            <small>
              {Math.floor(player.qi)} / {maxQi}
            </small>
          </div>
        </div>
      </div>

      <div className="realm-panel-bottom">
        <div className="realm-chips">
          <Chip tone={player.heartDemon >= 60 ? 'danger' : player.heartDemon >= 20 ? 'gold' : 'jade'}>
            心魔 {player.heartDemon} · {getHeartDemonLabel(player.heartDemon)}
          </Chip>
          <Chip tone="muted">因果 {player.karma > 0 ? `+${player.karma}` : player.karma}</Chip>
          <Chip tone={player.pillToxicity >= 40 ? 'danger' : 'muted'}>
            丹毒 {player.pillToxicity} · 丹药×{pillEffect.toFixed(2)}
          </Chip>
          <Chip tone={player.conditions.length ? 'danger' : 'jade'}>
            {player.conditions.length ? player.conditions.map((c) => c.label).join('、') : '无伤无碍'}
          </Chip>
        </div>
      </div>
    </section>
  );

  const activeActionSection = world.currentAction && (
    <section className="active-action" role="status">
      <div>
        <p className="kicker">行动尚未结束</p>
        <p className="active-action-text">
          {world.currentAction.label} · 已行 {world.currentAction.elapsedDays}/{world.currentAction.totalDays} 日
        </p>
      </div>
      <div className="active-action-buttons">
        <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runCommand({ type: 'continueAction' })}>
          继续行动
        </button>
        <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => setConfirmCancel(true)}>
          停止行动
        </button>
      </div>
    </section>
  );

  const actionDeck = (
    <div className="action-deck">
      <div className="action-deck-head">
        <h2 id="actions-heading" className="section-title">
          <span className="section-mark" aria-hidden="true" />
          修行行动
        </h2>
        <span className="action-deck-hint">点名称看说明</span>
        <Pager page={safeActionPage} total={actionPages.length} onChange={setActionPage} label="修行行动分页" testId="cultivation-action-pager" />
      </div>
      <div className="card action-deck-card" aria-labelledby="actions-heading">
        {visibleActions.map((card) => {
          const disabled = Boolean(card.disabledReason) || busy;
          return (
            <article className={`action-row ${card.disabledReason ? 'is-disabled' : ''}`} key={card.kind} aria-labelledby={`action-title-${card.kind}`}>
              <button
                type="button"
                className="action-open"
                onClick={() => setDetailKind(card.kind)}
                aria-haspopup="dialog"
                title={`查看${card.title}说明`}
              >
                <span className="action-icon" aria-hidden="true">
                  <Icon name={card.icon} size={17} />
                </span>
                <span className="action-open-text">
                  <strong id={`action-title-${card.kind}`} className="action-title">
                    {card.title}
                  </strong>
                  <small className={card.disabledReason ? 'action-blocked' : ''}>{card.disabledReason ?? card.short}</small>
                </span>
              </button>
              <div className="action-buttons">
                {card.durations.map((days) => (
                  <button
                    key={days}
                    type="button"
                    className={`btn btn-sm ${card.kind === 'journey' ? 'btn-secondary' : 'btn-quiet'} action-start-btn`}
                    disabled={disabled}
                    onClick={() => startAction(card.kind, days)}
                    data-testid={`action-${card.kind}-${days}`}
                    aria-label={`${card.title} ${days} 日`}
                  >
                    {days} 日
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );

  const pillsCard = (
    <section className="card pills-card" aria-labelledby="pills-card-heading">
      <div className="section-heading-row">
        <h2 id="pills-card-heading" className="section-title">
          <span className="section-mark" aria-hidden="true" />
          随身丹药
        </h2>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('inventory')}>
          打开行囊
          <Icon name="chevronRight" size={14} />
        </button>
      </div>
      {ownedPills.length ? (
        <ul className="pill-list">
          {visiblePills.map((pill) => {
            const usable = !pill.disabledReason;
            return (
              <li key={pill.defId} className="pill-row">
                <div className="pill-info">
                  <span className="pill-name">
                    {pill.def.name} <small>×{pill.qty}</small>
                  </span>
                  <span className="pill-desc">{pill.def.description}</span>
                  {pill.disabledReason && <span className="pill-disabled">{pill.disabledReason}</span>}
                </div>
                {pill.def.kind === 'breakthrough_pill' ? (
                  <span className="pill-tag">破境时使用</span>
                ) : (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={busy || !usable}
                    onClick={() => void runCommand({ type: 'startAction', action: 'takePill', pillDefId: pill.defId as keyof typeof ITEM_BY_ID })}
                    data-testid={`take-pill-${pill.defId}`}
                  >
                    服用
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="empty-note">行囊里没有丹药。可留意尘缘历练中的机缘。</p>
      )}
      {player.pillToxicity > 0 && (
        <p className="field-hint">
          当前丹毒 {player.pillToxicity}：丹药效果 ×{pillEffect.toFixed(2)}，破境 −{Math.min(12, Math.floor(player.pillToxicity * 0.1))}。每日自然消退 1 点。
        </p>
      )}
    </section>
  );

  const statusOverview = (
    <section className="card cult-status-card" aria-label="状态总览">
      <div className="section-heading-row">
        <h2 className="section-title">
          <span className="section-mark" aria-hidden="true" />
          状态总览
        </h2>
        <span className="muted">第 {world.clock.absoluteDay} 日</span>
      </div>
      <ul className="cult-status-list">
        <li>
          <div className="cult-status-head">
            <span>心魔</span>
            <strong>
              {player.heartDemon} · {getHeartDemonLabel(player.heartDemon)}
            </strong>
          </div>
          <p>
            修炼 ×{heartBand.cultMult.toFixed(2)} · 破境 −{heartBand.breakthroughPenalty}
          </p>
        </li>
        <li>
          <div className="cult-status-head">
            <span>丹毒</span>
            <strong>{player.pillToxicity} / 100</strong>
          </div>
          <p>
            丹药效果 ×{pillEffect.toFixed(2)} · 破境 −{Math.min(12, Math.floor(player.pillToxicity * 0.1))} · 每日自然消退 1 点
          </p>
        </li>
        <li>
          <div className="cult-status-head">
            <span>因果</span>
            <strong>{player.karma > 0 ? `+${player.karma}` : player.karma}</strong>
          </div>
          <p>善缘与恶业会改变事件走向；因果随尘缘历练与抉择而变。</p>
        </li>
        <li>
          <div className="cult-status-head">
            <span>寿元</span>
            <strong>
              {age} / {lifespan} 岁
            </strong>
          </div>
          <p>{remainingDays <= 0 ? '已至尽头' : `余约 ${Math.ceil(remainingDays / 360)} 年（${remainingDays.toLocaleString('zh-CN')} 日）`}</p>
        </li>
      </ul>
      <p className="field-hint">
        当前状态 {player.conditions.length} 项 · 负面状态会降低修炼倍率并提高破境难度，详见下一页。
      </p>
    </section>
  );

  const conditionsCard = (
    <section className="card conditions-card" aria-labelledby="conditions-card-heading">
      <div className="section-heading-row">
        <h2 id="conditions-card-heading" className="section-title">
          <span className="section-mark" aria-hidden="true" />
          当前状态
        </h2>
        <Chip tone={player.conditions.length ? 'danger' : 'jade'}>{player.conditions.length ? `${player.conditions.length} 项` : '无伤无碍'}</Chip>
      </div>
      {player.conditions.length ? (
        <ul className="condition-list">
          {player.conditions.map((condition) => (
            <li key={condition.id}>
              <div>
                <strong>{condition.label}</strong>
                <span>
                  余 {condition.remainingDays} 日 · {condition.source}
                </span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className="empty-note">无负面状态。</p>
      )}
      <p className="field-hint">
        修炼倍率 ×{getConditionCultMult(player).toFixed(2)}；破境条件惩罚 −
        {player.conditions.reduce((sum, c) => sum + ({ injury_light: 5, injury_heavy: 15, meridian_damage: 10, qi_deviation: 20 }[c.type] ?? 0), 0)}。
        澄心可降心魔；调息静养可养伤复气。
      </p>
    </section>
  );

  const formulaCard = (
    <section className="card cult-formula-card" aria-label="修为计算公式">
      <h2 className="section-title">
        <span className="section-mark" aria-hidden="true" />
        修为计算公式
      </h2>
      <div className="breakdown-grid">
        {getCultivationBreakdown(player, pathIsBody ? 'temper' : 'meditate').map((row) => (
          <div className="breakdown-row" key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
        <div className="breakdown-row breakdown-row--total">
          <span>最终每日常规</span>
          <strong>{mainRate.toFixed(2)} 修为</strong>
        </div>
      </div>
      <p className="field-hint">
        引气路径另受地域灵气、灵根品质、法门与悟性影响；体修路径受体魄、根骨影响。状态修正 = 心魔 × 条件 × 丹毒。
      </p>
      <p className="action-note">
        <Icon name="eye" size={14} />
        长行动每 30 日一个检查点 · 自动存档。行动会在修为圆满、闭关时心魔≥60、出现重伤/经脉受损/走火入魔时自动收功；不会替你自动破境。
      </p>
    </section>
  );

  const STATUS_PAGE_COUNT = 3;
  const safeStatusPage = Math.min(statusPage, STATUS_PAGE_COUNT - 1);

  return (
    <div className="page cultivation-page">
      <PageHead
        eyebrow="修行 · 吐纳与破境"
        title="修行如逆水行舟"
        lead="一念不退，方见长生。请选择今日的修行方式；行动会按检查点自动推进，遇事自会停下。"
      />

      <ScreenTabs
        ariaLabel="修行分区"
        className="cultivation-tabs"
        items={[
          {
            id: 'cultivate',
            label: '修炼',
            content: (
              <div className="practice-deck cultivation-cultivate">
                <div className="practice-deck-body">
                  {realmPanel}
                  {lifespanWarning && (
                    <p className="cult-quick-warning" role="status">
                      <Icon name="warning" size={13} />
                      <span>{lifespanWarning}</span>
                      <em>其余警示见「状态」</em>
                    </p>
                  )}
                  {world.currentAction ? activeActionSection : actionDeck}
                </div>
              </div>
            ),
          },
          {
            id: 'breakthrough',
            label: '破境',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">
                  <section className="card breakthrough-card" aria-labelledby="bt-card-heading">
                    <div className="section-heading-row">
                      <h2 id="bt-card-heading" className="section-title">
                        <span className="section-mark" aria-hidden="true" />
                        破境
                      </h2>
                      <Chip tone={full ? 'jade' : 'muted'}>{full ? '修为圆满' : '修为未满'}</Chip>
                    </div>
                    <p className="bt-card-text">
                      {full
                        ? info.canAttempt
                          ? `可尝试破入${info.isMajor ? REALM_BY_ID[info.targetRealmId].name : `${realm.name}·${realm.stages[info.targetStageIndex] ?? ''}`}。大境突破耗时 3 日，小境 1 日。`
                          : `尚不能破境：${info.reasons.join('；')}。`
                        : `先将修为修至圆满（还差 ${Math.max(0, Math.ceil(req - player.realm.cultivation))}）。`}
                    </p>
                    <ul className="bt-facts">
                      <li>
                        <span>当前灵力</span>
                        <strong>
                          {Math.floor(player.qi)} / {maxQi}
                        </strong>
                      </li>
                      <li>
                        <span>所需灵力</span>
                        <strong>
                          {info.qiCost}（{info.isMajor ? '25%' : '10%'} 上限）
                        </strong>
                      </li>
                      <li>
                        <span>成功率</span>
                        <strong>{Math.round(info.chance)}%</strong>
                      </li>
                      {info.canUseFoundationPill && (
                        <li>
                          <span>筑基丹</span>
                          <strong>{info.foundationPillOwned > 0 ? `持有 ${info.foundationPillOwned} 枚` : '未持有'}</strong>
                        </li>
                      )}
                    </ul>
                    <button
                      type="button"
                      className="btn btn-primary btn-block"
                      onClick={() => setBtOpen(true)}
                      disabled={busy}
                      data-testid="open-breakthrough"
                    >
                      <Icon name="sparkle" size={17} />
                      查看破境推演
                    </button>
                    <p className="field-hint">大境基础成功率随境界递减；悟性、根骨、心境、气运与法门、体质、性格都会影响最终成功率。</p>
                  </section>
                </div>
              </div>
            ),
          },
          {
            id: 'pills',
            label: '丹药',
            badge: ownedPills.length ? ownedPills.length : undefined,
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">{pillsCard}</div>
                <Pager page={safePillPage} total={pillPages.length} onChange={setPillPage} label="随身丹药分页" testId="cultivation-pill-pager" />
              </div>
            ),
          },
          {
            id: 'status',
            label: '状态',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">
                  {safeStatusPage === 0 && (
                    <>
                      {warningStrip}
                      {statusOverview}
                    </>
                  )}
                  {safeStatusPage === 1 && conditionsCard}
                  {safeStatusPage === 2 && formulaCard}
                </div>
                <Pager page={safeStatusPage} total={STATUS_PAGE_COUNT} onChange={setStatusPage} label="修行状态分页" testId="cultivation-status-pager" />
              </div>
            ),
          },
        ]}
      />

      {btOpen && <BreakthroughModal world={world} player={player} onClose={() => setBtOpen(false)} />}

      {detailCard && (
        <Modal
          title={detailCard.title}
          subtitle={detailCard.lead}
          icon={detailCard.icon}
          size="sm"
          onClose={() => setDetailKind(null)}
          testId="action-detail-modal"
          footer={
            <button type="button" className="btn btn-secondary" onClick={() => setDetailKind(null)}>
              知道了
            </button>
          }
        >
          <p className="action-detail-text">{detailCard.detail}</p>
          {detailCard.disabledReason && (
            <p className="action-disabled">
              <Icon name="warning" size={14} /> {detailCard.disabledReason}
            </p>
          )}
          <p className="field-hint">
            可用时长：{detailCard.durations.map((days) => `${days} 日`).join(' / ')}。{busy ? '当前正在行动，行动按钮暂不可用。' : '点选列表中的时长即可开始行动。'}
          </p>
        </Modal>
      )}

      {confirmCancel && (
        <ConfirmDialog
          title="停止当前行动？"
          confirmLabel="停止行动"
          cancelLabel="继续行动"
          danger
          onConfirm={() => {
            setConfirmCancel(false);
            void runCommand({ type: 'cancelAction' });
          }}
          onCancel={() => setConfirmCancel(false)}
        >
          <p>停止后将放弃剩余时长，已消耗的时间与已获得的修为不会退回。若你只是想让行动继续，请点“继续行动”。</p>
        </ConfirmDialog>
      )}
    </div>
  );
}

function BreakthroughModal({ world, player, onClose }: { world: WorldState; player: Character; onClose: () => void }) {
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const [usePill, setUsePill] = useState(false);
  const [force, setForce] = useState(false);
  const realm = getRealmFor(player);
  const info = analyzeBreakthrough(world, player, { useFoundationPill: usePill, force });
  const targetRealm = getRealmFor(player);
  const targetName = info.isMajor
    ? REALM_BY_ID[info.targetRealmId].name
    : `${targetRealm.stages[info.targetStageIndex] ?? ''}`;

  const confirm = () => {
    if (!info.canAttempt || busy) return;
    onClose();
    void runCommand({ type: 'startAction', action: 'breakthrough', useFoundationPill: usePill, force });
  };

  const forecast = (
    <div className="bt-tab-body bt-forecast">
      {!info.isMajor ? (
        <p className="modal-lead">小境突破风险较低，但仍可能损失修为或受轻伤。成功率基础为 85%。</p>
      ) : (
        <p className="modal-lead">
          大境破境耗时 3 日，开始即消耗所需灵力；失败可能倒退修为、受伤、损寿，严重时会走火入魔甚至身死。请量力而行。
        </p>
      )}

      <div className="bt-chance-block">
        <div className="chance-display">
          <span className="chance-label">最终成功率</span>
          <strong className="chance-number">{Math.round(info.chance)}%</strong>
          <span className="chance-raw">（完成时按当时状态结算；面板按当前状态推演）</span>
        </div>
        <div className="chance-bar" aria-hidden="true">
          <div
            className={`chance-bar-fill ${info.chance >= 70 ? 'is-good' : info.chance >= 40 ? 'is-mid' : 'is-low'}`}
            style={{ width: `${info.chance}%` }}
          />
        </div>
      </div>

      <div className="bt-requirements">
        <div className="bt-req-row">
          <span>修为</span>
          <strong>
            {Math.floor(player.realm.cultivation).toLocaleString('zh-CN')} / {info.stageRequirement.toLocaleString('zh-CN')}
          </strong>
          {player.realm.cultivation >= info.stageRequirement - 1e-9 ? (
            <span className="req-ok">
              <Icon name="check" size={13} /> 圆满
            </span>
          ) : (
            <span className="req-bad">未圆满</span>
          )}
        </div>
        <div className="bt-req-row">
          <span>灵力</span>
          <strong>
            {Math.floor(player.qi)} / {info.qiCost}
          </strong>
          {player.qi >= info.qiCost ? (
            <span className="req-ok">
              <Icon name="check" size={13} /> 足够（开始即扣）
            </span>
          ) : (
            <span className="req-bad">不足</span>
          )}
        </div>
        <div className="bt-req-row">
          <span>心魔</span>
          <strong>
            {player.heartDemon}（{getHeartDemonLabel(player.heartDemon)}）
          </strong>
          <span className={player.heartDemon >= 100 ? 'req-bad' : 'req-ok'}>{player.heartDemon >= 100 ? '不可破境' : '可以行功'}</span>
        </div>
      </div>

      {!info.canAttempt && (
        <div className="inline-warning" role="alert">
          <Icon name="warning" size={15} />
          <div>
            <strong>尚不能破境：</strong>
            {info.reasons.map((reason) => (
              <p key={reason}>{reason}</p>
            ))}
          </div>
        </div>
      )}

      {info.isMajor ? (
        <p className="field-hint bt-forecast-hint">
          可在「选项」中服用筑基丹或强行冲关；成功率明细见「明细」。当前丹毒 {player.pillToxicity}、伤势惩罚会在突破时计入。
        </p>
      ) : (
        <p className="field-hint bt-forecast-hint">小境突破不能强行冲关；当前丹毒 {player.pillToxicity}、伤势惩罚会在突破时计入，详见「明细」。</p>
      )}
    </div>
  );

  const options = (
    <div className="bt-tab-body bt-options">
      {info.isMajor ? (
        <>
          <label className="bt-option">
            <input
              type="checkbox"
              checked={usePill}
              disabled={!info.canUseFoundationPill || info.foundationPillOwned < 1}
              onChange={(event) => setUsePill(event.target.checked)}
              data-testid="use-foundation-pill"
            />
            <span>
              <strong>服用筑基丹</strong>（持有 {info.foundationPillOwned}）
              <small>成功率 +20 个百分点；失败严重度 −1；开始破境时消耗 1 枚。仅炼气→筑基可用。</small>
            </span>
          </label>
          <label className="bt-option bt-option--risky">
            <input
              type="checkbox"
              checked={force}
              onChange={(event) => setForce(event.target.checked)}
              data-testid="force-breakthrough"
            />
            <span>
              <strong>强行冲关</strong>
              <small>成功率 +10 个百分点；失败严重度 +1。若心魔已重，失败后果可能极为严重。</small>
            </span>
          </label>
          {force && (
            <div className="inline-warning" role="alert">
              <Icon name="warning" size={15} />
              <span>强行冲关可能使失败严重度升至最高档，包含走火入魔乃至身死。请确认你愿意承担此风险。</span>
            </div>
          )}
          {player.heartDemon >= 60 && (
            <div className="inline-warning" role="alert">
              <Icon name="warning" size={15} />
              <span>心魔已达 {player.heartDemon}，若失败，严重度也会提高。建议先澄心或服清心丹。</span>
            </div>
          )}
          <p className="field-hint">勾选后回到「推演」可看到成功率变化；当前推演成功率 {Math.round(info.chance)}%。</p>
        </>
      ) : (
        <>
          <p className="empty-note">小境突破不能强行冲关，也不能服用筑基丹；可直接以当前状态尝试。</p>
          <p className="field-hint">
            当前丹毒 {player.pillToxicity}，破境惩罚 −{Math.min(12, Math.floor(player.pillToxicity * 0.1))}；伤势条件惩罚 −
            {player.conditions.reduce((sum, c) => sum + ({ injury_light: 5, injury_heavy: 15, meridian_damage: 10, qi_deviation: 20 }[c.type] ?? 0), 0)}。
          </p>
        </>
      )}
      {info.isMajor && (
        <p className="field-hint">
          当前丹毒 {player.pillToxicity}，破境惩罚 −{Math.min(12, Math.floor(player.pillToxicity * 0.1))}；伤势条件惩罚 −
          {player.conditions.reduce((sum, c) => sum + ({ injury_light: 5, injury_heavy: 15, meridian_damage: 10, qi_deviation: 20 }[c.type] ?? 0), 0)}。
        </p>
      )}
    </div>
  );

  const detail = (
    <div className="bt-tab-body bt-detail">
      <div className="breakdown-grid bt-breakdown">
        {info.chanceBreakdown.map((row, index) => (
          <div className="breakdown-row" key={`${row.label}-${index}`}>
            <span>{row.label}</span>
            <strong className={row.value < 0 ? 'text-danger' : row.value > 0 && index > 0 ? 'text-good' : ''}>
              {index === 0 ? `${row.value}%` : signed(row.value, 1)}
            </strong>
          </div>
        ))}
        <div className="breakdown-row breakdown-row--total">
          <span>合计（夹在 1%–95%）</span>
          <strong>{info.chance.toFixed(1)}%</strong>
        </div>
      </div>
      <p className="field-hint">
        小境基础 85%；大境按境界基础率。悟性×0.35、根骨×0.20、心境×0.30、气运×0.15（均按超出 10 的部分计算）；另有法门、体质、性格、丹药、强冲、心魔、伤势与丹毒修正。
      </p>
    </div>
  );

  return (
    <Modal
      title={info.isMajor ? '推演大境破境' : '推演小境破境'}
      subtitle={`${realm.name} · ${realm.stages[player.realm.stageIndex]} → ${targetName}`}
      icon="sparkle"
      tone="normal"
      onClose={onClose}
      size="lg"
      testId="breakthrough-modal"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            暂不破境
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={confirm}
            disabled={!info.canAttempt || busy}
            data-autofocus="true"
            data-testid="confirm-breakthrough"
          >
            <Icon name="sparkle" size={17} />
            {busy ? '破境中…' : info.isMajor ? '开始破境 · 3 日' : '开始破境 · 1 日'}
          </button>
        </>
      }
    >
      <div className="bt-modal">
        <ScreenTabs
          ariaLabel="破境推演分区"
          className="bt-modal-tabs"
          initialId="bt-forecast"
          items={[
            { id: 'bt-forecast', label: '推演', content: forecast },
            ...(info.isMajor ? [{ id: 'bt-options', label: '选项', content: options }] : []),
            { id: 'bt-detail', label: '明细', content: detail },
          ]}
        />
      </div>
    </Modal>
  );
}
