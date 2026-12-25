import {
  APPEARANCE_BY_ID,
  BIRTHPLACE_BY_ID,
  ORIGIN_BY_ID,
  PHYSIQUE_BY_ID,
  REALM_BY_ID,
  ROOT_QUALITY_BY_ID,
  ROOT_TYPE_BY_ID,
  TRAIT_BY_ID,
} from '../../content';
import type {
  AttributeKey,
  Character,
  ConditionType,
  ElementKey,
  PhysiqueDef,
  RealmId,
  ResistanceKey,
  StatBreakdown,
  TraitDef,
} from '../types';
import {
  ATTRIBUTE_KEYS,
  ELEMENT_KEYS,
  RESISTANCE_KEYS,
  SPECIAL_ELEMENT_KEYS,
} from '../types';
import { computeAge, DAYS_PER_YEAR } from '../core/calendar';

export const CREATE_BASE_ATTRIBUTE = 8;
export const CREATE_ATTR_ALLOC_CAP = 15;
export const AGE_MIN = 18;
export const AGE_MAX = 45;

export const HEART_DEMON_BANDS: { min: number; max: number; cultMult: number; breakthroughPenalty: number; label: string }[] = [
  { min: 0, max: 19, cultMult: 1.0, breakthroughPenalty: 0, label: '道心平稳' },
  { min: 20, max: 39, cultMult: 0.95, breakthroughPenalty: 3, label: '偶生杂念' },
  { min: 40, max: 59, cultMult: 0.9, breakthroughPenalty: 8, label: '魔念渐深' },
  { min: 60, max: 79, cultMult: 0.82, breakthroughPenalty: 15, label: '心魔缠身' },
  { min: 80, max: 99, cultMult: 0.7, breakthroughPenalty: 30, label: '濒临入魔' },
  { min: 100, max: 100, cultMult: 0.4, breakthroughPenalty: 100, label: '入魔' },
];

export interface ConditionDef {
  type: ConditionType;
  label: string;
  cultMult: number;
  breakthroughPenalty: number;
  blocksBreakthrough?: boolean;
  description: string;
}

export const CONDITION_DEFS: Record<ConditionType, ConditionDef> = {
  injury_light: {
    type: 'injury_light',
    label: '轻伤',
    cultMult: 0.85,
    breakthroughPenalty: 5,
    description: '修炼所得 −15%，大境突破率 −5%。',
  },
  injury_heavy: {
    type: 'injury_heavy',
    label: '重伤',
    cultMult: 0.65,
    breakthroughPenalty: 15,
    description: '修炼所得 −35%，大境突破率 −15%。',
  },
  meridian_damage: {
    type: 'meridian_damage',
    label: '经脉受损',
    cultMult: 0.8,
    breakthroughPenalty: 10,
    description: '修炼所得 −20%，大境突破率 −10%。',
  },
  qi_deviation: {
    type: 'qi_deviation',
    label: '走火入魔',
    cultMult: 0.5,
    breakthroughPenalty: 20,
    blocksBreakthrough: true,
    description: '修炼所得 −50%，大境突破率 −20%，且不可尝试突破。',
  },
};

export const CONDITION_ORDER: ConditionType[] = [
  'injury_light',
  'injury_heavy',
  'meridian_damage',
  'qi_deviation',
];

export interface TraitTotals {
  cultivationPct: number;
  majorBreakthroughPct: number;
  minorBreakthroughPct: number;
  eventCheckPct: number;
  eventDamagePct: number;
  heartDemonGainPct: number;
  karmaGoodPct: number;
  karmaBadPct: number;
  conditionDurationPct: number;
  clarifyPct: number;
  failureDamagePct: number;
}

export function getTrait(id: TraitDef['id']): TraitDef {
  return TRAIT_BY_ID[id];
}

