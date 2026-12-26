import { useState } from 'react';
import { useSession } from '../../app/session';
import { BIRTHPLACE_BY_ID } from '../../content';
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
import { Chip, Icon, Modal, Pager, ProgressBar, Seal } from '../components/common';
import { P2HomeStrip } from '../components/P2HomeStrip';
import { getHeartDemonLabel, getLifespanWarning } from '../helpers';

export function HomePage() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const navigate = useSession((s) => s.navigate);
  const runCommand = useSession((s) => s.runCommand);
  const [journalOpen, setJournalOpen] = useState(false);
  const [journalPage, setJournalPage] = useState(0);
  if (!world) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const realm = getRealmFor(player);
  const age = getAge(player, world.clock.absoluteDay);
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const req = getStageRequirement(player);
  const full = isCultivationFull(player);
  const bt = analyzeBreakthrough(world, player);
  const place = BIRTHPLACE_BY_ID[player.birthPlaceId];
  const lifespanWarning = getLifespanWarning(player, world.clock.absoluteDay);
  const recent = [...world.history].reverse();
  const journalPages = Math.max(1, recent.length);
  const safeJournalPage = Math.min(journalPage, journalPages - 1);
  const journalEntry = recent[safeJournalPage];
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
      <section className="card home-hud" aria-label="当前修行状态">
        <div className="home-hud-top">
          <div className="home-identity home-hud-id">
            <Seal>{player.name.slice(0, 1)}</Seal>
            <div>
              <p className="kicker">{player.originLabel} · {player.affiliation}</p>
              <h2 className="home-name home-hud-name">{player.name}</h2>
              <p className="home-facts home-hud-sub">
                {age} 岁 · {place.name} · {formatRealmLabel(player)}
              </p>
            </div>
          </div>
          <div className="home-hud-chips">
            <Chip tone="gold">{realm.name}</Chip>
            <Chip tone={player.heartDemon >= 60 ? 'danger' : player.heartDemon >= 20 ? 'gold' : 'jade'}>
              心魔 {player.heartDemon}
            </Chip>
            <Chip tone="muted">因果 {player.karma > 0 ? `+${player.karma}` : player.karma}</Chip>
            {player.pillToxicity > 0 && <Chip tone="danger">丹毒 {player.pillToxicity}</Chip>}
          </div>
        </div>

        <div className="home-hud-bars">
          <div className="home-hud-cult">
            <div className="home-hud-label">
              <span>
                修为 · {formatRealmLabel(player)} {full && '· 圆满'}
              </span>
              <span className="home-progress-num">
                <strong>{Math.floor(player.realm.cultivation).toLocaleString('zh-CN')}</strong> / {req.toLocaleString('zh-CN')}
              </span>
            </div>
            <ProgressBar value={player.realm.cultivation} max={req} tone={full ? 'jade' : 'gold'} label="修为进度" />
          </div>
          <div className="home-hud-vital">
            <Icon name="heart" size={13} /> 生命
            <ProgressBar value={player.hp} max={maxHp} tone="cinnabar" label="生命" />
            <b>{Math.floor(player.hp)}/{maxHp}</b>
          </div>
          <div className="home-hud-vital">
            <Icon name="leaf" size={13} /> 灵力
            <ProgressBar value={player.qi} max={maxQi} tone="jade" label="灵力" />
            <b>{Math.floor(player.qi)}/{maxQi}</b>
          </div>
        </div>

        <div className="home-lifespan">
          <span>
            <Icon name="hourglass" size={13} /> 余寿约 {Math.ceil(getRemainingLifespanDays(player, world.clock.absoluteDay) / 360)} 年
          </span>
          <span>第 {world.clock.absoluteDay} 日 · {formatWorldDate(world.clock.absoluteDay)}</span>
        </div>
      </section>

      <P2HomeStrip />

      {warnings.length > 0 && (
        <div className="home-warning" role="status">
          <Icon name="warning" size={14} /> {warnings.join(' ')}
        </div>
      )}

      {(bt.canAttempt || full) && (
        <div className="home-guidance">
          <span>
            <strong>破境之机</strong> · {full ? '修为已圆满，可推演破境。' : '破境条件已备，可推演破境。'}
          </span>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => navigate('cultivation')}>
            推演破境
            <Icon name="arrowRight" size={14} />
          </button>
        </div>
      )}

      <div className="home-quick-grid" role="group" aria-label="今日行事">
        <button
          type="button"
          className="home-quick-btn"
          onClick={startQuick}
          disabled={busy || full}
          data-testid="quick-cultivate"
        >
          <Icon name={quickKind === 'temper' ? 'shield' : 'moon'} size={18} />
          <strong>{ACTION_LABELS[quickKind]} · 7 日</strong>
          <small>{full ? '修为已圆满' : `约 +${quickGain} 修为`}</small>
        </button>
        <button
          type="button"
          className="home-quick-btn"
          onClick={() => void runCommand({ type: 'startAction', action: 'journey' })}
          disabled={busy}
          data-testid="quick-journey"
        >
          <Icon name="leaf" size={18} />
          <strong>尘缘历练 · 7 日</strong>
          <small>必遇一段因果</small>
        </button>
        <button
          type="button"
          className="home-quick-btn"
          onClick={() => void runCommand({ type: 'startAction', action: 'rest', days: 7 })}
          disabled={busy || (player.hp >= maxHp && player.qi >= maxQi && player.conditions.length === 0)}
          data-testid="quick-rest"
        >
          <Icon name="heart" size={18} />
          <strong>调息静养 · 7 日</strong>
          <small>回复生命与灵力</small>
        </button>
      </div>

      <div className="home-hud-links">
        <button
          type="button"
          className="btn btn-quiet btn-sm"
          onClick={() => {
            setJournalPage(0);
            setJournalOpen(true);
          }}
        >
          <Icon name="seal" size={15} /> 洞府记事 · {world.history.length}
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('character')}>
          <Icon name="user" size={15} /> 完整命簿
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={() => navigate('npcs')}>
          <Icon name="more" size={15} /> 江湖众生
        </button>
      </div>
      <span className="visually-hidden" aria-live="polite">
        每日常规约 {quickRate.toFixed(1)} 修为 · 心魔 {getHeartDemonBand(player.heartDemon).cultMult === 1 ? '无碍' : `修炼 ×${getHeartDemonBand(player.heartDemon).cultMult.toFixed(2)}`} · 事件 {recentEvents} 桩
      </span>

      {journalOpen && (
        <Modal
          onClose={() => setJournalOpen(false)}
          title="洞府记事"
          subtitle={`共 ${world.history.length} 笔 · 第 ${recent.length ? safeJournalPage + 1 : 0} 页`}
          icon="seal"
          size="sm"
          testId="home-journal-modal"
          footer={
            recent.length > 0 ? (
              <Pager page={safeJournalPage} total={journalPages} onChange={setJournalPage} label="洞府记事" testId="home-journal-pager" />
            ) : undefined
          }
        >
          {journalEntry ? (
            <article className="journal-sheet">
              <p className="journal-sheet-date">{formatWorldDate(journalEntry.day)} · 第 {journalEntry.day} 日</p>
              <h3 className="journal-sheet-title">{journalEntry.title}</h3>
              <p className="journal-sheet-body">{journalEntry.body}</p>
            </article>
          ) : (
            <p className="empty-note">命簿还空着。去修炼、历练，或只是静坐一日，都会留下痕迹。</p>
          )}
        </Modal>
      )}
    </div>
  );
}
