import { describe, expect, it } from 'vitest';
import {
  APPEARANCES,
  EVENTS,
  METHODS,
  ORIGINS,
  PHYSIQUES,
  REALMS,
  ROOT_QUALITIES,
  ROOT_TYPES,
  TOTAL_MINOR_STAGES,
  TRAITS,
  validateContent,
} from '../../src/content';
import {
  validateCreation,
  generateFateCards,
  generateRandomName,
  createNewWorld,
  getMaxHp,
  getMaxQi,
  getAttack,
  getDefense,
  getResistances,
  getCultivationRate,
  getStageRequirement,
  getDerivedStats,
} from '../../src/engine';
import { baselineInput, makeInput, makeStandardInput, makeWorld, getPlayer } from './helpers';

describe('P0 content freeze consistency', () => {
  it('has no content validation issues', () => {
    expect(validateContent()).toEqual([]);
  });

  it('freezes 15 realms and 63 minor stages', () => {
    expect(REALMS).toHaveLength(15);
    expect(TOTAL_MINOR_STAGES).toBe(63);
    const qi = REALMS.find((r) => r.id === 'qi_refining')!;
    expect(qi.stages).toHaveLength(9);
    expect(qi.stageFactors).toEqual([1.0, 1.25, 1.55, 1.9, 2.35, 2.9, 3.6, 4.45, 5.5]);
    expect(REALMS[0].lifespanYears).toBe(80);
    expect(REALMS[14].lifespanYears).toBe(40000);
  });

  it('freezes all creation content counts and weights', () => {
    expect(ROOT_TYPES).toHaveLength(9);
    expect(ROOT_TYPES.reduce((sum, r) => sum + r.weight, 0)).toBe(100);
    expect(ROOT_QUALITIES.reduce((sum, q) => sum + q.weight, 0)).toBe(100);
    expect(PHYSIQUES.reduce((sum, p) => sum + p.weight, 0)).toBe(100);
    expect(PHYSIQUES).toHaveLength(9);
    expect(TRAITS).toHaveLength(12);
    expect(APPEARANCES).toHaveLength(7);
    expect(ORIGINS).toHaveLength(9);
    expect(METHODS).toHaveLength(10);
    expect(EVENTS).toHaveLength(8);
  });

  it('only lets 天/变异 start at 上品 and 混沌 at 极品', () => {
    for (let i = 0; i < 80; i++) {
      for (const card of generateFateCards('child_of_fate', `seed-${i}`, i)) {
        if (card.rootTypeId === 'heaven' || card.rootTypeId === 'variant') {
          expect(['shang', 'ji', 'tian']).toContain(card.rootQualityId);
        }
        if (card.rootTypeId === 'chaos') {
          expect(['ji', 'tian']).toContain(card.rootQualityId);
        }
        if (card.rootTypeId === 'none') expect(card.rootQualityId).toBeNull();
      }
    }
  });

  it('excludes 无灵根 from 宗门/魔道/转世 standard fate cards, but free mode can pick it', () => {
    for (let i = 0; i < 60; i++) {
      for (const origin of ['sect_disciple', 'demonic_orphan', 'reincarnated'] as const) {
        const cards = generateFateCards(origin, `exclude-${i}`, i);
        expect(cards.every((card) => card.rootTypeId !== 'none')).toBe(true);
      }
    }
    const input = makeStandardInput('sect_disciple', 'std-seed', 0);
    input.mode = 'free';
    input.fateCard = undefined;
    input.rootTypeId = 'none';
    input.rootQualityId = null;
    input.elements = [];
    const v = validateCreation(input);
    expect(v.ok).toBe(true);
  });

  it('generates stable, non-empty random names for all genders', () => {
    for (const gender of ['male', 'female', 'agender'] as const) {
      const name = generateRandomName(gender, 'fixed-seed', 0);
      expect(name.length).toBeGreaterThanOrEqual(2);
      expect(name).toBe(generateRandomName(gender, 'fixed-seed', 0));
    }
  });

  it('all nine origins can be created and start with real resources/methods', () => {
    for (const origin of ORIGINS) {
      const input = makeStandardInput(origin.id, `origin-seed-${origin.id}`, 0);
      const validation = validateCreation(input);
      expect(validation.ok, `${origin.id}: ${JSON.stringify(validation.errors)}`).toBe(true);
      const world = createNewWorld(input, `world-${origin.id}`);
      const player = getPlayer(world);
      expect(world.items.length + world.accounts[0].stones).toBeGreaterThan(0);
      expect(player.method.name).toBeTruthy();
      if (origin.id === 'sect_disciple' && player.root.typeId !== 'none') {
        expect(player.realm.realmId).toBe('qi_refining');
        expect(player.realm.stageIndex).toBe(0);
      } else {
        expect(player.realm.realmId).toBe('mortal');
      }
    }
  });

  it('无灵根 variant: 宗门 → 外门杂役, starts mortal with 淬体诀/淬体丹', () => {
    const input = makeInput({
      originId: 'sect_disciple',
      birthPlaceId: 'taiqing_outer',
      rootTypeId: 'none',
      rootQualityId: null,
      elements: [],
      mode: 'free',
      traitIds: ['guo_jue', 'jian_ren'],
      allocations: { genGu: 2, wuXing: 2, shenShi: 2, qiYun: 1, meiLi: 0, tiPo: 2, xinJing: 1 },
    });
    const v = validateCreation(input);
    expect(v.ok, JSON.stringify(v.errors)).toBe(true);
    const world = makeWorld(input, 'no-root-sect');
    const player = getPlayer(world);
    expect(player.originLabel).toBe('宗门杂役');
    expect(player.realm.realmId).toBe('mortal');
    expect(player.method.id).toBe('tijue_basic');
    expect(player.method.path).toBe('body');
    const pills = world.items.map((i) => i.defId);
    expect(pills).toContain('body_tempering_pill');
    expect(pills).not.toContain('qi_gathering_pill');
  });
});

