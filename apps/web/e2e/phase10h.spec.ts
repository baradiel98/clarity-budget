import { expect, test, type Page } from '@playwright/test';

/**
 * Phase 10H in Chromium (production build, sample data, Fri, Nov 13, 2026): the owner-approved native iOS prototype.
 * Hand-checked values:
 *   Home budget: budgeted $960.00, spent in budgeted categories $239.25, left $960.00 − $239.25 = $720.75;
 *   25% spent ($239.25 / $960.00 = 24.9%, rounded); Today mark at 13 / 30 days = 43%.
 *   Upcoming: Electricity on Wed, Nov 18 (≈ −$91.40, estimated).
 *   Phase 11B (Budget First): five budget rows; Groceries $450.00 − $116.45 = $333.55 left. The bills checklist row is an
 *   open circle (Mark paid), the name, the weekday date and status, then the amount.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

test('Home shows this month’s budgets: what is left, the pace against the month, a row per budget; Edit goes to Budget', async ({ page }) => {
  await sample(page, 390);
  const b = page.getByTestId('home-budget');
  await expect(b.getByTestId('home-budget-left')).toHaveText('$720.75');
  await expect(b.locator('.h11-bt')).toHaveText('$720.75left of $960.00');
  // Phase 12C: the pace chart (25% spent, 43% of the month; even pace $416.00 − $239.25 = $176.75 under; October by the 13th $253.25)
  await expect(b.getByRole('img', { name: '25% of the budget spent, 43% of the month gone. $176.75 under an even pace. $14.00 less than October by the 13th.' })).toBeVisible();
  await expect(b.getByTestId('pace-flag')).toHaveText('$176.75 under');
  await expect(b.getByTestId('home-pace-line')).toHaveText('$176.75 under an even pace. $14.00 less than October by the 13th.');
  // a ring per budget, what is left under it
  await expect(b.getByTestId('home-budget-row')).toHaveCount(5);
  await expect(b.getByRole('button', { name: 'Groceries: $333.55 left, $116.45 of $450.00 spent' })).toHaveText('$333.55left');
  await b.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(page.getByTestId('budget-left')).toHaveText('$720.75'); // the same figure as the Budget screen
});

test('Bills checklist rows (Phase 11B): an open circle to Mark paid, the name, the weekday date and status, the amount; the circle opens the form', async ({ page }) => {
  await sample(page, 390);
  const row = page.getByTestId('upcoming').locator('.h11-check').first();
  await expect(row.locator('.title')).toHaveText('Electricity');
  await expect(row.locator('.h11-wd')).toHaveText('Wed, Nov 18');
  await expect(row.locator('.h11-wd')).toBeVisible();
  await expect(row).toContainText('Estimated');
  await expect(row.locator('.up-amount')).toHaveText('≈−$91.40');
  const tick = row.getByRole('button', { name: 'Mark paid: Electricity' });
  await tick.scrollIntoViewIfNeeded(); // elementFromPoint needs the row on screen
  const [t, title] = [(await tick.boundingBox())!, (await row.locator('.title').boundingBox())!];
  expect(t.x + t.width).toBeLessThanOrEqual(title.x); // the circle leads the row
  expect(Math.min(t.width, t.height)).toBeGreaterThanOrEqual(28);
  // the target is 44 px: a point 7 px outside the circle still lands on it
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label'), [t.x - 7, t.y + t.height / 2])).toBe('Mark paid: Electricity');
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x!, y!)?.closest('button')?.getAttribute('aria-label'), [t.x + t.width / 2, t.y + t.height + 7])).toBe('Mark paid: Electricity');
  await tick.click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Electricity'); // the form is for this item
});

test('phones: the top bar holds only the glass action buttons (no hidden focusable name); round, 46 px menu and 44 px buttons', async ({ page }) => {
  await sample(page, 390);
  // Phase 19d (Liquid): the name is not in the top bar at all (Classic shows it; e2e/phase19d.spec.ts)
  await expect(page.locator('.appbar .wordmark')).toHaveCount(0);
  await expect(page.locator('.appbar a:not(.ibtn), .appbar button:not(.ibtn)')).toHaveCount(0);
  // Phase 19d (Liquid): the menu circle is 46 px; the two buttons in the pill are 44 px; all round
  const sizes: number[][] = [];
  for (const b of await page.locator('.appbar .ibtn').all()) {
    const r = (await b.boundingBox())!;
    sizes.push([Math.round(r.width), Math.round(r.height)]);
    expect(await b.evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
  }
  expect(sizes).toEqual([[46, 46], [44, 44], [44, 44]]);
});

test('panels are white with no visible border and a faint two-step shadow on the #F3F5F9 ground, no wash (Phase 17); Dim is #141922 on #0C0F15 with a border', async ({ page }) => {
  await sample(page, 390);
  const SHADOW = 'rgba(16, 24, 40, 0.04) 0px 1px 2px 0px, rgba(16, 24, 40, 0.06) 0px 2px 8px -2px';
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(243, 245, 249)'); // Phase 17 ground #F3F5F9
  expect(await page.locator('body').evaluate((e) => getComputedStyle(e).backgroundImage)).toBe('none'); // no wash
  expect(await page.locator('.h11-accounts .g11').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).boxShadow, getComputedStyle(e).borderTopColor])).toEqual(['rgb(255, 255, 255)', SHADOW, 'rgba(0, 0, 0, 0)']); // the shadow separates; the border is transparent
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => page.locator('body').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(12, 15, 21)'); // Phase 17 Dim #0C0F15
  expect(await page.locator('.h11-accounts .g11').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).borderTopColor])).toEqual(['rgb(20, 25, 34)', 'rgb(34, 42, 54)']); // Phase 17: #141922, border #222A36
});

test('no sideways scroll on Home at 320–1440 px in both themes', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    for (const w of [320, 375, 390, 768, 1024, 1440]) {
      await sample(page, w, scheme);
      await go(page, '/');
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${scheme} ${w}`).toBeLessThanOrEqual(0);
    }
  }
});
