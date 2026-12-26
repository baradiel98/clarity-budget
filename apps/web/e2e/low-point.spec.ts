import { expect, test, type Page } from '@playwright/test';
import { openPlanning, startOver } from './helpers';

/**
 * Phase 6C: what leads to the lowest point, in Planning, through the real UI in Chromium (production build). Sample data,
 * Fri, Nov 13, 2026, all spendable cash (hand-worked in packages/insights/test/lowPoint.test.ts): start $2,871.23;
 * Electricity −$91.40 (estimated), Paycheck +$1,860.00, Phone −$65.00, Card payment −$253.41 (estimated),
 * Savings −$250.00, Rent −$1,450.00 → lowest $2,621.42 on Tue, Dec 1, the same figure as Planning's Dec 1 end of day.
 */
const SHOTS = process.env.SHOTS_DIR;
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function planning(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light', at?: string) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  if (at) {
    await page.clock.setFixedTime(new Date(at));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  }
  await go(page, '/planning');
  await expect(page.getByTestId('low-point')).toBeVisible();
}
const day = (page: Page, date: string) => page.getByTestId('tl-day').filter({ has: page.getByRole('button', { name: new RegExp(`^Day details: ${date},`) }) });

test('all spendable cash: the low, its items in date order, the same figure as the schedule and Day details; nothing changes', async ({ page }) => {
  await planning(page);
  const p = page.getByTestId('low-point');
  // Phase 10E: the low point is Planning's statement; the panel explains what leads to it
  await expect(page.getByTestId('plan-statement')).toContainText('Lowest projected balance · All spendable cash');
  await expect(page.getByTestId('plan-low')).toHaveText('$2,621.42');
  await expect(page.getByTestId('plan-low-date')).toHaveText('Tue, Dec 1');
  await expect(day(page, 'Tue, Dec 1').getByTestId('tl-day-end')).toContainText('$2,621.42'); // the schedule's own figure
  await expect(p.getByTestId('low-point-start')).toHaveText('Start of today: $2,871.23 · 6 items through Tue, Dec 1');
  // (a word joiner keeps each minus sign with its amount)
  expect((await p.getByTestId('low-point-largest').first().innerText()).replace(/\u2060/g, '')).toBe('The largest amounts going out before then: Rent, −$1,450.00 on Tue, Dec 1; Card payment, −$253.41 on Wed, Nov 25 (estimated); Savings, −$250.00 on Mon, Nov 30.');
  await expect(p.getByTestId('low-point-note').first()).toContainText('includes every transaction you’ve recorded through today');
  await p.getByText('Show the 6 items in date order').click();
  const items = p.getByTestId('low-point-item');
  await expect(items).toHaveCount(6);
  await expect(items.nth(0)).toContainText('Electricity');
  await expect(items.nth(0)).toContainText('Estimated');
  await expect(items.nth(0)).toContainText('−$91.40');
  await expect(items.nth(1)).toContainText('+$1,860.00');
  await expect(items.nth(5)).toContainText('Scheduled item, due Tue, Dec 1');
  await expect(items.nth(0)).toContainText('Balance after $2,779.83');
  await expect(items.nth(5)).toContainText('$2,621.42');
  await p.getByRole('button', { name: 'Day details: Tue, Dec 1, All spendable cash' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Tue, Dec 1');
  await expect(dlg).toContainText('$2,621.42');
  await page.keyboard.press('Escape');
  // opening it changed nothing
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/6c-home-unchanged.png` });
});

test('the scope follows Planning\'s choice: one account, then a card (nothing to explain)', async ({ page }) => {
  await planning(page);
  await page.getByTestId('ledger-scope').selectOption({ label: 'Everyday Checking' });
  await expect(page.getByTestId('low-point')).toContainText('Everyday Checking');
  await expect(page.getByTestId('plan-statement')).toContainText('Lowest projected balance · Everyday Checking');
  await expect(page.getByTestId('plan-low-date')).toBeVisible();
  await page.getByTestId('ledger-scope').selectOption({ label: 'Visa Card' });
  await expect(page.getByTestId('low-point-empty')).toHaveText('A card shows what is owed, not money you have, so it has no lowest balance to explain. Choose a cash or savings account, or all spendable cash.');
  await expect(page.getByTestId('plan-statement')).toHaveCount(0); // a card has no lowest balance: no statement
});

test('a shortfall (Sun, Jan 10, 2027): below zero, today, in the negative colour', async ({ page }) => {
  await planning(page, 1440, 'light', '2027-01-10T10:00:00');
  await expect(page.getByTestId('plan-statement')).toContainText('Projected below zero · All spendable cash');
  const h = page.getByTestId('plan-low');
  await expect(h).toHaveText('−$1,094.98');
  await expect(h).toHaveClass(/short/);
  await expect(page.getByTestId('plan-low-date')).toHaveText('Sun, Jan 10');
  await expect(page.getByTestId('low-point').getByTestId('low-point-largest').first()).toContainText('Rent, −\u2060$1,450.00 on Sun, Jan 10');
});

for (const [w, scheme] of [[320, 'light'], [390, 'dark'], [834, 'light'], [1440, 'dark']] as const) {
  test(`${w}px ${scheme}: the explanation fits; items and amounts stay inside the panel`, async ({ page }) => {
    await planning(page, w, scheme);
    const p = page.getByTestId('low-point');
    await openPlanning(page);
    await p.getByText(/^Show the 6 items/).click();
    await expect(p.getByTestId('low-point-item')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    const box = (await p.boundingBox())!;
    for (const it of await p.getByTestId('low-point-item').all()) {
      const b = (await it.boundingBox())!;
      expect(b.x >= box.x - 0.5 && b.x + b.width <= box.x + box.width + 0.5).toBe(true);
    }
    const spills = await p.locator('.num').evaluateAll((els) => els.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent));
    expect(spills).toEqual([]);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/6c-${w}-${scheme}-low-point.png` });
  });
}
