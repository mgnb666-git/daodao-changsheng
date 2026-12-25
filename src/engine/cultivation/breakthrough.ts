import { REALM_BY_ID, nextRealmId } from '../../content';
import type {
  BreakthroughInfo,
  Character,
  RealmId,
  WorldState,
} from '../types';
import { nextId } from '../core/ids';
import { nextInt, roll100 } from '../core/rng';
import { addCondition } from '../character/conditions';
import {
  CONDITION_DEFS,
  getConditionBreakthroughPenalty,
  getHeartDemonBand,
  getHeartDemonGainMultiplier,
  getMaxHp,
  getMaxQi,
  getStageRequirement,
  getTraitTotals,
  getPhysiqueFor,
  getRealmFor,
  hasBlockingCondition,
} from '../character/stats';
import { countItem } from '../items/assets';
import { appendHistory } from '../world/history';

export interface BreakthroughOptions {
  useFoundationPill?: boolean;
  force?: boolean;
}

function nextTarget(character: Character): {
  isMajor: boolean;
  targetRealmId: RealmId;
  targetStageIndex: number;
  baseChance: number;
  hasTarget: boolean;
} {
  const realm = getRealmFor(character);
  const stageIndex = character.realm.stageIndex;
  if (stageIndex + 1 < realm.stages.length) {
    return {
      isMajor: false,
      targetRealmId: realm.id,
      targetStageIndex: stageIndex + 1,
      baseChance: 85,
      hasTarget: true,
    };
  }
  const nextRealm = nextRealmId(realm.id);
  if (!nextRealm || realm.majorBreakthroughBase === null) {
    return {
      isMajor: false,
      targetRealmId: realm.id,
      targetStageIndex: stageIndex,
      baseChance: 0,
      hasTarget: false,
    };
  }
  return {
    isMajor: true,
    targetRealmId: nextRealm,
    targetStageIndex: 0,
    baseChance: realm.majorBreakthroughBase,
    hasTarget: true,
  };
}

function canUseFoundationPill(character: Character, isMajor: boolean, targetRealmId: RealmId): boolean {
  return isMajor && character.realm.realmId === 'qi_refining' && targetRealmId === 'foundation';
}

export function computeBreakthroughChance(
  character: Character,
  options: BreakthroughOptions = {},
): { chance: number; breakdown: { label: string; value: number }[]; isMajor: boolean; hasTarget: boolean; targetRealmId: RealmId; targetStageIndex: number; baseChance: number } {
  const target = nextTarget(character);
  if (!target.hasTarget) {
    return { chance: 0, breakdown: [], ...target };
  }
  const band = getHeartDemonBand(character.heartDemon);
  const traits = getTraitTotals(character.traitIds);
  const physique = getPhysiqueFor(character);
  const methodBonus = target.isMajor ? character.method.majorBreakthroughBonus : 0;
  const physiqueBonus = target.isMajor ? physique.majorBreakthroughPct : physique.minorBreakthroughPct;
  const traitBonus = target.isMajor ? traits.majorBreakthroughPct : traits.minorBreakthroughPct;
  const pillBonus = options.useFoundationPill && canUseFoundationPill(character, target.isMajor, target.targetRealmId) ? 20 : 0;
  const forceBonus = options.force && target.isMajor ? 10 : 0;
  const heartPenalty = band.breakthroughPenalty >= 100 ? 100 : band.breakthroughPenalty;
  const conditionPenalty = getConditionBreakthroughPenalty(character);
  const toxicityPenalty = Math.min(12, Math.floor(character.pillToxicity * 0.1));

  const breakdown: { label: string; value: number }[] = [];
  breakdown.push({ label: '境界基础', value: target.baseChance });
  const wisdom = Math.round((character.primary.wuXing - 10) * 0.35 * 10) / 10;
  const root = Math.round((character.primary.genGu - 10) * 0.2 * 10) / 10;
  const mind = Math.round((character.primary.xinJing - 10) * 0.3 * 10) / 10;
  const luck = Math.round((character.primary.qiYun - 10) * 0.15 * 10) / 10;
  if (wisdom) breakdown.push({ label: '悟性', value: wisdom });
  if (root) breakdown.push({ label: '根骨', value: root });
  if (mind) breakdown.push({ label: '心境', value: mind });
  if (luck) breakdown.push({ label: '气运', value: luck });
  if (methodBonus) breakdown.push({ label: '法门契合', value: methodBonus });
  if (physiqueBonus) breakdown.push({ label: '体质', value: physiqueBonus });
  if (traitBonus) breakdown.push({ label: '性格', value: traitBonus });
  if (pillBonus) breakdown.push({ label: '筑基丹', value: pillBonus });
  if (forceBonus) breakdown.push({ label: '强行冲关', value: forceBonus });
  if (heartPenalty) breakdown.push({ label: '心魔', value: -heartPenalty });
  if (conditionPenalty) breakdown.push({ label: '伤势等', value: -conditionPenalty });
  if (toxicityPenalty) breakdown.push({ label: '丹毒', value: -toxicityPenalty });

  const raw = breakdown.reduce((sum, item) => sum + item.value, 0);
  const chance = Math.max(1, Math.min(95, Math.round(raw * 10) / 10));
  return {
    chance,
    breakdown,
    ...target,
  };
}

