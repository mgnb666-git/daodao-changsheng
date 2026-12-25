import {
  EVENT_BY_ID,
  ITEM_BY_ID,
  PATH_PILL_BY_PATH,
} from '../../content';
import { ATTRIBUTE_KEYS, RESISTANCE_KEYS } from '../types';
import {
  getRealmIndexFor,
  getMaxHp,
  getDefense,
  getAttack,
  getResistances,
  getEventCheckTraitBonus,
  getEventDamageMultiplier,
  getHeartDemonGainMultiplier,
  getKarmaModifiers,
  getStageRequirement,
  getRealmFor,
} from '../character/stats';
import { addCondition, removeCondition } from '../character/conditions';
import type {
  Character,
  EventCheckDef,
  EventChoiceDef,
  EventCondition,
  EventDef,
  EventEffect,
  EventOutcomeDef,
  PendingDecision,
  PendingOption,
  RngState,
  WorldState,
} from '../types';
import { nextInt, roll100, weightedPick } from '../core/rng';
import { nextId } from '../core/ids';
import { addCultivationPct } from '../cultivation/progress';
import { addItem, addStones, canAffordStones, getStones } from '../items/assets';
import { appendHistory } from '../world/history';

// Re-export small helpers used by callers/tests without reaching into content.
export { EVENT_BY_ID };

export function getMetricValue(character: Character, metric: string): number {
  if ((ATTRIBUTE_KEYS as string[]).includes(metric)) {
    return character.primary[metric as keyof typeof character.primary] ?? 0;
  }
  if (metric === 'attack') return getAttack(character);
  if (metric === 'defense') return getDefense(character);
  if (metric.startsWith('res.')) {
    const key = metric.slice(4);
    if (RESISTANCE_KEYS.includes(key as never)) {
      return getResistances(character)[key as keyof ReturnType<typeof getResistances>] ?? 0;
    }
  }
  return 0;
}

/** Event check chance, rounded to integer percent and clamped to [5, 95]. */
export function calculateCheckChance(character: Character, check: EventCheckDef): number {
  const value = getMetricValue(character, check.metric);
  const raw =
    check.base +
    (value - check.difficulty) * check.scale +
    (character.primary.qiYun - 10) * 0.25 +
    getEventCheckTraitBonus(character);
  return Math.max(5, Math.min(95, Math.round(raw)));
}

function conditionMet(character: Character, condition: EventCondition): boolean {
  switch (condition.type) {
    case 'minRealm':
      return getRealmIndexFor(character) >= condition.realmIndex;
    case 'minHeartDemon':
      return character.heartDemon >= condition.value;
    case 'hpBelowPct':
      return (character.hp / Math.max(1, getMaxHp(character))) * 100 < condition.value;
    case 'hasAnyInjury':
      return character.conditions.length > 0;
    case 'anyOf':
      return condition.conditions.some((sub) => conditionMet(character, sub));
    default:
      return false;
  }
}

export function eventConditionsMet(character: Character, event: EventDef): boolean {
  return (event.conditions ?? []).every((condition) => conditionMet(character, condition));
}

/** Karma weakly shifts the kind of chance encounters a character draws. */
export function karmaWeightForEvent(character: Character, event: EventDef): number {
  if (event.karmaAffinity === 'good') {
    return Math.max(0.5, Math.min(1.5, 1 + character.karma / 200));
  }
  if (event.karmaAffinity === 'dark') {
    return Math.max(0.5, Math.min(1.5, 1 - character.karma / 200));
  }
  return 1;
}

export function getAvailableEvents(state: WorldState, character: Character): EventDef[] {
  const today = state.clock.absoluteDay;
  return Object.values(EVENT_BY_ID).filter((event) => {
    if (event.once && (state.eventState.seen[event.id] ?? 0) > 0) return false;
    if ((state.eventState.cooldowns[event.id] ?? 0) > today) return false;
    return eventConditionsMet(character, event);
  });
}

/** Pick and register an event on the event RNG stream. */
export function pickEvent(state: WorldState, character: Character): EventDef | null {
  const candidates = getAvailableEvents(state, character);
  if (!candidates.length) return null;
  const picked = weightedPick(
    state.rngStreams.event,
    candidates,
    (event) => event.weight * karmaWeightForEvent(character, event),
  );
  if (!picked) return null;
  state.eventState.seen[picked.id] = (state.eventState.seen[picked.id] ?? 0) + 1;
  if (picked.once) {
    state.eventState.cooldowns[picked.id] = 9999999;
  } else {
    state.eventState.cooldowns[picked.id] = state.clock.absoluteDay + picked.cooldownDays;
  }
  return picked;
}

