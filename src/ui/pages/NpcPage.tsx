import { useEffect, useState } from 'react';
import { useSession } from '../../app/session';
import { P2A_NPCS, P2A_REGIONS } from '../../content/p2a';
import { peekAttitude, P2A_REGION_BY_ID, P2A_SUBLOCATION_BY_ID } from '../../engine/p2a';
import type { P2ANpc, P2AState } from '../../engine/p2a';
import { Icon, PageHead, ScreenTabs } from '../components/common';
import '../styles/p2-screens.css';

type SessionState = ReturnType<typeof useSession.getState>;
type RunCommand = SessionState['runCommand'];
type Navigate = SessionState['navigate'];

/** Short labels for the seven-region switcher; the full names live in P2A_REGIONS. */
const REGION_SHORT: Record<string, string> = {
  qixia: '栖霞',
  daliang: '大梁',
  tianshu: '天枢',
  taiqing: '太清',
  xumi: '须弥',
  xuehe: '血河',
  taicang: '太苍',
};

/** Mirrors `p2Talk`/`p2Gift`/`p2Ask`/`p2Spar` cooldowns in engine/p2a/commands.ts. */
const TALK_GAP_DAYS = 3;
const GIFT_GAP_DAYS = 7;
const ASK_GAP_DAYS = 7;
const SPAR_GAP_DAYS = 7;
const GIFT_AMOUNT = 60;
const MEMORY_PAGE_SIZE = 3;

function relationTag(state: P2AState, npc: P2ANpc): string {
  const mine = peekAttitude(state, 'player', npc.id);
  const theirs = peekAttitude(state, npc.id, 'player');
  const master = state.bonds.some(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.masterId === npc.id && bond.discipleId === 'player',
  );
  const rival = state.bonds.some(
    (bond) =>
      bond.kind === 'rival' &&
      bond.active &&
      ((bond.rivalAId === 'player' && bond.rivalBId === npc.id) || (bond.rivalBId === 'player' && bond.rivalAId === npc.id)),
  );
  if (master) return '师徒';
  if (rival) return '对手';
  if (mine.hatred >= 45 || theirs.hatred >= 45) return '仇敌';
  const friend =
    mine.familiarity >= 35 &&
    mine.affection >= 20 &&
    mine.trust >= 25 &&
    mine.hatred <= 15 &&
    theirs.familiarity >= 35 &&
    theirs.affection >= 20 &&
    theirs.trust >= 25 &&
    theirs.hatred <= 15;
  if (friend) return '朋友';
  if (mine.familiarity >= 1 || mine.memories.length > 0) return '相识';
  return '未识';
}

function relationLabel(tag: string): string {
  if (tag === '师徒' || tag === '朋友') return 'p2-tag p2-tag--good';
  if (tag === '仇敌') return 'p2-tag p2-tag--warn';
  if (tag === '对手') return 'p2-tag p2-tag--event';
  return 'p2-tag';
}

function Meter({ label, value, tone = '' }: { label: string; value: number; tone?: string }) {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="p2-meter">
      <span className="p2-meter-label">{label}</span>
      <span className="p2-meter-track" aria-hidden="true">
        <span className={`p2-meter-fill ${tone}`} style={{ width: `${width}%` }} />
      </span>
      <span className="p2-meter-value">{Math.round(value)}</span>
    </div>
  );
}

/**
 * The shared Pager visuals, with explicit per-button test ids so the paged
 * roster / memory lists are easy to drive in tests. Mirrors common.tsx Pager.
 */
