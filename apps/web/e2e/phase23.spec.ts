import { expect, test, type Page } from '@playwright/test';
import { openDetails, useBars, startOver } from './helpers';

/**
 * Phase 23 (owner: "Build A Timeline"): white ground, one blue card with the days ahead as a line, sections without boxes.
 * Hand-checked on the sample data, Fri, Nov 13, 2026. The line runs Nov 13 → Dec 31 = 48 days:
 *   lowest point Dec 1 = 18/48 = 37.5 %; paydays Nov 19 = 6/48 = 12.5 %, Dec 3 = 20/48 = 41.67 %, Dec 17 = 34/48 = 70.83 %,
 *   Dec 31 = 100 %. A day's share: $2,421.42 over 49 days (both ends counted) = $49.41.
 *   Next up from $2,871.23: Electricity −91.40 → 2,779.83; Paycheck +1,860.00 → 4,639.83; Phone −65.00 → 4,574.83.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390, scheme: 'light' | 'dark' = 'light', prefs: Record<string, string> = {}) {
  await page.addInitScript((p) => { for (const [k, v] of Object.entries(p)) localStorage.setItem(k, v); }, prefs);
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await page.setViewportSize({ width, height: 844 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Explore sample data|Explorar datos de ejemplo/ }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const middle = (page: Page, sel: string) => page.locator(sel).evaluateAll((els) => {
  const t = document.querySelector('.tl-pic')!.getBoundingClientRect();
  return els.map((e) => { const r = e.getBoundingClientRect(); return ((r.x + r.width / 2 - t.x) / t.width) * 100; });
});

for (const w of [390, 1440]) {
  test(`${w}px: the line puts paydays and the lowest point at their dates, and says it in words`, async ({ page }) => {
    await sample(page, w);
    const near = (got: number[], want: number[]) => { expect(got).toHaveLength(want.length); got.forEach((g, i) => expect(Math.abs(g - want[i]!), `mark ${i}: ${g}`).toBeLessThan(1)); };
    near(await middle(page, '.tl-low'), [37.5]);
    near(await middle(page, '.tl-pay'), [12.5, 41.67, 70.83, 100]);
    await expect(page.getByTestId('sts-low')).toHaveText('Lowest Dec 1: $2,621.42');
    await expect(page.getByTestId('sts-per-day')).toHaveText('$49.41 a day');
    const words = (await page.getByTestId('timeline').getByRole('img').getAttribute('aria-label'))!;
    for (const t of ['Dec 1', '$2,621.42', 'Dec 31']) expect(words).toContain(t);
    // no two labels of a row touch, and none leaves the card
    const labels = await page.locator('.tl-t').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, r: r.right, y: Math.round(r.y), shown: r.width > 0 && getComputedStyle(e).display !== 'none' }; }).filter((l) => l.shown));
    const card = (await page.getByTestId('sts-group').boundingBox())!;
    for (const [i, a] of labels.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(card.x); expect(a.r).toBeLessThanOrEqual(card.x + card.width);
      for (const b of labels.slice(i + 1)) if (a.y === b.y) expect(a.x >= b.r || b.x >= a.r).toBe(true);
    }
  });
}

test('phone: Next up starts with three items and what each leaves; the row itself opens Mark paid; more shows the month', async ({ page }) => {
  await sample(page);
  const rows = page.getByTestId('upcoming').getByRole('button');
  await expect(rows).toHaveCount(3);
  expect(await rows.locator('.nx-left .money').allTextContents()).toEqual(['$2,779.83', '$4,639.83', '$4,574.83']);
  const more = page.getByTestId('next-up-more');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await more.click();
  await expect(rows).toHaveCount(5);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  await page.getByRole('button', { name: 'Mark paid: Electricity' }).click();
  await expect(page.getByRole('dialog')).toContainText('Electricity');
});

test('no figure was lost: Balance details opens from the keyboard and holds the recorded, month-end and lowest balances', async ({ page }) => {
  await sample(page);
  await expect(page.getByTestId('month-end')).toBeHidden();
  await page.getByTestId('balance-details').locator('summary').first().focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('available-cash')).toHaveText('$2,871.23');
  await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
  await expect(page.getByTestId('lowest-month')).toContainText('$2,779.83');
});

for (const bars of ['Clear', 'Classic'] as const) test(`phone top bar, ${bars}: each screen’s title and Add; the page keeps one heading for screen readers`, async ({ page }) => {
  await sample(page);
  await useBars(page, bars);
  for (const [path, title] of [['/', 'Friday, Nov 13'], ['/transactions', 'Transactions'], ['/budget', 'Budget'], ['/planning', 'Planning'], ['/reports', 'Reports'], ['/settings', 'Settings']] as const) {
    await go(page, path);
    if (bars === 'Classic') await expect(page.locator('.appbar-title')).toHaveText(title);
    else { await expect(page.getByRole('heading', { level: 1 })).toHaveText(title); await expect(page.getByRole('heading', { level: 1 })).toBeInViewport({ ratio: 1 }); }
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('.appbar').getByRole('button', { name: 'Add Transaction' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Add Transaction' })).toHaveCount(1);
  }
});

for (const [w, scheme] of [[320, 'light'], [390, 'dark'], [1440, 'light']] as const) {
  test(`Spanish at ${w}px (${scheme}): the new words are Spanish and nothing scrolls sideways`, async ({ page }) => {
    await sample(page, w, scheme, { 'clarity.language': 'es' });
    await expect(page.getByRole('heading', { name: 'Lo que sigue' })).toBeVisible();
    await openDetails(page);
    const text = await page.locator('main').innerText();
    for (const en of ['Next up', 'Lowest', 'Payday', 'a day', 'left in budgets', 'Your bank', 'Balance details', 'leaves', 'more this month', 'owed']) expect(text, en).not.toContain(en);
    for (const path of ['/', '/transactions', '/budget', '/planning', '/reports']) { await go(page, path); await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1); expect(await noSideways(page), path).toBe(0); }
  });
}

test('desktop table: hover, selected and new rows keep their tint; rows never show through the heading row', async ({ page }) => {
  await sample(page, 1440);
  await go(page, '/transactions');
  // Phase 27: the heading is glass like the panel, so it has to stay above the rows, not over them, when the page scrolls
  const gap = () => page.evaluate(() => document.querySelector('table.data tbody tr')!.getBoundingClientRect().top - document.querySelector('table.data th')!.getBoundingClientRect().bottom);
  await page.evaluate(() => scrollTo(0, 500));
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100);
  expect(await gap()).toBeGreaterThanOrEqual(-0.5);
  await page.evaluate(() => scrollTo(0, 0));
  const row = page.locator('table.data tbody tr').first();
  const rest = await row.locator('td').nth(2).evaluate((e) => getComputedStyle(e).backgroundColor);
  await row.locator('.check-hit').click();
  await page.mouse.move(0, 0);
  await expect.poll(() => row.locator('td').nth(2).evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe(rest);
});

for (const [lang, w] of [['en', 320], ['en', 390], ['es', 320], ['es', 390], ['es', 1440]] as const) {
  test(`welcome (${lang}, ${w}px): every button stays inside the page, and no name is cut`, async ({ page }) => {
    await page.addInitScript((l) => localStorage.setItem('clarity.language', l), lang);
    await page.setViewportSize({ width: w, height: 844 });
    await page.goto('/');
    const more = page.locator('.wl');
    await expect(more).toBeVisible();
    const out = await more.evaluate((e) => { const c = e.getBoundingClientRect(); return [...e.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); return r.left < c.left - 0.5 || r.right > c.right + 0.5 || b.scrollWidth > b.clientWidth; }).length; });
    expect(out).toBe(0);
    expect(await noSideways(page)).toBe(0);
  });
}
