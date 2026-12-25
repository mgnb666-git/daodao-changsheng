import { P2A_REGIONS } from '../../content/p2a';
import { getStageRequirement } from '../character/stats';
import {
  addItem,
  addStones,
  canAffordStones,
  spendStones,
} from '../items/assets';
import type { Command, DispatchResult, WorldState } from '../types';
import { executeCommand } from '../world/commands';
import {
  performCombatAction,
  startSparCombat,
  startWildCombat,
} from './combat';
import {
  addBond,
  addChronicle,
  changeAttitude,
  clamp,
  ensureAttitude,
  ensureP2AState,
  getPlayer,
  nextRandom,
  P2A_ROUTE_BY_ID,
  P2A_SUBLOCATION_BY_ID,
  randomInt,
  setLocation,
} from './state';
import type {
  P2ACommand,
  P2ACombatAction,
  P2ANpc,
  P2AState,
  P2AWorldEvent,
} from './types';
import {
  activeEvents,
  advanceP2ATime,
  advanceP2aDays,
  finishEvent,
  resolveStrongBreakthrough,
} from './world';

function reject(message: string): DispatchResult {
  return { ok: false, message, stoppedReason: 'rejected' };
}

function accepted(message: string, reason: DispatchResult['stoppedReason'] = 'completed'): DispatchResult {
  return { ok: true, message, stoppedReason: reason };
}

export function isP2ACommand(command: Command): command is P2ACommand {
  return command.type.startsWith('p2');
}

const LOOT_BY_REGION: Record<string, string[]> = {
  qixia: ['healing_pill', 'calming_pill'],
  daliang: ['healing_pill', 'calming_pill'],
  tianshu: ['calming_pill', 'qi_gathering_pill'],
  taiqing: ['healing_pill', 'qi_gathering_pill'],
  xumi: ['calming_pill'],
  xuehe: ['body_tempering_pill', 'qi_gathering_pill'],
  taicang: ['qi_gathering_pill', 'body_tempering_pill'],
};

function guardPlayable(world: WorldState, state: P2AState): DispatchResult | null {
  if (world.ending) return reject('这一世已到终章，无法再启程。');
  if (world.pendingDecision) return reject('当前还有待处理的事件或结果，请先处理。');
  if (world.currentAction) return reject('当前正在行动中，请先完成或收功。');
  if (state.activeCombat) return reject('战斗尚未结束，无法进行其他行动。');
  return null;
}

function npcInRegion(world: WorldState, state: P2AState, npcId: string): P2ANpc | DispatchResult {
  void world;
  const npc = state.npcs[npcId];
  if (!npc) return reject('没有这位人物。');
  if (!npc.alive) return reject(`${npc.name}已经不在人世。`);
  if (npc.regionId !== state.location.regionId) {
    const place = P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? npc.regionId;
    return reject(`${npc.name}如今在${place}，不在你所在的区域。`);
  }
  return npc;
}

