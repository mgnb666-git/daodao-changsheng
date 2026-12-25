import { describe, expect, it } from 'vitest';
import {
  analyzeBreakthrough,
  createNewWorld,
  executeCommand,
  getAge,
  getCultivationRate,
  getStageRequirement,
  isCultivationFull,
} from '../../src/engine';
import type { WorldState } from '../../src/engine/types';
import { baselineInput, getPlayer as helperPlayer, makeInput, makeWorld } from './helpers';

const getPlayer = helperPlayer;

/** A deterministic, event-avoiding cultivator (only 7-day actions, never journey). */
function playToFoundation(state: WorldState, stopRealm: 'qi_refining' | 'foundation' = 'foundation'): { ok: boolean; steps: number; days: number } {
  let steps = 0;
  for (let i = 0; i < 40000; i++) {
    if (state.ending) return { ok: false, steps, days: state.clock.absoluteDay };
    if (state.pendingDecision) {
      const pending = state.pendingDecision;
      let res;
      if (pending.kind === 'event_choice') {
        const last = [...pending.options].reverse().find((option) => !option.disabledReason);
        if (!last) return { ok: false, steps, days: state.clock.absoluteDay };
        res = executeCommand(state, { type: 'chooseEvent', optionId: last.id });
      } else {
        res = executeCommand(state, { type: 'acknowledgeDecision' });
      }
      if (!res.ok) return { ok: false, steps, days: state.clock.absoluteDay };
      steps += 1;
      continue;
    }
    if (state.currentAction) {
      const res = executeCommand(state, { type: 'continueAction' });
      if (!res.ok) return { ok: false, steps, days: state.clock.absoluteDay };
      steps += 1;
      continue;
    }
    const player = helperPlayer(state);
    if (stopRealm === 'qi_refining' && player.realm.realmId === 'qi_refining') {
      return { ok: true, steps, days: state.clock.absoluteDay };
    }
    if (stopRealm === 'foundation' && player.realm.realmId === 'foundation') {
      return { ok: true, steps, days: state.clock.absoluteDay };
    }
    let res;
    if (isCultivationFull(player)) {
      const info = analyzeBreakthrough(state, player);
      if (info.canAttempt) {
        res = executeCommand(state, { type: 'startAction', action: 'breakthrough' });
      } else if (info.reasons.some((reason) => reason.includes('心魔'))) {
        res = executeCommand(state, { type: 'startAction', action: 'clarify', days: 7 });
      } else if (player.conditions.length > 0 || player.qi < info.qiCost) {
        res = executeCommand(state, { type: 'startAction', action: 'rest', days: 7 });
      } else {
        return { ok: false, steps, days: state.clock.absoluteDay };
      }
    } else {
      const kind = player.method.path === 'body' ? 'temper' : 'meditate';
      res = executeCommand(state, { type: 'startAction', action: kind, days: 7 });
    }
    if (!res.ok) return { ok: false, steps, days: state.clock.absoluteDay };
    steps += 1;
  }
  return { ok: false, steps, days: state.clock.absoluteDay };
}

function daysToFillRealm(ratePerDay: number, reqs: number[]): number {
  // Daily gain is rounded to 0.1 before accumulation (P0 §4.2).
  const daily = Math.round(ratePerDay * 10) / 10;
  return reqs.reduce((sum, req) => sum + Math.ceil((req - 1e-9) / daily), 0);
}

