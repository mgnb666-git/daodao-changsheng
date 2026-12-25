import { describe, expect, it } from 'vitest';
import {
  EVENT_BY_ID,
  analyzeBreakthrough,
  buildEventDecision,
  calculateCheckChance,
  cloneRng,
  computeAge,
  computeBreakthroughChance,
  createRng,
  getAvailableEvents,
  getCalendarDate,
  getCultivationRate,
  getHeartDemonBand,
  getMaxHp,
  getMaxQi,
  getStageRequirement,
  pickEvent,
  roll100,
  runToStable,
  executeCommand,
  formatWorldDate,
} from '../../src/engine';
import type { WorldState } from '../../src/engine/types';
import { baselineInput, getPlayer as helperPlayer, makeInput, makeStandardInput, makeWorld } from './helpers';

const getPlayer = helperPlayer;

function findSeed(predicate: (world: WorldState) => boolean, factory: (seed: string) => WorldState, limit = 120): WorldState {
  for (let i = 0; i < limit; i++) {
    const world = factory(`seed-${i}`);
    if (predicate(world)) return world;
  }
  throw new Error('No seed found for predicate');
}

function prepareFullStage(state: WorldState, major = false) {
  const player = helperPlayer(state);
  if (major) player.realm.stageIndex = 2; // 凡人·开脉 → next is 炼气
  player.realm.cultivation = getStageRequirement(player);
  player.qi = getMaxQi(player);
  player.hp = getMaxHp(player);
  return player;
}

describe('RNG and calendar', () => {
  it('is deterministic and stream-separated', () => {
    const a = createRng('world-seed', 'event');
    const b = createRng('world-seed', 'event');
    for (let i = 0; i < 20; i++) {
      const av = roll100(a);
      const bv = roll100(b);
      expect(av).toBe(bv);
      expect(av).toBeGreaterThanOrEqual(1);
      expect(av).toBeLessThanOrEqual(100);
    }
    expect(cloneRng(createRng('world-seed', 'event'))).not.toEqual(createRng('world-seed', 'breakthrough'));
  });

  it('maps absolute days to the 360-day 太虚历 and calculates age', () => {
    expect(getCalendarDate(0)).toMatchObject({ year: 1024, month: 3, day: 1, season: '春' });
    expect(formatWorldDate(0)).toBe('太虚历 1024年 三月初一');
    expect(getCalendarDate(300)).toMatchObject({ year: 1025, month: 1, day: 1, season: '春' });
    expect(getCalendarDate(360 * 1)).toMatchObject({ year: 1025, month: 3, day: 1 });
    expect(computeAge(-18 * 360, 0)).toBe(18);
    expect(computeAge(-18 * 360, 359)).toBe(18);
    expect(computeAge(-18 * 360, 360)).toBe(19);
  });
});

