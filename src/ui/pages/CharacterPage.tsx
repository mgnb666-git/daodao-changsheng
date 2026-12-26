import { useState, type ReactNode } from 'react';
import { APPEARANCE_BY_ID, BIRTHPLACE_BY_ID, ORIGIN_BY_ID, PHYSIQUE_BY_ID, ROOT_QUALITY_BY_ID, ROOT_TYPE_BY_ID, TRAIT_BY_ID } from '../../content';
import {
  CONDITION_DEFS,
  describeAttributeSources,
  formatAppearanceName,
  formatPhysiqueName,
  formatRealmLabel,
  formatRootElements,
  formatRootName,
  formatTraitNames,
  getAge,
  getAttack,
  getCultivationBreakdown,
  getCultivationRate,
  getDefense,
  getHeartDemonBand,
  getLifespanYears,
  getMaxHp,
  getMaxQi,
  getRealmFor,
  getRemainingLifespanDays,
  getResistances,
  getStageRequirement,
  getTraitTotals,
} from '../../engine';
import type { Character, ResistanceKey } from '../../engine/types';
import { ATTRIBUTE_KEYS, ATTRIBUTE_LABELS, QUALITY_LABELS, RESISTANCE_KEYS, RESISTANCE_LABELS } from '../../engine/types';
import { useSession } from '../../app/session';
import { Chip, Icon, PageHead, Pager, ProgressBar, ScreenTabs, Seal } from '../components/common';
import { fmtNumber, getHeartDemonLabel, getLifespanWarning, signed } from '../helpers';
import '../styles/practice-screens.css';

const ATTR_NOTES: Record<string, string> = {
  genGu: '破境 · 生命 · 防御 · 淬体',
  wuXing: '引气速度 · 破境 · 参悟检定',
  shenShi: '灵力 · 攻击 · 破境 · 探查检定',
  qiYun: '破境 · 事件检定 · 机缘',
  meiLi: '社交事件检定',
  tiPo: '生命 · 攻击 · 防御 · 淬体',
  xinJing: '破境 · 心魔 · 澄心',
};

function resistanceTone(value: number): string {
  if (value > 0) return 'good';
  if (value < 0) return 'bad';
  return 'zero';
}

function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let index = 0; index < items.length; index += size) pages.push(items.slice(index, index + size));
  return pages;
}

const CONDITION_PAGE_SIZE = 3;
const HEART_DEMON_PAGE_SIZE = 8;

type StatusDeckPage =
  | { kind: 'overview' }
  | { kind: 'conditions'; items: Character['conditions']; part: number; parts: number }
  | { kind: 'sources'; items: Character['heartDemonSources']; part: number; parts: number };

