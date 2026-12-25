import type { EventDef, ItemDef, RealmDef, RootTypeDef } from '../engine/types';
import { ATTRIBUTE_KEYS, ELEMENT_KEYS, RESISTANCE_KEYS, SPECIAL_ELEMENT_KEYS } from '../engine/types';
import { EVENT_BY_ID, EVENTS } from './events';
import { ITEM_BY_ID, ITEMS } from './items';
import { METHOD_BY_ID, METHODS } from './methods';
import { ORIGINS, BIRTHPLACE_BY_ID, BIRTHPLACES } from './origins';
import { PHYSIQUES, PHYSIQUE_BY_ID } from './physiques';
import { REALMS, TOTAL_MINOR_STAGES } from './realms';
import { ROOT_QUALITIES, ROOT_TYPE_BY_ID, ROOT_TYPES, allowedQualitiesForRoot } from './roots';
import { TRAITS } from './traits';
import { APPEARANCES } from './appearances';

export interface ContentIssue {
  area: string;
  message: string;
}

function checkWeights(area: string, weights: { id: string; weight: number }[], issues: ContentIssue[]) {
  const sum = weights.reduce((acc, item) => acc + item.weight, 0);
  if (sum !== 100) issues.push({ area, message: `权重合计应为 100，实际为 ${sum}` });
  for (const item of weights) {
    if (!(item.weight > 0)) issues.push({ area, message: `${item.id} 权重必须 > 0` });
  }
}

function validateEvent(event: EventDef, issues: ContentIssue[]) {
  const area = `events.${event.id}`;
  if (!event.title || !event.body) issues.push({ area, message: '缺少标题或正文' });
  if (!(event.weight > 0)) issues.push({ area, message: '权重必须 > 0' });
  if (!(event.cooldownDays > 0)) issues.push({ area, message: '冷却必须 > 0' });
  if (!event.choices.length) issues.push({ area, message: '缺少选项' });
  for (const choice of event.choices) {
    if (!choice.id) issues.push({ area, message: '选项缺少 id' });
    if (!choice.label) issues.push({ area, message: `选项 ${choice.id} 缺少 label` });
    if (!choice.success.text) issues.push({ area, message: `选项 ${choice.id} 缺少成功文本` });
    if (choice.check && !choice.failure) {
      issues.push({ area, message: `选项 ${choice.id} 有检定但缺少失败结果` });
    }
    if (choice.check) {
      const m = choice.check.metric;
      const isAttr = (ATTRIBUTE_KEYS as string[]).includes(m);
      const isCombat = m === 'attack' || m === 'defense';
      const isRes = m.startsWith('res.') && RESISTANCE_KEYS.includes(m.slice(4) as never);
      if (!isAttr && !isCombat && !isRes) {
        issues.push({ area, message: `选项 ${choice.id} 的检定指标 ${m} 无效` });
      }
    }
    for (const outcome of [choice.success, choice.failure]) {
      if (!outcome) continue;
      if (!outcome.text) issues.push({ area, message: `选项 ${choice.id} 的结果文本为空` });
      for (const effect of outcome.effects) {
        if (effect.type === 'giveItem' && !ITEM_BY_ID[effect.defId]) {
          issues.push({ area, message: `选项 ${choice.id} 给予未定义物品 ${effect.defId}` });
        }
        if (effect.type === 'givePathPill' && effect.qty <= 0) {
          issues.push({ area, message: `选项 ${choice.id} 丹药数量非法` });
        }
        if (effect.type === 'damage' && effect.raw <= 0) {
          issues.push({ area, message: `选项 ${choice.id} 伤害必须 > 0` });
        }
      }
    }
  }
}

function validateRealm(realm: RealmDef, issues: ContentIssue[]) {
  const area = `realms.${realm.id}`;
  if (realm.stages.length !== realm.stageFactors.length) {
    issues.push({ area, message: '小境数量与系数数量不一致' });
  }
  if (!(realm.lifespanYears > 0)) issues.push({ area, message: '寿元必须 > 0' });
  if (!(realm.xpUnit > 0) || !(realm.dailyBase > 0)) issues.push({ area, message: 'xpUnit/dailyBase 必须 > 0' });
  if (realm.majorBreakthroughBase !== null && (realm.majorBreakthroughBase <= 0 || realm.majorBreakthroughBase > 100)) {
    issues.push({ area, message: '大境基础成功率非法' });
  }
}

for (const attr of ATTRIBUTE_KEYS) {
  if (!attr) throw new Error('invalid attr key');
}

