// Verifies a production build served under /daodao-changsheng/ (GitHub Pages shape).
import { chromium } from '@playwright/test';

const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined;
const base = process.env.BASE_URL || 'http://127.0.0.1:4174/daodao-changsheng/';
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
const failures = [];
const consoleErrors = [];
page.on('requestfailed', (req) => failures.push(`${req.method()} ${req.url()} ${req.failure()?.errorText ?? ''}`));
page.on('response', (res) => {
  if (res.status() >= 400) failures.push(`${res.status()} ${res.url()}`);
});
page.on('pageerror', (err) => consoleErrors.push(err.message));
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
await page.goto(base, { waitUntil: 'networkidle' });
await page.waitForTimeout(300);
const title = await page.title();
const logo = await page.locator('.title-logo').innerText();
await page.getByTestId('new-game').first().click();
await page.waitForTimeout(350);
const hasName = await page.getByTestId('name-input').isVisible();
if (title !== '大道长生' || !logo.includes('大道') || !hasName) {
  throw new Error(`Sub-path app did not render correctly: title=${title} logo=${logo} hasName=${hasName}`);
}
if (failures.length || consoleErrors.length) {
  throw new Error(`Sub-path load had failures:\n${failures.join('\n')}\n${consoleErrors.join('\n')}`);
}
await page.screenshot({ path: 'docs/screenshots/final-creation-390.png' });
console.log(`Sub-path OK: ${base} · title="${title}" · creation form visible · 0 request/console errors`);
await browser.close();
