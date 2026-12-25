import type { RootQualityDef, RootQualityId, RootTypeDef } from '../engine/types';

export const ROOT_QUALITIES: RootQualityDef[] = [
  { id: 'fan', name: '凡品', weight: 30, multiplier: 0.85, description: '灵机浑浊，修行倍加艰难。' },
  { id: 'liang', name: '良品', weight: 35, multiplier: 1.0, description: '资质寻常，稳中有进。' },
  { id: 'shang', name: '上品', weight: 22, multiplier: 1.2, description: '灵根清纯，可为良材。' },
  { id: 'ji', name: '极品', weight: 10, multiplier: 1.45, description: '灵机凝练，百里挑一。' },
  { id: 'tian', name: '天品', weight: 3, multiplier: 1.8, description: '几近无瑕，天生道种。' },
];

export const ROOT_QUALITY_BY_ID: Record<RootQualityId, RootQualityDef> = Object.fromEntries(
  ROOT_QUALITIES.map((quality) => [quality.id, quality]),
) as Record<RootQualityId, RootQualityDef>;

/** Higher-quality thresholds: 天灵根/变异至少上品，混沌至少极品. */
export function allowedQualitiesForRoot(rootTypeId: string): RootQualityDef[] {
  if (rootTypeId === 'none') return [];
  if (rootTypeId === 'chaos') return ROOT_QUALITIES.filter((q) => q.id === 'ji' || q.id === 'tian');
  if (rootTypeId === 'heaven' || rootTypeId === 'variant') {
    return ROOT_QUALITIES.filter((q) => q.id === 'shang' || q.id === 'ji' || q.id === 'tian');
  }
  return ROOT_QUALITIES;
}

export const ROOT_TYPES: RootTypeDef[] = [
  {
    id: 'none',
    name: '无灵根',
    weight: 5,
    efficiency: 0.15,
    minQuality: null,
    elementsMode: 'none',
    description: '不能感应五行灵气，世间常被视作无缘仙途。',
    tradeoff: '常规引气几近无门；可走淬体、武道与体修，以体入道，亦有重塑灵根的机缘。',
  },
  {
    id: 'mixed',
    name: '杂灵根',
    weight: 20,
    efficiency: 0.75,
    minQuality: null,
    elementsMode: 'all-five',
    description: '五行皆备，然驳杂不纯。',
    tradeoff: '入门功法易学、术法路数多；杂而不精，高阶功法与大境突破更难。',
  },
  {
    id: 'four',
    name: '四灵根',
    weight: 19,
    efficiency: 0.9,
    minQuality: null,
    elementsMode: 'four',
    description: '身具四系灵根，亲和尚广。',
    tradeoff: '适配面广，但灵机分散，功法冲突与资源消耗较多。',
  },
  {
    id: 'three',
    name: '三灵根',
    weight: 18,
    efficiency: 1.05,
    minQuality: null,
    elementsMode: 'three',
    description: '三系相参，资质中正平和。',
    tradeoff: '相对均衡，可择一系专精；比上不足，比下有余。',
  },
  {
    id: 'double',
    name: '双灵根',
    weight: 17,
    efficiency: 1.2,
    minQuality: null,
    elementsMode: 'two',
    description: '两系相生，灵机较为清纯。',
    tradeoff: '双系配合与融合空间较大；仍不如单灵根纯一。',
  },
  {
    id: 'single',
    name: '单灵根',
    weight: 11,
    efficiency: 1.35,
    minQuality: null,
    elementsMode: 'one',
    description: '一系独纯，灵气入体如水归渠。',
    tradeoff: '修行高效、同系功法契合；可选功法范围较窄。',
  },
  {
    id: 'heaven',
    name: '天灵根',
    weight: 3,
    efficiency: 1.6,
    minQuality: 'shang',
    elementsMode: 'one',
    description: '一系通神，几近无瑕，天生近道。',
    tradeoff: '修行极快、同系法则亲和；为各方瞩目，易卷入收徒与夺运之争。',
  },
  {
    id: 'variant',
    name: '变异灵根',
    weight: 6,
    efficiency: 1.4,
    minQuality: 'shang',
    elementsMode: 'variant',
    description: '灵根异变，显化雷、冰、风、暗等异种灵机。',
    tradeoff: '本命异种修行迅捷，并有独特抗性；异种灵机易与常理相悖，机缘与劫数皆异于常人。',
  },
  {
    id: 'chaos',
    name: '混沌灵根',
    weight: 1,
    efficiency: 1.5,
    minQuality: 'ji',
    elementsMode: 'all-five',
    description: '五行归于混沌，灵机渊深难测。',
    tradeoff: '五行皆通，兼修相冲之法的空间更大；大境突破与天劫更重，易被大能觊觎。',
  },
];

export const ROOT_TYPE_BY_ID = Object.fromEntries(
  ROOT_TYPES.map((root) => [root.id, root]),
) as Record<RootTypeDef['id'], RootTypeDef>;

export const ROOT_WEIGHT_BY_ID: Record<RootTypeDef['id'], number> = Object.fromEntries(
  ROOT_TYPES.map((root) => [root.id, root.weight]),
) as Record<RootTypeDef['id'], number>;
