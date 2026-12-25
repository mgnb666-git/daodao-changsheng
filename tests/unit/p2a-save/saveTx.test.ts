import { IDBObjectStore as FakeIDBObjectStore } from 'fake-indexeddb';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  runSaveTx,
  runT2Cas,
  runT3ReadBack,
  runT3RollbackIfCurrent,
  runT4FinalRead,
  type SaveTxHooks,
} from '../../../src/app/save/saveTx';
import {
  EXP_DB_VERSION,
  EXP_SAVE_STORE,
} from '../../../src/app/save/experiment/expStorage';
import { EXP_DB_NAME } from '../../../src/app/save/experiment/config';
import { canonicalJson, sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import type { ExperimentStorage } from '../../../src/app/save/saveStorage';
import { withTestExperimentStorage } from '../../helpers/p2aSaveHarness';

const FIXTURE_PATH = path.resolve(process.cwd(), 'tests/fixtures/ending-v1.json');

function readFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

async function makeAutoEnvelope(
  tag: string,
  overrides: Partial<SaveEnvelope> = {},
): Promise<SaveEnvelope> {
  const fixture = readFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId: 'auto_1',
    slotKind: 'auto',
    saveId: `sv_s4_${tag}`,
    ...overrides,
  });
}

async function makeDamagedEnvelope(tag: string): Promise<SaveEnvelope> {
  const envelope = await makeAutoEnvelope(tag);
  return {
    ...envelope,
    checksum: { ...envelope.checksum, digest: '0'.repeat(64) },
  };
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('S4 T2 CAS storage semantics', () => {
  it('expectedAbsent commits only when raw is strictly undefined and never overwrites', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const first = await makeAutoEnvelope('first');
      const second = await makeAutoEnvelope('second');

      await expect(
        runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: first,
        }),
      ).resolves.toEqual({ ok: true, kind: 'committed' });
      expect(await storage.readRaw('auto_1')).toEqual(first);

      await expect(
        runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: second,
        }),
      ).resolves.toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED',
        reason: 'present',
      });
      expect(await storage.readRaw('auto_1')).toEqual(first);
    });
  });

  it('expectedAbsent treats an existing invalid raw as present, not absent', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const invalidRaw = { slotId: 'auto_1', broken: true };
      await putRaw(capturedIndexedDB, invalidRaw);
      const next = await makeAutoEnvelope('next');
      await expect(
        runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: next,
        }),
      ).resolves.toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED',
        reason: 'present',
      });
      expect(await storage.readRaw('auto_1')).toEqual(invalidRaw);
    });
  });

  it('expectedExisting requires the exact snapshot canonical; missing and changed are conflicts', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const original = await makeAutoEnvelope('original');
      const next = await makeAutoEnvelope('next');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      const expectation = {
        mode: 'expectedExisting' as const,
        snapshotCanonical: canonicalJson(original),
        snapshotRawEnvelope: original,
      };

      await expect(
        runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: {
            ...expectation,
            snapshotCanonical: canonicalJson(next),
          },
          nextEnvelope: next,
        }),
      ).resolves.toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED',
        reason: 'content_changed',
      });
      expect(await storage.readRaw('auto_1')).toEqual(original);

      await expect(
        runT2Cas(storage, {
          slotId: 'auto_1',
          expectation,
          nextEnvelope: next,
        }),
      ).resolves.toEqual({ ok: true, kind: 'committed' });
      expect(await storage.readRaw('auto_1')).toEqual(next);

      await expect(
        runT2Cas(storage, {
          slotId: 'auto_2',
          expectation: {
            mode: 'expectedExisting',
            snapshotCanonical: canonicalJson(original),
            snapshotRawEnvelope: original,
          },
          nextEnvelope: original,
        }),
      ).resolves.toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED',
        reason: 'missing',
      });
    });
  });

  it('maps ConstraintError on add to conflict present without overwriting', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const existing = await makeAutoEnvelope('existing');
      await putRaw(capturedIndexedDB, existing);
      const next = await makeAutoEnvelope('next');
      const proto = FakeIDBObjectStore.prototype as unknown as {
        get: (...args: unknown[]) => unknown;
        add: (...args: unknown[]) => unknown;
      };
      const originalGet = proto.get;
      const getSpy = vi.spyOn(proto, 'get').mockImplementationOnce(function (
        this: unknown,
      ) {
        // Force the get result to be absent while the real row still exists, so
        // the subsequent real add() produces a native ConstraintError.
        const request: { result?: unknown; onsuccess?: () => void; onerror?: () => void } = {
          result: undefined,
        };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      } as typeof proto.get);
      let addSpy: ReturnType<typeof vi.spyOn> | undefined;
      try {
        addSpy = vi.spyOn(proto, 'add').mockImplementation(function (this: unknown) {
          throw new DOMException('synthetic constraint', 'ConstraintError');
        } as typeof proto.add);
        await expect(
          runT2Cas(storage, {
            slotId: 'auto_1',
            expectation: { mode: 'expectedAbsent' },
            nextEnvelope: next,
          }),
        ).resolves.toEqual({
          ok: false,
          kind: 'conflict',
          code: 'SLOT_CHANGED',
          reason: 'present',
        });
      } finally {
        getSpy.mockRestore();
        addSpy?.mockRestore();
        expect(originalGet).toBeTypeOf('function');
      }
      expect(await storage.readRaw('auto_1')).toEqual(existing);
    });
  });

  it('maps put/add write failures and aborts to failed results without partial writes', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const original = await makeAutoEnvelope('original');
      const next = await makeAutoEnvelope('next');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      const snapshot = {
        mode: 'expectedExisting' as const,
        snapshotCanonical: canonicalJson(original),
        snapshotRawEnvelope: original,
      };
      const proto = FakeIDBObjectStore.prototype as unknown as {
        put: (...args: unknown[]) => unknown;
      };
      const abortSpy = vi.spyOn(proto, 'put').mockImplementationOnce(function () {
        throw new DOMException('synthetic abort', 'AbortError');
      } as typeof proto.put);
      try {
        const aborted = await runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: snapshot,
          nextEnvelope: next,
        });
        expect(aborted).toMatchObject({ ok: false, kind: 'failed', code: 'WRITE_ABORTED' });
      } finally {
        abortSpy.mockRestore();
      }
      expect(await storage.readRaw('auto_1')).toEqual(original);

      const errorSpy = vi.spyOn(proto, 'put').mockImplementationOnce(function () {
        throw new Error('synthetic write error');
      } as typeof proto.put);
      try {
        const failed = await runT2Cas(storage, {
          slotId: 'auto_1',
          expectation: snapshot,
          nextEnvelope: next,
        });
        expect(failed).toMatchObject({ ok: false, kind: 'failed', code: 'WRITE_FAILED' });
      } finally {
        errorSpy.mockRestore();
      }
      expect(await storage.readRaw('auto_1')).toEqual(original);
    });
  });

  it('T2 transaction does not require crypto (no await/crypto inside the transaction)', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const original = await makeAutoEnvelope('original');
      const next = await makeAutoEnvelope('next');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      vi.stubGlobal('crypto', {});
      const committed = await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: {
          mode: 'expectedExisting',
          snapshotCanonical: canonicalJson(original),
          snapshotRawEnvelope: original,
        },
        nextEnvelope: next,
      });
      expect(committed).toEqual({ ok: true, kind: 'committed' });
      expect(await storage.readRaw('auto_1')).toEqual(next);
    });
  });
});

