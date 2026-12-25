import {
  createNewWorld,
  emptyAllocations,
  generateFateCards,
  generateRandomName,
  freePointsFor,
  type CreationInput,
  type FateCard,
  type WorldState,
  type OriginId,
  type BirthplaceId,
  type ElementKey,
} from '../../src/engine';
import type { Attributes } from '../../src/engine/types';

export function allocationsForAge(age: number, overrides: Partial<Attributes> = {}): Attributes {
  const allocations = emptyAllocations();
  allocations.genGu = 2;
  allocations.wuXing = 2;
  allocations.shenShi = 2;
  allocations.qiYun = 1;
  allocations.meiLi = 0;
  allocations.tiPo = 2;
  allocations.xinJing = 1;
  let extra = freePointsFor(age) - 10;
  // Extra age-granted free points, distributed deterministically without breaking the per-stat cap.
  if (extra > 0) {
    allocations.genGu += 1;
    extra -= 1;
  }
  if (extra > 0) {
    allocations.tiPo += 1;
    extra -= 1;
  }
  return { ...allocations, ...overrides };
}

export interface InputOverrides extends Partial<Omit<CreationInput, 'allocations'>> {
  allocations?: Partial<Attributes>;
}

export function makeInput(overrides: InputOverrides = {}): CreationInput {
  const { allocations: allocOverrides, ...rest } = overrides;
  const age = rest.age ?? 18;
  const base: CreationInput = {
    name: rest.name ?? '顾长生',
    gender: rest.gender ?? 'male',
    age,
    appearanceId: rest.appearanceId ?? 'zhi_pu',
    traitIds: rest.traitIds ?? ['ren_hou', 'jin_shen'],
    originId: rest.originId ?? 'mortal_family',
    birthPlaceId: rest.birthPlaceId ?? 'xiaxia_qingshi',
    mode: rest.mode ?? 'free',
    rootTypeId: rest.rootTypeId ?? 'three',
    rootQualityId: rest.rootTypeId === 'none' ? null : rest.rootQualityId ?? 'liang',
    elements: rest.elements ?? (['metal', 'wood', 'water'] as ElementKey[]),
    specialElement: rest.specialElement,
    physiqueId: rest.physiqueId ?? 'fan_ti',
    allocations: allocationsForAge(age, allocOverrides),
  };
  if (rest.mode === 'standard' && rest.fateCard) {
    base.fateCard = rest.fateCard;
    base.rootTypeId = rest.fateCard.rootTypeId;
    base.rootQualityId = rest.fateCard.rootQualityId;
    base.elements = [...rest.fateCard.elements];
    base.specialElement = rest.fateCard.specialElement;
    base.physiqueId = rest.fateCard.physiqueId;
  }
  return base;
}

export function makeStandardInput(
  originId: OriginId = 'mortal_family',
  seed = 'fate-seed',
  cardIndex = 0,
  overrides: Partial<CreationInput> = {},
): CreationInput {
  const cards = generateFateCards(originId, seed, 0);
  const card: FateCard = cards[Math.min(cardIndex, cards.length - 1)];
  const birthplaceId = (overrides.birthPlaceId ??
    (originId === 'sect_disciple'
      ? 'taiqing_outer'
      : originId === 'royalty'
        ? 'daliang_inner'
        : originId === 'demonic_orphan'
          ? 'xuehe_xixi'
          : originId === 'cultivation_clan'
            ? 'tianshu_shen'
            : originId === 'fallen_clan'
              ? 'tianshu_old'
              : originId === 'reincarnated'
                ? 'xiaxia_qingshi'
                : originId === 'child_of_fate'
                  ? 'daliang_outer'
                  : 'xiaxia_qingshi')) as BirthplaceId;
  return {
    name: overrides.name ?? '沈青玄',
    gender: overrides.gender ?? 'male',
    age: overrides.age ?? 18,
    appearanceId: overrides.appearanceId ?? 'qing_jun',
    traitIds: overrides.traitIds ?? ['guo_jue', 'huo_da'],
    originId,
    birthPlaceId: overrides.birthPlaceId ?? birthplaceId,
    mode: 'standard',
    fateCard: card,
    rootTypeId: card.rootTypeId,
    rootQualityId: card.rootQualityId,
    elements: [...card.elements],
    specialElement: card.specialElement,
    physiqueId: card.physiqueId,
    allocations: overrides.allocations ?? allocationsForAge(overrides.age ?? 18),
  };
}

export function makeWorld(input: CreationInput = makeInput(), seed = 'test-seed'): WorldState {
  return createNewWorld(input, seed);
}

export function baselineInput(): CreationInput {
  // 三灵根·良品, 凡体, 悟性10, 栖霞 qi=1, 凡人家庭凡品法门, 打坐 baseline.
  // Traits chosen so they do not modify cultivation or breakthrough chance.
  return makeInput({
    traitIds: ['ren_hou', 'jin_shen'],
    rootTypeId: 'three',
    rootQualityId: 'liang',
    elements: ['metal', 'wood', 'water'],
    physiqueId: 'fan_ti',
    originId: 'mortal_family',
    birthPlaceId: 'xiaxia_qingshi',
    appearanceId: 'zhi_pu',
    allocations: { genGu: 2, wuXing: 2, shenShi: 2, qiYun: 1, meiLi: 0, tiPo: 2, xinJing: 1 },
  });
}

export function getPlayer(state: WorldState) {
  return state.characters.find((c) => c.id === state.playerId)!;
}

export function sampleName(seed = 'name-test', gender: 'male' | 'female' | 'agender' = 'male'): string {
  return generateRandomName(gender, seed, 0);
}

export function cloneState(state: WorldState): WorldState {
  return structuredClone(state);
}
