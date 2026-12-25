/* Shared static-content and runtime-state types for P1 and the additive P2A layer.
 * The engine never reads content from the DOM or storage; these types keep the
 * static definitions in src/content and the pure simulation in src/engine apart.
 */
import type { P2ACommand, P2AState } from './p2a/types';

export type AttributeKey =
  | 'genGu'
  | 'wuXing'
  | 'shenShi'
  | 'qiYun'
  | 'meiLi'
  | 'tiPo'
  | 'xinJing';

export type Attributes = Record<AttributeKey, number>;

export const ATTRIBUTE_KEYS: AttributeKey[] = [
  'genGu',
  'wuXing',
  'shenShi',
  'qiYun',
  'meiLi',
  'tiPo',
  'xinJing',
];

export const ATTRIBUTE_LABELS: Record<AttributeKey, string> = {
  genGu: '根骨',
  wuXing: '悟性',
  shenShi: '神识',
  qiYun: '气运',
  meiLi: '魅力',
  tiPo: '体魄',
  xinJing: '心境',
};

export type ElementKey = 'metal' | 'wood' | 'water' | 'fire' | 'earth';
export type SpecialElementKey = 'thunder' | 'ice' | 'wind' | 'dark';
export type ResistanceKey =
  | ElementKey
  | SpecialElementKey
  | 'yin'
  | 'yang'
  | 'chaos';

export const ELEMENT_KEYS: ElementKey[] = ['metal', 'wood', 'water', 'fire', 'earth'];
export const SPECIAL_ELEMENT_KEYS: SpecialElementKey[] = ['thunder', 'ice', 'wind', 'dark'];
export const RESISTANCE_KEYS: ResistanceKey[] = [
  ...ELEMENT_KEYS,
  ...SPECIAL_ELEMENT_KEYS,
  'yin',
  'yang',
  'chaos',
];

