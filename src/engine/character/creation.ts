import {
  APPEARANCE_BY_ID,
  BIRTHPLACE_BY_ID,
  METHOD_BY_ID,
  NAME_POOLS,
  ORIGIN_BY_ID,
  PHYSIQUE_BY_ID,
  PHYSIQUES,
  REALM_BY_ID,
  ROOT_QUALITIES,
  ROOT_TYPE_BY_ID,
  ROOT_TYPES,
  TRAIT_BY_ID,
  birthplacesForOrigin,
  originAffiliationFor,
  originMethodFor,
  rootWeightForOrigin,
  allowedQualitiesForRoot,
} from '../../content';
import type {
  Attributes,
  BirthplaceId,
  Character,
  CreationErrors,
  CreationInput,
  CreationPreview,
  CreationValidation,
  ElementKey,
  FateCard,
  Gender,
  MethodDef,
  OriginId,
  PhysiqueId,
  RootQualityId,
  RootTypeId,
  SpecialElementKey,
  TraitId,
} from '../types';
import {
  ATTRIBUTE_KEYS,
  ELEMENT_KEYS,
  SPECIAL_ELEMENT_KEYS,
} from '../types';
import { createRng, nextInt, shuffle, weightedPick } from '../core/rng';
import type { RngState } from '../types';
import {
  AGE_MAX,
  AGE_MIN,
  CREATE_ATTR_ALLOC_CAP,
  CREATE_BASE_ATTRIBUTE,
  getMaxHp,
  getMaxQi,
} from './stats';

export const ROOT_QUALITY_ORDER: RootQualityId[] = ['fan', 'liang', 'shang', 'ji', 'tian'];

export function ageBonusFor(age: number): number {
  return (age >= 28 ? 1 : 0) + (age >= 38 ? 1 : 0);
}

export function freePointsFor(age: number): number {
  return 10 + ageBonusFor(age);
}

export function emptyAttributes(value = 0): Attributes {
  return {
    genGu: value,
    wuXing: value,
    shenShi: value,
    qiYun: value,
    meiLi: value,
    tiPo: value,
    xinJing: value,
  };
}

export function emptyAllocations(): Attributes {
  return emptyAttributes(0);
}

export function validateAllocations(age: number, allocations: Attributes): string | null {
  let sum = 0;
  for (const key of ATTRIBUTE_KEYS) {
    const value = allocations[key];
    if (!Number.isInteger(value) || value < 0) return '属性点必须是非负整数。';
    if (CREATE_BASE_ATTRIBUTE + value > CREATE_ATTR_ALLOC_CAP) {
      return `单项属性创建时不能超过 ${CREATE_ATTR_ALLOC_CAP}（基础 ${CREATE_BASE_ATTRIBUTE} + 最多 7 点）。`;
    }
    sum += value;
  }
  const expected = freePointsFor(age);
  if (sum !== expected) return `请分配全部 ${expected} 点自由属性（当前已分配 ${sum} 点）。`;
  return null;
}

export function validateName(raw: string): string | null {
  const name = raw.trim();
  if (!name) return '请为自己取一个名字。';
  if (name !== raw) return '姓名首尾不能有空格。';
  if (name.length > 12) return '姓名最多 12 个字符。';
  if (/[\u0000-\u001f\u007f]/.test(name)) return '姓名不能包含换行或控制字符。';
  if (!/^[\p{L}\p{N}·•\- ]+$/u.test(name)) return '姓名只能包含文字、数字、空格与常用间隔号。';
  return null;
}

export function rollElementsForRootType(
  rootTypeId: RootTypeId,
  rng: RngState,
): { elements: ElementKey[]; specialElement?: SpecialElementKey } {
  const root = ROOT_TYPE_BY_ID[rootTypeId];
  switch (root.elementsMode) {
    case 'none':
      return { elements: [] };
    case 'all-five':
      return { elements: [...ELEMENT_KEYS] };
    case 'four':
      return { elements: shuffle(rng, ELEMENT_KEYS).slice(0, 4).sort() };
    case 'three':
      return { elements: shuffle(rng, ELEMENT_KEYS).slice(0, 3).sort() };
    case 'two':
      return { elements: shuffle(rng, ELEMENT_KEYS).slice(0, 2).sort() };
    case 'one':
      return { elements: shuffle(rng, ELEMENT_KEYS).slice(0, 1) };
    case 'variant': {
      const special = SPECIAL_ELEMENT_KEYS[nextInt(rng, 0, SPECIAL_ELEMENT_KEYS.length - 1)];
      return { elements: [], specialElement: special };
    }
    default:
      return { elements: [] };
  }
}

