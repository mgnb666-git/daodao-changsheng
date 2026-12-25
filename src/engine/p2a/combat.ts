import { P2A_COMBAT_SKILLS } from '../../content/p2a';
import { getMaxHp, getMaxQi } from '../character/stats';
import {
  addItem,
  addStones,
  countItem,
  removeItem,
  spendStones,
} from '../items/assets';
import type { WorldState } from '../types';
import {
  addChronicle,
  addBond,
  ensureP2AState,
  getPlayer,
  nextRandom,
  P2A_ENEMY_BY_ID,
  randomInt,
} from './state';
import type {
  P2ACombat,
  P2ACombatAction,
  P2ACombatEnemy,
  P2ANpc,
  P2AState,
} from './types';

export interface CombatActionResult {
  ok: boolean;
  message: string;
  finished: boolean;
}

export function combatSkillsFor(state: WorldState, playerPath: 'qi' | 'body') {
  void state;
  return P2A_COMBAT_SKILLS[playerPath];
}

export function makeWildEnemy(
  world: WorldState,
  state: P2AState,
  templateId: string,
): P2ACombatEnemy {
  const def = P2A_ENEMY_BY_ID[templateId] ?? P2A_ENEMY_BY_ID.wild_wolf;
  const region = state.regionStates[state.location.regionId];
  const danger = region?.danger ?? 1;
  const scale = 1 + Math.max(0, danger - 1) * 0.12;
  const suffix = `${world.clock.absoluteDay}_${state.nextEventSeq++}`;
  return {
    id: `enemy_${def.id}_${suffix}`,
    name: def.name,
    title: def.title,
    template: def.id,
    ai: def.ai,
    hp: Math.round(def.hp * scale),
    maxHp: Math.round(def.hp * scale),
    qi: def.qi,
    maxQi: def.qi,
    attack: Math.round(def.attack * scale),
    defense: Math.round(def.defense * scale),
    skillName: def.skillName,
    rewardStones: def.rewardStones,
    rewardItemId: def.rewardItemId,
    rewardItemQty: def.rewardItemQty,
    description: def.description,
  };
}

export function startWildCombat(
  world: WorldState,
  state: P2AState,
  templateId: string,
): P2ACombat | null {
  if (state.activeCombat) return state.activeCombat;
  const enemy = makeWildEnemy(world, state, templateId);
  const combat: P2ACombat = {
    id: `combat_${state.nextEventSeq++}`,
    kind: 'wild',
    enemy,
    npcId: null,
    turn: 1,
    log: [`${enemy.title}「${enemy.name}」拦住了去路。`],
    guarding: false,
    startDay: world.clock.absoluteDay,
  };
  state.activeCombat = combat;
  addChronicle(state, {
    day: world.clock.absoluteDay,
    category: 'combat',
    text: `你在${state.location.sublocationId}附近遭遇了${enemy.name}。`,
    regionId: state.location.regionId,
    npcId: null,
  });
  return combat;
}

