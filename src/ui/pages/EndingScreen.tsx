import { useState } from 'react';
import { BIRTHPLACE_BY_ID, ORIGIN_BY_ID } from '../../content';
import { APP_VERSION } from '../../app/version';
import { formatRealmLabel, formatWorldDate, getAge, getLifespanYears, getMaxHp, getMaxQi } from '../../engine';
import { useSession } from '../../app/session';
import { Icon, Pager, ScreenTabs, Seal } from '../components/common';

export function EndingScreen() {
  const world = useSession((s) => s.world);
  const openCreation = useSession((s) => s.openCreation);
  const goTitle = useSession((s) => s.goTitle);
  const navigate = useSession((s) => s.navigate);
  const busy = useSession((s) => s.busy);
  const [historyPage, setHistoryPage] = useState(0);
  if (!world || !world.ending) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const ending = world.ending;
  const age = getAge(player, world.clock.absoluteDay);
  const origin = ORIGIN_BY_ID[player.originId];
  const keyHistory = world.history
    .filter((entry) => entry.kind === 'breakthrough' || entry.kind === 'event' || entry.kind === 'creation')
    .slice(-8)
    .reverse();
  const days = world.clock.absoluteDay;
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const safeHistoryPage = Math.min(historyPage, Math.max(0, keyHistory.length - 1));
  const historyEntry = keyHistory[safeHistoryPage];

  return (
    <div className="ending-screen">
      <div className="ending-glow" aria-hidden="true" />
      <header className="ending-top">
        <div className="ending-brand">
          <Seal>道</Seal>
          <span>大道长生 · 命簿终页</span>
        </div>
        <span className="ending-version">P2A · v{APP_VERSION}</span>
      </header>

      <main className="ending-main">
        <ScreenTabs
          ariaLabel="终页内容"
          initialId="finale"
          items={[
            {
              id: 'finale',
              label: '终章',
              content: (
                <div className="ending-finale">
                  <section className="ending-hero">
                    <p className="ending-kicker">{formatWorldDate(world.clock.absoluteDay)} · 命簿终页</p>
                    <h1 className="ending-title">{ending.title}</h1>
                    <p className="ending-name">
                      {player.name} <span>·</span> {player.originLabel}
                    </p>
                    <p className="ending-dates">
                      享年 {age} 岁 · 止于 {formatRealmLabel(player)} · 此世共 {days.toLocaleString('zh-CN')} 日
                    </p>
                    <p className="ending-desc">{ending.description}</p>
                    <blockquote className="ending-quote">“{origin.subtitle}。”</blockquote>
                  </section>
                  <section className="ending-panel" aria-label="此世纪要">
                    <div className="ending-stats">
                      <div>
                        <span>寿元上限</span>
                        <strong>{getLifespanYears(player)} 岁</strong>
                      </div>
                      <div>
                        <span>止步境界</span>
                        <strong>{formatRealmLabel(player)}</strong>
                      </div>
                      <div>
                        <span>生命 / 灵力</span>
                        <strong>{Math.max(0, Math.floor(player.hp))} / {Math.max(0, Math.floor(player.qi))}</strong>
                      </div>
                      <div>
                        <span>心魔 / 因果</span>
                        <strong>{player.heartDemon} / {player.karma > 0 ? `+${player.karma}` : player.karma}</strong>
                      </div>
                    </div>
                    <p className="field-hint">
                      出身：{origin.name} · 出生地：{BIRTHPLACE_BY_ID[player.birthPlaceId]?.name ?? '未知'} · 主修：{player.method.name} · 灵根：{player.root.typeId === 'none' ? '无灵根（以体入道）' : '有灵根'} · 生命上限 {maxHp} · 灵力上限 {maxQi}
                    </p>
                  </section>
                </div>
              ),
            },
            {
              id: 'history',
              label: `行迹 ${keyHistory.length}`,
              content: keyHistory.length ? (
                <div className="ending-history-deck">
                  <Pager
                    page={safeHistoryPage}
                    total={keyHistory.length}
                    onChange={setHistoryPage}
                    label="此世行迹"
                    testId="ending-history-pager"
                  />
                  {historyEntry && (
                    <article className="ending-history-entry">
                      <p className="ending-history-date">{formatWorldDate(historyEntry.day)}</p>
                      <h2 className="ending-history-title">{historyEntry.title}</h2>
                      <p className="ending-history-body">{historyEntry.body}</p>
                    </article>
                  )}
                </div>
              ) : (
                <p className="empty-note">此世未曾留下多少痕迹，像一场安静的春梦。</p>
              ),
            },
          ]}
        />

        <section className="ending-actions" aria-label="后续操作">
          <button type="button" className="btn btn-primary btn-lg" onClick={openCreation} disabled={busy} data-testid="ending-new-life">
            <Icon name="sparkle" size={18} />
            开始新一世
          </button>
          <button type="button" className="btn btn-secondary btn-lg" onClick={() => navigate('saves')} disabled={busy} data-testid="ending-saves">
            <Icon name="save" size={18} />
            查看存档
          </button>
          <button type="button" className="btn btn-quiet btn-lg" onClick={() => void goTitle()} disabled={busy} data-testid="ending-title">
            <Icon name="arrowLeft" size={17} />
            返回标题
          </button>
        </section>
      </main>
    </div>
  );
}
