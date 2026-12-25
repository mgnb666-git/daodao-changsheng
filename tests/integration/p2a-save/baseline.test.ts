import * as fs from 'node:fs';
import * as path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  EXP_DB_NAME,
} from '../../../src/app/save/experiment/config';
import {
  EXP_DB_VERSION,
  EXP_SAVE_STORE,
  ExperimentStorageError,
  assertExperimentStorage,
  createExperimentStorage,
} from '../../../src/app/save/experiment/expStorage';
import { buildEnvelope, canonicalJson, sealEnvelope, type SaveEnvelope } from '../../../src/app/save/format';
import { captureAutoBaselineFromStorage } from '../../../src/app/save/saveStorage';
import { selectAutoTarget } from '../../../src/app/save/autoBaseline';
import { deriveRevisionFromRaw } from '../../../src/app/save/revision';
import {
  ExperimentTestGlobalRestoreError,
  withTestExperimentStorage,
} from '../../helpers/p2aSaveHarness';
import { baselineInput, makeWorld } from '../../unit/helpers';

const ROOT = process.cwd();
const FIXTURE_PATH = path.resolve(ROOT, 'tests/fixtures/ending-v1.json');
const EVIDENCE_DIR = path.resolve(ROOT, 'test-results/p2a-save-exp/S2');

const mockControl = vi.hoisted(() => ({ failNextCreate: false }));

vi.mock('../../../src/app/save/experiment/expStorage', async (importOriginal) => {
  const actual = await importOriginal<
    typeof import('../../../src/app/save/experiment/expStorage')
  >();
  return {
    ...actual,
    createExperimentStorage: () => {
      if (mockControl.failNextCreate) {
        mockControl.failNextCreate = false;
        throw new Error('synthetic factory failure');
      }
      return actual.createExperimentStorage();
    },
  };
});

function readFixture(): SaveEnvelope {
  return JSON.parse(fs.readFileSync(FIXTURE_PATH, 'utf8')) as SaveEnvelope;
}

