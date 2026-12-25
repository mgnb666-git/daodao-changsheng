import { ITEM_BY_ID } from '../../content';
import type {
  ActionKind,
  ActionPlan,
  Character,
  Command,
  DispatchResult,
  ItemDefId,
  WorldState,
} from '../types';
import { nextId } from '../core/ids';
import { roll100 } from '../core/rng';
import {
  getClarifyMultiplier,
  getCultivationRate,
  getHeartDemonGainMultiplier,
  getLifespanEndDay,
  getMaxHp,
  getMaxQi,
  getPillEffectMultiplier,
  getPhysiqueFor,
  getRealmFor,
  getStageRequirement,
} from '../character/stats';
import {
  halveConditionDurations,
  removeCondition,
  tickConditions,
} from '../character/conditions';
import {
  addCultivationRaw,
  isCultivationFull,
  roundCultivation,
} from './progress';
import {
  analyzeBreakthrough,
  resolveBreakthrough,
  type BreakthroughOptions,
} from './breakthrough';
import { buildEventDecision, getAvailableEvents, pickEvent } from '../events/events';
import { countItem, removeItem } from '../items/assets';
import { appendHistory } from '../world/history';
import { getPlayerCharacter, setEnding } from '../world/ending';

export const ACTION_DURATIONS: Record<ActionKind, number[]> = {
  meditate: [1, 7, 30],
  seclusion: [30, 90, 180, 360],
  temper: [1, 7, 30],
  clarify: [1, 7, 30],
  rest: [7, 30],
  journey: [7],
  takePill: [1],
  breakthrough: [1, 3],
};

export const ACTION_LABELS: Record<ActionKind, string> = {
  meditate: '打坐',
  seclusion: '闭关',
  temper: '淬体',
  clarify: '澄心',
  rest: '调息静养',
  journey: '尘缘历练',
  takePill: '服丹',
  breakthrough: '破境',
};

export const RANDOM_EVENT_CHANCE: Partial<Record<ActionKind, number>> = {
  meditate: 30,
  seclusion: 30,
  temper: 30,
  clarify: 20,
};

export const EVENT_ELIGIBLE_ACTIONS: ActionKind[] = ['meditate', 'seclusion', 'temper', 'clarify'];

function reject(message: string): DispatchResult {
  return { ok: false, message, stoppedReason: 'rejected' };
}

function result(
  ok: boolean,
  message: string,
  stoppedReason: DispatchResult['stoppedReason'],
  autoStopped = false,
): DispatchResult {
  return { ok, message, stoppedReason, autoStopped: autoStopped || undefined };
}

export function getClarifyReduction(character: Character): number {
  const base = 1.2 + (character.primary.wuXing - 10) * 0.06 + (character.primary.xinJing - 10) * 0.1;
  return Math.max(1, Math.round(base * getClarifyMultiplier(character)));
}

function addHeartDemonFromAction(state: WorldState, character: Character, amount: number, source: string): number {
  if (amount <= 0) return 0;
  const before = character.heartDemon;
  const actual = Math.max(1, Math.round(amount * getHeartDemonGainMultiplier(character)));
  character.heartDemon = Math.min(100, character.heartDemon + actual);
  const gained = character.heartDemon - before;
  if (gained) {
    character.heartDemonSources.push({
      id: nextId(state, 'hds'),
      label: source,
      amount: gained,
      day: state.clock.absoluteDay,
    });
  }
  return gained;
}

function recoverDaily(character: Character, kind: ActionKind): void {
  const maxHp = getMaxHp(character);
  const maxQi = getMaxQi(character);
  let hpPct = 0.01;
  let qiPct = 0.05;
  if (kind === 'seclusion') qiPct = 0.08;
  if (kind === 'clarify') {
    hpPct = 0.02;
    qiPct = 0.05;
  }
  if (kind === 'rest') {
    hpPct = 0.06;
    qiPct = 0.12;
  }
  character.hp = Math.min(maxHp, character.hp + Math.max(1, Math.ceil(maxHp * hpPct)));
  character.qi = Math.min(maxQi, character.qi + Math.max(1, Math.ceil(maxQi * qiPct)));
}

