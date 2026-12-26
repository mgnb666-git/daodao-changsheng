import { expect, test, type Page } from '@playwright/test';
import {
  createCharacter,
  expectDialogFits,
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

/** One-screen NPC roster: pick a region, page to the person, then open the detail. */
async function openNpc(page: Page, id: string, regionId?: string): Promise<void> {
  const npcPage = page.getByTestId('p2-npc-page');
  await expect(npcPage).toBeVisible();
  if (regionId) {
    await page.getByTestId(`p2-npc-region-${regionId}`).click();
    await page.waitForTimeout(120);
  }
  for (let i = 0; i < 8; i++) {
    const card = page.getByTestId(`p2-npc-${id}`);
    if ((await card.count()) > 0) {
      await card.click();
      await expect(page.getByTestId('p2-npc-detail')).toBeVisible();
      return;
    }
    const next = page.getByTestId('p2-npc-pager-next');
    if ((await next.count()) === 0 || (await next.isDisabled())) break;
    await next.click();
    await page.waitForTimeout(100);
  }
  throw new Error(`NPC ${id} not found in region ${regionId ?? 'current'}`);
}

/** One-screen world log: page through active events until the requested one is shown. */
async function openActiveEvent(page: Page, id: string): Promise<void> {
  await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
  await page.getByTestId('p2-log-tab-events').click();
  for (let i = 0; i < 8; i++) {
    const entry = page.getByTestId(`p2-event-${id}`);
    if ((await entry.count()) > 0) {
      await entry.click();
      await expect(page.getByTestId('p2-event-detail')).toBeVisible();
      return;
    }
    const next = page.getByTestId('p2-event-pager-next');
    if ((await next.count()) === 0 || (await next.isDisabled())) break;
    await next.click();
    await page.waitForTimeout(100);
  }
  throw new Error(`Active event ${id} not found`);
}

async function ensureActiveEventVisible(page: Page, id: string): Promise<void> {
  await page.getByTestId('p2-log-tab-events').click();
  for (let i = 0; i < 8; i++) {
    if ((await page.getByTestId(`p2-event-${id}`).count()) > 0) return;
    const next = page.getByTestId('p2-event-pager-next');
    if ((await next.count()) === 0 || (await next.isDisabled())) break;
    await next.click();
    await page.waitForTimeout(100);
  }
  await expect(page.getByTestId(`p2-event-${id}`)).toBeVisible();
}

test.describe('P2A 「世界一角」 playable loop (390×844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('explore map, enter ancient cave, make a master, spar and reload, travel to Daliang', async ({ page }) => {
    await createCharacter(page, { name: '赤霄', originId: 'mortal_family' });
    await expect(page.getByTestId('p2-home-strip')).toBeVisible();
    await expect(page.getByTestId('p2-home-location')).toContainText('青石村');
    await expect(page.locator('.bottom-link')).toHaveCount(5);

    // 洞府 → 整屏舆图 → 同区域步行 1 日（点击地图地点/行动面板均可）。
    await page.getByTestId('p2-home-map').click();
    await expect(page.getByTestId('p2-map-page')).toBeVisible();
    await expect(page.getByTestId('p2-current-location')).toContainText('青石村');
    await page.getByTestId('p2-move-qixia_lingyan').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('栖霞山低阶灵眼', { timeout: 10000 });

    // 天下纪事 → 点开事件详情 → 决断：古修洞府（可错过；只能领一次）。
    await page.getByTestId('p2-map-worldlog').click();
    await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
    await openActiveEvent(page, 'evt_ancient_cave_1');
    await page.getByTestId('p2-event-choice-evt_ancient_cave_1-enter').click();
    await expect(page.getByTestId('p2-past-event-evt_ancient_cave_1')).toBeVisible({ timeout: 10000 });

    // 江湖 → 一屏一人物；点开陆守拙 → 交谈 → 赠礼 → 拜师 → 请教。
    await goHash(page, '#/npcs');
    await expect(page.getByTestId('p2-npc-page')).toBeVisible();
    await expect(page.getByTestId('p2-npc-lu_shouzhuo')).toBeVisible();
    await expect(page.getByTestId('p2-relation-lu_shouzhuo')).toHaveText('相识');
    await page.getByTestId('p2-npc-lu_shouzhuo').click();
    await expect(page.getByTestId('p2-npc-detail')).toBeVisible();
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

    // 回青石村，找到林晚禾切磋：守势 → 刷新续战 → 战斗胜利。
    await goHash(page, '#/map');
    await page.getByTestId('p2-move-xiaxia_qingshi').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('青石村', { timeout: 10000 });
    await goHash(page, '#/npcs');
    await openNpc(page, 'lin_wanhe');
    await expect(page.getByTestId('p2-spar-lin_wanhe')).toBeEnabled();
    await page.getByTestId('p2-spar-lin_wanhe').click();
    await expect(page.getByTestId('p2-combat-modal')).toBeVisible({ timeout: 10000 });
    await expectDialogFits(page, 'p2-combat-modal');
    await page.getByTestId('p2-combat-guard').click();
    await expect(page.getByTestId('p2-combat-log')).toContainText('守势');
    await waitGameIdle(page);
    await page.waitForTimeout(300);

    // 刷新后战斗仍从存档恢复（ActiveCombat + 玩家 HP/QI 是唯一真值）。
    await reloadAndResume(page);
    await expect(page.getByTestId('p2-combat-modal')).toBeVisible({ timeout: 15000 });
    await expectDialogFits(page, 'p2-combat-modal');
    await handleCombatUntilClosed(page);
    await waitGameIdle(page);
    await expect(page.getByTestId('p2-combat-modal')).toHaveCount(0);

    // 古渡口 → 大梁官道 3 日；刷新后位置仍在，NPC 名册随区域切换。
    await goHash(page, '#/map');
    await page.getByTestId('p2-move-xiaxia_gudu').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('古渡口', { timeout: 10000 });
    await page.getByTestId('p2-map-tab-routes').click();
    await expect(page.getByTestId('p2-route-route_qixia_daliang')).toBeVisible();
    await page.getByTestId('p2-route-route_qixia_daliang').click();
    await expect(page.getByTestId('p2-travel-route_qixia_daliang')).toBeVisible();
    await page.getByTestId('p2-travel-route_qixia_daliang').click();
    await expect(page.getByTestId('p2-current-location')).toContainText('大梁皇都 · 外城', { timeout: 10000 });
    await expect(page.getByTestId('p2-map-page').getByText(/第 \d+ 日/).first()).toBeVisible();
    await reloadAndResume(page);
    await expect(page.getByTestId('p2-current-location')).toContainText('大梁皇都 · 外城');
    await page.getByTestId('p2-map-npcs').click();
    await expect(page.getByTestId('p2-npc-page')).toBeVisible();
    await openNpc(page, 'xiao_jinghe');
    await expect(page.getByTestId('p2-talk-xiao_jinghe')).toBeEnabled();

    // 他乡人物（陆守拙）不可在当前区域当面互动：切到栖霞区域名册并点开详情。
    await page.getByTestId('p2-npc-detail-back').click();
    await openNpc(page, 'lu_shouzhuo', 'qixia');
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
    await page.getByTestId('p2-log-tab-chronicle').click();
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
    await page.getByTestId('p2-log-tab-chronicle').click();
    await expect(page.getByTestId('p2-chronicle-list')).toContainText(/第 \d+ 日/);
    // P2A 的 NPC 自主行动在玩家打坐期间发生（不只是玩家自己的纪事）。
    await page.getByTestId('p2-log-filter-npc').click();
    await expect.poll(async () => page.locator('.p2-chronicle-item--npc').count()).toBeGreaterThan(0);
    // 世界仍在自行运转：第 8 日时古修洞府事件仍可经「天下事」分页读到。
    await ensureActiveEventVisible(page, 'evt_ancient_cave_1');
  });
});
