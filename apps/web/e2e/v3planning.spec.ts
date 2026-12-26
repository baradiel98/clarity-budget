import { expect, test, type Locator, type Page } from './test';
import { openPlanning, openFullForm, startOver } from './helpers';

/**
 * Visual V3: Planning reads as a ledger. Each day's date opens Day details (no separate link per day); the end-of-day
 * balance is the day's main figure, with the start and (where Day details shows one) the lowest point beside it; the
 * ··· menu stays on its item's row on phones. Production build, sample data, today Fri, Nov 13, 2026.
 *
 * Hand-worked end-of-day figures for all spendable cash (sample data; each follows from the one before):
 *   Nov 13 $2,871.23 (recorded balance) · Nov 18 −$91.40 → $2,779.83 · Nov 19 +$1,860.00 → $4,639.83 ·
 *   Nov 22 −$65.00 → $4,574.83 · Nov 25 −$253.41 → $4,321.42 · Nov 30 −$250.00 → $4,071.42 · Dec 1 −$1,450.00 → $2,621.42 ·
 *   Dec 3 +$1,860.00 → $4,481.42 · Dec 9 (Streaming is charged to the card) $4,481.42 · Dec 17 +$1,860.00 → $6,341.42 ·
 *   Dec 18 −$91.40 → $6,250.02 · Dec 22 −$65.00 → $6,185.02 · Dec 25 −$15.49 → $6,169.53 ·
 *   Dec 31 −$250.00 (lowest $5,919.53) +$1,860.00 → $7,779.53.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const day = (page: Page, date: string) => page.getByTestId('tl-day').filter({ has: page.getByRole('button', { name: new RegExp(`^Day details: ${date},`) }) });
const box = async (l: Locator) => (await l.boundingBox())!;
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width - 0.5 && b.x < a.x + a.width - 0.5 && a.y < b.y + b.height - 0.5 && b.y < a.y + a.height - 0.5;

const CASH_ENDS = ['$2,871.23', '$2,779.83', '$4,639.83', '$4,574.83', '$4,321.42', '$4,071.42', '$2,621.42', '$4,481.42', '$4,481.42', '$6,341.42', '$6,250.02', '$6,185.02', '$6,169.53', '$7,779.53'];

test('the date opens Day details; no separate Day details link; figures and records unchanged', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  const tl = page.getByTestId('timeline');
  // every day's end-of-day balance, as before V3
  await expect(tl.getByTestId('tl-day-end')).toHaveText(CASH_ENDS.map((v) => new RegExp(`^Projected balance at end of day: ${v.replace(/[$.]/g, '\\$&')}$`)));
  // the date is the control: a heading whose button is named for Day details; no "Day details" text links remain
  const btn = page.getByRole('button', { name: 'Day details: Wed, Nov 18, All spendable cash' });
  await expect(btn).toHaveText('Wed, Nov 18');
  await expect(page.getByRole('heading', { level: 3, name: 'Wed, Nov 18' })).toBeVisible();
  await expect(tl.getByText('Day details', { exact: true })).toHaveCount(0);
  await expect(tl.getByTestId('day-details')).toHaveCount(CASH_ENDS.length);
  await page.getByTestId('forecast-about-toggle').click(); // Phase 16: the note renders when "About this forecast" is opened
  await expect(page.getByTestId('tl-what')).toContainText('Select a date to see Day details');
  // start and lowest come from the same ledger as Day details
  await expect(day(page, 'Wed, Nov 18').getByTestId('tl-day-range')).toHaveText('Start Start of day: $2,871.23');
  await expect(day(page, 'Wed, Nov 18').getByTestId('tl-day-low')).toHaveCount(0); // lowest = end: not repeated
  await expect(day(page, 'Thu, Dec 31').getByTestId('tl-day-low')).toContainText('$5,919.53');
  await btn.click();
  const d = page.getByRole('dialog');
  await expect(d).toContainText('Wed, Nov 18 · All spendable cash');
  await expect(d.locator('.explain-line').filter({ hasText: 'End of day' })).toContainText('$2,779.83');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Day details: Thu, Dec 31, All spendable cash' }).click();
  await expect(d.locator('.explain-line').filter({ hasText: 'Lowest during the day' })).toContainText('$5,919.53');
  await expect(d.locator('.explain-line').filter({ hasText: 'End of day' })).toContainText('$7,779.53');
  await page.keyboard.press('Escape');
  // nothing was recorded or changed by looking
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await expect(page.getByTestId('available-cash')).toContainText('$2,871.23');
});

test('keyboard: the date is reachable, shows a focus ring, opens with Enter and Space, and focus returns to it', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  const btn = page.getByRole('button', { name: 'Day details: Thu, Nov 19, All spendable cash' });
  await btn.focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab'); // arrive by keyboard so :focus-visible applies
  await expect(btn).toBeFocused();
  const outline = await btn.evaluate((el) => { const s = getComputedStyle(el); return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; });
  expect(outline.style).toBe('solid');
  expect(outline.width).toBeGreaterThanOrEqual(2);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toContainText('Thu, Nov 19 · All spendable cash');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(btn).toBeFocused();
  await page.keyboard.press('Space');
  await expect(page.getByRole('dialog')).toContainText('Thu, Nov 19 · All spendable cash');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(btn).toBeFocused();
  // Tab goes from the date to that day's item actions
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Actions for Paycheck' }).first()).toBeFocused();
});

for (const w of [320, 390]) {
  test(`${w}px: each ··· stays on its item's row, beside the amount, without overlapping text or figures; the menu fits`, async ({ page }) => {
    await sample(page, w);
    await go(page, '/planning');
    await openPlanning(page);
    const rows = page.getByTestId('tl-item');
    const n = await rows.count();
    expect(n).toBeGreaterThan(10);
    for (let i = 0; i < n; i++) {
      const row = rows.nth(i);
      const act = row.locator('.tl-act');
      const [r, a, amt, label] = [await box(row), await box(act), await box(row.locator('.tl-amt')), await box(row.locator('.tl-label'))];
      // same row: the button's vertical span overlaps the amount's, and it sits to the amount's right
      expect(a.y).toBeLessThan(amt.y + amt.height);
      expect(a.y + a.height).toBeGreaterThan(amt.y);
      expect(a.x).toBeGreaterThanOrEqual(amt.x + amt.width - 0.5);
      expect(a.y + a.height).toBeLessThanOrEqual(r.y + r.height + 0.5);
      expect(overlaps(a, amt)).toBe(false);
      expect(overlaps(a, label)).toBe(false);
      expect(overlaps(amt, label)).toBe(false);
      if (await act.evaluate((el) => el.tagName === 'BUTTON')) expect(a.height).toBeGreaterThanOrEqual(40);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
    const trigger = page.getByRole('button', { name: 'Actions for Rent' }).first();
    await trigger.click();
    const menu = page.getByRole('menu');
    await menu.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished))); // measure where it settles
    const [m, t] = [await box(menu), await box(trigger)];
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.x + m.width).toBeLessThanOrEqual(w);
    expect(m.y).toBeGreaterThanOrEqual(t.y + t.height - 0.5); // opens just under its own button
    expect(m.y - (t.y + t.height)).toBeLessThan(12);
    // the header actions are laid out on purpose: one row of two, or stacked at the narrowest width
    const [pe, ab] = [await box(page.getByRole('button', { name: 'Planned expense' })), await box(page.getByRole('button', { name: 'Add bill' }))];
    if (w < 380) { expect(ab.y).toBeGreaterThan(pe.y + pe.height - 1); expect(Math.abs(pe.width - ab.width)).toBeLessThan(1); }
    else { expect(Math.abs(pe.y - ab.y)).toBeLessThan(1); expect(Math.abs(pe.width - ab.width)).toBeLessThan(1); }
    // What if… sits on the forecast card, at its normal size (Phase 64: 44 px, the least a finger needs)
    const wi = await box(page.getByTestId('whatif-entry'));
    expect(wi.height).toBeLessThanOrEqual(44);
    await expect(page.locator('section[aria-labelledby="tl"]').getByTestId('whatif-entry')).toBeVisible();
  });
}

test('dense day with a long name, and a day that dips below zero: whole figures, lowest shown in red, nothing overlaps (320px)', async ({ page }) => {
  await sample(page, 320);
  const long = 'Annual car insurance renewal for both vehicles including roadside assistance cover';
  for (const [amount, merchant, date] of [['1234.56', long, '2026-12-01'], ['3000', 'Laptop', '2026-12-03']] as const) {
    await openFullForm(page, () => page.getByRole('button', { name: 'Add Transaction' }).first().click());
    const dlg = page.getByRole('dialog');
    await dlg.getByTestId('amount').fill(amount);
    await dlg.getByTestId('merchant').fill(merchant);
    await dlg.getByLabel('Date', { exact: true }).fill(date);
    await dlg.getByTestId('save-tx').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await go(page, '/planning');
  await openPlanning(page);
  // Dec 1: $4,071.42 − $1,450.00 − $1,234.56 = $1,386.86 (no money in, so the lowest is the end: not repeated)
  const dec1 = day(page, 'Tue, Dec 1');
  await expect(dec1.getByTestId('tl-day-end')).toContainText('$1,386.86');
  await expect(dec1.getByTestId('tl-day-low')).toHaveCount(0);
  await expect(dec1.getByTestId('tl-item')).toHaveCount(2);
  const item = dec1.getByTestId('tl-item').filter({ hasText: 'Annual car insurance' });
  await expect(item.getByTestId('tl-status')).toContainText('Planned');
  const [nm, amt, act] = [await box(item.locator('.tl-name')), await box(item.locator('.tl-amt')), await box(item.locator('.tl-act'))];
  expect(nm.height).toBeGreaterThan(30); // the long name wraps instead of pushing the amount out
  expect(overlaps(nm, amt)).toBe(false);
  expect(overlaps(amt, act)).toBe(false);
  expect(await item.locator('.tl-amt').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  // Dec 3: $1,386.86 − $3,000.00 = −$1,613.14 lowest, then + $1,860.00 → $246.86 at the end
  const dec3 = day(page, 'Thu, Dec 3');
  await expect(dec3.getByTestId('tl-day-start')).toContainText('$1,386.86');
  await expect(dec3.getByTestId('tl-day-low')).toContainText('−$1,613.14');
  await expect(dec3.getByTestId('tl-day-low')).toHaveClass(/neg/);
  await expect(dec3.getByTestId('tl-day-end')).toContainText('$246.86');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: 'Day details: Thu, Dec 3, All spendable cash' }).click();
  const d = page.getByRole('dialog');
  await expect(d.locator('.explain-line').filter({ hasText: 'Lowest during the day' })).toContainText('−$1,613.14');
  await expect(d.locator('.explain-line').filter({ hasText: 'End of day' })).toContainText('$246.86');
});

test('one account chosen: the same figures as its own view; a card shows what is owed', async ({ page }) => {
  await sample(page);
  await go(page, '/planning');
  await page.getByTestId('ledger-scope').selectOption({ label: 'Everyday Checking' });
  await expect(page.getByRole('button', { name: 'Day details: Wed, Nov 18, Everyday Checking' })).toHaveText('Wed, Nov 18');
  await expect(day(page, 'Wed, Nov 18').getByTestId('tl-day-start')).toContainText('$2,871.23');
  await expect(day(page, 'Wed, Nov 18').getByTestId('tl-day-end')).toContainText('$2,779.83');
  await page.getByTestId('forecast-about-toggle').click(); // Phase 16: the note renders when "About this forecast" is opened
  await expect(page.getByTestId('tl-what')).toContainText('Projected balance of Everyday Checking at the end of each day.');
  await page.getByTestId('ledger-scope').selectOption({ label: 'Visa Card' });
  await expect(page.getByTestId('ledger-card-note')).toBeVisible();
  const first = page.getByTestId('tl-day').first();
  await expect(first.getByTestId('tl-day-end')).toContainText('Owed');
  await expect(first.getByTestId('tl-day-start')).toContainText('Owed at start');
  await expect(page.getByTestId('tl-day-low')).toHaveCount(0); // no lowest point for cards, as in Day details
});

test('single account (no chooser): the date opens that account\'s Day details', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill('correct horse battery staple');
  await page.getByLabel('Confirm passphrase').fill('correct horse battery staple');
  await page.getByRole('checkbox', { name: /Create a recovery key/ }).uncheck();
  await page.getByRole('checkbox', { name: /cannot be recovered/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Current checking balance').fill('1200');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('radio', { name: 'Every 2 weeks' }).check();
  await page.getByLabel('Next payday').fill('2026-11-25');
  await page.getByLabel(/Usual paycheck amount/).fill('1800');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Name').fill('Rent'); await page.getByLabel('Amount').fill('1400'); await page.getByLabel('Due date').fill('2026-11-26');
  await page.getByRole('button', { name: 'See my overview' }).click();
  await page.getByTestId('go-dashboard').click();
  await go(page, '/planning');
  await expect(page.getByTestId('ledger-scope')).toHaveCount(0);
  // $1,200.00 → Nov 25 +$1,800.00 = $3,000.00 → Nov 26 −$1,400.00 = $1,600.00
  await expect(day(page, 'Wed, Nov 25').getByTestId('tl-day-start')).toContainText('$1,200.00');
  await expect(day(page, 'Wed, Nov 25').getByTestId('tl-day-end')).toContainText('$3,000.00');
  await expect(day(page, 'Thu, Nov 26').getByTestId('tl-day-end')).toContainText('$1,600.00');
  await page.getByRole('button', { name: 'Day details: Thu, Nov 26, Checking' }).click();
  await expect(page.getByRole('dialog').locator('.explain-line').filter({ hasText: 'End of day' })).toContainText('$1,600.00');
});