function explore(world: WorldState, state: P2AState, mode: 'near' | 'deep'): DispatchResult {
  const blocked = guardPlayable(world, state);
  if (blocked) return blocked;
  const sub = P2A_SUBLOCATION_BY_ID[state.location.sublocationId];
  const region = P2A_REGIONS.find((candidate) => candidate.id === state.location.regionId);
  if (!sub || !region) return reject('当前地点数据缺失。');
  const days = mode === 'deep' ? 3 : 1;
  const beforeDay = world.clock.absoluteDay;
  let record = state.exploreRecords[sub.id];
  if (!record || beforeDay - record.day > 30) {
    record = { day: beforeDay, count: 0 };
    state.exploreRecords[sub.id] = record;
  }
  record.count += 1;
  record.day = beforeDay;
  const count = record.count;
  advanceP2ATime(world, days);
  const day = world.clock.absoluteDay;

  const danger = clamp(
    Math.round(region.danger + sub.dangerModifier + (mode === 'deep' ? 0.5 : 0)),
    1,
    5,
  );
  const encounterChance =
    (mode === 'deep' ? 0.24 : 0.1) + danger * 0.045 + Math.min(0.22, count * 0.04);
  if (nextRandom(state) < encounterChance) {
    const templates = region.encounters;
    const template = templates[Math.floor(nextRandom(state) * templates.length) % templates.length];
    startWildCombat(world, state, template);
    addChronicle(state, {
      day,
      category: 'explore',
      text: `你${mode === 'deep' ? '深入' : '就近'}探查${sub.name}，撞见${state.activeCombat?.enemy.name ?? '不速之客'}。`,
      regionId: region.id,
      npcId: null,
    });
    const message = `你在${sub.name}${mode === 'deep' ? '深入探查了三日，' : '走了走，'}惊动了${state.activeCombat?.enemy.title ?? '一个敌人'}「${state.activeCombat?.enemy.name ?? ''}」！`;
    return accepted(message, 'checkpoint');
  }

  let clueText = '';
  const cave = state.events.find(
    (event) =>
      event.template === 'ancient_cave' &&
      event.status === 'active' &&
      event.sublocationId === sub.id,
  );
  if (cave && nextRandom(state) < 0.35) {
    clueText = '你在石缝间发现几道古修刻痕，像是某处洞府留下的引路标记。';
  }

  const decayed = count > 4 && beforeDay - record.day <= 12;
  const lootChance = (mode === 'deep' ? 0.88 : 0.72) - (decayed ? 0.32 : 0);
  if (count >= 6 && mode === 'near') {
    addChronicle(state, {
      day,
      category: 'explore',
      text: `你再探${sub.name}，此处已被你翻遍，只余几声鸟鸣。`,
      regionId: region.id,
      npcId: null,
    });
    return accepted(`你再探${sub.name}，此处已被你翻遍，空手而回。${clueText}`);
  }
  if (nextRandom(state) >= lootChance) {
    addChronicle(state, {
      day,
      category: 'explore',
      text: `你${mode === 'deep' ? '深入' : '就近'}探查${sub.name}，未有所得。${clueText}`,
      regionId: region.id,
      npcId: null,
    });
    return accepted(`你在${sub.name}${mode === 'deep' ? '深入探查三日' : '转了一圈'}，未能找到值得带走的东西。${clueText}`);
  }

  const rewardScale = decayed ? 0.55 : mode === 'deep' ? 1.35 : 1;
  const stones = Math.max(2, Math.round(randomInt(state, 4, 10 + danger * 4 + (mode === 'deep' ? 8 : 0)) * rewardScale));
  addStones(world, stones);
  let itemId: string | null = null;
  if (nextRandom(state) < (mode === 'deep' ? 0.55 : 0.28)) {
    const loot = LOOT_BY_REGION[region.id] ?? ['healing_pill'];
    itemId = loot[Math.floor(nextRandom(state) * loot.length) % loot.length];
    addItem(world, itemId as never, 1);
  }
  const itemName = itemId
    ? itemId === 'healing_pill'
      ? '回春丹'
      : itemId === 'calming_pill'
        ? '清心丹'
        : itemId === 'qi_gathering_pill'
          ? '聚气丹'
          : itemId === 'body_tempering_pill'
            ? '淬体丹'
            : itemId
    : '';
  const message = `你在${sub.name}${mode === 'deep' ? '深入探查三日' : '走了走'}，找到 ${stones} 碎灵石${itemName ? `与一枚${itemName}` : ''}。${decayed ? '此地被你翻得勤了，收获已不如初时。' : ''}${clueText}`;
  addChronicle(state, {
    day,
    category: 'explore',
    text: message,
    regionId: region.id,
    npcId: null,
  });
  return accepted(message, 'checkpoint');
}

