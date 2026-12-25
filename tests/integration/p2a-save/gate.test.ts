import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../../../src/engine';
import {
  createSaveCoordinator,
  type CommandDriver,
  type SaveCoordinator,
  type SaveNotifier,
} from '../../../src/app/save/saveCoordinator';
import { EXP_DB_VERSION, EXP_SAVE_STORE } from '../../../src/app/save/experiment/expStorage';
import { EXP_DB_NAME } from '../../../src/app/save/experiment/config';
import { canonicalJson, sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import {
  captureAutoBaselineFromStorage,
  type ExperimentStorage,
} from '../../../src/app/save/saveStorage';
import { deriveRevisionFromRaw } from '../../../src/app/save/revision';
import type { LockProvider, LockRequestOptions } from '../../../src/app/save/slotLocks';
import { withTestExperimentStorage } from '../../helpers/p2aSaveHarness';
import { baselineInput, makeWorld } from '../../unit/helpers';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');
const dummyCommand = { type: 's5-noop' } as unknown as Command;

function readFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeEnvelope(
  slotId: string,
  slotKind: 'auto' | 'manual' | 'quick',
  tag: string,
  overrides: Partial<SaveEnvelope> = {},
): Promise<SaveEnvelope> {
  const fixture = readFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind,
    saveId: `sv_s5_${tag}`,
    ...overrides,
  });
}

async function openTestDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(EXP_DB_NAME, EXP_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EXP_SAVE_STORE)) {
        db.createObjectStore(EXP_SAVE_STORE, { keyPath: 'slotId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('open failed'));
    request.onblocked = () => reject(new Error('open blocked'));
  });
}

async function putRaw(factory: IDBFactory, raw: unknown): Promise<void> {
  const db = await openTestDb(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      tx.objectStore(EXP_SAVE_STORE).put(raw);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('put failed'));
      tx.onabort = () => reject(tx.error ?? new Error('put aborted'));
    });
  } finally {
    db.close();
  }
}

async function deleteRaw(factory: IDBFactory, slotId: string): Promise<void> {
  const db = await openTestDb(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      tx.objectStore(EXP_SAVE_STORE).delete(slotId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('delete failed'));
      tx.onabort = () => reject(tx.error ?? new Error('delete aborted'));
    });
  } finally {
    db.close();
  }
}

class SimpleLocks implements LockProvider {
  available = true;
  requests: string[] = [];
  blockNext = false;
  failNext = false;

  async request<T>(
    key: string,
    options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T> {
    this.requests.push(key);
    if (this.failNext) {
      this.failNext = false;
      throw new Error('synthetic lock failure');
    }
    if (this.blockNext) {
      this.blockNext = false;
      await new Promise<void>((_resolve, reject) => {
        const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
        if (options.signal.aborted) {
          onAbort();
          return;
        }
        options.signal.addEventListener('abort', onAbort, { once: true });
      });
    }
    return await fn({});
  }
}

class QueueLocks implements LockProvider {
  available = true;
  requests: string[] = [];
  private tails = new Map<string, Promise<void>>();

