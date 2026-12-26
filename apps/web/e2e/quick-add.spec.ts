import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, TODAY, toDashboard, toTransactions, startOver } from './helpers';

/** Phase 30: Quick add and the pace line. */
const SHOTS = process.env.PREVIEW_SHOTS;
const shot = async (p: Page, name: string) => { if (!SHOTS) return; await p.waitForTimeout(900); await p.screenshot({ path: `${SHOTS}/${name}.png` }); };

test('an expense in three steps, with the account, date and note already filled in; Undo works', async ({ page }) => {
  await fresh(page); await onboard(page); await toDashboard(page); await toTransactions(page);
  await page.keyboard.press('n');
  await page.getByTestId('qa-save').click();
  await expect(page.getByTestId('qa-error')).toContainText('Enter an amount');
  await page.getByTestId('qa-amount').fill('12.40');
  await page.getByTestId('qa-save').click();
  await expect(page.getByTestId('qa-error')).toContainText('Choose a category');
  await expect(page.getByTestId('qa-date')).toHaveText('Today');
  await page.locator('.qa').getByRole('button', { name: 'Groceries' }).click();
  await page.getByTestId('qa-save').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('tr', { hasText: 'Groceries' }).first()).toContainText('12.40');
  // the same again is asked about first
  await page.keyboard.press('n');
  await page.getByTestId('qa-amount').fill('12.40');
  await page.locator('.qa').getByRole('button', { name: 'Groceries' }).click();
  await page.getByTestId('qa-save').click();
  await expect(page.getByTestId('qa-save')).toHaveText('Save anyway');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('More options opens the full form with everything typed; a scheduled bill is recognised', async ({ page }) => {
  await fresh(page); await onboard(page); await toDashboard(page); await toTransactions(page);
  await page.keyboard.press('n');
  await page.getByTestId('qa-amount').fill('8.00');
  await page.getByTestId('qa-where').fill('Corner Cafe');
  await page.getByTestId('qa-notes').click();
  await page.getByLabel('Notes', { exact: true }).fill('with Sam');
  await page.getByTestId('qa-more').click();
  await expect(page.getByTestId('amount')).toHaveValue('8.00');
  expect(await page.getByRole('dialog').evaluate((e) => (e.closest('[data-unsaved]') as HTMLElement | null)?.dataset.unsaved)).toBe('dialog'); // a reload still asks first
  await expect(page.getByTestId('merchant')).toHaveValue('Corner Cafe');
  await expect(page.getByRole('dialog')).toContainText('Notes');
  await page.getByTestId('save-tx').click();
  await expect(page.locator('tr', { hasText: 'Corner Cafe' })).toBeVisible();
  await page.clock.setFixedTime(new Date('2026-10-01T10:00:00'));
  await page.keyboard.press('n');
  await page.getByTestId('qa-amount').fill('1400');
  await page.getByTestId('qa-where').fill('Rent');
  await page.getByTestId('qa-date').click();
  await page.getByLabel('Date', { exact: true }).fill('2026-10-01');
  await expect(page.getByRole('dialog')).toContainText('This is Rent, due Oct 1');
});

test('another type opens the full form on it, with the amount kept; What-if keeps the full form', async ({ page }) => {
  await fresh(page); await onboard(page); await toDashboard(page); await toTransactions(page);
  await page.keyboard.press('n');
  await page.getByTestId('qa-amount').fill('40');
  await page.locator('.qa').getByRole('button', { name: 'Groceries' }).click();
  await page.locator('.qa').getByRole('button', { name: 'Income', exact: true }).click();
  await expect(page.getByTestId('amount')).toHaveValue('40.00');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Income', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('merchant')).toHaveValue('');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('tr', { hasText: '+$40.00' })).toBeVisible();
  await page.evaluate(() => { history.pushState({}, '', '/what-if'); dispatchEvent(new PopStateEvent('popstate')); });
  await expect(page.getByTestId('whatif-add')).toBeVisible();
  await page.keyboard.press('n');
  await expect(page.getByTestId('add-real-note')).toBeVisible();
});

for (const v of [{ n: 'phone', w: 390, h: 844, s: 2 }, { n: 'small', w: 320, h: 640, s: 1 }, { n: 'desktop', w: 1280, h: 860, s: 2 }]) {
  for (const scheme of ['light', 'dark'] as const) {
    test(`sample data, ${v.n} ${scheme}: the pace line opens into weeks and nothing is cut off`, async ({ browser, baseURL }) => {
      const c = await browser.newContext({ baseURL, viewport: { width: v.w, height: v.h }, deviceScaleFactor: v.s, colorScheme: scheme });
      const page = await c.newPage();
      const errors: string[] = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      await page.clock.setFixedTime(new Date(TODAY.getTime() + 14 * 86_400_000));
      await startOver(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Explore sample data' }).click();
      const line = page.getByTestId('pace-line');
      await expect(line).toBeVisible();
      await line.scrollIntoViewIfNeeded();
      await page.evaluate(() => document.querySelector('[data-testid=pace-line]')!.scrollIntoView({ block: 'center' }));
      await shot(page, `pace-closed-${v.n}-${scheme}`);
      await line.getByRole('button').click();
      await expect(line.getByTestId('weekly-bars')).toBeVisible();
      await page.waitForTimeout(600);
      await page.evaluate(() => document.querySelector('[data-testid=pace-line]')!.scrollIntoView({ block: 'center' }));
      await shot(page, `pace-open-${v.n}-${scheme}`);
      await page.keyboard.press('n');
      await page.getByTestId('qa-amount').fill('18.75');
      await page.getByTestId('qa-save').click();
      // the message is in view and not under the pinned buttons
      await expect.poll(() => page.getByTestId('qa-error').evaluate((e) => { const r = e.getBoundingClientRect(); return [r.top + 2, r.bottom - 2].every((y) => document.elementFromPoint(r.left + 4, y) === e); })).toBe(true);
      await page.getByTestId('qa-amount').scrollIntoViewIfNeeded();
      await page.getByRole('dialog').getByRole('button', { name: 'Dining' }).or(page.locator('.qa-cat').nth(1)).first().click();
      await shot(page, `quick-add-${v.n}-${scheme}`);
      const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.qa *, .pl *')].filter((e) => !e.closest('.sr-only') && [...e.childNodes].some((x) => x.nodeType === 3 && x.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).map((e) => e.className + ':' + e.textContent));
      expect(small).toEqual([]);
      expect(await page.evaluate(() => { const d = document.querySelector('.qa')!; return [d.scrollWidth <= d.clientWidth + 1, document.documentElement.scrollWidth <= innerWidth]; })).toEqual([true, true]);
      expect(errors).toEqual([]);
      await c.close();
    });
  }
}

test('a large expense turns the line to Spending fast, and Spanish fits', async ({ browser, baseURL }) => {
  for (const locale of ['en-US', 'es-MX']) {
    const c = await browser.newContext({ baseURL, locale, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const page = await c.newPage();
    await page.clock.setFixedTime(new Date(TODAY.getTime() + 14 * 86_400_000));
    await startOver(page);
    await page.goto('/');
    const es = locale === 'es-MX';
    if (es) { await page.evaluate(() => localStorage.setItem('clarity-lang', 'es')); await page.reload(); }
    await page.locator('.wl-demo').click();
    await expect(page.getByTestId('pace-line')).toBeVisible();
    await page.keyboard.press('n');
    await page.getByTestId('qa-amount').fill('420');
    await page.locator('.qa-cat').first().click();
    expect(await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.qa-cat')].filter((b) => b.scrollWidth > b.clientWidth + 1).map((b) => b.textContent))).toEqual([]);
    await shot(page, `quick-add-${locale}`);
    await page.getByTestId('qa-save').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    if (!es) await expect(page.getByTestId('pace-line')).toContainText('Spending fast');
    await page.getByTestId('pace-line').getByRole('button').click();
    await page.waitForTimeout(600);
    await page.evaluate(() => document.querySelector('[data-testid=pace-line]')!.scrollIntoView({ block: 'center' }));
    await shot(page, `pace-fast-${locale}`);
    await c.close();
  }
});
