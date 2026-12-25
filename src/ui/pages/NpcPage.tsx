import { useSession } from '../../app/session';
import { P2A_NPCS } from '../../content/p2a';
import { peekAttitude, P2A_REGION_BY_ID, P2A_SUBLOCATION_BY_ID } from '../../engine/p2a';
import type { P2ANpc, P2AState } from '../../engine/p2a';
import { PageHead } from '../components/common';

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

function NpcCard({ state, npc, day, blocked, runCommand }: {
  state: P2AState;
  npc: P2ANpc;
  day: number;
  blocked: boolean;
  runCommand: ReturnType<typeof useSession.getState>['runCommand'];
}) {
  const place = P2A_SUBLOCATION_BY_ID[npc.sublocationId];
  const region = P2A_REGION_BY_ID[npc.regionId];
  const mine = peekAttitude(state, 'player', npc.id);
  const theirs = peekAttitude(state, npc.id, 'player');
  const inRegion = npc.regionId === state.location.regionId;
  const masterBond = state.bonds.some(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.masterId === npc.id && bond.discipleId === 'player',
  );
  const otherMaster = state.bonds.some(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.discipleId === 'player' && bond.masterId !== npc.id,
  );
  const tag = relationTag(state, npc);
  const night = day % 2 === 0;
  const giftAmount = 60;
  const canAct = !blocked && npc.alive && inRegion;
  const memories = mine.memories.slice(-2).reverse();

  return (
    <article
      key={npc.id}
      className={`card p2-card p2-npc-card ${!npc.alive ? 'p2-npc-card--dead' : inRegion ? 'p2-npc-card--near' : ''}`}
      data-testid={`p2-npc-${npc.id}`}
    >
      <div className="p2-card-head">
        <div>
          <p className="p2-kicker">{npc.title} · {npc.affiliation}</p>
          <h3 className="p2-npc-name">{npc.name} <small>{npc.realmLabel} · {npc.age} 岁</small></h3>
        </div>
        <div className="p2-tags">
          <span className={relationLabel(tag)} data-testid={`p2-relation-${npc.id}`}>{tag}</span>
          <span className="p2-tag">{region?.name} · {place?.name}</span>
          {!npc.alive && <span className="p2-tag p2-tag--warn">已逝</span>}
        </div>
      </div>
      <p className="p2-npc-desc">{npc.description}</p>
      <p className="p2-npc-activity">
        <strong>近况：</strong>
        {npc.alive ? `${npc.activity}${inRegion ? '' : `（身在${place?.name}）`}` : '已逝'}
      </p>
      <p className="p2-npc-goal"><strong>心念：</strong>{npc.goal}</p>
      <div className="p2-relation-grid">
        <Meter label="熟悉" value={mine.familiarity} />
        <Meter label="好感" value={Math.abs(mine.affection)} tone={mine.affection < 0 ? 'is-bad' : 'is-good'} />
        <Meter label="信任" value={mine.trust} />
        <Meter label="仇恨" value={mine.hatred} tone="is-bad" />
      </div>
      <p className="p2-hint">
        熟悉 {Math.round(mine.familiarity)} · 好感 {Math.round(mine.affection)} · 信任 {Math.round(mine.trust)} · 仇恨 {Math.round(mine.hatred)}
        {mine.affection < 0 ? '（负好感）' : ''} · 对方看你：好感 {Math.round(theirs.affection)} / 信任 {Math.round(theirs.trust)}
      </p>
      {memories.length > 0 && (
        <ul className="p2-memories">
          {memories.map((memory, index) => (
            <li key={`${memory.day}-${index}`}>第 {memory.day} 日 · {memory.text}</li>
          ))}
        </ul>
      )}
      {npc.alive && (
        <div className="p2-actions">
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Talk', npcId: npc.id })}
            data-testid={`p2-talk-${npc.id}`}
          >
            交谈 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Gift', npcId: npc.id, stones: giftAmount })}
            data-testid={`p2-gift-${npc.id}`}
          >
            赠礼 {giftAmount} 灵石 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct || !masterBond}
            title={masterBond ? undefined : '需先拜师才能请教'}
            onClick={() => void runCommand({ type: 'p2Ask', npcId: npc.id })}
            data-testid={`p2-ask-${npc.id}`}
          >
            请教 · 1 日
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={!canAct}
            onClick={() => void runCommand({ type: 'p2Spar', npcId: npc.id })}
            data-testid={`p2-spar-${npc.id}`}
          >
            切磋 · 1 日 + 战斗
          </button>
          {npc.potentialMaster && (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              disabled={!canAct || masterBond || otherMaster}
              title={otherMaster ? '你已有师父' : masterBond ? '你已是其弟子' : undefined}
              onClick={() => void runCommand({ type: 'p2BecomeDisciple', npcId: npc.id })}
              data-testid={`p2-disciple-${npc.id}`}
            >
              {masterBond ? '已拜师' : '拜师 · 1 日'}
            </button>
          )}
          {!inRegion && (
            <span className="p2-hint">
              需先到{npc.regionId === state.location.regionId ? place?.name : region?.name}才能当面互动
            </span>
          )}
        </div>
      )}
      {night && inRegion && npc.alive && (
        <p className="p2-hint">夜里在{place?.name}活动的人，往往藏着自己的心事。</p>
      )}
    </article>
  );
}