/** Deterministic element roll for free-mode UI picks. */
export function rollFreeElements(
  rootTypeId: RootTypeId,
  seed: string,
  nonce: number,
): { elements: ElementKey[]; specialElement?: SpecialElementKey } {
  const rng = createRng(seed, `free-elements:${nonce}:${rootTypeId}`);
  return rollElementsForRootType(rootTypeId, rng);
}

function rollRootType(originId: OriginId, rng: RngState): RootTypeId {
  const valid = ROOT_TYPES.filter((root) => rootWeightForOrigin(originId, root.id, root.weight) > 0);
  const picked = weightedPick(rng, valid, (root) => rootWeightForOrigin(originId, root.id, root.weight));
  return (picked ?? valid[0]).id;
}

function rollQuality(rootTypeId: RootTypeId, rng: RngState): RootQualityId | null {
  const root = ROOT_TYPE_BY_ID[rootTypeId];
  if (root.id === 'none') return null;
  // Draw on all five grades first, then raise to the minimum allowed grade (P0 §3.2).
  const picked = weightedPick(rng, ROOT_QUALITIES, (quality) => quality.weight);
  let grade = picked?.id ?? 'fan';
  const minimum = root.minQuality;
  if (minimum && ROOT_QUALITY_ORDER.indexOf(grade) < ROOT_QUALITY_ORDER.indexOf(minimum)) {
    grade = minimum;
  }
  return grade;
}

function rollPhysique(rng: RngState): PhysiqueId {
  const picked = weightedPick(rng, PHYSIQUES, (physique) => physique.weight);
  return (picked ?? PHYSIQUES[0]).id;
}

export function generateFateCards(originId: OriginId, seed: string, nonce = 0): FateCard[] {
  const rng = createRng(seed, `creation:${nonce}:${originId}`);
  const cards: FateCard[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < 3; i++) {
    let card: FateCard | null = null;
    for (let attempt = 0; attempt < 8; attempt++) {
      const rootTypeId = rollRootType(originId, rng);
      const rootQualityId = rollQuality(rootTypeId, rng);
      const { elements, specialElement } = rollElementsForRootType(rootTypeId, rng);
      const physiqueId = rollPhysique(rng);
      const signature = `${rootTypeId}:${rootQualityId}:${elements.join(',')}:${specialElement ?? ''}:${physiqueId}`;
      card = {
        id: `fate-${nonce}-${i + 1}`,
        rootTypeId,
        rootQualityId,
        elements,
        specialElement,
        physiqueId,
      };
      if (!seen.has(signature) || attempt === 7) {
        seen.add(signature);
        break;
      }
    }
    if (card) cards.push(card);
  }
  return cards;
}

export function generateRandomName(gender: Gender, seed: string, nonce = 0): string {
  const rng = createRng(seed, `name:${nonce}:${gender}`);
  const surname = NAME_POOLS.surnames[nextInt(rng, 0, NAME_POOLS.surnames.length - 1)];
  const pool = gender === 'male' ? NAME_POOLS.male : gender === 'female' ? NAME_POOLS.female : NAME_POOLS.neutral;
  const given = pool[nextInt(rng, 0, pool.length - 1)];
  return `${surname}${given}`;
}

export interface OriginVariant {
  originLabel: string;
  affiliation: string;
  isBodyVariant: boolean;
}

export function getOriginVariant(originId: OriginId, birthPlaceId: BirthplaceId, rootTypeId: RootTypeId): OriginVariant {
  const origin = ORIGIN_BY_ID[originId];
  const baseAffiliation = originAffiliationFor(originId, birthPlaceId);
  if (rootTypeId !== 'none') {
    return { originLabel: origin.name, affiliation: baseAffiliation, isBodyVariant: false };
  }
  if (originId === 'sect_disciple') {
    return {
      originLabel: '宗门杂役',
      affiliation: baseAffiliation.replace('外门', '外门杂役'),
      isBodyVariant: true,
    };
  }
  if (originId === 'demonic_orphan') {
    return { originLabel: '魔道弃徒', affiliation: '血河魔宗外围 · 弃徒', isBodyVariant: true };
  }
  if (originId === 'reincarnated') {
    return { originLabel: '残忆凡身', affiliation: '转世体修', isBodyVariant: true };
  }
  return { originLabel: origin.name, affiliation: baseAffiliation, isBodyVariant: true };
}