function talk(world: WorldState, state: P2AState, npcId: string): DispatchResult {
  const found = npcInRegion(world, state, npcId);
  if ('ok' in found) return found;
  const npc = found;
  const edge = ensureAttitude(state, 'player', npc.id);
  const dayBefore = world.clock.absoluteDay;
  if (edge.lastTalkDay >= 0 && dayBefore - edge.lastTalkDay < 3) {
    return reject(`你与${npc.name}刚谈过不久，过三日再来更有话可说。`);
  }
  advanceP2ATime(world, 1);
  const day = world.clock.absoluteDay;
  if (!state.npcs[npc.id]?.alive) return reject(`${npc.name}已不在人世。`);
  const alreadyClose = edge.familiarity >= 45;
  changeAttitude(
    state,
    'player',
    npc.id,
    { familiarity: alreadyClose ? 3 : 7, affection: alreadyClose ? 1 : 2, trust: alreadyClose ? 0 : 1 },
    day,
    `与${npc.name}在${state.location.sublocationId}相谈。`,
  );
  changeAttitude(
    state,
    npc.id,
    'player',
    { familiarity: 5, affection: 1, trust: 1 },
    day,
    '与这个年轻人说了一会儿话。',
  );
  edge.lastTalkDay = day;
  const lines: Record<string, string> = {
    传承: '修行先修心。你若有心向道，便从守住一念开始。',
    养家: '山里草药好，就是山路难走。你若得空，也替我看一眼崖边那丛紫苏。',
    守土: '渡口夜里有狼，也有不干净的人。你若要过河，天黑了就喊我一声。',
    争利: '这世道，地契写的是谁的名字，灵眼就是谁的。你说是不是这个理？',
    争胜: '你倒是面生。是来碰机缘的，还是来争机缘的？',
    求道: '筑基哪有那么容易。可我若不试，便一辈子只能看别人御风。',
    守序: '散修有散修的活法。只要不坏了规矩，天枢旧巷总有你一碗茶。',
    求财: '买消息？可以。先说说，你愿意拿什么来换。',
    寻宝: '这年头，真东西都藏得深。你若有古物残片，不妨拿来我瞧瞧。',
    寻亲: '我兄长……已经失踪很久了。你若见过他，请一定告诉我。',
    守心: '莲池的水不动，不是因为没有风，是它学会了不跟着风走。',
    夺位: '血河渊只认强者。你若挡我的路，最好先想想自己的分量。',
    守位: '矿上的规矩是我定的。识相点，少管闲事。',
    求存: '我只想带家人离开这里。你若能帮我们，我……我记你一辈子。',
    守业: '楚氏守这座矿守了几代人，凭什么让外人说进就进？',
    济人: '诊金看着给。没钱的……先赊着，回头再说。',
    复起: '顾氏不是没有过风光。总有一天，我会把牌匾重新挂回去。',
  };
  const line = lines[npc.goalType] ?? '这世道不太平，你一个人在外，多留个心眼。';
  addChronicle(state, {
    day,
    category: 'social',
    text: `你与${npc.name}交谈：${line}`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return accepted(`${npc.name}：“${line}”（好感与信任略有加深）`);
}

function gift(world: WorldState, state: P2AState, npcId: string, amountInput?: number): DispatchResult {
  const found = npcInRegion(world, state, npcId);
  if ('ok' in found) return found;
  const npc = found;
  const amount = Math.max(5, Math.min(100, Math.floor(amountInput ?? 20)));
  const edge = ensureAttitude(state, 'player', npc.id);
  const dayBefore = world.clock.absoluteDay;
  if (edge.familiarity < 1) return reject('你与对方尚未相识，冒然送礼不合适。');
  if (edge.lastGiftDay >= 0 && dayBefore - edge.lastGiftDay < 7) {
    return reject(`你近日已给${npc.name}送过礼，礼多人不怪，但也不宜太频。`);
  }
  if (!canAffordStones(world, amount)) return reject(`碎灵石不足，至少需要 ${amount} 枚。`);
  advanceP2ATime(world, 1);
  const day = world.clock.absoluteDay;
  spendStones(world, amount);
  const gain = Math.max(1, Math.min(8, Math.round(amount / 8)));
  changeAttitude(
    state,
    'player',
    npc.id,
    { familiarity: 3, affection: 2 + gain, trust: 1 + Math.floor(gain / 2) },
    day,
    `你赠${npc.name}${amount}碎灵石，对方记下了这份情。`,
  );
  changeAttitude(
    state,
    npc.id,
    'player',
    { familiarity: 2, affection: 1 + gain, trust: 1 },
    day,
    `收到${amount}碎灵石，礼不重，心意却不轻。`,
  );
  edge.lastGiftDay = day;
  addChronicle(state, {
    day,
    category: 'social',
    text: `你赠${npc.name}${amount}碎灵石（偏好：${npc.giftPreference}）。`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return accepted(`你赠${npc.name}${amount}枚碎灵石。${npc.name}收下了，神色温和了几分。`);
}

function ask(world: WorldState, state: P2AState, npcId: string): DispatchResult {
  const found = npcInRegion(world, state, npcId);
  if ('ok' in found) return found;
  const npc = found;
  const isDisciple = state.bonds.some(
    (bond) =>
      bond.kind === 'masterDisciple' &&
      bond.active &&
      bond.masterId === npc.id &&
      bond.discipleId === 'player',
  );
  if (!isDisciple) return reject(`你尚未拜入${npc.name}门下，无从请教。`);
  const edge = ensureAttitude(state, 'player', npc.id);
  const dayBefore = world.clock.absoluteDay;
  if (edge.lastAskDay >= 0 && dayBefore - edge.lastAskDay < 7) {
    return reject(`你近日已向${npc.name}请教过，先把学到的东西消化几日。`);
  }
  advanceP2ATime(world, 1);
  const day = world.clock.absoluteDay;
  const player = getPlayer(world);
  const gain = Math.max(5, Math.floor(getStageRequirement(player) * 0.07));
  player.realm.cultivation += gain;
  state.insight += 1;
  edge.lastAskDay = day;
  changeAttitude(state, 'player', npc.id, { familiarity: 2, affection: 2, trust: 2 }, day, `向${npc.name}请教修行疑难。`);
  changeAttitude(state, npc.id, 'player', { familiarity: 2, affection: 2, trust: 2 }, day, `倾囊指点弟子片刻。`);
  addChronicle(state, {
    day,
    category: 'social',
    text: `你向${npc.name}请教，得一番点拨，修为增长 ${gain}。`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return accepted(`${npc.name}为你拆解疑难，你的修为增长了 ${gain}。（累计受教 ${state.insight} 次）`);
}

function spar(world: WorldState, state: P2AState, npcId: string): DispatchResult {
  const found = npcInRegion(world, state, npcId);
  if ('ok' in found) return found;
  const npc = found;
  const edge = ensureAttitude(state, 'player', npc.id);
  const dayBefore = world.clock.absoluteDay;
  if (edge.lastSparDay >= 0 && dayBefore - edge.lastSparDay < 7) {
    return reject(`你与${npc.name}七日内已切磋过，先各自沉淀几日。`);
  }
  advanceP2ATime(world, 1);
  const day = world.clock.absoluteDay;
  edge.lastSparDay = day;
  edge.lastContactDay = day;
  startSparCombat(world, state, npc);
  return accepted(`你与${npc.name}拱手为礼，于${P2A_SUBLOCATION_BY_ID[state.location.sublocationId]?.name ?? '当地'}切磋。点到为止，不伤性命。`, 'checkpoint');
}

function becomeDisciple(world: WorldState, state: P2AState, npcId: string): DispatchResult {
  const found = npcInRegion(world, state, npcId);
  if ('ok' in found) return found;
  const npc = found;
  if (!npc.potentialMaster) return reject(`${npc.name}目前没有收徒的打算。`);
  const existingMaster = state.bonds.find(
    (bond) => bond.kind === 'masterDisciple' && bond.active && bond.discipleId === 'player',
  );
  if (existingMaster) {
    if (existingMaster.masterId === npc.id) return reject(`你已是${npc.name}的弟子。`);
    return reject('你已经有了师父，不宜再拜他人门下。');
  }
  const edge = ensureAttitude(state, 'player', npc.id);
  const needFamiliarity = npc.id === 'yunhe_zhenren' ? 32 : 15;
  const needAffection = npc.id === 'yunhe_zhenren' ? 18 : 8;
  const needTrust = npc.id === 'yunhe_zhenren' ? 12 : 4;
  if (edge.familiarity < needFamiliarity || edge.affection < needAffection || edge.trust < needTrust) {
    return reject(
      `${npc.name}尚未认可你的道心。需先多打交道：熟悉 ${needFamiliarity}、好感 ${needAffection}、信任 ${needTrust}（当前 ${Math.round(edge.familiarity)} / ${Math.round(edge.affection)} / ${Math.round(edge.trust)}）。`,
    );
  }
  advanceP2ATime(world, 1);
  const day = world.clock.absoluteDay;
  addBond(state, {
    kind: 'masterDisciple',
    masterId: npc.id,
    discipleId: 'player',
    rivalAId: '',
    rivalBId: '',
    sinceDay: day,
    reason: `${npc.name}收你为徒`,
    active: true,
  });
  changeAttitude(state, 'player', npc.id, { familiarity: 8, affection: 8, trust: 10 }, day, `拜${npc.name}为师，行过拜师礼。`);
  changeAttitude(state, npc.id, 'player', { familiarity: 8, affection: 8, trust: 8 }, day, `收下一名新弟子，将衣钵寄望于他。`);
  addChronicle(state, {
    day,
    category: 'social',
    text: `你于${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '当地'}拜${npc.name}为师。`,
    regionId: state.location.regionId,
    npcId: npc.id,
  });
  return accepted(`你向${npc.name}行了拜师礼。从此，你可向师父“请教”，修途上多了一盏灯。`);
}

function resolveFactionChoice(world: WorldState, state: P2AState, event: P2AWorldEvent, optionId: string, day: number): string {
  if (event.regionId === 'xuehe') {
    if (optionId === 'side_yin') {
      changeAttitude(state, 'player', 'yin_wujiu', { familiarity: 5, affection: 3, trust: 8 }, day, '你助他整肃矿务。');
      changeAttitude(state, 'player', 'li_san', { familiarity: 3, affection: -8, hatred: 6 }, day, '你挡了他的财路。');
      changeAttitude(state, 'player', 'a_heng', { familiarity: 3, affection: 4, trust: 4 }, day, '你替矿上压下了一些欺压。');
      finishEvent(state, event, day, '殷无咎借你之势整肃矿务，厉三怀恨在心；血溪村暂时松了口气。');
      return '殷无咎对你的表态很满意，厉三却记下了你。血溪村暂时安稳了些。';
    }
    if (optionId === 'side_li') {
      changeAttitude(state, 'player', 'li_san', { familiarity: 4, affection: 3, trust: 3 }, day, '你替他搅了一局。');
      changeAttitude(state, 'player', 'a_heng', { familiarity: 2, affection: -5, hatred: 3 }, day, '你助厉三作恶，阿蘅眼里多了几分惧怕。');
      changeAttitude(state, 'player', 'yin_wujiu', { familiarity: 2, affection: -4 }, day, '你坏了他的整肃。');
      finishEvent(state, event, day, '厉三借势坐大，血溪村的日子更难了。');
      return '你借厉三之手搅乱了矿务。厉三拍着你的肩笑，阿蘅却退了一步。';
    }
    finishEvent(state, event, day, '你静观血河渊的暗流，未发一言。');
    return '你静观其变，把血河渊的暗流记在了心里。';
  }
  if (optionId === 'side_chu') {
    changeAttitude(state, 'player', 'chu_yunqi', { familiarity: 6, affection: 6, trust: 7 }, day, '你站在楚氏一方，帮他稳住了矿谷。');
    changeAttitude(state, 'player', 'ruan_qing', { familiarity: 3, affection: -5, hatred: 2 }, day, '你站在楚氏一边，挡了她的路。');
    changeAttitude(state, 'player', 'shi_bo', { familiarity: 4, affection: 4, trust: 4 }, day, '你帮矿上说了话。');
    addStones(world, 15);
    finishEvent(state, event, day, '楚氏稳住了灵矿谷；楚云起记住了你的仗义，赠你十五枚碎灵石。');
    return '你帮楚氏稳住矿谷。楚云起向你拱手，石伯也朝你点了点头。得 15 碎灵石。';
  }
  if (optionId === 'side_ruan') {
    changeAttitude(state, 'player', 'ruan_qing', { familiarity: 6, affection: 7, trust: 8 }, day, '你替散修说了话，争下一处落脚地。');
    changeAttitude(state, 'player', 'chu_yunqi', { familiarity: 4, affection: -4, trust: -1 }, day, '你站在散修一边。');
    changeAttitude(state, 'player', 'shi_bo', { familiarity: 3, affection: 1 }, day, '你替矿谷留了余地。');
    finishEvent(state, event, day, '楚氏让出一段废巷，散修得以落脚；阮青记下了你这份人情。');
    return '你替散修说话，楚氏让出一段废巷。阮青郑重向你道谢，楚云起却只是挑了挑眉。';
  }
  finishEvent(state, event, day, '你静观灵矿谷风波，未站队。');
  return '你静观其变，灵矿谷的风波暂时平息。';
}

function participateEvent(world: WorldState, state: P2AState, eventId: string, optionId: string): DispatchResult {
  const blocked = guardPlayable(world, state);
  if (blocked) return blocked;
  const event = state.events.find((candidate) => candidate.id === eventId);
  if (!event) return reject('没有这场天下事件。');
  if (event.status !== 'active') return reject('此事已经收束，只能去天下纪事中回看。');
  const choice = event.choices.find((candidate) => candidate.id === optionId);
  if (!choice) return reject('没有这个应对选项。');
  const dayBefore = world.clock.absoluteDay;
  if (choice.requiresLocation && state.location.sublocationId !== event.sublocationId) {
    const where = event.sublocationId ? P2A_SUBLOCATION_BY_ID[event.sublocationId]?.name : '当地';
    return reject(`此事需亲至${where ?? '当地'}才能参与。`);
  }
  if (event.template === 'ancient_cave') {
    if (optionId === 'enter') {
      if (event.payload.claimed === true) return reject('洞府遗藏已被取走，只剩遗迹。');
      const day = dayBefore;
      event.payload.claimed = true;
      const stones = randomInt(state, 32, 64);
      addStones(world, stones);
      addItem(world, 'calming_pill', 1);
      addItem(world, 'qi_gathering_pill', 1);
      changeAttitude(state, 'player', 'lu_shouzhuo', { familiarity: 3, affection: 2, trust: 3 }, day, '你从古修洞府平安归来，他松了一口气。');
      changeAttitude(state, 'player', 'shen_qingluo', { familiarity: 3, hatred: 2 }, day, '你抢先入了洞府，她有些不快。');
      finishEvent(state, event, day, '你入古修洞府，取了部分遗藏而出；洞府随即闭锁。');
      addChronicle(state, {
        day,
        category: 'player',
        text: `你入栖霞古修洞府，得 ${stones} 碎灵石、清心丹与聚气丹各一。`,
        regionId: event.regionId,
        npcId: null,
      });
      advanceP2ATime(world, 1);
      return accepted(`你入洞府取了遗藏：${stones} 碎灵石、清心丹、聚气丹各一。石门在身后缓缓合拢。${choice.label}`);
    }
    advanceP2ATime(world, 1);
    return accepted('你只在洞府外记下灵光起落，未贸然入内。');
  }
  if (event.template === 'strong_breakthrough') {
    const npcId = String(event.payload.npcId ?? event.npcIds[0] ?? '');
    const npc = state.npcs[npcId];
    if (optionId === 'guard') {
      event.payload.guarded = true;
      advanceP2ATime(world, 1);
      const day = world.clock.absoluteDay;
      changeAttitude(state, 'player', npcId, { familiarity: 8, affection: 5, trust: 8 }, day, `你在${P2A_SUBLOCATION_BY_ID[event.sublocationId ?? '']?.name ?? '闭关处'}为他护法。`);
      changeAttitude(state, npcId, 'player', { familiarity: 8, affection: 5, trust: 8 }, day, '闭关时有人在门外护法，这份情记下了。');
      addChronicle(state, {
        day,
        category: 'player',
        text: `你为${npc?.name ?? npcId}护法，守在关外一日一夜。`,
        regionId: event.regionId,
        npcId: npcId || null,
      });
      if (event.status === 'active' && day >= event.endDay) {
        resolveStrongBreakthrough(world, state, event, day);
      }
      const resultText = event.status !== 'active' && event.result ? ` ${event.result}` : ' 你于关外护法，静候天光。';
      return accepted(`${npc?.name ?? npcId}冲关之际，你在关外护法。${resultText}`);
    }
    advanceP2ATime(world, 1);
    if (event.status !== 'active' && event.result) return accepted(`你遥祝道成。${event.result}`);
    return accepted('你遥祝道成，静候此事的消息。');
  }
  if (event.template === 'faction_conflict') {
    if (optionId === 'watch') {
      advanceP2ATime(world, 1);
      return accepted('你未站队，只把此事记在了心里。');
    }
    const message = resolveFactionChoice(world, state, event, optionId, dayBefore);
    advanceP2ATime(world, 1);
    return accepted(message);
  }
  if (event.template === 'notable_death') {
    if (optionId === 'mourn') {
      state.insight += 1;
      addChronicle(state, {
        day: dayBefore,
        category: 'player',
        text: `你前往凭吊${state.npcs[event.npcIds[0]]?.name ?? '故人'}，记下他未竟的念想。`,
        regionId: event.regionId,
        npcId: event.npcIds[0] ?? null,
      });
      finishEvent(state, event, dayBefore, '你送了一盏薄酒，将他未竟的心愿记在心里。');
      advanceP2ATime(world, 1);
      return accepted('你前往凭吊，送了一盏薄酒。世事无常，你心里的某根弦被轻轻拨动。（受教 +1）');
    }
    advanceP2ATime(world, 1);
    return accepted('你未前往，只在心里默记此事。');
  }
  advanceP2ATime(world, 1);
  return accepted('此事已记入天下纪事。');
}

export function executeP2ACommand(world: WorldState, command: P2ACommand): DispatchResult {
  const state = ensureP2AState(world);
  if (command.type === 'p2CombatAction') {
    const result = performCombatAction(world, command.action as P2ACombatAction);
    return {
      ok: result.ok,
      message: result.message,
      stoppedReason: result.ok ? (result.finished ? 'completed' : 'checkpoint') : 'rejected',
    };
  }
  if (command.type === 'p2DismissEvent') return accepted('已阅。');
  const blocked = guardPlayable(world, state);
  if (blocked) return blocked;

  if (command.type === 'p2LocalMove') {
    const target = P2A_SUBLOCATION_BY_ID[command.toSublocationId];
    if (!target) return reject('没有这个目的地。');
    if (target.id === state.location.sublocationId) return reject('你已在此地。');
    if (target.regionId !== state.location.regionId) return reject('跨区域请走舆图上的路线，不能直接步行。');
    const previous = P2A_SUBLOCATION_BY_ID[state.location.sublocationId];
    advanceP2ATime(world, 1);
    setLocation(world, target.id);
    addChronicle(state, {
      day: world.clock.absoluteDay,
      category: 'travel',
      text: `你自${previous?.name ?? '旧地'}步行一日，来到${target.name}。`,
      regionId: target.regionId,
      npcId: null,
    });
    return accepted(`你步行一日，自${previous?.name ?? '旧地'}来到${target.name}。`);
  }

  if (command.type === 'p2Travel') {
    const route = P2A_ROUTE_BY_ID[command.routeId];
    if (!route) return reject('没有这条路线。');
    const routeState = state.routeStates[route.id];
    if (routeState?.status === 'blocked') return reject(`${route.name}暂被阻断。`);
    let destination: typeof route.toSublocationId | null = null;
    let fromId = route.fromSublocationId;
    let toId = route.toSublocationId;
    if (state.location.sublocationId === route.fromSublocationId) {
      destination = route.toSublocationId;
    } else if (state.location.sublocationId === route.toSublocationId) {
      destination = route.fromSublocationId;
      fromId = route.toSublocationId;
      toId = route.fromSublocationId;
    } else {
      return reject(`需先到达${P2A_SUBLOCATION_BY_ID[route.fromSublocationId]?.name ?? '路线端点'}或${P2A_SUBLOCATION_BY_ID[route.toSublocationId]?.name ?? '路线端点'}，才能启程走${route.name}。`);
    }
    const beforeDay = world.clock.absoluteDay;
    advanceP2ATime(world, route.days);
    setLocation(world, destination);
    addChronicle(state, {
      day: world.clock.absoluteDay,
      category: 'travel',
      text: `你沿${route.name}行 ${route.days} 日，自${P2A_SUBLOCATION_BY_ID[fromId]?.name ?? '起点'}抵达${P2A_SUBLOCATION_BY_ID[toId]?.name ?? '终点'}。`,
      regionId: P2A_SUBLOCATION_BY_ID[destination]?.regionId ?? state.location.regionId,
      npcId: null,
    });
    const nearby = activeEvents(state).filter((event) => event.regionId === state.location.regionId);
    const eventHint = nearby.length > 0 ? ` 此地正有天下事：${nearby.map((event) => event.title).join('、')}。` : '';
    return accepted(`你沿${route.name}走了 ${route.days} 日（第 ${beforeDay} 日启程），抵达${P2A_SUBLOCATION_BY_ID[destination]?.name ?? '终点'}。${eventHint}`);
  }

  if (command.type === 'p2Explore') return explore(world, state, command.mode);
  if (command.type === 'p2Talk') return talk(world, state, command.npcId);
  if (command.type === 'p2Gift') return gift(world, state, command.npcId, command.stones);
  if (command.type === 'p2Ask') return ask(world, state, command.npcId);
  if (command.type === 'p2Spar') return spar(world, state, command.npcId);
  if (command.type === 'p2BecomeDisciple') return becomeDisciple(world, state, command.npcId);
  if (command.type === 'p2ParticipateEvent') return participateEvent(world, state, command.eventId, command.optionId);
  return reject('尚未实现这个行动。');
}

/**
 * Session-facing command entry: P2A commands are dispatched to the new layer;
 * P1 commands run the unchanged P1 engine and then advance P2A NPC/world time
 * by exactly the elapsed days (never altering P1 fields or results).
 */
export function executePlayableCommand(world: WorldState, command: Command): DispatchResult {
  ensureP2AState(world);
  if (isP2ACommand(command)) {
    return executeP2ACommand(world, command);
  }
  if (world.p2a?.activeCombat) {
    return reject('战斗尚未结束，请先应对眼前的敌人。');
  }
  const beforeDay = world.clock.absoluteDay;
  const result = executeCommand(world, command);
  if (result.ok) {
    const elapsed = world.clock.absoluteDay - beforeDay;
    if (elapsed > 0) {
      // P1 has already advanced absoluteDay; advance P2A simulation for those days.
      advanceP2aDays(world, elapsed);
    }
  }
  return result;
}