export function CharacterPage() {
  const world = useSession((s) => s.world);
  const [identityPage, setIdentityPage] = useState(0);
  const [attrPage, setAttrPage] = useState(0);
  const [statusPage, setStatusPage] = useState(0);
  if (!world) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const realm = getRealmFor(player);
  const origin = ORIGIN_BY_ID[player.originId];
  const place = BIRTHPLACE_BY_ID[player.birthPlaceId];
  const rootType = ROOT_TYPE_BY_ID[player.root.typeId];
  const rootQuality = player.root.qualityId ? ROOT_QUALITY_BY_ID[player.root.qualityId] : null;
  const physique = PHYSIQUE_BY_ID[player.physiqueId];
  const appearance = APPEARANCE_BY_ID[player.appearanceId];
  const age = getAge(player, world.clock.absoluteDay);
  const lifespan = getLifespanYears(player);
  const remaining = getRemainingLifespanDays(player, world.clock.absoluteDay);
  const sources = describeAttributeSources(player);
  const resistances = getResistances(player);
  const daily = getCultivationRate(player, player.method.path === 'body' ? 'temper' : 'meditate');
  const traitTotals = getTraitTotals(player.traitIds);
  const lifespanWarning = getLifespanWarning(player, world.clock.absoluteDay);
  const req = getStageRequirement(player);
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const heartBand = getHeartDemonBand(player.heartDemon);

  // ---------------------------------------------------------------- identity
  const identityPages = [
    <section className="card profile-card" aria-label="角色身份" key="profile">
      <div className="profile-top">
        <div className="profile-identity">
          <Seal>{player.name.slice(0, 1)}</Seal>
          <div>
            <p className="kicker">
              {player.originLabel} · {player.affiliation}
            </p>
            <h2 className="profile-name">{player.name}</h2>
            <p className="profile-sub">
              {formatAppearanceName(player)} · {age} 岁 · {place.name}
            </p>
          </div>
        </div>
        <div className="profile-chips">
          <Chip tone="gold">{formatRealmLabel(player)}</Chip>
          <Chip tone="muted">
            {rootQuality ? `${rootQuality.name}` : '无品阶'} · {rootType.name}
          </Chip>
          <Chip tone="muted">{physique.name}</Chip>
        </div>
      </div>
      <blockquote className="profile-quote">
        <span aria-hidden="true">“</span>
        {origin.subtitle}
      </blockquote>
      <div className="profile-facts">
        <div>
          <span>寿元</span>
          <strong>
            {age} / {lifespan} 岁
          </strong>
          <small>{remaining <= 0 ? '已至尽头' : `余约 ${Math.ceil(remaining / 360)} 年（${fmtNumber(remaining)} 日）`}</small>
        </div>
        <div>
          <span>主修法门</span>
          <strong>{player.method.name}</strong>
          <small>
            {player.method.path === 'body' ? '体修' : '引气'} · {QUALITY_LABELS[player.method.qualityId]}
          </small>
        </div>
        <div>
          <span>所在</span>
          <strong>{place.name}</strong>
          <small>
            灵气 {place.qiLevel} 阶 · 修炼 ×{place.qiMult.toFixed(2)}
          </small>
        </div>
        <div>
          <span>当前修为</span>
          <strong>
            {Math.floor(player.realm.cultivation)} / {req}
          </strong>
          <small>{player.realm.cultivation >= req ? '已至圆满' : `每日常规约 ${daily.toFixed(1)}`}</small>
        </div>
      </div>
      {lifespanWarning && (
        <p className="inline-warning">
          <Icon name="hourglass" size={16} /> {lifespanWarning}
        </p>
      )}
      <p className="field-hint profile-more-hint">法门根基、体质性格、身世与来处见后续分页。</p>
    </section>,

    <section className="card identity-card" aria-labelledby="identity-heading" key="roots">
      <p className="kicker">法术根基</p>
      <h2 id="identity-heading" className="aside-title">
        {player.method.name}
      </h2>
      <p className="aside-sub">
        {QUALITY_LABELS[player.method.qualityId]} · {player.method.path === 'body' ? '体修' : '引气'} · 倍率 ×
        {player.method.multiplier.toFixed(2)} · 大境突破 +{player.method.majorBreakthroughBonus}
      </p>
      <p className="long-text">{player.method.description}</p>
      <div className="aside-rule" aria-hidden="true" />
      <div className="identity-row">
        <span>灵根</span>
        <strong>{formatRootName(player)}</strong>
      </div>
      <p className="field-hint">
        {rootType.description} {rootType.tradeoff}
      </p>
      <div className="identity-row">
        <span>体质</span>
        <strong>{formatPhysiqueName(player)}</strong>
      </div>
      <p className="field-hint">{physique.description}</p>
      <div className="identity-row">
        <span>性格</span>
        <strong>{formatTraitNames(player)}</strong>
      </div>
      <ul className="trait-mini-list">
        {player.traitIds.map((id) => (
          <li key={id}>
            <strong>{TRAIT_BY_ID[id]?.name}</strong> {TRAIT_BY_ID[id]?.description}
          </li>
        ))}
      </ul>
      <div className="identity-row">
        <span>风仪</span>
        <strong>{formatAppearanceName(player)}</strong>
      </div>
      <p className="field-hint">
        {appearance.description} 当前魅力 {player.primary.meiLi}。
      </p>
      <div className="aside-rule" aria-hidden="true" />
      <p className="field-hint">
        灵根效率：{rootType.efficiency.toFixed(2)}
        {rootQuality ? ` × ${rootQuality.multiplier.toFixed(2)} = ${(rootType.efficiency * rootQuality.multiplier).toFixed(2)}` : '（无灵根，不走引气）'}。 悟性修正 ×
        {Math.max(0.5, Math.min(1.6, 1 + (player.primary.wuXing - 10) * 0.012)).toFixed(2)}。
      </p>
    </section>,

    <section className="card origin-card" aria-labelledby="origin-heading" key="origin">
      <div className="section-heading-row">
        <h2 id="origin-heading" className="section-title">
          <span className="section-mark" aria-hidden="true" />
          身世与来处
        </h2>
        <span className="muted">
          {origin.name} · {place.name}
        </span>
      </div>
      <p className="long-text">{origin.background}</p>
      <p className="long-text place-text">
        <strong>{place.name}</strong>：{place.description}
      </p>
      <p className="field-hint">
        {place.name}：灵气 {place.qiLevel} 阶 · 修炼 ×{place.qiMult.toFixed(2)}。出身与来处的属性修正已计入属性来源明细。
      </p>
    </section>,
  ];
  const safeIdentityPage = Math.min(identityPage, identityPages.length - 1);

  // -------------------------------------------------------------- attributes
  const attrPages = [
    <section className="card attr-card" aria-labelledby="primary-heading" key="primary">
      <div className="section-heading-row">
        <h2 id="primary-heading" className="section-title">
          <span className="section-mark" aria-hidden="true" />
          七项主属性
        </h2>
        <span className="muted">当前上限 {realm.attributeCap}</span>
      </div>
      <div className="attr-tiles">
        {ATTRIBUTE_KEYS.map((key) => (
          <div className="attr-tile" key={key}>
            <span className="attr-tile-name">{ATTRIBUTE_LABELS[key]}</span>
            <strong className="attr-tile-value">{player.primary[key]}</strong>
            <span className="attr-tile-note">{ATTR_NOTES[key]}</span>
          </div>
        ))}
      </div>
      <p className="field-hint">属性写进了修炼速度、破境成败、事件检定、伤害减免与寿元。来源明细、修炼加成与派生属性见后续分页。</p>
    </section>,

    <section className="card attr-card" aria-labelledby="source-heading" key="sources">
      <h2 id="source-heading" className="section-title">
        <span className="section-mark" aria-hidden="true" />
        属性来源明细
      </h2>
      <div className="source-list">
        {ATTRIBUTE_KEYS.map((key) => (
          <div className="source-row" key={key}>
            <span className="source-name">{ATTRIBUTE_LABELS[key]}</span>
            <span className="source-lines">{sources[key].join('；')}</span>
            <strong>{player.primary[key]}</strong>
          </div>
        ))}
      </div>
      <p className="field-hint">
        最终值在创建时夹在 1–20；进入炼气或筑基后的成长包另计，境界提升会提高属性上限至 {realm.attributeCap}。{origin.name}
        {origin.attributeMods && '、体质、性格与风仪的修正均已计入。'}
      </p>
    </section>,

    <section className="card attr-card" aria-labelledby="cultivation-bonus-heading" key="bonus">
      <h2 id="cultivation-bonus-heading" className="section-title">
        <span className="section-mark" aria-hidden="true" />
        当前修炼加成
      </h2>
      <div className="breakdown-grid">
        {getCultivationBreakdown(player, player.method.path === 'body' ? 'temper' : 'meditate').map((row) => (
          <div className="breakdown-row" key={row.label}>
            <span>{row.label}</span>
            <strong>{row.value}</strong>
          </div>
        ))}
        <div className="breakdown-row breakdown-row--total">
          <span>每日常规</span>
          <strong>{daily.toFixed(2)} 修为</strong>
        </div>
      </div>
      <p className="field-hint">
        性格修炼修正：{traitTotals.cultivationPct >= 0 ? '+' : ''}
        {traitTotals.cultivationPct}%；心魔倍率 ×{heartBand.cultMult.toFixed(2)}。体修路径不受悟性与灵根影响。
      </p>
    </section>,

    <section className="card attr-card" aria-labelledby="derived-heading" key="derived">
      <h2 id="derived-heading" className="section-title">
        <span className="section-mark" aria-hidden="true" />
        气血与攻防
      </h2>
      <div className="derived-tiles">
        <div className="derived-tile">
          <span className="derived-label">
            <Icon name="heart" size={16} /> 生命
          </span>
          <strong>
            {Math.floor(player.hp)} <small>/ {maxHp}</small>
          </strong>
          <ProgressBar value={player.hp} max={maxHp} tone="cinnabar" label="生命" />
          <span className="derived-formula">( {realm.hpBase} + 体魄×8 + 根骨×4 ) × 阶段倍率 × 体质</span>
        </div>
        <div className="derived-tile">
          <span className="derived-label">
            <Icon name="leaf" size={16} /> 灵力
          </span>
          <strong>
            {Math.floor(player.qi)} <small>/ {maxQi}</small>
          </strong>
          <ProgressBar value={player.qi} max={maxQi} tone="jade" label="灵力" />
          <span className="derived-formula">( {realm.qiBase} + 根骨×2 + 神识×3 ) × 阶段倍率</span>
        </div>
        <div className="derived-tile">
          <span className="derived-label">
            <Icon name="sword" size={16} /> 攻击
          </span>
          <strong>{getAttack(player)}</strong>
          <span className="derived-formula">( 体魄×1.5 + 根骨 + 神识×0.8 + 5 ) × 境界 × 阶段</span>
        </div>
        <div className="derived-tile">
          <span className="derived-label">
            <Icon name="shield" size={16} /> 防御
          </span>
          <strong>{getDefense(player)}</strong>
          <span className="derived-formula">用于事件伤害减免：防御/(防御+80)，上限 60%；亦为事件检定。</span>
        </div>
      </div>
      <p className="field-hint">
        生命与灵力会在每日自然恢复；大境突破成功时回满。攻击用于战斗类事件检定，防御用于减伤与守御检定；P1 无完整战斗系统。
      </p>
    </section>,

    <section className="card attr-card" aria-labelledby="trait-bonus-heading" key="traits">
      <p className="kicker">已受加持</p>
      <h2 id="trait-bonus-heading" className="aside-title">
        性格与体质加成
      </h2>
      <ul className="trait-mini-list">
        <li>
          <strong>修炼效率</strong> {traitTotals.cultivationPct >= 0 ? '+' : ''}
          {traitTotals.cultivationPct}% · 大境突破 {traitTotals.majorBreakthroughPct >= 0 ? '+' : ''}
          {traitTotals.majorBreakthroughPct}% · 小境突破 {traitTotals.minorBreakthroughPct >= 0 ? '+' : ''}
          {traitTotals.minorBreakthroughPct}%
        </li>
        <li>
          <strong>事件检定</strong> {traitTotals.eventCheckPct >= 0 ? '+' : ''}
          {traitTotals.eventCheckPct} · 事件伤害 {traitTotals.eventDamagePct >= 0 ? '+' : ''}
          {traitTotals.eventDamagePct}% · 心魔增长 {traitTotals.heartDemonGainPct >= 0 ? '+' : ''}
          {traitTotals.heartDemonGainPct}%
        </li>
        <li>
          <strong>因果修正</strong> 善缘 +{traitTotals.karmaGoodPct}% · 恶业 +{traitTotals.karmaBadPct}% · 负面状态时长{' '}
          {traitTotals.conditionDurationPct >= 0 ? '+' : ''}
          {traitTotals.conditionDurationPct}%
        </li>
        <li>
          <strong>破境失败损伤</strong> {signed(traitTotals.failureDamagePct)}% · 澄心效果 +{traitTotals.clarifyPct}%
        </li>
      </ul>
      <p className="field-hint">
        其余未在此列出的体质效果（如 {physique.majorBreakthroughPct ? `大境突破 +${physique.majorBreakthroughPct}%` : '五行抗性'}）已分别计入破境与抗性面板。
      </p>
    </section>,
  ];
  const safeAttrPage = Math.min(attrPage, attrPages.length - 1);

  // --------------------------------------------------------------- resistance
  const resistancePage = (
    <section className="card resist-card" aria-labelledby="resist-heading">
      <h2 id="resist-heading" className="section-title">
        <span className="section-mark" aria-hidden="true" />
        五行与异种抗性
      </h2>
      <p className="section-lead">
        抗性来自灵根元素与体质，影响寒潭、地火等事件检定。范围 −50% 至 75%。当前灵根元素：{formatRootElements(player)}。
      </p>
      <div className="resist-grid">
        {RESISTANCE_KEYS.map((key: ResistanceKey) => {
          const value = resistances[key];
          return (
            <div className={`resist-tile resist-tile--${resistanceTone(value)}`} key={key}>
              <span>{RESISTANCE_LABELS[key]}</span>
              <strong>{value > 0 ? `+${value}%` : `${value}%`}</strong>
            </div>
          );
        })}
      </div>
      <p className="field-hint">
        灵根：杂五系+4；四/三/双/单/天按所具元素 +6/+8/+10/+18/+22；变异本命 +22；混沌五行 +8、混沌 +10。体质另加（见下）。
      </p>
    </section>
  );

  // -------------------------------------------------------------------- status
  const conditionChunks = chunk(player.conditions, CONDITION_PAGE_SIZE);
  const heartDemonChunks = chunk(player.heartDemonSources, HEART_DEMON_PAGE_SIZE);
  const statusDeck: StatusDeckPage[] = [{ kind: 'overview' }];
  if (conditionChunks.length) {
    conditionChunks.forEach((items, index) => statusDeck.push({ kind: 'conditions', items, part: index + 1, parts: conditionChunks.length }));
  } else {
    statusDeck.push({ kind: 'conditions', items: [], part: 1, parts: 1 });
  }
  if (heartDemonChunks.length) {
    heartDemonChunks.forEach((items, index) => statusDeck.push({ kind: 'sources', items, part: index + 1, parts: heartDemonChunks.length }));
  } else {
    statusDeck.push({ kind: 'sources', items: [], part: 1, parts: 1 });
  }
  const safeStatusPage = Math.min(statusPage, statusDeck.length - 1);
  const currentStatus = statusDeck[safeStatusPage];

  let statusContent: ReactNode = null;
  if (currentStatus.kind === 'overview') {
    statusContent = (
      <section className="card status-overview-card" aria-label="状态总览">
        <div className="section-heading-row">
          <h2 id="status-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            心魔、因果与状态
          </h2>
          <span className="muted">第 {world.clock.absoluteDay} 日</span>
        </div>
        <div className="status-tiles">
          <div className="status-tile">
            <span className="status-label">心魔</span>
            <strong>
              {player.heartDemon} <small>/ 100</small>
            </strong>
            <Chip tone={player.heartDemon >= 60 ? 'danger' : player.heartDemon >= 20 ? 'gold' : 'jade'}>{getHeartDemonLabel(player.heartDemon)}</Chip>
            <span className="status-effect">
              修炼 ×{heartBand.cultMult.toFixed(2)} · 破境 −{heartBand.breakthroughPenalty}
            </span>
          </div>
          <div className="status-tile">
            <span className="status-label">因果</span>
            <strong>
              {player.karma > 0 ? `+${player.karma}` : player.karma} <small>/ ±100</small>
            </strong>
            <span className="status-effect">
              善缘 ×{(1 + traitTotals.karmaGoodPct / 100).toFixed(2)} · 恶业 ×{(1 + traitTotals.karmaBadPct / 100).toFixed(2)}
            </span>
          </div>
          <div className="status-tile">
            <span className="status-label">丹毒</span>
            <strong>
              {player.pillToxicity} <small>/ 100</small>
            </strong>
            <span className="status-effect">丹药效果 ×{Math.max(0.35, 1 - player.pillToxicity / 150).toFixed(2)} · 每日 −1</span>
          </div>
          <div className="status-tile">
            <span className="status-label">淬体进度</span>
            <strong>
              {player.bodyTemperDays % 30} <small>/ 30 日</small>
            </strong>
            <span className="status-effect">
              每满 30 淬体日，体魄 +1（≤{realm.attributeCap}）；累计 {player.bodyTemperDays} 日
            </span>
          </div>
        </div>
        <p className="field-hint">
          当前状态 {player.conditions.length} 项 · 心魔来源 {player.heartDemonSources.length} 条。当前状态与心魔来源见后续分页。
        </p>
      </section>
    );
  } else if (currentStatus.kind === 'conditions') {
    statusContent = (
      <section className="card conditions-card" aria-labelledby="conditions-heading">
        <div className="section-heading-row">
          <h2 id="conditions-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            当前状态{currentStatus.parts > 1 ? ` ${currentStatus.part}/${currentStatus.parts}` : ''}
          </h2>
          <Chip tone={player.conditions.length ? 'danger' : 'jade'}>{player.conditions.length ? `${player.conditions.length} 项` : '无伤无碍'}</Chip>
        </div>
        {currentStatus.items.length ? (
          <ul className="condition-list">
            {currentStatus.items.map((condition) => (
              <li key={condition.id}>
                <div>
                  <strong>{condition.label}</strong>
                  <span>
                    余 {condition.remainingDays} 日 · {condition.source}
                  </span>
                </div>
                <span className="status-effect">{CONDITION_DEFS[condition.type].description}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-note">灵台清明，无伤无碍。</p>
        )}
        {currentStatus.part === currentStatus.parts && (
          <p className="field-hint">负面状态会随时间与行动消退；调息静养可养伤复气，回春丹可疗伤，澄心可降心魔。</p>
        )}
      </section>
    );
  } else {
    const from = (currentStatus.part - 1) * HEART_DEMON_PAGE_SIZE + 1;
    const to = from + currentStatus.items.length - 1;
    statusContent = (
      <section className="card hd-card" aria-labelledby="hd-heading">
        <div className="section-heading-row">
          <h2 id="hd-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            心魔来源{currentStatus.parts > 1 ? ` ${currentStatus.part}/${currentStatus.parts}` : ''}
          </h2>
          <span className="muted">
            {currentStatus.items.length ? `第 ${from}–${to} 条 / 共 ${player.heartDemonSources.length} 条` : `共 ${player.heartDemonSources.length} 条`}
          </span>
        </div>
        {currentStatus.items.length ? (
          <ul className="hd-source-list">
            {currentStatus.items.map((source) => (
              <li key={source.id}>
                <span>{source.label}</span>
                <span>
                  第 {source.day} 日 · +{source.amount}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="empty-note">尚无魔念生根。</p>
        )}
        <p className="field-hint">心魔每满 30 个闭关日 +1；失败突破与部分事件也会增长心魔。心魔越重，修炼越慢，破境越难。</p>
      </section>
    );
  }

  return (
    <div className="page character-page">
      <PageHead
        eyebrow="人物 · 命簿"
        title="此身来历，一笔一划"
        lead="属性不是装饰。它们写进了修炼速度、破境成败、事件检定、伤害减免与寿元里。"
      />

      <ScreenTabs
        ariaLabel="人物分区"
        className="character-tabs"
        items={[
          {
            id: 'identity',
            label: '身份',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">{identityPages[safeIdentityPage]}</div>
                <Pager page={safeIdentityPage} total={identityPages.length} onChange={setIdentityPage} label="人物身份分页" testId="character-identity-pager" />
              </div>
            ),
          },
          {
            id: 'attributes',
            label: '属性',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">{attrPages[safeAttrPage]}</div>
                <Pager page={safeAttrPage} total={attrPages.length} onChange={setAttrPage} label="人物属性分页" testId="character-attr-pager" />
              </div>
            ),
          },
          {
            id: 'resist',
            label: '抗性',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">{resistancePage}</div>
              </div>
            ),
          },
          {
            id: 'status',
            label: '状态',
            content: (
              <div className="practice-deck">
                <div className="practice-deck-body">{statusContent}</div>
                <Pager page={safeStatusPage} total={statusDeck.length} onChange={setStatusPage} label="人物状态分页" testId="character-status-pager" />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
