import { expect, test, type Page } from '@playwright/test';

const EXP_DB_NAME = 'daodao_changsheng_p2a_save_exp';
const MODULE_URL = '/src/app/save/slotLocks.ts';

async function installIdbSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = { open: [] as Array<{ name: string; version: number | null }>, deleted: [] as string[] };
    (window as any).__p2aIdbSpy = state;
    const proto = (window as any).IDBFactory.prototype;
    const rawOpen = proto.open;
    proto.open = function (this: IDBFactory, name: string, version?: number) {
      state.open.push({
        name: String(name),
        version: typeof version === 'number' ? version : null,
      });
      return version === undefined ? rawOpen.call(this, name) : rawOpen.call(this, name, version);
    };
    const rawDelete = proto.deleteDatabase;
    proto.deleteDatabase = function (this: IDBFactory, name: string) {
      state.deleted.push(String(name));
      return rawDelete.call(this, name);
    };
  });
}

async function openCoordinatorPage(page: Page, bcEnabled = true): Promise<void> {
  await installIdbSpy(page);
  await page.goto(MODULE_URL);
  await page.waitForFunction(
    () =>
      typeof indexedDB !== 'undefined' &&
      typeof BroadcastChannel === 'function' &&
      typeof navigator !== 'undefined',
  );
  await page.evaluate(async (useBc: boolean) => {
    const load = (url: string) => import(url);
    const exp = await load('/src/app/save/experiment/expStorage.ts');
    const fmt = await load('/src/app/save/format.ts');
    const svc = await load('/src/app/save/saveCoordinator.ts');
    const bc = await load('/src/app/save/broadcast.ts');
    const locksMod = await load('/src/app/save/slotLocks.ts');
    const fixture = await (await fetch('/tests/fixtures/ending-v1.json')).json();
    const { checksum: _ignored, ...base } = fixture;
    const expDb = 'daodao_changsheng_p2a_save_exp';
    const storage = exp.createExperimentStorage();
    const locks = locksMod.createBrowserLockProvider();
    const notifier = bc.createBroadcastSaveNotifier({ enabled: useBc });
    const events: Array<{ slotId: string; revisionState: string | null }> = [];
    notifier.subscribe((event: any) => {
      events.push({ slotId: event.slotId, revisionState: event.revision?.state ?? null });
    });
    const coord = svc.createSaveCoordinator({ storage, locks, notifier });

    const rawPut = async (raw: unknown): Promise<void> => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(expDb, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('saves')) {
            request.result.createObjectStore('saves', { keyPath: 'slotId' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('open failed'));
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').put(raw);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('put failed'));
          tx.onabort = () => reject(tx.error ?? new Error('put aborted'));
        });
      } finally {
        db.close();
      }
    };
    const rawDelete = async (slotId: string): Promise<void> => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(expDb, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('saves')) {
            request.result.createObjectStore('saves', { keyPath: 'slotId' });
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('open failed'));
      });
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').delete(slotId);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error ?? new Error('delete failed'));
          tx.onabort = () => reject(tx.error ?? new Error('delete aborted'));
        });
      } finally {
        db.close();
      }
    };

    const makeEnvelope = async (
      slotId: string,
      slotKind: string,
      tag: string,
      updatedAt?: string,
    ): Promise<any> => {
      return fmt.sealEnvelope({
        ...base,
        slotId,
        slotKind,
        saveId: `sv_s6_${tag}`,
        ...(updatedAt ? { updatedAt } : {}),
      });
    };
    const seedEnvelope = async (
      slotId: string,
      slotKind: string,
      tag: string,
      updatedAt?: string,
    ): Promise<any> => {
      const env = await makeEnvelope(slotId, slotKind, tag, updatedAt);
      await rawPut(env);
      return env;
    };
    const resultSummary = (result: any): any => {
      if (result.ok) {
        return {
          ok: true,
          status: result.status,
          checkpoints: result.checkpoints,
          targetSlotId: result.targetSlotId,
          activeSlotId: result.activeSlotId,
        };
      }
      return {
        ok: false,
        code: result.code,
        reason: result.reason,
        stage: result.stage,
        checkpoints: result.checkpoints,
        message: result.message,
        saveTxStage: result.saveTx?.stage,
        readBack: result.saveTx?.readBack?.kind,
        rollback: result.saveTx?.rollback?.ok
          ? result.saveTx.rollback.action
          : result.saveTx?.rollback?.kind,
      };
    };
    const state = (): any => {
      const runtime = coord.getRuntime();
      if (!runtime) return { runtime: null, events: [...events] };
      return {
        runtime: {
          activeSlotId: runtime.activeSlotId,
          sessionStale: runtime.sessionStale,
          loadedSaveId: runtime.loadedRevision.saveId,
          loadedCanonical: runtime.loadedRevision.canonicalEnvelope,
          clock: runtime.committedWorld.clock.absoluteDay,
          baseline: Object.fromEntries(
            Object.entries(runtime.autoBaseline).map(([slotId, rev]: any) => [
              slotId,
              rev.state === 'valid'
                ? {
                    state: 'valid',
                    revisionDigest: rev.revisionDigest,
                    saveId: rev.token.saveId,
                    updatedAt: rev.token.updatedAt,
                    checksumDigest: rev.token.checksumDigest,
                  }
                : rev,
            ]),
          ),
        },
        events: [...events],
      };
    };

    (window as any).__s6 = {
      coord,
      storage,
      notifier,
      events,
      makeEnvelope,
      seedEnvelope,
      seedRaw: rawPut,
      deleteSlot: rawDelete,
      publish: (slotId: string) =>
        notifier.publish({ slotId, revision: { state: 'valid' } }),
      raw: async (slotId: string) => storage.readRaw(slotId),
      state,
      async load(slotId: string, deadlineMs?: number): Promise<any> {
        const result = await coord.loadSession(
          slotId,
          deadlineMs ? { deadlineMs } : undefined,
        );
        return {
          ...resultSummary(result),
          stale: result.ok ? result.stale : undefined,
          baselineStates: result.ok
            ? Object.fromEntries(
                Object.entries(result.autoBaseline).map(([id, rev]: any) => [id, rev.state]),
              )
            : undefined,
        };
      },
      async run(count = 1, deadlineMs?: number): Promise<any> {
        const driver = {
          async run({ initialDraft, checkpoint }: any) {
            for (let index = 0; index < count; index += 1) {
              initialDraft.clock.absoluteDay += 1;
              await checkpoint(initialDraft, index);
            }
            return { ok: true as const };
          },
        };
        return resultSummary(
          await coord.runCommand(
            { type: 's6-multitab-noop' },
            driver,
            deadlineMs ? { deadlineMs } : undefined,
          ),
        );
      },
      async saveQuick(): Promise<any> {
        return resultSummary(await coord.saveQuick());
      },
      async saveManual(slotId: string): Promise<any> {
        return resultSummary(await coord.saveManual(slotId));
      },
      async cleanup(): Promise<any> {
        const cleanup = await storage.cleanupExperimentStorage();
        notifier.close();
        return cleanup;
      },
    };
  }, bcEnabled);
}

