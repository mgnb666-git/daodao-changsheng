import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { createCharacter, expectDialogFits, goHash } from './helpers';

fs.mkdirSync('screenshots', { recursive: true });

/**
 * The central P2B contract: a screen is one viewport. No page scroll, no inner
 * scrolling decks, no clipped interactions, no target below 44px.
 */
async function inspectScreen(page: Page): Promise<{ label: string; issues: string[] }> {
  return page.evaluate(() => {
    const root = document.querySelector('.page') as HTMLElement | null;
    const issues: string[] = [];
    if (!root) return { label: 'missing .page', issues: ['missing .page'] };
    const pr = root.getBoundingClientRect();
    if (document.documentElement.scrollHeight > window.innerHeight + 1) {
      issues.push(`document scrollHeight ${document.documentElement.scrollHeight} > ${window.innerHeight}`);
    }
    if (document.body.scrollHeight > window.innerHeight + 1) {
      issues.push(`body scrollHeight ${document.body.scrollHeight} > ${window.innerHeight}`);
    }
    if (root.scrollHeight > root.clientHeight + 1) {
      issues.push(`page scrollHeight ${root.scrollHeight} > ${root.clientHeight}`);
    }
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      issues.push(`document scrollWidth ${document.documentElement.scrollWidth} > ${window.innerWidth}`);
    }
    const visible = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };
    for (const el of root.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const cs = getComputedStyle(el);
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1) {
        issues.push(`scrollable container ${el.tagName}.${String(el.className).slice(0, 38)} ${el.scrollHeight}/${el.clientHeight}`);
      }
    }
    for (const el of root.querySelectorAll('button, a, [role="button"], h1, h2, h3')) {
      if (!visible(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > pr.bottom + 1 || r.top < pr.top - 1) {
        issues.push(`clipped by page: ${el.tagName} "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)}"`);
        continue;
      }
      let ancestor = el.parentElement;
      while (ancestor && ancestor !== root) {
        const ac = getComputedStyle(ancestor);
        if (['hidden', 'clip', 'auto', 'scroll'].includes(ac.overflowY) && ancestor.clientHeight > 0) {
          const ar = ancestor.getBoundingClientRect();
          if (r.bottom > ar.bottom + 1 || r.top < ar.top - 1) {
            issues.push(`clipped by ${ancestor.tagName}.${String(ancestor.className).slice(0, 34)}: "${(el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 24)}"`);
            break;
          }
        }
        ancestor = ancestor.parentElement;
      }
      const tag = el.tagName.toLowerCase();
      if (tag === 'button' || tag === 'a' || el.getAttribute('role') === 'button') {
        if (r.width < 43.5 || r.height < 43.5) {
          issues.push(`small target ${Math.round(r.width)}x${Math.round(r.height)}: ${(el.getAttribute('data-testid') || (el.textContent || '').trim()).slice(0, 24)}`);
        }
      }
    }
    return { label: `${root.className}`, issues: [...new Set(issues)].slice(0, 16) };
  });
}

