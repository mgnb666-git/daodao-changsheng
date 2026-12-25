import { useSession } from '../../app/session';
import { getMaxHp, getMaxQi } from '../../engine/character/stats';
import { combatSkillsFor } from '../../engine/p2a/combat';
import { countItem } from '../../engine/items/assets';
import { Icon, Modal, ProgressBar } from './common';

export function CombatModal() {
  const world = useSession((s) => s.world);
  const busy = useSession((s) => s.busy);
  const runCommand = useSession((s) => s.runCommand);
  const combat = world?.p2a?.activeCombat;
  if (!world || !combat) return null;
  const player = world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
  const maxHp = getMaxHp(player);
  const maxQi = getMaxQi(player);
  const skills = combatSkillsFor(world, player.method.path);
  const pills = countItem(world, 'healing_pill');
  const act = (action: 'attack' | 'skill1' | 'skill2' | 'guard' | 'item' | 'observe' | 'flee') =>
    void runCommand({ type: 'p2CombatAction', action });
  return (
    <Modal
      title={combat.kind === 'spar' ? `切磋 · ${combat.enemy.name}` : `遭遇战 · ${combat.enemy.title}`}
      subtitle={`第 ${combat.turn} 回合 · ${combat.kind === 'spar' ? '点到为止，不伤性命' : '生死自负，可逃可守'}`}
      icon="sword"
      size="lg"
      testId="p2-combat-modal"
    >
      <div className="p2-combat">
        <div className="p2-combat-enemy card p2-card">
          <div className="p2-card-head">
            <div>
              <p className="p2-kicker">{combat.enemy.title}</p>
              <h3>{combat.enemy.name}</h3>
            </div>
            <span className="p2-tag p2-tag--warn">{combat.enemy.ai === 'beast' ? '野兽' : combat.enemy.ai === 'bandit' ? '劫匪' : '修士'}</span>
          </div>
          <p className="p2-muted">{combat.enemy.description}</p>
          <div className="p2-combat-bar">
            <span>敌方生命 {combat.enemy.hp} / {combat.enemy.maxHp}</span>
            <ProgressBar value={combat.enemy.hp} max={combat.enemy.maxHp} />
          </div>
          <p className="p2-meta">攻击 {combat.enemy.attack} · 防御 {combat.enemy.defense} · 招式「{combat.enemy.skillName}」</p>
        </div>

        <div className="p2-combat-player">
          <div className="p2-combat-bar">
            <span>你的生命 {Math.ceil(player.hp)} / {maxHp}</span>
            <ProgressBar value={player.hp} max={maxHp} tone="cinnabar" />
          </div>
          <div className="p2-combat-bar">
            <span>你的灵力 {Math.ceil(player.qi)} / {maxQi}</span>
            <ProgressBar value={player.qi} max={maxQi} tone="jade" />
          </div>
        </div>

        <div className="p2-combat-log" data-testid="p2-combat-log" aria-live="polite">
          {combat.log.slice(-6).map((line, index) => (
            <p key={`${combat.turn}-${index}`}>{line}</p>
          ))}
        </div>

        <div className="p2-combat-actions" role="group" aria-label="战斗行动">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act('attack')} data-testid="p2-combat-attack">
            <Icon name="sword" size={17} /> 普攻
          </button>
          {skills.map((skill) => (
            <button
              key={skill.id}
              type="button"
              className="btn btn-secondary"
              disabled={busy || player.qi < skill.qiCost}
              onClick={() => act(skill.id)}
              data-testid={`p2-combat-${skill.id}`}
              title={skill.description}
            >
              {skill.name} · {skill.qiCost} 灵力
            </button>
          ))}
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => act('guard')} data-testid="p2-combat-guard">
            <Icon name="shield" size={17} /> 守势
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy || pills <= 0} onClick={() => act('item')} data-testid="p2-combat-item">
            <Icon name="heart" size={17} /> 回春丹 ×{pills}
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => act('observe')} data-testid="p2-combat-observe">
            <Icon name="eye" size={17} /> 观察
          </button>
          <button type="button" className="btn btn-quiet" disabled={busy} onClick={() => act('flee')} data-testid="p2-combat-flee">
            {combat.kind === 'spar' ? '拱手告退' : '伺机逃跑'}
          </button>
        </div>
        <p className="p2-hint">
          普攻稳定、技能耗灵力、守势减伤并回气、观察可看清对手并减伤；普通遭遇不致死，败退会重伤并遗失少许灵石。战斗回合不推进世界时间，可随时刷新继续。
        </p>
      </div>
    </Modal>
  );
}
