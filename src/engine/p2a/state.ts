import {
  P2A_ENEMIES,
  P2A_INITIAL_BONDS,
  P2A_INITIAL_RELATIONS,
  P2A_NPCS,
  P2A_REGIONS,
  P2A_ROUTES,
  P2A_SUBLOCATIONS,
} from '../../content/p2a';
import type { WorldState } from '../types';
import type {
  P2AAttitude,
  P2ABond,
  P2AChronicleEntry,
  P2AEnemyTemplateDef,
  P2ANpc,
  P2ANpcDef,
  P2ARegionDef,
  P2ARegionId,
  P2ARouteDef,
  P2AState,
  P2ASublocationDef,
  P2ASublocationId,
  P2AWorldEvent,
} from './types';

export const P2A_REGION_BY_ID: Record<string, P2ARegionDef> = Object.fromEntries(
  P2A_REGIONS.map((region) => [region.id, region]),
);

export const P2A_SUBLOCATION_BY_ID: Record<string, P2ASublocationDef> =
  Object.fromEntries(P2A_SUBLOCATIONS.map((sub) => [sub.id, sub]));

export const P2A_ROUTE_BY_ID: Record<string, P2ARouteDef> = Object.fromEntries(
  P2A_ROUTES.map((route) => [route.id, route]),
);

export const P2A_NPC_DEF_BY_ID: Record<string, P2ANpcDef> = Object.fromEntries(
  P2A_NPCS.map((npc) => [npc.id, npc]),
);

export const P2A_ENEMY_BY_ID: Record<string, P2AEnemyTemplateDef> =
  Object.fromEntries(P2A_ENEMIES.map((enemy) => [enemy.id, enemy]));

export function relationKey(fromId: string, toId: string): string {
  return `${fromId}>${toId}`;
}

function blankAttitude(fromId: string, toId: string): P2AAttitude {
  return {
    fromId,
    toId,
    familiarity: 0,
    affection: 0,
    trust: 0,
    hatred: 0,
    lastContactDay: -999,
    lastTalkDay: -999,
    lastGiftDay: -999,
    lastAskDay: -999,
    lastSparDay: -999,
    memories: [],
  };
}

export function peekAttitude(
  state: P2AState,
  fromId: string,
  toId: string,
): P2AAttitude {
  return (
    state.relations[relationKey(fromId, toId)] ?? blankAttitude(fromId, toId)
  );
}