  async request<T>(
    key: string,
    options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T> {
    this.requests.push(key);
    if (options.signal.aborted) throw new DOMException('Aborted', 'AbortError');
    const previous = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const mine = new Promise<void>((resolve) => {
      release = resolve;
    });
    this.tails.set(key, previous.then(() => mine));
    await previous;
    try {
      return await fn({});
    } finally {
      release();
    }
  }
}

function tickDriver(count = 1): CommandDriver {
  return {
    async run({ initialDraft, checkpoint }) {
      for (let index = 0; index < count; index += 1) {
        initialDraft.clock.absoluteDay += 1;
        await checkpoint(initialDraft, index);
      }
      return { ok: true };
    },
  };
}

function runtimeState(coordinator: SaveCoordinator): Record<string, unknown> | null {
  const runtime = coordinator.getRuntime();
  if (!runtime) return null;
  return JSON.parse(JSON.stringify(runtime)) as Record<string, unknown>;
}

function withoutStale(state: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!state) return null;
  const copy = { ...state };
  delete copy.sessionStale;
  return copy;
}

async function rawFor(
  storage: ExperimentStorage,
  slotId: string,
): Promise<unknown | undefined> {
  return storage.readRaw(slotId);
}

describe('S5 SaveCoordinator — gate, baseline, stale, AUTO, ABA, explicit save', () => {
  it('loadSession reads all three auto slots and establishes a complete writable baseline', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const locks = new SimpleLocks();
      const coordinator = createSaveCoordinator({ storage, locks });
      const manual = await makeEnvelope('manual_1', 'manual', 'manual');
      const auto1 = await makeEnvelope('auto_1', 'auto', 'auto1');
      const auto2 = await makeEnvelope('auto_2', 'auto', 'auto2');
      await putRaw(capturedIndexedDB, manual);
      await putRaw(capturedIndexedDB, auto1);
      await putRaw(capturedIndexedDB, auto2);

      const loaded = await coordinator.loadSession('manual_1');
      expect(loaded).toMatchObject({ ok: true, status: 'loaded', stale: false });
      const runtime = coordinator.getRuntime();
      expect(runtime?.activeSlotId).toBe('manual_1');
      expect(runtime?.loadedRevision.saveId).toBe(manual.saveId);
      expect(runtime?.loadedRevision.canonicalEnvelope).toBe(canonicalJson(manual));
      expect(runtime?.sessionStale).toBe(false);
      expect(Object.keys(runtime?.autoBaseline ?? {}).sort()).toEqual(['auto_1', 'auto_2', 'auto_3']);
      expect(runtime?.autoBaseline.auto_1.state).toBe('valid');
      expect(runtime?.autoBaseline.auto_2.state).toBe('valid');
      expect(runtime?.autoBaseline.auto_3.state).toBe('absent');

      const expectedBaseline = await captureAutoBaselineFromStorage(storage);
      expect(runtime?.autoBaseline).toEqual(expectedBaseline);
      expect(locks.requests.map((key) => key.replace('ddcs:save-slot:', ''))).toEqual([
        'auto_1',
        'auto_2',
        'auto_3',
        'manual_1',
      ]);

      const missing = await coordinator.loadSession('manual_9');
      expect(missing).toEqual({
        ok: false,
        code: 'SOURCE_UNAVAILABLE',
        message: '来源槽不存在。',
      });
      expect(coordinator.getRuntime()?.loadedRevision.saveId).toBe(manual.saveId);
    });
  });

  it('A: external change to a non-target auto slot triggers sticky SESSION_STALE and full atomicity; full reload recovers', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const locks = new SimpleLocks();
      const coordinator = createSaveCoordinator({ storage, locks });
      const manual = await makeEnvelope('manual_1', 'manual', 'manual');
      const a1 = await makeEnvelope('auto_1', 'auto', 'a1', { updatedAt: '2026-01-01T00:00:00.000Z' });
      const a2 = await makeEnvelope('auto_2', 'auto', 'a2', { updatedAt: '2026-01-02T00:00:00.000Z' });
      const a3 = await makeEnvelope('auto_3', 'auto', 'a3', { updatedAt: '2026-01-03T00:00:00.000Z' });
      const replacement = await makeEnvelope('auto_3', 'auto', 'a3-new', { updatedAt: '2026-01-04T00:00:00.000Z' });
      await putRaw(capturedIndexedDB, manual);
      await putRaw(capturedIndexedDB, a1);
      await putRaw(capturedIndexedDB, a2);
      await putRaw(capturedIndexedDB, a3);
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = runtimeState(coordinator);
      const driver = tickDriver(1);
      const driverSpy = vi.spyOn(driver, 'run');

      // External change to auto_3 (not the oldest/current target auto_1).
      await putRaw(capturedIndexedDB, replacement);
      const stale = await coordinator.runCommand(dummyCommand, driver);
      expect(stale).toEqual({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
        checkpoints: 0,
      });
      expect(driverSpy).not.toHaveBeenCalled();
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);
      expect(await rawFor(storage, 'auto_1')).toEqual(a1);
      expect(await rawFor(storage, 'auto_2')).toEqual(a2);
      expect(await rawFor(storage, 'auto_3')).toEqual(replacement);

      // Sticky: restoring the old raw does not clear the stale session.
      await putRaw(capturedIndexedDB, a3);
      const stillStale = await coordinator.runCommand(dummyCommand, driver);
      expect(stillStale).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
      expect(driverSpy).not.toHaveBeenCalled();
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);

      // Full reload rebuilds the baseline and clears stale.
      const reloaded = await coordinator.loadSession('manual_1');
      expect(reloaded).toMatchObject({ ok: true, status: 'loaded', stale: false });
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      const after = await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(after).toEqual({ ok: true, status: 'completed', checkpoints: 0 });
    });
  });

  it('active fence runs before auto gate: valid change/missing/invalid/corrupt active values fail closed and are atomic', async () => {
    const variants = ['valid_changed', 'missing', 'invalid', 'unsafe'] as const;
    for (const variant of variants) {
      await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
        const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
        const manual = await makeEnvelope('manual_1', 'manual', 'manual');
        await putRaw(capturedIndexedDB, manual);
        expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
        const before = runtimeState(coordinator);
        // Also change an auto slot; active fence must win over auto_mismatch.
        await putRaw(capturedIndexedDB, await makeEnvelope('auto_1', 'auto', 'a1-changed'));
        if (variant === 'valid_changed') {
          await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual-changed'));
        } else if (variant === 'missing') {
          await deleteRaw(capturedIndexedDB, 'manual_1');
        } else if (variant === 'invalid') {
          await putRaw(capturedIndexedDB, { slotId: 'manual_1', broken: true });
        } else {
          await putRaw(capturedIndexedDB, { slotId: 'manual_1', value: Number.NaN });
        }
        const driver = tickDriver(1);
        const spy = vi.spyOn(driver, 'run');
        const result = await coordinator.runCommand(dummyCommand, driver);
        expect(result).toEqual({
          ok: false,
          code: 'SESSION_STALE',
          reason:
            variant === 'valid_changed' || variant === 'missing'
              ? 'active_mismatch'
              : variant === 'invalid'
                ? 'active_invalid'
                : 'fingerprint_error',
          checkpoints: 0,
        });
        expect(spy).not.toHaveBeenCalled();
        expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
        expect(coordinator.getRuntime()?.sessionStale).toBe(true);
      });
    }
  });

  it('C: multi-checkpoint success updates only the written auto baseline entry and never falsely stales itself', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const targets: string[] = [];
      const coordinator = createSaveCoordinator({
        storage,
        locks: new SimpleLocks(),
        hooks: {
          afterT2Commit: ({ slotId }) => {
            targets.push(slotId);
          },
        },
      });
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const initialClock = coordinator.getRuntime()?.committedWorld.clock.absoluteDay ?? 0;
      const result = await coordinator.runCommand(dummyCommand, tickDriver(4));
      expect(result).toEqual({ ok: true, status: 'completed', checkpoints: 4 });
      expect(targets).toEqual(['auto_1', 'auto_2', 'auto_3', 'auto_1']);
      const runtime = coordinator.getRuntime();
      expect(runtime?.activeSlotId).toBe('auto_1');
      expect(runtime?.committedWorld.clock.absoluteDay).toBe(initialClock + 4);
      expect(runtime?.sessionStale).toBe(false);
      for (const slotId of ['auto_1', 'auto_2', 'auto_3'] as const) {
        const raw = await rawFor(storage, slotId);
        const derived = await deriveRevisionFromRaw(raw, slotId);
        expect(derived.state).toBe('valid');
        expect(runtime?.autoBaseline[slotId]).toEqual(derived);
        if (slotId === runtime?.activeSlotId) {
          expect(runtime?.loadedRevision.canonicalEnvelope).toBe(canonicalJson(raw));
        }
      }
      // The next command starts from the updated baseline and succeeds again.
      const again = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(again).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(coordinator.getRuntime()?.committedWorld.clock.absoluteDay).toBe(initialClock + 5);
    });
  });

  it('B1/B2: another tab writing any auto slot stales an unchanged manual or auto active session', async () => {
    // B1: both loaded from manual_1; A writes auto_1; B's active manual_1 is unchanged.
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const coordinatorA = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const coordinatorB = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      expect((await coordinatorA.loadSession('manual_1')).ok).toBe(true);
      expect((await coordinatorB.loadSession('manual_1')).ok).toBe(true);
      const bBefore = runtimeState(coordinatorB);
      expect(await coordinatorA.runCommand(dummyCommand, tickDriver(1))).toEqual({
        ok: true,
        status: 'completed',
        checkpoints: 1,
      });
      const driverB = tickDriver(1);
      const spyB = vi.spyOn(driverB, 'run');
      const resultB = await coordinatorB.runCommand(dummyCommand, driverB);
      expect(resultB).toEqual({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
        checkpoints: 0,
      });
      expect(spyB).not.toHaveBeenCalled();
      expect(withoutStale(runtimeState(coordinatorB))).toEqual(withoutStale(bBefore));
      expect(coordinatorB.getRuntime()?.sessionStale).toBe(true);
      expect(await rawFor(storage, 'auto_2')).toBeUndefined();
      expect(await rawFor(storage, 'auto_3')).toBeUndefined();
    });

    // B2: both loaded from auto_1; A writes a different auto_2; B's active auto_1 is unchanged.
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const a1 = await makeEnvelope('auto_1', 'auto', 'a1', { updatedAt: '2026-01-02T00:00:00.000Z' });
      const a2 = await makeEnvelope('auto_2', 'auto', 'a2', { updatedAt: '2026-01-01T00:00:00.000Z' });
      const a3 = await makeEnvelope('auto_3', 'auto', 'a3', { updatedAt: '2026-01-03T00:00:00.000Z' });
      await putRaw(capturedIndexedDB, a1);
      await putRaw(capturedIndexedDB, a2);
      await putRaw(capturedIndexedDB, a3);
      const coordinatorA = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const coordinatorB = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      expect((await coordinatorA.loadSession('auto_1')).ok).toBe(true);
      expect((await coordinatorB.loadSession('auto_1')).ok).toBe(true);
      expect((await coordinatorA.runCommand(dummyCommand, tickDriver(1))).ok).toBe(true);
      expect(await rawFor(storage, 'auto_2')).not.toEqual(a2);
      expect(await rawFor(storage, 'auto_1')).toEqual(a1);
      const driverB = tickDriver(1);
      const spyB = vi.spyOn(driverB, 'run');
      const resultB = await coordinatorB.runCommand(dummyCommand, driverB);
      expect(resultB).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
      expect(spyB).not.toHaveBeenCalled();
    });
  });

  it('B3: concurrent coordinators under shared ordered locks allow at most one old timeline to commit', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const locks = new QueueLocks();
      const coordinatorA = createSaveCoordinator({ storage, locks });
      const coordinatorB = createSaveCoordinator({ storage, locks });
      expect((await coordinatorA.loadSession('manual_1')).ok).toBe(true);
      expect((await coordinatorB.loadSession('manual_1')).ok).toBe(true);
      const [resultA, resultB] = await Promise.all([
        coordinatorA.runCommand(dummyCommand, tickDriver(1)),
        coordinatorB.runCommand(dummyCommand, tickDriver(1)),
      ]);
      const results = [resultA, resultB];
      expect(results.filter((result) => result.ok)).toHaveLength(1);
      expect(results.filter((result) => !result.ok)).toHaveLength(1);
      const stale = results.find((result) => !result.ok);
      expect(stale).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
      const committed = results.find((result) => result.ok);
      expect(committed).toMatchObject({ ok: true, status: 'completed', checkpoints: 1 });
      expect((await locks.requests).length).toBeGreaterThan(0);
      expect(await rawFor(storage, 'auto_1')).toBeDefined();
      expect(await rawFor(storage, 'auto_2')).toBeUndefined();
      expect(await rawFor(storage, 'auto_3')).toBeUndefined();
    });
  });

  it('ABA: current-state equality passes when X→Y→X is restored before the next gate; any difference still stales', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const manual = await makeEnvelope('manual_1', 'manual', 'manual');
      const auto1 = await makeEnvelope('auto_1', 'auto', 'x', { updatedAt: '2026-01-01T00:00:00.000Z' });
      await putRaw(capturedIndexedDB, manual);
      await putRaw(capturedIndexedDB, auto1);
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const y = await makeEnvelope('auto_1', 'auto', 'y', { updatedAt: '2026-01-02T00:00:00.000Z' });
      await putRaw(capturedIndexedDB, y);
      await putRaw(capturedIndexedDB, auto1); // restored exactly before gate
      const result = await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(result).toEqual({ ok: true, status: 'completed', checkpoints: 0 });
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);

      const subtlyDifferent = await makeEnvelope('auto_1', 'auto', 'x', {
        updatedAt: '2026-01-01T00:00:00.000Z',
        appVersion: '9.9.9',
      });
      await putRaw(capturedIndexedDB, subtlyDifferent);
      const stale = await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(stale).toMatchObject({ ok: false, code: 'SESSION_STALE', reason: 'auto_mismatch' });
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);
    });
  });

  it('AUTO-A/B/C: stable invalid baseline gates pass, auto is unavailable without stale, explicit save works, later external edit stales', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: 1 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_2', broken: 2 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_3', broken: 3 });
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const loaded = await coordinator.loadSession('manual_1');
      expect(loaded).toMatchObject({ ok: true, stale: false });
      expect(coordinator.getRuntime()?.autoBaseline.auto_1.state).toBe('invalid');
      expect(coordinator.getRuntime()?.autoBaseline.auto_2.state).toBe('invalid');
      expect(coordinator.getRuntime()?.autoBaseline.auto_3.state).toBe('invalid');
      const before = runtimeState(coordinator);
      const driver = tickDriver(1);
      const spy = vi.spyOn(driver, 'run');
      const unavailable = await coordinator.runCommand(dummyCommand, driver);
      expect(unavailable).toEqual({
        ok: false,
        code: 'AUTO_TARGET_UNAVAILABLE',
        checkpoints: 0,
      });
      expect(spy).toHaveBeenCalledTimes(1);
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await rawFor(storage, 'auto_1')).toEqual({ slotId: 'auto_1', broken: 1 });

      // AUTO-B: explicit manual save ignores autoTarget availability.
      const manual2 = await coordinator.saveManual('manual_2');
      expect(manual2).toEqual({ ok: true, status: 'committed', targetSlotId: 'manual_2' });
      expect(coordinator.getRuntime()?.activeSlotId).toBe('manual_2');
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(coordinator.getRuntime()?.autoBaseline).toEqual(
        before?.autoBaseline,
      );
      expect(coordinator.getRuntime()?.committedWorld).toEqual(before?.committedWorld);
      expect(await rawFor(storage, 'manual_2')).toBeDefined();
      const quick = await coordinator.saveQuick();
      expect(quick).toEqual({ ok: true, status: 'committed', targetSlotId: 'quick_1' });
      expect(coordinator.getRuntime()?.activeSlotId).toBe('quick_1');
      expect(coordinator.getRuntime()?.autoBaseline).toEqual(before?.autoBaseline);

      // AUTO-C: external edit of a stable-invalid slot now stales.
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: 99 });
      const stale = await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(stale).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);
    });
  });

  it('AUTO-D: fixing an invalid slot without reload stales; full reload builds a new baseline and permits autosave', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: 1 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_2', broken: 2 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_3', broken: 3 });
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      expect(await coordinator.runCommand(dummyCommand, tickDriver(1))).toMatchObject({
        ok: false,
        code: 'AUTO_TARGET_UNAVAILABLE',
      });
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);

      await deleteRaw(capturedIndexedDB, 'auto_1');
      const stale = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(stale).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);

      const reloaded = await coordinator.loadSession('manual_1');
      expect(reloaded).toMatchObject({ ok: true, status: 'loaded', stale: false });
      expect(coordinator.getRuntime()?.autoBaseline.auto_1.state).toBe('absent');
      expect(coordinator.getRuntime()?.autoBaseline.auto_2.state).toBe('invalid');
      const executed = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(executed).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      const runtime = coordinator.getRuntime();
      expect(runtime?.autoBaseline.auto_1.state).toBe('valid');
      expect(runtime?.activeSlotId).toBe('auto_1');
      expect(runtime?.autoBaseline.auto_2.state).toBe('invalid');
      expect(runtime?.autoBaseline.auto_3.state).toBe('invalid');
      expect(runtime?.sessionStale).toBe(false);
    });
  });

  it('E: loadSession rebuilds baseline incl. absent/valid/invalid/unreadable; unreadable is fail-closed until full reload', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      await putRaw(capturedIndexedDB, await makeEnvelope('auto_1', 'auto', 'a1'));
      await putRaw(capturedIndexedDB, { slotId: 'auto_2', broken: true });
      await putRaw(capturedIndexedDB, { slotId: 'auto_3', value: Number.NaN });
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const loaded = await coordinator.loadSession('manual_1');
      expect(loaded).toMatchObject({ ok: true, status: 'loaded', stale: true });
      expect(Object.keys(coordinator.getRuntime()?.autoBaseline ?? {}).sort()).toEqual([
        'auto_1',
        'auto_2',
        'auto_3',
      ]);
      expect(coordinator.getRuntime()?.autoBaseline.auto_1.state).toBe('valid');
      expect(coordinator.getRuntime()?.autoBaseline.auto_2.state).toBe('invalid');
      expect(coordinator.getRuntime()?.autoBaseline.auto_3).toEqual({
        state: 'unreadable',
        reason: 'fingerprint_error',
      });
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);

      const driver = tickDriver(1);
      const spy = vi.spyOn(driver, 'run');
      const blocked = await coordinator.runCommand(dummyCommand, driver);
      expect(blocked).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_unreadable',
      });
      expect(spy).not.toHaveBeenCalled();

      // Fix the corrupt slot and fully reload: stale clears and baseline is rebuilt.
      await deleteRaw(capturedIndexedDB, 'auto_3');
      const reloaded = await coordinator.loadSession('manual_1');
      expect(reloaded).toMatchObject({ ok: true, status: 'loaded', stale: false });
      expect(coordinator.getRuntime()?.autoBaseline.auto_3.state).toBe('absent');
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      const executed = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(executed).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
    });
  });

  it('D1: checkpoint T2/T4 failures do not advance runtime/baseline; T4 failure does not itself set stale; next gate detects raw change', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const manual = await makeEnvelope('manual_1', 'manual', 'manual');
      await putRaw(capturedIndexedDB, manual);
      const competing = await makeEnvelope('auto_1', 'auto', 'competing');
      const coordinator = createSaveCoordinator({
        storage,
        locks: new SimpleLocks(),
        hooks: {
          beforeT4FinalRead: async () => {
            await putRaw(capturedIndexedDB, competing);
          },
        },
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = runtimeState(coordinator);
      const result = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(result).toMatchObject({
        ok: false,
        code: 'SAVE_FAILED',
        stage: 'T4',
        checkpoints: 0,
      });
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await rawFor(storage, 'auto_1')).toEqual(competing);

      const next = await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(next).toMatchObject({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
      });
    });
  });

  it('lock timeout/exception do not execute the driver or mutate runtime; driver failure also leaves baseline intact', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const locks = new SimpleLocks();
      const coordinator = createSaveCoordinator({ storage, locks });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = runtimeState(coordinator);

      locks.blockNext = true;
      const timedOut = await coordinator.runCommand(
        dummyCommand,
        tickDriver(1),
        { deadlineMs: 40 },
      );
      expect(timedOut).toMatchObject({ ok: false, code: 'SAVE_BUSY' });
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);

      locks.failNext = true;
      const lockFailed = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(lockFailed).toMatchObject({ ok: false, code: 'LOCK_ACQUIRE_FAILED' });
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);

      const driverFailure: CommandDriver = {
        async run() {
          return { ok: false, message: 'driver refused' };
        },
      };
      const failed = await coordinator.runCommand(dummyCommand, driverFailure);
      expect(failed).toEqual({
        ok: false,
        code: 'DRIVER_FAILED',
        message: 'driver refused',
        checkpoints: 0,
      });
      expect(withoutStale(runtimeState(coordinator))).toEqual(withoutStale(before));
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
    });
  });

  it('explicit save gates on active + auto baseline, overwrites existing valid target, preserves autoBaseline and publishes only on success', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const published: Array<{ slotId: string; revision?: unknown }> = [];
      const notifier: SaveNotifier = {
        publish: (event) => {
          published.push(event);
        },
        subscribe: () => () => undefined,
      };
      const locks = new SimpleLocks();
      const coordinator = createSaveCoordinator({ storage, locks, notifier });
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual-active'));
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_2', 'manual', 'manual-existing'));
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = runtimeState(coordinator);
      const existingBefore = await rawFor(storage, 'manual_2');

      const saved = await coordinator.saveManual('manual_2');
      expect(saved).toEqual({ ok: true, status: 'committed', targetSlotId: 'manual_2' });
      expect(coordinator.getRuntime()?.activeSlotId).toBe('manual_2');
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(coordinator.getRuntime()?.autoBaseline).toEqual(before?.autoBaseline);
      expect(coordinator.getRuntime()?.committedWorld).toEqual(before?.committedWorld);
      expect(coordinator.getRuntime()?.loadedRevision.saveId).toBe((await rawFor(storage, 'manual_2') as SaveEnvelope).saveId);
      expect(await rawFor(storage, 'manual_2')).not.toEqual(existingBefore);
      expect(published).toHaveLength(1);
      expect(published[0]?.slotId).toBe('manual_2');

      await putRaw(capturedIndexedDB, await makeEnvelope('auto_1', 'auto', 'external-auto'));
      const blocked = await coordinator.saveManual('manual_2');
      expect(blocked).toMatchObject({ ok: false, code: 'SESSION_STALE', reason: 'auto_mismatch' });
      expect(coordinator.getRuntime()?.sessionStale).toBe(true);
      expect(published).toHaveLength(1);

      const badTarget = await coordinator.saveManual('auto_1');
      expect(badTarget).toEqual({
        ok: false,
        code: 'TARGET_INVALID',
        message: '手动存档槽位无效。',
      });
    });
  });

  it('startNewGame chooses an absent/valid auto target, writes first save, builds complete baseline; unreadable/all-invalid fail closed', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const published: Array<{ slotId: string }> = [];
      const coordinator = createSaveCoordinator({
        storage,
        locks: new SimpleLocks(),
        notifier: { publish: (event) => published.push(event), subscribe: () => () => undefined },
      });
      const world = makeWorld(baselineInput(), 's5-new-game');
      const started = await coordinator.startNewGame(world);
      expect(started).toEqual({ ok: true, status: 'started', activeSlotId: 'auto_1' });
      const runtime = coordinator.getRuntime();
      expect(runtime?.activeSlotId).toBe('auto_1');
      expect(runtime?.autoBaseline.auto_1.state).toBe('valid');
      expect(runtime?.autoBaseline.auto_2.state).toBe('absent');
      expect(runtime?.autoBaseline.auto_3.state).toBe('absent');
      expect(runtime?.committedWorld.clock.absoluteDay).toBe(world.clock.absoluteDay);
      expect(await rawFor(storage, 'auto_1')).toBeDefined();
      expect(published[0]?.slotId).toBe('auto_1');
      const command = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(command).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      expect(coordinator.getRuntime()?.activeSlotId).toBe('auto_2');
    });

    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: 1 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_2', broken: 2 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_3', broken: 3 });
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const noTarget = await coordinator.startNewGame(makeWorld(baselineInput(), 's5-new-invalid'));
      expect(noTarget).toEqual({ ok: false, code: 'AUTO_TARGET_UNAVAILABLE' });
      expect(coordinator.getRuntime()).toBeNull();
    });

    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', value: Number.NaN });
      const coordinator = createSaveCoordinator({ storage, locks: new SimpleLocks() });
      const unreadable = await coordinator.startNewGame(makeWorld(baselineInput(), 's5-new-unreadable'));
      expect(unreadable).toMatchObject({ ok: false, code: 'BASELINE_UNREADABLE' });
      expect(coordinator.getRuntime()).toBeNull();
      expect(await rawFor(storage, 'auto_2')).toBeUndefined();
    });
  });
});