export function validateContent(): ContentIssue[] {
  const issues: ContentIssue[] = [];

  if (REALMS.length !== 15) issues.push({ area: 'realms', message: `应为 15 大境，实际 ${REALMS.length}` });
  if (TOTAL_MINOR_STAGES !== 63) {
    issues.push({ area: 'realms', message: `应为 63 小境，实际 ${TOTAL_MINOR_STAGES}` });
  }
  for (const realm of REALMS) validateRealm(realm, issues);

  checkWeights('rootTypes', ROOT_TYPES, issues);
  checkWeights('rootQualities', ROOT_QUALITIES, issues);
  checkWeights('physiques', PHYSIQUES, issues);
  if (TRAITS.length !== 12) issues.push({ area: 'traits', message: `应为 12 种性格，实际 ${TRAITS.length}` });
  if (APPEARANCES.length !== 7) issues.push({ area: 'appearances', message: `应为 7 种风仪，实际 ${APPEARANCES.length}` });
  if (ORIGINS.length !== 9) issues.push({ area: 'origins', message: `应为 9 种出身，实际 ${ORIGINS.length}` });
  if (BIRTHPLACES.length < 8) issues.push({ area: 'birthplaces', message: '出生地数据不足' });

  const rootIds = new Set(ROOT_TYPES.map((r) => r.id));
  if (rootIds.size !== ROOT_TYPES.length) issues.push({ area: 'rootTypes', message: '存在重复 ID' });
  for (const root of ROOT_TYPES as RootTypeDef[]) {
    const allowed = allowedQualitiesForRoot(root.id);
    if (root.id === 'none') {
      if (allowed.length !== 0 || root.minQuality !== null) issues.push({ area: `roots.${root.id}`, message: '无灵根不应有品质' });
    } else if (!allowed.length) {
      issues.push({ area: `roots.${root.id}`, message: '没有可用的品质' });
    }
    if (!root.description || !root.tradeoff) issues.push({ area: `roots.${root.id}`, message: '缺少描述' });
  }

  for (const [id, root] of Object.entries(ROOT_TYPE_BY_ID)) {
    if (root.id !== id) issues.push({ area: 'rootTypes', message: `索引不一致 ${id}` });
  }
  if (PHYSIQUE_BY_ID.xian_tian_dao_ti.id !== 'xian_tian_dao_ti') {
    issues.push({ area: 'physiques', message: '体质索引损坏' });
  }
  for (const phys of PHYSIQUES) {
    if (!phys.description) issues.push({ area: `physiques.${phys.id}`, message: '缺少描述' });
    for (const attr of Object.keys(phys.attributeMods) as (keyof typeof phys.attributeMods)[]) {
      if (!ATTRIBUTE_KEYS.includes(attr)) issues.push({ area: `physiques.${phys.id}`, message: `未知属性 ${attr}` });
    }
    for (const key of Object.keys(phys.resistances) as (keyof typeof phys.resistances)[]) {
      if (!RESISTANCE_KEYS.includes(key)) issues.push({ area: `physiques.${phys.id}`, message: `未知抗性 ${key}` });
    }
  }

  for (const item of ITEMS as ItemDef[]) {
    if (!item.name || !item.description) issues.push({ area: `items.${item.id}`, message: '缺少名称/描述' });
    if (item.kind === 'cultivation_pill' && !item.path) {
      issues.push({ area: `items.${item.id}`, message: '修炼丹缺少路径' });
    }
  }
  if (!ITEM_BY_ID.foundation_pill) issues.push({ area: 'items', message: '缺少筑基丹' });

  for (const method of METHODS) {
    if (!METHOD_BY_ID[method.id]) issues.push({ area: `methods.${method.id}`, message: '方法未索引' });
  }

  for (const origin of ORIGINS) {
    const area = `origins.${origin.id}`;
    if (!origin.birthplaces.length) issues.push({ area, message: '缺少出生地' });
    for (const place of origin.birthplaces) {
      if (!BIRTHPLACE_BY_ID[place]) issues.push({ area, message: `未知出生地 ${place}` });
    }
    if (!origin.birthplaces.includes(origin.birthplaces[0])) issues.push({ area, message: '出生地无效' });
    if (!METHOD_BY_ID[origin.methodId]) issues.push({ area, message: `未知法门 ${origin.methodId}` });
    if (origin.methodByBirthplace) {
      for (const [place, method] of Object.entries(origin.methodByBirthplace)) {
        if (!BIRTHPLACE_BY_ID[place as keyof typeof BIRTHPLACE_BY_ID]) {
          issues.push({ area, message: `未知出生地 ${place}` });
        }
        if (!METHOD_BY_ID[method as keyof typeof METHOD_BY_ID]) {
          issues.push({ area, message: `未知法门 ${method}` });
        }
      }
    }
    for (const item of origin.extraItems) {
      if (!ITEM_BY_ID[item.defId]) issues.push({ area, message: `未知物品 ${item.defId}` });
    }
    if (!origin.background) issues.push({ area, message: '缺少背景文本' });
    for (const attr of Object.keys(origin.attributeMods) as (keyof typeof origin.attributeMods)[]) {
      if (!ATTRIBUTE_KEYS.includes(attr)) issues.push({ area, message: `未知属性 ${attr}` });
    }
  }

  for (const event of EVENTS) {
    if (EVENT_BY_ID[event.id] !== event) issues.push({ area: `events.${event.id}`, message: '索引不一致' });
    validateEvent(event, issues);
  }
  if (EVENTS.length < 6) issues.push({ area: 'events', message: 'P1 至少需要 6 个事件模板' });

  // ensure named elements only contain valid keys
  for (const key of [...ELEMENT_KEYS, ...SPECIAL_ELEMENT_KEYS]) {
    if (!RESISTANCE_KEYS.includes(key)) issues.push({ area: 'elements', message: `元素 ${key} 缺失抗性映射` });
  }

  return issues;
}

/** Used by unit tests and optional runtime diagnostics. */
export function assertContentValid(): void {
  const issues = validateContent();
  if (issues.length) {
    throw new Error(`Content validation failed:\n${issues.map((i) => `- ${i.area}: ${i.message}`).join('\n')}`);
  }
}