export function analyzeBreakthrough(state: WorldState, character: Character, options: BreakthroughOptions = {}): BreakthroughInfo {
  const target = nextTarget(character);
  const qiCost = target.isMajor ? Math.ceil(getMaxQi(character) * 0.25) : Math.ceil(getMaxQi(character) * 0.1);
  const reasons: string[] = [];
  if (!target.hasTarget) reasons.push('大罗已是此世修行之巅，前路只余合道。');
  const req = getStageRequirement(character);
  if (character.realm.cultivation < req - 1e-9) reasons.push('修为尚未圆满');
  if (character.heartDemon >= 100) reasons.push('心魔满盈，已入魔障，无法破境');
  const blocking = hasBlockingCondition(character);
  if (blocking) reasons.push(`身负「${CONDITION_DEFS[blocking].label}」，需先调养`);
  if (character.qi < qiCost) reasons.push(`灵力不足（需 ${qiCost}）`);
  if (character.hp <= 0) reasons.push('生命垂危，无法行功');
  if (options.useFoundationPill) {
    if (!canUseFoundationPill(character, target.isMajor, target.targetRealmId)) {
      reasons.push('筑基丹只能用于炼气→筑基的大境突破');
    } else if (countItem(state, 'foundation_pill') < 1) {
      reasons.push('行囊中没有筑基丹');
    }
  }
  const calc = computeBreakthroughChance(character, options);
  const owned = countItem(state, 'foundation_pill');
  return {
    canAttempt: reasons.length === 0,
    reasons,
    isMajor: target.isMajor,
    targetRealmId: target.targetRealmId,
    targetStageIndex: target.targetStageIndex,
    stageRequirement: req,
    chance: calc.chance,
    chanceBreakdown: calc.breakdown,
    qiCost,
    baseChance: target.baseChance,
    canUseFoundationPill: canUseFoundationPill(character, target.isMajor, target.targetRealmId),
    foundationPillOwned: owned,
    minor: !target.isMajor,
  };
}

interface FailureWeights {
  cultivationLoss?: number;
  light?: number;
  heavy?: number;
  meridian?: number;
  lifespan?: number;
  heartDemon?: number;
  qiDeviation?: number;
  death?: number;
}

const FAILURE_TABLES: Record<number, FailureWeights> = {
  1: { cultivationLoss: 35, light: 25, heavy: 10, meridian: 15, lifespan: 10, heartDemon: 5 },
  2: { cultivationLoss: 25, heavy: 20, meridian: 20, lifespan: 15, heartDemon: 10, qiDeviation: 10 },
  3: { heavy: 20, meridian: 15, lifespan: 10, heartDemon: 10, qiDeviation: 35, death: 10 },
};

function pickFailureKind(weights: FailureWeights, roll: number): keyof FailureWeights {
  let remaining = roll;
  const order: (keyof FailureWeights)[] = [
    'cultivationLoss',
    'light',
    'heavy',
    'meridian',
    'lifespan',
    'heartDemon',
    'qiDeviation',
    'death',
  ];
  for (const key of order) {
    const weight = weights[key] ?? 0;
    if (remaining <= weight && weight > 0) return key;
    remaining -= weight;
  }
  return 'cultivationLoss';
}