export function getTraitTotals(traitIds: readonly TraitDef['id'][]): TraitTotals {
  const totals: TraitTotals = {
    cultivationPct: 0,
    majorBreakthroughPct: 0,
    minorBreakthroughPct: 0,
    eventCheckPct: 0,
    eventDamagePct: 0,
    heartDemonGainPct: 0,
    karmaGoodPct: 0,
    karmaBadPct: 0,
    conditionDurationPct: 0,
    clarifyPct: 0,
    failureDamagePct: 0,
  };
  for (const id of traitIds) {
    const trait = TRAIT_BY_ID[id];
    if (!trait) continue;
    totals.cultivationPct += trait.cultivationPct ?? 0;
    totals.majorBreakthroughPct += trait.majorBreakthroughPct ?? 0;
    totals.minorBreakthroughPct += trait.minorBreakthroughPct ?? 0;
    totals.eventCheckPct += trait.eventCheckPct ?? 0;
    totals.eventDamagePct += trait.eventDamagePct ?? 0;
    totals.heartDemonGainPct += trait.heartDemonGainPct ?? 0;
    totals.karmaGoodPct += trait.karmaGoodPct ?? 0;
    totals.karmaBadPct += trait.karmaBadPct ?? 0;
    totals.conditionDurationPct += trait.conditionDurationPct ?? 0;
    totals.clarifyPct += trait.clarifyPct ?? 0;
    totals.failureDamagePct += trait.failureDamagePct ?? 0;
  }
  return totals;
}

export function getPhysiqueFor(character: Character): PhysiqueDef {
  return PHYSIQUE_BY_ID[character.physiqueId];
}

export function getRealmFor(character: Character) {
  return REALM_BY_ID[character.realm.realmId];
}

export function getRealmIndexFor(character: Character): number {
  return Object.keys(REALM_BY_ID).indexOf(character.realm.realmId);
}

export function getAge(character: Character, absoluteDay: number): number {
  return computeAge(character.birthDay, absoluteDay);
}

export function getLifespanYears(character: Character): number {
  const realm = getRealmFor(character);
  return Math.max(1, realm.lifespanYears + character.lifespanBonusYears - character.lifespanLossYears);
}

export function getLifespanEndDay(character: Character): number {
  return character.birthDay + getLifespanYears(character) * DAYS_PER_YEAR;
}

export function getRemainingLifespanDays(character: Character, absoluteDay: number): number {
  return Math.max(0, getLifespanEndDay(character) - absoluteDay);
}

export function getStageScale(character: Character): number {
  return Math.pow(1.07, character.realm.stageIndex);
}

export function getStageRequirement(character: Character): number {
  const realm = getRealmFor(character);
  const factor = realm.stageFactors[character.realm.stageIndex] ?? 1;
  return Math.round(realm.xpUnit * factor);
}

export function getHeartDemonBand(heartDemon: number): (typeof HEART_DEMON_BANDS)[number] {
  const value = Math.max(0, Math.min(100, heartDemon));
  return HEART_DEMON_BANDS.find((band) => value >= band.min && value <= band.max) ?? HEART_DEMON_BANDS[0];
}

export function getHeartDemonCultMult(heartDemon: number): number {
  return getHeartDemonBand(heartDemon).cultMult;
}

export function getConditionCultMult(character: Character): number {
  let mult = 1;
  for (const condition of character.conditions) {
    mult *= CONDITION_DEFS[condition.type]?.cultMult ?? 1;
  }
  return mult;
}

export function getConditionBreakthroughPenalty(character: Character): number {
  let penalty = 0;
  for (const condition of character.conditions) {
    penalty += CONDITION_DEFS[condition.type]?.breakthroughPenalty ?? 0;
  }
  return penalty;
}

export function hasBlockingCondition(character: Character): ConditionType | null {
  for (const condition of character.conditions) {
    if (CONDITION_DEFS[condition.type]?.blocksBreakthrough) return condition.type;
  }
  return null;
}

export function hasCondition(character: Character, type: ConditionType): boolean {
  return character.conditions.some((condition) => condition.type === type);
}

export function getPillEffectMultiplier(character: Character): number {
  return Math.max(0.35, 1 - character.pillToxicity / 150);
}

export function getPillToxicityCultMult(character: Character): number {
  return Math.max(0.8, 1 - character.pillToxicity / 500);
}

export function getHeartDemonGainMultiplier(character: Character): number {
  const physique = getPhysiqueFor(character);
  const origin = ORIGIN_BY_ID[character.originId];
  const traits = getTraitTotals(character.traitIds);
  const pct = physique.heartDemonGainPct + (origin.heartDemonGainPct ?? 0) + traits.heartDemonGainPct;
  return Math.max(0.2, 1 + pct / 100);
}

export function getKarmaModifiers(character: Character): { good: number; bad: number } {
  const traits = getTraitTotals(character.traitIds);
  return {
    good: Math.max(0.2, 1 + traits.karmaGoodPct / 100),
    bad: Math.max(0.2, 1 + traits.karmaBadPct / 100),
  };
}

