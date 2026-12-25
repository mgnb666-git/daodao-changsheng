import type { HistoryRecord, WorldState } from '../types';
import { nextId } from '../core/ids';

export interface NewHistoryInput {
  kind: HistoryRecord['kind'];
  importance: HistoryRecord['importance'];
  title: string;
  body: string;
}

export function appendHistory(state: WorldState, input: NewHistoryInput): HistoryRecord {
  const record: HistoryRecord = {
    id: nextId(state, 'hist'),
    day: state.clock.absoluteDay,
    kind: input.kind,
    importance: input.importance,
    title: input.title,
    body: input.body,
  };
  state.history.push(record);
  // P1 keeps a complete log; cap at a very generous limit to avoid pathological growth.
  if (state.history.length > 2000) state.history.splice(0, state.history.length - 2000);
  return record;
}

export function getRecentHistory(state: WorldState, limit = 8): HistoryRecord[] {
  return state.history.slice(-limit).reverse();
}