function hasSevereStopCondition(character: Character): boolean {
  return character.conditions.some((condition) =>
    ['injury_heavy', 'meridian_damage', 'qi_deviation'].includes(condition.type),
  );
}

function shouldStopNow(character: Character, action: ActionPlan): boolean {
  if (['meditate', 'seclusion', 'temper'].includes(action.kind) && isCultivationFull(character)) return true;
  if (action.kind === 'seclusion' && (character.heartDemon >= 60 || hasSevereStopCondition(character))) return true;
  if (action.kind === 'clarify' && character.heartDemon <= 0) return true;
  return false;
}

function applyPillToxicity(character: Character, toxicity: number): number {
  if (toxicity <= 0) return 0;
  const mult = getPhysiqueFor(character).pillToxicityMult;
  const actual = Math.max(1, Math.round(toxicity * mult));
  const before = character.pillToxicity;
  character.pillToxicity = Math.min(100, character.pillToxicity + actual);
  return character.pillToxicity - before;
}

/** Validate that a pill can be taken right now (before time is spent). */
export function canTakePill(state: WorldState, character: Character, defId: ItemDefId): string | null {
  const def = ITEM_BY_ID[defId];
  if (!def) return '没有这种丹药。';
  if (countItem(state, defId) < 1) return `行囊中没有${def.name}。`;
  if (def.kind === 'breakthrough_pill') return '筑基丹须在炼气→筑基的突破中服用，不能随意吞服。';
  if (def.kind === 'cultivation_pill') {
    if (def.path !== character.method.path) {
      return `${def.name}只适用于${def.path === 'qi' ? '引气' : '体修'}路径。`;
    }
    if (isCultivationFull(character)) return '修为已经圆满，先破境再服药更稳妥。';
  }
  if (def.kind === 'healing_pill') {
    const needsHealing =
      character.hp < getMaxHp(character) ||
      character.conditions.some((condition) => ['injury_light', 'injury_heavy', 'meridian_damage'].includes(condition.type));
    if (!needsHealing) return '气血充盈，并无伤势，无需服用回春丹。';
  }
  if (def.kind === 'calming_pill') {
    if (character.heartDemon <= 0) return '心魔已净，无需清心丹。';
  }
  return null;
}

export function applyPillEffect(state: WorldState, character: Character, defId: ItemDefId): string {
  const def = ITEM_BY_ID[defId];
  if (!def) throw new Error('未知丹药');
  if (!removeItem(state, defId, 1)) throw new Error('丹药数量不足');
  const lines: string[] = [];
  if (def.kind === 'cultivation_pill') {
    const req = getStageRequirement(character);
    const raw = Math.max(1, Math.round((req * (def.cultivationPct ?? 0) * getPillEffectMultiplier(character)) / 100));
    const gained = addCultivationRaw(character, raw);
    lines.push(`修为 +${gained}`);
  } else if (def.kind === 'healing_pill') {
    const maxHp = getMaxHp(character);
    const before = character.hp;
    character.hp = Math.min(maxHp, character.hp + Math.round((maxHp * (def.healPct ?? 0)) / 100));
    const lightRemoved = removeCondition(character, 'injury_light');
    halveConditionDurations(character, ['injury_heavy', 'meridian_damage']);
    lines.push(`生命 +${character.hp - before}`);
    if (lightRemoved) lines.push('轻伤已去');
    if (character.conditions.some((c) => ['injury_heavy', 'meridian_damage'].includes(c.type))) {
      lines.push('重伤/经脉受损的余日已减半');
    }
  } else if (def.kind === 'calming_pill') {
    const before = character.heartDemon;
    character.heartDemon = Math.max(0, character.heartDemon - (def.calmAmount ?? 0));
    lines.push(`心魔 −${before - character.heartDemon}`);
  }
  const tox = applyPillToxicity(character, def.toxicity);
  if (tox > 0) lines.push(`丹毒 +${tox}`);
  return `服下${def.name}。${lines.join('；')}。`;
}