export function ensureAttitude(
  state: P2AState,
  fromId: string,
  toId: string,
): P2AAttitude {
  const key = relationKey(fromId, toId);
  if (!state.relations[key]) state.relations[key] = blankAttitude(fromId, toId);
  return state.relations[key];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export interface AttitudeDelta {
  familiarity?: number;
  affection?: number;
  trust?: number;
  hatred?: number;
}

export function changeAttitude(
  state: P2AState,
  fromId: string,
  toId: string,
  delta: AttitudeDelta,
  day: number,
  memory?: string,
): P2AAttitude {
  const edge = ensureAttitude(state, fromId, toId);
  edge.familiarity = clamp(edge.familiarity + (delta.familiarity ?? 0), 0, 100);
  edge.affection = clamp(edge.affection + (delta.affection ?? 0), -100, 100);
  edge.trust = clamp(edge.trust + (delta.trust ?? 0), 0, 100);
  edge.hatred = clamp(edge.hatred + (delta.hatred ?? 0), 0, 100);
  edge.lastContactDay = day;
  if (memory) {
    edge.memories.push({ day, text: memory });
    if (edge.memories.length > 10) edge.memories.splice(0, edge.memories.length - 10);
  }
  return edge;
}

export function nextRandom(state: P2AState): number {
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

export function randomInt(state: P2AState, min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.floor(nextRandom(state) * (max - min + 1));
}

export function addChronicle(
  state: P2AState,
  entry: Omit<P2AChronicleEntry, 'id'>,
): P2AChronicleEntry {
  const next: P2AChronicleEntry = {
    id: `chron_${state.nextChronicleSeq}`,
    ...entry,
  };
  state.nextChronicleSeq += 1;
  state.chronicle.push(next);
  if (state.chronicle.length > 160) {
    state.chronicle.splice(0, state.chronicle.length - 160);
  }
  return next;
}

export function currentSublocation(state: P2AState): P2ASublocationDef {
  return (
    P2A_SUBLOCATION_BY_ID[state.location.sublocationId] ??
    P2A_SUBLOCATIONS[0]
  );
}

export function currentRegion(state: P2AState): P2ARegionDef {
  return P2A_REGION_BY_ID[state.location.regionId] ?? P2A_REGIONS[0];
}

export function getPlayer(world: WorldState) {
  return world.characters.find((c) => c.id === world.playerId) ?? world.characters[0];
}

export function setLocation(
  world: WorldState,
  sublocationId: P2ASublocationId,
): void {
  const state = ensureP2AState(world);
  const def = P2A_SUBLOCATION_BY_ID[sublocationId];
  if (!def) return;
  state.location = {
    kind: 'sublocation',
    regionId: def.regionId,
    sublocationId: def.id,
  };
  if (!state.knownRegions.includes(def.regionId)) state.knownRegions.push(def.regionId);
  if (!state.knownSublocations.includes(def.id)) state.knownSublocations.push(def.id);
  const player = getPlayer(world);
  const region = P2A_REGION_BY_ID[def.regionId];
  if (player && region) player.currentQiMult = region.qiMult;
  void currentSublocation;
}

export function createInitialEvents(): P2AWorldEvent[] {
  return [
    {
      id: 'evt_ancient_cave_1',
      template: 'ancient_cave',
      title: '古修洞府现世',
      summary:
        '栖霞山低阶灵眼连续七夜灵光冲霄，有人看见山腹中现出半扇石门。古修洞府只开一隙，机缘与凶险同在。',
      regionId: 'qixia',
      sublocationId: 'qixia_lingyan',
      startDay: 0,
      endDay: 24,
      phase: 'open',
      status: 'active',
      npcIds: ['lu_shouzhuo', 'shen_qingluo', 'bai_yan'],
      payload: { claimed: false },
      choices: [
        {
          id: 'enter',
          label: '入府探查',
          description: '需亲至栖霞灵眼。洞府中或许有古修遗藏，也可能有守府禁制。',
          requiresLocation: true,
        },
        {
          id: 'observe',
          label: '远观灵光',
          description: '不入洞府，只记下灵光起落，增广见闻。',
        },
      ],
      resolvedDay: null,
      result: null,
    },
    {
      id: 'evt_mine_1',
      template: 'faction_conflict',
      title: '灵矿谷起风波',
      summary:
        '太苍楚氏与新来的散修在灵矿谷对峙。楚云起要守矿，阮青说谷中古修刻痕该由发现者共探，石伯夹在中间左右为难。',
      regionId: 'taicang',
      sublocationId: 'taicang_kuanggu',
      startDay: 0,
      endDay: 26,
      phase: 'climax',
      status: 'active',
      npcIds: ['chu_yunqi', 'ruan_qing', 'shi_bo'],
      payload: { tension: 70 },
      choices: [
        {
          id: 'side_chu',
          label: '助楚氏护矿',
          description: '帮楚云起稳住矿谷秩序，可能获得楚氏好感。',
        },
        {
          id: 'side_ruan',
          label: '替散修说话',
          description: '为阮青争一处落脚与探矿的余地，可能得罪楚氏。',
        },
        {
          id: 'watch',
          label: '静观其变',
          description: '不站队，只把此事记在心里。',
        },
      ],
      resolvedDay: null,
      result: null,
    },
    {
      id: 'evt_breakthrough_1',
      template: 'strong_breakthrough',
      title: '沈听雪闭关冲筑基',
      summary:
        '天枢沈氏天骄沈听雪闭关冲击筑基，沈氏别院灵光三日不散。若有人护法，或许能记下一段同道之谊。',
      regionId: 'tianshu',
      sublocationId: 'tianshu_shen',
      startDay: 0,
      endDay: 18,
      phase: 'open',
      status: 'active',
      npcIds: ['shen_tingxue'],
      payload: { npcId: 'shen_tingxue', guarded: false },
      choices: [
        {
          id: 'guard',
          label: '前往护法',
          description: '需亲至天枢沈氏别院。守关数日，结一份善缘。',
          requiresLocation: true,
        },
        {
          id: 'watch',
          label: '遥祝道成',
          description: '在远方留意此事的结果。',
        },
      ],
      resolvedDay: null,
      result: null,
    },
  ];
}

function seedInitialNpcs(): Record<string, P2ANpc> {
  const npcs: Record<string, P2ANpc> = {};
  P2A_NPCS.forEach((def, index) => {
    npcs[def.id] = {
      id: def.id,
      name: def.name,
      gender: def.gender,
      age: def.age,
      title: def.title,
      role: def.role,
      affiliation: def.affiliation,
      regionId: def.regionId,
      sublocationId: def.sublocationId,
      realmLabel: def.realmLabel,
      realmRank: def.realmRank,
      hp: def.hp,
      maxHp: def.hp,
      qi: def.qi,
      maxQi: def.qi,
      attack: def.attack,
      defense: def.defense,
      goal: def.goal,
      goalType: def.goalType,
      personality: def.personality,
      activity: def.initialActivity,
      activityUntilDay: 2 + (index % 4),
      nextThinkDay: 1 + (index % 6),
      alive: true,
      potentialMaster: def.potentialMaster,
      rivalCandidate: def.rivalCandidate,
      giftPreference: def.giftPreference,
      skillName: def.skillName,
      description: def.description,
    };
  });
  return npcs;
}

export function makeInitialP2AState(world: WorldState): P2AState {
  const player = getPlayer(world);
  const birthId = player?.birthPlaceId as string;
  const startDef = P2A_SUBLOCATION_BY_ID[birthId] ?? P2A_SUBLOCATIONS[0];
  const regionStates: P2AState['regionStates'] = {};
  for (const region of P2A_REGIONS) {
    regionStates[region.id] = {
      qi: region.qiLevel,
      danger: region.danger,
      control: region.control,
      activeEventIds: [],
    };
  }
  const routeStates: P2AState['routeStates'] = {};
  for (const route of P2A_ROUTES) {
    routeStates[route.id] = {
      status: route.dangerModifier >= 2 ? 'risky' : 'open',
      dangerModifier: route.dangerModifier,
    };
  }
  const relations: Record<string, P2AAttitude> = {};
  for (const rel of P2A_INITIAL_RELATIONS) {
    relations[relationKey(rel.a, rel.b)] = {
      fromId: rel.a,
      toId: rel.b,
      familiarity: rel.familiarity,
      affection: rel.affection,
      trust: rel.trust,
      hatred: rel.hatred,
      lastContactDay: 0,
      lastTalkDay: -999,
      lastGiftDay: -999,
      lastAskDay: -999,
      lastSparDay: -999,
      memories: [{ day: 0, text: rel.note }],
    };
  }
  const npcs = seedInitialNpcs();
  for (const npc of Object.values(npcs)) {
    const sameSub = npc.sublocationId === startDef.id;
    const sameRegion = npc.regionId === startDef.regionId;
    if (!sameRegion) continue;
    const familiarity = sameSub ? 18 : 6;
    const memory = sameSub
      ? `在${startDef.shortName}初识，彼此打过照面`
      : `听闻过${npc.name}的名号`;
    relations[relationKey('player', npc.id)] = {
      fromId: 'player',
      toId: npc.id,
      familiarity,
      affection: 0,
      trust: 0,
      hatred: 0,
      lastContactDay: 0,
      lastTalkDay: -999,
      lastGiftDay: -999,
      lastAskDay: -999,
      lastSparDay: -999,
      memories: [{ day: 0, text: memory }],
    };
    relations[relationKey(npc.id, 'player')] = {
      fromId: npc.id,
      toId: 'player',
      familiarity,
      affection: 0,
      trust: 0,
      hatred: 0,
      lastContactDay: 0,
      lastTalkDay: -999,
      lastGiftDay: -999,
      lastAskDay: -999,
      lastSparDay: -999,
      memories: [{ day: 0, text: '听说了这个新来的年轻人' }],
    };
  }
  const bonds = P2A_INITIAL_BONDS.map((bond) => ({ ...bond, active: true }));
  let seedValue = 0x1a2b3c4d;
  for (let i = 0; i < world.seed.length; i++) {
    seedValue = (Math.imul(seedValue, 31) + world.seed.charCodeAt(i)) >>> 0;
  }
  const initialEvents = createInitialEvents();
  for (const event of initialEvents) {
    regionStates[event.regionId]?.activeEventIds.push(event.id);
  }
  const state: P2AState = {
    version: 1,
    location: {
      kind: 'sublocation',
      regionId: startDef.regionId,
      sublocationId: startDef.id,
    },
    knownRegions: [startDef.regionId],
    knownSublocations: [startDef.id],
    regionStates,
    routeStates,
    npcs,
    relations,
    bonds,
    events: initialEvents,
    chronicle: [],
    activeCombat: null,
    exploreRecords: {},
    rngState: seedValue || 0x1a2b3c4d,
    nextEventSeq: 4,
    nextBondSeq: bonds.length + 1,
    nextChronicleSeq: 1,
    insight: 0,
    flags: {},
  };
  addChronicle(state, {
    day: 0,
    category: 'world',
    text: `你自${startDef.name}启程，踏入玄洲七域。栖霞灵眼、太苍矿谷与天枢沈氏近来都不平静。`,
    regionId: startDef.regionId,
    npcId: null,
  });
  addChronicle(state, {
    day: 0,
    category: 'world',
    text: '古修洞府现世、灵矿谷起风波、沈听雪闭关冲筑基——三件事正在玄洲各处同时发生。',
    regionId: null,
    npcId: null,
  });
  return state;
}

export function ensureP2AState(world: WorldState): P2AState {
  if (!world.p2a) {
    world.p2a = makeInitialP2AState(world);
  }
  const player = getPlayer(world);
  const region = P2A_REGION_BY_ID[world.p2a.location.regionId];
  if (player && region) player.currentQiMult = region.qiMult;
  return world.p2a;
}

export function ensureP2AWorld(world: WorldState): P2AState {
  return ensureP2AState(world);
}

export function addBond(
  state: P2AState,
  bond: Omit<P2ABond, 'id'> & { id?: string },
): P2ABond {
  const created: P2ABond = {
    ...bond,
    id: bond.id ?? `bond_${state.nextBondSeq++}`,
  };
  state.bonds.push(created);
  return created;
}

/** Type re-export used by UI; prevents accidental duplicate definitions. */
export type { P2AAttitude, P2AChronicleEntry, P2AEnemyTemplateDef, P2ANpc, P2ANpcDef, P2ARegionDef, P2ARegionId, P2ARouteDef, P2AState, P2ASublocationDef, P2ASublocationId, P2AWorldEvent };
