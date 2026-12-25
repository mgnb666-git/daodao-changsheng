import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const EXP_DB_NAME = 'daodao_changsheng_p2a_save_exp';
const MODULE_URL = '/src/app/save/slotLocks.ts';

interface IdbSpy {
  open: Array<{ name: string; version: number | null }>;
  deleted: string[];
}

async function openTxPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.addInitScript(() => {
    const state: IdbSpy = { open: [], deleted: [] };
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
  await page.goto(MODULE_URL);
  await page.waitForFunction(() => typeof indexedDB !== 'undefined' && Boolean(IDBFactory));
  return page;
}

function assertOnlyExperimentDb(spy: IdbSpy): void {
  expect(spy.open.length).toBeGreaterThan(0);
  expect(spy.open.every((call) => call.name === EXP_DB_NAME)).toBe(true);
  expect(spy.open.some((call) => call.name === 'daodao_changsheng')).toBe(false);
  expect(spy.deleted.every((name) => name === EXP_DB_NAME)).toBe(true);
  expect(spy.deleted.some((name) => name === 'daodao_changsheng')).toBe(false);
}

test.describe('S4 real Chrome experiment DB T2/T3/T4 and hooks', () => {
  test('happy path T2/T3/T4 and duplicate expectedAbsent conflict on the real experiment DB', async ({
    context,
  }) => {
    const page = await openTxPage(context);
    const result = await page.evaluate(async () => {
      const load = (url: string) => import(url);
      const exp = await load('/src/app/save/experiment/expStorage.ts');
      const fmt = await load('/src/app/save/format.ts');
      const tx = await load('/src/app/save/saveTx.ts');
      const storage = exp.createExperimentStorage();
      try {
        await storage.cleanupExperimentStorage();
        const fixture = await (await fetch('/tests/fixtures/ending-v1.json')).json();
        const { checksum: _ignored, ...rest } = fixture;
        const make = (tag: string) =>
          fmt.sealEnvelope({
            ...rest,
            slotId: 'auto_1',
            slotKind: 'auto',
            saveId: `sv_e2e_tx_${tag}`,
          });
        const original = await make('original');
        const next = await make('next');

        const seed = await storage.runT2Cas({
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: original,
        });
        const duplicate = await storage.runT2Cas({
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: next,
        });
        const events: string[] = [];
        const run = await tx.runSaveTx(
          storage,
          {
            slotId: 'auto_1',
            expectation: {
              mode: 'expectedExisting',
              snapshotCanonical: fmt.canonicalJson(original),
              snapshotRawEnvelope: original,
            },
            nextEnvelope: next,
            originalEnvelope: original,
          },
          {
            beforeT2: () => {
              events.push('beforeT2');
            },
            afterT2Commit: () => {
              events.push('afterT2Commit');
            },
            afterT3ReadBack: ({ result }: any) => {
              events.push(`afterT3:${result.kind}`);
            },
            beforeT4FinalRead: () => {
              events.push('beforeT4');
            },
            afterT4FinalRead: ({ result }: any) => {
              events.push(`afterT4:${String(result.ok)}`);
            },
          },
        );
        const raw = await storage.readRaw('auto_1');
        return {
          seed,
          duplicate,
          run: { ok: run.ok, stage: run.stage, finalSaveId: run.ok ? run.finalRaw.saveId : null },
          events,
          rawSaveId: raw?.saveId,
          rawEqualsNext: JSON.stringify(raw) === JSON.stringify(next),
          cleanup: await storage.cleanupExperimentStorage(),
          spy: (window as any).__p2aIdbSpy,
        };
      } finally {
        await storage.cleanupExperimentStorage().catch(() => undefined);
      }
    });
    expect(result.seed).toEqual({ ok: true, kind: 'committed' });
    expect(result.duplicate).toEqual({
      ok: false,
      kind: 'conflict',
      code: 'SLOT_CHANGED',
      reason: 'present',
    });
    expect(result.run).toEqual({ ok: true, stage: 'T4', finalSaveId: 'sv_e2e_tx_next' });
    expect(result.events).toEqual([
      'beforeT2',
      'afterT2Commit',
      'afterT3:valid_next',
      'beforeT4',
      'afterT4:true',
    ]);
    expect(result.rawEqualsNext).toBe(true);
    expect(result.rawSaveId).toBe('sv_e2e_tx_next');
    expect(result.cleanup).toEqual({
      ok: true,
      method: 'deleteDatabase',
      dbName: EXP_DB_NAME,
    });
    assertOnlyExperimentDb(result.spy);
    await page.close();
  });

  test('afterT2Commit hook race produces T3 different_valid without rollback on real IDB', async ({
    context,
  }) => {
    const page = await openTxPage(context);
    const result = await page.evaluate(async () => {
      const load = (url: string) => import(url);
      const exp = await load('/src/app/save/experiment/expStorage.ts');
      const fmt = await load('/src/app/save/format.ts');
      const tx = await load('/src/app/save/saveTx.ts');
      const storage = exp.createExperimentStorage();
      try {
        await storage.cleanupExperimentStorage();
        const fixture = await (await fetch('/tests/fixtures/ending-v1.json')).json();
        const { checksum: _ignored, ...rest } = fixture;
        const make = (tag: string) =>
          fmt.sealEnvelope({
            ...rest,
            slotId: 'auto_1',
            slotKind: 'auto',
            saveId: `sv_e2e_race_${tag}`,
          });
        const original = await make('original');
        const next = await make('next');
        const competing = await make('competing');
        await storage.runT2Cas({
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: original,
        });
        const run = await tx.runSaveTx(
          storage,
          {
            slotId: 'auto_1',
            expectation: {
              mode: 'expectedExisting',
              snapshotCanonical: fmt.canonicalJson(original),
              snapshotRawEnvelope: original,
            },
            nextEnvelope: next,
          },
          {
            afterT2Commit: async () => {
              await storage.runT2Cas({
                slotId: 'auto_1',
                expectation: {
                  mode: 'expectedExisting',
                  snapshotCanonical: fmt.canonicalJson(next),
                  snapshotRawEnvelope: next,
                },
                nextEnvelope: competing,
              });
            },
          },
        );
        const raw = await storage.readRaw('auto_1');
        return {
          run: {
            ok: run.ok,
            stage: run.stage,
            readBack: run.stage === 'T3' ? run.readBack : null,
            hasRollback: run.stage === 'T3' ? Boolean((run as any).rollback) : false,
          },
          rawSaveId: raw?.saveId,
          cleanup: await storage.cleanupExperimentStorage(),
          spy: (window as any).__p2aIdbSpy,
        };
      } finally {
        await storage.cleanupExperimentStorage().catch(() => undefined);
      }
    });
    expect(result.run).toEqual({
      ok: false,
      stage: 'T3',
      readBack: { kind: 'different_valid' },
      hasRollback: false,
    });
    expect(result.rawSaveId).toBe('sv_e2e_race_competing');
    assertOnlyExperimentDb(result.spy);
    await page.close();
  });

  test('beforeT4FinalRead hook race yields T4 content_changed and preserves competing content', async ({
    context,
  }) => {
    const page = await openTxPage(context);
    const result = await page.evaluate(async () => {
      const load = (url: string) => import(url);
      const exp = await load('/src/app/save/experiment/expStorage.ts');
      const fmt = await load('/src/app/save/format.ts');
      const tx = await load('/src/app/save/saveTx.ts');
      const storage = exp.createExperimentStorage();
      try {
        await storage.cleanupExperimentStorage();
        const fixture = await (await fetch('/tests/fixtures/ending-v1.json')).json();
        const { checksum: _ignored, ...rest } = fixture;
        const make = (tag: string) =>
          fmt.sealEnvelope({
            ...rest,
            slotId: 'auto_1',
            slotKind: 'auto',
            saveId: `sv_e2e_t4_${tag}`,
          });
        const original = await make('original');
        const next = await make('next');
        const competing = await make('competing');
        await storage.runT2Cas({
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: original,
        });
        const run = await tx.runSaveTx(
          storage,
          {
            slotId: 'auto_1',
            expectation: {
              mode: 'expectedExisting',
              snapshotCanonical: fmt.canonicalJson(original),
              snapshotRawEnvelope: original,
            },
            nextEnvelope: next,
          },
          {
            beforeT4FinalRead: async () => {
              await storage.runT2Cas({
                slotId: 'auto_1',
                expectation: {
                  mode: 'expectedExisting',
                  snapshotCanonical: fmt.canonicalJson(next),
                  snapshotRawEnvelope: next,
                },
                nextEnvelope: competing,
              });
            },
          },
        );
        const raw = await storage.readRaw('auto_1');
        return {
          run: {
            ok: run.ok,
            stage: run.stage,
            readBack: run.stage === 'T4' ? run.readBack : null,
            reason: run.stage === 'T4' && !run.ok ? run.result.reason : null,
          },
          rawSaveId: raw?.saveId,
          cleanup: await storage.cleanupExperimentStorage(),
          spy: (window as any).__p2aIdbSpy,
        };
      } finally {
        await storage.cleanupExperimentStorage().catch(() => undefined);
      }
    });
    expect(result.run).toEqual({
      ok: false,
      stage: 'T4',
      readBack: { kind: 'valid_next' },
      reason: 'content_changed',
    });
    expect(result.rawSaveId).toBe('sv_e2e_t4_competing');
    assertOnlyExperimentDb(result.spy);
    await page.close();
  });

  test('damaged next rollback restores original in real Chrome experiment DB', async ({ context }) => {
    const page = await openTxPage(context);
    const result = await page.evaluate(async () => {
      const load = (url: string) => import(url);
      const exp = await load('/src/app/save/experiment/expStorage.ts');
      const fmt = await load('/src/app/save/format.ts');
      const tx = await load('/src/app/save/saveTx.ts');
      const storage = exp.createExperimentStorage();
      try {
        await storage.cleanupExperimentStorage();
        const fixture = await (await fetch('/tests/fixtures/ending-v1.json')).json();
        const { checksum: _ignored, ...rest } = fixture;
        const make = (tag: string) =>
          fmt.sealEnvelope({
            ...rest,
            slotId: 'auto_1',
            slotKind: 'auto',
            saveId: `sv_e2e_damaged_${tag}`,
          });
        const original = await make('original');
        const next = await make('next');
        const damaged = {
          ...next,
          checksum: { ...next.checksum, digest: '0'.repeat(64) },
        };
        await storage.runT2Cas({
          slotId: 'auto_1',
          expectation: { mode: 'expectedAbsent' },
          nextEnvelope: original,
        });
        const run = await tx.runSaveTx(storage, {
          slotId: 'auto_1',
          expectation: {
            mode: 'expectedExisting',
            snapshotCanonical: fmt.canonicalJson(original),
            snapshotRawEnvelope: original,
          },
          nextEnvelope: damaged,
        });
        const raw = await storage.readRaw('auto_1');
        return {
          run: {
            ok: run.ok,
            stage: run.stage,
            readBack: run.stage === 'T3' ? run.readBack : null,
            rollback: run.stage === 'T3' ? (run as any).rollback : null,
          },
          rawSaveId: raw?.saveId,
          rawEqualsOriginal: JSON.stringify(raw) === JSON.stringify(original),
          cleanup: await storage.cleanupExperimentStorage(),
          spy: (window as any).__p2aIdbSpy,
        };
      } finally {
        await storage.cleanupExperimentStorage().catch(() => undefined);
      }
    });
    expect(result.run).toEqual({
      ok: false,
      stage: 'T3',
      readBack: { kind: 'damaged_next' },
      rollback: { ok: true, action: 'restored' },
    });
    expect(result.rawSaveId).toBe('sv_e2e_damaged_original');
    expect(result.rawEqualsOriginal).toBe(true);
    assertOnlyExperimentDb(result.spy);
    await page.close();
  });
});