export function getEventDamageMultiplier(character: Character): number {
  const traits = getTraitTotals(character.traitIds);
  return Math.max(0.3, 1 + traits.eventDamagePct / 100);
}

export function getFailureDamageMultiplier(character: Character): number {
  const traits = getTraitTotals(character.traitIds);
  return Math.max(0.3, 1 + traits.failureDamagePct / 100);
}

export function getConditionDurationMultiplier(character: Character): number {
  const traits = getTraitTotals(character.traitIds);
  return Math.max(0.4, 1 + traits.conditionDurationPct / 100);
}

export function getClarifyMultiplier(character: Character): number {
  const traits = getTraitTotals(character.traitIds);
  return Math.max(0.5, 1 + traits.clarifyPct / 100);
}

export function getEventCheckTraitBonus(character: Character): number {
  return getTraitTotals(character.traitIds).eventCheckPct;
}

export function getCultivationStateMultiplier(character: Character): number {
  return (
    getHeartDemonCultMult(character.heartDemon) *
    getConditionCultMult(character) *
    getPillToxicityCultMult(character)
  );
}

/**
 * Qi-path and body-path daily cultivation rates (P0 §4.2).
 * `kind` chooses the action modifier; for `temper` (or any body-path action)
 * the body formula is used. `meditate` is never valid for a body-path character.
 */
export function getCultivationRate(
  character: Character,
  kind: 'meditate' | 'seclusion' | 'temper',
): number {
  const realm = getRealmFor(character);
  const traits = getTraitTotals(character.traitIds);
  const physique = getPhysiqueFor(character);
  const stateMult = getCultivationStateMultiplier(character);
  const seclusionMult = kind === 'seclusion' ? 1.2 : 1;

  const usesBodyFormula = character.method.path === 'body' || kind === 'temper';

  if (usesBodyFormula) {
    const bodyModifier = 1 + (character.primary.tiPo - 10) * 0.03 + (character.primary.genGu - 10) * 0.02;
    const methodFactor = character.method.path === 'body' ? character.method.multiplier : 1.0;
    const traitFactor = 1 + (physique.bodyCultivationPct + traits.cultivationPct) / 100;
    return Math.max(
      0.1,
      realm.dailyBase * 0.85 * bodyModifier * methodFactor * traitFactor * stateMult * seclusionMult,
    );
  }

  const rootType = ROOT_TYPE_BY_ID[character.root.typeId];
  const qualityMult = character.root.qualityId
    ? ROOT_QUALITY_BY_ID[character.root.qualityId]?.multiplier ?? 1
    : 1;
  const rootEff = rootType.efficiency * qualityMult;
  const wisdom = Math.max(0.5, Math.min(1.6, 1 + (character.primary.wuXing - 10) * 0.012));
  const birthplace = BIRTHPLACE_BY_ID[character.birthPlaceId];
  const qiMult = character.currentQiMult ?? birthplace.qiMult;
  const traitFactor = 1 + (physique.cultivationPct + traits.cultivationPct) / 100;
  return Math.max(
    0.1,
    realm.dailyBase *
      qiMult *
      rootEff *
      character.method.multiplier *
      wisdom *
      traitFactor *
      stateMult *
      seclusionMult,
  );
}

export function getMaxHp(character: Character): number {
  const realm = getRealmFor(character);
  const physique = getPhysiqueFor(character);
  const base = realm.hpBase + character.primary.tiPo * 8 + character.primary.genGu * 4;
  return Math.max(1, Math.floor(base * getStageScale(character) * (1 + physique.hpMult)));
}

export function getMaxQi(character: Character): number {
  const realm = getRealmFor(character);
  const base = realm.qiBase + character.primary.genGu * 2 + character.primary.shenShi * 3;
  return Math.max(1, Math.floor(base * getStageScale(character)));
}

export function getAttack(character: Character): number {
  const realm = getRealmFor(character);
  const base =
    character.primary.tiPo * 1.5 +
    character.primary.genGu * 1.0 +
    character.primary.shenShi * 0.8 +
    5;
  return Math.max(1, Math.floor(base * realm.combatMult * getStageScale(character)));
}

export function getDefense(character: Character): number {
  const realm = getRealmFor(character);
  const base = character.primary.genGu * 1.5 + character.primary.tiPo * 1.2 + 5;
  return Math.max(1, Math.floor(base * realm.combatMult * getStageScale(character)));
}

