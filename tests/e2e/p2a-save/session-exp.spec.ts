import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { createCharacter, goHash, reloadAndResume, startAction } from '../helpers';

const EXPERIMENT_E2E = process.env.VITE_P2A_SAVE_EXPERIMENT === '1';
const EXP_DB_NAME = 'daodao_changsheng_p2a_save_exp';
const P1_DB_NAME = 'daodao_changsheng';
const EXPERIMENT_MODULE_URLS = [
  '/src/app/save/saveCoordinator.ts',
  '/src/app/save/slotLocks.ts',
  '/src/app/save/saveTx.ts',
  '/src/app/save/saveStorage.ts',
  '/src/app/save/broadcast.ts',
  '/src/app/save/experiment/',
];

async function installIdbSpy(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const state = {
      open: [] as Array<{ name: string; version: number | null }>,
      deleted: [] as string[],
    };
    (window as any).__s7IdbSpy = state;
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

async function readSpy(page: Page): Promise<{
  open: Array<{ name: string; version: number | null }>;
  deleted: string[];
}> {
  return page.evaluate(() => (window as any).__s7IdbSpy);
}

test.describe('S7 experiment mode player loop (VITE_P2A_SAVE_EXPERIMENT=1)', () => {
  test.skip(!EXPERIMENT_E2E, 'requires VITE_P2A_SAVE_EXPERIMENT=1 experiment dev server');
  test.use({ viewport: { width: 390, height: 844 } });

  test('experiment create → cultivate → reload → save/load rollback → title → continue', async ({
    page,
  }) => {
    await installIdbSpy(page);
    await createCharacter(page, { name: '实验长生' });
    await expect(page.locator('.home-name')).toHaveText('实验长生');
    await expect(page.locator('.home-lifespan')).toContainText('第 0 日');

    await startAction(page, 'quick-cultivate');
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    // Reload through the experiment coordinator (full auto baseline rebuild).
    await reloadAndResume(page);
    await expect(page.locator('.home-name')).toHaveText('实验长生');
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    await goHash(page, '#/saves');
    await expect(page.locator('.saves-page')).toBeVisible();
    await expect(page.getByTestId('save-manual_1')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('quick-save').click();
    await page.getByTestId('screen-tab-quick').click();
    await expect(page.getByTestId('overwrite-quick_1')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('screen-tab-manual').click();
    await page.getByTestId('save-manual_1').click();
    await expect(page.getByTestId('load-manual_1')).toBeVisible({ timeout: 10000 });

    // Overwrite guard goes through experiment saveManual existing-snapshot CAS.
    await page.getByTestId('overwrite-manual_1').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '覆盖保存', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await goHash(page, '#/home');
    await startAction(page, 'quick-cultivate');
    await expect(page.locator('.home-lifespan')).toContainText('第 14 日');

    // Loading manual_1 must roll the in-memory world back to day 7, not auto-save day 14 first.
    await goHash(page, '#/saves');
    await expect(page.getByTestId('load-manual_1')).toBeVisible();
    await page.getByTestId('load-manual_1').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '读取此存档', exact: true }).click();
    await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    // goTitle autosaves through the coordinator gate, then title → continue reloads.
    await goHash(page, '#/more');
    await expect(page.getByTestId('more-title')).toBeVisible();
    await page.getByTestId('more-title').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '返回标题', exact: true }).click();
    await expect(page.getByTestId('new-game').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('continue-latest')).toBeVisible();
    await page.getByTestId('continue-latest').click();
    await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    await expect(page.locator('.home-name')).toHaveText('实验长生');
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    const spy = await readSpy(page);
    expect(spy.open.length).toBeGreaterThan(0);
    expect(spy.open.every((call) => call.name === EXP_DB_NAME)).toBe(true);
    expect(spy.deleted.every((name) => name === EXP_DB_NAME)).toBe(true);
    expect(spy.open.some((call) => call.name === P1_DB_NAME)).toBe(false);
    expect(spy.deleted.some((name) => name === P1_DB_NAME)).toBe(false);
  });

  test('experiment save manager import/delete uses only the experiment DB', async ({ page }) => {
    await installIdbSpy(page);
    await createCharacter(page, { name: '实验归人' });
    await goHash(page, '#/saves');
    await expect(page.locator('.saves-page')).toBeVisible();
    await expect(page.getByTestId('save-manual_1')).toBeVisible({ timeout: 10000 });

    await page
      .getByTestId('import-save-input')
      .setInputFiles(path.resolve('tests/fixtures/ending-v1.json'));
    await expect(page.getByTestId('import-preview-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('import-preview-modal')).toContainText('顾长生');
    await page.getByTestId('confirm-import').click();
    await expect(page.getByTestId('import-preview-modal')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('load-manual_1')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('delete-manual_1').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '永久删除', exact: true }).click();
    await expect(page.getByTestId('delete-manual_1')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('save-manual_1')).toBeVisible({ timeout: 10000 });

    const spy = await readSpy(page);
    expect(spy.open.length).toBeGreaterThan(0);
    expect(spy.open.every((call) => call.name === EXP_DB_NAME)).toBe(true);
    expect(spy.open.some((call) => call.name === P1_DB_NAME)).toBe(false);
  });
});

test.describe('S7 default-off isolation (VITE_P2A_SAVE_EXPERIMENT unset)', () => {
  test.skip(EXPERIMENT_E2E, 'default P1 run only');

  test('default P1 page loads no experiment module, opens only P1 DB, never EXP DB', async ({ page }) => {
    await installIdbSpy(page);
    const requests: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    await page.goto('/');
    await expect(page.getByTestId('new-game').first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: /大道/ })).toBeVisible();

    const spy = await readSpy(page);
    expect(spy.open.some((call) => call.name === P1_DB_NAME)).toBe(true);
    expect(spy.open.every((call) => call.name === P1_DB_NAME)).toBe(true);
    expect(spy.open.some((call) => call.name === EXP_DB_NAME)).toBe(false);
    expect(spy.deleted.some((name) => name === EXP_DB_NAME)).toBe(false);
    expect(spy.deleted.some((name) => name === P1_DB_NAME)).toBe(false);
    for (const suffix of EXPERIMENT_MODULE_URLS) {
      expect(requests.some((url) => url.includes(suffix))).toBe(false);
    }
  });
});
