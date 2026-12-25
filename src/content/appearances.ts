import type { AppearanceDef } from '../engine/types';

export const APPEARANCES: AppearanceDef[] = [
  { id: 'qing_jun', name: '清隽', charmBonus: 1, description: '眉目疏朗，带几分书卷清气。' },
  { id: 'ming_yan', name: '明艳', charmBonus: 2, description: '颜色照人，一顾便难忘。' },
  { id: 'ying_wu', name: '英武', charmBonus: 1, description: '肩背挺直，眉宇间有英气。' },
  { id: 'wen_run', name: '温润', charmBonus: 1, description: '神色和煦，令人如坐春风。' },
  { id: 'qing_leng', name: '清冷', charmBonus: 1, description: '眉目如雪，远观不可狎。' },
  { id: 'chu_chen', name: '出尘', charmBonus: 2, description: '飘然有出尘之姿，似不染烟火。' },
  { id: 'zhi_pu', name: '质朴', charmBonus: 0, description: '容颜平常，却让人心生安稳。' },
];

export const APPEARANCE_BY_ID = Object.fromEntries(
  APPEARANCES.map((item) => [item.id, item]),
) as Record<AppearanceDef['id'], AppearanceDef>;
