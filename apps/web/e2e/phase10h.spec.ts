import { expect, test, type Page } from '@playwright/test';
import { useLiquid } from './helpers';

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

test('Home shows this month’s budgets: what is left in all of them, a ring and what is left of each (Phase 24); a ring opens Budget', async ({ page }) => {
  await sample(page, 390);
  const b = page.getByTestId('home-budget');
  await expect(b.getByTestId('home-budget-left')).toHaveText('$720.75 left in budgets');
  await expect(b.locator('.g11-title')).toHaveText('$720.75 left in budgetsof $960.00');
  await expect(b.getByTestId('home-budget-row')).toHaveCount(5);
  const gro = b.getByRole('button', { name: 'Groceries: $333.55 left, $116.45 of $450.00 spent' });
  await expect(gro).toHaveText(/^(Groceries\$333\.55|\$333\.55Groceries)$/);
  // the ring: 116.45 / 450.00 = 25.88 % of its length, in the category's colour
  const [dash, len] = await gro.locator('.bud-arc').evaluate((e) => [parseFloat(getComputedStyle(e).strokeDasharray), 2 * Math.PI * Number(e.getAttribute('r'))]);
  expect((dash! / len!) * 100).toBeCloseTo(25.88, 0);
  expect(await gro.locator('.bud-arc').evaluate((e) => getComputedStyle(e).stroke)).toBe('rgb(47, 107, 240)');
  await expect(page.getByTestId('home-pace-line')).toHaveCount(0); // the pace chart is on Budget (e2e/phase13.spec.ts)
  await gro.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  await expect(page.getByTestId('budget-left')).toHaveText('$720.75'); // the same figure as the Budget screen
});

test('Next up rows (Phase 23): the day, the name, the amount and status, what it leaves; the whole row opens Mark paid', async ({ page }) => {
  await sample(page, 390);
  const row = page.getByTestId('upcoming').locator('.h11-check').first();
  await expect(row).toHaveAccessibleName('Mark paid: Electricity');
  await expect(row).toHaveAccessibleDescription(/^In 5 days · Wed, Nov 18|Electricity.*In 5 days · Wed, Nov 18/);
  await expect(row).toHaveAccessibleDescription(/Leaves you with \$2,779\.83$/);
  await expect(row.locator('.nx-day')).toHaveText('Wed18');
  await expect(row.locator('.title')).toHaveText('Electricity');
  await expect(row).toContainText('Estimated');
  await expect(row.locator('.up-amount')).toHaveText('≈−$91.40');
  await expect(row.locator('.nx-left')).toContainText('$2,779.83'); // $2,871.23 − $91.40
  await row.scrollIntoViewIfNeeded(); // elementFromPoint needs the row on screen
  const [r, day, title] = [(await row.boundingBox())!, (await row.locator('.nx-day').boundingBox())!, (await row.locator('.title').boundingBox())!];
  expect(day.x + day.width).toBeLessThanOrEqual(title.x); // the day leads the row
  expect(r.height).toBeGreaterThanOrEqual(44);
  // the target is the whole row: its far corners land on it (8 px in at the top left, inside the card's 20 px rounding)
  for (const [x, y] of [[r.x + 8, r.y + 8], [r.x + r.width - 3, r.y + r.height - 4]]) expect(await page.evaluate(([a, b]) => document.elementFromPoint(a!, b!)?.closest('button')?.getAttribute('aria-label'), [x, y])).toBe('Mark paid: Electricity');
  await row.click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  await expect(dlg).toContainText('Electricity'); // the form is for this item
});

test('phones, Liquid: the top bar holds only the glass action buttons and Add (no hidden focusable name); round, 46 px menu and 44 px buttons', async ({ page }) => {
  await sample(page, 390);
  await useLiquid(page);
  // Phase 19d (Liquid): no name in the top bar (Classic shows the screen's title; e2e/phase19d.spec.ts)
  await expect(page.locator('.appbar .appbar-title')).toHaveCount(0);
  await expect(page.locator('.appbar a:not(.ibtn), .appbar button:not(.ibtn, .appbar-add)')).toHaveCount(0);
  // Phase 19d (Liquid): the menu circle is 46 px; the two buttons in the pill are 44 px; all round
  const sizes: number[][] = [];
  for (const b of await page.locator('.appbar .ibtn, .appbar .appbar-add').all()) {
    const r = (await b.boundingBox())!;
    sizes.push([Math.round(r.width), Math.round(r.height)]);
    expect(await b.evaluate((e) => getComputedStyle(e).borderRadius)).toBe('50%');
  }
  expect(sizes).toEqual([[46, 46], [44, 44], [44, 44], [44, 44]]);
});

test('sections are white cards on a pale ground (Phase 24) with hairlines between rows; Dim is #0C0F15 with #141922 cards and a #222A36 hairline, no shadow', async ({ page }) => {
  await sample(page, 390);
  const group = () => page.locator('.h11-accounts .g11').evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundColor, c.boxShadow === 'none', c.borderLeftWidth, c.borderBottomWidth, c.borderTopWidth]; });
  const between = () => page.locator('.bal-details').evaluate((e) => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).borderTopColor]);
  const ground = () => page.locator('body').evaluate((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(e).backgroundImage]);
  expect(await ground()).toEqual(['rgb(245, 247, 251)', 'none']); // #F5F7FB
  expect(await group()).toEqual(['rgb(255, 255, 255)', false, '1px', '1px', '1px']);
  expect(await between()).toEqual(['1px', 'rgb(230, 234, 240)']); // #E6EAF0
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(ground).toEqual(['rgb(12, 15, 21)', 'none']); // Dim #0C0F15
  await expect.poll(group).toEqual(['rgb(20, 25, 34)', true, '1px', '1px', '1px']);
  await expect.poll(between).toEqual(['1px', 'rgb(34, 42, 54)']); // #222A36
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