function startTakePill(state: WorldState, character: Character, defId: ItemDefId): DispatchResult {
  const err = canTakePill(state, character, defId);
  if (err) return reject(err);
  const action: ActionPlan = {
    id: nextId(state, 'act'),
    kind: 'takePill',
    label: `服丹 · ${ITEM_BY_ID[defId].name}`,
    totalDays: 1,
    elapsedDays: 0,
    startedDay: state.clock.absoluteDay,
    data: { pillDefId: defId },
  };
  state.currentAction = action;
  return advanceCurrentAction(state);
}

function startBreakthrough(state: WorldState, character: Character, cmd: Extract<Command, { type: 'startAction' }>): DispatchResult {
  const options: BreakthroughOptions = {
    useFoundationPill: Boolean(cmd.useFoundationPill),
    force: Boolean(cmd.force),
  };
  const info = analyzeBreakthrough(state, character, options);
  if (!info.canAttempt) return reject(info.reasons.join('；'));
  if (cmd.force && !info.isMajor) return reject('小境突破无需强行冲关。');
  if (cmd.useFoundationPill) {
    if (!info.canUseFoundationPill) return reject('筑基丹只能在炼气→筑基时使用。');
    if (!removeItem(state, 'foundation_pill', 1)) return reject('行囊中没有筑基丹。');
  }
  character.qi = Math.max(0, character.qi - info.qiCost);
  const duration = info.isMajor ? 3 : 1;
  state.currentAction = {
    id: nextId(state, 'act'),
    kind: 'breakthrough',
    label: info.isMajor ? '大境突破' : '小境突破',
    totalDays: duration,
    elapsedDays: 0,
    startedDay: state.clock.absoluteDay,
    data: {
      minor: !info.isMajor,
      targetRealmId: info.targetRealmId,
      targetStageIndex: info.targetStageIndex,
      useFoundationPill: options.useFoundationPill,
      force: options.force,
    },
  };
  return advanceCurrentAction(state);
}

function startNormalAction(
  state: WorldState,
  character: Character,
  kind: Exclude<ActionKind, 'takePill' | 'breakthrough'>,
  days: number,
): DispatchResult {
  if (!ACTION_DURATIONS[kind].includes(days)) return reject('行动时长不合法。');
  if (kind === 'meditate') {
    if (character.method.path === 'body') return reject('无灵根无法打坐引气，请改用“淬体”或“闭关”淬炼肉身。');
    if (isCultivationFull(character)) return reject('修为已经圆满，先寻求破境吧。');
  }
  if (kind === 'seclusion' || kind === 'temper') {
    if (isCultivationFull(character)) return reject('修为已经圆满，先寻求破境吧。');
  }
  if (kind === 'clarify' && character.heartDemon <= 0) return reject('心魔已净，此时无需澄心。');
  if (kind === 'rest') {
    const maxHp = getMaxHp(character);
    const maxQi = getMaxQi(character);
    if (character.hp >= maxHp && character.qi >= maxQi && character.conditions.length === 0) {
      return reject('身心无恙，不必静养。');
    }
  }
  if (kind === 'journey') days = 7;

  const action: ActionPlan = {
    id: nextId(state, 'act'),
    kind,
    label: `${ACTION_LABELS[kind]} · ${days} 日`,
    totalDays: days,
    elapsedDays: 0,
    startedDay: state.clock.absoluteDay,
    data: {},
  };
  state.currentAction = action;
  return advanceCurrentAction(state);
}

export function startAction(state: WorldState, command: Extract<Command, { type: 'startAction' }>): DispatchResult {
  const character = getPlayerCharacter(state);
  if (state.ending) return reject('此世已终，无法再行动。');
  if (state.pendingDecision) return reject('尚有未了之事，需要先作出选择。');
  if (state.currentAction) return reject('当前正在行动中，请先完成或停止当前行动。');

  const kind = command.action;
  if (!ACTION_DURATIONS[kind]) return reject('未知行动。');
  if (kind === 'takePill') {
    if (!command.pillDefId) return reject('请指定要服用的丹药。');
    return startTakePill(state, character, command.pillDefId);
  }
  if (kind === 'breakthrough') {
    return startBreakthrough(state, character, command);
  }
  const days = command.days ?? ACTION_DURATIONS[kind][0];
  return startNormalAction(state, character, kind, days);
}

