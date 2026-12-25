import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  SLOT_LOCK_PREFIX,
  SlotLockError,
  assertLeaseHas,
  buildWFor,
  createBrowserLockProvider,
  slotLockKey,
  withSlotWriteLock,
  withSlotWriteLocks,
  type LockProvider,
  type LockRequestOptions,
  type WLease,
} from '../../../src/app/save/slotLocks';

interface Waiter {
  settle: () => void;
  reject: (error: unknown) => void;
  cleanup: () => void;
}

class MockLockProvider implements LockProvider {
  available = true;
  requests: Array<{ key: string; options: LockRequestOptions }> = [];
  acquired: string[] = [];
  released: string[] = [];
  blocked = new Set<string>();
  failKeys = new Set<string>();
  private held = new Set<string>();
  private waiters = new Map<string, Waiter[]>();

  block(key: string): void {
    this.blocked.add(key);
  }

  unblock(key: string): void {
    this.blocked.delete(key);
    this.drain(key);
  }

  heldKeys(): string[] {
    return [...this.held].sort();
  }

  async request<T>(
    key: string,
    options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T> {
    this.requests.push({ key, options });
    if (!this.available) throw new Error('provider unavailable');
    await this.acquire(key, options.signal);
    this.acquired.push(key);
    try {
      return await fn({ name: key });
    } finally {
      this.held.delete(key);
      this.released.push(key);
      this.drain(key);
    }
  }

  private acquire(key: string, signal: AbortSignal): Promise<void> {
    if (signal.aborted) {
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    }
    if (this.failKeys.has(key)) {
      this.failKeys.delete(key);
      return Promise.reject(new Error(`synthetic acquire failure for ${key}`));
    }
    if (!this.blocked.has(key) && !this.held.has(key)) {
      this.held.add(key);
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        settle: () => {
          this.held.add(key);
          resolve();
        },
        reject,
        cleanup: () => undefined,
      };
      const onAbort = (): void => {
        const queue = this.waiters.get(key);
        if (queue) {
          const index = queue.indexOf(waiter);
          if (index >= 0) queue.splice(index, 1);
          if (queue.length === 0) this.waiters.delete(key);
        }
        waiter.cleanup();
        reject(new DOMException('Aborted', 'AbortError'));
      };
      waiter.cleanup = () => signal.removeEventListener('abort', onAbort);
      signal.addEventListener('abort', onAbort, { once: true });
      const queue = this.waiters.get(key) ?? [];
      queue.push(waiter);
      this.waiters.set(key, queue);
    });
  }

  private drain(key: string): void {
    if (this.blocked.has(key) || this.held.has(key)) return;
    const queue = this.waiters.get(key);
    if (!queue || queue.length === 0) return;
    const next = queue.shift();
    if (!next) return;
    if (queue.length === 0) this.waiters.delete(key);
    next.cleanup();
    next.settle();
  }
}

async function waitUntil(predicate: () => boolean, timeoutMs = 500): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('waitUntil timed out');
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

const autoKeys = ['auto_1', 'auto_2', 'auto_3'].map(slotLockKey);