export function buildEventDecision(state: WorldState, event: EventDef): PendingDecision {
  const character = state.characters.find((c) => c.id === state.playerId);
  if (!character) throw new Error('活动事件缺少玩家角色');
  const options: PendingOption[] = event.choices.map((choice) => {
    let disabledReason: string | undefined;
    if (choice.requireStones && !canAffordStones(state, choice.requireStones)) {
      disabledReason = `碎灵石不足（需要 ${choice.requireStones}）`;
    }
    let chanceLabel: string | undefined;
    if (choice.check) {
      chanceLabel = `${choice.check.label}检定 · 约 ${calculateCheckChance(character, choice.check)}%`;
    }
    const risky = Boolean(choice.failure) || choice.id === 'borrow';
    return {
      id: choice.id,
      label: choice.label,
      description: choice.description,
      disabledReason,
      chanceLabel,
      tone: risky ? 'risky' : 'normal',
    };
  });
  return {
    id: nextId(state, 'pending'),
    kind: 'event_choice',
    title: event.title,
    subtitle: event.subtitle,
    body: event.body,
    eventId: event.id,
    options,
  };
}

export interface EventChoiceResolution {
  event: EventDef;
  choice: EventChoiceDef;
  success: boolean;
  outcome: EventOutcomeDef;
  lines: string[];
  hpZero: boolean;
}

function applyEventDamage(state: WorldState, character: Character, raw: number): number {
  const defense = getDefense(character);
  const mitigation = Math.min(0.6, defense / (defense + 80));
  const actual = Math.max(1, Math.round(raw * (1 - mitigation) * getEventDamageMultiplier(character)));
  character.hp = Math.max(0, character.hp - actual);
  appendHistory(state, {
    kind: 'condition',
    importance: 1,
    title: '负伤',
    body: `${character.name}损失 ${actual} 点生命。`,
  });
  return actual;
}

function applyKarma(character: Character, delta: number): number {
  if (delta === 0) return 0;
  const modifiers = getKarmaModifiers(character);
  const actual = Math.round(delta * (delta > 0 ? modifiers.good : modifiers.bad));
  const before = character.karma;
  character.karma = Math.max(-100, Math.min(100, before + actual));
  return character.karma - before;
}

function applyHeartDemon(state: WorldState, character: Character, delta: number, source: string): number {
  if (delta === 0) return 0;
  const before = character.heartDemon;
  if (delta > 0) {
    const actual = Math.max(1, Math.round(delta * getHeartDemonGainMultiplier(character)));
    character.heartDemon = Math.min(100, character.heartDemon + actual);
    const gained = character.heartDemon - before;
    character.heartDemonSources.push({
      id: nextId(state, 'hds'),
      label: source,
      amount: gained,
      day: state.clock.absoluteDay,
    });
    return gained;
  }
  character.heartDemon = Math.max(0, character.heartDemon + delta);
  return character.heartDemon - before;
}

