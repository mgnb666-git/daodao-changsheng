import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createCharacter, expectDialogFits, gotoApp } from './helpers';

const VIEWPORTS = [
  { width: 360, height: 640 },
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
];

fs.mkdirSync('screenshots', { recursive: true });

async function runAxe(page: import('@playwright/test').Page, name: string): Promise<void> {
  // Wait out the 0.35s page fade-in so contrast is measured on the settled UI.
  await page.waitForTimeout(500);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  for (const violation of results.violations) {
    console.log(`[axe ${name}] ${violation.impact} ${violation.id}: ${violation.help} (${violation.nodes.length} nodes)`);
    for (const node of violation.nodes.slice(0, 3)) {
      console.log('   ', node.target.join(' '), '->', node.failureSummary?.slice(0, 220));
    }
  }
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => v.id), `serious/critical axe violations on ${name}`).toEqual([]);
}

test.describe('one-screen responsive layout, touch targets and axe', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('home fits every viewport without page scroll; shell swaps; targets ≥44px; landscape asks to rotate', async ({ page }) => {
    await gotoApp(page);
    await runAxe(page, 'title');

    await createCharacter(page, { name: '山海客' });
    await page.waitForTimeout(400);
    await runAxe(page, 'home');

    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      if (vp.width > vp.height && vp.height <= 500) {
        await expect(page.locator('.rotate-gate')).toBeVisible();
        const gate = await page.evaluate(() => ({
          ih: innerHeight,
          dh: document.documentElement.scrollHeight,
          gate: getComputedStyle(document.querySelector('.rotate-gate') as HTMLElement).display,
        }));
        expect(gate.gate, 'rotate gate shown in landscape phone').toBe('flex');
        expect(gate.dh, `landscape ${vp.width}x${vp.height} no page scroll`).toBeLessThanOrEqual(gate.ih + 1);
        continue;
      }
      await expect(page.locator('.rotate-gate')).toBeHidden();
      const geo = await page.evaluate(() => {
        const style = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).display : 'missing';
        };
        const pageEl = document.querySelector('.page') as HTMLElement | null;
        const visible = (el: Element) => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none';
        };
        const targets = [...document.querySelectorAll('button, a, summary, [role="button"]')]
          .filter(visible)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30),
              cls: String(el.className),
              h: Math.round(r.height),
              w: Math.round(r.width),
            };
          });
        const scrollables = [...document.querySelectorAll('*')]
          .filter((el) => {
            const cs = getComputedStyle(el);
            return visible(el) && (cs.overflowY === 'auto' || cs.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 1;
          })
          .map((el) => `${el.tagName}.${String(el.className).slice(0, 30)}`);
        return {
          innerWidth: window.innerWidth,
          innerHeight: window.innerHeight,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          scrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight,
          pageClient: pageEl?.clientHeight ?? 0,
          pageScroll: pageEl?.scrollHeight ?? 0,
          bottomNav: style('.bottom-nav'),
          sidebar: style('.sidebar'),
          rightRail: style('.right-rail'),
          targets,
          scrollables,
        };
      });
      const where = `${vp.width}x${vp.height}`;
      expect(geo.scrollWidth, `document horizontal overflow at ${where}`).toBeLessThanOrEqual(geo.innerWidth + 1);
      expect(geo.bodyScrollWidth, `body horizontal overflow at ${where}`).toBeLessThanOrEqual(geo.innerWidth + 1);
      expect(geo.scrollHeight, `document vertical scroll at ${where}`).toBeLessThanOrEqual(geo.innerHeight + 1);
      expect(geo.bodyScrollHeight, `body vertical scroll at ${where}`).toBeLessThanOrEqual(geo.innerHeight + 1);
      expect(geo.pageScroll, `.page vertical scroll at ${where}`).toBeLessThanOrEqual(geo.pageClient + 1);
      expect(geo.scrollables, `visible auto-scroll containers at ${where}`).toEqual([]);
      if (vp.width < 1024) {
        expect(geo.bottomNav, 'bottom nav shown on narrow screen').not.toBe('none');
        expect(geo.sidebar, 'sidebar hidden on narrow screen').toBe('none');
      } else {
        expect(geo.bottomNav, 'bottom nav hidden on desktop').toBe('none');
        expect(geo.sidebar, 'sidebar shown on desktop').not.toBe('none');
      }
      if (vp.width >= 1440) {
        expect(geo.rightRail).not.toBe('none');
      } else {
        expect(geo.rightRail).toBe('none');
      }
      const tooSmall = geo.targets.filter((t) => t.h < 43.5 || t.w < 43.5);
      expect(tooSmall, `targets below 44px at ${where}: ${JSON.stringify(tooSmall)}`).toEqual([]);
      await page.screenshot({ path: `screenshots/one-screen-home-${vp.width}x${vp.height}.png`, fullPage: false });
    }

    // 360×640: fixed one-screen breakthrough dialog, no body or page scroll.
    await page.setViewportSize({ width: 360, height: 640 });
    await page.waitForTimeout(200);
    await page.locator('.bottom-link').filter({ hasText: '修行' }).click();
    await expect(page.locator('.realm-title')).toBeVisible();
    await runAxe(page, 'cultivation');
    await page.screenshot({ path: 'screenshots/one-screen-cultivation-360.png', fullPage: false });
    await page.getByTestId('open-breakthrough').click();
    await expectDialogFits(page, 'breakthrough-modal');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await page.screenshot({ path: 'screenshots/one-screen-breakthrough-360.png', fullPage: false });
    await page.locator('.modal-close').click();
    await expect(page.getByTestId('breakthrough-modal')).toHaveCount(0);

    // Keyboard: Esc closes a closeable dialog, Alt+1/2/3/4/5 switch pages.
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+1');
    await expect(page.locator('.home-page')).toBeVisible();
    await page.keyboard.press('Alt+3');
    await expect(page.locator('.cultivation-page')).toBeVisible();
    await page.keyboard.press('Alt+4');
    await expect(page.locator('.inventory-page')).toBeVisible();
    await page.keyboard.press('Alt+2');
    await expect(page.locator('.character-page')).toBeVisible();
    await page.keyboard.press('Alt+5');
    await expect(page.locator('.more-page')).toBeVisible();
  });
});