export function cancelAction(state: WorldState): DispatchResult {
  if (!state.currentAction) return reject('当前没有进行中的行动。');
  if (state.pendingDecision) return reject('尚有未了之事，需先处理当前事件。');
  const label = state.currentAction.label;
  state.currentAction = null;
  return result(true, `已停止「${label}」。已消耗的时间与所得不会退回。`, 'completed');
}

function tickDailyVitals(character: Character, kind: ActionKind): void {
  tickConditions(character, kind === 'rest' ? 1 : 0);
  recoverDaily(character, kind);
  character.pillToxicity = Math.max(0, character.pillToxicity - 1);
}

function finishEnding(state: WorldState, cause: 'lifespan' | 'hp_zero' | 'breakthrough_death'): DispatchResult {
  const ending = setEnding(state, cause);
  return result(false, ending.title, 'ending');
}

/**
 * Advance the current ActionPlan by at most one checkpoint (<=30 days).
 * Callers (app auto-loop or tests) repeat while `currentAction` remains and
 * there is no pending decision / ending.
 */
export function advanceCurrentAction(state: WorldState): DispatchResult {
  const character = getPlayerCharacter(state);
  const action = state.currentAction;
  if (!action) return reject('当前没有进行中的行动。');
  if (state.pendingDecision) return reject('尚有未了之事，需要先作出选择。');
  if (state.ending) return reject('此世已终，无法再行动。');

  if (shouldStopNow(character, action)) {
    state.currentAction = null;
    const message =
      action.kind === 'clarify'
        ? '心魔已净，你自行收功。'
        : action.kind === 'seclusion' && (character.heartDemon >= 60 || hasSevereStopCondition(character))
          ? '体内气机紊乱，你不得不提前出关。'
          : '修为已至圆满，你自行收功。';
    return result(true, message, 'completed', true);
  }

  const chunkDays = Math.min(30, action.totalDays - action.elapsedDays);
  if (chunkDays <= 0) {
    state.currentAction = null;
    return result(true, '行动结束。', 'completed');
  }

  let processed = 0;
  let gainedHeartDemon = 0;
  let raisedBody = false;
  let autoStopped = false;
  const startCultivation = character.realm.cultivation;

  for (let dayIndex = 0; dayIndex < chunkDays; dayIndex++) {
    state.clock.absoluteDay += 1;
    action.elapsedDays += 1;
    processed += 1;

    if (state.clock.absoluteDay >= getLifespanEndDay(character)) {
      return finishEnding(state, 'lifespan');
    }

    if (action.kind === 'meditate') {
      addCultivationRaw(character, roundCultivation(getCultivationRate(character, 'meditate')));
    } else if (action.kind === 'seclusion') {
      addCultivationRaw(character, roundCultivation(getCultivationRate(character, 'seclusion')));
      character.seclusionDays += 1;
      if (character.seclusionDays % 30 === 0) {
        gainedHeartDemon += addHeartDemonFromAction(state, character, 1, '久闭生妄');
      }
    } else if (action.kind === 'temper') {
      addCultivationRaw(character, roundCultivation(getCultivationRate(character, 'temper')));
      character.bodyTemperDays += 1;
      if (character.bodyTemperDays % 30 === 0) {
        const realm = getRealmFor(character);
        if (character.primary.tiPo < realm.attributeCap) {
          character.primary.tiPo += 1;
          raisedBody = true;
        }
      }
    } else if (action.kind === 'clarify') {
      const reduction = getClarifyReduction(character);
      character.heartDemon = Math.max(0, character.heartDemon - reduction);
    }

    tickDailyVitals(character, action.kind);

    if (character.hp <= 0) {
      return finishEnding(state, 'hp_zero');
    }

    if (action.kind === 'meditate' || action.kind === 'seclusion' || action.kind === 'temper') {
      if (isCultivationFull(character)) {
        autoStopped = true;
        break;
      }
    }
    if (action.kind === 'seclusion' && (character.heartDemon >= 60 || hasSevereStopCondition(character))) {
      autoStopped = true;
      break;
    }
    if (action.kind === 'clarify' && character.heartDemon <= 0) {
      autoStopped = true;
      break;
    }
  }

  const completed = action.elapsedDays >= action.totalDays || autoStopped;
  const actionKind = action.kind;

  if (actionKind === 'takePill' && completed) {
    const pillDefId = action.data.pillDefId;
    if (pillDefId) {
      const pillMessage = applyPillEffect(state, character, pillDefId);
      state.currentAction = null;
      return result(true, pillMessage, 'completed', false);
    }
  }

  if (actionKind === 'breakthrough' && completed) {
    const options: BreakthroughOptions = {
      useFoundationPill: Boolean(action.data.useFoundationPill),
      force: Boolean(action.data.force),
    };
    state.currentAction = null;
    const res = resolveBreakthrough(state, character, options);
    if (res.death || character.hp <= 0) {
      return finishEnding(state, res.death ? 'breakthrough_death' : 'hp_zero');
    }
    state.pendingDecision = {
      id: nextId(state, 'pending'),
      kind: 'breakthrough_result',
      title: res.title,
      subtitle: `${res.oldRealmLabel} → ${res.newRealmLabel}`,
      body: res.body,
      options: [{ id: 'continue', label: '继续', tone: 'normal' }],
      tone: res.success ? 'good' : 'danger',
    };
    return result(true, res.success ? '破境成功。' : '破境未成。', 'pending');
  }

  if (completed) state.currentAction = null;

  // Event opportunity after the chunk/action.
  if (actionKind === 'journey' && completed) {
    const event = pickEvent(state, character);
    if (event) {
      state.pendingDecision = buildEventDecision(state, event);
      return result(true, `${event.title}……`, 'pending');
    }
    appendHistory(state, {
      kind: 'milestone',
      importance: 1,
      title: '尘缘一行',
      body: '你沿山径走了一遭，风清云淡，未遇奇事。',
    });
    return result(true, '尘缘历练 7 日：四下无事，唯觉心境稍宽。', 'completed', false);
  }

  const eventChance = RANDOM_EVENT_CHANCE[actionKind];
  if (eventChance && processed >= 30) {
    const available = getAvailableEvents(state, character);
    if (available.length > 0) {
      const roll = roll100(state.rngStreams.event);
      if (roll <= eventChance) {
        const event = pickEvent(state, character);
        if (event) {
          state.pendingDecision = buildEventDecision(state, event);
          return result(true, `途中似有所遇：${event.title}……`, 'pending');
        }
      }
    }
  }

  const gained = Math.round((character.realm.cultivation - startCultivation) * 10) / 10;
  const heartText = gainedHeartDemon > 0 ? `，心魔 +${gainedHeartDemon}` : '';
  const baseMessage = (() => {
    if (actionKind === 'journey') return `尘缘历练 ${action.elapsedDays} 日，未遇奇事。`;
    if (actionKind === 'rest') return `调息静养 ${action.elapsedDays} 日，气血与灵力渐复。`;
    if (actionKind === 'clarify') return `澄心 ${action.elapsedDays} 日，心魔渐退${character.heartDemon === 0 ? '，灵台清明' : ''}。`;
    if (actionKind === 'meditate') return `打坐 ${action.elapsedDays} 日，修为 +${Math.max(0, gained)}。`;
    if (actionKind === 'seclusion') return `闭关 ${action.elapsedDays} 日，修为 +${Math.max(0, gained)}${heartText}。`;
    if (actionKind === 'temper') return `淬体 ${action.elapsedDays} 日，修为 +${Math.max(0, gained)}${raisedBody ? '，体魄 +1' : ''}。`;
    return `${ACTION_LABELS[actionKind]}完成。`;
  })();

  if (completed) {
    return result(
      true,
      `${baseMessage}${autoStopped ? ' 已自行收功。' : ''}`,
      'completed',
      autoStopped,
    );
  }
  return result(true, baseMessage, 'checkpoint', false);
}

export function continueCurrentAction(state: WorldState): DispatchResult {
  if (!state.currentAction) return reject('当前没有进行中的行动。');
  return advanceCurrentAction(state);
}

export function getActionDurationLabel(kind: ActionKind, days: number): string {
  return `${ACTION_LABELS[kind]} · ${days} 日`;
}
