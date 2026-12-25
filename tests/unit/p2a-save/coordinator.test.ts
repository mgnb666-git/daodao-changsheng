import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Command } from '../../../src/engine';
import {
  createSaveCoordinator,
  type CommandDriver,
  type SaveNotifier,
} from '../../../src/app/save/saveCoordinator';
import { EXP_DB_VERSION, EXP_SAVE_STORE } from '../../../src/app/save/experiment/expStorage';
import { EXP_DB_NAME } from '../../../src/app/save/experiment/config';
import { sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import type { ExperimentStorage } from '../../../src/app/save/saveStorage';
import type { LockProvider, LockRequestOptions } from '../../../src/app/save/slotLocks';
import { withTestExperimentStorage } from '../../helpers/p2aSaveHarness';
import { baselineInput, makeWorld } from '../../unit/helpers';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');
const dummyCommand = { type: 's5-unit-noop' } as unknown as Command;

function readFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeEnvelope(
  slotId: string,
  slotKind: 'auto' | 'manual' | 'quick',
  tag: string,
): Promise<SaveEnvelope> {
  const fixture = readFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind,
    saveId: `sv_s5_unit_${tag}`,
  });
}

async function openDb(factory: IDBFactory): Promise<IDBDatabase> {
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
  });
}

async function putRaw(factory: IDBFactory, raw: unknown): Promise<void> {
  const db = await openDb(factory);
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

class RecordingLocks implements LockProvider {
  available = true;
  requests: string[] = [];

  async request<T>(
    key: string,
    _options: LockRequestOptions,
    fn: (lock: unknown) => Promise<T>,
  ): Promise<T> {
    this.requests.push(key.replace('ddcs:save-slot:', ''));
    return await fn({});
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

describe('S5 SaveCoordinator unit contract', () => {
  it('rejects non-factory storage before acquiring any lock and reports NO_SESSION before load', async () => {
    const locks = new RecordingLocks();
    expect(() =>
      createSaveCoordinator({
        storage: {} as ExperimentStorage,
        locks,
      }),
    ).toThrowError(expect.objectContaining({ code: 'INVALID_EXPERIMENT_STORAGE' }));
    expect(locks.requests).toEqual([]);

    await withTestExperimentStorage(async ({ storage }) => {
      const coordinator = createSaveCoordinator({ storage, locks });
      expect(coordinator.getRuntime()).toBeNull();
      expect(await coordinator.runCommand(dummyCommand, tickDriver(0))).toEqual({
        ok: false,
        code: 'NO_SESSION',
      });
      expect(await coordinator.saveManual('manual_1')).toEqual({
        ok: false,
        code: 'NO_SESSION',
      });
      expect(await coordinator.saveQuick()).toEqual({ ok: false, code: 'NO_SESSION' });
    });
  });

  it('uses exact sorted W sets for command, explicit save, loadSession and newGame', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const locks = new RecordingLocks();
      const coordinator = createSaveCoordinator({ storage, locks });
      await coordinator.loadSession('manual_1');
      expect(locks.requests).toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_1']);

      locks.requests = [];
      await coordinator.runCommand(dummyCommand, tickDriver(0));
      expect(locks.requests).toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_1']);

      locks.requests = [];
      await coordinator.saveQuick();
      expect(locks.requests).toEqual([
        'auto_1',
        'auto_2',
        'auto_3',
        'manual_1',
        'quick_1',
      ]);
    });

    await withTestExperimentStorage(async ({ storage }) => {
      const locks = new RecordingLocks();
      const coordinator = createSaveCoordinator({ storage, locks });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(false);
      expect(locks.requests).toEqual(['auto_1', 'auto_2', 'auto_3', 'manual_1']);

      locks.requests = [];
      const started = await coordinator.startNewGame(makeWorld(baselineInput(), 's5-w-set'));
      expect(started).toEqual({ ok: true, status: 'started', activeSlotId: 'auto_1' });
      expect(locks.requests).toEqual(['auto_1', 'auto_2', 'auto_3']);
      expect(await storage.readRaw('auto_1')).toBeDefined();
    });
  });

  it('driver receives a cloned draft; mutating without checkpoint never commits or writes', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const coordinator = createSaveCoordinator({ storage, locks: new RecordingLocks() });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = JSON.stringify(coordinator.getRuntime());
      let sawClone = false;
      const driver: CommandDriver = {
        async run({ initialDraft }) {
          sawClone = initialDraft !== coordinator.getRuntime()?.committedWorld;
          initialDraft.clock.absoluteDay += 50;
          return { ok: true };
        },
      };
      const result = await coordinator.runCommand(dummyCommand, driver);
      expect(result).toEqual({ ok: true, status: 'completed', checkpoints: 0 });
      expect(sawClone).toBe(true);
      expect(JSON.stringify(coordinator.getRuntime())).toBe(before);
      expect(await storage.readRaw('auto_1')).toBeUndefined();
    });
  });

  it('a failure at a later checkpoint preserves the previous checkpoint commit and stales the session', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      let injected = false;
      const coordinator = createSaveCoordinator({
        storage,
        locks: new RecordingLocks(),
        hooks: {
          afterT2Commit: async ({ slotId }) => {
            if (slotId === 'auto_1' && !injected) {
              injected = true;
              await putRaw(
                capturedIndexedDB,
                await makeEnvelope('auto_2', 'auto', 'external-during-command'),
              );
            }
          },
        },
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const initialClock = coordinator.getRuntime()?.committedWorld.clock.absoluteDay ?? 0;
      const result = await coordinator.runCommand(dummyCommand, tickDriver(2));
      expect(result).toEqual({
        ok: false,
        code: 'SESSION_STALE',
        reason: 'auto_mismatch',
        checkpoints: 1,
      });
      const runtime = coordinator.getRuntime();
      expect(runtime?.activeSlotId).toBe('auto_1');
      expect(runtime?.sessionStale).toBe(true);
      expect(runtime?.committedWorld.clock.absoluteDay).toBe(initialClock + 1);
      expect(runtime?.autoBaseline.auto_1.state).toBe('valid');
      expect(runtime?.autoBaseline.auto_2.state).toBe('absent');
      expect(runtime?.loadedRevision.saveId).toBe(
        (await storage.readRaw('auto_1') as SaveEnvelope).saveId,
      );
      expect((await storage.readRaw('auto_2') as SaveEnvelope).saveId).toBe(
        'sv_s5_unit_external-during-command',
      );
    });
  });

  it('a checkpoint failure stops later checkpoints even if the driver catches the first throw', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: 1 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_2', broken: 2 });
      await putRaw(capturedIndexedDB, { slotId: 'auto_3', broken: 3 });
      const coordinator = createSaveCoordinator({ storage, locks: new RecordingLocks() });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      let checkpointCalls = 0;
      let caught = 0;
      const driver: CommandDriver = {
        async run({ initialDraft, checkpoint }) {
          for (let index = 0; index < 2; index += 1) {
            try {
              await checkpoint(initialDraft, index);
              checkpointCalls += 1;
            } catch {
              caught += 1;
            }
          }
          return { ok: true };
        },
      };
      const result = await coordinator.runCommand(dummyCommand, driver);
      expect(result).toEqual({
        ok: false,
        code: 'AUTO_TARGET_UNAVAILABLE',
        checkpoints: 0,
      });
      expect(checkpointCalls).toBe(0);
      expect(caught).toBe(2);
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await storage.readRaw('auto_1')).toEqual({ slotId: 'auto_1', broken: 1 });
    });
  });

  it('notifier failure after T4 never rolls back the committed runtime', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const publish = vi.fn(() => {
        throw new Error('synthetic notify failure');
      });
      const notifier: SaveNotifier = {
        publish,
        subscribe: () => () => undefined,
      };
      const coordinator = createSaveCoordinator({
        storage,
        locks: new RecordingLocks(),
        notifier,
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const result = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(result).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      expect(publish).toHaveBeenCalledTimes(1);
      expect(coordinator.getRuntime()?.activeSlotId).toBe('auto_1');
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(coordinator.getRuntime()?.committedWorld.clock.absoluteDay).toBe(
        (await storage.readRaw('auto_1') as SaveEnvelope).world.clock.absoluteDay,
      );
    });
  });

  it('active == autoTarget works and self-overwrite updates the target baseline without stale', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(
        capturedIndexedDB,
        await sealEnvelope({
          ...((): Omit<SaveEnvelope, 'checksum'> => {
            const { checksum: ignored, ...rest } = readFixture();
            void ignored;
            return rest;
          })(),
          slotId: 'auto_1',
          slotKind: 'auto',
          saveId: 'sv_s5_unit_active-target-1',
          updatedAt: '2026-01-01T00:00:00.000Z',
        }),
      );
      await putRaw(
        capturedIndexedDB,
        await sealEnvelope({
          ...((): Omit<SaveEnvelope, 'checksum'> => {
            const { checksum: ignored, ...rest } = readFixture();
            void ignored;
            return rest;
          })(),
          slotId: 'auto_2',
          slotKind: 'auto',
          saveId: 'sv_s5_unit_active-target-2',
          updatedAt: '2026-01-02T00:00:00.000Z',
        }),
      );
      await putRaw(
        capturedIndexedDB,
        await sealEnvelope({
          ...((): Omit<SaveEnvelope, 'checksum'> => {
            const { checksum: ignored, ...rest } = readFixture();
            void ignored;
            return rest;
          })(),
          slotId: 'auto_3',
          slotKind: 'auto',
          saveId: 'sv_s5_unit_active-target-3',
          updatedAt: '2026-01-03T00:00:00.000Z',
        }),
      );
      const coordinator = createSaveCoordinator({ storage, locks: new RecordingLocks() });
      expect((await coordinator.loadSession('auto_1')).ok).toBe(true);
      const oldBaseline = coordinator.getRuntime()?.autoBaseline;
      expect(coordinator.getRuntime()?.activeSlotId).toBe('auto_1');
      const result = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(result).toEqual({ ok: true, status: 'completed', checkpoints: 1 });
      expect(coordinator.getRuntime()?.activeSlotId).toBe('auto_1');
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(coordinator.getRuntime()?.autoBaseline.auto_1).not.toEqual(oldBaseline?.auto_1);
      expect(coordinator.getRuntime()?.autoBaseline.auto_2).toEqual(oldBaseline?.auto_2);
      expect(coordinator.getRuntime()?.autoBaseline.auto_3).toEqual(oldBaseline?.auto_3);
      const raw = await storage.readRaw('auto_1');
      expect(raw).toMatchObject({ slotId: 'auto_1', slotKind: 'auto' });
    });
  });

  it('T3 damaged-next checkpoint rolls back to the original and does not advance runtime', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const manual = await makeEnvelope('manual_1', 'manual', 'manual');
      await putRaw(capturedIndexedDB, manual);
      for (const [slotId, updatedAt] of [
        ['auto_1', '2026-01-01T00:00:00.000Z'],
        ['auto_2', '2026-01-02T00:00:00.000Z'],
        ['auto_3', '2026-01-03T00:00:00.000Z'],
      ] as const) {
        await putRaw(
          capturedIndexedDB,
          await sealEnvelope({
            ...((): Omit<SaveEnvelope, 'checksum'> => {
              const { checksum: ignored, ...rest } = readFixture();
              void ignored;
              return rest;
            })(),
            slotId,
            slotKind: 'auto',
            saveId: `sv_s5_unit_rollback_${slotId}`,
            updatedAt,
          }),
        );
      }
      const coordinator = createSaveCoordinator({ storage, locks: new RecordingLocks() });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = JSON.stringify(coordinator.getRuntime());
      const originalAuto1 = await storage.readRaw('auto_1');
      const invalidWorldDriver: CommandDriver = {
        async run({ initialDraft, checkpoint }) {
          initialDraft.seed = '';
          await checkpoint(initialDraft, 0);
          return { ok: true };
        },
      };
      const result = await coordinator.runCommand(dummyCommand, invalidWorldDriver);
      expect(result).toMatchObject({
        ok: false,
        code: 'SAVE_FAILED',
        stage: 'T3',
        saveTx: {
          ok: false,
          stage: 'T3',
          readBack: { kind: 'damaged_next' },
          rollback: { ok: true, action: 'restored' },
        },
        checkpoints: 0,
      });
      expect(JSON.stringify(coordinator.getRuntime())).toBe(before);
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await storage.readRaw('auto_1')).toEqual(originalAuto1);
    });
  });

  it('T2 conflict at checkpoint is SAVE_FAILED without baseline advance or stale', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual'));
      const competing = await makeEnvelope('auto_1', 'auto', 'competing-before-t2');
      const coordinator = createSaveCoordinator({
        storage,
        locks: new RecordingLocks(),
        hooks: {
          beforeT2: async () => {
            await putRaw(capturedIndexedDB, competing);
          },
        },
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = JSON.stringify(coordinator.getRuntime());
      const result = await coordinator.runCommand(dummyCommand, tickDriver(1));
      expect(result).toMatchObject({
        ok: false,
        code: 'SAVE_FAILED',
        stage: 'T2',
        saveTx: {
          ok: false,
          stage: 'T2',
          result: { ok: false, kind: 'conflict', code: 'SLOT_CHANGED', reason: 'present' },
        },
        checkpoints: 0,
      });
      expect(JSON.stringify(coordinator.getRuntime())).toBe(before);
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await storage.readRaw('auto_1')).toEqual(competing);
    });
  });

  it('explicit save failure through a hook leaves active/loaded/autoBaseline unchanged and does not set stale', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      await putRaw(capturedIndexedDB, await makeEnvelope('manual_1', 'manual', 'manual-active'));
      const competing = await makeEnvelope('manual_2', 'manual', 'manual-competing');
      const coordinator = createSaveCoordinator({
        storage,
        locks: new RecordingLocks(),
        hooks: {
          beforeT4FinalRead: async () => {
            await putRaw(capturedIndexedDB, competing);
          },
        },
      });
      expect((await coordinator.loadSession('manual_1')).ok).toBe(true);
      const before = JSON.stringify(coordinator.getRuntime());
      const result = await coordinator.saveManual('manual_2');
      expect(result).toMatchObject({
        ok: false,
        code: 'SAVE_FAILED',
        stage: 'T4',
      });
      expect(JSON.stringify(coordinator.getRuntime())).toBe(before);
      expect(coordinator.getRuntime()?.sessionStale).toBe(false);
      expect(await storage.readRaw('manual_2')).toEqual(competing);
    });
  });
});