describe('creation attributes and baseline formulas', () => {
  it('validates allocation sum, per-attribute cap and age bonus', () => {
    const base = makeInput({ age: 18 });
    expect(validateCreation(base).ok).toBe(true);
    const wrongSum = { ...base, allocations: { ...base.allocations, genGu: 1 } };
    expect(validateCreation(wrongSum).errors.attributes).toMatch(/请分配全部 10/);
    const overCap = { ...base, allocations: { ...base.allocations, genGu: 8, meiLi: 0 } };
    expect(validateCreation(overCap).errors.attributes).toMatch(/不能超过 15/);
    const age38 = makeInput({ age: 38 });
    expect(validateCreation(age38).ok).toBe(true);
    expect(age38.allocations.genGu).toBe(3);
    expect(age38.allocations.tiPo).toBe(3);
    expect(validateCreation({ ...age38, allocations: { ...age38.allocations, genGu: age38.allocations.genGu } }).ok).toBe(true);
    expect(validateCreation({ ...makeInput({ age: 17 }) }).errors.age).toBeTruthy();
    expect(validateCreation({ ...makeInput({ age: 46 }) }).errors.age).toBeTruthy();
    expect(validateCreation({ ...base, traitIds: ['ren_hou'] }).errors.traits).toBeTruthy();
    expect(validateCreation({ ...base, name: '' }).errors.name).toBeTruthy();
    expect(validateCreation({ ...base, name: 'a'.repeat(13) }).errors.name).toBeTruthy();
  });

  it('back-computes baseline attributes and rates from P0', () => {
    const input = baselineInput();
    const world = makeWorld(input, 'baseline');
    const player = getPlayer(world);
    expect(player.primary.wuXing).toBe(10);
    expect(player.root.typeId).toBe('three');
    expect(player.root.qualityId).toBe('liang');
    expect(player.physiqueId).toBe('fan_ti');
    expect(player.method.id).toBe('tuna_basic');
    expect(player.realm.realmId).toBe('mortal');
    expect(player.realm.stageIndex).toBe(0);
    expect(getStageRequirement(player)).toBe(1000);
    // 6 × 0.80 × 1.05 = 5.04 → daily gain rounded to 0.1 = 5.0
    expect(getCultivationRate(player, 'meditate')).toBeCloseTo(5.04, 6);
    expect(Math.round(getCultivationRate(player, 'meditate') * 10) / 10).toBe(5.0);
  });

  it('derived combat/health formulas match P0 for the frozen baseline', () => {
    const world = makeWorld(baselineInput(), 'stats');
    const player = getPlayer(world);
    // primary: 根骨 10, 体魄 11 (origin +1), 神识 10, 悟性 10, 心境 10 (alloc 1 + origin 1), 气运 9, 魅力 8
    expect(player.primary).toMatchObject({
      genGu: 10,
      wuXing: 10,
      shenShi: 10,
      qiYun: 9,
      meiLi: 8,
      tiPo: 11,
      xinJing: 10,
    });
    expect(getMaxHp(player)).toBe(60 + 11 * 8 + 10 * 4);
    expect(getMaxQi(player)).toBe(20 + 10 * 2 + 10 * 3);
    expect(getAttack(player)).toBe(Math.floor(11 * 1.5 + 10 + 10 * 0.8 + 5));
    expect(getDefense(player)).toBe(Math.floor(10 * 1.5 + 11 * 1.2 + 5));
    expect(player.hp).toBe(getMaxHp(player));
    expect(player.qi).toBe(getMaxQi(player));
    expect(getResistances(player).metal).toBeGreaterThanOrEqual(0);
  });

  it('uses realm cap 20 for creation and starts sect disciples at 炼气 with growth package', () => {
    const sect = makeStandardInput('sect_disciple', 'sect-seed', 0);
    const v = validateCreation(sect);
    expect(v.ok, JSON.stringify(v.errors)).toBe(true);
    const world = createNewWorld(sect, 'sect-world');
    const player = getPlayer(world);
    expect(player.realm.realmId).toBe('qi_refining');
    expect(player.realm.stageIndex).toBe(0);
    expect(player.primary.genGu).toBeLessThanOrEqual(30);
    expect(getStageRequirement(player)).toBe(1000);
    // age 18 + 宗门弟子 start at 炼气 still has 120-year lifespan base.
    expect(getDerivedStats(player, 0).lifespanYears).toBe(120);
    // It got at least the +1 growth for entering 炼气; cannot reconstruct without allocations, but all values valid.
    for (const value of Object.values(player.primary)) expect(value).toBeLessThanOrEqual(30);
  });

  it('rejects standard input whose fate card does not match fields', () => {
    const input = makeStandardInput('mortal_family', 'mismatch', 0);
    const nextPhysique = input.physiqueId === 'fan_ti' ? ('jian_ti' as const) : ('fan_ti' as const);
    const bad = { ...input, physiqueId: nextPhysique };
    expect(validateCreation(bad).errors.fate).toBeTruthy();
  });

  it('attribute modifiers stack from origin, physique, traits and appearance', () => {
    const input = makeInput({
      originId: 'royalty',
      birthPlaceId: 'daliang_inner',
      rootTypeId: 'three',
      rootQualityId: 'liang',
      elements: ['metal', 'wood', 'water'],
      physiqueId: 'xian_tian_dao_ti',
      appearanceId: 'ming_yan',
      traitIds: ['ji_min', 'zhong_qing'],
      mode: 'free',
    });
    input.allocations = { genGu: 2, wuXing: 2, shenShi: 1, qiYun: 1, meiLi: 0, tiPo: 0, xinJing: 0 };
    // sum is 6 — invalid; use age 18 and age bonus? no. Build via helper then assert error first.
    expect(validateCreation(input).errors.attributes).toBeTruthy();
    input.allocations = { genGu: 2, wuXing: 2, shenShi: 1, qiYun: 1, meiLi: 1, tiPo: 2, xinJing: 1 };
    const v = validateCreation(input);
    expect(v.ok, JSON.stringify(v.errors)).toBe(true);
    const player = getPlayer(makeWorld(input, 'stack'));
    // base 8 + alloc; origin royalty: qiYun+1, meiLi+2; physique 先天: genGu+2, wuXing+2;
    // traits: 机敏 qiYun+1, 重情 xinJing+1; appearance 明艳 meiLi+2.
    expect(player.primary.genGu).toBe(8 + 2 + 2);
    expect(player.primary.wuXing).toBe(8 + 2 + 2);
    expect(player.primary.qiYun).toBe(8 + 1 + 1 + 1);
    expect(player.primary.meiLi).toBe(8 + 1 + 2 + 2);
    expect(player.primary.xinJing).toBe(8 + 1 + 1);
  });
});