function applyEffect(
  state: WorldState,
  character: Character,
  effect: EventEffect,
  rng: RngState,
  lines: string[],
): boolean {
  let hpZero = false;
  switch (effect.type) {
    case 'cultivationPct': {
      const gained = addCultivationPct(character, effect.value);
      if (gained > 0) lines.push(`修为 +${gained}`);
      else lines.push('修为已满，未能再进');
      break;
    }
    case 'damage': {
      const actual = applyEventDamage(state, character, effect.raw);
      lines.push(`生命 −${actual}`);
      if (character.hp <= 0) hpZero = true;
      break;
    }
    case 'healPct': {
      const max = getMaxHp(character);
      const before = character.hp;
      character.hp = Math.min(max, character.hp + Math.round((max * effect.value) / 100));
      lines.push(`生命 +${character.hp - before}`);
      break;
    }
    case 'heartDemon': {
      const actual = applyHeartDemon(state, character, effect.delta, effect.source);
      if (actual !== 0) lines.push(`心魔 ${actual > 0 ? '+' : ''}${actual}`);
      break;
    }
    case 'karma': {
      const actual = applyKarma(character, effect.delta);
      if (actual !== 0) lines.push(`因果 ${actual > 0 ? '+' : ''}${actual}`);
      break;
    }
    case 'givePathPill': {
      const pillId = PATH_PILL_BY_PATH[character.method.path];
      addItem(state, pillId, effect.qty);
      lines.push(`获得 ${ITEM_BY_ID[pillId].name} ×${effect.qty}`);
      break;
    }
    case 'giveItem': {
      addItem(state, effect.defId, effect.qty);
      lines.push(`获得 ${ITEM_BY_ID[effect.defId].name} ×${effect.qty}`);
      break;
    }
    case 'addCondition': {
      const days = nextInt(rng, effect.daysMin, effect.daysMax);
      const condition = addCondition(state, character, effect.condition, days, '事件所致');
      lines.push(`获得「${condition.label}」${condition.remainingDays} 日`);
      break;
    }
    case 'removeCondition': {
      if (removeCondition(character, effect.condition)) {
        lines.push(`「${effect.condition === 'injury_light' ? '轻伤' : effect.condition}」已去`);
      }
      break;
    }
    case 'permanentAttr': {
      const realm = getRealmFor(character);
      const before = character.primary[effect.attr];
      const next = Math.min(realm.attributeCap, before + effect.delta);
      if (next > before) {
        character.primary[effect.attr] = next;
        lines.push(`${effect.attr === 'tiPo' ? '体魄' : effect.attr} +${next - before}`);
      } else if (effect.fallbackCultivationPct) {
        const gained = addCultivationPct(character, effect.fallbackCultivationPct);
        if (gained > 0) lines.push(`体魄已至当前境界上限，修为 +${gained}`);
        else lines.push('体魄已至上限');
      } else {
        lines.push('体魄已至当前境界上限');
      }
      break;
    }
    case 'stones': {
      if (effect.delta < 0) {
        const amount = Math.min(getStones(state), -effect.delta);
        addStones(state, -amount);
        lines.push(`碎灵石 −${amount}`);
      } else {
        addStones(state, effect.delta);
        lines.push(`碎灵石 +${effect.delta}`);
      }
      break;
    }
    default:
      break;
  }
  return hpZero;
}

export function applyOutcome(
  state: WorldState,
  character: Character,
  outcome: EventOutcomeDef,
  rng: RngState,
): { lines: string[]; hpZero: boolean } {
  const lines: string[] = [];
  let hpZero = false;
  for (const effect of outcome.effects) {
    if (applyEffect(state, character, effect, rng, lines)) hpZero = true;
  }
  return { lines, hpZero };
}

export function resolveEventChoice(
  state: WorldState,
  event: EventDef,
  choiceId: string,
): EventChoiceResolution {
  const character = state.characters.find((c) => c.id === state.playerId);
  if (!character) throw new Error('活动事件缺少玩家角色');
  const choice = event.choices.find((candidate) => candidate.id === choiceId);
  if (!choice) throw new Error('事件选项不存在');
  if (choice.requireStones && !canAffordStones(state, choice.requireStones)) {
    throw new Error('碎灵石不足，无法选择该选项');
  }

  let success = true;
  let outcome: EventOutcomeDef = choice.success;
  if (choice.check) {
    const chance = calculateCheckChance(character, choice.check);
    const roll = roll100(state.rngStreams.event);
    success = roll <= chance;
    outcome = success ? choice.success : choice.failure ?? choice.success;
  }

  const { lines, hpZero } = applyOutcome(state, character, outcome, state.rngStreams.event);

  appendHistory(state, {
    kind: 'event',
    importance: 2,
    title: `${event.title}${choice.check ? (success ? ' · 得手' : ' · 失意') : ''}`,
    body: `${outcome.text}${lines.length ? `\n${lines.join('；')}` : ''}`,
  });

  return { event, choice, success, outcome, lines, hpZero };
}

export function makeEventResultDecision(event: EventDef, resolution: EventChoiceResolution): PendingDecision {
  const lines = resolution.lines.length ? `\n\n${resolution.lines.join('　·　')}` : '';
  return {
    id: `result_${event.id}`,
    kind: 'event_result',
    title: event.title,
    subtitle: resolution.choice.check
      ? resolution.success
        ? '检定成功'
        : '检定失败'
      : undefined,
    body: `${resolution.outcome.text}${lines}`,
    eventId: event.id,
    tone: resolution.success ? 'good' : 'danger',
    options: [{ id: 'continue', label: '继续', tone: 'normal' }],
  };
}

export function countPendingEvents(state: WorldState): number {
  return state.pendingQueue.length + (state.pendingDecision?.kind === 'event_choice' ? 1 : 0);
}

export { getStageRequirement };
