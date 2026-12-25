import { expect, test, type BrowserContext, type Page } from '@playwright/test';

const MODULE_URL = '/src/app/save/slotLocks.ts';

async function openLockPage(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  // Load the Vite-served module endpoint directly. This stays same-origin for
  // Web Locks without booting the P1 app or touching the real P1 IndexedDB.
  await page.goto(MODULE_URL);
  await page.waitForFunction(() => {
    return typeof navigator !== 'undefined' && typeof navigator.locks?.request === 'function';
  });
  return page;
}

async function holdLocks(page: Page, slotIds: string[]): Promise<void> {
  await page.evaluate(async (slots) => {
    const moduleUrl: string = '/src/app/save/slotLocks.ts';
        const mod = await import(moduleUrl);
    const w = window as any;
    w.__p2aLockTest = { acquired: false, released: false, leaseIds: [] };
    const provider = mod.createBrowserLockProvider();
    w.__p2aLockHold = mod.withSlotWriteLocks(
      provider,
      slots,
      async (lease: any) => {
        w.__p2aLockTest.acquired = true;
        w.__p2aLockTest.leaseIds = [...lease.ids];
        await new Promise<void>((resolve) => {
          w.__p2aReleaseHold = resolve;
        });
        w.__p2aLockTest.released = true;
        return 'held';
      },
      { deadlineMs: 8000 },
    );
  }, slotIds);
  await page.waitForFunction(() => (window as any).__p2aLockTest?.acquired === true);
}

async function releaseLocks(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as any).__p2aReleaseHold?.();
  });
  await page.evaluate(async () => {
    await (window as any).__p2aLockHold;
  });
}

async function tryExclusive(
  page: Page,
  slotIds: string[],
  deadlineMs: number,
): Promise<{ ok: boolean; code?: string; hasAll?: boolean; leaseIds?: string[] }> {
  return page.evaluate(
    async ({ slots, deadline }) => {
      const moduleUrl: string = '/src/app/save/slotLocks.ts';
        const mod = await import(moduleUrl);
      const provider = mod.createBrowserLockProvider();
      try {
        return await mod.withSlotWriteLocks(
          provider,
          slots,
          async (lease: any) => ({
            ok: true,
            hasAll: slots.every((slotId: string) => lease.has(slotId)),
            leaseIds: [...lease.ids],
          }),
          { deadlineMs: deadline },
        );
      } catch (error) {
        return {
          ok: false,
          code: error instanceof Error && 'code' in error ? (error as any).code : String(error),
        };
      }
    },
    { slots: slotIds, deadline: deadlineMs },
  );
}