export function resolveMethodFor(
  originId: OriginId,
  birthPlaceId: BirthplaceId,
  rootTypeId: RootTypeId,
): MethodDef {
  if (rootTypeId === 'none') return METHOD_BY_ID.tijue_basic;
  const methodId = originMethodFor(originId, birthPlaceId);
  return METHOD_BY_ID[methodId as keyof typeof METHOD_BY_ID] ?? METHOD_BY_ID.tuna_basic;
}

export function getStartingItemCounts(originId: OriginId, rootTypeId: RootTypeId): { defId: string; qty: number }[] {
  const origin = ORIGIN_BY_ID[originId];
  const items: { defId: string; qty: number }[] = [];
  const pathPillId = rootTypeId === 'none' ? 'body_tempering_pill' : 'qi_gathering_pill';
  if (origin.pathPillCount > 0) items.push({ defId: pathPillId, qty: origin.pathPillCount });
  if (origin.foundationPills > 0) items.push({ defId: 'foundation_pill', qty: origin.foundationPills });
  for (const extra of origin.extraItems) items.push({ defId: extra.defId, qty: extra.qty });
  return items;
}

function attributeModifiersFor(input: {
  originId: OriginId;
  physiqueId: PhysiqueId;
  traitIds: TraitId[];
  appearanceId: Character['appearanceId'];
}): Partial<Attributes> {
  const origin = ORIGIN_BY_ID[input.originId];
  const physique = PHYSIQUE_BY_ID[input.physiqueId];
  const appearance = APPEARANCE_BY_ID[input.appearanceId];
  const mods: Partial<Attributes> = {};
  for (const key of ATTRIBUTE_KEYS) {
    let value = 0;
    value += origin.attributeMods[key] ?? 0;
    value += physique.attributeMods[key] ?? 0;
    for (const traitId of input.traitIds) value += TRAIT_BY_ID[traitId]?.attributeMods?.[key] ?? 0;
    if (key === 'meiLi') value += appearance.charmBonus;
    if (value) mods[key] = value;
  }
  return mods;
}

export function getAttributeModifiers(input: {
  originId: OriginId;
  physiqueId: PhysiqueId;
  traitIds: TraitId[];
  appearanceId: Character['appearanceId'];
}): Partial<Attributes> {
  return attributeModifiersFor(input);
}

function validateElements(input: CreationInput, errors: CreationErrors): void {
  const root = ROOT_TYPE_BY_ID[input.rootTypeId];
  const elements = input.elements;
  const distinct = new Set(elements);
  if (distinct.size !== elements.length) {
    errors.fate = '灵根元素不可重复。';
    return;
  }
  if (elements.some((element) => !ELEMENT_KEYS.includes(element))) {
    errors.fate = '存在无效的五行元素。';
    return;
  }
  const expected: Record<string, number> = {
    none: 0,
    'all-five': 5,
    four: 4,
    three: 3,
    two: 2,
    one: 1,
  };
  if (root.elementsMode === 'variant') {
    if (elements.length !== 0) {
      errors.fate = '变异灵根应携带异种属性而非五行元素。';
      return;
    }
    if (!input.specialElement || !SPECIAL_ELEMENT_KEYS.includes(input.specialElement)) {
      errors.fate = '变异灵根缺少有效的异种属性（雷/冰/风/暗）。';
    }
    return;
  }
  if (input.specialElement) {
    errors.fate = '只有变异灵根可以携带异种属性。';
    return;
  }
  const wanted = expected[root.elementsMode];
  if (elements.length !== wanted) {
    errors.fate = `${root.name}应包含 ${wanted} 种五行元素，实际为 ${elements.length} 种。`;
    return;
  }
  if (root.elementsMode === 'all-five' && !ELEMENT_KEYS.every((element) => elements.includes(element))) {
    errors.fate = `${root.name}需要五行俱全。`;
    return;
  }
  if (root.elementsMode === 'none' && elements.length !== 0) {
    errors.fate = '无灵根不应带五行元素。';
  }
}