export function startSparCombat(
  world: WorldState,
  state: P2AState,
  npc: P2ANpc,
): P2ACombat | null {
  if (state.activeCombat) return state.activeCombat;
  const enemy: P2ACombatEnemy = {
    id: `npc_${npc.id}`,
    name: npc.name,
    title: `${npc.title} · 切磋`,
    template: npc.realmRank >= 5 ? 'blood_cultist' : npc.realmRank >= 2 ? 'rogue_cultivator' : 'mountain_bandit',
    ai: 'cultivator',
    hp: Math.max(20, Math.round(npc.hp * 0.7)),
    maxHp: Math.max(20, Math.round(npc.hp * 0.7)),
    qi: npc.qi,
    maxQi: npc.maxQi,
    attack: Math.max(5, Math.round(npc.attack * 0.85)),
    defense: Math.max(1, Math.round(npc.defense * 0.8)),
    skillName: npc.skillName,
    rewardStones: 0,
    rewardItemId: null,
    rewardItemQty: 0,
    description: `${npc.name}拱手而立，示意点到为止。`,
  };
  const combat: P2ACombat = {
    id: `spar_${state.nextEventSeq++}`,
    kind: 'spar',
    enemy,
    npcId: npc.id,
    turn: 1,
    log: [`与${npc.name}切磋：点到为止，不伤性命。`],
    guarding: false,
    startDay: world.clock.absoluteDay,
  };
  state.activeCombat = combat;
  addChronicle(state, {
    day: world.clock.absoluteDay,
    category: 'combat',
    text: `你向${npc.name}提出切磋，二人于${state.location.sublocationId}交手。`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return combat;
}

function endCombat(state: P2AState): void {
  state.activeCombat = null;
}

function playerBaseDamage(world: WorldState, state: P2AState): number {
  const player = getPlayer(world);
  return (
    9 +
    Math.floor(player.primary.genGu / 6) +
    Math.floor(player.primary.tiPo / 8) +
    randomInt(state, 0, 3)
  );
}

function enemyDamage(
  world: WorldState,
  state: P2AState,
  combat: P2ACombat,
  guarding: boolean,
): number {
  const player = getPlayer(world);
  const raw =
    combat.enemy.attack +
    randomInt(state, 0, 3) +
    (combat.turn % 3 === 0 ? 3 : 0);
  const mitigation = Math.floor(player.primary.tiPo / 14);
  const guarded = guarding ? Math.floor(raw * 0.45) : raw;
  return Math.max(2, guarded - mitigation);
}

function finishSparWin(world: WorldState, state: P2AState, combat: P2ACombat, day: number): string {
  void world;
  const npcId = combat.npcId;
  const npc = npcId ? state.npcs[npcId] : null;
  endCombat(state);
  if (!npc) return '切磋结束。';
  const attitude = state.relations[`player>${npc.id}`] ?? null;
  if (attitude) {
    attitude.familiarity = Math.min(100, attitude.familiarity + 8);
    attitude.affection = Math.min(100, attitude.affection + 4);
    attitude.trust = Math.min(100, attitude.trust + 4);
    attitude.lastContactDay = day;
    attitude.lastSparDay = day;
    attitude.memories.push({ day, text: `与你在${state.location.sublocationId}切磋，败于你手，心服口服。` });
  }
  if (npc.rivalCandidate) {
    const hasRival = state.bonds.some(
      (bond) =>
        bond.kind === 'rival' &&
        bond.active &&
        ((bond.rivalAId === 'player' && bond.rivalBId === npc.id) ||
          (bond.rivalBId === 'player' && bond.rivalAId === npc.id)),
    );
    if (!hasRival) {
      addBond(state, {
        kind: 'rival',
        masterId: '',
        discipleId: '',
        rivalAId: 'player',
        rivalBId: npc.id,
        sinceDay: day,
        reason: '切磋败于你手，约定日后再较高下',
        active: true,
      });
    }
  }
  addChronicle(state, {
    day,
    category: 'combat',
    text: `切磋：你在${state.location.sublocationId}胜了${npc.name}，二人相视一笑。`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return `${npc.name}拱手认负：“这一场，是我输了。”你们的关系更近了一步。`;
}

function finishWildWin(world: WorldState, state: P2AState, combat: P2ACombat, day: number): string {
  const enemy = combat.enemy;
  endCombat(state);
  const stones = enemy.rewardStones;
  if (stones > 0) addStones(world, stones);
  if (enemy.rewardItemId && enemy.rewardItemQty > 0) {
    addItem(world, enemy.rewardItemId as never, enemy.rewardItemQty);
  }
  const rewardText = `${stones > 0 ? `${stones} 碎灵石` : ''}${enemy.rewardItemId && enemy.rewardItemQty > 0 ? `${stones > 0 ? '、' : ''}${enemy.rewardItemQty} 枚战利品` : ''}`;
  addChronicle(state, {
    day,
    category: 'combat',
    text: `你在${state.location.sublocationId}击败了${enemy.name}${rewardText ? `，获得${rewardText}` : ''}。`,
    regionId: state.location.regionId,
    npcId: null,
  });
  return `你击败了${enemy.name}。${rewardText ? `获得：${rewardText}。` : ''}`;
}

function handlePlayerDefeat(world: WorldState, state: P2AState, combat: P2ACombat, day: number): string {
  const player = getPlayer(world);
  player.hp = 1;
  endCombat(state);
  if (combat.kind === 'spar' && combat.npcId) {
    const npc = state.npcs[combat.npcId];
    if (npc) {
      const attitude = state.relations[`player>${npc.id}`] ?? null;
      if (attitude) {
        attitude.familiarity = Math.min(100, attitude.familiarity + 5);
        attitude.affection = Math.min(100, attitude.affection + 1);
        attitude.lastSparDay = day;
        attitude.lastContactDay = day;
        attitude.memories.push({ day, text: `与你在${state.location.sublocationId}切磋，你败在他手下，但并未退缩。` });
      }
      addChronicle(state, {
        day,
        category: 'combat',
        text: `切磋：你在${state.location.sublocationId}败给${npc.name}，拱手认负。`,
        regionId: state.location.regionId,
        npcId: npc.id,
      });
      return `你败给了${npc.name}。对方收手：“承让。”你只受了些皮外伤。`;
    }
  }
  const lost = Math.min(20, Math.max(0, Math.floor((world.accounts.find((a) => a.ownerRef.id === world.playerId)?.stones ?? 0) * 0.2)));
  if (lost > 0) spendStones(world, lost);
  addChronicle(state, {
    day,
    category: 'combat',
    text: `你在${state.location.sublocationId}被${combat.enemy.name}击倒，重伤败退，遗失${lost}碎灵石。`,
    regionId: state.location.regionId,
    npcId: null,
  });
  return `你被${combat.enemy.name}击倒，重伤败退${lost > 0 ? `，遗失 ${lost} 碎灵石` : ''}。幸得一口气在，退回安全处。`;
}

export function performCombatAction(
  world: WorldState,
  action: P2ACombatAction,
): CombatActionResult {
  const state = ensureP2AState(world);
  const combat = state.activeCombat;
  if (!combat) return { ok: false, message: '当前没有进行中的战斗。', finished: true };
  const player = getPlayer(world);
  const day = world.clock.absoluteDay;
  const skills = combatSkillsFor(world, player.method.path);
  combat.log = combat.log.slice(-8);

  if (combat.turn > 30) {
    endCombat(state);
    return { ok: true, message: '缠斗过久，双方各自罢手。', finished: true };
  }

  let playerText = '';
  let skipEnemy = false;

  if (action === 'attack') {
    const dmg = Math.max(3, playerBaseDamage(world, state) - Math.floor(combat.enemy.defense / 2));
    combat.enemy.hp = Math.max(0, combat.enemy.hp - dmg);
    playerText = `你攻出一招，造成 ${dmg} 点伤害。`;
    combat.log.push(playerText);
  } else if (action === 'skill1' || action === 'skill2') {
    const skill = skills.find((candidate) => candidate.id === action) ?? skills[0];
    if (player.qi < skill.qiCost) {
      return { ok: false, message: `灵力不足，无法施展「${skill.name}」（需 ${skill.qiCost} 灵力）。`, finished: false };
    }
    player.qi -= skill.qiCost;
    const dmg = Math.max(
      4,
      Math.floor((playerBaseDamage(world, state) + 2) * skill.multiplier) -
        Math.floor(combat.enemy.defense / 2),
    );
    combat.enemy.hp = Math.max(0, combat.enemy.hp - dmg);
    playerText = `你施展「${skill.name}」，造成 ${dmg} 点伤害。`;
    combat.log.push(playerText);
  } else if (action === 'guard') {
    combat.guarding = true;
    const maxQi = getMaxQi(player);
    player.qi = Math.min(maxQi, player.qi + 6);
    playerText = '你凝神守势，回转了 6 点灵力。';
    combat.log.push(playerText);
  } else if (action === 'item') {
    if (countItem(world, 'healing_pill') <= 0) {
      return { ok: false, message: '行囊里没有回春丹。', finished: false };
    }
    const maxHp = getMaxHp(player);
    const heal = Math.max(10, Math.ceil(maxHp * 0.35));
    removeItem(world, 'healing_pill', 1);
    player.hp = Math.min(maxHp, player.hp + heal);
    playerText = `你服下一枚回春丹，恢复 ${heal} 点生命。`;
    combat.log.push(playerText);
  } else if (action === 'observe') {
    combat.guarding = true;
    playerText = `你凝神观察${combat.enemy.name}：${combat.enemy.description}（生命 ${combat.enemy.hp}/${combat.enemy.maxHp}）。`;
    combat.log.push(playerText);
  } else if (action === 'flee') {
    const chance = combat.kind === 'spar' ? 0.7 : 0.55 + Math.min(0.25, player.primary.qiYun * 0.012);
    if (nextRandom(state) < chance) {
      endCombat(state);
      const message = combat.kind === 'spar' ? '你拱手告退，切磋到此为止。' : '你寻得空隙，脱身而去。';
      addChronicle(state, {
        day,
        category: 'combat',
        text: `你在${state.location.sublocationId}脱离与${combat.enemy.name}的战斗。`,
        regionId: state.location.regionId,
        npcId: combat.npcId,
      });
      return { ok: true, message, finished: true };
    }
    playerText = '你想抽身退走，却被对方拦住去路。';
    combat.log.push(playerText);
    skipEnemy = false;
  }

  combat.log = combat.log.slice(-10);

  if (combat.enemy.hp <= 0) {
    if (combat.kind === 'spar') {
      return { ok: true, message: finishSparWin(world, state, combat, day), finished: true };
    }
    return { ok: true, message: finishWildWin(world, state, combat, day), finished: true };
  }
  if (skipEnemy) return { ok: true, message: playerText, finished: false };

  // Enemy may flee when badly hurt (wild only).
  if (
    combat.kind === 'wild' &&
    combat.enemy.hp / combat.enemy.maxHp < 0.3 &&
    (combat.enemy.ai === 'beast' || combat.enemy.ai === 'bandit') &&
    nextRandom(state) < 0.35
  ) {
    endCombat(state);
    const message = `${combat.enemy.name}见势不妙，扭头遁走了。`;
    addChronicle(state, {
      day,
      category: 'combat',
      text: `在${state.location.sublocationId}，${combat.enemy.name}从你手下遁走。`,
      regionId: state.location.regionId,
      npcId: null,
    });
    return { ok: true, message, finished: true };
  }

  const incoming = enemyDamage(world, state, combat, combat.guarding);
  combat.guarding = false;
  player.hp = Math.max(0, player.hp - incoming);
  const enemyText = `${combat.enemy.name}${combat.turn % 3 === 0 ? `施展「${combat.enemy.skillName}」` : '反击'}，造成 ${incoming} 点伤害。`;
  combat.log.push(enemyText);
  combat.log = combat.log.slice(-10);

  if (player.hp <= 0) {
    return { ok: true, message: handlePlayerDefeat(world, state, combat, day), finished: true };
  }
  combat.turn += 1;
  return {
    ok: true,
    message: `${playerText} ${enemyText}`,
    finished: false,
  };
}

export function getCombatEncounterForRegion(templateId: string): boolean {
  return Boolean(P2A_ENEMY_BY_ID[templateId]);
}
