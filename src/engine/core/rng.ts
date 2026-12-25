import type { RngState } from '../types';

/** xmur3 string hash → 32-bit seed generator. No dependencies, JSON-safe output. */
function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return h >>> 0;
  };
}

/**
 * Deterministically derive a standalone sfc32 stream from a world seed and a
 * purpose key. Streams are stored as [uint32, uint32, uint32, uint32].
 */
export function createRng(seed: string, streamName: string): RngState {
  const h = xmur3(`${seed}::${streamName}`);
  return [h(), h(), h(), h()];
}

export function cloneRng(rng: RngState): RngState {
  return [rng[0], rng[1], rng[2], rng[3]];
}

/** Advance sfc32 and return one unsigned 32-bit integer. */
export function nextUint(rng: RngState): number {
  let a = rng[0] >>> 0;
  let b = rng[1] >>> 0;
  let c = rng[2] >>> 0;
  let d = rng[3] >>> 0;

  let t = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  t = (t + d) | 0;
  c = (c + t) | 0;

  rng[0] = a >>> 0;
  rng[1] = b >>> 0;
  rng[2] = c >>> 0;
  rng[3] = d >>> 0;
  return t >>> 0;
}

/** Float in [0, 1). */
export function nextFloat(rng: RngState): number {
  return nextUint(rng) / 4294967296;
}

/** Inclusive integer in [min, max]. */
export function nextInt(rng: RngState, min: number, max: number): number {
  if (max < min) return min;
  return min + Math.floor(nextFloat(rng) * (max - min + 1));
}

/** 1..100 roll used by all P1 checks and breakthrough results. */
export function roll100(rng: RngState): number {
  return 1 + Math.floor(nextFloat(rng) * 100);
}

/** True with percentage probability (0..100). */
export function chance(rng: RngState, percent: number): boolean {
  if (percent <= 0) return false;
  if (percent >= 100) return true;
  return roll100(rng) <= percent;
}

export function shuffle<T>(rng: RngState, input: readonly T[]): T[] {
  const list = [...input];
  for (let i = list.length - 1; i > 0; i--) {
    const j = nextInt(rng, 0, i);
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

export function weightedPick<T>(
  rng: RngState,
  items: readonly T[],
  weightOf: (item: T) => number,
): T | null {
  if (!items.length) return null;
  let total = 0;
  for (const item of items) total += Math.max(0, weightOf(item));
  if (!(total > 0)) return null;
  let roll = nextFloat(rng) * total;
  for (const item of items) {
    roll -= Math.max(0, weightOf(item));
    if (roll < 0) return item;
  }
  return items[items.length - 1];
}

/** FNV-1a 32-bit fallback (used only when Web Crypto is unavailable). */
export function fnv1a32(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}