describe('S3 Web Locks W-set and lease protocol', () => {
  it('builds exact sorted/unique W sets for every mode', () => {
    expect(buildWFor({ mode: 'command', activeSlotId: 'quick_1', explicitTargets: ['manual_2', 'auto_1', 'manual_2'] }))
      .toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_2', 'quick_1']);
    expect(buildWFor({ mode: 'command', activeSlotId: 'auto_2' }))
      .toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(buildWFor({ mode: 'explicitSave', activeSlotId: 'auto_2', targetSlotId: 'manual_1' }))
      .toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_1']);
    expect(buildWFor({ mode: 'newGame' })).toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(buildWFor({ mode: 'loadSession', sourceSlotId: 'manual_3' }))
      .toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_3']);
    expect(buildWFor({ mode: 'importRestoreSession', targetSlotId: 'auto_2' }))
      .toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(buildWFor({ mode: 'singleSlot', slotId: 'quick_1' })).toEqual(['quick_1']);
    expect(slotLockKey('auto_1')).toBe(`${SLOT_LOCK_PREFIX}auto_1`);
    expect(() => buildWFor({ mode: 'singleSlot', slotId: '' })).toThrow(TypeError);
  });

  it('requests sorted locks sequentially, holds all until operation settles, and scopes the lease', async () => {
    const provider = new MockLockProvider();
    provider.block(slotLockKey('auto_2'));
    let operationStarted = false;
    let capturedLease: WLease | undefined;
    let releaseGate!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });

    const promise = withSlotWriteLocks(
      provider,
      ['auto_3', 'auto_1', 'auto_2', 'auto_1'],
      async (lease) => {
        operationStarted = true;
        capturedLease = lease;
        await gate;
        return 'operation-result';
      },
    );

    await waitUntil(() => provider.requests.length === 2);
    expect(operationStarted).toBe(false);
    expect(provider.requests.map((request) => request.key)).toEqual(autoKeys.slice(0, 2));
    expect(provider.requests.every((request) => request.options.mode === 'exclusive')).toBe(true);
    expect(provider.requests.every((request) => request.options.signal instanceof AbortSignal)).toBe(true);

    provider.unblock(slotLockKey('auto_2'));
    await waitUntil(() => operationStarted);
    expect(provider.requests.map((request) => request.key)).toEqual(autoKeys);
    expect(provider.requests).toHaveLength(3);
    expect(capturedLease?.ids).toEqual(['auto_1', 'auto_2', 'auto_3']);
    expect(capturedLease?.has('auto_2')).toBe(true);
    expect(capturedLease?.has('manual_1')).toBe(false);
    expect(provider.heldKeys()).toEqual(autoKeys);

    releaseGate();
    await expect(promise).resolves.toBe('operation-result');
    expect(capturedLease?.has('auto_1')).toBe(false);
    expect(provider.heldKeys()).toEqual([]);
    expect(provider.released).toEqual([...autoKeys].reverse());
  });

  it('withSlotWriteLock uses a single sorted key and returns an operation error unchanged', async () => {
    const provider = new MockLockProvider();
    let observed: WLease | undefined;
    await expect(
      withSlotWriteLock(provider, 'auto_1', (lease) => {
        observed = lease;
        return Promise.resolve('single-ok');
      }),
    ).resolves.toBe('single-ok');
    expect(provider.requests.map((request) => request.key)).toEqual([slotLockKey('auto_1')]);
    expect(observed?.ids).toEqual(['auto_1']);
    expect(observed?.has('auto_1')).toBe(false);

    const boom = new Error('operation boom');
    await expect(
      withSlotWriteLocks(provider, ['auto_1'], () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(provider.heldKeys()).toEqual([]);
  });

  it('shares one deadline across acquisition, returns SAVE_BUSY, and releases partial locks', async () => {
    const provider = new MockLockProvider();
    provider.block(slotLockKey('auto_2'));
    const operation = vi.fn(async () => 'must-not-run');
    const started = Date.now();
    await expect(
      withSlotWriteLocks(provider, ['auto_1', 'auto_2', 'auto_3'], operation, {
        deadlineMs: 60,
      }),
    ).rejects.toSatisfy((error: unknown) => {
      return error instanceof SlotLockError && error.code === 'SAVE_BUSY';
    });
    const elapsed = Date.now() - started;
    expect(elapsed).toBeGreaterThanOrEqual(35);
    expect(elapsed).toBeLessThan(1000);
    expect(operation).not.toHaveBeenCalled();
    expect(provider.requests.map((request) => request.key)).toEqual(autoKeys.slice(0, 2));
    await waitUntil(() => provider.heldKeys().length === 0);
    expect(provider.released).toContain(slotLockKey('auto_1'));
    expect(provider.heldKeys()).toEqual([]);

    // No residual lock blocks a subsequent owner, and the deadline timer is gone.
    provider.unblock(slotLockKey('auto_2'));
    await expect(
      withSlotWriteLock(provider, 'auto_1', () => 'after-timeout'),
    ).resolves.toBe('after-timeout');
  });

  it('maps caller abort to LOCK_ACQUIRE_FAILED and never invokes the operation', async () => {
    const provider = new MockLockProvider();
    provider.block(slotLockKey('auto_2'));
    const controller = new AbortController();
    const operation = vi.fn(async () => 'must-not-run');
    const promise = withSlotWriteLocks(provider, ['auto_1', 'auto_2'], operation, {
      deadlineMs: 5000,
      signal: controller.signal,
    });
    await waitUntil(() => provider.requests.length === 2);
    controller.abort();
    await expect(promise).rejects.toSatisfy((error: unknown) => {
      return error instanceof SlotLockError && error.code === 'LOCK_ACQUIRE_FAILED';
    });
    expect(operation).not.toHaveBeenCalled();
    await waitUntil(() => provider.heldKeys().length === 0);
    expect(provider.heldKeys()).toEqual([]);

    const alreadyAborted = new AbortController();
    alreadyAborted.abort();
    const requestCount = provider.requests.length;
    await expect(
      withSlotWriteLocks(provider, ['auto_1'], operation, { signal: alreadyAborted.signal }),
    ).rejects.toSatisfy((error: unknown) => {
      return error instanceof SlotLockError && error.code === 'LOCK_ACQUIRE_FAILED';
    });
    expect(provider.requests).toHaveLength(requestCount);
    expect(operation).not.toHaveBeenCalled();
  });

  it('maps acquire request errors to LOCK_ACQUIRE_FAILED and releases previously acquired locks', async () => {
    const provider = new MockLockProvider();
    provider.failKeys.add(slotLockKey('auto_2'));
    const operation = vi.fn(async () => 'must-not-run');
    await expect(
      withSlotWriteLocks(provider, ['auto_1', 'auto_2', 'auto_3'], operation),
    ).rejects.toSatisfy((error: unknown) => {
      return error instanceof SlotLockError && error.code === 'LOCK_ACQUIRE_FAILED';
    });
    expect(operation).not.toHaveBeenCalled();
    expect(provider.requests.map((request) => request.key)).toEqual(autoKeys.slice(0, 2));
    await waitUntil(() => provider.heldKeys().length === 0);
    expect(provider.released).toContain(slotLockKey('auto_1'));
  });

  it('fails closed SAFE_READ_ONLY when the provider is unavailable and makes no request', async () => {
    const provider = new MockLockProvider();
    provider.available = false;
    const operation = vi.fn(async () => 'must-not-run');
    await expect(
      withSlotWriteLocks(provider, ['auto_1'], operation),
    ).rejects.toSatisfy((error: unknown) => {
      return error instanceof SlotLockError && error.code === 'SAFE_READ_ONLY';
    });
    expect(provider.requests).toEqual([]);
    expect(operation).not.toHaveBeenCalled();

    const browserProvider = createBrowserLockProvider();
    if (!browserProvider.available) {
      await expect(
        withSlotWriteLocks(browserProvider, ['auto_1'], operation),
      ).rejects.toSatisfy((error: unknown) => {
        return error instanceof SlotLockError && error.code === 'SAFE_READ_ONLY';
      });
    }
  });

  it('enforces lease membership with TARGET_NOT_IN_LEASE inside and after the scope', async () => {
    const provider = new MockLockProvider();
    let retained: WLease | undefined;
    await expect(
      withSlotWriteLocks(provider, ['auto_1'], (lease) => {
        retained = lease;
        assertLeaseHas(lease, 'auto_1');
        expect(() => assertLeaseHas(lease, 'manual_1')).toThrowError(
          expect.objectContaining({ code: 'TARGET_NOT_IN_LEASE' }),
        );
        return 'lease-ok';
      }),
    ).resolves.toBe('lease-ok');
    expect(retained?.has('auto_1')).toBe(false);
    let after: unknown;
    try {
      assertLeaseHas(retained as WLease, 'auto_1');
    } catch (error) {
      after = (error as { code?: unknown }).code;
    }
    expect(after).toBe('TARGET_NOT_IN_LEASE');
  });

  it('old P1 coordinator/session do not import or call the new lock module', () => {
    const files = [
      'src/app/save/coordinator.ts',
      'src/app/session.ts',
      'src/app/save/db.ts',
    ];
    for (const file of files) {
      const text = fs.readFileSync(path.resolve(process.cwd(), file), 'utf8');
      expect(text).not.toMatch(/slotLocks|withSlotWriteLock|createBrowserLockProvider|navigator\.locks/);
    }
  });
});

