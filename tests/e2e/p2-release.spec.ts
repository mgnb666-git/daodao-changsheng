import fs from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { createCharacter, goHash, gotoApp } from './helpers';

fs.mkdirSync('screenshots', { recursive: true });

const VIEWPORTS = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
  { width: 768, height: 1024 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 844, height: 390 },
];

async function runAxe(page: Page, name: string): Promise<void> {
  await page.waitForTimeout(450);
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  for (const violation of results.violations) {
    console.log(`[axe ${name}] ${violation.impact} ${violation.id}: ${violation.help} (${violation.nodes.length} nodes)`);
    for (const node of violation.nodes.slice(0, 4)) {
      console.log('   ', node.target.join(' '), '->', node.failureSummary?.slice(0, 240));
    }
  }
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => v.id), `serious/critical axe violations on ${name}`).toEqual([]);
}

test.describe('P2A public playtest release', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('title, help and more page carry P2A v0.2.0 branding (not stale P1 labels)', async ({ page }) => {
    await gotoApp(page);
    await expect(page.locator('.title-version')).toHaveText('P2A · v0.2.0');
    await expect(page.locator('.title-foot')).toContainText('P2A 世界一角');
    await page.screenshot({ path: 'screenshots/p2-release-title-390.png' });
    await createCharacter(page, { name: '问路人' });
    await goHash(page, '#/help');
    await expect(page.locator('.help-page')).toContainText('P2A 世界一角 · 可玩切片怎么玩');
    await page.getByTestId('screen-tab-system').click();
    await expect(page.locator('.help-version')).toContainText('P2A · 世界一角 · 可玩切片');
    await expect(page.locator('.help-version')).toContainText('v0.2.0');
    await expect(page.locator('.help-version')).toContainText('p2a-1.0.0');
    await goHash(page, '#/more');
    await page.getByTestId('more-about').click();
    await expect(page.locator('.more-about')).toContainText('P2A');
    await expect(page.locator('.more-about')).toContainText('v0.2.0');
    await page.keyboard.press('Escape');
    await goHash(page, '#/home');
    await expect(page.locator('.sidebar-version')).toBeAttached();
    await expect(page.locator('.sidebar-version')).toHaveText('P2A · 世界一角 · 可玩切片');
  });

  test('map, NPC and world-log pages fit all seven viewports with 44px targets and no serious axe issues', async ({ page }) => {
    await createCharacter(page, { name: '山海客', originId: 'mortal_family' });
    for (const target of [
      { hash: '#/map', selector: '.p2-map-page', name: 'map' },
      { hash: '#/npcs', selector: '.p2-npc-page', name: 'npcs' },
      { hash: '#/worldlog', selector: '.p2-worldlog-page', name: 'worldlog' },
    ]) {
      await goHash(page, target.hash);
      await expect(page.locator(target.selector)).toBeVisible();
      for (const vp of VIEWPORTS) {
        await page.setViewportSize(vp);
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(220);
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
              return { text: (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 36), h: Math.round(r.height), w: Math.round(r.width) };
            });
          return {
            innerWidth: window.innerWidth,
            scrollWidth: document.documentElement.scrollWidth,
            bodyScrollWidth: document.body.scrollWidth,
            bottomNav: style('.bottom-nav'),
            sidebar: style('.sidebar'),
            targets,
          };
        });
        expect(geo.scrollWidth, `${target.name} overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(geo.innerWidth + 1);
        expect(geo.bodyScrollWidth, `${target.name} body overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(geo.innerWidth + 1);
        if (vp.width < 1024) {
          expect(geo.bottomNav, `${target.name} bottom nav`).not.toBe('none');
          expect(geo.sidebar, `${target.name} sidebar hidden`).toBe('none');
        } else {
          expect(geo.bottomNav, `${target.name} bottom nav hidden`).toBe('none');
          expect(geo.sidebar, `${target.name} sidebar shown`).not.toBe('none');
        }
        const tooSmall = geo.targets.filter((t) => t.h < 43.5 || t.w < 43.5);
        expect(tooSmall, `${target.name} targets below 44px at ${vp.width}x${vp.height}: ${JSON.stringify(tooSmall)}`).toEqual([]);
      }
      await page.setViewportSize({ width: 390, height: 844 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await runAxe(page, target.name);
    }
  });
});
