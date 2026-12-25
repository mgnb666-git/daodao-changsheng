import { AUTO_SLOT_IDS, type SaveEnvelope } from './format';
import { createAutoBaseline, type AutoBaseline } from './autoBaseline';
import {
  createUnreadableRevision,
  deriveRevisionFromRaw,
  type AutoSlotId,
  type AutoSlotRevision,
} from './revision';
import type { EXP_DB_NAME } from './experiment/config';

export type SlotExpectation =
  | { mode: 'expectedAbsent' }
  | {
      mode: 'expectedExisting';
      snapshotCanonical: string;
      snapshotRawEnvelope: SaveEnvelope;
    };

export type T2Result =
  | { ok: true; kind: 'committed' }
  | {
      ok: false;
      kind: 'conflict';
      code: 'SLOT_CHANGED';
      reason: 'present' | 'missing' | 'content_changed';
    }
  | {
      ok: false;
      kind: 'failed';
      code: 'WRITE_FAILED' | 'WRITE_ABORTED' | 'WRITE_ERROR';
      error?: unknown;
    };

export interface T2Input {
  slotId: string;
  expectation: SlotExpectation;
  nextEnvelope: SaveEnvelope;
}

export type T3ReadBackResult =
  | { kind: 'valid_next' }
  | { kind: 'different_valid' }
  | { kind: 'foreign_invalid' }
  | { kind: 'damaged_next' }
  | { kind: 'missing' };

export type T3ReadBackInput = {
  slotId: string;
  expectedNextCanonical: string;
};

export type T3RollbackResult =
  | { ok: true; action: 'restored' | 'deleted' }
  | {
      ok: false;
      kind: 'conflict';
      code: 'SLOT_CHANGED_AFTER_WRITE';
      reason: 'changed_during_rollback';
    }
  | {
      ok: false;
      kind: 'failed';
      code: 'WRITE_FAILED' | 'WRITE_ABORTED' | 'VERIFY_FAILED';
      error?: unknown;
    };

export type T3RollbackInput = {
  slotId: string;
  expectedNextCanonical: string;
  originalEnvelope: SaveEnvelope | null;
};

export type T4Result =
  | { ok: true; finalRaw: unknown }
  | {
      ok: false;
      kind: 'conflict';
      code: 'SLOT_CHANGED_AFTER_WRITE';
      reason: 'missing' | 'content_changed' | 'unreadable';
    };

export type T4FinalInput = {
  slotId: string;
  expectedCanonical: string;
};

export type ExperimentCleanupResult =
  | { ok: true; method: 'deleteDatabase'; dbName: typeof EXP_DB_NAME }
  | { ok: true; method: 'none'; reason: string };

export interface SaveStorage {
  readonly dbName: typeof EXP_DB_NAME;
  readRaw(slotId: string): Promise<unknown | undefined>;
  runT2Cas(input: T2Input): Promise<T2Result>;
  runT3ReadBack(input: T3ReadBackInput): Promise<T3ReadBackResult>;
  runT3RollbackIfCurrent(input: T3RollbackInput): Promise<T3RollbackResult>;
  runT4FinalRead(input: T4FinalInput): Promise<T4Result>;
  cleanupExperimentStorage(): Promise<ExperimentCleanupResult>;
}

// Compile-time brand only; runtime trust is maintained by the module-private
// WeakSet in expStorage.ts. The symbol is intentionally not exported.
declare const experimentStorageBrand: unique symbol;

export interface ExperimentStorage extends SaveStorage {
  readonly [experimentStorageBrand]: true;
}

/**
 * Read all three auto slots from a storage adapter and build a complete
 * baseline. A rejected readRaw is represented as unreadable/read_error, never
 * as absent; raw undefined remains absent via deriveRevisionFromRaw.
 * This helper performs read-only storage access; it never writes or seals.
 */
export async function captureAutoBaselineFromStorage(
  storage: Pick<SaveStorage, 'readRaw'>,
): Promise<AutoBaseline> {
  const revisions = {} as Record<AutoSlotId, AutoSlotRevision>;
  for (const slotId of AUTO_SLOT_IDS) {
    let raw: unknown | undefined;
    try {
      raw = await storage.readRaw(slotId);
    } catch {
      revisions[slotId] = createUnreadableRevision('read_error');
      continue;
    }
    revisions[slotId] = await deriveRevisionFromRaw(raw, slotId);
  }
  return createAutoBaseline(revisions);
}