export function validateCreation(input: CreationInput): CreationValidation {
  const errors: CreationErrors = {};
  const nameError = validateName(input.name);
  if (nameError) errors.name = nameError;
  if (!['male', 'female', 'agender'].includes(input.gender)) errors.name = '性别选择无效。';
  if (!Number.isInteger(input.age) || input.age < AGE_MIN || input.age > AGE_MAX) {
    errors.age = `年龄需在 ${AGE_MIN}–${AGE_MAX} 岁之间。`;
  }
  if (!APPEARANCE_BY_ID[input.appearanceId]) errors.name = '风仪选择无效。';
  if (!ORIGIN_BY_ID[input.originId]) errors.origin = '出身选择无效。';
  if (!PHYSIQUE_BY_ID[input.physiqueId]) errors.fate = '体质选择无效。';
  if (!ROOT_TYPE_BY_ID[input.rootTypeId]) errors.fate = '灵根类型选择无效。';

  const traits = input.traitIds ?? [];
  if (traits.length !== 2 || new Set(traits).size !== 2 || traits.some((id) => !TRAIT_BY_ID[id])) {
    errors.traits = '请选择两种不同的性格。';
  }

  if (ORIGIN_BY_ID[input.originId]) {
    const origin = ORIGIN_BY_ID[input.originId];
    if (!origin.birthplaces.includes(input.birthPlaceId) || !BIRTHPLACE_BY_ID[input.birthPlaceId]) {
      errors.birthplace = '该出生地不适用于所选出身。';
    }
    if (input.mode === 'standard') {
      const weight = rootWeightForOrigin(input.originId, input.rootTypeId, ROOT_TYPE_BY_ID[input.rootTypeId]?.weight ?? 0);
      if (weight <= 0) {
        errors.fate = '该出身的命签不会出现此灵根，请重求命签或改用自由命格。';
      }
    }
    if (input.mode === 'standard' && !input.fateCard) {
      errors.fate = '请选择一张命签。';
    }
    if (input.mode === 'standard' && input.fateCard) {
      const card = input.fateCard;
      if (
        card.rootTypeId !== input.rootTypeId ||
        card.rootQualityId !== input.rootQualityId ||
        card.physiqueId !== input.physiqueId ||
        card.specialElement !== input.specialElement ||
        card.elements.length !== input.elements.length ||
        card.elements.some((element, index) => element !== input.elements[index])
      ) {
        errors.fate = '命签信息与所选灵根/体质不一致，请重新选择命签。';
      }
    }
    if (input.mode === 'free' && input.fateCard) {
      errors.fate = '自由命格不应携带命签。';
    }
  }

  if (ROOT_TYPE_BY_ID[input.rootTypeId]) {
    validateElements(input, errors);
    if (!errors.fate) {
      if (input.rootTypeId === 'none') {
        if (input.rootQualityId !== null) errors.fate = '无灵根不设品质。';
      } else {
        if (!input.rootQualityId) {
          errors.fate = '请为灵根选择品质。';
        } else if (!allowedQualitiesForRoot(input.rootTypeId).some((quality) => quality.id === input.rootQualityId)) {
          errors.fate = '所选品质不满足该灵根的最低品质要求。';
        }
      }
    }
  }

  if (input.mode !== 'standard' && input.mode !== 'free') {
    errors.fate = '命格模式无效。';
  }

  const allocError = validateAllocations(input.age, input.allocations);
  if (allocError) errors.attributes = allocError;

  return { ok: Object.keys(errors).length === 0, errors };
}

export function computeFinalPrimary(input: CreationInput): Attributes {
  const mods = attributeModifiersFor(input);
  const qiPath = input.rootTypeId !== 'none';
  const origin = ORIGIN_BY_ID[input.originId];
  const startsQi = origin.startRealm === 'qi_refining' && qiPath;
  const growth = startsQi ? REALM_BY_ID.qi_refining.majorGrowth : {};
  const primary = {} as Attributes;
  const mortalCap = REALM_BY_ID.mortal.attributeCap;
  const finalCap = startsQi ? REALM_BY_ID.qi_refining.attributeCap : mortalCap;
  for (const key of ATTRIBUTE_KEYS) {
    const creative = Math.min(mortalCap, CREATE_BASE_ATTRIBUTE + (input.allocations[key] ?? 0) + (mods[key] ?? 0));
    primary[key] = Math.min(finalCap, creative + (growth[key] ?? 0));
  }
  return primary;
}