function addHeartDemonOnFailure(state: WorldState, character: Character, amount: number, source: string): number {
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

function failureDamageMultiplier(character: Character): number {
  const traits = getTraitTotals(character.traitIds);
  return Math.max(0.3, 1 + traits.failureDamagePct / 100);
}

export interface BreakthroughResult {
  success: boolean;
  title: string;
  body: string;
  hpZero: boolean;
  death: boolean;
  oldRealmLabel: string;
  newRealmLabel: string;
}

/**
 * Resolve a completed breakthrough action. The qi cost / foundation pill were
 * already paid when the action started. Rolls use the dedicated breakthrough stream.
 */
export function resolveBreakthrough(
  state: WorldState,
  character: Character,
  options: BreakthroughOptions,
): BreakthroughResult {
  const calc = computeBreakthroughChance(character, options);
  const realm = getRealmFor(character);
  const oldRealmLabel = `${realm.name}·${realm.stages[character.realm.stageIndex]}`;
  const roll = roll100(state.rngStreams.breakthrough);
  const success = roll <= calc.chance;
  let newRealmLabel = oldRealmLabel;
  let title = success ? '破境成功' : '破境未成';
  let body = '';
  let hpZero = false;
  let death = false;

  if (success) {
    if (!calc.isMajor) {
      character.realm.stageIndex = calc.targetStageIndex;
      character.realm.cultivation = 0;
      const newRealm = getRealmFor(character);
      newRealmLabel = `${newRealm.name}·${newRealm.stages[character.realm.stageIndex]}`;
      body = `你依着法门运转周天，最后一缕滞涩被冲开，气机归于圆满。\n\n境界：${oldRealmLabel} → ${newRealmLabel}`;
    } else {
      const target = REALM_BY_ID[calc.targetRealmId];
      const targetRealm = target;
      character.realm.realmId = calc.targetRealmId;
      character.realm.stageIndex = 0;
      character.realm.cultivation = 0;
      // Apply the frozen major-realm growth package, clamped to the new cap.
      for (const key of Object.keys(targetRealm.majorGrowth) as (keyof typeof targetRealm.majorGrowth)[]) {
        const growth = targetRealm.majorGrowth[key] ?? 0;
        character.primary[key] = Math.min(
          targetRealm.attributeCap,
          character.primary[key] + growth,
        );
      }
      character.hp = getMaxHp(character);
      character.qi = getMaxQi(character);
      newRealmLabel = `${target.name}·${target.stages[0]}`;
      body = `天地灵气如潮涌入，旧境桎梏寸寸崩开。你睁开眼时，已是另一番天地。\n\n境界：${oldRealmLabel} → ${newRealmLabel}\n寿元上限：${realm.lifespanYears} 年 → ${target.lifespanYears} 年`;
    }
    appendHistory(state, {
      kind: 'breakthrough',
      importance: 4,
      title: `${character.name}破境：${newRealmLabel}`,
      body,
    });
    return { success: true, title, body, hpZero, death, oldRealmLabel, newRealmLabel };
  }

  // Failure resolution.
  const gap = roll - calc.chance;
  const req = getStageRequirement(character);
  title = '破境未成';
  const damageMult = failureDamageMultiplier(character);

  if (!calc.isMajor) {
    const lossPct = nextInt(state.rngStreams.breakthrough, 15, 30);
    const loss = Math.min(character.realm.cultivation, Math.round((req * lossPct) / 100));
    character.realm.cultivation = Math.max(0, Math.round((character.realm.cultivation - loss) * 10) / 10);
    const extraRoll = roll100(state.rngStreams.breakthrough);
    const lines = [`修为倒退 ${loss}（−${lossPct}% 当前小境需求）`];
    if (extraRoll <= 20) {
      const days = nextInt(state.rngStreams.breakthrough, 2, 4);
      const cond = addCondition(state, character, 'injury_light', Math.round(days * damageMult), '小境突破失败');
      lines.push(`气血翻涌，获得「${cond.label}」${cond.remainingDays} 日`);
    } else if (extraRoll <= 30) {
      const gained = addHeartDemonOnFailure(state, character, 2, '小境突破失败');
      if (gained) lines.push(`心神不宁，心魔 +${gained}`);
    }
    body = `你强行收束紊乱的灵力，却终究差了一线。经脉隐隐作痛，修为也退了一截。\n\n${lines.join('\n')}`;
    appendHistory(state, {
      kind: 'breakthrough',
      importance: 3,
      title: `${character.name}破境未成：${oldRealmLabel}`,
      body,
    });
    return { success: false, title, body, hpZero, death, oldRealmLabel, newRealmLabel };
  }

  // Major-realm failure: tier by risk factors, then weighted outcome table.
  const tier = Math.max(
    1,
    Math.min(
      3,
      1 +
        (options.force ? 1 : 0) +
        (character.heartDemon >= 60 ? 1 : 0) +
        (gap >= 25 ? 1 : 0) -
        (options.useFoundationPill ? 1 : 0),
    ),
  );
  const outcomeRoll = roll100(state.rngStreams.breakthrough);
  const kind = pickFailureKind(FAILURE_TABLES[tier], outcomeRoll);
  const lines: string[] = [];

  switch (kind) {
    case 'cultivationLoss': {
      const loss = Math.min(character.realm.cultivation, Math.round(req * 0.3));
      character.realm.cultivation = Math.max(0, Math.round((character.realm.cultivation - loss) * 10) / 10);
      lines.push(`修为倒退 ${loss}（当前小境需求的 30%）`);
      break;
    }
    case 'light': {
      const days = Math.round(nextInt(state.rngStreams.breakthrough, 2, 5) * damageMult);
      const cond = addCondition(state, character, 'injury_light', days, '大境突破失败');
      lines.push(`道基震动，获得「${cond.label}」${cond.remainingDays} 日`);
      break;
    }
    case 'heavy': {
      const days = Math.round(nextInt(state.rngStreams.breakthrough, 10, 20) * damageMult);
      const hpLoss = Math.floor(getMaxHp(character) * 0.15 * damageMult);
      character.hp = Math.max(0, character.hp - hpLoss);
      if (character.hp <= 0) hpZero = true;
      const cond = addCondition(state, character, 'injury_heavy', days, '大境突破失败');
      lines.push(`气血逆冲，重伤 ${cond.remainingDays} 日，生命 −${hpLoss}`);
      break;
    }
    case 'meridian': {
      const days = Math.round(nextInt(state.rngStreams.breakthrough, 30, 60) * damageMult);
      const cond = addCondition(state, character, 'meridian_damage', days, '大境突破失败');
      lines.push(`经脉受创，获得「${cond.label}」${cond.remainingDays} 日`);
      break;
    }
    case 'lifespan': {
      const lossYears = nextInt(state.rngStreams.breakthrough, 1, 3);
      character.lifespanLossYears += lossYears;
      lines.push(`寿元亏空 ${lossYears} 年`);
      break;
    }
    case 'heartDemon': {
      const gained = addHeartDemonOnFailure(state, character, 5, '大境突破失败');
      if (gained) lines.push(`道心染尘，心魔 +${gained}`);
      break;
    }
    case 'qiDeviation': {
      const days = Math.round(nextInt(state.rngStreams.breakthrough, 7, 15) * damageMult);
      const hpLoss = Math.floor(getMaxHp(character) * 0.1 * damageMult);
      character.hp = Math.max(0, character.hp - hpLoss);
      if (character.hp <= 0) hpZero = true;
      const cond = addCondition(state, character, 'qi_deviation', days, '大境突破失败');
      addHeartDemonOnFailure(state, character, 5, '走火入魔');
      lines.push(`真气逆乱，走火入魔 ${cond.remainingDays} 日，生命 −${hpLoss}，心魔 +5`);
      break;
    }
    case 'death': {
      death = true;
      hpZero = true;
      character.hp = 0;
      lines.push('灵台崩裂，道消身陨。');
      break;
    }
    default:
      break;
  }

  body = `破境关头，灵力如脱缰之马。你竭力收束，却仍被反噬。\n\n${lines.join('\n')}`;
  appendHistory(state, {
    kind: death ? 'death' : 'breakthrough',
    importance: death ? 5 : 4,
    title: death ? `${character.name}陨落：突破失败` : `${character.name}破境未成：${oldRealmLabel}`,
    body,
  });
  return { success: false, title, body, hpZero, death, oldRealmLabel, newRealmLabel };
}

export { canUseFoundationPill, nextTarget };
