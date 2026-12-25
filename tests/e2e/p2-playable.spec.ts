import { expect, test, type Page } from '@playwright/test';
import {
  createCharacter,
  goHash,
  reloadAndResume,
  startAction,
  waitGameIdle,
} from './helpers';

async function handleCombatUntilClosed(page: Page, maxTurns = 20): Promise<void> {
  const modal = page.getByTestId('p2-combat-modal');
  for (let turn = 0; turn < maxTurns; turn++) {
    if ((await modal.count()) === 0) return;
    const flee = page.getByTestId('p2-combat-flee');
    if ((await flee.count()) > 0 && (await flee.isEnabled())) {
      await flee.click();
    } else {
      const attack = page.getByTestId('p2-combat-attack');
      if ((await attack.count()) === 0) break;
      await attack.click();
    }
    await page.waitForTimeout(320);
  }
  await expect(modal).toHaveCount(0, { timeout: 10000 });
}

test.describe('P2A 「世界一角」 playable loop (390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('explore map, enter ancient cave, make a master, spar and reload, travel to Daliang', async ({ page }) => {
    await createCharacter(page, { name: '赤霄', originId: 'mortal_family' });
    await expect(page.getByTestId('p2-home-strip')).toBeVisible();
    await expect(page.getByTestId('p2-home-location')).toContainText('青石村');
    await expect(page.locator('.bottom-link')).toHaveCount(5);

    // 洞府 → 舆图 → 同区域步行 1 日。
    await page.getByTestId('p2-home-map').click();
    await expect(page.getByTestId('p2-map-page')).toBeVisible();
    await expect(page.getByTestId('p2-current-location')).toContainText('青石村');
    await page.getByTestId('p2-move-qixia_lingyan').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('栖霞山低阶灵眼', { timeout: 10000 });

    // 天下纪事 → 亲至灵眼进入古修洞府（可错过事件；只能领一次）。
    await page.getByTestId('p2-map-worldlog').click();
    await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
    await expect(page.getByTestId('p2-event-evt_ancient_cave_1')).toBeVisible();
    await page.getByTestId('p2-event-choice-evt_ancient_cave_1-enter').click();
    await expect(page.getByTestId('p2-past-event-evt_ancient_cave_1')).toBeVisible({ timeout: 10000 });

    // 江湖 → 陆守拙：交谈 → 赠礼 → 拜师 → 请教。
    await goHash(page, '#/npcs');
    await expect(page.getByTestId('p2-npc-page')).toBeVisible();
    await expect(page.getByTestId('p2-npc-lu_shouzhuo')).toBeVisible();
    await expect(page.getByTestId('p2-relation-lu_shouzhuo')).toHaveText('相识');
    await page.getByTestId('p2-talk-lu_shouzhuo').click();
    await waitGameIdle(page);
    await page.waitForTimeout(250);
    await page.getByTestId('p2-gift-lu_shouzhuo').click();
    await waitGameIdle(page);
    await page.waitForTimeout(250);
    await page.getByTestId('p2-disciple-lu_shouzhuo').click();
    await expect(page.getByTestId('p2-relation-lu_shouzhuo')).toHaveText('师徒', { timeout: 10000 });
    await waitGameIdle(page);
    await expect(page.getByTestId('p2-ask-lu_shouzhuo')).toBeEnabled();
    await page.getByTestId('p2-ask-lu_shouzhuo').click();
    await expect(page.locator('.toast')).toContainText('修为增长', { timeout: 10000 });
    await waitGameIdle(page);

    // 回青石村与林晚禾切磋：守势 → 刷新续战 → 战斗胜利。
    await goHash(page, '#/map');
    await page.getByTestId('p2-move-xiaxia_qingshi').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('青石村', { timeout: 10000 });
    await goHash(page, '#/npcs');
    await expect(page.getByTestId('p2-spar-lin_wanhe')).toBeEnabled();
    await page.getByTestId('p2-spar-lin_wanhe').click();
    await expect(page.getByTestId('p2-combat-modal')).toBeVisible({ timeout: 10000 });
    await page.getByTestId('p2-combat-guard').click();
    await expect(page.getByTestId('p2-combat-log')).toContainText('守势');
    await waitGameIdle(page);
    await page.waitForTimeout(300);

    // 刷新后战斗仍从存档恢复（ActiveCombat + 玩家 HP/QI 是唯一真值）。
    await reloadAndResume(page);
    await expect(page.getByTestId('p2-combat-modal')).toBeVisible({ timeout: 15000 });
    await handleCombatUntilClosed(page);
    await waitGameIdle(page);
    await expect(page.getByTestId('p2-combat-modal')).toHaveCount(0);

    // 古渡口 → 大梁官道 3 日；刷新后位置仍在，NPC 名册随区域切换。
    await goHash(page, '#/map');
    await page.getByTestId('p2-move-xiaxia_gudu').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('古渡口', { timeout: 10000 });
    await page.getByTestId('p2-travel-route_qixia_daliang').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('大梁皇都 · 外城', { timeout: 10000 });
    await expect(page.getByTestId('p2-map-page').getByText(/第 \d+ 日/).first()).toBeVisible();
    await reloadAndResume(page);
    await expect(page.getByTestId('p2-current-location')).toContainText('大梁皇都 · 外城');
    await page.getByTestId('p2-map-npcs').click();
    await expect(page.getByTestId('p2-npc-page')).toBeVisible();
    await expect(page.getByTestId('p2-npc-xiao_jinghe')).toBeVisible();
    await expect(page.getByTestId('p2-talk-xiao_jinghe')).toBeEnabled();
    // 他乡人物（陆守拙）不可在当前区域当面互动。
    await expect(page.getByTestId('p2-talk-lu_shouzhuo')).toBeDisabled();
  });

  test('explore writes real outcomes and P2A world keeps advancing during P1 cultivation', async ({ page }) => {
    await createCharacter(page, { name: '探路客', originId: 'mortal_family' });
    await page.getByTestId('p2-home-map').click();
    await expect(page.getByTestId('p2-map-page')).toBeVisible();
    await page.getByTestId('p2-explore-near').click();
    await waitGameIdle(page);
    await page.waitForTimeout(500);
    await handleCombatUntilClosed(page);
    await waitGameIdle(page);
    await goHash(page, '#/worldlog');
    await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
    await page.getByTestId('p2-log-filter-explore').click();
    await expect(page.locator('.p2-chronicle-item--explore').first()).toBeVisible();
    await expect(page.locator('.p2-chronicle-list')).toContainText(/探查|找到|空手|惊动|翻遍/);

    // P1 7 日打坐：P2A 的 NPC / 天下事件同时推进，世界日志出现新条目。
    await goHash(page, '#/home');
    await startAction(page, 'quick-cultivate');
    // 今日已先探索 1 日，再打坐 7 日 → 第 8 日。
    await expect(page.locator('.home-lifespan')).toContainText('第 8 日');
    await goHash(page, '#/worldlog');
    await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
    await expect(page.getByTestId('p2-chronicle-list')).toContainText(/第 \d+ 日/);
    await expect.poll(async () => page.locator('.p2-chronicle-list li').count()).toBeGreaterThan(1);
    // P2A 的 NPC 自主行动在玩家打坐期间发生（不只是玩家自己的纪事）。
    await expect.poll(async () => page.locator('.p2-chronicle-item--npc').count()).toBeGreaterThan(0);
    // 世界仍在自行运转：第 7 日时至少古修洞府事件仍然可读。
    await expect(page.getByTestId('p2-event-evt_ancient_cave_1')).toBeVisible();
  });
});
