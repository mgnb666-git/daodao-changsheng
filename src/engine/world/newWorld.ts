import type { CreationInput, WorldState } from '../types';
import { BIRTHPLACE_BY_ID, ORIGIN_BY_ID, REALM_BY_ID } from '../../content';
import { buildCharacter, getStartingItemCounts } from '../character/creation';
import { addItem, addStones } from '../items/assets';
import { createRng } from '../core/rng';
import { appendHistory } from './history';

/**
 * Build a fresh P1 world from a validated creation input. The caller supplies
 * the seed; this pure factory never touches the wall clock or Math.random.
 */
export function createNewWorld(input: CreationInput, seed: string): WorldState {
  const character = buildCharacter(input);
  const state: WorldState = {
    schemaVersion: 1,
    worldId: `world_${seed.slice(0, 16) || 'mortal'}`,
    seed,
    createdAtDay: 0,
    clock: { absoluteDay: 0 },
    mode: 'normal',
    playerId: 'player',
    characters: [character],
    items: [],
    accounts: [],
    rngStreams: {
      event: createRng(seed, 'event'),
      breakthrough: createRng(seed, 'breakthrough'),
      misc: createRng(seed, 'misc'),
    },
    currentAction: null,
    pendingDecision: null,
    pendingQueue: [],
    ending: null,
    history: [],
    eventState: { cooldowns: {}, seen: {} },
    counters: {},
    flags: {},
  };

  const origin = ORIGIN_BY_ID[input.originId];
  addStones(state, origin.stones);
  for (const item of getStartingItemCounts(input.originId, character.root.typeId)) {
    addItem(state, item.defId as Parameters<typeof addItem>[1], item.qty);
  }

  const realm = REALM_BY_ID[character.realm.realmId];
  const birthplace = BIRTHPLACE_BY_ID[character.birthPlaceId];
  appendHistory(state, {
    kind: 'creation',
    importance: 3,
    title: `入世 · ${character.originLabel}`,
    body: `${character.name}于太虚历一〇二四年三月初一，自${birthplace.name}启程。${realm.name}·${realm.stages[0]}，寿元 ${realm.lifespanYears} 年。${origin.subtitle}。`,
  });

  return state;
}