function writeEvidence(name: string, data: unknown): void {
  fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
  fs.writeFileSync(path.join(EVIDENCE_DIR, name), `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

async function makeValidAutoEnvelope(slotId: 'auto_1' | 'auto_2' | 'auto_3'): Promise<SaveEnvelope> {
  const fixture = readFixture();
  const { checksum: ignored, ...rest } = fixture;
  void ignored;
  return sealEnvelope({
    ...rest,
    slotId,
    slotKind: 'auto',
    saveId: `sv_s2_seed_${slotId}`,
  });
}

function installFactorySpy(factory: IDBFactory): {
  openCalls: Array<{ name: string; version: number | null }>;
  deleteCalls: Array<{ name: string; version: number | null }>;
} {
  const openCalls: Array<{ name: string; version: number | null }> = [];
  const deleteCalls: Array<{ name: string; version: number | null }> = [];
  const rawOpen = factory.open.bind(factory);
  const rawDelete = factory.deleteDatabase.bind(factory);
  vi.spyOn(factory, 'open').mockImplementation(((
    name: string,
    version?: number,
  ) => {
    openCalls.push({
      name: String(name),
      version: typeof version === 'number' ? version : null,
    });
    return rawOpen(name, version);
  }) as IDBFactory['open']);
  vi.spyOn(factory, 'deleteDatabase').mockImplementation(((
    name: string,
  ) => {
    deleteCalls.push({ name: String(name), version: null });
    return rawDelete(name);
  }) as IDBFactory['deleteDatabase']);
  return { openCalls, deleteCalls };
}

async function openSeedDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(EXP_DB_NAME, EXP_DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EXP_SAVE_STORE)) {
        db.createObjectStore(EXP_SAVE_STORE, { keyPath: 'slotId' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('seed open failed'));
    request.onblocked = () => reject(new Error('seed open blocked'));
  });
}

async function seedRaw(factory: IDBFactory, raws: Record<string, unknown>): Promise<void> {
  const db = await openSeedDatabase(factory);
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(EXP_SAVE_STORE, 'readwrite');
      const store = tx.objectStore(EXP_SAVE_STORE);
      for (const raw of Object.values(raws)) store.put(raw);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('seed tx failed'));
      tx.onabort = () => reject(tx.error ?? new Error('seed tx aborted'));
    });
  } finally {
    db.close();
  }
}

function codeOf(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error instanceof Error && 'code' in error
      ? (error as { code?: unknown }).code
      : error;
  }
  return null;
}

describe('S2 experiment storage adapter and complete auto baseline', () => {
  it('S2-ISO-01/02: uses only captured EXP DB, reads fixture raw, cleans only EXP DB, ignores sentinel', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const fixture = readFixture();
    let observed: Record<string, unknown> | undefined;

    const outcome = await withTestExperimentStorage(async (ctx) => {
      expect(globalThis.indexedDB).toBe(ctx.capturedIndexedDB);
      expect(createExperimentStorage.length).toBe(0);
      expect(ctx.storage.dbName).toBe(EXP_DB_NAME);
      expect(() => assertExperimentStorage(ctx.storage)).not.toThrow();

      const calls = installFactorySpy(ctx.capturedIndexedDB);
      await seedRaw(ctx.capturedIndexedDB, { manual_1: fixture });

      const sentinel = {
        open: vi.fn(),
        deleteDatabase: vi.fn(),
      };
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: sentinel,
      });

      const raw = await ctx.storage.readRaw('manual_1');
      expect(raw).toEqual(fixture);
      expect(raw).not.toBe(fixture);
      expect(await ctx.storage.readRaw('auto_1')).toBeUndefined();
      expect(await ctx.storage.readRaw('auto_1')).not.toBeNull();

      const fixtureCanonical = canonicalJson(fixture);
      const t2Result = await ctx.storage.runT2Cas({
        slotId: 'auto_2',
        expectation: {
          mode: 'expectedExisting',
          snapshotCanonical: fixtureCanonical,
          snapshotRawEnvelope: fixture,
        },
        nextEnvelope: fixture,
      });
      expect(t2Result).toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED',
        reason: 'missing',
      });
      const t3ReadBack = await ctx.storage.runT3ReadBack({
        slotId: 'auto_2',
        expectedNextCanonical: fixtureCanonical,
      });
      expect(t3ReadBack).toEqual({ kind: 'missing' });
      const t4FinalRead = await ctx.storage.runT4FinalRead({
        slotId: 'auto_2',
        expectedCanonical: fixtureCanonical,
      });
      expect(t4FinalRead).toEqual({
        ok: false,
        kind: 'conflict',
        code: 'SLOT_CHANGED_AFTER_WRITE',
        reason: 'missing',
      });

      const cleanup = await ctx.storage.cleanupExperimentStorage();

      expect(cleanup).toEqual({
        ok: true,
        method: 'deleteDatabase',
        dbName: EXP_DB_NAME,
      });
      expect(calls.openCalls.length).toBeGreaterThan(0);
      expect(calls.openCalls.every((call) => call.name === EXP_DB_NAME)).toBe(true);
      expect(calls.deleteCalls).toEqual([{ name: EXP_DB_NAME, version: null }]);
      expect(calls.openCalls.some((call) => call.name === 'daodao_changsheng')).toBe(false);
      expect(sentinel.open).not.toHaveBeenCalled();
      expect(sentinel.deleteDatabase).not.toHaveBeenCalled();

      observed = {
        openCalls: calls.openCalls,
        deleteCalls: calls.deleteCalls,
        atLeastOneExperimentOpen: calls.openCalls.length > 0,
        allOpensAreExperimentDb: calls.openCalls.every((call) => call.name === EXP_DB_NAME),
        fixtureSlot: fixture.slotId,
        t2Result,
        t3ReadBack,
        t4FinalRead,
        cleanup,
        sentinelOpenCalls: sentinel.open.mock.calls.length,
        sentinelDeleteCalls: sentinel.deleteDatabase.mock.calls.length,
        hasP1DbAccess: false,
      };
      return 'isolated';
    });

    writeEvidence('s2-isolation.json', observed);
    expect(outcome).toBe('isolated');
    expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(originalDescriptor);
  });

  it('captures a complete three-slot baseline and does not write any slot', async () => {
    const validAuto = await makeValidAutoEnvelope('auto_1');
    const invalidRaw = { slotId: 'auto_2', broken: true };

    await withTestExperimentStorage(async (ctx) => {
      const calls = installFactorySpy(ctx.capturedIndexedDB);
      await seedRaw(ctx.capturedIndexedDB, { auto_1: validAuto, auto_2: invalidRaw });
      const writeCalls = [
        vi.spyOn(ctx.storage, 'runT2Cas'),
        vi.spyOn(ctx.storage, 'runT3ReadBack'),
        vi.spyOn(ctx.storage, 'runT3RollbackIfCurrent'),
        vi.spyOn(ctx.storage, 'runT4FinalRead'),
      ];

      const baseline = await captureAutoBaselineFromStorage(ctx.storage);
      expect(Object.keys(baseline).sort()).toEqual(['auto_1', 'auto_2', 'auto_3']);
      expect(baseline.auto_1.state).toBe('valid');
      expect(baseline.auto_2).toMatchObject({ state: 'invalid', reason: 'bad_shape' });
      expect(baseline.auto_3).toEqual({ state: 'absent' });
      expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_3' });
      for (const spy of writeCalls) expect(spy).not.toHaveBeenCalled();

      expect(await ctx.storage.readRaw('auto_1')).toEqual(validAuto);
      expect(await ctx.storage.readRaw('auto_2')).toEqual(invalidRaw);
      expect(await ctx.storage.readRaw('auto_3')).toBeUndefined();
      expect(calls.openCalls.every((call) => call.name === EXP_DB_NAME)).toBe(true);
      expect(calls.deleteCalls.every((call) => call.name === EXP_DB_NAME)).toBe(true);

      writeEvidence('s2-baseline.json', {
        keys: Object.keys(baseline).sort(),
        auto1State: baseline.auto_1.state,
        auto2State: baseline.auto_2.state,
        auto2Reason: baseline.auto_2.state === 'invalid' ? baseline.auto_2.reason : null,
        auto3State: baseline.auto_3.state,
        autoTarget: selectAutoTarget(baseline),
        writeMethodsCalled: writeCalls.map((spy) => spy.mock.calls.length),
      });
      await ctx.storage.cleanupExperimentStorage();
    });
  });

  it('maps raw P1 v1 normal/ending envelopes and read errors without treating them as absent', async () => {
    const normal = await buildEnvelope(
      makeWorld(baselineInput(), 's2-normal-p1-envelope'),
      'auto_1',
      'auto',
      null,
      0,
    );
    const fixture = readFixture();
    const malformedAuto = { ...fixture, slotId: 'auto_2' };

    await withTestExperimentStorage(async (ctx) => {
      installFactorySpy(ctx.capturedIndexedDB);
      await seedRaw(ctx.capturedIndexedDB, {
        auto_1: normal,
        auto_2: malformedAuto,
        manual_1: fixture,
      });
      const originalReadRaw = ctx.storage.readRaw.bind(ctx.storage);
      vi.spyOn(ctx.storage, 'readRaw').mockImplementation(async (slotId: string) => {
        if (slotId === 'auto_3') throw new Error('synthetic read failure');
        return originalReadRaw(slotId);
      });

      const baseline = await captureAutoBaselineFromStorage(ctx.storage);
      expect(Object.keys(baseline).sort()).toEqual(['auto_1', 'auto_2', 'auto_3']);
      expect(baseline.auto_1).toMatchObject({ state: 'valid' });
      if (baseline.auto_1.state === 'valid') {
        expect(baseline.auto_1.token.slotId).toBe('auto_1');
        expect(baseline.auto_1.revisionDigest).toMatch(/^[0-9a-f]{64}$/);
      }
      expect(baseline.auto_2).toMatchObject({ state: 'invalid', reason: 'slot_mismatch' });
      expect(baseline.auto_3).toEqual({ state: 'unreadable', reason: 'read_error' });
      expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_1' });
      expect(await ctx.storage.readRaw('manual_1')).toEqual(fixture);

      writeEvidence('s2-p1-envelope-and-read-error.json', {
        normalEnvelopeValid: baseline.auto_1.state === 'valid',
        normalEndingLabelUndefined:
          Object.prototype.hasOwnProperty.call(normal.meta, 'endingLabel') &&
          normal.meta.endingLabel === undefined,
        malformedAutoState: baseline.auto_2.state,
        malformedAutoReason:
          baseline.auto_2.state === 'invalid' ? baseline.auto_2.reason : null,
        readErrorState: baseline.auto_3.state,
        readErrorReason:
          baseline.auto_3.state === 'unreadable' ? baseline.auto_3.reason : null,
        autoTarget: selectAutoTarget(baseline),
      });
      await ctx.storage.cleanupExperimentStorage();
    });
  });

  it('maps unsafe raw to unreadable fingerprint_error and never to absent', async () => {
    const unsafeRaw = { slotId: 'auto_1', value: Number.NaN };
    await withTestExperimentStorage(async (ctx) => {
      installFactorySpy(ctx.capturedIndexedDB);
      await seedRaw(ctx.capturedIndexedDB, { auto_1: unsafeRaw });

      const raw = await ctx.storage.readRaw('auto_1');
      const revision = await deriveRevisionFromRaw(raw, 'auto_1');
      expect(revision).toEqual({ state: 'unreadable', reason: 'fingerprint_error' });

      const baseline = await captureAutoBaselineFromStorage(ctx.storage);
      expect(baseline.auto_1).toEqual({ state: 'unreadable', reason: 'fingerprint_error' });
      expect(baseline.auto_2).toEqual({ state: 'absent' });
      expect(baseline.auto_3).toEqual({ state: 'absent' });
      expect(selectAutoTarget(baseline)).toEqual({ ok: true, autoTargetSlotId: 'auto_2' });
      writeEvidence('s2-fingerprint-error.json', {
        auto1: baseline.auto_1,
        auto2: baseline.auto_2,
        auto3: baseline.auto_3,
        autoTarget: selectAutoTarget(baseline),
      });
      await ctx.storage.cleanupExperimentStorage();
    });
  });

  it('rejects unregistered objects/clones and fails closed when global indexedDB is unavailable', async () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    try {
      if (originalDescriptor) {
        Reflect.deleteProperty(globalThis, 'indexedDB');
      }

      let missingError: unknown;
      try {
        createExperimentStorage();
      } catch (error) {
        missingError = error;
      }
      expect(missingError).toBeInstanceOf(ExperimentStorageError);
      expect((missingError as ExperimentStorageError).code).toBe(
        'EXPERIMENT_INDEXEDDB_UNAVAILABLE',
      );

      const openSpy = vi.fn();
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: { open: openSpy },
      });
      let incompleteError: unknown;
      try {
        createExperimentStorage();
      } catch (error) {
        incompleteError = error;
      }
      expect((incompleteError as ExperimentStorageError).code).toBe(
        'EXPERIMENT_INDEXEDDB_UNAVAILABLE',
      );
      expect(openSpy).not.toHaveBeenCalled();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'indexedDB', originalDescriptor);
      } else {
        Reflect.deleteProperty(globalThis, 'indexedDB');
      }
    }

    await withTestExperimentStorage(async (ctx) => {
      expect(() => assertExperimentStorage(ctx.storage)).not.toThrow();
      const clone = Object.assign({}, ctx.storage);
      const derived = Object.create(ctx.storage) as unknown;
      const p1Adapter = {
        dbName: EXP_DB_NAME,
        readRaw: async () => undefined,
        runT2Cas: async () => ({ ok: true, kind: 'committed' }),
      };
      for (const candidate of [clone, derived, p1Adapter, {}, null, undefined]) {
        expect(codeOf(() => assertExperimentStorage(candidate))).toBe(
          'INVALID_EXPERIMENT_STORAGE',
        );
      }
      expect(() => assertExperimentStorage(ctx.storage)).not.toThrow();
    });
  });
});

describe('S2 withTestExperimentStorage lifecycle', () => {
  it('keeps fake installed until an async callback resolves, then restores the exact descriptor', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    let insideBeforeAwait = false;
    let insideAfterAwait = false;
    const value = await withTestExperimentStorage(async (ctx) => {
      insideBeforeAwait = globalThis.indexedDB === ctx.capturedIndexedDB;
      await new Promise((resolve) => setTimeout(resolve, 10));
      insideAfterAwait = globalThis.indexedDB === ctx.capturedIndexedDB;
      return 'async-result';
    });
    expect(value).toBe('async-result');
    expect(insideBeforeAwait).toBe(true);
    expect(insideAfterAwait).toBe(true);
    expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(original);
  });

  it('propagates sync throw and Promise rejection after restoring the descriptor', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const syncError = new Error('sync failure');
    await expect(
      withTestExperimentStorage(() => {
        throw syncError;
      }),
    ).rejects.toBe(syncError);
    expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(original);

    const asyncError = new Error('async failure');
    await expect(
      withTestExperimentStorage(async () => {
        throw asyncError;
      }),
    ).rejects.toBe(asyncError);
    expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(original);
  });

  it('restores the global descriptor when the production factory throws after fake install', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    mockControl.failNextCreate = true;
    try {
      await expect(
        withTestExperimentStorage(async () => 'must-not-run'),
      ).rejects.toThrow('synthetic factory failure');
      expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(original);
    } finally {
      mockControl.failNextCreate = false;
    }
  });

  it('restores a pre-existing custom enumerable/writable descriptor exactly', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const sentinel = { open: vi.fn(), deleteDatabase: vi.fn() } as unknown as IDBFactory;
    const sentinelDescriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: false,
      writable: false,
      value: sentinel,
    };
    Object.defineProperty(globalThis, 'indexedDB', sentinelDescriptor);
    try {
      let sawFake = false;
      const result = await withTestExperimentStorage(async (ctx) => {
        sawFake = globalThis.indexedDB === ctx.capturedIndexedDB && globalThis.indexedDB !== sentinel;
        return 'restored-sentinel';
      });
      expect(result).toBe('restored-sentinel');
      expect(sawFake).toBe(true);
      expect(Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')).toEqual(
        sentinelDescriptor,
      );
    } finally {
      if (original) Object.defineProperty(globalThis, 'indexedDB', original);
      else Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });

  it('reports restore failure for the Object.defineProperty path and preserves original error', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    const sentinel = { open: vi.fn(), deleteDatabase: vi.fn() } as unknown as IDBFactory;
    const sentinelDescriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: false,
      writable: false,
      value: sentinel,
    };
    Object.defineProperty(globalThis, 'indexedDB', sentinelDescriptor);
    const actualDefine = Object.defineProperty;
    const originalError = new Error('original pre-existing failure');
    try {
      await expect(
        withTestExperimentStorage(async () => {
          Object.defineProperty = ((
            target: object,
            property: PropertyKey,
            descriptor: PropertyDescriptor,
          ) => {
            if (
              target === globalThis &&
              property === 'indexedDB' &&
              descriptor.value === sentinel
            ) {
              throw new Error('synthetic restore blocked');
            }
            return actualDefine(target, property, descriptor);
          }) as typeof Object.defineProperty;
          throw originalError;
        }),
      ).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof ExperimentTestGlobalRestoreError &&
          error.code === 'EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED' &&
          error.originalError === originalError &&
          error.restoreError instanceof Error
        );
      });
    } finally {
      Object.defineProperty = actualDefine;
      if (original) Object.defineProperty(globalThis, 'indexedDB', original);
      else Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });

  it('reports EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED when delete restore fails and preserves original error', async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');
    if (original !== undefined) {
      // This environment has a pre-existing global indexedDB; use the
      // Object.defineProperty restore-failure path instead of delete.
      const sentinel = { open: vi.fn(), deleteDatabase: vi.fn() } as unknown as IDBFactory;
      Object.defineProperty(globalThis, 'indexedDB', {
        configurable: true,
        enumerable: true,
        writable: true,
        value: sentinel,
      });
      const actualDefine = Object.defineProperty;
      const originalError = new Error('original callback error');
      try {
        await expect(
          withTestExperimentStorage(async () => {
            Object.defineProperty = ((
              target: object,
              property: PropertyKey,
              descriptor: PropertyDescriptor,
            ) => {
              if (target === globalThis && property === 'indexedDB' && descriptor.value === sentinel) {
                throw new Error('synthetic restore blocked');
              }
              return actualDefine(target, property, descriptor);
            }) as typeof Object.defineProperty;
            throw originalError;
          }),
        ).rejects.toSatisfy((error: unknown) => {
          return (
            error instanceof ExperimentTestGlobalRestoreError &&
            error.code === 'EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED' &&
            error.originalError === originalError &&
            error.restoreError instanceof Error
          );
        });
      } finally {
        Object.defineProperty = actualDefine;
        if (original) Object.defineProperty(globalThis, 'indexedDB', original);
        else Reflect.deleteProperty(globalThis, 'indexedDB');
      }
      return;
    }

    const actualDelete = Reflect.deleteProperty;
    const originalError = new Error('original callback error');
    try {
      await expect(
        withTestExperimentStorage(async () => {
          Reflect.deleteProperty = ((target: object, property: PropertyKey) => {
            if (target === globalThis && property === 'indexedDB') return false;
            return actualDelete(target, property);
          }) as typeof Reflect.deleteProperty;
          throw originalError;
        }),
      ).rejects.toSatisfy((error: unknown) => {
        return (
          error instanceof ExperimentTestGlobalRestoreError &&
          error.code === 'EXPERIMENT_TEST_GLOBAL_RESTORE_FAILED' &&
          error.originalError === originalError &&
          error.restoreError instanceof Error
        );
      });
    } finally {
      Reflect.deleteProperty = actualDelete;
      Reflect.deleteProperty(globalThis, 'indexedDB');
    }
  });
});

describe('S2 static isolation checks', () => {
  it('experiment storage/harness do not import/call P1 db helpers or reference the P1 DB name', () => {
    const files = [
      'src/app/save/saveStorage.ts',
      'src/app/save/experiment/expStorage.ts',
      'tests/helpers/p2aSaveHarness.ts',
    ];
    const forbiddenHelpers =
      /\b(?:dbClearAllSaves|openDb|dbDeleteSave|dbPutSave|dbGetSave|dbGetAllSaves)\b/;
    const p1DbImport = /from\s+['"][^'"]*\/db(?:\.ts)?['"]/;
    const p1DbName = /['"]daodao_changsheng['"]/;
    const violations: Array<{ file: string; match: string }> = [];
    for (const file of files) {
      const text = fs.readFileSync(path.resolve(ROOT, file), 'utf8');
      for (const regex of [forbiddenHelpers, p1DbImport, p1DbName]) {
        const match = text.match(regex);
        if (match) violations.push({ file, match: match[0] });
      }
    }
    expect(violations).toEqual([]);
    expect(fs.readFileSync(path.resolve(ROOT, 'src/app/save/experiment/config.ts'), 'utf8'))
      .toContain(EXP_DB_NAME);
  });
});
