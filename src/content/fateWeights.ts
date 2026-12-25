import type { OriginId, RootTypeId } from '../engine/types';

/**
 * Mild root-type weight modifiers per origin (P0 §3.2).
 * Missing keys default to 1. A value of 0 excludes that root from standard fate cards.
 */
export const ORIGIN_ROOT_WEIGHT_MODIFIERS: Partial<
  Record<OriginId, Partial<Record<RootTypeId, number>>>
> = {
  cultivation_clan: {
    single: 1.35,
    double: 1.15,
    heaven: 1.35,
    variant: 1.25,
    chaos: 1.3,
    none: 0.35,
  },
  fallen_clan: {
    double: 1.15,
    three: 1.15,
    single: 1.2,
    heaven: 1.2,
    none: 0.6,
  },
  sect_disciple: {
    single: 1.3,
    double: 1.2,
    heaven: 1.35,
    variant: 1.15,
    none: 0,
  },
  demonic_orphan: {
    variant: 2.0,
    chaos: 1.2,
    none: 0,
  },
  reincarnated: {
    single: 1.2,
    heaven: 1.4,
    chaos: 1.2,
    none: 0,
  },
  child_of_fate: {
    single: 1.25,
    heaven: 2.0,
    variant: 1.5,
    chaos: 2.0,
    none: 0.5,
  },
};

export function rootWeightForOrigin(originId: OriginId, rootTypeId: RootTypeId, baseWeight: number): number {
  const multiplier = ORIGIN_ROOT_WEIGHT_MODIFIERS[originId]?.[rootTypeId] ?? 1;
  return baseWeight * multiplier;
}
