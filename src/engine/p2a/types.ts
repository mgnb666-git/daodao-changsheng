/* P2A「世界一角」可玩纵向切片 data contracts.
 *
 * P2A state is stored as an additive `world.p2a` field inside the existing
 * P1-compatible world payload so P1 saves remain loadable and P1 readers keep
 * ignoring it. Everything here is plain JSON (no Map/Set/functions/undefined).
 */

export type P2ACombatAction =
  | 'attack'
  | 'skill1'
  | 'skill2'
  | 'guard'
  | 'item'
  | 'observe'
  | 'flee';

export type P2ACommand =
  | { type: 'p2LocalMove'; toSublocationId: string }
  | { type: 'p2Travel'; routeId: string }
  | { type: 'p2Explore'; mode: 'near' | 'deep' }
  | { type: 'p2Talk'; npcId: string }
  | { type: 'p2Gift'; npcId: string; stones?: number }
  | { type: 'p2Ask'; npcId: string }
  | { type: 'p2Spar'; npcId: string }
  | { type: 'p2BecomeDisciple'; npcId: string }
  | { type: 'p2CombatAction'; action: P2ACombatAction }
  | { type: 'p2ParticipateEvent'; eventId: string; optionId: string }
  | { type: 'p2DismissEvent' };

export type P2ARegionId =
  | 'qixia'
  | 'daliang'
  | 'tianshu'
  | 'taiqing'
  | 'xumi'
  | 'xuehe'
  | 'taicang';

export type P2ASublocationId =
  | 'xiaxia_qingshi'
  | 'xiaxia_gudu'
  | 'qixia_lingyan'
  | 'daliang_outer'
  | 'daliang_inner'
  | 'tianshu_shen'
  | 'tianshu_old'
  | 'tianshu_baifang'
  | 'taiqing_outer'
  | 'taiqing_wendao'
  | 'xumi_outer'
  | 'xumi_lianchi'
  | 'xuehe_xixi'
  | 'xuehe_kuang'
  | 'taicang_chu'
  | 'taicang_kuanggu';

export type P2AEventTemplate =
  | 'strong_breakthrough'
  | 'notable_death'
  | 'faction_conflict'
  | 'ancient_cave';

export type P2AEnemyTemplateId =
  | 'wild_wolf'
  | 'mountain_bandit'
  | 'rogue_cultivator'
  | 'blood_cultist'
  | 'mine_guard';

export interface P2ALocation {
  kind: 'sublocation';
  regionId: P2ARegionId;
  sublocationId: P2ASublocationId;
}

export interface P2AAttitude {
  fromId: string;
  toId: string;
  familiarity: number;
  affection: number;
  trust: number;
  hatred: number;
  lastContactDay: number;
  lastTalkDay: number;
  lastGiftDay: number;
  lastAskDay: number;
  lastSparDay: number;
  memories: { day: number; text: string }[];
}

export interface P2ANpc {
  id: string;
  name: string;
  gender: 'male' | 'female';
  age: number;
  title: string;
  role: string;
  affiliation: string;
  regionId: P2ARegionId;
  sublocationId: P2ASublocationId;
  realmLabel: string;
  realmRank: number;
  hp: number;
  maxHp: number;
  qi: number;
  maxQi: number;
  attack: number;
  defense: number;
  goal: string;
  goalType: string;
  personality: string;
  activity: string;
  activityUntilDay: number;
  nextThinkDay: number;
  alive: boolean;
  potentialMaster: boolean;
  rivalCandidate: boolean;
  giftPreference: string;
  skillName: string;
  description: string;
}

export interface P2ABond {
  id: string;
  kind: 'masterDisciple' | 'rival';
  masterId: string;
  discipleId: string;
  rivalAId: string;
  rivalBId: string;
  sinceDay: number;
  reason: string;
  active: boolean;
}

export interface P2AEventChoice {
  id: string;
  label: string;
  description: string;
  requiresLocation?: boolean;
}

export interface P2AWorldEvent {
  id: string;
  template: P2AEventTemplate;
  title: string;
  summary: string;
  regionId: P2ARegionId;
  sublocationId: P2ASublocationId | null;
  startDay: number;
  endDay: number;
  phase: 'rumor' | 'open' | 'climax';
  status: 'active' | 'resolved' | 'expired';
  npcIds: string[];
  payload: Record<string, string | number | boolean>;
  choices: P2AEventChoice[];
  resolvedDay: number | null;
  result: string | null;
}

