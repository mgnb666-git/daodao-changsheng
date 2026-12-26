import { useState } from 'react';
import { useSession } from '../../app/session';
import { P2A_REGION_BY_ID, P2A_SUBLOCATION_BY_ID } from '../../engine/p2a';
import type { P2AState, P2AWorldEvent } from '../../engine/p2a';
import { Icon, PageHead } from '../components/common';
import '../styles/p2-screens.css';

type SessionState = ReturnType<typeof useSession.getState>;
type RunCommand = SessionState['runCommand'];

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

type LogTab = 'events' | 'chronicle' | 'past';

const LOG_TABS: { id: LogTab; label: string }[] = [
  { id: 'events', label: '天下事' },
  { id: 'chronicle', label: '纪事' },
  { id: 'past', label: '已过' },
];

/** How many single chronicle entries fit on one screen page (2-row filter bar). */
const CHRONICLE_PAGE_SIZE = 3;
/** Same cap as the old long-list view: only the latest 90 entries are browsable. */
const CHRONICLE_LIMIT = 90;

function npcNames(state: P2AState, ids: string[]): string {
  return ids.map((id) => state.npcs[id]?.name ?? id).join('、');
}

/**
 * The shared Pager visuals, with explicit per-button test ids so paged event
 * and chronicle decks are easy to drive in tests. Mirrors common.tsx Pager.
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

function EventDetail({
  event,
  state,
  day,
  blocked,
  runCommand,
  onGoPast,
}: {
  event: P2AWorldEvent;
  state: P2AState;
  day: number;
  blocked: boolean;
  runCommand: RunCommand;
  onGoPast: () => void;
}) {
  const sub = event.sublocationId ? P2A_SUBLOCATION_BY_ID[event.sublocationId] : null;
  const region = P2A_REGION_BY_ID[event.regionId];
  const remaining = Math.max(0, event.endDay - day);
  const atPlace = !event.sublocationId || state.location.sublocationId === event.sublocationId;
  const isActive = event.status === 'active';
  const finalDay = event.resolvedDay ?? event.endDay;

  return (
    <div className="p2-event-detail" data-testid="p2-event-detail">
      <article
        className={`card p2-card p2-event-detail-card ${isActive ? '' : 'p2-event-card--past'}`}
        data-testid={isActive ? `p2-event-${event.id}` : `p2-past-event-${event.id}`}
      >
        <div className="p2-event-detail-head">
          <p className="p2-kicker">
            {TEMPLATE_LABELS[event.template] ?? '天下事'} · {region?.name}
            {sub ? ` · ${sub.name}` : ''}
          </p>
          {isActive ? (
            <span className="p2-tag p2-tag--event">余 {remaining} 日</span>
          ) : (
            <span className="p2-tag">
              {event.status === 'expired' ? '已错过' : '已收束'} · 第 {finalDay} 日
            </span>
          )}
        </div>
        <h2 className="p2-event-detail-title">{event.title}</h2>
        <p className="p2-event-summary">{event.summary}</p>
        {event.npcIds.length > 0 && <p className="p2-meta">相关人物：{npcNames(state, event.npcIds)}</p>}
        {sub && (
          <p className="p2-hint">
            地点：{sub.name}。
            {atPlace
              ? '你此刻正在此处，可以直接参与。'
              : `你此刻不在此处；部分选项需亲至${sub.name}才能选择。`}
          </p>
        )}
        {isActive ? (
          <>
            {blocked && <p className="p2-warn">此刻无法行动：请先结束当前行动或处理未决之事。</p>}
            <div className="p2-event-choices" role="group" aria-label="应对选项">
              {event.choices.map((choice) => {
                const needGo = Boolean(choice.requiresLocation) && !atPlace;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    className={`btn ${needGo ? 'btn-quiet' : 'btn-secondary'} btn-sm p2-event-choice`}
                    disabled={blocked || needGo}
                    onClick={() =>
                      void runCommand({ type: 'p2ParticipateEvent', eventId: event.id, optionId: choice.id })
                    }
                    data-testid={`p2-event-choice-${event.id}-${choice.id}`}
                    title={needGo ? `需先到${sub?.name ?? '当地'}` : undefined}
                  >
                    <span className="p2-event-choice-label">
                      {choice.label}
                      {needGo ? '（需亲至）' : ''}
                    </span>
                    <span className="p2-event-choice-desc">{choice.description}</span>
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <p className="p2-event-result">{event.result ?? '此事已成了旧闻。'}</p>
            <div className="p2-event-detail-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={onGoPast}
                data-testid="p2-event-goto-past"
              >
                <Icon name="seal" size={16} /> 去「已过」翻看旧事
              </button>
            </div>
          </>
        )}
      </article>
    </div>
  );
}

export function WorldLogPage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const navigate = useSession((s) => s.navigate);
  const [tab, setTab] = useState<LogTab>('events');
  const [filter, setFilter] = useState<string>('all');
  const [eventPage, setEventPage] = useState(0);
  const [pastPage, setPastPage] = useState(0);
  const [chronPage, setChronPage] = useState(0);
  const [activeEventId, setActiveEventId] = useState<string | null>(null);

  if (!world?.p2a) {
    return (
      <div className="page p2-page p2-worldlog-page" data-testid="p2-worldlog-page">
        <PageHead eyebrow="天下 · 天下纪事" title="纪事未开" lead="P2A 世界数据尚未初始化。" />
      </div>
    );
  }

  const state = world.p2a;
  const day = world.clock.absoluteDay;
  const active = state.events.filter((event) => event.status === 'active');
  const past = state.events
    .filter((event) => event.status !== 'active')
    .slice()
    .sort((a, b) => (b.resolvedDay ?? b.endDay) - (a.resolvedDay ?? a.endDay) || b.startDay - a.startDay);
  const chronicle = state.chronicle
    .filter((entry) => filter === 'all' || entry.category === filter)
    .slice()
    .reverse()
    .slice(0, CHRONICLE_LIMIT);
  const blocked =
    busy ||
    Boolean(world.pendingDecision) ||
    Boolean(world.currentAction) ||
    Boolean(world.ending) ||
    Boolean(state.activeCombat);

  const detailEvent = activeEventId ? state.events.find((event) => event.id === activeEventId) ?? null : null;
  const safeEventPage = Math.min(eventPage, Math.max(0, active.length - 1));
  const safePastPage = Math.min(pastPage, Math.max(0, past.length - 1));
  const chronPages = Math.max(1, Math.ceil(chronicle.length / CHRONICLE_PAGE_SIZE));
  const safeChronPage = Math.min(chronPage, chronPages - 1);
  const chronItems = chronicle.slice(safeChronPage * CHRONICLE_PAGE_SIZE, (safeChronPage + 1) * CHRONICLE_PAGE_SIZE);

  const event = active[safeEventPage];
  const eventSub = event?.sublocationId ? P2A_SUBLOCATION_BY_ID[event.sublocationId] : null;
  const eventRegion = event ? P2A_REGION_BY_ID[event.regionId] : null;
  const eventRemaining = event ? Math.max(0, event.endDay - day) : 0;
  const eventAtPlace = event ? !event.sublocationId || state.location.sublocationId === event.sublocationId : false;
  const pastEvent = past[safePastPage];

  const badges: Record<LogTab, number | undefined> = {
    events: active.length || undefined,
    chronicle: state.chronicle.length || undefined,
    past: past.length || undefined,
  };

  const closeDetail = () => setActiveEventId(null);
  const goPastFor = (eventId: string) => {
    const index = past.findIndex((candidate) => candidate.id === eventId);
    setActiveEventId(null);
    setTab('past');
    setPastPage(index >= 0 ? index : 0);
  };

  let headerTitle = '天下纪事';
  if (detailEvent) headerTitle = detailEvent.status === 'active' ? '天下事' : '已收束';

  return (
    <div className="page p2-page p2-worldlog-page" data-testid="p2-worldlog-page">
      <PageHead
        eyebrow="天下 · 天下纪事"
        title={headerTitle}
        actions={
          detailEvent ? (
            <button
              type="button"
              className="btn btn-quiet btn-sm"
              onClick={closeDetail}
              data-testid="p2-event-detail-back"
              aria-label="返回天下事列表"
            >
              <Icon name="arrowLeft" size={16} /> 返回
            </button>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => navigate('map')}
                data-testid="p2-worldlog-map"
              >
                舆图
              </button>
              <button
                type="button"
                className="btn btn-quiet btn-sm"
                onClick={() => navigate('npcs')}
                data-testid="p2-worldlog-npcs"
              >
                江湖
              </button>
            </>
          )
        }
      />

      {detailEvent ? (
        <EventDetail
          event={detailEvent}
          state={state}
          day={day}
          blocked={blocked}
          runCommand={runCommand}
          onGoPast={() => goPastFor(detailEvent.id)}
        />
      ) : (
        <>
          <div className="screen-tabbar p2-log-tabbar" role="group" aria-label="天下纪事分区">
            {LOG_TABS.map((item) => {
              const selected = tab === item.id;
              const badge = badges[item.id];
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`screen-tab p2-log-tab ${selected ? 'is-active' : ''}`}
                  aria-pressed={selected}
                  onClick={() => {
                    setTab(item.id);
                    setActiveEventId(null);
                  }}
                  data-testid={`p2-log-tab-${item.id}`}
                >
                  <span>{item.label}</span>
                  {badge !== undefined && <em className="screen-tab-badge">{badge}</em>}
                </button>
              );
            })}
          </div>

          <div
            className="p2-log-panel"
            role="region"
            aria-label={
              tab === 'events' ? '正在发生的天下事' : tab === 'chronicle' ? '玄洲纪事' : '已收束的天下事'
            }
            data-testid={`p2-log-panel-${tab}`}
          >
            {tab === 'events' && (
              <div className="p2-log-pane" data-testid="p2-log-pane-events">
                <p className="p2-log-summary">
                  <span>第 {day} 日</span>
                  <span>{active.length > 0 ? `正在发生 ${active.length} 件 · 一次一事` : '眼下风平浪静'}</span>
                </p>
                {event ? (
                  <>
                    <button
                      type="button"
                      className="card p2-card p2-event-entry"
                      data-testid={`p2-event-${event.id}`}
                      onClick={() => setActiveEventId(event.id)}
                    >
                      <span className="p2-event-entry-top">
                        <span className="p2-kicker">
                          {TEMPLATE_LABELS[event.template] ?? '天下事'} · {eventRegion?.name}
                          {eventSub ? ` · ${eventSub.name}` : ''}
                        </span>
                        <span className="p2-tag p2-tag--event">余 {eventRemaining} 日</span>
                      </span>
                      <span className="p2-event-entry-title">{event.title}</span>
                      <span className="p2-event-entry-summary">{event.summary}</span>
                      <span className="p2-event-entry-meta">
                        {event.npcIds.length > 0 && (
                          <span>相关人物：{npcNames(state, event.npcIds)}</span>
                        )}
                        {eventSub && (
                          <span>
                            地点：{eventSub.name}。
                            {eventAtPlace
                              ? '你此刻正在此处，可以直接参与。'
                              : '你此刻不在此处；部分选项需亲至才能选择。'}
                          </span>
                        )}
                      </span>
                      <span className="p2-event-entry-cta">
                        <span>查看详情 · 决断</span>
                        <Icon name="chevronRight" size={16} />
                      </span>
                    </button>
                    <DeckPager
                      page={safeEventPage}
                      total={active.length}
                      onChange={setEventPage}
                      label="天下事分页"
                      testId="p2-event-pager"
                    />
                  </>
                ) : (
                  <div className="card p2-card p2-log-empty" data-testid="p2-log-empty-events">
                    <p className="p2-muted">
                      眼下风平浪静。新的因缘会在日月流转中自行出现——继续修行、赶路或探索，世界便会往前走。
                    </p>
                  </div>
                )}
              </div>
            )}

            {tab === 'chronicle' && (
              <div className="p2-log-pane p2-log-chronicle" data-testid="p2-log-pane-chronicle">
                <p className="p2-log-summary">
                  <span>{filter === 'all' ? '玄洲纪事 · 全部' : `玄洲纪事 · ${CATEGORY_LABELS[filter] ?? filter}`}</span>
                  <span>共 {chronicle.length} 条</span>
                </p>
                <div className="p2-log-filters" role="group" aria-label="纪事筛选">
                  {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`p2-log-filter ${filter === key ? 'is-active' : ''}`}
                      aria-pressed={filter === key}
                      onClick={() => {
                        setFilter(key);
                        setChronPage(0);
                      }}
                      data-testid={`p2-log-filter-${key}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <ul className="p2-chronicle-list" data-testid="p2-chronicle-list">
                  {chronItems.map((entry) => (
                    <li
                      key={entry.id}
                      className={`p2-chronicle-item p2-chronicle-item--${entry.category}`}
                    >
                      <span className="p2-chronicle-day">第 {entry.day} 日</span>
                      <span className="p2-tag">{CATEGORY_LABELS[entry.category] ?? entry.category}</span>
                      <span className="p2-chronicle-text">{entry.text}</span>
                    </li>
                  ))}
                  {chronItems.length === 0 && (
                    <li className="p2-muted p2-chronicle-empty">这一类尚无纪事。</li>
                  )}
                </ul>
                <DeckPager
                  page={safeChronPage}
                  total={chronPages}
                  onChange={setChronPage}
                  label="纪事分页"
                  testId="p2-chronicle-pager"
                />
              </div>
            )}

            {tab === 'past' && (
              <div className="p2-log-pane" data-testid="p2-log-pane-past">
                <p className="p2-log-summary">
                  <span>第 {day} 日</span>
                  <span>已收束 {past.length} 件 · 最新在前</span>
                </p>
                {pastEvent ? (
                  <>
                    <article
                      className="card p2-card p2-event-card p2-event-card--past p2-event-past-card"
                      data-testid={`p2-past-event-${pastEvent.id}`}
                    >
                      <div className="p2-event-detail-head">
                        <p className="p2-kicker">
                          {TEMPLATE_LABELS[pastEvent.template] ?? '天下事'} ·{' '}
                          {P2A_REGION_BY_ID[pastEvent.regionId]?.name ?? '玄洲'} ·{' '}
                          {pastEvent.status === 'expired' ? '已错过' : '已收束'} · 第{' '}
                          {pastEvent.resolvedDay ?? pastEvent.endDay} 日
                        </p>
                      </div>
                      <h3 className="p2-event-past-title">{pastEvent.title}</h3>
                      <p className="p2-event-summary">{pastEvent.summary}</p>
                      <p className="p2-event-result">{pastEvent.result ?? '此事已成了旧闻。'}</p>
                      {pastEvent.npcIds.length > 0 && (
                        <p className="p2-meta">相关人物：{npcNames(state, pastEvent.npcIds)}</p>
                      )}
                    </article>
                    <DeckPager
                      page={safePastPage}
                      total={past.length}
                      onChange={setPastPage}
                      label="已过分页"
                      testId="p2-past-pager"
                    />
                  </>
                ) : (
                  <div className="card p2-card p2-log-empty" data-testid="p2-log-empty-past">
                    <p className="p2-muted">尚无已收束之事。天下事有了结果，会记在这里。</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
