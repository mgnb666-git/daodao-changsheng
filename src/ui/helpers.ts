import { BIRTHPLACE_BY_ID, REALM_BY_ID, ROOT_QUALITY_BY_ID, ROOT_TYPE_BY_ID } from '../content';
import {
  analyzeBreakthrough,
  formatRealmLabel,
  getAge,
  getConditionCultMult,
  getCultivationRate,
  getHeartDemonBand,
  getLifespanYears,
  getMaxHp,
  getMaxQi,
  getRealmFor,
  getRemainingLifespanDays,
  getStageRequirement,
  isCultivationFull,
} from '../engine';
import type { Character, WorldState } from '../engine/types';

export function signed(value: number, digits = 0): string {
  const rounded = Number(value.toFixed(digits));
  return `${rounded > 0 ? '+' : ''}${rounded}`;
}

export function fmtNumber(value: number, digits = 0): string {
  return Number(value).toLocaleString('zh-CN', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

export function formatPercent(value: number, digits = 0): string {
  return `${Number(value).toFixed(digits)}%`;
}

export function formatUpdatedAt(iso: string): string {
  try {
    const date = new Date(iso);
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    const hh = String(date.getHours()).padStart(2, '0');
    const mm = String(date.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d} ${hh}:${mm}`;
  } catch {
    return iso;
  }
}

export function characterTraitLine(character: Character): string {
  const realm = getRealmFor(character);
  return `${realm.name} · ${realm.stages[character.realm.stageIndex] ?? ''}`;
}

export function locationName(world: WorldState): string {
  const p = world.characters.find((c) => c.id === world.playerId);
  return p ? BIRTHPLACE_BY_ID[p.birthPlaceId]?.name ?? '未知之地' : '未知之地';
}

export interface Guidance {
  title: string;
  text: string;
  page: 'home' | 'cultivation' | 'character' | 'inventory' | 'saves' | 'help' | 'more';
}

export function getGuidance(world: WorldState): Guidance {
  const player = world.characters.find((c) => c.id === world.playerId);
  if (!player) return { title: '静候机缘', text: '此世尚无角色。', page: 'home' };
  if (world.ending) {
    return { title: '此世终了', text: '旧卷已合。可回到标题，再启新篇。', page: 'home' };
  }
  if (world.pendingDecision) {
    return {
      title: '一桩因果待决',
      text: '眼前之事尚未落定。先作出选择，再续前路。',
      page: 'home',
    };
  }
  const full = isCultivationFull(player);
  const info = analyzeBreakthrough(world, player);
  if (full && info.canAttempt) {
    return {
      title: '破境之机已至',
      text: `修为圆满，可尝试破入${REALM_BY_ID[info.targetRealmId].name}。破境有风险，请先看清推演。`,
      page: 'cultivation',
    };
  }
  if (player.heartDemon >= 60) {
    return {
      title: '心魔渐重',
      text: `心魔 ${player.heartDemon}，持续拖慢修炼并削弱破境。可“澄心”或服清心丹，也可暂时静养。`,
      page: 'cultivation',
    };
  }
  const severe = player.conditions.find((c) => c.type === 'injury_heavy' || c.type === 'qi_deviation' || c.type === 'meridian_damage');
  if (severe) {
    return {
      title: '伤势未愈',
      text: `身负「${severe.label}」，修炼与破境都会受影响。可调息静养，或服回春丹。`,
      page: 'cultivation',
    };
  }
  if (full) {
    return {
      title: '修为圆满',
      text: info.reasons.length ? `已至瓶颈：${info.reasons.join('；')}。` : '可前往修炼页推演破境。',
      page: 'cultivation',
    };
  }
  if (player.hp < getMaxHp(player) * 0.5 || player.qi < getMaxQi(player) * 0.3) {
    return {
      title: '气血未复',
      text: '气血或灵力偏低。可调息静养，恢复后再行修炼。',
      page: 'cultivation',
    };
  }
  if (player.method.path === 'body') {
    return {
      title: '以体入道',
      text: '无灵根者不能引气。淬体与闭关皆可积累修为；每 30 个淬体日还会增长体魄。',
      page: 'cultivation',
    };
  }
  const rate = getCultivationRate(player, 'meditate');
  return {
    title: '稳步修行',
    text: `打坐、闭关或历练皆可。当前每日常规约 ${rate.toFixed(1)} 修为；修为圆满后即可推演破境。`,
    page: 'cultivation',
  };
}

export function getLifespanWarning(character: Character, day: number): string | null {
  const remaining = getRemainingLifespanDays(character, day);
  if (remaining <= 7) return `寿元只剩 ${remaining} 日。`;
  if (remaining <= 100) return `寿元只剩 ${remaining} 日，灯火将尽。`;
  if (remaining <= 360) return `寿元仅余一年。`;
  if (remaining <= 3600) return `寿元不足十年。`;
  return null;
}

export function getHeartDemonLabel(value: number): string {
  return getHeartDemonBand(value).label;
}

export function getRealmShort(world: WorldState): string {
  const player = world.characters.find((c) => c.id === world.playerId);
  if (!player) return '';
  return formatRealmLabel(player);
}

export function getRootDisplay(character: Character): string {
  const root = ROOT_TYPE_BY_ID[character.root.typeId];
  if (!root) return '';
  const q = character.root.qualityId ? ROOT_QUALITY_BY_ID[character.root.qualityId] : null;
  return q ? `${root.name} · ${q.name}` : root.name;
}

export function getAgeAndLifespan(character: Character, day: number): string {
  const age = getAge(character, day);
  return `${age} 岁 / 寿元 ${getLifespanYears(character)} 年`;
}

export function cultivationTone(character: Character): 'ink' | 'gold' | 'jade' {
  if (getConditionCultMult(character) < 1) return 'jade';
  return 'gold';
}

export function getConditionTone(type: string): 'danger' | 'muted' {
  return type === 'injury_light' ? 'muted' : 'danger';
}

export function stageRequirementText(character: Character): string {
  const req = getStageRequirement(character);
  return `${Math.floor(character.realm.cultivation).toLocaleString('zh-CN')} / ${req.toLocaleString('zh-CN')}`;
}