function DeckPager({
  page,
  total,
  onChange,
  label,
  testId,
}: {
  page: number;
  total: number;
  onChange: (next: number) => void;
  label: string;
  testId: string;
}) {
  if (total <= 1) return null;
  return (
    <div className="screen-pager" role="group" aria-label={label} data-testid={testId}>
      <button
        type="button"
        className="screen-pager-btn"
        onClick={() => onChange(page - 1)}
        disabled={page <= 0}
        aria-label={`${label}：上一页`}
        data-testid={`${testId}-prev`}
      >
        <Icon name="arrowLeft" size={16} />
        <span>上一页</span>
      </button>
      <span className="screen-pager-label" aria-live="polite">
        {page + 1} / {total}
      </span>
      <button
        type="button"
        className="screen-pager-btn"
        onClick={() => onChange(page + 1)}
        disabled={page >= total - 1}
        aria-label={`${label}：下一页`}
        data-testid={`${testId}-next`}
      >
        <span>下一页</span>
        <Icon name="arrowRight" size={16} />
      </button>
    </div>
  );
}

/** Days until an engine cooldown has elapsed (0 = ready now). */
function cooldownLeft(lastDay: number, gapDays: number, day: number): number {
  if (lastDay < 0) return 0;
  return Math.max(0, gapDays - (day - lastDay));
}

function activityLine(npc: P2ANpc, inRegion: boolean, placeName: string): string {
  if (!npc.alive) return '已逝';
  return `${npc.activity}${inRegion ? '' : `（身在${placeName}）`}`;
}

function NpcRosterCard({ state, npc, onOpen }: { state: P2AState; npc: P2ANpc; onOpen: (id: string) => void }) {
  const place = P2A_SUBLOCATION_BY_ID[npc.sublocationId];
  const region = P2A_REGION_BY_ID[npc.regionId];
  const inRegion = npc.regionId === state.location.regionId;
  const tag = relationTag(state, npc);
  const placeName = place?.name ?? '他乡';
  return (
    <button
      type="button"
      className={`card p2-card p2-npc-entry ${npc.alive ? '' : 'p2-npc-entry--dead'}`}
      data-testid={`p2-npc-${npc.id}`}
      onClick={() => onOpen(npc.id)}
    >
      <span className="p2-npc-entry-top">
        <span className="p2-kicker">
          {npc.title} · {npc.affiliation}
        </span>
        <span className="p2-tags">
          <span className={relationLabel(tag)} data-testid={`p2-relation-${npc.id}`}>
            {tag}
          </span>
          {!npc.alive && <span className="p2-tag p2-tag--warn">已逝</span>}
        </span>
      </span>
      <span className="p2-npc-entry-name">
        <strong className="p2-npc-entry-name-main">{npc.name}</strong>
        <small>
          {npc.realmLabel} · {npc.age} 岁
        </small>
      </span>
      <span className="p2-npc-entry-where">
        <span>
          {region?.name} · {placeName}
        </span>
        <span className={`p2-npc-chip ${npc.alive && inRegion ? 'is-near' : ''}`}>
          {!npc.alive ? '已逝 · 只可追忆' : inRegion ? '同区域 · 可当面互动' : '他乡 · 需先赶路'}
        </span>
      </span>
      <span className="p2-npc-entry-activity">
        <strong>近况：</strong>
        {activityLine(npc, inRegion, placeName)}
      </span>
      <span className="p2-npc-entry-goal">
        <strong>心念：</strong>
        {npc.goal}
      </span>
      <span className="p2-npc-entry-desc">{npc.description}</span>
      <span className="p2-npc-entry-cta">
        <span>查看详情 · 关系 / 互动</span>
        <Icon name="chevronRight" size={16} />
      </span>
    </button>
  );
}

interface NpcDetailProps {
  state: P2AState;
  npc: P2ANpc;
  day: number;
  blocked: boolean;
  currentRegionId: string;
  runCommand: RunCommand;
  navigate: Navigate;
  onBack: () => void;
}

