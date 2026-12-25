import type { Character, ConditionInstance, ConditionType, WorldState } from '../types';
import { CONDITION_DEFS, getConditionDurationMultiplier } from './stats';
import { nextId } from '../core/ids';

export function addCondition(
  state: Pick<WorldState, 'counters'>,
  character: Character,
  type: ConditionType,
  days: number,
  source: string,
): ConditionInstance {
  const def = CONDITION_DEFS[type];
  const durationMult = getConditionDurationMultiplier(character);
  const adjusted = Math.max(1, Math.round(days * durationMult));
  const existing = character.conditions.find((condition) => condition.type === type);
  if (existing) {
    if (adjusted > existing.remainingDays) {
      existing.remainingDays = adjusted;
      existing.source = source;
    }
    return existing;
  }
  const condition: ConditionInstance = {
    id: nextId(state, 'cond'),
    type,
    label: def.label,
    remainingDays: adjusted,
    source,
  };
  character.conditions.push(condition);
  return condition;
}

/** Called once per simulated day: decrement all conditions (and extra ticks, e.g. rest). */
export function tickConditions(character: Character, extraTicks = 0): ConditionInstance[] {
  const removed: ConditionInstance[] = [];
  const next: ConditionInstance[] = [];
  for (const condition of character.conditions) {
    condition.remainingDays -= 1 + extraTicks;
    if (condition.remainingDays > 0) next.push(condition);
    else removed.push(condition);
  }
  character.conditions = next;
  return removed;
}

export function removeCondition(character: Character, type: ConditionType): boolean {
  const before = character.conditions.length;
  character.conditions = character.conditions.filter((condition) => condition.type !== type);
  return character.conditions.length !== before;
}

export function removeConditionById(character: Character, id: string): boolean {
  const before = character.conditions.length;
  character.conditions = character.conditions.filter((condition) => condition.id !== id);
  return character.conditions.length !== before;
}

/** Only remove one level of light injury; heavy/meridian are handled by duration reduction. */
export function halveConditionDurations(character: Character, types: ConditionType[]): void {
  for (const condition of character.conditions) {
    if (types.includes(condition.type)) {
      condition.remainingDays = Math.max(1, Math.ceil(condition.remainingDays / 2));
    }
  }
}