describe('S4 T3/T4 and saveTx orchestration', () => {
  it('happy path: T2 -> T3 -> T4, hooks run in order outside T2', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const next = await makeAutoEnvelope('next');
      const events: string[] = [];
      const hooks: SaveTxHooks = {
        beforeT2: ({ expectation }) => {
          events.push(`beforeT2:${expectation.mode}`);
        },
        afterT2Commit: async () => {
          events.push('afterT2Commit');
          expect(await storage.readRaw('auto_1')).toEqual(next);
        },
        afterT3ReadBack: ({ result }) => {
          events.push(`afterT3:${result.kind}`);
        },
        beforeT4FinalRead: () => {
          events.push('beforeT4');
        },
        afterT4FinalRead: ({ result }) => {
          events.push(`afterT4:${String(result.ok)}`);
        },
      };
      const result = await runSaveTx(
        storage,
        {
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: next,
        },
        hooks,
      );
      expect(result).toMatchObject({ ok: true, stage: 'T4', finalRaw: next });
      expect(events).toEqual([
        'beforeT2:expectedAbsent',
        'afterT2Commit',
        'afterT3:valid_next',
        'beforeT4',
        'afterT4:true',
      ]);
      expect(await storage.readRaw('auto_1')).toEqual(next);
    });
  });

  it('T2 conflicts stop before afterT2Commit/T3/T4 and preserve the competing value', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const competing = await makeAutoEnvelope('competing');
      const next = await makeAutoEnvelope('next');
      const events: string[] = [];
      const result = await runSaveTx(
        storage,
        {
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: next,
        },
        {
          beforeT2: async () => {
            events.push('beforeT2');
            await putRaw(capturedIndexedDB, competing);
          },
          afterT2Commit: () => {
            events.push('afterT2Commit');
          },
          afterT3ReadBack: () => {
            events.push('afterT3ReadBack');
          },
          beforeT4FinalRead: () => {
            events.push('beforeT4FinalRead');
          },
          afterT4FinalRead: () => {
            events.push('afterT4FinalRead');
          },
        },
      );
      expect(result).toEqual({
        ok: false,
        stage: 'T2',
        result: {
          ok: false,
          kind: 'conflict',
          code: 'SLOT_CHANGED',
          reason: 'present',
        },
      });
      expect(events).toEqual(['beforeT2']);
      expect(await storage.readRaw('auto_1')).toEqual(competing);
    });
  });

  it.each([
    ['different_valid', 'valid'],
    ['foreign_invalid', 'invalid'],
    ['missing', 'delete'],
  ] as const)(
    'afterT2Commit race yields T3 %s without rollback and keeps competing content',
    async (expectedKind, mode) => {
      await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
        const next = await makeAutoEnvelope('next');
        const competing = await makeAutoEnvelope('competing');
        let afterT3Calls = 0;
        let beforeT4Calls = 0;
        const result = await runSaveTx(
          storage,
          {
            slotId: 'auto_1',
            expectation: { mode: 'expectedAbsent' },
            nextEnvelope: next,
          },
          {
            afterT2Commit: async () => {
              if (mode === 'delete') await deleteRaw(capturedIndexedDB, 'auto_1');
              else if (mode === 'valid') await putRaw(capturedIndexedDB, competing);
              else await putRaw(capturedIndexedDB, { slotId: 'auto_1', broken: true });
            },
            afterT3ReadBack: () => {
              afterT3Calls += 1;
            },
            beforeT4FinalRead: () => {
              beforeT4Calls += 1;
            },
          },
        );
        expect(result).toEqual({
          ok: false,
          stage: 'T3',
          readBack: { kind: expectedKind },
        });
        expect(afterT3Calls).toBe(1);
        expect(beforeT4Calls).toBe(0);
        const raw = await storage.readRaw('auto_1');
        if (mode === 'delete') expect(raw).toBeUndefined();
        else if (mode === 'valid') expect(raw).toEqual(competing);
        else expect(raw).toEqual({ slotId: 'auto_1', broken: true });
      });
    },
  );

  it('damaged next rolls back to the original snapshot and reports T3 damaged_next', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const original = await makeAutoEnvelope('original');
      const damaged = await makeDamagedEnvelope('damaged');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      const result = await runSaveTx(storage, {
        slotId: 'auto_1',
        expectation: {
          mode: 'expectedExisting',
          snapshotCanonical: canonicalJson(original),
          snapshotRawEnvelope: original,
        },
        nextEnvelope: damaged,
      });
      expect(result).toEqual({
        ok: false,
        stage: 'T3',
        readBack: { kind: 'damaged_next' },
        rollback: { ok: true, action: 'restored' },
      });
      expect(await storage.readRaw('auto_1')).toEqual(original);
    });
  });

  it('damaged next on an absent slot rolls back to deleted', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const damaged = await makeDamagedEnvelope('damaged-absent');
      const result = await runSaveTx(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: damaged,
      });
      expect(result).toEqual({
        ok: false,
        stage: 'T3',
        readBack: { kind: 'damaged_next' },
        rollback: { ok: true, action: 'deleted' },
      });
      expect(await storage.readRaw('auto_1')).toBeUndefined();
    });
  });

  it('rollback conflict protects a replacement written after the damaged readback', async () => {
    await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
      const original = await makeAutoEnvelope('original');
      const damaged = await makeDamagedEnvelope('damaged');
      const replacement = await makeAutoEnvelope('replacement');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      const result = await runSaveTx(
        storage,
        {
          slotId: 'auto_1',
          expectation: {
            mode: 'expectedExisting',
            snapshotCanonical: canonicalJson(original),
            snapshotRawEnvelope: original,
          },
          nextEnvelope: damaged,
        },
        {
          afterT3ReadBack: async () => {
            await putRaw(capturedIndexedDB, replacement);
          },
        },
      );
      expect(result).toEqual({
        ok: false,
        stage: 'T3',
        readBack: { kind: 'damaged_next' },
        rollback: {
          ok: false,
          kind: 'conflict',
          code: 'SLOT_CHANGED_AFTER_WRITE',
          reason: 'changed_during_rollback',
        },
      });
      expect(await storage.readRaw('auto_1')).toEqual(replacement);
    });
  });

  it('propagates a failed rollback result without overwriting or retrying', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const original = await makeAutoEnvelope('original');
      const damaged = await makeDamagedEnvelope('damaged');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: original,
      });
      const rollbackSpy = vi
        .spyOn(storage, 'runT3RollbackIfCurrent')
        .mockResolvedValue({
          ok: false,
          kind: 'failed',
          code: 'WRITE_FAILED',
          error: new Error('synthetic rollback failure'),
        });
      try {
        const result = await runSaveTx(storage, {
          slotId: 'auto_1',
          expectation: {
            mode: 'expectedExisting',
            snapshotCanonical: canonicalJson(original),
            snapshotRawEnvelope: original,
          },
          nextEnvelope: damaged,
        });
        expect(result).toMatchObject({
          ok: false,
          stage: 'T3',
          readBack: { kind: 'damaged_next' },
          rollback: { ok: false, kind: 'failed', code: 'WRITE_FAILED' },
        });
      } finally {
        rollbackSpy.mockRestore();
      }
      expect(await storage.readRaw('auto_1')).toEqual(damaged);
    });
  });

  it('beforeT4FinalRead race yields T4 content_changed/missing/unreadable and preserves final raw', async () => {
    for (const mode of ['changed', 'missing', 'unreadable'] as const) {
      await withTestExperimentStorage(async ({ storage, capturedIndexedDB }) => {
        const next = await makeAutoEnvelope('next');
        const competing = await makeAutoEnvelope('competing');
        let afterT4Called = false;
        const result = await runSaveTx(
          storage,
          {
            slotId: 'auto_1',
            expectation: { mode: 'expectedAbsent' },
            nextEnvelope: next,
          },
          {
            beforeT4FinalRead: async () => {
              if (mode === 'changed') await putRaw(capturedIndexedDB, competing);
              else if (mode === 'missing') await deleteRaw(capturedIndexedDB, 'auto_1');
              else await putRaw(capturedIndexedDB, { slotId: 'auto_1', value: Number.NaN });
            },
            afterT4FinalRead: () => {
              afterT4Called = true;
            },
          },
        );
        expect(result.stage).toBe('T4');
        if (result.stage === 'T4' && !result.ok) {
          expect(result.readBack).toEqual({ kind: 'valid_next' });
          expect(result.result).toMatchObject({
            ok: false,
            kind: 'conflict',
            code: 'SLOT_CHANGED_AFTER_WRITE',
            reason: mode === 'changed' ? 'content_changed' : mode === 'missing' ? 'missing' : 'unreadable',
          });
        } else {
          throw new Error('expected T4 failure');
        }
        expect(afterT4Called).toBe(true);
        const raw = await storage.readRaw('auto_1');
        if (mode === 'missing') expect(raw).toBeUndefined();
        else if (mode === 'changed') expect(raw).toEqual(competing);
        else expect(raw).toEqual({ slotId: 'auto_1', value: Number.NaN });
      });
    }
  });

  it('T3 and T4 convenience wrappers delegate to storage methods and validate brand', async () => {
    await withTestExperimentStorage(async ({ storage }) => {
      const next = await makeAutoEnvelope('next');
      await runT2Cas(storage, {
        slotId: 'auto_1',
        expectation: { mode: 'expectedAbsent' },
        nextEnvelope: next,
      });
      await expect(
        runT3ReadBack(storage, {
          slotId: 'auto_1',
          expectedNextCanonical: canonicalJson(next),
        }),
      ).resolves.toEqual({ kind: 'valid_next' });
      await expect(
        runT4FinalRead(storage, {
          slotId: 'auto_1',
          expectedCanonical: canonicalJson(next),
        }),
      ).resolves.toEqual({ ok: true, finalRaw: next });
      await expect(
        runT3RollbackIfCurrent(storage, {
          slotId: 'auto_1',
          expectedNextCanonical: canonicalJson(next),
          originalEnvelope: null,
        }),
      ).resolves.toEqual({ ok: true, action: 'deleted' });
    });

    const fakeStorage = { dbName: EXP_DB_NAME } as unknown as ExperimentStorage;
    for (const call of [
      () => runT2Cas(fakeStorage, { slotId: 'auto_1', expectation: { mode: 'expectedAbsent' }, nextEnvelope: {} as SaveEnvelope }),
      () => runT3ReadBack(fakeStorage, { slotId: 'auto_1', expectedNextCanonical: '' }),
      () => runT3RollbackIfCurrent(fakeStorage, { slotId: 'auto_1', expectedNextCanonical: '', originalEnvelope: null }),
      () => runT4FinalRead(fakeStorage, { slotId: 'auto_1', expectedCanonical: '' }),
      () => runSaveTx(fakeStorage, { slotId: 'auto_1', expectation: { mode: 'expectedAbsent' }, nextEnvelope: {} as SaveEnvelope }),
    ]) {
      await expect(call()).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof Error &&
          'code' in error &&
          (error as { code?: unknown }).code === 'INVALID_EXPERIMENT_STORAGE'
        );
      });
    }
  });
});