function NpcDetail({ state, npc, day, blocked, currentRegionId, runCommand, navigate, onBack }: NpcDetailProps) {
  const [memoryPage, setMemoryPage] = useState(0);
  const place = P2A_SUBLOCATION_BY_ID[npc.sublocationId];
  const region = P2A_REGION_BY_ID[npc.regionId];
  const localRegion = P2A_REGION_BY_ID[currentRegionId];
  const placeName = place?.name ?? '他乡';
  const regionName = region?.name ?? '他乡';
  const mine = peekAttitude(state, 'player', npc.id);
  const theirs = peekAttitude(state, npc.id, 'player');
  const inRegion = npc.regionId === state.location.regionId;
  const tag = relationTag(state, npc);
  const masterBond = state.bonds.find(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.masterId === npc.id && bond.discipleId === 'player',
  );
  const otherMasterBond = state.bonds.find(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.discipleId === 'player' && bond.masterId !== npc.id,
  );
  const rivalBond = state.bonds.find(
    (bond) =>
      bond.kind === 'rival' &&
      bond.active &&
      ((bond.rivalAId === 'player' && bond.rivalBId === npc.id) || (bond.rivalBId === 'player' && bond.rivalAId === npc.id)),
  );
  const otherMaster = Boolean(otherMasterBond);
  const otherMasterName = otherMasterBond ? state.npcs[otherMasterBond.masterId]?.name ?? otherMasterBond.masterId : '';
  const canAct = !blocked && npc.alive && inRegion;
  const night = day % 2 === 0;
  const activity = activityLine(npc, inRegion, placeName);
  const memories = mine.memories.slice().reverse();
  const memoryPages = Math.max(1, Math.ceil(memories.length / MEMORY_PAGE_SIZE));
  const safeMemoryPage = Math.min(memoryPage, memoryPages - 1);
  const memoryItems = memories.slice(safeMemoryPage * MEMORY_PAGE_SIZE, (safeMemoryPage + 1) * MEMORY_PAGE_SIZE);

  const blockedTitle = blocked
    ? '此刻无法行动，请先处理当前事务'
    : !npc.alive
      ? '斯人已逝'
      : !inRegion
        ? `需先到${regionName}才能当面互动`
        : undefined;

  const talkWait = cooldownLeft(mine.lastTalkDay, TALK_GAP_DAYS, day);
  const giftWait = cooldownLeft(mine.lastGiftDay, GIFT_GAP_DAYS, day);
  const askWait = cooldownLeft(mine.lastAskDay, ASK_GAP_DAYS, day);
  const sparWait = cooldownLeft(mine.lastSparDay, SPAR_GAP_DAYS, day);
  const cooldownParts: string[] = [];
  if (talkWait > 0) cooldownParts.push(`交谈 ${talkWait} 日后可再谈`);
  if (giftWait > 0) cooldownParts.push(`赠礼 ${giftWait} 日后可再赠`);
  if (sparWait > 0) cooldownParts.push(`切磋 ${sparWait} 日后可再切磋`);
  if (askWait > 0) cooldownParts.push(`请教 ${askWait} 日后可再请教`);

  const bondNotes: string[] = [];
  if (masterBond) bondNotes.push(`师徒 · 第 ${masterBond.sinceDay} 日拜入${npc.name}门下`);
  if (rivalBond) bondNotes.push(`对手 · ${rivalBond.reason || '彼此视为对手'}`);
  if (otherMasterName) bondNotes.push(`你已有师父：${otherMasterName}`);

  const interactionPane = (
    <div className="p2-npc-pane p2-npc-pane--act" data-testid="p2-npc-pane-act">
      {blocked && <p className="p2-warn">此刻无法行动：请先结束当前行动或处理未决之事。</p>}
      {!npc.alive && <p className="p2-hint">斯人已逝，只余旧忆可回看；无法再与之互动。</p>}
      {npc.alive && !inRegion && (
        <div className="p2-npc-away">
          <p className="p2-hint">
            此人如今在<strong>{regionName} · {placeName}</strong>，需先到{regionName}才能当面互动。你此刻在
            {localRegion?.name ?? '此地'}。
          </p>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate('map')}
            data-testid="p2-npc-go-map"
          >
            去舆图赶路
          </button>
        </div>
      )}
      {npc.alive && (
        <div className="p2-npc-actions" role="group" aria-label={`与${npc.name}互动`}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Talk', npcId: npc.id })}
            data-testid={`p2-talk-${npc.id}`}
            title={!canAct ? blockedTitle : undefined}
          >
            交谈 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Gift', npcId: npc.id, stones: GIFT_AMOUNT })}
            data-testid={`p2-gift-${npc.id}`}
            title={!canAct ? blockedTitle : undefined}
          >
            赠礼 {GIFT_AMOUNT} 灵石 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Spar', npcId: npc.id })}
            data-testid={`p2-spar-${npc.id}`}
            title={!canAct ? blockedTitle : undefined}
          >
            切磋 · 1 日 + 战斗
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct || !masterBond}
            onClick={() => void runCommand({ type: 'p2Ask', npcId: npc.id })}
            data-testid={`p2-ask-${npc.id}`}
            title={!canAct ? blockedTitle : !masterBond ? '需先拜师才能请教' : undefined}
          >
            请教 · 1 日
          </button>
          {npc.potentialMaster && (
            <button
              type="button"
              className="btn btn-quiet btn-sm p2-npc-disciple"
              disabled={!canAct || Boolean(masterBond) || otherMaster}
              onClick={() => void runCommand({ type: 'p2BecomeDisciple', npcId: npc.id })}
              data-testid={`p2-disciple-${npc.id}`}
              title={!canAct ? blockedTitle : otherMaster ? '你已有师父' : masterBond ? '你已是其弟子' : undefined}
            >
              {masterBond ? '已拜师' : '拜师 · 1 日'}
            </button>
          )}
        </div>
      )}
      {npc.alive && (
        <>
          <p className="p2-hint">
            <strong>礼物偏好：</strong>
            {npc.giftPreference}。赠礼 {GIFT_AMOUNT} 灵石，需先相识。
          </p>
          {cooldownParts.length > 0 && (
            <p className="p2-hint">
              <strong>冷却：</strong>
              {cooldownParts.join('；')}。
            </p>
          )}
          {inRegion && <p className="p2-hint">同区域方可当面互动；每次互动耗时 1 日，世界同步流转。</p>}
          {inRegion && npc.potentialMaster && !masterBond && !otherMaster && (
            <p className="p2-hint">若想拜师，需先与{npc.name}结下足够的情分；条件不足时会遭婉拒。</p>
          )}
          {night && inRegion && <p className="p2-hint">夜里在{placeName}活动的人，往往藏着自己的心事。</p>}
        </>
      )}
    </div>
  );

  const profilePane = (
    <div className="p2-npc-pane p2-npc-pane--profile" data-testid="p2-npc-pane-profile">
      <p className="p2-npc-desc">{npc.description}</p>
      <dl className="p2-npc-facts">
        <div>
          <dt>身份</dt>
          <dd>
            {npc.role} · {npc.title}
          </dd>
        </div>
        <div>
          <dt>性情</dt>
          <dd>{npc.personality}</dd>
        </div>
        <div>
          <dt>心念</dt>
          <dd>{npc.goal}</dd>
        </div>
        <div>
          <dt>功法</dt>
          <dd>{npc.skillName}</dd>
        </div>
        <div>
          <dt>赠礼偏好</dt>
          <dd>{npc.giftPreference}</dd>
        </div>
      </dl>
      <p className="p2-npc-activity">
        <strong>近况：</strong>
        {activity}
      </p>
      {npc.alive && inRegion && night && (
        <p className="p2-hint">夜里在{placeName}活动的人，往往藏着自己的心事。</p>
      )}
    </div>
  );

  const bondPane = (
    <div className="p2-npc-pane p2-npc-pane--bond" data-testid="p2-npc-pane-bond">
      <div className="p2-relation-grid">
        <Meter label="熟悉" value={mine.familiarity} />
        <Meter label="好感" value={Math.abs(mine.affection)} tone={mine.affection < 0 ? 'is-bad' : 'is-good'} />
        <Meter label="信任" value={mine.trust} />
        <Meter label="仇恨" value={mine.hatred} tone="is-bad" />
      </div>
      <p className="p2-hint">
        对方看你：熟悉 {Math.round(theirs.familiarity)} · 好感 {Math.round(theirs.affection)} · 信任{' '}
        {Math.round(theirs.trust)} · 仇恨 {Math.round(theirs.hatred)}
        {mine.affection < 0 ? '（你对TA为负好感）' : ''}
      </p>
      {bondNotes.length > 0 && (
        <p className="p2-hint">
          <strong>羁绊：</strong>
          {bondNotes.join('；')}
        </p>
      )}
      <div className="p2-npc-memory">
        <div className="p2-npc-memory-head">
          <span>旧忆</span>
          <span>{memories.length > 0 ? `共 ${memories.length} 条 · 最近在前` : '尚无旧忆'}</span>
        </div>
        {memoryItems.length > 0 ? (
          <ul className="p2-memories">
            {memoryItems.map((memory, index) => (
              <li key={`${memory.day}-${safeMemoryPage}-${index}`}>
                第 {memory.day} 日 · {memory.text}
              </li>
            ))}
          </ul>
        ) : (
          <p className="p2-muted">还没有共同记忆，去和{npc.name}说句话吧。</p>
        )}
        <DeckPager
          page={safeMemoryPage}
          total={memoryPages}
          onChange={setMemoryPage}
          label="旧忆分页"
          testId="p2-npc-memory-pager"
        />
      </div>
    </div>
  );

  return (
    <>
      <PageHead
        eyebrow="江湖 · 众生"
        title={npc.name}
        actions={
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={onBack}
            data-testid="p2-npc-detail-back"
            aria-label={`返回名册，关闭${npc.name}的详情`}
          >
            <Icon name="arrowLeft" size={16} /> 名册
          </button>
        }
      />
      <div className="p2-npc-detail" data-testid="p2-npc-detail">
        <div className="p2-npc-id">
          <div className="p2-npc-id-line">
            <p className="p2-kicker">
              {npc.title} · {npc.affiliation}
            </p>
            <span className="p2-tags">
              <span className={relationLabel(tag)} data-testid={`p2-relation-${npc.id}`}>
                {tag}
              </span>
              {!npc.alive && <span className="p2-tag p2-tag--warn">已逝</span>}
            </span>
          </div>
          <p className="p2-npc-id-meta">
            {npc.realmLabel} · {npc.age} 岁 · {regionName} · {placeName}
            {inRegion ? ' · 同区域' : ' · 他乡'}
          </p>
          <p className="p2-npc-activity">
            <strong>近况：</strong>
            {activity}
          </p>
        </div>
        <ScreenTabs
          ariaLabel={`${npc.name}的详情`}
          initialId="npc-act"
          items={[
            { id: 'npc-act', label: '互动', content: interactionPane },
            { id: 'npc-profile', label: '人物', content: profilePane },
            {
              id: 'npc-bond',
              label: '关系',
              badge: memories.length > 0 ? memories.length : undefined,
              content: bondPane,
            },
          ]}
        />
      </div>
    </>
  );
}