async function waitForEvents(page: Page, count: number): Promise<void> {
  await page.waitForFunction((n) => (window as any).__s6.events.length >= n, count);
}

async function cleanupPage(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await (window as any).__s6.cleanup();
  });
}

function assertOnlyExperimentDb(spy: {
  open: Array<{ name: string; version: number | null }>;
  deleted: string[];
}): void {
  expect(spy.open.length).toBeGreaterThan(0);
  expect(spy.open.every((call) => call.name === EXP_DB_NAME)).toBe(true);
  expect(spy.deleted.every((name) => name === EXP_DB_NAME)).toBe(true);
  expect(spy.open.some((call) => call.name === 'daodao_changsheng')).toBe(false);
  expect(spy.deleted.some((name) => name === 'daodao_changsheng')).toBe(false);
}

test.describe('S6 real Chrome multi-tab coordinator / BroadcastChannel matrix', () => {
  test('B1 + BC notification: BC message is advisory only; next formal gate stales unchanged manual session', async ({
    context,
  }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageA.evaluate(() => (window as any).__s6.seedEnvelope('manual_1', 'manual', 'manual'));
    expect(await pageA.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
      baselineStates: { auto_1: 'absent', auto_2: 'absent', auto_3: 'absent' },
    });
    expect(await pageB.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    const bBefore = await pageB.evaluate(() => (window as any).__s6.state());
    expect(await pageA.evaluate(() => (window as any).__s6.run(1))).toMatchObject({
      ok: true,
      checkpoints: 1,
    });
    await waitForEvents(pageB, 1);
    const bAfterNotice = await pageB.evaluate(() => (window as any).__s6.state());
    expect(bAfterNotice.events).toHaveLength(1);
    expect(bAfterNotice.events[0].slotId).toBe('auto_1');
    // Notification alone must not set stale or mutate memory before formal gate.
    expect(bAfterNotice.runtime.sessionStale).toBe(false);
    expect(bAfterNotice.runtime).toEqual(bBefore.runtime);

    const stale = await pageB.evaluate(() => (window as any).__s6.run(1));
    expect(stale).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
      checkpoints: 0,
    });
    const bAfterGate = await pageB.evaluate(() => (window as any).__s6.state());
    expect(bAfterGate.runtime.sessionStale).toBe(true);
    expect(bAfterGate.runtime.activeSlotId).toBe('manual_1');
    expect(bAfterGate.runtime.baseline).toEqual(bBefore.runtime.baseline);
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_2'))).toBeUndefined();
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_3'))).toBeUndefined();

    const spyB = await pageB.evaluate(() => (window as any).__p2aIdbSpy);
    const cleanup = await pageA.evaluate(() => (window as any).__s6.cleanup());
    expect(cleanup).toEqual({ ok: true, method: 'deleteDatabase', dbName: EXP_DB_NAME });
    assertOnlyExperimentDb(spyB);
    await pageA.close();
    await pageB.close();
  });

  test('B2: auto-loaded session with unchanged active slot still stales when another tab writes a different auto slot', async ({
    context,
  }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageA.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('auto_1', 'auto', 'a1', '2026-01-02T00:00:00.000Z');
      await s.seedEnvelope('auto_2', 'auto', 'a2', '2026-01-01T00:00:00.000Z');
      await s.seedEnvelope('auto_3', 'auto', 'a3', '2026-01-03T00:00:00.000Z');
    });
    expect(await pageA.evaluate(() => (window as any).__s6.load('auto_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    expect(await pageB.evaluate(() => (window as any).__s6.load('auto_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    const aBefore = await pageA.evaluate(() => (window as any).__s6.state());
    expect(await pageA.evaluate(() => (window as any).__s6.run(1))).toMatchObject({
      ok: true,
      checkpoints: 1,
    });
    const aAfter = await pageA.evaluate(() => (window as any).__s6.state());
    expect(aAfter.runtime.activeSlotId).toBe('auto_2');
    expect(aAfter.runtime.baseline.auto_1).toEqual(aBefore.runtime.baseline.auto_1);
    expect(aAfter.runtime.baseline.auto_2).not.toEqual(aBefore.runtime.baseline.auto_2);
    const stale = await pageB.evaluate(() => (window as any).__s6.run(1));
    expect(stale).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
      checkpoints: 0,
    });
    const bState = await pageB.evaluate(() => (window as any).__s6.state());
    expect(bState.runtime.activeSlotId).toBe('auto_1');
    expect(bState.runtime.sessionStale).toBe(true);
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_3'))).toBeDefined();
    const spyB = await pageB.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageA);
    assertOnlyExperimentDb(spyB);
    await pageA.close();
    await pageB.close();
  });

  test('B3: two tabs running simultaneous autosave commands under real Web Locks commit at most one timeline', async ({
    context,
  }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageA.evaluate(() => (window as any).__s6.seedEnvelope('manual_1', 'manual', 'manual'));
    expect(await pageA.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
    });
    expect(await pageB.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
    });
    const [resultA, resultB] = await Promise.all([
      pageA.evaluate(() => (window as any).__s6.run(1)),
      pageB.evaluate(() => (window as any).__s6.run(1)),
    ]);
    const results = [resultA, resultB];
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toHaveLength(1);
    expect(results.find((result) => !result.ok)).toMatchObject({
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
      checkpoints: 0,
    });
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_1'))).toBeDefined();
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_2'))).toBeUndefined();
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_3'))).toBeUndefined();
    const cleanup = await pageA.evaluate(() => (window as any).__s6.cleanup());
    expect(cleanup).toEqual({ ok: true, method: 'deleteDatabase', dbName: EXP_DB_NAME });
    await pageA.close();
    await pageB.close();
  });

  test('A + BC-3/BC-4: external non-target write stales only at formal gate; BC restore does not clear sticky stale; reload recovers', async ({
    context,
  }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    const originalAuto3 = await pageA.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('manual_1', 'manual', 'manual');
      await s.seedEnvelope('auto_1', 'auto', 'a1', '2026-01-01T00:00:00.000Z');
      await s.seedEnvelope('auto_2', 'auto', 'a2', '2026-01-02T00:00:00.000Z');
      return s.seedEnvelope('auto_3', 'auto', 'a3', '2026-01-03T00:00:00.000Z');
    });
    expect(await pageA.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    const before = await pageA.evaluate(() => (window as any).__s6.state());

    // External non-target auto_3 write + BC hint; A must remain non-stale until formal gate.
    await pageB.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('auto_3', 'auto', 'a3-external', '2026-01-04T00:00:00.000Z');
      s.publish('auto_3');
    });
    await waitForEvents(pageA, 1);
    const afterHint = await pageA.evaluate(() => (window as any).__s6.state());
    expect(afterHint.runtime.sessionStale).toBe(false);
    expect(afterHint.runtime).toEqual(before.runtime);
    const stale = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(stale).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
      checkpoints: 0,
    });
    const afterGate = await pageA.evaluate(() => (window as any).__s6.state());
    expect(afterGate.runtime.sessionStale).toBe(true);
    expect(afterGate.runtime.activeSlotId).toBe('manual_1');
    expect(afterGate.runtime.baseline).toEqual(before.runtime.baseline);

    // BC-4: restoring original X after formal stale does not clear sticky stale.
    await pageB.evaluate(async (raw) => {
      await (window as any).__s6.seedRaw(raw);
      (window as any).__s6.publish('auto_3');
    }, originalAuto3);
    await waitForEvents(pageA, 2);
    const stillStale = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(stillStale).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
    });
    expect((await pageA.evaluate(() => (window as any).__s6.state())).runtime.sessionStale).toBe(
      true,
    );

    // Full reload rebuilds a new baseline and clears sticky stale.
    expect(await pageA.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    expect(await pageA.evaluate(() => (window as any).__s6.run(0))).toMatchObject({ ok: true });
    const spyB = await pageB.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageA);
    assertOnlyExperimentDb(spyB);
    await pageA.close();
    await pageB.close();
  });

  test('ABA BC-1/BC-2: X→Y→X before gate passes identically with BC enabled and disabled; notices do not stale', async ({
    context,
  }) => {
    const pageBc = await context.newPage();
    const pageNoBc = await context.newPage();
    const pageExternal = await context.newPage();
    await openCoordinatorPage(pageBc, true);
    await openCoordinatorPage(pageNoBc, false);
    await openCoordinatorPage(pageExternal, true);
    const originalX = await pageBc.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('manual_1', 'manual', 'manual');
      return s.seedEnvelope('auto_1', 'auto', 'x', '2026-01-01T00:00:00.000Z');
    });
    expect(await pageBc.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    expect(await pageNoBc.evaluate(() => (window as any).__s6.load('manual_1'))).toMatchObject({
      ok: true,
      stale: false,
    });
    const before = await pageBc.evaluate(() => (window as any).__s6.state());

    await pageExternal.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('auto_1', 'auto', 'y', '2026-01-02T00:00:00.000Z');
      s.publish('auto_1');
    });
    await waitForEvents(pageBc, 1);
    await pageExternal.evaluate(async (rawX) => {
      await (window as any).__s6.seedRaw(rawX);
      (window as any).__s6.publish('auto_1');
    }, originalX);
    await waitForEvents(pageBc, 2);

    const bcState = await pageBc.evaluate(() => (window as any).__s6.state());
    expect(bcState.events.length).toBeGreaterThanOrEqual(2);
    expect(bcState.runtime.sessionStale).toBe(false);
    expect(bcState.runtime).toEqual(before.runtime);
    const noBcState = await pageNoBc.evaluate(() => (window as any).__s6.state());
    expect(noBcState.events).toHaveLength(0);
    expect(noBcState.runtime.sessionStale).toBe(false);

    expect(await pageBc.evaluate(() => (window as any).__s6.run(0))).toMatchObject({
      ok: true,
      checkpoints: 0,
    });
    expect(await pageNoBc.evaluate(() => (window as any).__s6.run(0))).toMatchObject({
      ok: true,
      checkpoints: 0,
    });
    expect(await pageBc.evaluate(() => (window as any).__s6.raw('auto_1'))).toEqual(originalX);
    const spyNoBc = await pageNoBc.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageBc);
    assertOnlyExperimentDb(spyNoBc);
    await pageBc.close();
    await pageNoBc.close();
    await pageExternal.close();
  });

  test('AUTO-A/B/C/D and stable-invalid baseline in real Chrome', async ({ context }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageA.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('manual_1', 'manual', 'manual');
      await s.seedRaw({ slotId: 'auto_1', broken: 1 });
      await s.seedRaw({ slotId: 'auto_2', broken: 2 });
      await s.seedRaw({ slotId: 'auto_3', broken: 3 });
    });
    const loaded = await pageA.evaluate(() => (window as any).__s6.load('manual_1'));
    expect(loaded).toMatchObject({
      ok: true,
      stale: false,
      baselineStates: { auto_1: 'invalid', auto_2: 'invalid', auto_3: 'invalid' },
    });
    const before = await pageA.evaluate(() => (window as any).__s6.state());
    const unavailable = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(unavailable).toMatchObject({
      ok: false,
      code: 'AUTO_TARGET_UNAVAILABLE',
      checkpoints: 0,
    });
    const afterUnavailable = await pageA.evaluate(() => (window as any).__s6.state());
    expect(afterUnavailable.runtime.sessionStale).toBe(false);
    expect(afterUnavailable.runtime).toEqual(before.runtime);
    expect(await pageA.evaluate(() => (window as any).__s6.raw('auto_1'))).toEqual({
      slotId: 'auto_1',
      broken: 1,
    });

    const quick = await pageA.evaluate(() => (window as any).__s6.saveQuick());
    expect(quick).toMatchObject({ ok: true, targetSlotId: 'quick_1' });
    const afterQuick = await pageA.evaluate(() => (window as any).__s6.state());
    expect(afterQuick.runtime.activeSlotId).toBe('quick_1');
    expect(afterQuick.runtime.baseline).toEqual(before.runtime.baseline);

    await pageB.evaluate(async () => {
      const s = (window as any).__s6;
      await s.deleteSlot('auto_1');
      s.publish('auto_1');
    });
    await waitForEvents(pageA, 1);
    const stale = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(stale).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_mismatch',
    });
    const reloaded = await pageA.evaluate(() => (window as any).__s6.load('manual_1'));
    expect(reloaded).toMatchObject({
      ok: true,
      stale: false,
      baselineStates: { auto_1: 'absent', auto_2: 'invalid', auto_3: 'invalid' },
    });
    const executed = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(executed).toMatchObject({ ok: true, checkpoints: 1 });
    const finalState = await pageA.evaluate(() => (window as any).__s6.state());
    expect(finalState.runtime.activeSlotId).toBe('auto_1');
    expect(finalState.runtime.baseline.auto_1.state).toBe('valid');
    expect(finalState.runtime.baseline.auto_2.state).toBe('invalid');

    const spyA = await pageA.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageA);
    assertOnlyExperimentDb(spyA);
    await pageA.close();
    await pageB.close();
  });

  test('invalid/unreadable auto baseline is fail-closed until fixed + full reload in real Chrome', async ({
    context,
  }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageA.evaluate(async () => {
      const s = (window as any).__s6;
      await s.seedEnvelope('manual_1', 'manual', 'manual');
      await s.seedEnvelope('auto_1', 'auto', 'a1');
      await s.seedRaw({ slotId: 'auto_2', broken: true });
      await s.seedRaw({ slotId: 'auto_3', value: Number.NaN });
    });
    const loaded = await pageA.evaluate(() => (window as any).__s6.load('manual_1'));
    expect(loaded).toMatchObject({
      ok: true,
      stale: true,
      baselineStates: { auto_1: 'valid', auto_2: 'invalid', auto_3: 'unreadable' },
    });
    const blocked = await pageA.evaluate(() => (window as any).__s6.run(1));
    expect(blocked).toMatchObject({
      ok: false,
      code: 'SESSION_STALE',
      reason: 'auto_unreadable',
      checkpoints: 0,
    });
    await pageB.evaluate(async () => {
      const s = (window as any).__s6;
      await s.deleteSlot('auto_3');
      s.publish('auto_3');
    });
    await waitForEvents(pageA, 1);
    // Even after a BC hint, the stale session is not auto-cleared.
    expect(
      (await pageA.evaluate(() => (window as any).__s6.run(0))).code,
    ).toBe('SESSION_STALE');
    const reloaded = await pageA.evaluate(() => (window as any).__s6.load('manual_1'));
    expect(reloaded).toMatchObject({
      ok: true,
      stale: false,
      baselineStates: { auto_1: 'valid', auto_2: 'invalid', auto_3: 'absent' },
    });
    expect(await pageA.evaluate(() => (window as any).__s6.run(1))).toMatchObject({
      ok: true,
      checkpoints: 1,
    });
    const spyA = await pageA.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageA);
    assertOnlyExperimentDb(spyA);
    await pageA.close();
    await pageB.close();
  });

  test('without Web Locks the coordinator fails closed SAFE_READ_ONLY and writes nothing', async ({
    browser,
  }) => {
    const noLocksContext = await browser.newContext();
    await noLocksContext.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'locks', { configurable: true, value: undefined });
      } catch {
        // If shadowing is refused, this test will fail rather than claim coverage.
      }
    });
    const page = await noLocksContext.newPage();
    await openCoordinatorPage(page, false);
    await page.evaluate(() => (window as any).__s6.seedEnvelope('manual_1', 'manual', 'manual'));
    const loaded = await page.evaluate(() => (window as any).__s6.load('manual_1'));
    expect(loaded).toMatchObject({ ok: false, code: 'SAFE_READ_ONLY' });
    expect(await page.evaluate(() => (window as any).__s6.state())).toMatchObject({
      runtime: null,
    });
    expect(await page.evaluate(() => (window as any).__s6.raw('auto_1'))).toBeUndefined();
    const spy = await page.evaluate(() => (window as any).__p2aIdbSpy);
    expect(spy.open.every((call: { name: string }) => call.name === EXP_DB_NAME)).toBe(true);
    await cleanupPage(page);
    await noLocksContext.close();
  });

  test('closing a page holding a Web Lock releases it for the next tab', async ({ context }) => {
    const pageA = await context.newPage();
    const pageB = await context.newPage();
    await openCoordinatorPage(pageA);
    await openCoordinatorPage(pageB);
    await pageB.evaluate(() => (window as any).__s6.seedEnvelope('manual_1', 'manual', 'manual'));
    await pageA.evaluate(async () => {
      const moduleUrl: string = '/src/app/save/slotLocks.ts';
      const mod = await import(moduleUrl);
      const locks = mod.createBrowserLockProvider();
      const hold: any = { acquired: false, release: null };
      (window as any).__s6Hold = hold;
      mod
        .withSlotWriteLocks(
          locks,
          ['auto_1'],
          async () => {
            hold.acquired = true;
            await new Promise<void>((resolve) => {
              hold.release = resolve;
            });
          },
          { deadlineMs: 8000 },
        )
        .catch(() => undefined);
    });
    await pageA.waitForFunction(() => (window as any).__s6Hold?.acquired === true);
    const loading = pageB.evaluate(() => (window as any).__s6.load('manual_1', 6000));
    await new Promise((resolve) => setTimeout(resolve, 150));
    await pageA.close();
    const loaded = await loading;
    expect(loaded).toMatchObject({ ok: true, stale: false });
    const spyB = await pageB.evaluate(() => (window as any).__p2aIdbSpy);
    await cleanupPage(pageB);
    assertOnlyExperimentDb(spyB);
    await pageB.close();
  });
});

