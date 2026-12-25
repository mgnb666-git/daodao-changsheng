import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createCharacter, gotoApp } from './helpers';

const VIEWPORTS = [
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

test.describe('responsive layout, touch targets, modal scroll and axe', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('all seven viewports are free of overflow; shell swaps correctly; targets ≥44px; modal fits', async ({ page }) => {
    await gotoApp(page);
    await runAxe(page, 'title');

    await createCharacter(page, { name: '山海客' });
    await page.waitForTimeout(400);
    await runAxe(page, 'home');

    // Screenshot + geometry checks at each required viewport.
    for (const vp of VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(300);
      const geo = await page.evaluate(() => {
        const style = (sel: string) => {
          const el = document.querySelector(sel);
          return el ? getComputedStyle(el).display : 'missing';
        };
        const targets = [...document.querySelectorAll('button, a, summary, [role="button"]')]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && r.bottom > 0 && r.top < window.innerHeight;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 30), cls: String(el.className), h: Math.round(r.height), w: Math.round(r.width) };
          });
        return {
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          bodyScrollWidth: document.body.scrollWidth,
          bottomNav: style('.bottom-nav'),
          sidebar: style('.sidebar'),
          rightRail: style('.right-rail'),
          targets,
        };
      });
      expect(geo.scrollWidth, `document overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(geo.innerWidth + 1);
      expect(geo.bodyScrollWidth).toBeLessThanOrEqual(geo.innerWidth + 1);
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
      expect(tooSmall, `targets below 44px at ${vp.width}x${vp.height}: ${JSON.stringify(tooSmall)}`).toEqual([]);
      await page.screenshot({ path: `screenshots/final-home-${vp.width}x${vp.height}.png`, fullPage: false });
    }

    // 360×800: breakthrough modal is full-screen, internally scrollable, and locks body scroll.
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(200);
    await page.locator('.bottom-link').filter({ hasText: '修行' }).click();
    await expect(page.locator('.realm-panel')).toBeVisible();
    await runAxe(page, 'cultivation');
    await page.screenshot({ path: 'screenshots/final-cultivation-360.png', fullPage: false });
    await page.getByTestId('open-breakthrough').click();
    await expect(page.getByTestId('breakthrough-modal')).toBeVisible();
    await page.waitForTimeout(450);
    const modalGeo = await page.evaluate(() => {
      const panel = document.querySelector('[data-testid="breakthrough-modal"]') as HTMLElement;
      const body = panel.querySelector('.modal-body') as HTMLElement;
      const r = panel.getBoundingClientRect();
      return {
        vw: window.innerWidth,
        vh: window.innerHeight,
        left: r.left,
        top: r.top,
        right: r.right,
        bottom: r.bottom,
        panelOverflowY: getComputedStyle(panel).overflowY,
        bodyOverflowY: getComputedStyle(body).overflowY,
        bodyScrollable: body.scrollHeight > body.clientHeight,
        docOverflow: document.body.style.overflow,
      };
    });
    expect(modalGeo.left).toBeGreaterThanOrEqual(-1);
    expect(modalGeo.top).toBeGreaterThanOrEqual(-1);
    expect(modalGeo.right).toBeLessThanOrEqual(modalGeo.vw + 1);
    expect(modalGeo.bottom).toBeLessThanOrEqual(modalGeo.vh + 1);
    expect(modalGeo.bodyOverflowY).toMatch(/auto|scroll/);
    expect(modalGeo.bodyScrollable).toBe(true);
    expect(modalGeo.docOverflow).toBe('hidden');
    await page.screenshot({ path: 'screenshots/final-breakthrough-360.png', fullPage: false });
    await page.locator('.modal-close').click();
    await expect(page.getByTestId('breakthrough-modal')).toHaveCount(0);

    // Keyboard: Esc closes a closeable dialog, Alt+1 returns home, Alt+3 returns to cultivation.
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