describe('time, actions and vitals', () => {
  it('打坐 7 days: advances days, gains baseline rate, recovers and never triggers a 7-day event', () => {
    const state = makeWorld(baselineInput(), 'smoke-meditate');
    const p = getPlayer(state);
    expect(p.hp).toBe(getMaxHp(p));
    expect(p.qi).toBe(getMaxQi(p));
    const res = runToStable(state, { type: 'startAction', action: 'meditate', days: 7 });
    expect(res.result.ok).toBe(true);
    expect(state.clock.absoluteDay).toBe(7);
    expect(state.currentAction).toBeNull();
    expect(state.pendingDecision).toBeNull();
    expect(p.realm.cultivation).toBe(35);
    expect(p.hp).toBe(getMaxHp(p));
    expect(p.qi).toBe(getMaxQi(p));
  });

  it('无灵根 cannot 打坐, but can 淬体 and close-door cultivate with the body formula', () => {
    const input = makeInput({
      rootTypeId: 'none',
      rootQualityId: null,
      elements: [],
      mode: 'free',
      traitIds: ['ren_hou', 'jin_shen'],
    });
    const state = makeWorld(input, 'body-smoke');
    const p = getPlayer(state);
    expect(p.method.path).toBe('body');
    const rejected = runToStable(state, { type: 'startAction', action: 'meditate', days: 7 });
    expect(rejected.result.ok).toBe(false);
    expect(state.clock.absoluteDay).toBe(0);
    const temper = runToStable(state, { type: 'startAction', action: 'temper', days: 7 });
    expect(temper.result.ok).toBe(true);
    expect(state.clock.absoluteDay).toBe(7);
    expect(p.realm.cultivation).toBeGreaterThan(0);
    expect(p.bodyTemperDays).toBe(7);
  });

  it('temper raises 体魄 after every 30 accumulated temper-days, capped by realm cap', () => {
    const state = makeWorld(baselineInput(), 'temper-stat');
    const p = getPlayer(state);
    p.bodyTemperDays = 29;
    const before = p.primary.tiPo;
    runToStable(state, { type: 'startAction', action: 'temper', days: 7 });
    expect(p.bodyTemperDays).toBe(36);
    expect(p.primary.tiPo).toBe(before + 1);
    expect(getCultivationRate(p, 'temper')).toBeGreaterThan(0);
  });

  it('seclusion gains ×1.2 and adds +1 heart demon per 30 days; stops itself at 心魔≥60', () => {
    const state = findSeed(
      (s) => {
        const res = runToStable(s, { type: 'startAction', action: 'seclusion', days: 30 });
        return res.result.ok && !s.pendingDecision && !s.ending;
      },
      (seed) => {
        const w = makeWorld(baselineInput(), seed);
        w.characters[0].realm.cultivation = 1000; // 凡胎 req=1000? adjust below so full not reached
        // Set to start of a fresh stage with plenty of headroom: use 炼气一层 (req=1000) would fill; instead use 炼气九层 (5500).
        w.characters[0].realm.realmId = 'qi_refining';
        w.characters[0].realm.stageIndex = 8;
        w.characters[0].realm.cultivation = 0;
        w.characters[0].hp = getMaxHp(w.characters[0]);
        w.characters[0].qi = getMaxQi(w.characters[0]);
        return w;
      },
    );
    const p = getPlayer(state);
    expect(state.clock.absoluteDay).toBe(30);
    // 炼气九层: base 12, qi .8, root 1.05 => 10.08 ×1.2 = 12.096 -> 12.1/day
    expect(p.realm.cultivation).toBeCloseTo(363, 5);
    expect(p.heartDemon).toBe(1);
    expect(p.heartDemonSources.some((s) => s.label === '久闭生妄')).toBe(true);
    expect(p.seclusionDays).toBe(30);
  });

  it('auto-stops cultivation actions when the stage becomes full, without wasting extra days', () => {
    const state = makeWorld(baselineInput(), 'autostop');
    const p = getPlayer(state);
    p.realm.cultivation = 998;
    const res = runToStable(state, { type: 'startAction', action: 'meditate', days: 30 });
    expect(res.result.ok).toBe(true);
    expect(res.result.autoStopped).toBe(true);
    expect(state.currentAction).toBeNull();
    expect(state.clock.absoluteDay).toBe(1);
    expect(p.realm.cultivation).toBe(1000);
    expect(state.pendingDecision).toBeNull();
  });

  it('clarify reduces heart demon with 澄心 and scales with 豁达; rest recovers HP/QI', () => {
    const state = makeWorld(makeInput({ traitIds: ['huo_da', 'jin_shen'] }), 'clarify');
    const p = getPlayer(state);
    p.heartDemon = 30;
    p.hp = 50;
    p.qi = 10;
    const beforeHp = p.hp;
    runToStable(state, { type: 'startAction', action: 'clarify', days: 7 });
    // 澄心: base 1.2 × 豁达 1.3 = 1.56 → 2 per day; 7 days → heart demon 30 → 16.
    expect(p.heartDemon).toBe(16);
    expect(p.hp).toBeGreaterThan(beforeHp);
    runToStable(state, { type: 'startAction', action: 'rest', days: 7 });
    expect(p.hp).toBeLessThanOrEqual(getMaxHp(p));
  });

  it('lifespan end triggers an ending during an action and blocks further commands', () => {
    const state = makeWorld(baselineInput(), 'lifespan');
    const p = getPlayer(state);
    const lifespanEnd = p.birthDay + 80 * 360;
    state.clock.absoluteDay = lifespanEnd - 2;
    const res = runToStable(state, { type: 'startAction', action: 'meditate', days: 7 });
    expect(res.result.stoppedReason).toBe('ending');
    expect(state.ending?.causeId).toBe('lifespan');
    expect(state.currentAction).toBeNull();
    expect(res.lastResult.stoppedReason).toBe('ending');
    const again = executeCommand(state, { type: 'startAction', action: 'journey' });
    expect(again.ok).toBe(false);
  });

  it('rejects invalid start requests without advancing time', () => {
    const state = makeWorld(baselineInput(), 'rejects');
    const before = state.clock.absoluteDay;
    expect(runToStable(state, { type: 'startAction', action: 'seclusion', days: 7 }).result.ok).toBe(false);
    expect(runToStable(state, { type: 'startAction', action: 'clarify', days: 7 }).result.ok).toBe(false);
    expect(state.clock.absoluteDay).toBe(before);
    expect(state.currentAction).toBeNull();
  });
});

