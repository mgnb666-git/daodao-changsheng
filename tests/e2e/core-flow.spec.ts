import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import {
  createCharacter,
  expectDialogFits,
  goHash,
  gotoApp,
  handlePending,
  reloadAndResume,
  startAction,
} from './helpers';

fs.mkdirSync('screenshots', { recursive: true });

test.describe('P1 core loop (mobile 390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('creation validation, quick cultivation, journey event, pending refresh and persistence', async ({ page }) => {
    await gotoApp(page);
    await expect(page.getByRole('heading', { name: /大道/ })).toBeVisible();
    await page.getByTestId('new-game').first().click();

    // Step 1 validation: empty name is rejected; traits live on their own tap tab.
    await page.getByTestId('name-input').fill('');
    await expect(page.getByText('请为自己取一个名字。')).toBeVisible();
    await page.getByTestId('name-input').fill('云长生');
    await page.getByTestId('screen-tab-traits').click();
    await page.getByTestId('trait-jin_shen').click();
    await page.getByTestId('trait-gu_ao').click();
    await expect(page.getByTestId('next-step')).toBeEnabled();
    await page.getByTestId('next-step').click();

    // Step 2: default origin and birthplace are preselected.
    await expect(page.getByTestId('origin-mortal_family')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('screen-tab-birthplace').click();
    await expect(page.getByTestId('birthplace-xiaxia_qingshi')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('next-step').click();

    // Step 3: exactly three standard fate cards; reroll keeps three valid choices.
    await expect(page.locator('.fate-card')).toHaveCount(3);
    await page.getByTestId('reroll-fate').click();
    await expect(page.locator('.fate-card')).toHaveCount(3);
    await page.getByTestId('fate-card-1').click();
    await expect(page.getByTestId('fate-card-1')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('next-step').click();

    // Step 4: default allocation (10 pts for age 18) is valid; free attributes controls work.
    await expect(page.getByTestId('confirm-creation')).toBeEnabled();
    await page.getByTestId('alloc-genGu-minus').click();
    await expect(page.getByTestId('confirm-creation')).toBeDisabled();
    await expect(page.getByText(/请分配全部 10/).first()).toBeVisible();
    await page.getByTestId('alloc-genGu-plus').click();
    await expect(page.getByTestId('confirm-creation')).toBeEnabled();
    await page.getByTestId('confirm-creation').click();

    await expect(page.getByTestId('game-main')).toBeVisible();
    await expect(page.locator('.home-name')).toHaveText('云长生');
    await expect(page.locator('.home-lifespan')).toContainText('第 0 日');

    // Quick 7-day meditate: day changes, cultivation grows, persistence is written.
    await startAction(page, 'quick-cultivate');
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');
    const cultAfterMeditate = Number((await page.locator('.home-progress-num strong').innerText()).replace(/,/g, ''));
    expect(cultAfterMeditate).toBeGreaterThan(0);

    // Journey guarantees an event; do NOT resolve it yet — reload and verify pending decision survives.
    await page.getByTestId('quick-journey').click();
    await expect(page.getByTestId('pending-decision')).toBeVisible({ timeout: 15000 });
    await expectDialogFits(page, 'pending-decision');
    const modalTitle = await page.locator('[data-testid="pending-decision"] .modal-title').innerText();
    await page.screenshot({ path: 'screenshots/final-event-modal-390.png' });
    await reloadAndResume(page);
    await expect(page.getByTestId('pending-decision')).toBeVisible();
    await expect(page.locator('[data-testid="pending-decision"] .modal-title')).toHaveText(modalTitle);

    await handlePending(page);
    await expect(page.getByTestId('pending-decision')).toHaveCount(0);
    await expect(page.locator('.home-lifespan')).toContainText('第 14 日');

    // Resolved state persists too.
    await reloadAndResume(page);
    await expect(page.locator('.home-name')).toHaveText('云长生');
    await expect(page.locator('.home-lifespan')).toContainText('第 14 日');
    await expect(page.getByTestId('pending-decision')).toHaveCount(0);
  });

  test('small breakthrough through the UI: fill 修为, preview, attempt, acknowledge', async ({ page }) => {
    await createCharacter(page, { name: '青云子', originId: 'sect_disciple' });
    await goHash(page, '#/cultivation');
    await expect(page.locator('.realm-title')).toContainText('炼气');

    let full = false;
    for (let i = 0; i < 16; i++) {
      if (await page.locator('.realm-progress-head .chip').filter({ hasText: '圆满' }).count()) {
        full = true;
        break;
      }
      const button = page.getByTestId('action-seclusion-30');
      if (await button.isEnabled()) {
        await button.click();
        await page.waitForTimeout(220);
        await handlePending(page);
      } else {
        await page.waitForTimeout(300);
      }
    }
    await expect.poll(async () => page.locator('.realm-progress-head .chip').filter({ hasText: '圆满' }).count(), { timeout: 10000 }).toBeGreaterThan(0);
    full = true;
    expect(full).toBe(true);

    await page.screenshot({ path: 'screenshots/final-cultivation-390.png', fullPage: false });
    await page.getByTestId('open-breakthrough').click();
    await expect(page.getByTestId('breakthrough-modal')).toBeVisible();
    await expect(page.getByTestId('confirm-breakthrough')).toBeEnabled();
    const modalText = await page.getByTestId('breakthrough-modal').innerText();
    expect(modalText).toContain('最终成功率');
    expect(modalText).toContain('最终');
    await page.screenshot({ path: 'screenshots/final-breakthrough-modal-390.png' });

    await page.getByTestId('confirm-breakthrough').click();
    await expect(page.getByTestId('pending-decision')).toBeVisible({ timeout: 15000 });
    await expectDialogFits(page, 'pending-decision');
    await expect(page.locator('[data-testid="pending-decision"] .modal-title')).toContainText('破境');
    const resultTitle = await page.locator('[data-testid="pending-decision"] .modal-title').innerText();
    expect(['破境成功', '破境未成']).toContain(resultTitle.trim());
    await handlePending(page);
    await expect(page.getByTestId('pending-decision')).toHaveCount(0);
    await expect(page.locator('.realm-title')).toContainText('炼气');
    await expect(page.getByTestId('open-breakthrough')).toBeVisible();
  });

  test('free fate 无灵根 with 宗门弟子: 外门杂役 / 凡人 / 淬体诀 and body-path action', async ({ page }) => {
    await gotoApp(page);
    await page.getByTestId('new-game').first().click();
    await page.getByTestId('name-input').fill('砺锋');
    await page.getByTestId('age-input').fill('38');
    await page.getByTestId('screen-tab-traits').click();
    await page.getByTestId('trait-guo_jue').click();
    await page.getByTestId('trait-jian_ren').click();
    await page.getByTestId('next-step').click();
    await page.getByTestId('origin-sect_disciple').click();
    await page.getByTestId('screen-tab-birthplace').click();
    await expect(page.getByTestId('birthplace-taiqing_outer')).toHaveAttribute('aria-pressed', 'true');
    await page.getByTestId('next-step').click();
    await page.getByTestId('mode-free').click();
    await page.getByTestId('free-root-none').click();
    await page.getByTestId('free-pager').getByRole('button', { name: /下一页/ }).click();
    await page.getByTestId('free-physique-fan_ti').click();
    await expect(page.getByTestId('free-quality-ji')).toHaveCount(0); // no qualities offered for 无灵根
    await page.getByTestId('next-step').click();
    await expect(page.locator('.alloc-summary')).toContainText('可分配 12 点');
    await page.getByTestId('screen-tab-preview').click();
    await expect(page.locator('.confirm-summary')).toContainText('宗门杂役');
    await expect(page.locator('.confirm-summary')).toContainText('淬体诀');
    await expect(page.locator('.preview-grid')).toContainText('凡人 · 凡胎');
    await page.getByTestId('confirm-creation').click();
    await expect(page.getByTestId('game-main')).toBeVisible();
    await page.waitForTimeout(350);
    await expect(page.locator('.home-identity')).toContainText('宗门杂役');
    await expect(page.locator('.home-facts')).toContainText('凡人 · 凡胎');
    await goHash(page, '#/cultivation');
    await expect(page.getByTestId('action-meditate-7')).toBeDisabled();
    await startAction(page, 'action-temper-7');
    await expect(page.locator('.realm-progress-head')).toContainText('修为');
    const cult = Number((await page.locator('.realm-progress-head').innerText()).match(/修为\s*([\d,]+)/)?.[1]?.replace(/,/g, '') ?? '0');
    expect(cult).toBeGreaterThan(0);
  });

  test('save manager: manual/quick save, overwrite guard, load rollback, export/import, invalid import, delete', async ({ page }) => {
    await createCharacter(page, { name: '存档道友' });
    await startAction(page, 'quick-cultivate');
    await goHash(page, '#/more');
    await expect(page.getByTestId('more-saves')).toBeVisible();
    await page.getByTestId('more-saves').click();
    await expect(page.locator('.saves-page')).toBeVisible();
    await expect(page.getByTestId('load-manual_1')).toHaveCount(0);
    await expect(page.locator('.slot-card')).toHaveCount(1);
    // quick save + manual save to first empty slot
    await page.getByTestId('quick-save').click();
    await page.getByTestId('screen-tab-quick').click();
    await expect(page.getByTestId('overwrite-quick_1')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('screen-tab-manual').click();
    await page.getByTestId('save-manual_1').click();
    await expect(page.getByTestId('load-manual_1')).toBeVisible({ timeout: 10000 });
    // overwriting requires confirmation
    await page.getByTestId('overwrite-manual_1').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '覆盖保存', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // change day by cultivating, then load manual_1 and verify rollback to the saved day.
    await goHash(page, '#/home');
    await startAction(page, 'quick-cultivate');
    await expect(page.locator('.home-lifespan')).toContainText('第 14 日');
    await goHash(page, '#/saves');
    await expect(page.getByTestId('load-manual_1')).toBeVisible();
    await page.getByTestId('load-manual_1').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '读取此存档', exact: true }).click();
    await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    // export manual_1 and validate the downloaded JSON.
    await goHash(page, '#/saves');
    await expect(page.getByTestId('export-manual_1')).toBeVisible();
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('export-manual_1').click();
    const download = await downloadPromise;
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    expect(download.suggestedFilename()).toMatch(/^daodao-save-.*\.json$/);

    // invalid import shows an error and does not write a slot.
    await page.getByTestId('import-save-input').setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{ "broken": true }'),
    });
    await expect(page.getByTestId('import-error')).toBeVisible({ timeout: 10000 });

    // valid import previews and writes to manual_2; it must not auto-load.
    await page.getByTestId('import-save-input').setInputFiles(downloadPath!);
    await expect(page.getByTestId('import-preview-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('import-preview-modal')).toContainText('存档道友');
    await expect(page.getByTestId('import-target')).toHaveValue('manual_2');
    await page.getByTestId('confirm-import').click();
    await expect(page.getByTestId('import-preview-modal')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('load-manual_2')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.saves-page')).toBeVisible(); // import stays on the save page

    // load imported slot
    await page.getByTestId('load-manual_2').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '读取此存档', exact: true }).click();
    await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
    await page.waitForTimeout(500);
    await expect(page.locator('.home-name')).toHaveText('存档道友');
    await expect(page.locator('.home-lifespan')).toContainText('第 7 日');

    // delete manual_2 (requires confirm)
    await goHash(page, '#/saves');
    await expect(page.getByTestId('delete-manual_2')).toBeVisible();
    await page.getByTestId('delete-manual_2').click();
    await page.getByRole('dialog').getByRole('button', { name: '永久删除', exact: true }).click();
    await expect(page.getByTestId('delete-manual_2')).toHaveCount(0, { timeout: 10000 });
    await expect(page.getByTestId('save-manual_2')).toBeVisible();
  });

  test('ending fixture import → 终页 → 存档管理 → 标题 → 继续 → 新一世', async ({ page }) => {
    await createCharacter(page, { name: '归去来' });
    await goHash(page, '#/saves');
    await expect(page.locator('.saves-page')).toBeVisible();
    await page.getByTestId('import-save-input').setInputFiles(path.resolve('tests/fixtures/ending-v1.json'));
    await expect(page.getByTestId('import-preview-modal')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('import-preview-modal')).toContainText('顾长生');
    await expect(page.getByTestId('import-preview-modal')).toContainText('寿元耗尽');
    await page.getByTestId('confirm-import').click();
    await expect(page.getByTestId('import-preview-modal')).toHaveCount(0);
    await expect(page.getByTestId('load-manual_1')).toBeVisible();

    await page.getByTestId('load-manual_1').click();
    await page.getByRole('dialog').getByRole('button', { name: '读取此存档', exact: true }).click();
    await expect(page.locator('.ending-screen')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('.ending-title')).toHaveText('寿元耗尽');
    await expect(page.locator('.ending-screen')).toContainText('顾长生');
    await expect(page.locator('.ending-screen')).toContainText('凡人');
    await page.waitForTimeout(400);
    await page.screenshot({ path: 'docs/screenshots/ending-390.png' });

    // 存档管理 from ending screen, then back to ending via the home route.
    await page.getByTestId('ending-saves').click();
    await expect(page.locator('.saves-page')).toBeVisible();
    await goHash(page, '#/home');
    await expect(page.locator('.ending-screen')).toBeVisible();

    // Return to title; latest save still shows the ending and Continue reopens it.
    await page.getByTestId('ending-title').click();
    await expect(page.getByTestId('continue-latest')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.title-save-card')).toContainText('顾长生');
    await expect(page.locator('.title-save-card')).toContainText('此世已终');
    await page.getByTestId('continue-latest').click();
    await expect(page.locator('.ending-screen')).toBeVisible({ timeout: 15000 });

    // Starting a new life returns to a fresh creation wizard; cancel returns to title.
    await page.getByTestId('ending-new-life').click();
    await expect(page.getByTestId('name-input')).toBeVisible();
    await page.getByTestId('cancel-creation').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByRole('dialog').getByRole('button', { name: '放弃并返回', exact: true }).click();
    await expect(page.getByTestId('new-game').first()).toBeVisible();
  });
});
