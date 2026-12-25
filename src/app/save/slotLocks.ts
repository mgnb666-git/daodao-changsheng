import { AUTO_SLOT_IDS } from './format';

export type WSetMode =
  | 'command'
  | 'explicitSave'
  | 'newGame'
  | 'loadSession'
  | 'importRestoreSession'
  | 'singleSlot';

export interface LockRequestOptions {
  mode: 'exclusive';
  signal: AbortSignal;
}

export interface LockProvider {
  readonly available: boolean;
  request<T>(
    key: string,
    options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T>;
}

export interface WLease {
  readonly ids: readonly string[];
  has(slotId: string): boolean;
}

export type LockErrorCode =
  | 'LOCK_ACQUIRE_FAILED'
  | 'SAVE_BUSY'
  | 'SAFE_READ_ONLY'
  | 'TARGET_NOT_IN_LEASE';

export class SlotLockError extends Error {
  readonly code: LockErrorCode;
  readonly slotId?: string;

  constructor(
    code: LockErrorCode,
    message: string,
    options?: { cause?: unknown; slotId?: string },
  ) {
    super(message, options);
    this.name = 'SlotLockError';
    this.code = code;
    this.slotId = options?.slotId;
  }
}

export const SLOT_LOCK_PREFIX = 'ddcs:save-slot:' as const;

export function slotLockKey(slotId: string): string {
  return `${SLOT_LOCK_PREFIX}${slotId}`;
}

export type BuildWForInput =
  | { mode: 'command'; activeSlotId: string; explicitTargets?: readonly string[] }
  | { mode: 'explicitSave'; activeSlotId: string; targetSlotId: string }
  | { mode: 'newGame' }
  | { mode: 'loadSession'; sourceSlotId: string }
  | { mode: 'importRestoreSession'; targetSlotId: string }
  | { mode: 'singleSlot'; slotId: string };

function normalizeSlotIds(slotIds: readonly string[]): string[] {
  const seen = new Set<string>();
  for (const slotId of slotIds) {
    if (typeof slotId !== 'string' || slotId.length === 0) {
      throw new TypeError('slotId must be a non-empty string');
    }
    seen.add(slotId);
  }
  return [...seen].sort();
}

/**
 * Build the exact W set for each operation mode. The result is deduplicated and
 * sorted by slotId (UTF-16 code-unit lexicographic order) before any lock is
 * requested; callers must not add locks after acquisition begins.
 */
export function buildWFor(input: BuildWForInput): string[] {
  switch (input.mode) {
    case 'command':
      return normalizeSlotIds([
        input.activeSlotId,
        ...AUTO_SLOT_IDS,
        ...(input.explicitTargets ?? []),
      ]);
    case 'explicitSave':
      return normalizeSlotIds([input.activeSlotId, input.targetSlotId, ...AUTO_SLOT_IDS]);
    case 'newGame':
      return normalizeSlotIds([...AUTO_SLOT_IDS]);
    case 'loadSession':
      return normalizeSlotIds([input.sourceSlotId, ...AUTO_SLOT_IDS]);
    case 'importRestoreSession':
      return normalizeSlotIds([input.targetSlotId, ...AUTO_SLOT_IDS]);
    case 'singleSlot':
      return normalizeSlotIds([input.slotId]);
  }
}

export interface WLeaseOptions {
  deadlineMs?: number;
  signal?: AbortSignal;
}

export type WLeaseOperation<T> = (lease: WLease, signal: AbortSignal) => Promise<T> | T;

function isAbortLike(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === 'object' &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * The only public multi-slot lease entry point. Locks are requested one by one
 * in sorted slotId order using one shared deadline/AbortController; every lock
 * is held until the operation settles (normal return or throw). The lease is
 * scoped to this operation: `lease.has` returns false after the operation settles.
 */
export async function withSlotWriteLocks<T>(
  locks: LockProvider,
  slotIds: readonly string[],
  operation: WLeaseOperation<T>,
  options: WLeaseOptions = {},
): Promise<T> {
  let available: boolean;
  try {
    available = locks.available;
  } catch (error) {
    throw new SlotLockError('SAFE_READ_ONLY', 'Web Locks 可用性查询失败，已降级为只读。', {
      cause: error,
    });
  }
  if (!available) {
    throw new SlotLockError('SAFE_READ_ONLY', '当前环境没有 Web Locks，已降级为只读。');
  }

  const ids = normalizeSlotIds(slotIds);
  if (ids.length === 0) {
    throw new TypeError('withSlotWriteLocks requires at least one slotId');
  }

  const callerSignal = options.signal;
  if (callerSignal?.aborted) {
    throw new SlotLockError('LOCK_ACQUIRE_FAILED', '调用方 AbortSignal 已中止。');
  }

  const controller = new AbortController();
  const deadlineMs = options.deadlineMs ?? 10_000;
  let timedOut = false;
  let callerAborted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let operating = false;

  const onCallerAbort = (): void => {
    callerAborted = true;
    if (!controller.signal.aborted) controller.abort();
  };
  callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  if (deadlineMs <= 0) {
    timedOut = true;
    controller.abort();
  } else {
    timer = setTimeout(() => {
      timedOut = true;
      if (!controller.signal.aborted) controller.abort();
    }, deadlineMs);
  }

  let leaseSignalReleased = false;
  const leaseIds = Object.freeze([...ids]);
  const lease: WLease = {
    ids: leaseIds,
    has(slotId: string): boolean {
      return !leaseSignalReleased && leaseIds.includes(slotId);
    },
  };

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const acquireAt = async (index: number): Promise<T> => {
    if (index >= ids.length) {
      clearTimer();
      operating = true;
      try {
        return await operation(lease, controller.signal);
      } finally {
        leaseSignalReleased = true;
      }
    }
    const slotId = ids[index] as string;
    return locks.request(slotLockKey(slotId), {
      mode: 'exclusive',
      signal: controller.signal,
    }, async () => {
      return acquireAt(index + 1);
    });
  };

  try {
    return await acquireAt(0);
  } catch (error) {
    if (operating) throw error;
    if (timedOut) {
      throw new SlotLockError('SAVE_BUSY', '等待存档槽位锁超时。', { cause: error });
    }
    if (callerAborted) {
      throw new SlotLockError('LOCK_ACQUIRE_FAILED', '等待存档槽位锁时调用方已中止。', {
        cause: error,
      });
    }
    if (error instanceof SlotLockError) throw error;
    throw new SlotLockError(
      'LOCK_ACQUIRE_FAILED',
      isAbortLike(error) ? '等待存档槽位锁时被中止。' : '获取存档槽位锁失败。',
      { cause: error },
    );
  } finally {
    clearTimer();
    callerSignal?.removeEventListener('abort', onCallerAbort);
    leaseSignalReleased = true;
  }
}

export async function withSlotWriteLock<T>(
  locks: LockProvider,
  slotId: string,
  operation: WLeaseOperation<T>,
  options: WLeaseOptions = {},
): Promise<T> {
  return withSlotWriteLocks(locks, [slotId], operation, options);
}

/** Assert that the current lease covers a target slot; otherwise TARGET_NOT_IN_LEASE. */
export function assertLeaseHas(lease: WLease, slotId: string): void {
  if (!lease.has(slotId)) {
    throw new SlotLockError(
      'TARGET_NOT_IN_LEASE',
      `TARGET_NOT_IN_LEASE: 槽位 ${slotId} 不在当前写入租约中。`,
      { slotId },
    );
  }
}

interface NavigatorLockManagerLike {
  request(
    name: string,
    options: { mode: 'exclusive'; signal?: AbortSignal },
    callback: (lock: unknown) => Promise<unknown> | unknown,
  ): Promise<unknown>;
}

/**
 * Real browser LockProvider backed by navigator.locks. Availability is captured
 * once; absence is SAFE_READ_ONLY (never emulated with localStorage/BC).
 */
export function createBrowserLockProvider(): LockProvider {
  let manager: NavigatorLockManagerLike | null = null;
  try {
    const candidate = (globalThis.navigator as { locks?: unknown } | undefined)?.locks;
    if (
      candidate !== null &&
      typeof candidate === 'object' &&
      typeof (candidate as { request?: unknown }).request === 'function'
    ) {
      manager = candidate as NavigatorLockManagerLike;
    }
  } catch {
    manager = null;
  }

  return {
    available: manager !== null,
    async request<T>(
      key: string,
      options: LockRequestOptions,
      fn: (lock: unknown) => Promise<T>,
    ): Promise<T> {
      if (!manager) {
        throw new SlotLockError('SAFE_READ_ONLY', '当前环境没有 Web Locks，已降级为只读。');
      }
      return (await manager.request(
        key,
        { mode: 'exclusive', signal: options.signal },
        async (lock) => fn(lock),
      )) as T;
    },
  };
}
