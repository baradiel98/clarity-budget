import { expect, test, type Page } from '@playwright/test';
import { fresh, PASS } from './helpers';

/**
 * Phase 12C (owner-approved combined design) in Chromium: Home. Hand-checked (sample data, Fri, Nov 13, 2026):
 * Safe to Spend $2,421.42 over 49 days (Nov 13 to Dec 31) → $49.41 a day; pace: $416.00 even − $239.25 spent = $176.75
 * under; October by the 13th $253.25 → $14.00 less. Bills: Electricity Nov 18 → "In 5 days".
 */
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light', date = '2026-11-13T10:00:00') {
  await page.clock.setFixedTime(new Date(date));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/** Contrast of an element's text colour against the card behind it (both opaque here). */
const contrast = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const rgb = (c: string) => c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
  const lum = (c: number[]) => { const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]!) + 0.7152 * f(c[1]!) + 0.0722 * f(c[2]!); };
  const card = el.closest('[data-testid="sts-group"]')!;
  const [a, b] = [lum(rgb(getComputedStyle(el).color)), lum(rgb(getComputedStyle(card).backgroundColor))].sort((p, q) => q - p);
  return (a! + 0.05) / (b! + 0.05);
});

test('the Safe to Spend card (white, Phase 24): a day, Why?, Can I afford this?; text at ≥ 4.5:1 in light and Dim', async ({ page }) => {
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 390, scheme);
    const card = page.getByTestId('sts-group');
    await expect(card.getByTestId('sts-per-day')).toHaveText('$49.41 a day');
    await expect(card.getByTestId('why-sts')).toHaveText('Why?');
    await expect(card.getByRole('button', { name: 'Why this number? Safe to Spend' })).toBeVisible();
    for (const sel of ['#h-sts', '[data-testid="safe-to-spend"]', '[data-testid="sts-caption"]', '[data-testid="sts-next"]', '[data-testid="sts-low"]']) {
      expect(await contrast(page, sel), `${scheme} ${sel}`).toBeGreaterThanOrEqual(4.5);
    }
    await card.getByTestId('home-afford').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  }
});

test('a shortfall (the phase10b setup: $1,200.00, rent $1,400.00 on Sep 5 before payday): the figure turns red, Short by stays readable, no "a day"', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await fresh(page); // Thu, Sep 3, 2026
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('button', { name: 'Continue' }).click();
  const key = (await page.getByTestId('recovery-key').textContent())!;
  await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
  await page.getByRole('button', { name: "I've saved it" }).click();
  await page.getByLabel('Current checking balance').fill('1200');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Next payday').fill('2026-09-12');
  await page.getByLabel('Usual paycheck amount (optional)').fill('1800');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Name').fill('Rent');
  await page.getByLabel('Amount').fill('1400');
  await page.getByLabel('Due date').fill('2026-09-05');
  await page.getByRole('button', { name: 'See my overview' }).click();
  await page.getByTestId('go-dashboard').click();
  await expect(page.getByTestId('safe-to-spend')).toContainText('Short by');
  expect(await page.getByTestId('safe-to-spend').evaluate((e) => getComputedStyle(e).color)).toBe('rgb(192, 38, 27)'); // #C0261B
  expect(await page.getByTestId('safe-to-spend').locator('.money').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(192, 38, 27)');
  expect(await page.getByTestId('sts-group').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgb(255, 255, 255)');
  for (const sel of ['[data-testid="safe-to-spend"]', '[data-testid="sts-caption"]']) expect(await contrast(page, sel), sel).toBeGreaterThanOrEqual(4.5);
  await expect(page.getByTestId('sts-per-day')).toHaveCount(0);
});

test('Next up: three to come on a phone, two more on request; how far away is spoken; nothing overflows from 320 to 1440 px', async ({ page }) => {
  await sample(page, 390);
  const rows = page.getByTestId('upcoming').locator('.h11-check');
  await expect(rows).toHaveCount(3);
  await expect(page.getByTestId('next-up-more')).toHaveText('2 more this month');
  await page.getByTestId('next-up-more').click();
  await expect(page.getByTestId('next-up-more')).toHaveText('Show fewer');
  await expect(page.getByTestId('checklist-when')).toHaveText(['In 5 days ·', 'In 6 days ·', 'In 9 days ·', 'In 12 days ·', 'In 17 days ·']);
  await expect(rows.first()).toHaveAccessibleDescription(/In 5 days · Wed, Nov 18/);
  // by hand from $2,871.23: −91.40, +1,860.00, −65.00, −253.41, −250.00
  await expect(rows.locator('.nx-left .money')).toHaveText(['$2,779.83', '$4,639.83', '$4,574.83', '$4,321.42', '$4,071.42']);
  await expect(rows.locator('.nx-day')).toHaveText(['Wed18', 'Thu19', 'Sun22', 'Wed25', 'Mon30']);
  for (const w of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width: w, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${w}`).toBeLessThanOrEqual(0);
  }
  await expect(page.getByTestId('next-up-more')).toHaveCount(0); // wide screens show all five
});

test('budget rings: one per budget, a 44 px target or more, zero spent draws no arc; tapping opens Budget', async ({ page }) => {
  await sample(page, 390);
  const rings = page.getByTestId('home-budget-row');
  await expect(rings).toHaveCount(5);
  for (const r of await rings.all()) { const b = (await r.boundingBox())!; expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44); }
  const ent = page.getByRole('button', { name: 'Entertainment: $50.00 left, $0.00 of $50.00 spent' });
  await expect(ent.locator('.bud-arc')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Groceries:/ }).locator('.bud-arc')).toHaveCount(1);
  await ent.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
});
