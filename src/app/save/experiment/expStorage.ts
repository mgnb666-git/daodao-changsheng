import { EXP_DB_NAME } from './config';
import { canonicalJson, parseSaveText } from '../format';
import { isSafeJsonLike } from '../revision';
import type {
  ExperimentCleanupResult,
  ExperimentStorage,
  SaveStorage,
  T2Input,
  T2Result,
  T3ReadBackInput,
  T3ReadBackResult,
  T3RollbackInput,
  T3RollbackResult,
  T4FinalInput,
  T4Result,
} from '../saveStorage';

export const EXP_DB_VERSION = 1;
export const EXP_SAVE_STORE = 'saves';

export type ExperimentStorageErrorCode =
  | 'EXPERIMENT_INDEXEDDB_UNAVAILABLE'
  | 'INVALID_EXPERIMENT_STORAGE'
  | 'EXPERIMENT_DB_OPEN_FAILED'
  | 'EXPERIMENT_DB_READ_FAILED'
  | 'EXPERIMENT_DB_DELETE_FAILED';

export class ExperimentStorageError extends Error {
  readonly code: ExperimentStorageErrorCode;

  constructor(code: ExperimentStorageErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ExperimentStorageError';
    this.code = code;
  }
}

// Module-private trust registry: only createExperimentStorage() registers an
// instance. Neither this set nor a registration function is exported.
const trustedStorages = new WeakSet<object>();

function captureIndexedDB(): IDBFactory {
  let candidate: unknown;
  try {
    candidate = globalThis.indexedDB;
  } catch (error) {
    throw new ExperimentStorageError(
      'EXPERIMENT_INDEXEDDB_UNAVAILABLE',
      '实验 IndexedDB 不可用，实验存储 fail-closed。',
      { cause: error },
    );
  }

  const usable =
    candidate !== null &&
    (typeof candidate === 'object' || typeof candidate === 'function') &&
    typeof (candidate as { open?: unknown }).open === 'function' &&
    typeof (candidate as { deleteDatabase?: unknown }).deleteDatabase === 'function';
  if (!usable) {
    throw new ExperimentStorageError(
      'EXPERIMENT_INDEXEDDB_UNAVAILABLE',
      '实验 IndexedDB 不可用或接口不完整，实验存储 fail-closed。',
    );
  }
  return candidate as IDBFactory;
}

function openExperimentDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error: unknown): void => {
      if (settled) return;
      settled = true;
      reject(
        error instanceof ExperimentStorageError
          ? error
          : new ExperimentStorageError('EXPERIMENT_DB_OPEN_FAILED', '打开实验数据库失败。', {
              cause: error,
            }),
      );
    };
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(EXP_DB_NAME, EXP_DB_VERSION);
    } catch (error) {
      fail(error);
      return;
    }
    request.onupgradeneeded = () => {
      try {
        const db = request.result;
        if (!db.objectStoreNames.contains(EXP_SAVE_STORE)) {
          db.createObjectStore(EXP_SAVE_STORE, { keyPath: 'slotId' });
        }
      } catch (error) {
        fail(error);
      }
    };
    request.onsuccess = () => {
      if (settled) {
        try {
          request.result.close();
        } catch {
          // The open was already abandoned; nothing else to release safely.
        }
        return;
      }
      settled = true;
      resolve(request.result);
    };
    request.onerror = () => {
      fail(
        new ExperimentStorageError('EXPERIMENT_DB_OPEN_FAILED', '打开实验数据库失败。', {
          cause: request.error,
        }),
      );
    };
    request.onblocked = () => {
      fail(
        new ExperimentStorageError('EXPERIMENT_DB_OPEN_FAILED', '实验数据库被其他页面阻塞。', {
          cause: request.error,
        }),
      );
    };
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('实验数据库请求失败。'));
  });
}

