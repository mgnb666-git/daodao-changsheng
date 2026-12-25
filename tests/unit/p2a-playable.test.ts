import { describe, expect, it } from 'vitest';
import {
  P2A_NPCS,
  P2A_REGIONS,
  P2A_ROUTES,
  P2A_SUBLOCATIONS,
} from '../../src/content/p2a';
import {
  advanceP2ATime,
  ensureP2AState,
  executeP2ACommand,
  executePlayableCommand,
  getPlayer,
  P2A_ROUTE_BY_ID,
  P2A_SUBLOCATION_BY_ID,
  peekAttitude,
  relationKey,
} from '../../src/engine/p2a';
import type { WorldState } from '../../src/engine/types';
import { baselineInput, getPlayer as helperPlayer, makeWorld } from './helpers';

function fresh(seed = 'p2a-playable'): WorldState {
  const world = makeWorld(baselineInput(), seed);
  ensureP2AState(world);
  return world;
}

describe('P2A playable engine', () => {
  it('initializes 7 regions / 16 sublocations / 8 routes / 24 NPCs and 3 seed events', () => {
    const world = fresh();
    const state = world.p2a!;
    expect(P2A_REGIONS).toHaveLength(7);
    expect(P2A_SUBLOCATIONS).toHaveLength(16);
    expect(P2A_ROUTES).toHaveLength(8);
    expect(P2A_NPCS).toHaveLength(24);
    expect(Object.keys(state.npcs)).toHaveLength(24);
    expect(state.location).toMatchObject({ regionId: 'qixia', sublocationId: 'xiaxia_qingshi' });
    expect(helperPlayer(world).currentQiMult).toBe(0.8);
    expect(state.events.filter((event) => event.status === 'active')).toHaveLength(3);
    expect(state.events.map((event) => event.template).sort()).toEqual(
      ['ancient_cave', 'faction_conflict', 'strong_breakthrough'],
    );
    // Initial relations and bonds are materialized without undefined holes.
    expect(state.bonds.some((bond) => bond.kind === 'masterDisciple' && bond.masterId === 'yunhe_zhenren')).toBe(true);
    expect(peekAttitude(state, 'player', 'lin_wanhe').familiarity).toBe(18);
    expect(JSON.stringify(world)).not.toContain('undefined');
  });

  it('connects all 16 sublocations and maps every P1 birthplace to a valid sublocation', () => {
    const adjacency = new Map<string, Set<string>>();
    for (const sub of P2A_SUBLOCATIONS) adjacency.set(sub.id, new Set());
    for (const region of P2A_REGIONS) {
      const subs = P2A_SUBLOCATIONS.filter((sub) => sub.regionId === region.id);
      for (const a of subs) for (const b of subs) if (a.id !== b.id) adjacency.get(a.id)!.add(b.id);
    }
    for (const route of P2A_ROUTES) {
      expect(P2A_SUBLOCATION_BY_ID[route.fromSublocationId].regionId).not.toBe(
        P2A_SUBLOCATION_BY_ID[route.toSublocationId].regionId,
      );
      adjacency.get(route.fromSublocationId)!.add(route.toSublocationId);
      adjacency.get(route.toSublocationId)!.add(route.fromSublocationId);
    }
    const seen = new Set<string>(['xiaxia_qingshi']);
    const queue = ['xiaxia_qingshi'];
    while (queue.length) {
      const current = queue.shift()!;
      for (const next of adjacency.get(current) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
    }
    expect(seen.size).toBe(16);
    for (const birthplace of [
      'xiaxia_qingshi', 'xiaxia_gudu', 'daliang_outer', 'daliang_inner',
      'tianshu_shen', 'tianshu_old', 'taiqing_outer', 'xumi_outer',
      'xuehe_xixi', 'taicang_chu',
    ]) {
      expect(P2A_SUBLOCATION_BY_ID[birthplace]).toBeTruthy();
    }
  });

  it('localMove costs 1 day; cross-region localMove and non-endpoint travel reject without time cost', () => {
    const world = fresh('p2a-travel');
    let result = executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'qixia_lingyan' });
    expect(result.ok).toBe(true);
    expect(world.clock.absoluteDay).toBe(1);
    expect(world.p2a!.location.sublocationId).toBe('qixia_lingyan');
    expect(getPlayer(world).currentQiMult).toBe(0.8);

    const day = world.clock.absoluteDay;
    result = executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'daliang_outer' });
    expect(result.ok).toBe(false);
    expect(world.clock.absoluteDay).toBe(day);

    result = executeP2ACommand(world, { type: 'p2Travel', routeId: 'route_qixia_daliang' });
    expect(result.ok).toBe(false);
    expect(world.clock.absoluteDay).toBe(day);

    executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'xiaxia_qingshi' });
    executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'xiaxia_gudu' });
    expect(world.clock.absoluteDay).toBe(3);
    result = executeP2ACommand(world, { type: 'p2Travel', routeId: 'route_qixia_daliang' });
    expect(result.ok).toBe(true);
    expect(world.clock.absoluteDay).toBe(6);
    expect(world.p2a!.location).toMatchObject({ regionId: 'daliang', sublocationId: 'daliang_outer' });
    expect(getPlayer(world).currentQiMult).toBe(1.0);
    expect(P2A_ROUTE_BY_ID.route_qixia_daliang.days).toBe(3);
  });

  it('talk → gift → become disciple → ask applies costs, cooldowns, ledger and attitude changes', () => {
    const world = fresh('p2a-social');
    executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'qixia_lingyan' });
    const before = peekAttitude(world.p2a!, 'player', 'lu_shouzhuo');
    const beforeFamiliarity = before.familiarity;
    expect(beforeFamiliarity).toBeGreaterThanOrEqual(6);

    let result = executeP2ACommand(world, { type: 'p2Talk', npcId: 'lu_shouzhuo' });
    expect(result.ok).toBe(true);
    const afterTalk = peekAttitude(world.p2a!, 'player', 'lu_shouzhuo');
    expect(afterTalk.familiarity).toBeGreaterThan(beforeFamiliarity);
    const dayAfterTalk = world.clock.absoluteDay;
    result = executeP2ACommand(world, { type: 'p2Talk', npcId: 'lu_shouzhuo' });
    expect(result.ok).toBe(false);
    expect(world.clock.absoluteDay).toBe(dayAfterTalk);

    const stonesBefore = world.accounts.find((account) => account.ownerRef.id === world.playerId)!.stones;
    result = executeP2ACommand(world, { type: 'p2Gift', npcId: 'lu_shouzhuo', stones: 60 });
    expect(result.ok).toBe(true);
    expect(world.accounts.find((account) => account.ownerRef.id === world.playerId)!.stones).toBe(stonesBefore - 60);

    result = executeP2ACommand(world, { type: 'p2BecomeDisciple', npcId: 'lu_shouzhuo' });
    expect(result.ok).toBe(true);
    expect(
      world.p2a!.bonds.some(
        (bond) => bond.kind === 'masterDisciple' && bond.masterId === 'lu_shouzhuo' && bond.discipleId === 'player' && bond.active,
      ),
    ).toBe(true);
    expect(world.p2a!.relations[relationKey('player', 'lu_shouzhuo')].memories.length).toBeGreaterThan(1);

    const player = helperPlayer(world);
    const cultivationBefore = player.realm.cultivation;
    result = executeP2ACommand(world, { type: 'p2Ask', npcId: 'lu_shouzhuo' });
    expect(result.ok).toBe(true);
    expect(player.realm.cultivation).toBeGreaterThan(cultivationBefore);
    expect(world.p2a!.insight).toBe(1);
    expect(executeP2ACommand(world, { type: 'p2Ask', npcId: 'lu_shouzhuo' }).ok).toBe(false);
  });

  it('spar uses the shared combat state, persists through clone and ends without negative HP', () => {
    const world = fresh('p2a-combat');
    executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'qixia_lingyan' });
    let result = executeP2ACommand(world, { type: 'p2Spar', npcId: 'lin_wanhe' });
    expect(result.ok).toBe(true);
    expect(world.p2a!.activeCombat).not.toBeNull();
    const clone = structuredClone(world);
    expect(clone.p2a!.activeCombat!.enemy.name).toBe('林晚禾');

    let finished = false;
    for (let i = 0; i < 20; i++) {
      if (!clone.p2a!.activeCombat) {
        finished = true;
        break;
      }
      const action = executeP2ACommand(clone, { type: 'p2CombatAction', action: i % 3 === 0 ? 'guard' : 'attack' });
      expect(action.ok).toBe(true);
      if (!clone.p2a!.activeCombat) {
        finished = true;
        break;
      }
    }
    expect(finished).toBe(true);
    expect(clone.p2a!.activeCombat).toBeNull();
    expect(helperPlayer(clone).hp).toBeGreaterThanOrEqual(1);
    expect(helperPlayer(clone).qi).toBeGreaterThanOrEqual(0);
    // A finished fight cannot take another combat action.
    expect(executeP2ACommand(clone, { type: 'p2CombatAction', action: 'attack' }).ok).toBe(false);
  });

  it('ancient cave rewards once, closes the event and removes it from active event ids', () => {
    const world = fresh('p2a-event');
    executeP2ACommand(world, { type: 'p2LocalMove', toSublocationId: 'qixia_lingyan' });
    const stonesBefore = world.accounts.find((account) => account.ownerRef.id === world.playerId)!.stones;
    const result = executeP2ACommand(world, {
      type: 'p2ParticipateEvent',
      eventId: 'evt_ancient_cave_1',
      optionId: 'enter',
    });
    expect(result.ok).toBe(true);
    expect(world.p2a!.events.find((event) => event.id === 'evt_ancient_cave_1')!.status).toBe('resolved');
    expect(world.accounts.find((account) => account.ownerRef.id === world.playerId)!.stones).toBeGreaterThan(stonesBefore);
    expect(world.p2a!.regionStates.qixia.activeEventIds).not.toContain('evt_ancient_cave_1');
    expect(executeP2ACommand(world, {
      type: 'p2ParticipateEvent',
      eventId: 'evt_ancient_cave_1',
      optionId: 'enter',
    }).ok).toBe(false);
    // The cave requires being at the right sublocation.
    const farWorld = fresh('p2a-event-far');
    const farResult = executeP2ACommand(farWorld, {
      type: 'p2ParticipateEvent',
      eventId: 'evt_ancient_cave_1',
      optionId: 'enter',
    });
    expect(farResult.ok).toBe(false);
    expect(farWorld.clock.absoluteDay).toBe(0);
  });

  it('24 NPCs act on day ticks, breakthrough events resolve and the director creates new events', () => {
    const world = fresh('p2a-tick');
    const beforeActivity = Object.values(world.p2a!.npcs).map((npc) => `${npc.sublocationId}|${npc.activity}`);
    advanceP2ATime(world, 25);
    expect(world.clock.absoluteDay).toBe(25);
    const afterActivity = Object.values(world.p2a!.npcs).map((npc) => `${npc.sublocationId}|${npc.activity}`);
    expect(afterActivity).not.toEqual(beforeActivity);
    expect(world.p2a!.chronicle.some((entry) => entry.category === 'npc')).toBe(true);
    const strongInitial = world.p2a!.events.find((event) => event.id === 'evt_breakthrough_1');
    expect(strongInitial?.status).not.toBe('active');
    // Day 24 director adds a second breakthrough event (or one of the cycle).
    expect(world.p2a!.events.some((event) => event.id.startsWith('evt_strong_4'))).toBe(true);
    // Initial cave/faction events also resolve by their endDay.
    expect(world.p2a!.events.find((event) => event.id === 'evt_ancient_cave_1')!.status).toBe('expired');

    // The fourth template (notable_death) is driven by the world, not by a fake button.
    advanceP2ATime(world, 12);
    expect(world.clock.absoluteDay).toBe(37);
    expect(world.p2a!.npcs.gu_changning.alive).toBe(false);
    const deathEvent = world.p2a!.events.find((event) => event.template === 'notable_death');
    expect(deathEvent?.status).toBe('active');
    expect(deathEvent?.title).toContain('顾长宁');
  });

  it('P1 cultivation commands advance P2A NPC time without changing P1 elapsed days', () => {
    const world = fresh('p2a-p1-mix');
    const result = executePlayableCommand(world, { type: 'startAction', action: 'meditate', days: 7 });
    expect(result.ok).toBe(true);
    expect(world.clock.absoluteDay).toBe(7);
    expect(world.p2a!.chronicle.some((entry) => entry.category === 'npc')).toBe(true);
    expect(helperPlayer(world).hp).toBeGreaterThan(0);
  });

  it('P2A state is JSON-safe for P1 persistence (no functions/undefined/Map)', () => {
    const world = fresh('p2a-json');
    const roundTrip = JSON.parse(JSON.stringify(world)) as WorldState;
    expect(roundTrip.p2a).toBeTruthy();
    expect(roundTrip.p2a!.npcs.lu_shouzhuo.name).toBe('陆守拙');
    expect(roundTrip.p2a!.events.length).toBe(3);
    // P1's getPlayer helper keeps the same identity.
    expect(helperPlayer(world).id).toBe('player');
  });
});