test.describe('every screen, tab, detail and dialog is a single non-scrolling view (360×640)', () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test('all pages, tabs, NPC detail, event detail and dialogs pass the one-screen audit', async ({ page }) => {
    const issues: string[] = [];
    const check = async (name: string) => {
      await page.waitForTimeout(160);
      const result = await inspectScreen(page);
      if (result.issues.length) issues.push(`${name}: ${result.issues.join(' | ')}`);
    };

    await createCharacter(page, { name: '一屏客' });

    const pages: [string, string][] = [
      ['home', '.home-page'],
      ['cultivation', '.cultivation-page'],
      ['character', '.character-page'],
      ['inventory', '.inventory-page'],
      ['saves', '.saves-page'],
      ['help', '.help-page'],
      ['more', '.more-page'],
      ['map', '.p2-map-page'],
      ['npcs', '.p2-npc-page'],
      ['worldlog', '.p2-worldlog-page'],
    ];

    for (const [hash, selector] of pages) {
      await goHash(page, `#/${hash}`);
      await expect(page.locator(selector)).toBeVisible();
      await check(hash);
      await page.screenshot({ path: `screenshots/one-screen-360-${hash}.png`, fullPage: false });
      const tabs = page.locator('.page [role="tab"]');
      const count = await tabs.count();
      for (let i = 0; i < count; i++) {
        const tab = tabs.nth(i);
        if ((await tab.getAttribute('aria-selected')) === 'true') continue;
        const name = (await tab.innerText()).trim().replace(/\s+/g, ' ').slice(0, 18);
        await tab.click();
        await check(`${hash}/${name}`);
      }
    }

    // NPC detail: click a roster card, then walk every detail tab.
    await goHash(page, '#/npcs');
    await expect(page.getByTestId('p2-npc-lu_shouzhuo')).toBeVisible();
    await page.getByTestId('p2-npc-lu_shouzhuo').click();
    await expect(page.getByTestId('p2-npc-detail')).toBeVisible();
    await check('npc-detail');
    await page.screenshot({ path: 'screenshots/one-screen-360-npc-detail.png', fullPage: false });
    for (const tab of ['npc-profile', 'npc-bond', 'npc-act']) {
      const button = page.getByTestId(`screen-tab-${tab}`);
      if ((await button.count()) > 0) {
        await button.click();
        await check(`npc-detail/${tab}`);
      }
    }

    // World log: tabs are buttons (not role=tab); reach the event detail too.
    await goHash(page, '#/worldlog');
    await expect(page.getByTestId('p2-worldlog-page')).toBeVisible();
    for (const tab of ['chronicle', 'past', 'events']) {
      const button = page.getByTestId(`p2-log-tab-${tab}`);
      if ((await button.count()) > 0) {
        await button.click();
        await check(`worldlog/${tab}`);
      }
    }
    const cave = page.getByTestId('p2-event-evt_ancient_cave_1');
    if ((await cave.count()) > 0) {
      await cave.click();
      await expect(page.getByTestId('p2-event-detail')).toBeVisible();
      await check('worldlog/event-detail');
      await page.screenshot({ path: 'screenshots/one-screen-360-event-detail.png', fullPage: false });
      await page.getByTestId('p2-event-detail-back').click();
    }

    // Dialogs: journal, about, breakthrough and save import preview.
    await goHash(page, '#/home');
    await page.getByRole('button', { name: /洞府记事/ }).click();
    await expectDialogFits(page, 'home-journal-modal');
    await check('home-journal-modal');
    await page.locator('.modal-close').click();

    await goHash(page, '#/more');
    await page.getByTestId('more-about').click();
    await expectDialogFits(page, 'more-about-modal');
    await check('more-about-modal');
    await page.keyboard.press('Escape');

    await goHash(page, '#/cultivation');
    await page.getByTestId('open-breakthrough').click();
    await expectDialogFits(page, 'breakthrough-modal');
    await check('breakthrough-modal');
    await page.locator('.modal-close').click();

    await goHash(page, '#/saves');
    await page.getByTestId('import-save-input').setInputFiles('tests/fixtures/ending-v1.json');
    await expectDialogFits(page, 'import-preview-modal');
    await check('import-preview-modal');
    await page.screenshot({ path: 'screenshots/one-screen-360-import-preview.png', fullPage: false });
    await page.getByRole('button', { name: '取消', exact: true }).click();

    expect(issues, `${issues.length} one-screen issue group(s)`).toEqual([]);
  });

  test('landscape phone shows only a rotate gate and never scrolls', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    await expect(page.locator('.rotate-gate')).toBeVisible();
    const geo = await page.evaluate(() => ({
      ih: innerHeight,
      dh: document.documentElement.scrollHeight,
      gate: getComputedStyle(document.querySelector('.rotate-gate') as HTMLElement).display,
    }));
    expect(geo.gate).toBe('flex');
    expect(geo.dh).toBeLessThanOrEqual(geo.ih + 1);
  });
});
