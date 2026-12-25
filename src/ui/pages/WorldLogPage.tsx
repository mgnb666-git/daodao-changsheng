import { useState } from 'react';
import { useSession } from '../../app/session';
import {
  P2A_SUBLOCATION_BY_ID,
  P2A_REGION_BY_ID,
} from '../../engine/p2a';
import { PageHead } from '../components/common';

const TEMPLATE_LABELS: Record<string, string> = {
  strong_breakthrough: '强者突破',
  notable_death: '名人陨落',
  faction_conflict: '势力冲突',
  ancient_cave: '秘境开启',
};

const CATEGORY_LABELS: Record<string, string> = {
  all: '全部',
  world: '天下',
  npc: '人物',
  player: '自身',
  travel: '行旅',
  explore: '探索',
  social: '交往',
  combat: '战斗',
};

export function WorldLogPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  const [filter, setFilter] = useState<string>('all');
  if (!world?.p2a) {
    return (
      <div className="page p2-page" data-testid="p2-worldlog-page">
        <PageHead eyebrow="天下 · 纪事" title="纪事未开" lead="P2A 世界数据尚未初始化。" />
      </div>
    );
  }
  const state = world.p2a;
  const day = world.clock.absoluteDay;
  const active = state.events.filter((event) => event.status === 'active');
  const past = state.events
    .filter((event) => event.status !== 'active')
    .slice()
    .reverse();
  const chronicle = state.chronicle
    .filter((entry) => filter === 'all' || entry.category === filter)
    .slice()
    .reverse()
    .slice(0, 90);
  const blocked =
    busy ||
    Boolean(world.pendingDecision) ||
    Boolean(world.currentAction) ||
    Boolean(world.ending) ||
    Boolean(state.activeCombat);

  return (
    <div className="page p2-page p2-worldlog-page" data-testid="p2-worldlog-page">
      <PageHead
        eyebrow="天下 · 天下纪事"
        title="风起于青萍之末"
        lead="天下事不止发生在你眼前。有人闭关、有人争矿、有人错过了最后一面；你可以在场，也可以只在多年后读到几行纪事。"
      />
      <div className="p2-head-actions">
        <button type="button" className="btn btn-secondary" onClick={() => navigate('map')}>
          展开舆图
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => navigate('npcs')}>
          江湖众生
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => navigate('home')}>
          回洞府
        </button>
      </div>

      <section className="p2-section" aria-labelledby="p2-active-events-heading" data-testid="p2-active-events">
        <div className="p2-section-head">
          <h2 id="p2-active-events-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            正在发生的天下事（{active.length}）
          </h2>
          <span className="p2-muted">第 {day} 日</span>
        </div>
        {active.length === 0 && (
          <div className="card p2-card">
            <p className="p2-muted">眼下风平浪静。新的因缘会在日月流转中自行出现——继续修行、赶路或探索，世界便会往前走。</p>
          </div>
        )}
        <div className="p2-event-list">
          {active.map((event) => {
            const sub = event.sublocationId ? P2A_SUBLOCATION_BY_ID[event.sublocationId] : null;
            const region = P2A_REGION_BY_ID[event.regionId];
            const remaining = Math.max(0, event.endDay - day);
            const atPlace = !event.sublocationId || state.location.sublocationId === event.sublocationId;
            return (
              <article key={event.id} className="card p2-card p2-event-card" data-testid={`p2-event-${event.id}`}>
                <div className="p2-card-head">
                  <div>
                    <p className="p2-kicker">
                      {TEMPLATE_LABELS[event.template] ?? '天下事'} · {region?.name}{sub ? ` · ${sub.name}` : ''}
                    </p>
                    <h3>{event.title}</h3>
                  </div>
                  <span className="p2-tag p2-tag--event">余 {remaining} 日</span>
                </div>
                <p className="p2-muted">{event.summary}</p>
                {event.npcIds.length > 0 && (
                  <p className="p2-meta">
                    相关人物：{event.npcIds.map((id) => state.npcs[id]?.name ?? id).join('、')}
                  </p>
                )}
                {sub && (
                  <p className="p2-hint">
                    地点：{sub.name}。{atPlace ? '你此刻正在此处，可以直接参与。' : '你此刻不在此处；部分选项需亲至才能选择。'}
                  </p>
                )}
                <div className="p2-event-choices">
                  {event.choices.map((choice) => {
                    const needGo = Boolean(choice.requiresLocation) && !atPlace;
                    return (
                      <button
                        key={choice.id}
                        type="button"
                        className={`btn ${needGo ? 'btn-quiet' : 'btn-secondary'} btn-sm`}
                        disabled={blocked || needGo}
                        onClick={() =>
                          void runCommand({ type: 'p2ParticipateEvent', eventId: event.id, optionId: choice.id })
                        }
                        data-testid={`p2-event-choice-${event.id}-${choice.id}`}
                        title={needGo ? `需先到${sub?.name ?? '当地'}` : undefined}
                      >
                        {choice.label}
                        {needGo ? '（需亲至）' : ''}
                        <span className="p2-choice-desc">{choice.description}</span>
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {past.length > 0 && (
        <section className="p2-section" aria-labelledby="p2-past-events-heading">
          <div className="p2-section-head">
            <h2 id="p2-past-events-heading" className="section-title">
              <span className="section-mark" aria-hidden="true" />
              已收束之事（{past.length}）
            </h2>
          </div>
          <div className="p2-event-list">
            {past.map((event) => (
              <article key={event.id} className="card p2-card p2-event-card p2-event-card--past" data-testid={`p2-past-event-${event.id}`}>
                <div className="p2-card-head">
                  <div>
                    <p className="p2-kicker">
                      {TEMPLATE_LABELS[event.template] ?? '天下事'} · {event.status === 'expired' ? '已错过' : '已收束'} · 第 {event.resolvedDay ?? event.endDay} 日
                    </p>
                    <h3>{event.title}</h3>
                  </div>
                </div>
                <p className="p2-muted">{event.summary}</p>
                <p className="p2-event-result">{event.result ?? '此事已成了旧闻。'}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="p2-section" aria-labelledby="p2-chronicle-heading">
        <div className="p2-section-head">
          <h2 id="p2-chronicle-heading" className="section-title">
            <span className="section-mark" aria-hidden="true" />
            玄洲纪事
          </h2>
        </div>
        <div className="p2-filters" role="group" aria-label="纪事筛选">
          {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-quiet'}`}
              onClick={() => setFilter(key)}
              data-testid={`p2-log-filter-${key}`}
            >
              {label}
            </button>
          ))}
        </div>
        <ul className="p2-chronicle-list" data-testid="p2-chronicle-list">
          {chronicle.map((entry) => (
            <li key={entry.id} className={`p2-chronicle-item p2-chronicle-item--${entry.category}`}>
              <span className="p2-chronicle-day">第 {entry.day} 日</span>
              <span className="p2-tag">{CATEGORY_LABELS[entry.category] ?? entry.category}</span>
              <span>{entry.text}</span>
            </li>
          ))}
          {chronicle.length === 0 && <li className="p2-muted">这一类尚无纪事。</li>}
        </ul>
      </section>
    </div>
  );
}