export const RESISTANCE_LABELS: Record<ResistanceKey, string> = {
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

export type Gender = 'male' | 'female' | 'agender';
export type QualityId = 'fan' | 'huang' | 'xuan' | 'di' | 'tian' | 'sheng' | 'xian' | 'shen';
export const QUALITY_IDS: QualityId[] = ['fan', 'huang', 'xuan', 'di', 'tian', 'sheng', 'xian', 'shen'];
export const QUALITY_LABELS: Record<QualityId, string> = {
  fan: '凡品',
  huang: '黄品',
  xuan: '玄品',
  di: '地品',
  tian: '天品',
  sheng: '圣品',
  xian: '仙品',
  shen: '神品',
};

/** 灵根品质使用五档：凡/良/上/极/天（区别于功法/器物的八档品质）。 */
export type RootQualityId = 'fan' | 'liang' | 'shang' | 'ji' | 'tian';
export const ROOT_QUALITY_LABELS: Record<RootQualityId, string> = {
  fan: '凡品',
  liang: '良品',
  shang: '上品',
  ji: '极品',
  tian: '天品',
};

export type RootTypeId =
  | 'none'
  | 'mixed'
  | 'four'
  | 'three'
  | 'double'
  | 'single'
  | 'heaven'
  | 'variant'
  | 'chaos';

export type PhysiqueId =
  | 'fan_ti'
  | 'xian_tian_dao_ti'
  | 'jian_ti'
  | 'xuan_yin_zhi_ti'
  | 'chun_yang_zhi_ti'
  | 'wu_xing_ling_ti'
  | 'lei_ling_ti'
  | 'huang_gu_sheng_ti'
  | 'hun_dun_dao_ti';

export type TraitId =
  | 'ren_hou'
  | 'guo_jue'
  | 'jin_shen'
  | 'jian_ren'
  | 'huo_da'
  | 'gu_ao'
  | 'ji_min'
  | 'duo_yi'
  | 'zhong_qing'
  | 'dan_bo'
  | 'kuang_fang'
  | 'pian_zhi';

export type AppearanceId =
  | 'qing_jun'
  | 'ming_yan'
  | 'ying_wu'
  | 'wen_run'
  | 'qing_leng'
  | 'chu_chen'
  | 'zhi_pu';

export type OriginId =
  | 'mortal_family'
  | 'cultivation_clan'
  | 'fallen_clan'
  | 'orphan'
  | 'royalty'
  | 'sect_disciple'
  | 'demonic_orphan'
  | 'reincarnated'
  | 'child_of_fate';

export type BirthplaceId =
  | 'xiaxia_qingshi'
  | 'xiaxia_gudu'
  | 'daliang_inner'
  | 'daliang_outer'
  | 'tianshu_shen'
  | 'tianshu_old'
  | 'taicang_chu'
  | 'taiqing_outer'
  | 'xumi_outer'
  | 'xuehe_xixi';

export type RealmId =
  | 'mortal'
  | 'qi_refining'
  | 'foundation'
  | 'golden_core'
  | 'nascent_soul'
  | 'spirit_transformation'
  | 'void_refining'
  | 'body_integration'
  | 'mahayana'
  | 'tribulation'
  | 'true_immortal'
  | 'mystic_immortal'
  | 'golden_immortal'
  | 'taiyi'
  | 'daluo';

export type ActionKind =
  | 'meditate'
  | 'seclusion'
  | 'temper'
  | 'clarify'
  | 'rest'
  | 'journey'
  | 'takePill'
  | 'breakthrough';

export type ConditionType = 'injury_light' | 'injury_heavy' | 'meridian_damage' | 'qi_deviation';

export type MethodPath = 'qi' | 'body';

// ---------------------------------------------------------------------------
// Static content definitions
// ---------------------------------------------------------------------------

export interface RealmDef {
  id: RealmId;
  name: string;
  stages: string[];
  stageFactors: number[];
  lifespanYears: number;
  xpUnit: number;
  dailyBase: number;
  majorBreakthroughBase: number | null;
  attributeCap: number;
  hpBase: number;
  qiBase: number;
  combatMult: number;
  majorGrowth: Partial<Attributes>;
  /** Short flavour / gameplay note shown on the realm ladder. */
  note: string;
  isP1Verified: boolean;
}

export interface RootTypeDef {
  id: RootTypeId;
  name: string;
  weight: number;
  efficiency: number;
  minQuality: RootQualityId | null;
  elementsMode: 'none' | 'all-five' | 'four' | 'three' | 'two' | 'one' | 'variant';
  description: string;
  tradeoff: string;
}

export interface QualityDef {
  id: QualityId;
  name: string;
  weight: number;
  multiplier: number;
  description: string;
}

export interface RootQualityDef {
  id: RootQualityId;
  name: string;
  weight: number;
  multiplier: number;
  description: string;
}

export interface PhysiqueDef {
  id: PhysiqueId;
  name: string;
  weight: number;
  attributeMods: Partial<Attributes>;
  /** extra percentage added to qi-path cultivation speed */
  cultivationPct: number;
  /** extra percentage added to body-path cultivation speed */
  bodyCultivationPct: number;
  majorBreakthroughPct: number;
  minorBreakthroughPct: number;
  eventCheckPct: number;
  heartDemonGainPct: number;
  pillToxicityMult: number;
  hpMult: number;
  resistances: Partial<Record<ResistanceKey, number>>;
  description: string;
}

export interface TraitDef {
  id: TraitId;
  name: string;
  summary: string;
  description: string;
  attributeMods?: Partial<Attributes>;
  cultivationPct?: number;
  majorBreakthroughPct?: number;
  minorBreakthroughPct?: number;
  eventCheckPct?: number;
  eventDamagePct?: number;
  heartDemonGainPct?: number;
  karmaGoodPct?: number;
  karmaBadPct?: number;
  conditionDurationPct?: number;
  clarifyPct?: number;
  failureDamagePct?: number;
}

export interface AppearanceDef {
  id: AppearanceId;
  name: string;
  charmBonus: number;
  description: string;
}

export interface BirthplaceDef {
  id: BirthplaceId;
  name: string;
  regionName: string;
  qiLevel: number;
  qiMult: number;
  description: string;
}

export type MethodId =
  | 'tuna_basic'
  | 'family_qi_method'
  | 'fallen_clan_method'
  | 'royal_breath_method'
  | 'qingxu_qi_method'
  | 'dabei_method'
  | 'blood_river_method'
  | 'ancient_memory_method'
  | 'fate_qi_method'
  | 'tijue_basic';

export interface MethodDef {
  id: MethodId;
  name: string;
  qualityId: QualityId;
  path: MethodPath;
  multiplier: number;
  majorBreakthroughBonus: number;
  description: string;
}

export interface OriginDef {
  id: OriginId;
  name: string;
  subtitle: string;
  attributeMods: Partial<Attributes>;
  stones: number;
  pathPillCount: number;
  foundationPills: number;
  extraItems: { defId: ItemDefId; qty: number }[];
  methodId: MethodId;
  methodByBirthplace?: Partial<Record<BirthplaceId, MethodId>>;
  birthplaces: BirthplaceId[];
  startRealm: 'mortal' | 'qi_refining';
  initialHeartDemon: number;
  initialKarma: number;
  heartDemonGainPct?: number;
  affiliation: string;
  affiliationByBirthplace?: Partial<Record<BirthplaceId, string>>;
  background: string;
}

export type ItemDefId =
  | 'qi_gathering_pill'
  | 'body_tempering_pill'
  | 'healing_pill'
  | 'calming_pill'
  | 'foundation_pill';

export type ItemKind =
  | 'cultivation_pill'
  | 'healing_pill'
  | 'calming_pill'
  | 'breakthrough_pill';

export interface ItemDef {
  id: ItemDefId;
  name: string;
  kind: ItemKind;
  path?: MethodPath;
  description: string;
  toxicity: number;
  /** cultivation pills: percentage of current stage requirement */
  cultivationPct?: number;
  /** healing pills: percentage of max hp / days reduction */
  healPct?: number;
  /** calming pills: heart demon reduction */
  calmAmount?: number;
  /** breakthrough pills: percentage points */
  breakthroughBonusPct?: number;
  severityReduction?: number;
}

export interface NamePools {
  surnames: string[];
  male: string[];
  female: string[];
  neutral: string[];
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export interface EventCheckDef {
  label: string;
  metric: string; // AttributeKey | 'attack' | 'defense' | 'res.water' etc.
  base: number;
  difficulty: number;
  scale: number;
}

export type EventCondition =
  | { type: 'minRealm'; realmIndex: number }
  | { type: 'minHeartDemon'; value: number }
  | { type: 'hpBelowPct'; value: number }
  | { type: 'hasAnyInjury' }
  | { type: 'anyOf'; conditions: EventCondition[] };

export type EventEffect =
  | { type: 'cultivationPct'; value: number }
  | { type: 'damage'; raw: number }
  | { type: 'healPct'; value: number }
  | { type: 'heartDemon'; delta: number; source: string }
  | { type: 'karma'; delta: number }
  | { type: 'givePathPill'; qty: number }
  | { type: 'giveItem'; defId: ItemDefId; qty: number }
  | { type: 'addCondition'; condition: ConditionType; daysMin: number; daysMax: number }
  | { type: 'removeCondition'; condition: ConditionType }
  | { type: 'permanentAttr'; attr: AttributeKey; delta: number; fallbackCultivationPct?: number }
  | { type: 'stones'; delta: number };

export interface EventOutcomeDef {
  text: string;
  effects: EventEffect[];
}

export interface EventChoiceDef {
  id: string;
  label: string;
  description?: string;
  requireStones?: number;
  check?: EventCheckDef;
  success: EventOutcomeDef;
  failure?: EventOutcomeDef;
}

export interface EventDef {
  id: string;
  title: string;
  subtitle?: string;
  body: string;
  weight: number;
  cooldownDays: number;
  once?: boolean;
  conditions?: EventCondition[];
  karmaAffinity: 'good' | 'dark' | 'neutral';
  choices: EventChoiceDef[];
}

// ---------------------------------------------------------------------------
// Runtime state (all plain, JSON-serialisable data)
// ---------------------------------------------------------------------------

export type RngState = [number, number, number, number];

export interface HeartDemonSource {
  id: string;
  label: string;
  amount: number;
  day: number;
}

export interface ConditionInstance {
  id: string;
  type: ConditionType;
  label: string;
  remainingDays: number;
  source: string;
}

export interface ItemInstance {
  uid: string;
  defId: ItemDefId;
  qty: number;
  qualityId?: QualityId;
  ownerRef: { kind: 'character' | 'world'; id: string };
  slot: 'backpack' | 'world';
}

export interface CurrencyAccount {
  ownerRef: { kind: 'character' | 'world'; id: string };
  stones: number;
  special: Record<string, number>;
}

export interface MethodState {
  id: MethodId;
  name: string;
  qualityId: QualityId;
  path: MethodPath;
  multiplier: number;
  majorBreakthroughBonus: number;
  description: string;
}

export interface Character {
  id: string;
  kind: 'player';
  name: string;
  gender: Gender;
  birthDay: number;
  birthPlaceId: BirthplaceId;
  appearanceId: AppearanceId;
  traitIds: TraitId[];
  originId: OriginId;
  originLabel: string;
  affiliation: string;
  root: {
    typeId: RootTypeId;
    qualityId: RootQualityId | null;
    elements: ElementKey[];
    specialElement?: SpecialElementKey;
  };
  physiqueId: PhysiqueId;
  primary: Attributes;
  creation: {
    allocations: Attributes;
    ageAtCreation: number;
    ageBonus: number;
  };
  realm: {
    realmId: RealmId;
    stageIndex: number;
    cultivation: number;
  };
  hp: number;
  qi: number;
  /** P2A: current region qi multiplier override (P1 falls back to birthplace). */
  currentQiMult?: number;
  heartDemon: number;
  heartDemonSources: HeartDemonSource[];
  karma: number;
  pillToxicity: number;
  conditions: ConditionInstance[];
  lifespanBonusYears: number;
  lifespanLossYears: number;
  method: MethodState;
  bodyTemperDays: number;
  seclusionDays: number;
}

export interface HistoryRecord {
  id: string;
  day: number;
  kind: 'creation' | 'breakthrough' | 'event' | 'condition' | 'death' | 'milestone';
  importance: 1 | 2 | 3 | 4 | 5;
  title: string;
  body: string;
}

export interface ActionPlan {
  id: string;
  kind: ActionKind;
  label: string;
  totalDays: number;
  elapsedDays: number;
  startedDay: number;
  data: {
    pillDefId?: ItemDefId;
    minor?: boolean;
    targetRealmId?: RealmId;
    targetStageIndex?: number;
    useFoundationPill?: boolean;
    force?: boolean;
  };
}

export type PendingOption = {
  id: string;
  label: string;
  description?: string;
  disabledReason?: string;
  chanceLabel?: string;
  tone?: 'normal' | 'risky' | 'good';
};

export interface PendingDecision {
  id: string;
  kind: 'event_choice' | 'event_result' | 'breakthrough_result';
  title: string;
  subtitle?: string;
  body: string;
  eventId?: string;
  options: PendingOption[];
  tone?: 'normal' | 'good' | 'danger';
}

export interface EndingState {
  causeId: 'lifespan' | 'hp_zero' | 'breakthrough_death';
  title: string;
  description: string;
  day: number;
  age: number;
  realmLabel: string;
  stageLabel: string;
}

export interface EventRuntimeState {
  cooldowns: Record<string, number>;
  seen: Record<string, number>;
}

export interface WorldState {
  schemaVersion: number;
  worldId: string;
  seed: string;
  createdAtDay: number;
  clock: { absoluteDay: number };
  mode: 'normal';
  playerId: string;
  characters: Character[];
  items: ItemInstance[];
  accounts: CurrencyAccount[];
  rngStreams: {
    event: RngState;
    breakthrough: RngState;
    misc: RngState;
  };
  currentAction: ActionPlan | null;
  pendingDecision: PendingDecision | null;
  pendingQueue: PendingDecision[];
  ending: EndingState | null;
  history: HistoryRecord[];
  eventState: EventRuntimeState;
  counters: Record<string, number>;
  flags: Record<string, string | number | boolean>;
  /** P2A additive playable-layer state. Absent in pure P1 saves/worlds. */
  p2a?: P2AState;
}

// ---------------------------------------------------------------------------
// Creation input & preview
// ---------------------------------------------------------------------------

export interface FateCard {
  id: string;
  rootTypeId: RootTypeId;
  rootQualityId: RootQualityId | null;
  elements: ElementKey[];
  specialElement?: SpecialElementKey;
  physiqueId: PhysiqueId;
}

export interface CreationInput {
  name: string;
  gender: Gender;
  age: number;
  appearanceId: AppearanceId;
  traitIds: TraitId[];
  originId: OriginId;
  birthPlaceId: BirthplaceId;
  mode: 'standard' | 'free';
  /** Standard mode: selected generated fate card. Free mode: direct choices. */
  fateCard?: FateCard;
  rootTypeId: RootTypeId;
  rootQualityId: RootQualityId | null;
  elements: ElementKey[];
  specialElement?: SpecialElementKey;
  physiqueId: PhysiqueId;
  allocations: Attributes;
}

export interface CreationPreview {
  attributes: Attributes;
  attributeModifiers: Partial<Attributes>;
  ageBonus: number;
  freePoints: number;
  originLabel: string;
  affiliation: string;
  method: MethodState;
  startRealm: 'mortal' | 'qi_refining';
  heartDemon: number;
  karma: number;
  stones: number;
  items: { defId: ItemDefId; qty: number }[];
  birthPlace: BirthplaceDef;
  background: string;
}

export interface CreationErrors {
  name?: string;
  age?: string;
  traits?: string;
  origin?: string;
  birthplace?: string;
  fate?: string;
  attributes?: string;
}

export interface CreationValidation {
  ok: boolean;
  errors: CreationErrors;
}

// ---------------------------------------------------------------------------
// Derived helpers & action results
// ---------------------------------------------------------------------------

export interface BreakthroughInfo {
  canAttempt: boolean;
  reasons: string[];
  isMajor: boolean;
  targetRealmId: RealmId;
  targetStageIndex: number;
  stageRequirement: number;
  chance: number;
  chanceBreakdown: { label: string; value: number }[];
  qiCost: number;
  baseChance: number;
  canUseFoundationPill: boolean;
  foundationPillOwned: number;
  minor?: boolean;
}

export interface StatBreakdown {
  maxHp: number;
  maxQi: number;
  attack: number;
  defense: number;
  resistances: Record<ResistanceKey, number>;
  age: number;
  lifespanYears: number;
  remainingDays: number;
  cultivationRequirement: number;
  dailyCultivation: number;
  heartDemonBand: number;
}

export interface DispatchResult {
  ok: boolean;
  message: string;
  stoppedReason?: 'checkpoint' | 'pending' | 'completed' | 'ending' | 'rejected';
  autoStopped?: boolean;
}

export type Command =
  | {
      type: 'startAction';
      action: ActionKind;
      days?: number;
      pillDefId?: ItemDefId;
      useFoundationPill?: boolean;
      force?: boolean;
    }
  | { type: 'continueAction' }
  | { type: 'chooseEvent'; optionId: string }
  | { type: 'acknowledgeDecision' }
  | { type: 'cancelAction' }
  | P2ACommand;