async function readRawFrom(
  factory: IDBFactory,
  slotId: string,
): Promise<unknown | undefined> {
  let db: IDBDatabase;
  try {
    db = await openExperimentDatabase(factory);
  } catch (error) {
    if (error instanceof ExperimentStorageError) throw error;
    throw new ExperimentStorageError('EXPERIMENT_DB_READ_FAILED', '读取实验槽失败。', {
      cause: error,
    });
  }
  try {
    const tx = db.transaction(EXP_SAVE_STORE, 'readonly');
    const request = tx.objectStore(EXP_SAVE_STORE).get(slotId);
    // Strict raw semantics: only an actual undefined result means absent.
    return (await requestResult(request)) as unknown | undefined;
  } catch (error) {
    throw new ExperimentStorageError('EXPERIMENT_DB_READ_FAILED', '读取实验槽失败。', {
      cause: error,
    });
  } finally {
    try {
      db.close();
    } catch {
      // Closing a finished read transaction is best-effort; no write occurred.
    }
  }
}

async function cleanupWith(factory: IDBFactory): Promise<ExperimentCleanupResult> {
  await new Promise<void>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = factory.deleteDatabase(EXP_DB_NAME);
    } catch (error) {
      reject(
        new ExperimentStorageError('EXPERIMENT_DB_DELETE_FAILED', '清理实验数据库失败。', {
          cause: error,
        }),
      );
      return;
    }
    request.onsuccess = () => resolve();
    request.onerror = () =>
      reject(
        new ExperimentStorageError('EXPERIMENT_DB_DELETE_FAILED', '清理实验数据库失败。', {
          cause: request.error,
        }),
      );
    request.onblocked = () =>
      reject(
        new ExperimentStorageError('EXPERIMENT_DB_DELETE_FAILED', '清理实验数据库被阻塞。', {
          cause: request.error,
        }),
      );
  });
  return { ok: true, method: 'deleteDatabase', dbName: EXP_DB_NAME };
}

type T2FailureCode = 'WRITE_FAILED' | 'WRITE_ABORTED' | 'WRITE_ERROR';
type T2ConflictReason = 'present' | 'missing' | 'content_changed';

function errorName(error: unknown): string | undefined {
  if (error !== null && typeof error === 'object' && 'name' in error) {
    const name = (error as { name?: unknown }).name;
    if (typeof name === 'string') return name;
  }
  return undefined;
}

function t2Conflict(reason: T2ConflictReason): T2Result {
  return { ok: false, kind: 'conflict', code: 'SLOT_CHANGED', reason };
}