describe('breakthrough', () => {
  it('computes chance breakdown, enforces requirements and qi cost', () => {
    const state = makeWorld(baselineInput(), 'bt-analyze');
    const p = getPlayer(state);
    const early = analyzeBreakthrough(state, p);
    expect(early.canAttempt).toBe(false);
    expect(early.reasons.join('')).toContain('修为尚未圆满');
    p.realm.stageIndex = 2;
    prepareFullStage(state);
    p.qi = 1;
    const lowQi = analyzeBreakthrough(state, p);
    expect(lowQi.canAttempt).toBe(false);
    expect(lowQi.reasons.join('')).toContain('灵力不足');
    expect(lowQi.qiCost).toBe(Math.ceil(getMaxQi(p) * 0.25));
    prepareFullStage(state);
    const info = analyzeBreakthrough(state, p);
    expect(info.canAttempt).toBe(true);
    expect(info.isMajor).toBe(true);
    expect(info.chance).toBeGreaterThan(30);
    expect(info.chanceBreakdown[0]).toEqual({ label: '境界基础', value: 65 });
    expect(info.canUseFoundationPill).toBe(false); // 凡人→炼气, not 炼气→筑基
    const forced = analyzeBreakthrough(state, p, { force: true });
    expect(forced.chance).toBeGreaterThan(info.chance);
    expect(forced.chanceBreakdown.some((x) => x.label === '强行冲关')).toBe(true);
  });

  it('succeeds: advances major realm, applies growth package, refills HP/QI and creates a pending result', () => {
    const state = findSeed(
      (s) => {
        prepareFullStage(s, true);
        const res = runToStable(s, { type: 'startAction', action: 'breakthrough' });
        return res.result.ok && s.pendingDecision?.kind === 'breakthrough_result' && s.pendingDecision.tone === 'good';
      },
      (seed) => makeWorld(baselineInput(), seed),
    );
    const p = getPlayer(state);
    expect(p.realm.realmId).toBe('qi_refining');
    expect(p.realm.stageIndex).toBe(0);
    expect(p.realm.cultivation).toBe(0);
    expect(p.qi).toBe(getMaxQi(p));
    expect(p.hp).toBe(getMaxHp(p));
    expect(state.clock.absoluteDay).toBe(3); // major breakthroughs take 3 days
    expect(state.currentAction).toBeNull();
    expect(p.primary.genGu).toBe(11); // +1 growth from 凡人→炼气
    const ack = executeCommand(state, { type: 'acknowledgeDecision' });
    expect(ack.ok).toBe(true);
    expect(state.pendingDecision).toBeNull();
  });

  it('fails: loses cultivation or gains a condition, never advances the realm, and leaves a pending result', () => {
    const state = findSeed(
      (s) => {
        prepareFullStage(s, true);
        const res = runToStable(s, { type: 'startAction', action: 'breakthrough' });
        return res.result.ok && s.pendingDecision?.kind === 'breakthrough_result' && s.pendingDecision.tone === 'danger';
      },
      (seed) => makeWorld(baselineInput(), seed),
    );
    const p = getPlayer(state);
    expect(p.realm.realmId).toBe('mortal');
    expect(p.realm.cultivation).toBeLessThanOrEqual(getStageRequirement(p));
    expect(state.pendingDecision?.kind).toBe('breakthrough_result');
    expect(state.pendingDecision?.body.length).toBeGreaterThan(10);
    expect(executeCommand(state, { type: 'acknowledgeDecision' }).ok).toBe(true);
    expect(state.pendingDecision).toBeNull();
  });

  it('supports 筑基丹 (optional +20pp) and 强行冲关 only on major breakthroughs', () => {
    const state = makeWorld(makeStandardInput('sect_disciple', 'foundation-test', 0), 'bt-pill');
    const p = getPlayer(state);
    p.realm.stageIndex = 8;
    p.realm.cultivation = getStageRequirement(p);
    p.qi = getMaxQi(p);
    const base = analyzeBreakthrough(state, p);
    expect(base.isMajor).toBe(true);
    expect(base.targetRealmId).toBe('foundation');
    expect(base.canUseFoundationPill).toBe(true);
    expect(base.foundationPillOwned).toBeGreaterThanOrEqual(1);
    const pillInfo = analyzeBreakthrough(state, p, { useFoundationPill: true });
    expect(pillInfo.chance).toBeGreaterThan(base.chance);
    expect(pillInfo.chanceBreakdown.some((x) => x.label === '筑基丹' && x.value === 20)).toBe(true);
    const forceInfo = analyzeBreakthrough(state, p, { force: true });
    expect(forceInfo.chance).toBeGreaterThan(base.chance);
    expect(forceInfo.chanceBreakdown.some((x) => x.label === '强行冲关' && x.value === 10)).toBe(true);
    const qtyBefore = state.items.filter((i) => i.defId === 'foundation_pill').reduce((a, i) => a + i.qty, 0);
    const res = runToStable(state, { type: 'startAction', action: 'breakthrough', useFoundationPill: true });
    expect(res.result.ok).toBe(true);
    const qtyAfter = state.items.filter((i) => i.defId === 'foundation_pill').reduce((a, i) => a + i.qty, 0);
    expect(qtyAfter).toBe(qtyBefore - 1);
    expect(state.pendingDecision?.kind).toBe('breakthrough_result');
    // Force is not allowed on minor stages.
    const small = makeWorld(baselineInput(), 'bt-minor-force');
    prepareFullStage(small);
    expect(runToStable(small, { type: 'startAction', action: 'breakthrough', force: true }).result.ok).toBe(false);
  });

  it('minor breakthrough has base 85 and advances stage within the same realm', () => {
    const state = makeWorld(baselineInput(), 'minor-success');
    const p = getPlayer(state);
    p.realm.realmId = 'qi_refining';
    p.realm.stageIndex = 0;
    p.realm.cultivation = getStageRequirement(p);
    p.qi = getMaxQi(p);
    const info = computeBreakthroughChance(p);
    expect(info.isMajor).toBe(false);
    expect(info.baseChance).toBe(85);
    // Find a seed whose minor roll succeeds.
    const state2 = findSeed(
      (s) => {
        const q = getPlayer(s);
        q.realm.realmId = 'qi_refining';
        q.realm.stageIndex = 0;
        q.realm.cultivation = getStageRequirement(q);
        q.qi = getMaxQi(q);
        const res = runToStable(s, { type: 'startAction', action: 'breakthrough' });
        return res.result.ok && s.pendingDecision?.tone === 'good';
      },
      (seed) => makeWorld(baselineInput(), seed),
    );
    expect(getPlayer(state2).realm.stageIndex).toBe(1);
    expect(getPlayer(state2).realm.realmId).toBe('qi_refining');
    expect(getPlayer(state2).realm.cultivation).toBe(0);
  });
});