function addResistance(target: Partial<Record<ResistanceKey, number>>, key: ResistanceKey, value: number): void {
  target[key] = (target[key] ?? 0) + value;
}

/** Root elements + physique resistances, clamped to [-50, 75]. */
export function getResistances(character: Character): Record<ResistanceKey, number> {
  const raw: Partial<Record<ResistanceKey, number>> = {};
  const rootType = ROOT_TYPE_BY_ID[character.root.typeId];
  const elements: ElementKey[] = character.root.elements;

  const rootTypeId = character.root.typeId;
  if (rootTypeId === 'mixed') {
    for (const element of ELEMENT_KEYS) addResistance(raw, element, 4);
  } else if (rootTypeId === 'four') {
    for (const element of elements) addResistance(raw, element, 6);
  } else if (rootTypeId === 'three') {
    for (const element of elements) addResistance(raw, element, 8);
  } else if (rootTypeId === 'double') {
    for (const element of elements) addResistance(raw, element, 10);
  } else if (rootTypeId === 'single') {
    for (const element of elements) addResistance(raw, element, 18);
  } else if (rootTypeId === 'heaven') {
    for (const element of elements) addResistance(raw, element, 22);
  } else if (rootTypeId === 'variant') {
    if (character.root.specialElement) addResistance(raw, character.root.specialElement, 22);
  } else if (rootTypeId === 'chaos') {
    for (const element of ELEMENT_KEYS) addResistance(raw, element, 8);
    addResistance(raw, 'chaos', 10);
  }

  const physique = getPhysiqueFor(character);
  for (const [key, value] of Object.entries(physique.resistances) as [ResistanceKey, number][]) {
    addResistance(raw, key, value);
  }

  // Also validate/retain element root affinity for specialisation display later.
  void rootType;
  const result = {} as Record<ResistanceKey, number>;
  for (const key of RESISTANCE_KEYS) {
    const value = raw[key] ?? 0;
    result[key] = Math.max(-50, Math.min(75, value));
  }
  return result;
}

export function formatElementName(key: ElementKey | string): string {
  const map: Record<string, string> = {
    metal: '金',
    wood: '木',
    water: '水',
    fire: '火',
    earth: '土',
    thunder: '雷',
    ice: '冰',
    wind: '风',
    dark: '暗',
    yin: '阴',
    yang: '阳',
    chaos: '混沌',
  };
  return map[key] ?? key;
}

export function formatRootElements(character: Character): string {
  if (character.root.typeId === 'none') return '无';
  if (character.root.specialElement) return formatElementName(character.root.specialElement);
  return character.root.elements.map(formatElementName).join('、');
}

export function formatRootName(character: Character): string {
  const type = ROOT_TYPE_BY_ID[character.root.typeId];
  const quality = character.root.qualityId ? ROOT_QUALITY_BY_ID[character.root.qualityId]?.name : '';
  const qualityPart = quality ? ` · ${quality}` : '';
  return `${type.name}${qualityPart}（${formatRootElements(character)}）`;
}

export function formatPhysiqueName(character: Character): string {
  return PHYSIQUE_BY_ID[character.physiqueId]?.name ?? character.physiqueId;
}

export function formatTraitNames(character: Character): string {
  return character.traitIds.map((id) => TRAIT_BY_ID[id]?.name ?? id).join('、');
}

export function formatAppearanceName(character: Character): string {
  return APPEARANCE_BY_ID[character.appearanceId]?.name ?? character.appearanceId;
}

export function formatRealmLabel(character: Character): string {
  const realm = getRealmFor(character);
  const stage = realm.stages[character.realm.stageIndex] ?? '';
  return `${realm.name} · ${stage}`;
}

export function formatOriginLabel(character: Character): string {
  return character.originLabel;
}

