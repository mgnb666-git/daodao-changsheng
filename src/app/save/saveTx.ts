import { canonicalJson, type SaveEnvelope } from './format';
import { assertExperimentStorage } from './experiment/expStorage';
import type {
  ExperimentStorage,
  SlotExpectation,
  T2Input,
  T2Result,
  T3ReadBackInput,
  T3ReadBackResult,
  T3RollbackInput,
  T3RollbackResult,
  T4FinalInput,
  T4Result,
} from './saveStorage';

export interface SaveTxHooks {
  beforeT2?(ctx: { slotId: string; expectation: SlotExpectation }): Promise<void> | void;
  afterT2Commit?(ctx: { slotId: string }): Promise<void> | void;
  afterT3ReadBack?(ctx: { slotId: string; result: T3ReadBackResult }): Promise<void> | void;
  beforeT4FinalRead?(ctx: { slotId: string }): Promise<void> | void;
  afterT4FinalRead?(ctx: { slotId: string; result: T4Result }): Promise<void> | void;
}

export interface SaveTxInput extends T2Input {
  /** Original envelope for T3 rollback; defaults to the existing snapshot or null. */
  originalEnvelope?: SaveEnvelope | null;
}

export type SaveTxResult =
  | { ok: true; stage: 'T4'; finalRaw: unknown }
  | { ok: false; stage: 'T2'; result: Exclude<T2Result, { ok: true }> }
  | { ok: false; stage: 'T3'; readBack: T3ReadBackResult; rollback?: T3RollbackResult }
  | {
      ok: false;
      stage: 'T4';
      readBack: T3ReadBackResult;
      result: Exclude<T4Result, { ok: true }>;
    };

/** Convenience wrapper; always calls the branded storage's runT2Cas. */
export async function runT2Cas(
  storage: ExperimentStorage,
  input: T2Input,
): Promise<T2Result> {
  assertExperimentStorage(storage);
  return storage.runT2Cas(input);
}

/** Convenience wrapper; always calls the branded storage's runT3ReadBack. */
export async function runT3ReadBack(
  storage: ExperimentStorage,
  input: T3ReadBackInput,
): Promise<T3ReadBackResult> {
  assertExperimentStorage(storage);
  return storage.runT3ReadBack(input);
}

/** Convenience wrapper; always calls the branded storage's runT3RollbackIfCurrent. */
export async function runT3RollbackIfCurrent(
  storage: ExperimentStorage,
  input: T3RollbackInput,
): Promise<T3RollbackResult> {
  assertExperimentStorage(storage);
  return storage.runT3RollbackIfCurrent(input);
}

/** Convenience wrapper; always calls the branded storage's runT4FinalRead. */
export async function runT4FinalRead(
  storage: ExperimentStorage,
  input: T4FinalInput,
): Promise<T4Result> {
  assertExperimentStorage(storage);
  return storage.runT4FinalRead(input);
}

/**
 * Full write transaction sequence T2 → T3 readback → optional T3 rollback → T4.
 * Hooks run only at await boundaries outside the T2 transaction. This function
 * never updates in-memory session state; only a T4 success returns finalRaw for
 * the caller/coordinator to commit after this function resolves.
 */
export async function runSaveTx(
  storage: ExperimentStorage,
  input: SaveTxInput,
  hooks?: SaveTxHooks,
): Promise<SaveTxResult> {
  assertExperimentStorage(storage);
  const { slotId, expectation, nextEnvelope } = input;
  const originalEnvelope =
    input.originalEnvelope !== undefined
      ? input.originalEnvelope
      : expectation.mode === 'expectedExisting'
        ? expectation.snapshotRawEnvelope
        : null;
  const expectedNextCanonical = canonicalJson(nextEnvelope);

  await hooks?.beforeT2?.({ slotId, expectation });
  const t2 = await runT2Cas(storage, { slotId, expectation, nextEnvelope });
  if (!t2.ok) return { ok: false, stage: 'T2', result: t2 };

  await hooks?.afterT2Commit?.({ slotId });
  const readBack = await runT3ReadBack(storage, { slotId, expectedNextCanonical });
  await hooks?.afterT3ReadBack?.({ slotId, result: readBack });

  if (readBack.kind === 'damaged_next') {
    const rollback = await runT3RollbackIfCurrent(storage, {
      slotId,
      expectedNextCanonical,
      originalEnvelope,
    });
    return { ok: false, stage: 'T3', readBack, rollback };
  }
  if (readBack.kind !== 'valid_next') {
    return { ok: false, stage: 'T3', readBack };
  }

  await hooks?.beforeT4FinalRead?.({ slotId });
  const t4 = await runT4FinalRead(storage, {
    slotId,
    expectedCanonical: expectedNextCanonical,
  });
  await hooks?.afterT4FinalRead?.({ slotId, result: t4 });
  if (!t4.ok) return { ok: false, stage: 'T4', readBack, result: t4 };

  return { ok: true, stage: 'T4', finalRaw: t4.finalRaw };
}