export function NpcPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  const currentRegionId = world?.p2a?.location.regionId ?? 'qixia';
  const [regionId, setRegionId] = useState(currentRegionId);
  const [pageIndex, setPageIndex] = useState(0);
  const [selectedNpcId, setSelectedNpcId] = useState<string | null>(null);

  // Follow the player only when they actually move to another region (for example
  // after travelling via the map). Manually browsing another region is local state.
  useEffect(() => {
    setRegionId(currentRegionId);
    setPageIndex(0);
    setSelectedNpcId(null);
  }, [currentRegionId]);

  if (!world?.p2a) {
    return (
      <div className="page p2-page p2-npc-page" data-testid="p2-npc-page">
        <PageHead eyebrow="江湖 · 众生" title="众生未至" lead="P2A 世界数据尚未初始化。" />
      </div>
    );
  }

  const state = world.p2a;
  const day = world.clock.absoluteDay;
  const blocked =
    busy || Boolean(world.pendingDecision) || Boolean(world.currentAction) || Boolean(world.ending) || Boolean(state.activeCombat);
  const npcs = P2A_NPCS.map((def) => state.npcs[def.id]).filter((npc): npc is P2ANpc => Boolean(npc));
  const selectedNpc = selectedNpcId ? state.npcs[selectedNpcId] ?? null : null;

  if (selectedNpc) {
    return (
      <div className="page p2-page p2-npc-page" data-testid="p2-npc-page">
        <NpcDetail
          key={selectedNpc.id}
          state={state}
          npc={selectedNpc}
          day={day}
          blocked={blocked}
          currentRegionId={currentRegionId}
          runCommand={runCommand}
          navigate={navigate}
          onBack={() => setSelectedNpcId(null)}
        />
      </div>
    );
  }

  const localName = P2A_REGION_BY_ID[currentRegionId]?.name ?? '此地';
  const localSubName = P2A_SUBLOCATION_BY_ID[state.location.sublocationId]?.name ?? '';
  const localCount = npcs.filter((npc) => npc.regionId === currentRegionId).length;
  const regionNpcs = npcs.filter((npc) => npc.regionId === regionId);
  const safePageIndex = Math.min(pageIndex, Math.max(0, regionNpcs.length - 1));
  const npc = regionNpcs[safePageIndex];

  return (
    <div className="page p2-page p2-npc-page" data-testid="p2-npc-page">
      <PageHead
        eyebrow="江湖 · 众生"
        title="江湖众生"
        actions={
          <button
            type="button"
            className="btn btn-quiet btn-sm"
            onClick={() => navigate('worldlog')}
            data-testid="p2-npc-worldlog"
          >
            <Icon name="seal" size={16} /> 纪事
          </button>
        }
      />
      <div className="p2-npc-deck">
        <p className="p2-npc-context" data-testid="p2-npc-context">
          <span>
            此刻在 <strong>{localName}{localSubName ? ` · ${localSubName}` : ''}</strong>
          </span>
          <span>
            本区 {localCount} 人 · 他乡 {Math.max(0, npcs.length - localCount)} 人
          </span>
        </p>
        <div className="p2-npc-regions" role="group" aria-label="选择人物所在区域">
          {P2A_REGIONS.map((region) => {
            const count = npcs.filter((candidate) => candidate.regionId === region.id).length;
            const selected = region.id === regionId;
            const isCurrent = region.id === currentRegionId;
            return (
              <button
                key={region.id}
                type="button"
                className={`screen-tab p2-npc-region ${selected ? 'is-active' : ''} ${isCurrent ? 'is-current' : ''}`}
                aria-pressed={selected}
                onClick={() => {
                  setRegionId(region.id);
                  setPageIndex(0);
                }}
                data-testid={`p2-npc-region-${region.id}`}
              >
                <span>{REGION_SHORT[region.id] ?? region.name}</span>
                <em className="p2-npc-region-count">{count}</em>
                <span className="visually-hidden">
                  人，{region.name}
                  {isCurrent ? '，你此刻所在' : ''}
                </span>
                {isCurrent && <i className="p2-npc-region-now" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        {npc ? (
          <>
            <div className="p2-npc-roster">
              <NpcRosterCard state={state} npc={npc} onOpen={setSelectedNpcId} />
            </div>
            <DeckPager
              page={safePageIndex}
              total={regionNpcs.length}
              onChange={setPageIndex}
              label="人物分页"
              testId="p2-npc-pager"
            />
          </>
        ) : (
          <div className="card p2-card p2-log-empty">
            <p className="p2-muted">这个区域眼下没有可寻之人。</p>
          </div>
        )}
      </div>
    </div>
  );
}
