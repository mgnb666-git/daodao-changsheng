import { AUTO_SLOT_IDS } from './format';
import {
  deriveRevisionFromRaw,
  revisionEquals,
  type AutoSlotId,
  type AutoSlotRevision,
} from './revision';

/** Complete in-memory baseline: all three auto slots are always present. */
export type AutoBaseline = Record<AutoSlotId, AutoSlotRevision>;

export type AutoTargetResult =
  | { ok: true; autoTargetSlotId: AutoSlotId }
  | { ok: false; code: 'AUTO_TARGET_UNAVAILABLE' };

export interface AutoBaselineComparison {
  equal: boolean;
  mismatchedSlotIds: AutoSlotId[];
  unreadableSlotIds: AutoSlotId[];
}

export function createAutoBaseline(
  revisions: Record<AutoSlotId, AutoSlotRevision>,
): AutoBaseline {
  const baseline = {} as AutoBaseline;
  for (const slotId of AUTO_SLOT_IDS) {
    const revision = revisions[slotId];
    if (!revision) {
      throw new Error(`Missing auto baseline revision for ${slotId}`);
    }
    baseline[slotId] = revision;
  }
  return baseline;
}

/**
 * Capture all three auto slots from already-read raw values.
 * `undefined` means genuinely absent; read failures are represented by callers
 * using createUnreadableRevision('read_error') plus createAutoBaseline.
 */
export async function captureAutoBaseline(
  rawBySlot: Partial<Record<AutoSlotId, unknown>>,
): Promise<AutoBaseline> {
  const revisions = {} as Record<AutoSlotId, AutoSlotRevision>;
  for (const slotId of AUTO_SLOT_IDS) {
    revisions[slotId] = await deriveRevisionFromRaw(rawBySlot[slotId], slotId);
  }
  return createAutoBaseline(revisions);
}

/**
 * Compare all three current revisions against the session's complete baseline.
 * Any unreadable entry makes the comparison fail-closed (equal=false).
 */
export function compareAutoBaseline(
  current: AutoBaseline,
  baseline: AutoBaseline,
): AutoBaselineComparison {
  const mismatchedSlotIds = AUTO_SLOT_IDS.filter(
    (slotId) => !revisionEquals(current[slotId], baseline[slotId]),
  );
  const unreadableSlotIds = AUTO_SLOT_IDS.filter(
    (slotId) =>
      current[slotId].state === 'unreadable' || baseline[slotId].state === 'unreadable',
  );
  return {
    equal: mismatchedSlotIds.length === 0,
    mismatchedSlotIds: [...mismatchedSlotIds],
    unreadableSlotIds: [...unreadableSlotIds],
  };
}

export function baselineEquals(current: AutoBaseline, baseline: AutoBaseline): boolean {
  return compareAutoBaseline(current, baseline).equal;
}

/**
 * Choose an auto target after the full baseline gate has passed.
 * Priority: absent slots (slotId ascending), otherwise the oldest valid slot
 * (updatedAt oldest, then slotId ascending). Never invalid or unreadable.
 */
export function selectAutoTarget(baseline: AutoBaseline): AutoTargetResult {
  const absentSlot = AUTO_SLOT_IDS.filter(
    (slotId) => baseline[slotId].state === 'absent',
  ).sort()[0];
  if (absentSlot) {
    return { ok: true, autoTargetSlotId: absentSlot };
  }

  const validSlots = AUTO_SLOT_IDS.filter(
    (slotId) => baseline[slotId].state === 'valid',
  )
    .map((slotId) => ({
      slotId,
      updatedAt: (baseline[slotId] as Extract<AutoSlotRevision, { state: 'valid' }>).token.updatedAt,
    }))
    .sort((left, right) => {
      if (left.updatedAt < right.updatedAt) return -1;
      if (left.updatedAt > right.updatedAt) return 1;
      if (left.slotId < right.slotId) return -1;
      if (left.slotId > right.slotId) return 1;
      return 0;
    });

  const oldest = validSlots[0];
  if (oldest) {
    return { ok: true, autoTargetSlotId: oldest.slotId };
  }
  return { ok: false, code: 'AUTO_TARGET_UNAVAILABLE' };
}
