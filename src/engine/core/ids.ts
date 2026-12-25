import type { WorldState } from '../types';

/** Monotonic, replay-safe runtime IDs. Never reuses a counter. */
export function nextId(state: Pick<WorldState, 'counters'>, prefix: string): string {
  const next = (state.counters[prefix] ?? 0) + 1;
  state.counters[prefix] = next;
  return `${prefix}_${String(next).padStart(5, '0')}`;
}

export function peekNextId(state: Pick<WorldState, 'counters'>, prefix: string): string {
  const next = (state.counters[prefix] ?? 0) + 1;
  return `${prefix}_${String(next).padStart(5, '0')}`;
}
