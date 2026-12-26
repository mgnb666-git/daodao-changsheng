import { expect, type Page } from '@playwright/test';

export async function gotoApp(page: Page): Promise<void> {
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await expect(page.getByTestId('new-game').first()).toBeVisible({ timeout: 15000 });
}

export async function waitGameIdle(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const main = document.querySelector('[data-testid="game-main"]');
      return Boolean(main) && main!.getAttribute('aria-busy') !== 'true';
    },
    undefined,
    { timeout: 20000 },
  );
}

/**
 * Resolve any pending event / breakthrough result. Safe options (usually the
 * last "leave/ignore/seal" choice) are always picked so tests do not depend on
 * random event checks. Loops because a reawakened long action can trigger
 * another event at its next checkpoint.
 */
export async function handlePending(page: Page, maxRounds = 24): Promise<void> {
  for (let round = 0; round < maxRounds; round++) {
    await waitGameIdle(page);
    const pending = page.getByTestId('pending-decision');
    if ((await pending.count()) === 0) {
      await page.waitForTimeout(80);
      if ((await pending.count()) === 0) return;
    }
    const ack = page.getByTestId('ack-decision');
    if (await ack.count()) {
      await ack.click();
      await page.waitForTimeout(120);
      continue;
    }
    const options = pending.locator('[data-testid^="event-option-"]:not([disabled])');
    const count = await options.count();
    if (!count) throw new Error('Pending event has no selectable option');
    await options.nth(count - 1).click();
    await page.waitForTimeout(120);
  }
  throw new Error('Too many nested pending decisions');
}

export async function startAction(page: Page, testId: string): Promise<void> {
  const button = page.getByTestId(testId);
  await expect(button).toBeEnabled({ timeout: 10000 });
  await button.click();
  await page.waitForTimeout(200);
  await handlePending(page);
}

export interface CreateOptions {
  name?: string;
  originId?: string;
  traits?: string[];
  free?: boolean;
  rootTypeId?: string;
  qualityId?: string;
  physiqueId?: string;
}

/** Walk the four-step creation wizard with deterministic, valid selections. */
export async function createCharacter(page: Page, options: CreateOptions = {}): Promise<void> {
  await gotoApp(page);
  await page.getByTestId('new-game').first().click();
  await expect(page.getByTestId('name-input')).toBeVisible();
  await page.getByTestId('name-input').fill(options.name ?? '云长生');
  // One-screen creation: name and traits live on separate tap tabs.
  if (await page.getByTestId('screen-tab-traits').count()) {
    await page.getByTestId('screen-tab-traits').click();
  }
  for (const trait of options.traits ?? ['jin_shen', 'gu_ao']) {
    await page.getByTestId(`trait-${trait}`).click();
  }
  await page.getByTestId('next-step').click();
  await expect(page.getByTestId('origin-mortal_family')).toBeVisible();
  if (options.originId) {
    await page.getByTestId(`origin-${options.originId}`).click();
  }
  await page.getByTestId('next-step').click();
  await expect(page.getByTestId('mode-standard')).toBeVisible();
  if (options.free) {
    await page.getByTestId('mode-free').click();
    await page.getByTestId(`free-root-${options.rootTypeId ?? 'heaven'}`).click();
    const freePager = page.getByTestId('free-pager');
    if (await freePager.count()) {
      const next = freePager.getByRole('button', { name: /下一页/ });
      if (await next.isEnabled()) await next.click();
    }
    if ((options.rootTypeId ?? 'heaven') !== 'none') {
      await page.getByTestId(`free-quality-${options.qualityId ?? 'shang'}`).click();
    }
    await page.getByTestId(`free-physique-${options.physiqueId ?? 'fan_ti'}`).click();
  } else {
    await expect(page.locator('.fate-card')).toHaveCount(3);
  }
  await page.getByTestId('next-step').click();
  await expect(page.getByTestId('confirm-creation')).toBeVisible();
  await expect(page.getByTestId('confirm-creation')).toBeEnabled({ timeout: 10000 });
  await page.getByTestId('confirm-creation').click();
  await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(350);
  await handlePending(page);
}

export async function goHash(page: Page, hash: string): Promise<void> {
  await page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
  await page.waitForTimeout(350);
}

/** Assert a dialog fits the viewport and neither its body nor the page scrolls. */
export async function expectDialogFits(page: Page, testId: string): Promise<void> {
  await expect(page.getByTestId(testId)).toBeVisible();
  await page.waitForTimeout(80);
  const geo = await page.evaluate((id) => {
    const panel = document.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
    const body = panel?.querySelector('.modal-body') as HTMLElement | null;
    const r = panel?.getBoundingClientRect();
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      left: r?.left ?? 9999,
      top: r?.top ?? 9999,
      right: r?.right ?? -1,
      bottom: r?.bottom ?? -1,
      panelOverflow: panel ? getComputedStyle(panel).overflowY : '',
      bodyOverflow: body ? getComputedStyle(body).overflowY : '',
      panelScrollable: panel ? panel.scrollHeight > panel.clientHeight + 1 : true,
      bodyScrollable: body ? body.scrollHeight > body.clientHeight + 1 : true,
      docScroll: document.documentElement.scrollHeight,
      bodyScroll: document.body.scrollHeight,
    };
  }, testId);
  expect(geo.left, `${testId} left`).toBeGreaterThanOrEqual(-1);
  expect(geo.top, `${testId} top`).toBeGreaterThanOrEqual(-1);
  expect(geo.right, `${testId} right`).toBeLessThanOrEqual(geo.vw + 1);
  expect(geo.bottom, `${testId} bottom`).toBeLessThanOrEqual(geo.vh + 1);
  expect(geo.docScroll, `${testId} page scroll`).toBeLessThanOrEqual(geo.vh + 1);
  expect(geo.bodyScroll, `${testId} body scroll`).toBeLessThanOrEqual(geo.vh + 1);
  expect(geo.panelScrollable, `${testId} panel overflow`).toBe(false);
  expect(geo.bodyScrollable, `${testId} body overflow`).toBe(false);
}

export async function reloadAndResume(page: Page): Promise<void> {
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByTestId('game-main')).toBeVisible({ timeout: 15000 });
  await page.waitForTimeout(350);
  await waitGameIdle(page);
}