test.describe('S3 real Chrome Web Locks / W lease', () => {
  test('two pages contend, timeout yields SAVE_BUSY, release lets the waiter acquire', async ({ context }) => {
    const pageA = await openLockPage(context);
    const pageB = await openLockPage(context);

    await holdLocks(pageA, ['auto_1']);
    const leaseA = await pageA.evaluate(() => (window as any).__p2aLockTest.leaseIds);
    expect(leaseA).toEqual(['auto_1']);

    const busy = await tryExclusive(pageB, ['auto_1'], 350);
    expect(busy.ok).toBe(false);
    expect(busy.code).toBe('SAVE_BUSY');

    await releaseLocks(pageA);
    const acquired = await tryExclusive(pageB, ['auto_1'], 3000);
    expect(acquired).toEqual({ ok: true, hasAll: true, leaseIds: ['auto_1'] });

    await pageA.close();
    await pageB.close();
  });

  test('shared deadline releases partially acquired locks; another page can take them without deadlock', async ({
    context,
  }) => {
    const pageA = await openLockPage(context);
    const pageB = await openLockPage(context);
    const pageC = await openLockPage(context);

    await holdLocks(pageA, ['auto_2']);

    const busy = await tryExclusive(pageB, ['auto_3', 'auto_1', 'auto_2'], 400);
    expect(busy.ok).toBe(false);
    expect(busy.code).toBe('SAVE_BUSY');

    // auto_1 was acquired before auto_2 blocked B; after B times out, its
    // partial lock must be released while A still holds auto_2.
    const partialReleased = await tryExclusive(pageB, ['auto_1'], 1500);
    expect(partialReleased).toEqual({ ok: true, hasAll: true, leaseIds: ['auto_1'] });

    // A third page requests an overlapping W in deliberately unsorted order.
    // The implementation sorts internally, so both pages make progress once
    // A releases; this would deadlock if requests followed caller order.
    const waitingC = tryExclusive(pageC, ['auto_3', 'auto_2'], 5000);
    await new Promise((resolve) => setTimeout(resolve, 120));
    await releaseLocks(pageA);
    const resultC = await waitingC;
    expect(resultC).toEqual({ ok: true, hasAll: true, leaseIds: ['auto_2', 'auto_3'] });

    await pageA.close();
    await pageB.close();
    await pageC.close();
  });

  test('closing a holding page releases its Web Locks without deadlock', async ({ context }) => {
    const pageA = await openLockPage(context);
    const pageB = await openLockPage(context);
    await holdLocks(pageA, ['auto_3']);
    await pageA.close();

    const acquired = await tryExclusive(pageB, ['auto_3'], 5000);
    expect(acquired).toEqual({ ok: true, hasAll: true, leaseIds: ['auto_3'] });
    await pageB.close();
  });

  test('lease membership rejects TARGET_NOT_IN_LEASE; unavailable provider is SAFE_READ_ONLY', async ({
    context,
  }) => {
    const page = await openLockPage(context);
    const result = await page.evaluate(async () => {
      const moduleUrl: string = '/src/app/save/slotLocks.ts';
        const mod = await import(moduleUrl);
      const provider = mod.createBrowserLockProvider();
      let targetCode: unknown;
      let outsideCode: unknown;
      let retained: any;
      const value = await mod.withSlotWriteLocks(provider, ['auto_1'], (lease: any) => {
        retained = lease;
        try {
          mod.assertLeaseHas(lease, 'manual_1');
        } catch (error) {
          targetCode = error instanceof Error && 'code' in error ? (error as any).code : error;
        }
        mod.assertLeaseHas(lease, 'auto_1');
        return 'lease-ok';
      });
      try {
        mod.assertLeaseHas(retained, 'auto_1');
      } catch (error) {
        outsideCode = error instanceof Error && 'code' in error ? (error as any).code : error;
      }

      let unavailableCode: unknown;
      let requestCalls = 0;
      let operationCalls = 0;
      const unavailable = {
        available: false,
        request: async () => {
          requestCalls += 1;
          throw new Error('must not be called');
        },
      };
      try {
        await mod.withSlotWriteLocks(unavailable, ['auto_1'], () => {
          operationCalls += 1;
          return 'must-not-run';
        });
      } catch (error) {
        unavailableCode = error instanceof Error && 'code' in error ? (error as any).code : error;
      }
      return {
        value,
        targetCode,
        outsideCode,
        unavailableCode,
        requestCalls,
        operationCalls,
        hasInside: true,
      };
    });
    expect(result).toEqual({
      value: 'lease-ok',
      targetCode: 'TARGET_NOT_IN_LEASE',
      outsideCode: 'TARGET_NOT_IN_LEASE',
      unavailableCode: 'SAFE_READ_ONLY',
      requestCalls: 0,
      operationCalls: 0,
      hasInside: true,
    });
    await page.close();
  });

  test('browser without navigator.locks reports unavailable and SAFE_READ_ONLY', async ({ browser }) => {
    const contextWithoutLocks = await browser.newContext();
    await contextWithoutLocks.addInitScript(() => {
      try {
        Object.defineProperty(navigator, 'locks', {
          configurable: true,
          value: undefined,
        });
      } catch {
        // If the runtime refuses to shadow navigator.locks, the test below
        // will fail on available=true instead of silently claiming coverage.
      }
    });
    const page = await contextWithoutLocks.newPage();
    await page.goto(MODULE_URL);
    const result = await page.evaluate(async () => {
      const moduleUrl: string = '/src/app/save/slotLocks.ts';
        const mod = await import(moduleUrl);
      const provider = mod.createBrowserLockProvider();
      let code: unknown;
      let operationCalls = 0;
      try {
        await mod.withSlotWriteLocks(provider, ['auto_1'], () => {
          operationCalls += 1;
          return 'must-not-run';
        });
      } catch (error) {
        code = error instanceof Error && 'code' in error ? (error as any).code : error;
      }
      return { available: provider.available, code, operationCalls };
    });
    expect(result).toEqual({ available: false, code: 'SAFE_READ_ONLY', operationCalls: 0 });
    await contextWithoutLocks.close();
  });
});
