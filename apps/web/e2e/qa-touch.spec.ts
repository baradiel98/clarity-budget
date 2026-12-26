import { expect, test, type Browser, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * H1 again, with real touches (the first tests used a mouse, which missed it): the browser is given the finger's own events,
 * by its own clock, whether or not the page has caught up. `slow` makes the page's processor that many times slower.
 */
async function phone(browser: Browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  await page.clock.setFixedTime(new Date('2026-12-26T15:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Dec 26');
  const cdp = await context.newCDPSession(page);
  const go = (path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
  const slow = (rate: number) => cdp.send('Emulation.setCPUThrottlingRate', { rate });
  /** Taps at these moments (ms from the first); none waits for the page to answer the one before. */
  const tap = async (x: number, y: number, moments: number[]) => {
    const sent: Promise<unknown>[] = [], start = Date.now();
    const until = async (ms: number) => { const left = start + ms - Date.now(); if (left > 0) await new Promise((r) => setTimeout(r, left)); };
    for (const m of moments) {
      await until(m);
      sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }));
      await until(m + 25);
      sent.push(cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }));
    }
    await Promise.all(sent);
  };
  return { page, go, slow, tap, done: () => context.close() };
}
const middle = async (page: Page, name: string) => { const b = (await page.getByRole('dialog').getByRole('button', { name, exact: true }).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const; };

for (const rate of [1, 6]) for (const full of [false, true]) {
  test(`a double tap on Save adds one transaction and opens nothing (${full ? 'full form' : 'Quick add'}, ${rate === 1 ? 'normal speed' : 'a phone 6 times slower'})`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { page, go, slow, tap, done } = await phone(browser);
    let n = 0;
    for (const moments of [[0, 40], [0, 120], [0, 300], [0, 600], [0, 150, 300]]) {
      await go('/transactions');
      await page.keyboard.press('n');
      if (full) await page.getByTestId('qa-more').click();
      await page.getByTestId(full ? 'amount' : 'qa-amount').fill(`${10 + n}.34`);
      await page.getByTestId(full ? 'merchant' : 'qa-where').fill(`Touch Test ${n}`);
      await page.waitForTimeout(700); // the sheet has arrived
      const [x, y] = await middle(page, 'Save');
      await slow(rate);
      await tap(x, y, moments);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await slow(1);
      await page.waitForTimeout(400);
      expect(new URL(page.url()).pathname, `taps at ${moments.join(', ')} ms`).toBe('/transactions');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.tx-item').filter({ hasText: `Touch Test ${n}` })).toHaveCount(1);
      n++;
    }
    await done();
  });
}

test('a slow double tap on Save asks about a duplicate and never answers the question itself', async ({ browser }) => {
  test.setTimeout(60_000);
  const { page, go, slow, tap, done } = await phone(browser);
  await go('/transactions');
  for (const moments of [[0], [0, 250]]) {
    await page.keyboard.press('n');
    await page.getByTestId('qa-amount').fill('12.34');
    await page.getByTestId('qa-where').fill('Twice Shop');
    await page.waitForTimeout(900);
    const [x, y] = await middle(page, 'Save');
    if (moments.length > 1) await slow(6);
    await tap(x, y, moments);
    if (moments.length === 1) { await expect(page.getByRole('dialog')).toHaveCount(0); await page.waitForTimeout(900); }
  }
  await expect(page.getByTestId('qa-save')).toHaveText('Save anyway');
  await slow(1);
  await page.waitForTimeout(900);
  await expect(page.locator('.tx-item').filter({ hasText: 'Twice Shop' })).toHaveCount(1);
  await tap(...await middle(page, 'Save anyway'), [0]); // read, and pressed once more: that is an answer
  await expect(page.locator('.tx-item').filter({ hasText: 'Twice Shop' })).toHaveCount(2);
  await done();
});

test('once the page is back it answers to touch again: elsewhere at once, and in the same place after a moment', async ({ browser }) => {
  const { page, go, tap, done } = await phone(browser);
  await go('/transactions');
  const close = async (amount: string, where: string) => {
    await page.keyboard.press('n');
    await page.getByTestId('qa-amount').fill(amount);
    await page.getByTestId('qa-where').fill(where);
    await page.waitForTimeout(700); // the sheet has arrived, and Save is where it will stay
    const [x, y] = await middle(page, 'Save');
    await tap(x, y, [0]);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.locator('.sheet-view')).toHaveCount(0);
    return [x, y] as const;
  };
  await close('5', 'Corner Bakery');
  await page.waitForTimeout(150);
  const home = (await page.getByRole('link', { name: 'Home' }).or(page.getByRole('button', { name: 'Home' })).last().boundingBox())!;
  await tap(home.x + home.width / 2, home.y + home.height / 2, [0]);
  await expect(page).toHaveURL(/\/$/);
  await go('/transactions');
  const [x, y] = await close('17', 'Garden Supply');
  await page.waitForTimeout(900);
  await tap(x, y, [0]);
  await expect(page).toHaveURL(/\/reports$/); // what lies under Save
  await done();
});

test('typing in what opened means the next press is a new one, however quick', async ({ browser }) => {
  const { page, go, done } = await phone(browser);
  await go('/what-if');
  for (const n of [1, 2, 3]) {
    await page.getByTestId('whatif-add').click();
    await page.getByTestId('whatif-kind-purchase').click();
    await page.getByTestId('whatif-amount').fill(String(20 + n));
    await page.getByTestId('whatif-save').click(); // no pause at all
    await expect(page.getByTestId('whatif-card')).toHaveCount(n);
    await page.waitForTimeout(900);
  }
  await done();
});