async function runT2CasWithFactory(factory: IDBFactory, input: T2Input): Promise<T2Result> {
  let db: IDBDatabase;
  try {
    db = await openExperimentDatabase(factory);
  } catch (error) {
    return { ok: false, kind: 'failed', code: 'WRITE_ERROR', error };
  }
  try {
    return await new Promise<T2Result>((resolve) => {
      let settled = false;
      const finish = (result: T2Result): void => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let tx: IDBTransaction;
      try {
        tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      } catch (error) {
        finish({ ok: false, kind: 'failed', code: 'WRITE_ERROR', error });
        return;
      }

      let conflictReason: T2ConflictReason | null = null;
      let failure: unknown;
      let failedCode: T2FailureCode | null = null;

      const aborted = (fallback: T2Result): void => {
        try {
          tx.abort();
        } catch {
          finish(fallback);
        }
      };
      const noteConflict = (reason: T2ConflictReason): void => {
        conflictReason = reason;
        aborted(t2Conflict(reason));
      };
      const noteFailure = (error: unknown, fallbackCode: T2FailureCode): void => {
        failure = error;
        const mapped: T2FailureCode =
          errorName(error) === 'AbortError' ? 'WRITE_ABORTED' : fallbackCode;
        failedCode = mapped;
        aborted({ ok: false, kind: 'failed', code: mapped, error });
      };
      const failed = (): T2Result => ({
        ok: false,
        kind: 'failed',
        code: failedCode ?? 'WRITE_FAILED',
        error: failure ?? tx.error ?? undefined,
      });

      tx.oncomplete = () => {
        if (conflictReason) {
          finish(t2Conflict(conflictReason));
          return;
        }
        if (failedCode) {
          finish(failed());
          return;
        }
        finish({ ok: true, kind: 'committed' });
      };
      tx.onabort = () => {
        if (conflictReason) {
          finish(t2Conflict(conflictReason));
          return;
        }
        if (failedCode) {
          finish(failed());
          return;
        }
        const txError = tx.error ?? failure;
        const code: T2FailureCode =
          errorName(txError) === 'AbortError' ? 'WRITE_ABORTED' : 'WRITE_FAILED';
        finish({ ok: false, kind: 'failed', code, error: txError ?? undefined });
      };
      tx.onerror = () => {
        if (failure === undefined) failure = tx.error ?? undefined;
      };

      let store: IDBObjectStore;
      let getRequest: IDBRequest;
      try {
        store = tx.objectStore(EXP_SAVE_STORE);
        getRequest = store.get(input.slotId);
      } catch (error) {
        noteFailure(error, 'WRITE_FAILED');
        return;
      }

      getRequest.onerror = () => {
        noteFailure(getRequest.error, 'WRITE_FAILED');
      };
      getRequest.onsuccess = () => {
        // Synchronous CAS callback: no await, no crypto, no microtask yield.
        try {
          const current = getRequest.result as unknown | undefined;
          if (input.expectation.mode === 'expectedAbsent') {
            if (current !== undefined) {
              noteConflict('present');
              return;
            }
            const addRequest = store.add(input.nextEnvelope);
            addRequest.onerror = () => {
              const error = addRequest.error;
              if (errorName(error) === 'ConstraintError') {
                conflictReason = 'present';
                aborted(t2Conflict('present'));
                return;
              }
              noteFailure(error, 'WRITE_FAILED');
            };
            return;
          }

          if (current === undefined) {
            noteConflict('missing');
            return;
          }
          let currentCanonical: string;
          try {
            currentCanonical = canonicalJson(current);
          } catch {
            noteConflict('content_changed');
            return;
          }
          if (currentCanonical !== input.expectation.snapshotCanonical) {
            noteConflict('content_changed');
            return;
          }
          const putRequest = store.put(input.nextEnvelope);
          putRequest.onerror = () => {
            noteFailure(putRequest.error, 'WRITE_FAILED');
          };
        } catch (error) {
          if (
            input.expectation.mode === 'expectedAbsent' &&
            errorName(error) === 'ConstraintError'
          ) {
            conflictReason = 'present';
            aborted(t2Conflict('present'));
            return;
          }
          noteFailure(error, 'WRITE_FAILED');
        }
      };
    });
  } finally {
    try {
      db.close();
    } catch {
      // Transaction has already settled; closing is best-effort.
    }
  }
}

async function runT3ReadBackWithFactory(
  factory: IDBFactory,
  input: T3ReadBackInput,
): Promise<T3ReadBackResult> {
  let raw: unknown | undefined;
  try {
    raw = await readRawFrom(factory, input.slotId);
  } catch {
    return { kind: 'foreign_invalid' };
  }
  if (raw === undefined) return { kind: 'missing' };
  if (!isSafeJsonLike(raw)) return { kind: 'foreign_invalid' };
  let canonical: string;
  try {
    canonical = canonicalJson(raw);
  } catch {
    return { kind: 'foreign_invalid' };
  }
  const equalsNext = canonical === input.expectedNextCanonical;
  let valid = false;
  try {
    valid = (await parseSaveText(canonical)).ok;
  } catch {
    valid = false;
  }
  if (valid && equalsNext) return { kind: 'valid_next' };
  if (valid) return { kind: 'different_valid' };
  if (equalsNext) return { kind: 'damaged_next' };
  return { kind: 'foreign_invalid' };
}

type RollbackTxOutcome =
  | { kind: 'committed' }
  | { kind: 'conflict' }
  | { kind: 'failed'; code: 'WRITE_FAILED' | 'WRITE_ABORTED'; error?: unknown };