export function buildCharacter(input: CreationInput): Character {
  const validation = validateCreation(input);
  if (!validation.ok) {
    const message = Object.values(validation.errors).filter(Boolean).join(' ');
    throw new Error(`无法创建角色：${message}`);
  }
  const origin = ORIGIN_BY_ID[input.originId];
  const root = input.rootTypeId === 'none' ? null : input.rootQualityId;
  const startsQi = origin.startRealm === 'qi_refining' && input.rootTypeId !== 'none';
  const realm = REALM_BY_ID[startsQi ? 'qi_refining' : 'mortal'];
  const variant = getOriginVariant(input.originId, input.birthPlaceId, input.rootTypeId);
  const methodDef = resolveMethodFor(input.originId, input.birthPlaceId, input.rootTypeId);
  const primary = computeFinalPrimary(input);
  const ageBonus = ageBonusFor(input.age);

  const character: Character = {
    id: 'player',
    kind: 'player',
    name: input.name.trim(),
    gender: input.gender,
    birthDay: -input.age * 360,
    birthPlaceId: input.birthPlaceId,
    appearanceId: input.appearanceId,
    traitIds: [...input.traitIds],
    originId: input.originId,
    originLabel: variant.originLabel,
    affiliation: variant.affiliation,
    root: {
      typeId: input.rootTypeId,
      qualityId: root,
      elements: [...input.elements],
      specialElement: input.specialElement,
    },
    physiqueId: input.physiqueId,
    primary,
    creation: {
      allocations: { ...input.allocations },
      ageAtCreation: input.age,
      ageBonus,
    },
    realm: {
      realmId: realm.id,
      stageIndex: 0,
      cultivation: 0,
    },
    hp: 0,
    qi: 0,
    heartDemon: origin.initialHeartDemon,
    heartDemonSources:
      origin.initialHeartDemon > 0
        ? [
            {
              id: 'hds_origin',
              label:
                input.originId === 'reincarnated'
                  ? '前世余影'
                  : input.originId === 'demonic_orphan'
                    ? '血河旧业'
                    : '身世牵缠',
              amount: origin.initialHeartDemon,
              day: 0,
            },
          ]
        : [],
    karma: origin.initialKarma,
    pillToxicity: 0,
    conditions: [],
    lifespanBonusYears: 0,
    lifespanLossYears: 0,
    method: {
      id: methodDef.id,
      name: methodDef.name,
      qualityId: methodDef.qualityId,
      path: methodDef.path,
      multiplier: methodDef.multiplier,
      majorBreakthroughBonus: methodDef.majorBreakthroughBonus,
      description: methodDef.description,
    },
    bodyTemperDays: 0,
    seclusionDays: 0,
  };

  character.hp = getMaxHp(character);
  character.qi = getMaxQi(character);
  return character;
}

export function computePreview(input: CreationInput): CreationPreview {
  const character = buildCharacter(input);
  const origin = ORIGIN_BY_ID[input.originId];
  const place = BIRTHPLACE_BY_ID[input.birthPlaceId];
  const mods = attributeModifiersFor(input);
  return {
    attributes: character.primary,
    attributeModifiers: mods,
    ageBonus: ageBonusFor(input.age),
    freePoints: freePointsFor(input.age),
    originLabel: character.originLabel,
    affiliation: character.affiliation,
    method: character.method,
    startRealm: origin.startRealm === 'qi_refining' && input.rootTypeId !== 'none' ? 'qi_refining' : 'mortal',
    heartDemon: character.heartDemon,
    karma: character.karma,
    stones: origin.stones,
    items: getStartingItemCounts(input.originId, input.rootTypeId).map((item) => ({
      defId: item.defId as CreationPreview['items'][number]['defId'],
      qty: item.qty,
    })),
    birthPlace: place,
    background: origin.background,
  };
}

export function getFreeDefaultQuality(rootTypeId: RootTypeId): RootQualityId | null {
  const allowed = allowedQualitiesForRoot(rootTypeId);
  return allowed.length ? allowed[0].id : null;
}

export function defaultBirthplaceFor(originId: OriginId): BirthplaceId {
  return birthplacesForOrigin(originId)[0].id;
}
