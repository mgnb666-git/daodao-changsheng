import {
  P2A_SUBLOCATIONS,
} from '../../content/p2a';
import type { WorldState } from '../types';
import {
  addChronicle,
  changeAttitude,
  ensureAttitude,
  ensureP2AState,
  nextRandom,
  P2A_NPC_DEF_BY_ID,
  P2A_SUBLOCATION_BY_ID,
  randomInt,
} from './state';
import type {
  P2ANpc,
  P2AState,
  P2AWorldEvent,
} from './types';

const NPC_ACTIVITY_TEMPLATES: Record<string, string[]> = {
  传承: ['守庐打坐，偶尔远望山道', '整理旧剑谱，等候有缘人'],
  养家: ['背药篓上山采药', '把晒好的草药背去渡口换钱'],
  守土: ['沿渡口巡夜，修整渡船', '查看来往路引，护送过路乡亲'],
  争利: ['在祠堂与族老议事', '清点灵眼附近的田契'],
  争胜: ['演练招式，琢磨同辈的破绽', '打听各路天骄的近况'],
  求道: ['闭关吐纳，推演瓶颈', '翻阅道藏，琢磨突破之法'],
  守序: ['在旧巷茶摊调解纠纷', '巡查仙城灵脉异动'],
  求财: ['在货栈盘账', '打听各地行情与消息'],
  寻宝: ['翻找古物残片，辨认古修刻痕', '对着一张残图推演洞府方位'],
  寻亲: ['向过路香客打听兄长下落', '沿着旧路寻找旧日线索'],
  守心: ['在莲池旁打坐', '为香客讲一段心经'],
  夺位: ['在血煞矿督工，清点血煞石', '与魔宗执事密谈，试探口风'],
  守位: ['在矿口催缴血煞石', '训斥偷懒的矿工'],
  求存: ['在溪边藏匿干粮', '照看家人，留意矿上的动静'],
  守业: ['在别院炼器，锤炼器胚', '巡查灵矿谷的矿道'],
  济人: ['在棚屋替人看诊', '整理晒干的药材'],
  复起: ['在内城旧宅翻检族谱', '拜访旧日故人，探听朝中消息'],
};

function activityFor(npc: P2ANpc, state: P2AState): string {
  if (npc.alive === false) return '已逝';
  const templates = NPC_ACTIVITY_TEMPLATES[npc.goalType] ?? ['在附近走动，留意四周'];
  if (npc.rivalCandidate && nextRandom(state) < 0.3) {
    return '打探同辈修士的近况，暗中较劲';
  }
  return templates[Math.floor(nextRandom(state) * templates.length) % templates.length];
}

export function activeEvents(state: P2AState): P2AWorldEvent[] {
  return state.events.filter((event) => event.status === 'active');
}

export function refreshActiveEventIds(state: P2AState): void {
  for (const regionState of Object.values(state.regionStates)) {
    regionState.activeEventIds = [];
  }
  for (const event of state.events) {
    if (event.status === 'active') {
      const regionState = state.regionStates[event.regionId];
      if (regionState && !regionState.activeEventIds.includes(event.id)) {
        regionState.activeEventIds.push(event.id);
      }
    }
  }
}

export function finishEvent(
  state: P2AState,
  event: P2AWorldEvent,
  day: number,
  result: string,
  status: 'resolved' | 'expired' = 'resolved',
): void {
  if (event.status !== 'active') return;
  event.status = status;
  event.resolvedDay = day;
  event.result = result;
  refreshActiveEventIds(state);
}

export function npcRealmAfterBreakthrough(npc: P2ANpc, success: boolean): void {
  if (!success) {
    npc.hp = Math.max(1, npc.hp - 35);
    return;
  }
  if (npc.realmRank >= 4) {
    npc.realmRank += 1;
    npc.realmLabel = npc.realmRank >= 6 ? '筑基后期' : npc.realmRank === 5 ? '筑基初期' : npc.realmLabel;
    npc.maxHp += 70;
    npc.hp = npc.maxHp;
    npc.maxQi += 30;
    npc.qi = npc.maxQi;
    npc.attack += 6;
    npc.defense += 3;
  } else if (npc.realmRank >= 1) {
    npc.realmRank = Math.min(4, npc.realmRank + 1);
    npc.realmLabel =
      npc.realmRank === 1
        ? '炼气初期'
        : npc.realmRank === 2
          ? '炼气中期'
          : npc.realmRank === 3
            ? '炼气后期'
            : '炼气圆满';
    npc.maxHp += 28;
    npc.hp = npc.maxHp;
    npc.maxQi += 12;
    npc.qi = npc.maxQi;
    npc.attack += 2;
    npc.defense += 1;
  }
}