async function runT3RollbackWithFactory(
  factory: IDBFactory,
  input: T3RollbackInput,
): Promise<T3RollbackResult> {
  let db: IDBDatabase;
  try {
    db = await openExperimentDatabase(factory);
  } catch (error) {
    return { ok: false, kind: 'failed', code: 'WRITE_FAILED', error };
  }
  try {
    const outcome = await new Promise<RollbackTxOutcome>((resolve) => {
      let settled = false;
      const finish = (result: RollbackTxOutcome): void => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      let tx: IDBTransaction;
      try {
        tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      } catch (error) {
        finish({ kind: 'failed', code: 'WRITE_FAILED', error });
        return;
      }

      let conflict = false;
      let failure: unknown;
      let failedCode: 'WRITE_FAILED' | 'WRITE_ABORTED' | null = null;
      const aborted = (fallback: RollbackTxOutcome): void => {
        try {
          tx.abort();
        } catch {
          finish(fallback);
        }
      };
      const noteConflict = (): void => {
        conflict = true;
        aborted({ kind: 'conflict' });
      };
      const noteFailure = (error: unknown): void => {
        failure = error;
        failedCode = errorName(error) === 'AbortError' ? 'WRITE_ABORTED' : 'WRITE_FAILED';
        aborted({ kind: 'failed', code: failedCode, error });
      };

      tx.oncomplete = () => {
        if (conflict) {
          finish({ kind: 'conflict' });
          return;
        }
        if (failedCode) {
          finish({ kind: 'failed', code: failedCode, error: failure });
          return;
        }
        finish({ kind: 'committed' });
      };
      tx.onabort = () => {
        if (conflict) {
          finish({ kind: 'conflict' });
          return;
        }
        if (failedCode) {
          finish({ kind: 'failed', code: failedCode, error: failure });
          return;
        }
        const txError = tx.error ?? failure;
        const code = errorName(txError) === 'AbortError' ? 'WRITE_ABORTED' : 'WRITE_FAILED';
        finish({ kind: 'failed', code, error: txError ?? undefined });
      };
      tx.onerror = () => {
        if (failure === undefined) failure = tx.error ?? undefined;
      };

      let store: IDBObjectStore;
      let getRequest: IDBRequest;
      try {
        store = tx.objectStore(EXP_SAVE_STORE);
        getRequest = store.get(input.slotId);
      } catch (error) {
        noteFailure(error);
        return;
      }
      getRequest.onerror = () => noteFailure(getRequest.error);
      getRequest.onsuccess = () => {
        // Synchronous confirmation: only restore/delete when current still equals next.
        try {
          const current = getRequest.result as unknown | undefined;
          if (current === undefined) {
            noteConflict();
            return;
          }
          let currentCanonical: string;
          try {
            currentCanonical = canonicalJson(current);
          } catch {
            noteConflict();
            return;
          }
          if (currentCanonical !== input.expectedNextCanonical) {
            noteConflict();
            return;
          }
          if (input.originalEnvelope === null) {
            const deleteRequest = store.delete(input.slotId);
            deleteRequest.onerror = () => noteFailure(deleteRequest.error);
          } else {
            const putRequest = store.put(input.originalEnvelope);
            putRequest.onerror = () => noteFailure(putRequest.error);
          }
        } catch (error) {
          noteFailure(error);
        }
      };
    });

    if (outcome.kind === 'conflict') {
      return {
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED_AFTER_WRITE',
        reason: 'changed_during_rollback',
      };
    }
    if (outcome.kind === 'failed') {
      return { ok: false, kind: 'failed', code: outcome.code, error: outcome.error };
    }

    let afterRaw: unknown | undefined;
    try {
      afterRaw = await readRawFrom(factory, input.slotId);
    } catch (error) {
      return { ok: false, kind: 'failed', code: 'VERIFY_FAILED', error };
    }
    if (input.originalEnvelope === null) {
      if (afterRaw === undefined) return { ok: true, action: 'deleted' };
      return {
        ok: false,
        kind: 'failed',
        code: 'VERIFY_FAILED',
        error: new Error('回滚后槽未清空。'),
      };
    }
    if (afterRaw === undefined || !isSafeJsonLike(afterRaw)) {
      return {
        ok: false,
        kind: 'failed',
        code: 'VERIFY_FAILED',
        error: new Error('回滚后原档缺失或不可安全读取。'),
      };
    }
    let afterCanonical: string;
    let originalCanonical: string;
    try {
      afterCanonical = canonicalJson(afterRaw);
      originalCanonical = canonicalJson(input.originalEnvelope);
    } catch (error) {
      return { ok: false, kind: 'failed', code: 'VERIFY_FAILED', error };
    }
    if (afterCanonical !== originalCanonical) {
      return {
        ok: false,
        kind: 'failed',
        code: 'VERIFY_FAILED',
        error: new Error('回滚后原档 canonical 不一致。'),
      };
    }
    let valid = false;
    try {
      valid = (await parseSaveText(afterCanonical)).ok;
    } catch {
      valid = false;
    }
    if (!valid) {
      return {
        ok: false,
        kind: 'failed',
        code: 'VERIFY_FAILED',
        error: new Error('回滚后原档校验失败。'),
      };
    }
    return { ok: true, action: 'restored' };
  } finally {
    try {
      db.close();
    } catch {
      // Transaction has already settled; closing is best-effort.
    }
  }
}