export function NpcPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  if (!world?.p2a) {
    return (
      <div className="page p2-page" data-testid="p2-npc-page">
        <PageHead eyebrow="江湖 · 众生" title="众生未至" lead="P2A 世界数据尚未初始化。" />
      </div>
    );
  }
  const state = world.p2a;
  const blocked = busy || Boolean(world.pendingDecision) || Boolean(world.currentAction) || Boolean(world.ending) || Boolean(state.activeCombat);
  const npcs = P2A_NPCS.map((def) => state.npcs[def.id]).filter(Boolean);
  const local = npcs.filter((npc) => npc.regionId === state.location.regionId);
  const others = npcs.filter((npc) => npc.regionId !== state.location.regionId);
  const localName = P2A_REGION_BY_ID[state.location.regionId]?.name ?? '此地';
  return (
    <div className="page p2-page p2-npc-page" data-testid="p2-npc-page">
      <PageHead
        eyebrow="江湖 · 众生"
        title="二十四个人，各有各的活法"
        lead="他们不是为你而存在的。有人守土，有人寻亲，有人只想把今天的药钱挣出来。你与他们相遇，是这世界很小的一部分。"
      />
      <div className="p2-head-actions">
        <button type="button" className="btn btn-secondary" onClick={() => navigate('map')}>
          展开舆图
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => navigate('worldlog')}>
          天下纪事
        </button>
      </div>
      <p className="p2-hint">
        你此刻在{localName}。交谈、赠礼、切磋、拜师都需要同区域；人在他乡时，只能先赶路。每次交互都会消耗真实时日，世上也在同时变化。
      </p>
      <section className="p2-section" aria-labelledby="p2-local-npcs-heading">
        <div className="p2-section-head">
          <h2 id="p2-local-npcs-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            {localName} · 此地人物（{local.length}）
          </h2>
        </div>
        <div className="p2-npc-list">
          {local.map((npc) => (
            <NpcCard key={npc.id} state={state} npc={npc} day={world.clock.absoluteDay} blocked={blocked} runCommand={runCommand} />
          ))}
        </div>
      </section>
      <section className="p2-section" aria-labelledby="p2-other-npcs-heading">
        <div className="p2-section-head">
          <h2 id="p2-other-npcs-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            他乡人物（{others.length}）
          </h2>
        </div>
        <p className="p2-muted">江湖之大，不止眼前这一隅。赶路过去，才能见到他们。</p>
        <div className="p2-npc-list">
          {others.map((npc) => (
            <NpcCard key={npc.id} state={state} npc={npc} day={world.clock.absoluteDay} blocked={blocked} runCommand={runCommand} />
          ))}
        </div>
      </section>
    </div>
  );
}