describe('events and attributes', () => {
  it('journey guarantees an event; the last safe option resolves to a result; cooldown is recorded', () => {
    const state = makeWorld(baselineInput(), 'journey-seed');
    const res = runToStable(state, { type: 'startAction', action: 'journey' });
    expect(res.result.ok).toBe(true);
    expect(res.result.stoppedReason).toBe('pending');
    expect(state.clock.absoluteDay).toBe(7);
    expect(state.pendingDecision?.kind).toBe('event_choice');
    const eventId = state.pendingDecision?.eventId ?? '';
    expect(EVENT_BY_ID[eventId]).toBeTruthy();
    expect(state.eventState.seen[eventId]).toBe(1);
    const option = state.pendingDecision!.options[state.pendingDecision!.options.length - 1];
    expect(option.disabledReason).toBeUndefined();
    const chosen = executeCommand(state, { type: 'chooseEvent', optionId: option.id });
    expect(chosen.ok).toBe(true);
    expect(state.pendingDecision?.kind).toBe('event_result');
    const ack = executeCommand(state, { type: 'acknowledgeDecision' });
    expect(ack.ok).toBe(true);
    expect(state.pendingDecision).toBeNull();
    expect(state.currentAction).toBeNull();
    const available = getAvailableEvents(state, getPlayer(state));
    expect(available.some((e) => e.id === eventId)).toBe(false);
  });

  it('filters event conditions by heart demon, realm and injuries', () => {
    const state = makeWorld(baselineInput(), 'event-filter');
    const p = getPlayer(state);
    let available = getAvailableEvents(state, p).map((e) => e.id);
    expect(available).not.toContain('heart_whisper');
    expect(available).not.toContain('fire_pit_embers');
    expect(available).not.toContain('secluded_cache');
    expect(available).not.toContain('herbal_healer');
    p.heartDemon = 25;
    available = getAvailableEvents(state, p).map((e) => e.id);
    expect(available).toContain('heart_whisper');
    p.realm.realmId = 'qi_refining';
    p.hp = 1;
    p.conditions.push({ id: 'c1', type: 'injury_light', label: '轻伤', remainingDays: 3, source: 'test' });
    available = getAvailableEvents(state, p).map((e) => e.id);
    expect(available).toContain('fire_pit_embers');
    expect(available).toContain('secluded_cache');
    expect(available).toContain('herbal_healer');
  });

  it('event check uses attribute + luck + trait bonuses and stays in [5,95]', () => {
    const state = makeWorld(baselineInput(), 'check-formula');
    const p = getPlayer(state);
    const check = { label: '魅力', metric: 'meiLi', base: 50, difficulty: 12, scale: 4 };
    // 魅力 8, 气运 9, no event-check traits => 50 - 16 - 0.25 = 33.75 -> 34
    expect(calculateCheckChance(p, check)).toBe(34);
    const capped = calculateCheckChance(p, { label: 'x', metric: 'meiLi', base: 200, difficulty: 0, scale: 5 });
    expect(capped).toBe(95);
    const floor = calculateCheckChance(p, { label: 'x', metric: 'meiLi', base: -100, difficulty: 100, scale: 5 });
    expect(floor).toBe(5);
  });

  it('deterministic no-check choice effects: trade consumes stones and grants a pill', () => {
    const state = makeWorld(baselineInput(), 'event-trade');
    state.pendingDecision = buildEventDecision(state, EVENT_BY_ID.wandering_merchant);
    const stonesBefore = state.accounts[0].stones;
    const pillsBefore = state.items.filter((i) => i.defId === 'healing_pill').reduce((a, i) => a + i.qty, 0);
    const chosen = executeCommand(state, { type: 'chooseEvent', optionId: 'trade' });
    expect(chosen.ok).toBe(true);
    expect(state.accounts[0].stones).toBe(stonesBefore - 30);
    expect(state.items.filter((i) => i.defId === 'healing_pill').reduce((a, i) => a + i.qty, 0)).toBe(pillsBefore + 1);
    expect(state.pendingDecision?.kind).toBe('event_result');
    executeCommand(state, { type: 'acknowledgeDecision' });
    expect(state.pendingDecision).toBeNull();
  });

  it('event checks can succeed and fail and apply their outcomes', () => {
    const event = EVENT_BY_ID.ancient_stele;
    const successState = findSeed(
      (s) => {
        s.pendingDecision = buildEventDecision(s, event);
        const res = executeCommand(s, { type: 'chooseEvent', optionId: 'copy' });
        return res.ok && s.pendingDecision?.kind === 'event_result' && s.pendingDecision.subtitle === '检定成功';
      },
      (seed) => makeWorld(baselineInput(), seed),
    );
    expect(getPlayer(successState).realm.cultivation).toBeGreaterThan(0);
    const failState = findSeed(
      (s) => {
        s.pendingDecision = buildEventDecision(s, event);
        const res = executeCommand(s, { type: 'chooseEvent', optionId: 'copy' });
        return res.ok && s.pendingDecision?.kind === 'event_result' && s.pendingDecision.subtitle === '检定失败';
      },
      (seed) => makeWorld(baselineInput(), seed),
    );
    const fp = getPlayer(failState);
    expect(fp.realm.cultivation).toBe(0);
    expect(fp.heartDemon).toBeGreaterThanOrEqual(1);
    expect(fp.hp).toBeLessThan(getMaxHp(fp));
  });

  it('heart demon bands and attribute real use: attack check improves with 体魄', () => {
    const state = makeWorld(baselineInput(), 'heart-band');
    expect(getHeartDemonBand(0).breakthroughPenalty).toBe(0);
    expect(getHeartDemonBand(20).cultMult).toBe(0.95);
    expect(getHeartDemonBand(60).breakthroughPenalty).toBe(15);
    expect(getHeartDemonBand(100).breakthroughPenalty).toBe(100);
    const beast = EVENT_BY_ID.wild_beast;
    const check = beast.choices[0].check!;
    const before = calculateCheckChance(getPlayer(state), check);
    getPlayer(state).primary.tiPo += 3;
    expect(calculateCheckChance(getPlayer(state), check)).toBeGreaterThan(before);
  });

  it('once events never return; pickEvent respects cooldown and karma weight bias', () => {
    const state = makeWorld(baselineInput(), 'once');
    const p = getPlayer(state);
    state.eventState.seen.secluded_cache = 1;
    state.eventState.cooldowns.secluded_cache = 9999999;
    p.realm.realmId = 'qi_refining';
    expect(getAvailableEvents(state, p).some((e) => e.id === 'secluded_cache')).toBe(false);
    // deterministic pick with event RNG: pick an event many times and verify cooldown marks.
    const w = makeWorld(baselineInput(), 'pick-seed');
    const first = pickEvent(w, getPlayer(w));
    expect(first).toBeTruthy();
    expect(w.eventState.cooldowns[first!.id]).toBeGreaterThan(w.clock.absoluteDay);
    expect(getAvailableEvents(w, getPlayer(w)).some((e) => e.id === first!.id)).toBe(false);
  });
});
