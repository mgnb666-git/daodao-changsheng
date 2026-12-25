import { describe, expect, it } from 'vitest';
import {
  EVENT_BY_ID,
  addCondition,
  addItem,
  getClarifyMultiplier,
  getConditionDurationMultiplier,
  getCultivationRate,
  getEventCheckTraitBonus,
  getEventDamageMultiplier,
  getFailureDamageMultiplier,
  getHeartDemonGainMultiplier,
  getKarmaModifiers,
  getMaxHp,
  getResistances,
  karmaWeightForEvent,
  runToStable,
} from '../../src/engine';
import { baselineInput, getPlayer, makeInput, makeWorld } from './helpers';

describe('P1 attributes and content effects are wired to rules', () => {
  it('resistances: 变异雷灵根 + 雷灵体 stacks thunder; 混沌 covers five elements + chaos', () => {
    const thunder = getPlayer(
      makeWorld(
        makeInput({
          rootTypeId: 'variant',
          rootQualityId: 'shang',
          elements: [],
          specialElement: 'thunder',
          physiqueId: 'lei_ling_ti',
          mode: 'free',
        }),
        'resist-thunder',
      ),
    );
    const r = getResistances(thunder);
    expect(r.thunder).toBe(47);
    expect(r.metal).toBe(0);
    expect(r.fire).toBe(0);
    expect(r.chaos).toBe(0);

    const chaos = getPlayer(
      makeWorld(
        makeInput({
          rootTypeId: 'chaos',
          rootQualityId: 'ji',
          elements: ['metal', 'wood', 'water', 'fire', 'earth'],
          mode: 'free',
          physiqueId: 'hun_dun_dao_ti',
        }),
        'resist-chaos',
      ),
    );
    const c = getResistances(chaos);
    for (const key of ['metal', 'wood', 'water', 'fire', 'earth'] as const) expect(c[key]).toBe(16);
    expect(c.chaos).toBe(25);
  });

  it('玄阴/纯阳 resistances have strengths and weaknesses; values stay clamped to P0 range', () => {
    const yin = getPlayer(
      makeWorld(makeInput({ physiqueId: 'xuan_yin_zhi_ti', mode: 'free' }), 'resist-yin'),
    );
    const ry = getResistances(yin);
    expect(ry.yin).toBe(15);
    expect(ry.water).toBeGreaterThanOrEqual(10);
    expect(ry.fire).toBeLessThanOrEqual(-10);
    expect(ry.yang).toBeLessThanOrEqual(-10);
    for (const value of Object.values(ry)) {
      expect(value).toBeGreaterThanOrEqual(-50);
      expect(value).toBeLessThanOrEqual(75);
    }
  });

  it('性格 modifiers are read by real rule helpers', () => {
    const cautious = getPlayer(makeWorld(makeInput({ traitIds: ['jin_shen', 'duo_yi'] }), 'traits-cautious'));
    expect(getEventDamageMultiplier(cautious)).toBeCloseTo(0.65, 5);
    expect(getConditionDurationMultiplier(cautious)).toBeCloseTo(0.85, 5);
    expect(getHeartDemonGainMultiplier(cautious)).toBe(1);

    const wild = getPlayer(makeWorld(makeInput({ traitIds: ['kuang_fang', 'pian_zhi'] }), 'traits-wild'));
    expect(getHeartDemonGainMultiplier(wild)).toBeCloseTo(1.2, 5);
    expect(getEventCheckTraitBonus(wild)).toBe(5);
    expect(getFailureDamageMultiplier(wild)).toBeCloseTo(1.25, 5);

    const kind = getPlayer(makeWorld(makeInput({ traitIds: ['ren_hou', 'zhong_qing'] }), 'traits-kind'));
    expect(getKarmaModifiers(kind).good).toBeCloseTo(1.45, 5);
    expect(getKarmaModifiers(kind).bad).toBeCloseTo(1.1, 5);
    expect(getEventCheckTraitBonus(kind)).toBe(0);

    const open = getPlayer(makeWorld(makeInput({ traitIds: ['huo_da', 'jin_shen'] }), 'traits-open'));
    expect(getClarifyMultiplier(open)).toBeCloseTo(1.3, 5);
  });

  it('因果 shifts good/dark event weights; neutral events are untouched', () => {
    const good = getPlayer(makeWorld(makeInput(), 'karma-good'));
    good.karma = 100;
    expect(karmaWeightForEvent(good, EVENT_BY_ID.wandering_merchant)).toBeGreaterThan(1.4);
    expect(karmaWeightForEvent(good, EVENT_BY_ID.heart_whisper)).toBeLessThan(0.6);
    expect(karmaWeightForEvent(good, EVENT_BY_ID.ancient_stele)).toBe(1);

    const dark = getPlayer(makeWorld(makeInput(), 'karma-dark'));
    dark.karma = -100;
    expect(karmaWeightForEvent(dark, EVENT_BY_ID.wandering_merchant)).toBeLessThan(0.6);
    expect(karmaWeightForEvent(dark, EVENT_BY_ID.heart_whisper)).toBeGreaterThan(1.4);
  });

  it('conditions reduce cultivation rate; heavy/meridian block via penalties; 静养 ticks faster', () => {
    const state = makeWorld(baselineInput(), 'conditions');
    const p = getPlayer(state);
    const base = getCultivationRate(p, 'meditate');
    addCondition(state, p, 'injury_heavy', 24, 'test');
    expect(getCultivationRate(p, 'meditate')).toBeCloseTo(base * 0.65, 6);
    expect(p.conditions.find((c) => c.type === 'injury_heavy')?.remainingDays).toBe(24);
    // rest: duration ticks twice per day (normal + extra) and hp/qi recover.
    p.hp = 20;
    p.qi = 5;
    runToStable(state, { type: 'startAction', action: 'rest', days: 7 });
    expect(p.conditions.find((c) => c.type === 'injury_heavy')?.remainingDays).toBe(10);
    expect(p.hp).toBeGreaterThan(20);
    expect(p.qi).toBeGreaterThan(5);
  });

  it('服丹 uses real ledger, time, toxicity and caps: 聚气丹 / 回春丹 / 清心丹 / 筑基丹', () => {
    const qiState = makeWorld(baselineInput(), 'pill-qi');
    const qiPlayer = getPlayer(qiState);
    addItem(qiState, 'qi_gathering_pill', 1);
    const res = runToStable(qiState, { type: 'startAction', action: 'takePill', pillDefId: 'qi_gathering_pill' });
    expect(res.result.ok).toBe(true);
    expect(qiState.clock.absoluteDay).toBe(1);
    expect(qiState.items.filter((i) => i.defId === 'qi_gathering_pill')).toHaveLength(0);
    expect(qiPlayer.realm.cultivation).toBe(120);
    expect(qiPlayer.pillToxicity).toBe(3); // 凡体: 丹毒 ×0.80 → round(4 × 0.8)

    const healState = makeWorld(baselineInput(), 'pill-heal');
    const healPlayer = getPlayer(healState);
    healPlayer.hp = 20;
    addCondition(healState, healPlayer, 'injury_light', 5, 'test');
    addCondition(healState, healPlayer, 'injury_heavy', 10, 'test');
    addItem(healState, 'healing_pill', 1);
    const maxHp = getMaxHp(healPlayer);
    const healed = runToStable(healState, { type: 'startAction', action: 'takePill', pillDefId: 'healing_pill' });
    expect(healed.result.ok).toBe(true);
    expect(healPlayer.hp).toBe(Math.min(maxHp, 20 + Math.ceil(maxHp * 0.01) + Math.round(maxHp * 0.35)));
    expect(healPlayer.conditions.some((c) => c.type === 'injury_light')).toBe(false);
    expect(healPlayer.conditions.find((c) => c.type === 'injury_heavy')?.remainingDays).toBe(5);
    expect(healPlayer.pillToxicity).toBe(1);

    const calmState = makeWorld(baselineInput(), 'pill-calm');
    const calmPlayer = getPlayer(calmState);
    calmPlayer.heartDemon = 20;
    addItem(calmState, 'calming_pill', 1);
    const calmed = runToStable(calmState, { type: 'startAction', action: 'takePill', pillDefId: 'calming_pill' });
    expect(calmed.result.ok).toBe(true);
    expect(calmPlayer.heartDemon).toBe(12);
    expect(calmPlayer.pillToxicity).toBe(2);

    const badState = makeWorld(baselineInput(), 'pill-bad');
    addItem(badState, 'foundation_pill', 1);
    expect(runToStable(badState, { type: 'startAction', action: 'takePill', pillDefId: 'foundation_pill' }).result.ok).toBe(false);
    expect(runToStable(badState, { type: 'startAction', action: 'takePill', pillDefId: 'healing_pill' }).result.ok).toBe(false);
    expect(badState.items.filter((i) => i.defId === 'foundation_pill')).toHaveLength(1);
  });

  it('heart demon growth multipliers come from physique, origin and traits', () => {
    const fan = getPlayer(makeWorld(baselineInput(), 'hd-fan'));
    expect(getHeartDemonGainMultiplier(fan)).toBe(1);
    const reincarnated = makeWorld(
      makeInput({
        originId: 'reincarnated',
        birthPlaceId: 'xiaxia_qingshi',
        traitIds: ['pian_zhi', 'ren_hou'],
        mode: 'free',
      }),
      'hd-reincarnated',
    );
    const rp = getPlayer(reincarnated);
    expect(getHeartDemonGainMultiplier(rp)).toBeCloseTo(1.3, 5); // +10% origin, +20% 偏执
    const chaos = getPlayer(
      makeWorld(makeInput({ physiqueId: 'hun_dun_dao_ti', traitIds: ['ren_hou', 'jin_shen'], mode: 'free' }), 'hd-chaos'),
    );
    expect(getHeartDemonGainMultiplier(chaos)).toBeCloseTo(1.1, 5);
  });
});
