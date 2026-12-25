import type { Character } from '../types';
import { getStageRequirement } from '../character/stats';

export function roundCultivation(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Add raw cultivation, clamping to the current stage requirement. Returns actual gained. */
export function addCultivationRaw(character: Character, amount: number): number {
  if (!(amount > 0)) return 0;
  const req = getStageRequirement(character);
  const before = character.realm.cultivation;
  if (before >= req) return 0;
  const next = Math.min(req, roundCultivation(before + amount));
  character.realm.cultivation = next;
  return roundCultivation(next - before);
}

/** Add a percentage of the current stage requirement (rounded to an integer amount). */
export function addCultivationPct(character: Character, pct: number): number {
  const req = getStageRequirement(character);
  return addCultivationRaw(character, Math.max(0, Math.round((req * pct) / 100)));
}

export function isCultivationFull(character: Character): boolean {
  return character.realm.cultivation >= getStageRequirement(character) - 1e-9;
}

export function cultivationProgressPct(character: Character): number {
  const req = getStageRequirement(character);
  if (req <= 0) return 0;
  return Math.max(0, Math.min(100, (character.realm.cultivation / req) * 100));
}