describe('P0 baseline pacing (only 打坐, no pills/闭关/events)', () => {
  it('凡人 ~1400 days to 炼气 and 炼气 ~2431 days to 筑基; target ages 22 / 29 / 43', () => {
    const world = makeWorld(baselineInput(), 'pace');
    const player = getPlayer(world);
    const mortalRate = getCultivationRate(player, 'meditate');
    expect(mortalRate).toBeCloseTo(5.04, 6);
    const mortalReqs = [0, 1, 2].map((stageIndex) => {
      const p = structuredClone(player);
      p.realm.stageIndex = stageIndex;
      return getStageRequirement(p);
    });
    expect(mortalReqs).toEqual([1000, 2000, 4000]);
    const mortalDays = daysToFillRealm(mortalRate, mortalReqs);
    expect(mortalDays).toBe(1400);

    player.realm.realmId = 'qi_refining';
    player.realm.stageIndex = 0;
    player.realm.cultivation = 0;
    const qiRate = getCultivationRate(player, 'meditate');
    expect(qiRate).toBeCloseTo(10.08, 6);
    const qiReqs = Array.from({ length: 9 }, (_, index) => {
      const p = structuredClone(player);
      p.realm.stageIndex = index;
      return getStageRequirement(p);
    });
    const qiDays = daysToFillRealm(qiRate, qiReqs);
    expect(qiDays).toBe(2431);

    player.realm.realmId = 'foundation';
    player.realm.stageIndex = 0;
    const foundationRate = getCultivationRate(player, 'meditate');
    const foundationReqs = Array.from({ length: 4 }, (_, index) => {
      const p = structuredClone(player);
      p.realm.stageIndex = index;
      return getStageRequirement(p);
    });
    const foundationDays = daysToFillRealm(foundationRate, foundationReqs);
    const ageQi = 18 + mortalDays / 360;
    const ageFoundation = ageQi + qiDays / 360;
    const ageGolden = ageFoundation + foundationDays / 360;
    expect(Math.round(ageQi)).toBe(22);
    expect(Math.round(ageFoundation)).toBe(29);
    expect(Math.round(ageGolden)).toBe(43);
  });
});

describe('full P1 progression via engine actions', () => {
  it('凡人 → 炼气 → 筑基 is reachable with ordinary 打坐 + small/large breakthroughs (no events/pills)', () => {
    let found: { world: WorldState; days: number; steps: number; seed: string } | null = null;
    for (let i = 0; i < 40; i++) {
      const seed = `foundation-bot-${i}`;
      const world = makeWorld(baselineInput(), seed);
      const result = playToFoundation(world, 'foundation');
      if (result.ok) {
        found = { world, days: result.days, steps: result.steps, seed };
        break;
      }
    }
    expect(found, 'no seed reached 筑基; progression is blocked').toBeTruthy();
    const { world, days } = found!;
    const p = getPlayer(world);
    expect(p.realm.realmId).toBe('foundation');
    expect(p.realm.stageIndex).toBe(0);
    expect(getAge(p, world.clock.absoluteDay)).toBeLessThan(80);
    expect(world.ending).toBeNull();
    expect(getAge(p, world.clock.absoluteDay)).toBe(18 + Math.floor(days / 360));
    // Reasonably close to P0's 29-year target even with failed attempts and recovery.
    expect(getAge(p, world.clock.absoluteDay)).toBeLessThanOrEqual(45);
  });

  it('无灵根 can reach at least 炼气 via 淬体/闭关 body-path cultivation', () => {
    let reached: { world: WorldState; days: number } | null = null;
    for (let i = 0; i < 30; i++) {
      const input = makeInput({
        rootTypeId: 'none',
        rootQualityId: null,
        elements: [],
        mode: 'free',
        traitIds: ['ren_hou', 'jin_shen'],
        allocations: { genGu: 2, wuXing: 2, shenShi: 2, qiYun: 1, meiLi: 0, tiPo: 2, xinJing: 1 },
      });
      const world = createNewWorld(input, `body-bot-${i}`);
      const result = playToFoundation(world, 'qi_refining');
      if (result.ok) {
        reached = { world, days: result.days };
        break;
      }
    }
    expect(reached, '无灵根体修未能突破至炼气').toBeTruthy();
    const p = getPlayer(reached!.world);
    expect(p.realm.realmId).toBe('qi_refining');
    expect(p.method.path).toBe('body');
    expect(p.originLabel).toBe('凡人家庭');
    expect(p.realm.realmId).toBe('qi_refining');
    expect(reached!.days).toBeGreaterThan(1000);
  });

  it('records breakthrough history and preserves a deterministic state hash across replay', () => {
    const seed = 'foundation-bot-0';
    const a = makeWorld(baselineInput(), seed);
    const b = makeWorld(baselineInput(), seed);
    const ra = playToFoundation(a, 'qi_refining');
    const rb = playToFoundation(b, 'qi_refining');
    expect(ra.ok).toBe(true);
    expect(rb.ok).toBe(true);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.history.some((entry) => entry.kind === 'breakthrough')).toBe(true);
    const p = getPlayer(a);
    expect(p.realm.realmId).toBe('qi_refining');
  });
});
