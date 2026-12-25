import { useSession } from '../../app/session';
import { BIRTHPLACE_BY_ID, ORIGIN_BY_ID } from '../../content';
import {
  ACTION_LABELS,
  analyzeBreakthrough,
  formatRealmLabel,
  formatWorldDate,
  getAge,
  getCultivationRate,
  getHeartDemonBand,
  getMaxHp,
  getMaxQi,
  getRealmFor,
  getRemainingLifespanDays,
  getStageRequirement,
  isCultivationFull,
} from '../../engine';
import { Chip, Icon, PageHead, ProgressBar, Seal } from '../components/common';
import { P2HomeStrip } from '../components/P2HomeStrip';
import { getGuidance, getHeartDemonLabel, getLifespanWarning } from '../helpers';

export function HomePage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const navigate = useSession((s) => s.navigate);
  const runCommand = useSession((s) => s.runCommand);
  if (!world) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const realm = getRealmFor(player);
  const age = getAge(player, world.clock.absoluteDay);
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const req = getStageRequirement(player);
  const full = isCultivationFull(player);
  const bt = analyzeBreakthrough(world, player);
  const guidance = getGuidance(world);
  const place = BIRTHPLACE_BY_ID[player.birthPlaceId];
  const origin = ORIGIN_BY_ID[player.originId];
  const lifespanWarning = getLifespanWarning(player, world.clock.absoluteDay);
  const recent = [...world.history].slice(-6).reverse();
  const quickKind = player.method.path === 'body' ? 'temper' : 'meditate';
  const quickRate = getCultivationRate(player, quickKind);
  const quickGain = Math.round(quickRate * 7);
  const recentEvents = world.history.filter((entry) => entry.kind === 'event' || entry.kind === 'breakthrough').length;

  const warnings: string[] = [];
  if (lifespanWarning) warnings.push(lifespanWarning);
  if (player.heartDemon >= 40) warnings.push(`心魔 ${player.heartDemon}（${getHeartDemonLabel(player.heartDemon)}），修炼与破境受阻。`);
  for (const condition of player.conditions) {
    warnings.push(`身负「${condition.label}」，余 ${condition.remainingDays} 日。`);
  }
  if (player.pillToxicity >= 40) warnings.push(`丹毒 ${player.pillToxicity}，丹药效果与破境受影响。`);

  const startQuick = () => {
    if (busy || full) return;
    void runCommand({ type: 'startAction', action: quickKind, days: 7 });
  };

  return (
    <div className="page home-page">
      <PageHead
        eyebrow="洞府 · 清修之地"
        title="一室清寒，自有天地"
        lead="太虚历一〇二四年的风，正从窗外经过。修行不在别处，只在今日这一步。"
      />

      <P2HomeStrip />

      {warnings.length > 0 && (
        <div className="warning-strip" role="status">
          <Icon name="warning" size={17} />
          <div>
            {warnings.map((warning) => (
              <p key={warning}>{warning}</p>
            ))}
          </div>
        </div>
      )}

      <section className="card home-hero" aria-label="当前修行状态">
        <div className="home-hero-glow" aria-hidden="true" />
        <div className="home-hero-main">
          <div className="home-identity">
            <Seal>{player.name.slice(0, 1)}</Seal>
            <div>
              <p className="kicker">{player.originLabel} · {player.affiliation}</p>
              <h2 className="home-name">{player.name}</h2>
              <p className="home-facts">
                {age} 岁 · {place.name} · {formatRealmLabel(player)}
              </p>
            </div>
          </div>
          <div className="home-hero-badges">
            <Chip tone="gold">{realm.name}</Chip>
            <Chip tone={player.heartDemon >= 60 ? 'danger' : player.heartDemon >= 20 ? 'gold' : 'jade'}>
              心魔 {player.heartDemon} · {getHeartDemonBand(player.heartDemon).label}
            </Chip>
            <Chip tone="muted">因果 {player.karma > 0 ? `+${player.karma}` : player.karma}</Chip>
            {player.pillToxicity > 0 && <Chip tone="danger">丹毒 {player.pillToxicity}</Chip>}
          </div>
          <div className="home-quote">
            <span className="quote-mark" aria-hidden="true">
              “
            </span>
            <p>{origin.subtitle}</p>
          </div>
        </div>

        <div className="home-progress-block">
          <div className="home-progress-head">
            <div>
              <p className="kicker">当前修为</p>
              <h3 className="home-stage">
                {formatRealmLabel(player)}{' '}
                {full && <span className="stage-full-mark"><Icon name="sparkle" size={14} /> 圆满</span>}
              </h3>
            </div>
            <div className="home-progress-num">
              <strong>{Math.floor(player.realm.cultivation).toLocaleString('zh-CN')}</strong>
              <span>/ {req.toLocaleString('zh-CN')}</span>
            </div>
          </div>
          <ProgressBar value={player.realm.cultivation} max={req} tone={full ? 'jade' : 'gold'} label="修为进度" />
          <div className="home-vitals">
            <div className="vital-row">
              <span className="vital-label">
                <Icon name="heart" size={15} /> 生命
              </span>
              <ProgressBar value={player.hp} max={maxHp} tone="cinnabar" label="生命" />
              <span className="vital-num">
                {Math.floor(player.hp)} / {maxHp}
              </span>
            </div>
            <div className="vital-row">
              <span className="vital-label">
                <Icon name="leaf" size={15} /> 灵力
              </span>
              <ProgressBar value={player.qi} max={maxQi} tone="jade" label="灵力" />
              <span className="vital-num">
                {Math.floor(player.qi)} / {maxQi}
              </span>
            </div>
          </div>
          <div className="home-lifespan">
            <span>
              <Icon name="hourglass" size={14} /> 余寿约 {Math.ceil(getRemainingLifespanDays(player, world.clock.absoluteDay) / 360)} 年
            </span>
            <span>第 {world.clock.absoluteDay} 日 · {formatWorldDate(world.clock.absoluteDay)}</span>
          </div>
        </div>
      </section>

      {guidance.page === 'cultivation' && (bt.canAttempt || full) && (
        <section className="guidance-banner">
          <div className="guidance-banner-icon" aria-hidden="true">
            <Icon name="sparkle" size={22} />
          </div>
          <div>
            <p className="kicker">破境之机</p>
            <h2 className="guidance-banner-title">{guidance.title}</h2>
            <p className="guidance-banner-text">{guidance.text}</p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => navigate('cultivation')}>
            推演破境
            <Icon name="arrowRight" size={16} />
          </button>
        </section>
      )}

      <div className="home-grid">
        <section className="card quick-card" aria-labelledby="quick-heading">
          <div className="section-heading-row">
            <h2 id="quick-heading" className="section-title">
              <span className="section-mark" aria-hidden="true" />
              今日行事
            </h2>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('cultivation')}>
              全部修行
              <Icon name="chevronRight" size={14} />
            </button>
          </div>
          <div className="quick-actions">
            <button
              type="button"
              className="quick-action"
              onClick={startQuick}
              disabled={busy || full}
              data-testid="quick-cultivate"
            >
              <span className="quick-action-icon">
                <Icon name={quickKind === 'temper' ? 'shield' : 'moon'} size={22} />
              </span>
              <span className="quick-action-text">
                <strong>{ACTION_LABELS[quickKind]} · 7 日</strong>
                <span>{full ? '修为已圆满，先破境' : `约可增 ${quickGain} 修为`}</span>
              </span>
              <Icon name="chevronRight" size={17} />
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => void runCommand({ type: 'startAction', action: 'journey' })}
              disabled={busy}
              data-testid="quick-journey"
            >
              <span className="quick-action-icon">
                <Icon name="leaf" size={22} />
              </span>
              <span className="quick-action-text">
                <strong>尘缘历练 · 7 日</strong>
                <span>行于山径，必遇一段因果</span>
              </span>
              <Icon name="chevronRight" size={17} />
            </button>
            <button
              type="button"
              className="quick-action"
              onClick={() => void runCommand({ type: 'startAction', action: 'rest', days: 7 })}
              disabled={busy || (player.hp >= maxHp && player.qi >= maxQi && player.conditions.length === 0)}
              data-testid="quick-rest"
            >
              <span className="quick-action-icon">
                <Icon name="heart" size={22} />
              </span>
              <span className="quick-action-text">
                <strong>调息静养 · 7 日</strong>
                <span>恢复生命与灵力，静养伤势</span>
              </span>
              <Icon name="chevronRight" size={17} />
            </button>
          </div>
          <p className="quick-note">
            <Icon name="eye" size={14} /> 当前每日常规约 {quickRate.toFixed(1)} 修为 · 心魔 {getHeartDemonBand(player.heartDemon).cultMult === 1 ? '无碍' : `修炼 ×${getHeartDemonBand(player.heartDemon).cultMult.toFixed(2)}`} · 事件 {recentEvents} 桩
          </p>
        </section>

        <section className="card home-journal" aria-labelledby="journal-heading">
          <div className="section-heading-row">
            <h2 id="journal-heading" className="section-title">
              <span className="section-mark" aria-hidden="true" />
              洞府记事
            </h2>
            <span className="journal-count">共 {world.history.length} 笔</span>
          </div>
          {recent.length ? (
            <div className="journal-list">
              {recent.map((entry, index) => (
                <details key={entry.id} className="journal-item" open={index === 0}>
                  <summary>
                    <span className="journal-dot" aria-hidden="true" />
                    <span className="journal-title">{entry.title}</span>
                    <span className="journal-date">{formatWorldDate(entry.day)}</span>
                  </summary>
                  <p className="journal-body">{entry.body}</p>
                </details>
              ))}
            </div>
          ) : (
            <p className="empty-note">命簿还空着。去修炼、历练，或只是静坐一日，都会留下痕迹。</p>
          )}
        </section>
      </div>

      <section className="card home-attributes" aria-label="属性速览">
        <div className="section-heading-row">
          <h2 className="section-title">
            <span className="section-mark" aria-hidden="true" />
            命途速览
          </h2>
          <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('character')}>
            查看完整命簿
            <Icon name="chevronRight" size={14} />
          </button>
        </div>
        <div className="overview-grid">
          <div className="overview-tile">
            <span>根骨</span>
            <strong>{player.primary.genGu}</strong>
            <small>破境 · 生命 · 防御</small>
          </div>
          <div className="overview-tile">
            <span>悟性</span>
            <strong>{player.primary.wuXing}</strong>
            <small>引气速度 · 参悟</small>
          </div>
          <div className="overview-tile">
            <span>神识</span>
            <strong>{player.primary.shenShi}</strong>
            <small>突破 · 探查</small>
          </div>
          <div className="overview-tile">
            <span>气运</span>
            <strong>{player.primary.qiYun}</strong>
            <small>破境 · 事件检定</small>
          </div>
          <div className="overview-tile">
            <span>魅力</span>
            <strong>{player.primary.meiLi}</strong>
            <small>社交事件</small>
          </div>
          <div className="overview-tile">
            <span>体魄</span>
            <strong>{player.primary.tiPo}</strong>
            <small>生命 · 攻防 · 淬体</small>
          </div>
          <div className="overview-tile">
            <span>心境</span>
            <strong>{player.primary.xinJing}</strong>
            <small>突破 · 心魔</small>
          </div>
        </div>
      </section>
    </div>
  );
}