export function resolveStrongBreakthrough(
  world: WorldState,
  state: P2AState,
  event: P2AWorldEvent,
  day: number,
): void {
  const npcId = String(event.payload.npcId ?? event.npcIds[0] ?? '');
  const npc = state.npcs[npcId];
  if (!npc || !npc.alive) {
    finishEvent(state, event, day, '闭关者已不在人世，此事无疾而终。', 'expired');
    addChronicle(state, {
      day,
      category: 'world',
      text: `${event.title}：闭关者已不在人世，此事无疾而终。`,
      regionId: event.regionId,
      npcId: npcId || null,
    });
    return;
  }
  const guarded = event.payload.guarded === true;
  const success = nextRandom(state) < (guarded ? 0.9 : 0.55);
  if (success) {
    npcRealmAfterBreakthrough(npc, true);
    const result = `${npc.name}破境成功，晋入${npc.realmLabel}。${guarded ? '护法者亦沾了一份喜气。' : ''}`;
    finishEvent(state, event, day, result);
    addChronicle(state, {
      day,
      category: 'world',
      text: `天枢风云：${result}`,
      regionId: event.regionId,
      npcId: npc.id,
    });
  } else {
    npcRealmAfterBreakthrough(npc, false);
    const result = `${npc.name}冲击筑基未成，经脉震荡、元气受损，但道心未折。`;
    finishEvent(state, event, day, result);
    addChronicle(state, {
      day,
      category: 'world',
      text: `天枢风云：${result}`,
      regionId: event.regionId,
      npcId: npc.id,
    });
  }
  void world;
}

