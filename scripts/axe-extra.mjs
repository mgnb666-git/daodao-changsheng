import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
const page = await context.newPage();
const scan = async (name) => {
  await page.waitForTimeout(500);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  console.log(`${name}: ${r.violations.length} total, ${bad.length} serious/critical`);
  for (const v of bad) {
    console.log(`  ${v.impact} ${v.id}: ${v.nodes.length} nodes`);
    for (const n of v.nodes.slice(0, 2)) console.log('    ', n.target.join(' '), '->', (n.failureSummary || '').slice(0, 180));
  }
};
await page.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await page.getByTestId('new-game').first().click();
await scan('creation step1');
await page.getByTestId('name-input').fill('测试道友');
await page.getByTestId('trait-jin_shen').click();
await page.getByTestId('trait-gu_ao').click();
await page.getByTestId('next-step').click();
await scan('creation step2');
await page.getByTestId('next-step').click();
await scan('creation step3');
await page.getByTestId('next-step').click();
await scan('creation step4');
await page.getByTestId('confirm-creation').click();
await page.waitForTimeout(4200);
for (const [hash, name, sel] of [
  ['#/home', 'home', '.home-page'],
  ['#/character', 'character', '.character-page'],
  ['#/inventory', 'inventory', '.inventory-page'],
  ['#/more', 'more', '.more-page'],
  ['#/saves', 'saves', '.saves-page'],
  ['#/help', 'help', '.help-page'],
]) {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForSelector(sel);
  await scan(name);
}
await browser.close();
