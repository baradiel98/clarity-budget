import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/** The QA review's High findings, in the sample data on its own day. */
const LONG = 'M'.repeat(100);
async function open(page: Page, path = '/transactions') {
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dec 26');
  if (path !== '/') await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
}
const rows = (page: Page) => page.locator('tr[data-row], .tx-item');
async function add(page: Page, name: string, full: boolean) {
  await page.keyboard.press('n');
  if (full) await page.getByTestId('qa-more').click();
  await page.getByTestId(full ? 'amount' : 'qa-amount').fill('12.34');
  await page.getByTestId(full ? 'merchant' : 'qa-where').fill(name);
}

for (const [size, width, height] of [['desktop', 1280, 900], ['phone', 390, 844]] as const) for (const full of [false, true]) {
  test(`H1: a double-click on Save adds one transaction and opens nothing (${size}, ${full ? 'full form' : 'Quick add'})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const gap of [40, 250, 450]) {
      await open(page);
      await add(page, 'Double Test', full);
      const save = page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true });
      await page.waitForTimeout(500); // the form has arrived
      const b = (await save.boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2;
      if (size === 'desktop') await page.evaluate((to) => { const r = document.querySelectorAll('tr[data-row]')[6]!.getBoundingClientRect(); document.scrollingElement!.scrollTop += r.top + r.height / 2 - to; }, y); // a row lies under the button
      await page.mouse.click(x, y);
      await page.waitForTimeout(gap);
      await page.mouse.click(x, y, { clickCount: 2 });
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.waitForTimeout(500);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe('/transactions');
      await expect(rows(page).filter({ hasText: 'Double Test' })).toHaveCount(1);
    }
  });
}

test('H1: a double-click on Save still asks about a possible duplicate; Cancel, Escape and the backdrop close; rows still open', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 2; i++) {
    await add(page, 'Twice Shop', false);
    const save = page.getByTestId('qa-save');
    if (i === 0) await save.click(); else await save.dblclick();
    if (i === 0) { await expect(page.getByRole('dialog')).toHaveCount(0); await page.waitForTimeout(900); } // a press this soon in the same place would still be the first double-click's
  }
  await expect(page.getByTestId('qa-save')).toHaveText('Save anyway');
  await expect(rows(page).filter({ hasText: 'Twice Shop' })).toHaveCount(1);
  await page.waitForTimeout(900);
  await page.getByTestId('qa-save').click();
  await expect(rows(page).filter({ hasText: 'Twice Shop' })).toHaveCount(2);

  await rows(page).nth(4).dblclick(); // a double-click on a row still opens its form
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('n');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.mouse.click(6, 450);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('H1: on a phone, a double tap on Save asks about a possible duplicate instead of saving it', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await open(page);
  await add(page, 'Twice Shop', false);
  await page.getByTestId('qa-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await add(page, 'Twice Shop', false);
  await page.waitForTimeout(900); // the sheet has arrived
  const b = (await page.getByTestId('qa-save').boundingBox())!;
  for (const wait of [180, 0]) { await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(wait); }
  await expect(page.getByTestId('qa-save')).toHaveText('Save anyway');
  await expect(rows(page).filter({ hasText: 'Twice Shop' })).toHaveCount(1);
  await page.close();
});

test('H2 and H3 on the page: the card notes, the bills total and what the transfers total leaves out', async ({ page }) => {
  await open(page, '/planning');
  const day = (d: string) => page.getByTestId('tl-day').filter({ has: page.getByRole('heading', { name: new RegExp(d) }) });
  await expect(day('Jan 9').getByTestId('tl-card-note')).toHaveText('On Visa Card: counted in Card payment on Jan 25');
  await expect(day('Jan 25').getByTestId('tl-card-note')).toHaveText('$253.41 owed today + Streaming $15.49');
  await expect(day('Jan 25')).toContainText('268.90');
  await expect(day('Feb 9').getByTestId('tl-card-note')).toHaveText('On Visa Card: counted in Card payment on Feb 25, after this list ends');
  await expect(page.getByTestId('plan-total-bills')).toHaveText('About $1,621.89 a month$19,462.68 a year');
  await expect(page.getByTestId('plan-total-transfers')).toContainText('$250.00 a monthCard payment isn’t included');
});

for (const width of [360, 390, 440, 1280]) test(`H4: a name of 100 characters at ${width}: the amount stays in view, nothing scrolls sideways, Edit shows it whole`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await open(page);
  await add(page, 'M'.repeat(120), true);
  await expect(page.getByTestId('name-count')).toContainText('120/100');
  const save = page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true });
  await save.click();
  await expect(page.getByRole('dialog').getByText('This name has 120 characters. The most is 100: shorten it by 20.')).toBeVisible();
  await page.getByTestId('merchant').fill(LONG);
  await expect(page.getByTestId('name-count')).toContainText('100/100');
  await save.click();
  const toast = page.locator('.toast').filter({ hasText: 'Added' });
  await expect(toast).toContainText(`Added ${'M'.repeat(23)}… −$12.34`);
  expect((await toast.boundingBox())!.height).toBeLessThanOrEqual(112); // three lines at most (was 278)
  expect(await toast.locator('.nowrap').evaluate((e) => [e.textContent, e.getClientRects().length])).toEqual(['−$12.34', 1]); // the sign stays with its figure
  const row = rows(page).filter({ hasText: LONG });
  await expect(row).toHaveCount(1);
  const amount = (await row.getByText('−$12.34').boundingBox())!;
  expect(amount.x).toBeGreaterThan(0);
  expect(amount.x + amount.width).toBeLessThanOrEqual(width);
  for (const p of ['/transactions', '/', '/budget', '/reports', '/insights']) {
    await page.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }, p);
    await page.waitForTimeout(200);
    expect(await page.evaluate(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.table-wrap')].map((e) => e.scrollWidth - e.clientWidth)].filter((n) => n > 0)), p).toEqual([]);
  }
  await page.evaluate(() => { history.pushState({}, '', '/transactions'); dispatchEvent(new PopStateEvent('popstate')); });
  await rows(page).filter({ hasText: LONG }).getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: /^Edit/ }).first().click();
  await expect(page.getByTestId('merchant')).toHaveValue(LONG);
});