export function generateStrongBreakthroughEvent(
  state: P2AState,
  day: number,
): P2AWorldEvent | null {
  const candidates = ['chu_yunqi', 'lu_qinghe', 'lu_shouzhuo', 'shen_tingxue'];
  const cycle = Number(state.flags.strongEventCycle ?? 0);
  let npc: P2ANpc | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const candidate = state.npcs[candidates[(cycle + i) % candidates.length]];
    if (candidate && candidate.alive && candidate.realmRank >= 3 && candidate.realmRank <= 4) {
      npc = candidate;
      break;
    }
  }
  state.flags.strongEventCycle = cycle + 1;
  if (!npc) return null;
  const event: P2AWorldEvent = {
    id: `evt_strong_${state.nextEventSeq++}`,
    template: 'strong_breakthrough',
    title: `${npc.name}闭关冲击${npc.realmRank >= 4 ? '筑基' : '更高境界'}`,
    summary: `${npc.name}近日闭关冲击瓶颈，${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '居所'}附近灵气隐隐汇聚。若能前往护法，或可结一段同道之缘。`,
    regionId: npc.regionId,
    sublocationId: npc.sublocationId,
    startDay: day,
    endDay: day + 18,
    phase: 'open',
    status: 'active',
    npcIds: [npc.id],
    payload: { npcId: npc.id, guarded: false },
    choices: [
      {
        id: 'guard',
        label: '前往护法',
        description: `需亲至${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '其闭关地'}。守关数日，结一份善缘。`,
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
  };
  state.events.push(event);
  addChronicle(state, {
    day,
    category: 'world',
    text: `${npc.name}闭关冲关的消息传开，${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '其居所'}附近灵气渐聚。`,
    regionId: npc.regionId,
    npcId: npc.id,
  });
  refreshActiveEventIds(state);
  return event;
}

export function generateFactionConflictEvent(
  state: P2AState,
  day: number,
  where: 'taicang' | 'xuehe',
): P2AWorldEvent | null {
  if (where === 'xuehe') {
    const event: P2AWorldEvent = {
      id: `evt_faction_xuehe_${state.nextEventSeq++}`,
      template: 'faction_conflict',
      title: '血河渊暗流涌动',
      summary:
        '血河魔宗内部争位愈演愈烈：殷无咎要扩矿练兵，厉三则借监工之权中饱私囊。血溪村的阿蘅一家，又被推到风口浪尖。',
      regionId: 'xuehe',
      sublocationId: 'xuehe_kuang',
      startDay: day,
      endDay: day + 24,
      phase: 'climax',
      status: 'active',
      npcIds: ['yin_wujiu', 'li_san', 'a_heng'],
      payload: { tension: 80 },
      choices: [
        {
          id: 'side_yin',
          label: '助殷无咎整肃矿务',
          description: '替少主压住厉三的贪墨，也许能得一份魔宗人情。',
        },
        {
          id: 'side_li',
          label: '借厉三之手搅局',
          description: '让矿上更乱一些，自己好从中取利。',
        },
        {
          id: 'watch',
          label: '不趟这趟浑水',
          description: '把血河渊的暗流记在心里，暂不表态。',
        },
      ],
      resolvedDay: null,
      result: null,
    };
    state.events.push(event);
    addChronicle(state, {
      day,
      category: 'world',
      text: '血河渊暗流涌动：殷无咎与厉三在血煞矿明争暗斗，阿蘅一家的处境愈发艰难。',
      regionId: 'xuehe',
      npcId: null,
    });
    refreshActiveEventIds(state);
    return event;
  }
  const event: P2AWorldEvent = {
    id: `evt_faction_taicang_${state.nextEventSeq++}`,
    template: 'faction_conflict',
    title: '灵矿谷再起争端',
    summary:
      '太苍灵矿谷又起摩擦：楚氏护矿打手与散修各执一词，楚云起与阮青都不肯先退一步。',
    regionId: 'taicang',
    sublocationId: 'taicang_kuanggu',
    startDay: day,
    endDay: day + 24,
    phase: 'climax',
    status: 'active',
    npcIds: ['chu_yunqi', 'ruan_qing', 'shi_bo'],
    payload: { tension: 65 },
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
  };
  state.events.push(event);
  addChronicle(state, {
    day,
    category: 'world',
    text: '太苍灵矿谷再起争端：楚氏与散修各执一词，矿道上的气氛一日紧过一日。',
    regionId: 'taicang',
    npcId: null,
  });
  refreshActiveEventIds(state);
  return event;
}

export function generateNotableDeathEvent(
  state: P2AState,
  day: number,
  npcId: string,
): P2AWorldEvent | null {
  const npc = state.npcs[npcId];
  if (!npc || !npc.alive) return null;
  npc.alive = false;
  npc.hp = 0;
  npc.activity = '已逝';
  const event: P2AWorldEvent = {
    id: `evt_death_${state.nextEventSeq++}`,
    template: 'notable_death',
    title: `${npc.name}旧疾复发，病逝于${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '居所'}`,
    summary: `${npc.title}${npc.name}于${P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '居所'}病逝，年 ${npc.age} 岁。${npc.goal}——这个念想终究停在了半途。`,
    regionId: npc.regionId,
    sublocationId: npc.sublocationId,
    startDay: day,
    endDay: day + 12,
    phase: 'open',
    status: 'active',
    npcIds: [npc.id],
    payload: { npcId: npc.id },
    choices: [
      {
        id: 'mourn',
        label: '前往凭吊',
        description: '送一盏薄酒，记下他未竟的心愿。',
        requiresLocation: true,
      },
      {
        id: 'watch',
        label: '默记此事',
        description: '不前往，只在天下纪事中留下这一段。',
      },
    ],
    resolvedDay: null,
    result: null,
  };
  state.events.push(event);
  addChronicle(state, {
    day,
    category: 'world',
    text: `${event.title}。一个未竟的念想，就此停在半途。`,
    regionId: npc.regionId,
    npcId: npc.id,
  });
  refreshActiveEventIds(state);
  return event;
}

export function tickNpc(world: WorldState, state: P2AState, npc: P2ANpc, day: number): void {
  if (!npc.alive) return;
  if (day < npc.nextThinkDay) return;
  const previousSub = npc.sublocationId;
  const moveChance = npc.potentialMaster ? 0.06 : 0.28;
  if (nextRandom(state) < moveChance) {
    const options = P2A_SUBLOCATIONS.filter(
      (sub) => sub.regionId === npc.regionId && sub.id !== npc.sublocationId,
    );
    if (options.length > 0) {
      npc.sublocationId = options[Math.floor(nextRandom(state) * options.length) % options.length].id;
    }
  }
  npc.activity = activityFor(npc, state);
  npc.activityUntilDay = day + 3 + randomInt(state, 0, 4);
  npc.nextThinkDay = npc.activityUntilDay;
  const subName = P2A_SUBLOCATION_BY_ID[npc.sublocationId]?.name ?? '附近';
  if (npc.sublocationId !== previousSub) {
    const previousName = P2A_SUBLOCATION_BY_ID[previousSub]?.name ?? '他处';
    addChronicle(state, {
      day,
      category: 'npc',
      text: `${npc.name}自${previousName}来到${subName}，${npc.activity}。`,
      regionId: npc.regionId,
      npcId: npc.id,
    });
  } else if (nextRandom(state) < 0.45) {
    addChronicle(state, {
      day,
      category: 'npc',
      text: `${npc.name}在${subName}${npc.activity}。`,
      regionId: npc.regionId,
      npcId: npc.id,
    });
  }
  // NPC–NPC 之间的日常往来：同区域有缘便说几句话，不围绕玩家。
  if (nextRandom(state) < 0.15) {
    const neighbours = Object.values(state.npcs).filter(
      (other) =>
        other.alive &&
        other.id !== npc.id &&
        other.regionId === npc.regionId,
    );
    if (neighbours.length > 0) {
      const other = neighbours[Math.floor(nextRandom(state) * neighbours.length) % neighbours.length];
      changeAttitude(state, npc.id, other.id, { familiarity: 2, affection: 1, trust: 1 }, day);
      changeAttitude(state, other.id, npc.id, { familiarity: 2, affection: 1, trust: 1 }, day);
      if (nextRandom(state) < 0.4) {
        addChronicle(state, {
          day,
          category: 'npc',
          text: `${npc.name}与${other.name}在${subName}交谈了片刻。`,
          regionId: npc.regionId,
          npcId: npc.id,
        });
      }
    }
  }
  void world;
}

function tickDirector(state: P2AState, day: number): void {
  if (day === 24) {
    generateStrongBreakthroughEvent(state, day);
    return;
  }
  if (day === 36 && !state.flags.notable_death_done && state.npcs.gu_changning?.alive) {
    state.flags.notable_death_done = true;
    generateNotableDeathEvent(state, day, 'gu_changning');
    return;
  }
  if (day === 48) {
    generateFactionConflictEvent(state, day, 'xuehe');
    return;
  }
  if (day > 48 && day % 24 === 0 && activeEvents(state).length < 3) {
    const cycle = Number(state.flags.directorCycle ?? 0);
    state.flags.directorCycle = cycle + 1;
    if (cycle % 3 === 0) generateStrongBreakthroughEvent(state, day);
    else if (cycle % 3 === 1) generateFactionConflictEvent(state, day, cycle % 2 === 0 ? 'taicang' : 'xuehe');
    else generateFactionConflictEvent(state, day, 'taicang');
  }
}

function tickDay(world: WorldState, state: P2AState, day: number): void {
  for (const npc of Object.values(state.npcs)) {
    tickNpc(world, state, npc, day);
  }
  for (const event of state.events) {
    if (event.status !== 'active' || day < event.endDay) continue;
    if (event.template === 'strong_breakthrough') {
      resolveStrongBreakthrough(world, state, event, day);
    } else if (event.template === 'ancient_cave') {
      finishEvent(state, event, day, '古修洞府的石门缓缓合拢，遗藏再度沉入山腹。', 'expired');
      addChronicle(state, {
        day,
        category: 'world',
        text: '古修洞府的石门合拢，栖霞灵眼重归平静；有人错过，也有人仍在山中寻觅。',
        regionId: event.regionId,
        npcId: null,
      });
    } else if (event.template === 'faction_conflict') {
      const side = String(event.payload.side ?? '');
      const result =
        event.regionId === 'xuehe'
          ? side === 'side_yin'
            ? '殷无咎压下矿上杂音，厉三收敛了几分；血河渊暂时归于阴沉。'
            : side === 'side_li'
              ? '厉三借势坐大，血煞矿上的怨气更重了。'
              : '血河渊的暗流仍在继续，最终无人真正得利。'
          : side === 'side_chu'
            ? '楚氏稳住了灵矿谷，散修暂且退去；楚云起记下了这份人情。'
            : side === 'side_ruan'
              ? '楚氏让出一段废巷给散修落脚，矿谷的争端暂时平息。'
              : '楚氏与散修各退一步，灵矿谷的风波暂时止息。';
      finishEvent(state, event, day, result);
      addChronicle(state, {
        day,
        category: 'world',
        text: `${event.title}：${result}`,
        regionId: event.regionId,
        npcId: null,
      });
    } else {
      finishEvent(state, event, day, '此事已成了旧闻，只剩纪事中的几行字。');
    }
  }
  tickDirector(state, day);
  refreshActiveEventIds(state);
}

/** Advance P2A NPC/world simulation for days that already happened in clock. */
export function advanceP2aDays(world: WorldState, days: number): void {
  if (days <= 0) return;
  const state = ensureP2AState(world);
  const endDay = world.clock.absoluteDay;
  const startDay = endDay - days + 1;
  for (let day = startDay; day <= endDay; day++) {
    tickDay(world, state, day);
  }
  refreshActiveEventIds(state);
}

/** Advance the shared absoluteDay clock by days and run the P2A world tick. */
export function advanceP2ATime(world: WorldState, days: number): void {
  if (days <= 0) return;
  world.clock.absoluteDay += days;
  advanceP2aDays(world, days);
}

export function initialNpcList(state: P2AState): P2ANpc[] {
  return Object.values(state.npcs);
}

export function ensureNpcAttitude(state: P2AState, fromId: string, toId: string) {
  return ensureAttitude(state, fromId, toId);
}

export function npcDefName(npcId: string): string {
  return P2A_NPC_DEF_BY_ID[npcId]?.name ?? npcId;
}