export interface P2ACombatEnemy {
  id: string;
  name: string;
  title: string;
  template: P2AEnemyTemplateId;
  ai: 'beast' | 'bandit' | 'cultivator';
  hp: number;
  maxHp: number;
  qi: number;
  maxQi: number;
  attack: number;
  defense: number;
  skillName: string;
  rewardStones: number;
  rewardItemId: string | null;
  rewardItemQty: number;
  description: string;
}

export interface P2ACombat {
  id: string;
  kind: 'wild' | 'spar';
  enemy: P2ACombatEnemy;
  npcId: string | null;
  turn: number;
  log: string[];
  guarding: boolean;
  startDay: number;
}

export interface P2AChronicleEntry {
  id: string;
  day: number;
  category:
    | 'world'
    | 'npc'
    | 'player'
    | 'travel'
    | 'explore'
    | 'social'
    | 'combat';
  text: string;
  regionId: string | null;
  npcId: string | null;
}

export interface P2AExploreRecord {
  day: number;
  count: number;
}

export interface P2AState {
  version: 1;
  location: P2ALocation;
  knownRegions: string[];
  knownSublocations: string[];
  regionStates: Record<
    string,
    { qi: number; danger: number; control: string; activeEventIds: string[] }
  >;
  routeStates: Record<
    string,
    { status: 'open' | 'risky' | 'blocked'; dangerModifier: number }
  >;
  npcs: Record<string, P2ANpc>;
  relations: Record<string, P2AAttitude>;
  bonds: P2ABond[];
  events: P2AWorldEvent[];
  chronicle: P2AChronicleEntry[];
  activeCombat: P2ACombat | null;
  exploreRecords: Record<string, P2AExploreRecord>;
  rngState: number;
  nextEventSeq: number;
  nextBondSeq: number;
  nextChronicleSeq: number;
  insight: number;
  flags: Record<string, string | number | boolean>;
}

export interface P2ARegionDef {
  id: P2ARegionId;
  name: string;
  layer: 'A' | 'B' | 'C';
  qiLevel: number;
  qiMult: number;
  danger: number;
  control: string;
  description: string;
  resources: string[];
  encounters: P2AEnemyTemplateId[];
  exploreText: string;
}

export interface P2ASublocationDef {
  id: P2ASublocationId;
  regionId: P2ARegionId;
  name: string;
  shortName: string;
  kind: string;
  description: string;
  tags: string[];
  dangerModifier: number;
}

export interface P2ARouteDef {
  id: string;
  name: string;
  fromSublocationId: P2ASublocationId;
  toSublocationId: P2ASublocationId;
  days: number;
  dangerModifier: number;
  description: string;
}

export interface P2ANpcDef {
  id: string;
  name: string;
  gender: 'male' | 'female';
  age: number;
  title: string;
  role: string;
  affiliation: string;
  regionId: P2ARegionId;
  sublocationId: P2ASublocationId;
  realmLabel: string;
  realmRank: number;
  hp: number;
  qi: number;
  attack: number;
  defense: number;
  goal: string;
  goalType: string;
  personality: string;
  initialActivity: string;
  potentialMaster: boolean;
  rivalCandidate: boolean;
  giftPreference: string;
  skillName: string;
  description: string;
}

export interface P2AEnemyTemplateDef {
  id: P2AEnemyTemplateId;
  name: string;
  title: string;
  ai: 'beast' | 'bandit' | 'cultivator';
  hp: number;
  qi: number;
  attack: number;
  defense: number;
  skillName: string;
  rewardStones: number;
  rewardItemId: string | null;
  rewardItemQty: number;
  description: string;
}

export interface P2ACombatSkillDef {
  id: 'skill1' | 'skill2';
  path: 'qi' | 'body';
  name: string;
  description: string;
  qiCost: number;
  multiplier: number;
}

export interface P2AExploreOutcome {
  kind: 'stones' | 'item' | 'encounter' | 'empty' | 'clue';
  stones?: number;
  itemId?: string;
  itemQty?: number;
  enemyTemplate?: P2AEnemyTemplateId;
  text: string;
}
