import type { ItemDef, ItemDefId } from '../engine/types';

export const ITEMS: ItemDef[] = [
  {
    id: 'qi_gathering_pill',
    name: '聚气丹',
    kind: 'cultivation_pill',
    path: 'qi',
    description: '引气路径修士常备的修炼丹。服之可增修为，但会累积丹毒；修为圆满时不宜再服。',
    toxicity: 4,
    cultivationPct: 12,
  },
  {
    id: 'body_tempering_pill',
    name: '淬体丹',
    kind: 'cultivation_pill',
    path: 'body',
    description: '以兽骨、灵草炼成的体修丹药。服之可增体修修为，丹毒累积较常见。',
    toxicity: 4,
    cultivationPct: 12,
  },
  {
    id: 'healing_pill',
    name: '回春丹',
    kind: 'healing_pill',
    description: '恢复三成半生命；可祛轻伤，或将重伤、经脉受损的余日减半。',
    toxicity: 1,
    healPct: 35,
  },
  {
    id: 'calming_pill',
    name: '清心丹',
    kind: 'calming_pill',
    description: '清心定神，降低心魔 8 点。可用于心魔低语之后的收束，也可为破境做准备。',
    toxicity: 2,
    calmAmount: 8,
  },
  {
    id: 'foundation_pill',
    name: '筑基丹',
    kind: 'breakthrough_pill',
    description: '炼气→筑基时服用的破境灵丹：成功率 +20 个百分点，失败严重度 −1。需在突破开启时消耗。',
    toxicity: 0,
    breakthroughBonusPct: 20,
    severityReduction: 1,
  },
];

export const ITEM_BY_ID: Record<ItemDefId, ItemDef> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item]),
) as Record<ItemDefId, ItemDef>;

export const PATH_PILL_BY_PATH = {
  qi: 'qi_gathering_pill',
  body: 'body_tempering_pill',
} as const;