export function describeAttributeSources(character: Character): Record<AttributeKey, string[]> {
  const origin = ORIGIN_BY_ID[character.originId];
  const physique = getPhysiqueFor(character);
  const appearance = APPEARANCE_BY_ID[character.appearanceId];
  const traits = character.traitIds.map((id) => TRAIT_BY_ID[id]);
  const result = {} as Record<AttributeKey, string[]>;

  for (const key of ATTRIBUTE_KEYS) {
    const lines: string[] = [`根基 8`, `自由分配 +${character.creation.allocations[key]}`];
    if (key === 'meiLi' && appearance.charmBonus) lines.push(`风仪 ${appearance.name} +${appearance.charmBonus}`);
    const originMod = origin.attributeMods[key];
    if (originMod) lines.push(`出身 ${origin.name} ${originMod > 0 ? '+' : ''}${originMod}`);
    const physMod = physique.attributeMods[key];
    if (physMod) lines.push(`体质 ${physique.name} ${physMod > 0 ? '+' : ''}${physMod}`);
    for (const trait of traits) {
      const traitMod = trait.attributeMods?.[key];
      if (traitMod) lines.push(`性格 ${trait.name} ${traitMod > 0 ? '+' : ''}${traitMod}`);
    }
    result[key] = lines;
  }
  return result;
}

export function getDerivedStats(character: Character, absoluteDay: number): StatBreakdown {
  const heartBand = getHeartDemonBand(character.heartDemon);
  const pathKind = character.method.path === 'body' ? 'temper' : 'meditate';
  return {
    maxHp: getMaxHp(character),
    maxQi: getMaxQi(character),
    attack: getAttack(character),
    defense: getDefense(character),
    resistances: getResistances(character),
    age: getAge(character, absoluteDay),
    lifespanYears: getLifespanYears(character),
    remainingDays: getRemainingLifespanDays(character, absoluteDay),
    cultivationRequirement: getStageRequirement(character),
    dailyCultivation: getCultivationRate(character, pathKind),
    heartDemonBand: heartBand.breakthroughPenalty,
  };
}

export function getRealmOrderIndex(realmId: RealmId): number {
  return Object.keys(REALM_BY_ID).indexOf(realmId);
}

export function getSpecialElementResistance(character: Character, element: string): number {
  if (!SPECIAL_ELEMENT_KEYS.includes(element as never)) return 0;
  return getResistances(character)[element as ResistanceKey] ?? 0;
}

/** Human-readable summary lines for the P1 "修为来源" panel. */
export function getCultivationBreakdown(character: Character, kind: 'meditate' | 'seclusion' | 'temper'): { label: string; value: string }[] {
  const realm = getRealmFor(character);
  const physique = getPhysiqueFor(character);
  const traits = getTraitTotals(character.traitIds);
  const band = getHeartDemonBand(character.heartDemon);
  const lines: { label: string; value: string }[] = [];
  if (character.method.path === 'body' || kind === 'temper') {
    lines.push({ label: '每日基础', value: `${realm.dailyBase} × 0.85` });
    lines.push({
      label: '体魄/根骨',
      value: `×${(1 + (character.primary.tiPo - 10) * 0.03 + (character.primary.genGu - 10) * 0.02).toFixed(2)}`,
    });
    lines.push({ label: '法门/体修', value: `×${(character.method.path === 'body' ? character.method.multiplier : 1).toFixed(2)}` });
    lines.push({ label: '体质/性格', value: `×${(1 + (physique.bodyCultivationPct + traits.cultivationPct) / 100).toFixed(2)}` });
  } else {
    const birthplace = BIRTHPLACE_BY_ID[character.birthPlaceId];
    const rootType = ROOT_TYPE_BY_ID[character.root.typeId];
    const qualityMult = character.root.qualityId ? ROOT_QUALITY_BY_ID[character.root.qualityId]?.multiplier ?? 1 : 1;
    const wisdom = Math.max(0.5, Math.min(1.6, 1 + (character.primary.wuXing - 10) * 0.012));
    lines.push({ label: '每日基础', value: `${realm.dailyBase}` });
    lines.push({ label: '地域灵气', value: `×${birthplace.qiMult.toFixed(2)}` });
    lines.push({ label: '灵根效率', value: `×${(rootType.efficiency * qualityMult).toFixed(2)}` });
    lines.push({ label: '法门倍率', value: `×${character.method.multiplier.toFixed(2)}` });
    lines.push({ label: '悟性修正', value: `×${wisdom.toFixed(2)}` });
    lines.push({ label: '体质/性格', value: `×${(1 + (physique.cultivationPct + traits.cultivationPct) / 100).toFixed(2)}` });
  }
  lines.push({ label: '心魔', value: `×${band.cultMult.toFixed(2)}` });
  lines.push({ label: '状态', value: `×${(getConditionCultMult(character) * getPillToxicityCultMult(character)).toFixed(2)}` });
  if (kind === 'seclusion') lines.push({ label: '闭关', value: '×1.20' });
  return lines;
}
