import { APP_VERSION, APP_SUBTITLE } from '../../app/version';
import { useSession } from '../../app/session';
import { formatUpdatedAt } from '../helpers';
import { Icon, Seal } from '../components/common';

export function TitlePage() {
  const saves = useSession((s) => s.saves);
  const busy = useSession((s) => s.busy);
  const storageWarning = useSession((s) => s.storageWarning);
  const continueLatest = useSession((s) => s.continueLatest);
  const openCreation = useSession((s) => s.openCreation);
  const openSavesFromTitle = useSession((s) => s.openSavesFromTitle);
  const latest = saves[0] ?? null;

  return (
    <div className="title-screen">
      <div className="title-ornament title-ornament--one" aria-hidden="true" />
      <div className="title-ornament title-ornament--two" aria-hidden="true" />
      <div className="title-mountains" aria-hidden="true">
        <div className="mountain mountain--back" />
        <div className="mountain mountain--mid" />
        <div className="mountain mountain--front" />
        <div className="title-mist" />
      </div>

      <header className="title-top">
        <div className="title-brandline">
          <Seal>道</Seal>
          <span>玄洲 · 太虚历一千零二十四年</span>
        </div>
        <span className="title-version">P2A · v{APP_VERSION}</span>
      </header>

      <main className="title-main">
        <div className="title-hero">
          <p className="title-kicker">单机 · 离线 · 文字修仙人生</p>
          <h1 className="title-logo">
            <span>大道</span>
            <span className="title-logo-gold">长生</span>
          </h1>
          <p className="title-sub">{APP_SUBTITLE}</p>
          <div className="title-divider" aria-hidden="true">
            <span />
            <em>❖</em>
            <span />
          </div>
          <p className="title-poem">
            山外有山，道外有道。
            <br />
            凡人百年，也可一步一步走出自己的长生。
          </p>
        </div>

        <section className="title-panel" aria-label="开始游戏">
          {storageWarning && (
            <div className="inline-warning" role="alert">
              <Icon name="warning" size={16} />
              <span>{storageWarning}</span>
            </div>
          )}

          {latest ? (
            <div className="title-save-card">
              <div className="title-save-head">
                <p className="kicker">续前缘</p>
                <span className="title-save-time">最近更新 {formatUpdatedAt(latest.updatedAt)}</span>
              </div>
              <div className="title-save-main">
                <Seal small>{latest.meta.characterName.slice(0, 1)}</Seal>
                <div>
                  <h2 className="title-save-name">{latest.meta.characterName}</h2>
                  <p className="title-save-meta">
                    {latest.meta.originLabel} · {latest.meta.realmLabel}·{latest.meta.stageLabel} · {latest.meta.age} 岁
                  </p>
                  <p className="title-save-sub">
                    {latest.meta.worldDateLabel} · {latest.meta.locationName}
                  </p>
                </div>
              </div>
              <p className="title-save-summary">{latest.meta.summary}</p>
              {latest.meta.endingLabel && (
                <p className="title-save-ending">
                  <Icon name="moon" size={14} /> 此世已终：{latest.meta.endingLabel}
                </p>
              )}
              <div className="title-save-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => void continueLatest()}
                  disabled={busy}
                  data-testid="continue-latest"
                >
                  <Icon name="play" size={18} />
                  {busy ? '展卷中…' : '继续此世'}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-lg"
                  onClick={openCreation}
                  disabled={busy}
                  data-testid="new-game"
                >
                  <Icon name="sparkle" size={18} />
                  开始新一世
                </button>
              </div>
              <button
                type="button"
                className="btn btn-quiet btn-block title-load-button"
                onClick={openSavesFromTitle}
                disabled={busy}
                data-testid="open-saves-title"
              >
                <Icon name="save" size={17} />
                读取其他存档 · 共 {saves.length} 份
                <Icon name="chevronRight" size={15} />
              </button>
            </div>
          ) : (
            <div className="title-empty">
              <p className="title-empty-title">此间尚无命簿</p>
              <p className="title-empty-text">
                你将在此写下第一笔：出身、灵根、性格，皆由前定；此后的路，由你亲自走。
              </p>
              <button
                type="button"
                className="btn btn-primary btn-lg btn-block"
                onClick={openCreation}
                disabled={busy}
                data-testid="new-game"
              >
                <Icon name="sparkle" size={18} />
                开始新一世
              </button>
            </div>
          )}

          <div className="title-notes">
            <span>
              <Icon name="save" size={14} /> 存档仅在本浏览器本地
            </span>
            <span>
              <Icon name="eye" size={14} /> 无联网 · 无账号 · 无内购
            </span>
          </div>
        </section>
      </main>

      <footer className="title-foot">
        <span>P2A 世界一角 · 七域众生 · 凡人问道</span>
        <span className="title-foot-dot" aria-hidden="true">
          ·
        </span>
        <span>P2A 公测预览版 · 本地离线运行</span>
      </footer>
    </div>
  );
}
