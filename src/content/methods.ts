import type { MethodDef } from '../engine/types';

/**
 * P1 minimal "starter method" contract. Full technique learning, layers,
 * loadouts and active skills arrive in P3; these records are the single shared
 * cultivation-method data used by P1 creation and P2 NPC seeds later.
 */
export const METHODS: MethodDef[] = [
  {
    id: 'tuna_basic',
    name: '吐纳术',
    qualityId: 'fan',
    path: 'qi',
    multiplier: 1.0,
    majorBreakthroughBonus: 0,
    description: '最寻常的引气法门。虽无奇处，胜在平和安稳。',
  },
  {
    id: 'family_qi_method',
    name: '家族引气诀',
    qualityId: 'huang',
    path: 'qi',
    multiplier: 1.1,
    majorBreakthroughBonus: 1,
    description: '世家子弟开蒙所用的黄品引气法，根基扎实。',
  },
  {
    id: 'fallen_clan_method',
    name: '玄元残诀',
    qualityId: 'xuan',
    path: 'qi',
    multiplier: 1.2,
    majorBreakthroughBonus: 2,
    description: '先人遗下的玄品法诀，缺了最后几篇，却仍远胜凡俗吐纳。',
  },
  {
    id: 'royal_breath_method',
    name: '龙息养元诀',
    qualityId: 'huang',
    path: 'qi',
    multiplier: 1.1,
    majorBreakthroughBonus: 1,
    description: '皇室秘藏的黄品养元法，温养经脉，不急不躁。',
  },
  {
    id: 'qingxu_qi_method',
    name: '清虚引气诀',
    qualityId: 'huang',
    path: 'qi',
    multiplier: 1.1,
    majorBreakthroughBonus: 1,
    description: '太清玄宗外门入门法，清正平和，为道门正宗之始。',
  },
  {
    id: 'dabei_method',
    name: '大悲禅心诀',
    qualityId: 'huang',
    path: 'qi',
    multiplier: 1.1,
    majorBreakthroughBonus: 1,
    description: '大悲禅寺入门外法，以念定心，以心御气。',
  },
  {
    id: 'blood_river_method',
    name: '血河噬灵篇',
    qualityId: 'xuan',
    path: 'qi',
    multiplier: 1.2,
    majorBreakthroughBonus: 2,
    description: '血河魔宗外门残篇，修行颇快，却隐隐有一股噬念藏在字里行间。',
  },
  {
    id: 'ancient_memory_method',
    name: '古忆残篇',
    qualityId: 'tian',
    path: 'qi',
    multiplier: 1.45,
    majorBreakthroughBonus: 4.5,
    description: '前世记忆里残存的天品法门，字句模糊，却仍能引动天地灵机。',
  },
  {
    id: 'fate_qi_method',
    name: '天命引气诀',
    qualityId: 'huang',
    path: 'qi',
    multiplier: 1.1,
    majorBreakthroughBonus: 1,
    description: '似为应运者量身而生的黄品法诀，寻常无奇，却与气运隐隐相合。',
  },
  {
    id: 'tijue_basic',
    name: '淬体诀',
    qualityId: 'fan',
    path: 'body',
    multiplier: 1.0,
    majorBreakthroughBonus: 0,
    description: '无灵根者以体入道的入门法门：吞气不能，便以气血淬炼筋骨。',
  },
];

export const METHOD_BY_ID = Object.fromEntries(
  METHODS.map((method) => [method.id, method]),
) as Record<MethodDef['id'], MethodDef>;
