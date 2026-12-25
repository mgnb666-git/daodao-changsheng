import type { Character, EndingState, WorldState } from '../types';
import { getAge, getRealmFor } from '../character/stats';
import { appendHistory } from './history';

export type EndingCause = EndingState['causeId'];

export function setEnding(state: WorldState, causeId: EndingCause): EndingState {
  const character = state.characters.find((c) => c.id === state.playerId);
  if (!character) throw new Error('无法结束世界：缺少玩家');
  if (state.ending) return state.ending;
  const realm = getRealmFor(character);
  const age = getAge(character, state.clock.absoluteDay);
  const labels: Record<EndingCause, { title: string; description: string }> = {
    lifespan: {
      title: '寿元耗尽',
      description: '灯油耗尽，灵台渐暗。你于此世走到寿元尽头，万般执念随最后一息散去。',
    },
    hp_zero: {
      title: '伤重不治',
      description: '伤势终于压过了最后一口真气。你倒在尘世之中，未尽的路留待后人评说。',
    },
    breakthrough_death: {
      title: '道消身陨',
      description: '破境关头，灵台崩裂。大道无情，此身化作一捧劫灰，只在天地间留下一声余响。',
    },
  };
  const text = labels[causeId];
  const ending: EndingState = {
    causeId,
    title: text.title,
    description: text.description,
    day: state.clock.absoluteDay,
    age,
    realmLabel: realm.name,
    stageLabel: realm.stages[character.realm.stageIndex] ?? '',
  };
  state.ending = ending;
  state.currentAction = null;
  state.pendingDecision = null;
  state.pendingQueue = [];
  appendHistory(state, {
    kind: 'death',
    importance: 5,
    title: `${character.name} · ${ending.title}`,
    body: `${ending.description}\n享年 ${ending.age} 岁，止于${ending.realmLabel}·${ending.stageLabel}。`,
  });
  return ending;
}

export function isAlive(state: WorldState): boolean {
  return !state.ending;
}

export function getPlayerCharacter(state: WorldState): Character {
  const character = state.characters.find((c) => c.id === state.playerId);
  if (!character) throw new Error('世界缺少玩家角色');
  return character;
}