async function runT4FinalReadWithFactory(
  factory: IDBFactory,
  input: T4FinalInput,
): Promise<T4Result> {
  let raw: unknown | undefined;
  try {
    raw = await readRawFrom(factory, input.slotId);
  } catch {
    return {
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED_AFTER_WRITE',
      reason: 'unreadable',
    };
  }
  if (raw === undefined) {
    return {
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED_AFTER_WRITE',
      reason: 'missing',
    };
  }
  if (!isSafeJsonLike(raw)) {
    return {
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED_AFTER_WRITE',
      reason: 'unreadable',
    };
  }
  let canonical: string;
  try {
    canonical = canonicalJson(raw);
  } catch {
    return {
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED_AFTER_WRITE',
      reason: 'unreadable',
    };
  }
  if (canonical !== input.expectedCanonical) {
    return {
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED_AFTER_WRITE',
      reason: 'content_changed',
    };
  }
  return { ok: true, finalRaw: raw };
}

/**
 * Production experiment-storage entry point. No parameters: the IndexedDB
 * factory is captured exactly once at creation; all later operations use only
 * this captured reference and the fixed EXP_DB_NAME.
 */
export function createExperimentStorage(): ExperimentStorage {
  const factory = captureIndexedDB();
  const storage: SaveStorage = {
    dbName: EXP_DB_NAME,
    readRaw(slotId: string): Promise<unknown | undefined> {
      return readRawFrom(factory, slotId);
    },
    runT2Cas(input: T2Input): Promise<T2Result> {
      return runT2CasWithFactory(factory, input);
    },
    runT3ReadBack(input: T3ReadBackInput): Promise<T3ReadBackResult> {
      return runT3ReadBackWithFactory(factory, input);
    },
    runT3RollbackIfCurrent(input: T3RollbackInput): Promise<T3RollbackResult> {
      return runT3RollbackWithFactory(factory, input);
    },
    runT4FinalRead(input: T4FinalInput): Promise<T4Result> {
      return runT4FinalReadWithFactory(factory, input);
    },
    cleanupExperimentStorage(): Promise<ExperimentCleanupResult> {
      return cleanupWith(factory);
    },
  };
  trustedStorages.add(storage);
  return storage as unknown as ExperimentStorage;
}

/** Runtime trust check; only factory-registered instances pass. */
export function assertExperimentStorage(value: unknown): asserts value is ExperimentStorage {
  if (
    value === null ||
    (typeof value !== 'object' && typeof value !== 'function') ||
    !trustedStorages.has(value)
  ) {
    throw new ExperimentStorageError(
      'INVALID_EXPERIMENT_STORAGE',
      'INVALID_EXPERIMENT_STORAGE: 只接受 createExperimentStorage() 创建的实验存储。',
    );
  }
}
