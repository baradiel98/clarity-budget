import { expect, test, type Page } from './test';
import { DAY, skyContrast, startOver } from './helpers';

/**
 * Phase 10C in Chromium (production build, sample data, Fri, Nov 13, 2026): the brand surface, Budget and
 * Transactions in the visual-first direction. Presentation only: the figures are the engine's; the hand-checked values
 * below confirm they are shown unchanged.
 *   Budget: budgeted $960.00, spent in budgeted categories $239.25 → left $960.00 − $239.25 = $720.75.
 *           Not budgeted: Health $18.99 + Rent & mortgage $1,450.00 + Subscriptions $15.49 = $1,484.48.
 *   Transactions (November): income $1,860.00, spending $1,723.73 → net $1,860.00 − $1,723.73 = +$136.27.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light', height = 900) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('brand surface', () => {
  // Phase 10D (direction B): the blue is one statement panel per screen; the sidebar is white with blue for the current page
  test('Phase 27: Safe to Spend is on the sky itself, Budget’s headline has no box, text is in the text colour; the sidebar is glass', async ({ page }) => {
    await sample(page, 1440, 'light');
    const side = () => page.locator('.sidebar').evaluate((e) => getComputedStyle(e).backgroundImage);
    expect(await side()).toBe(DAY.light.glass);
    // no panel: the text is on the sky, at least 4.5:1 over any of its colours
    expect(await page.locator('[data-testid="sts-group"]').evaluate((e) => [getComputedStyle(e).backgroundImage, getComputedStyle(e).backgroundColor])).toEqual(['none', 'rgba(0, 0, 0, 0)']);
    expect(await page.getByTestId('safe-to-spend').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
    expect(skyContrast(DAY.light.text)).toBeGreaterThanOrEqual(4.5);
    await go(page, '/budget');
    // Budget's headline is on the sky too; its figure is in the text colour
    const surface = () => page.locator('.statement').evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundImage, c.backgroundColor, c.borderTopWidth, c.borderTopLeftRadius, c.boxShadow === 'none']; });
    expect(await surface()).toEqual(['none', 'rgba(0, 0, 0, 0)', '0px', '26px', true]);
    expect(await page.getByTestId('budget-left').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
    await expect(page.locator('.page-head h1')).toHaveText('Budget'); // the title stays on the neutral page head
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(surface).toEqual(['none', 'rgba(0, 0, 0, 0)', '0px', '26px', true]);
    await expect.poll(() => page.getByTestId('budget-left').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.dark.text);
    expect(skyContrast(DAY.dark.text, 'dark')).toBeGreaterThanOrEqual(4.5);
    await expect.poll(side).toBe(DAY.dark.glass); // waits: the theme switch reaches the sidebar a frame later
    // the current page is an ink pill (Phase 10F: in dark the ink is the light text colour, its label the surface colour); focus is visible
    await expect(page.locator('.sidebar .nav-item[aria-current="page"]')).toHaveText(/Budget/);
    expect(await page.locator('.sidebar .nav-item[aria-current="page"]').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.dark.accent);
    await page.locator('.sidebar .nav-main .nav-item').first().focus();
    await page.keyboard.press('Shift+Tab'); // keyboard focus, so :focus-visible applies
    await expect(page.locator('.sidebar-add')).toBeFocused();
    expect(await page.locator('.sidebar-add').evaluate((e) => [getComputedStyle(e).outlineStyle, getComputedStyle(e).outlineColor])).toEqual(['solid', 'rgb(255, 255, 255)']); // Phase 27 dark focus: white
  });
});

test.describe('Budget', () => {
  test('one headline: what is left, with spent of budgeted and a Today mark; no paragraphs', async ({ page }) => {
    await sample(page);
    await go(page, '/budget');
    const hero = page.locator('.statement');
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await expect(page.getByTestId('budget-left')).toHaveText('$720.75');
    await expect(page.getByTestId('budget-spent')).toHaveText('$239.25');
    await expect(page.getByTestId('budget-total')).toHaveText('$960.00');
    await expect(hero.getByText('Left to spend')).toBeVisible();
    await expect(page.getByTestId('budget-today')).toHaveAttribute('style', /left: 43%/);
    await expect(page.getByTestId('budget-status')).toHaveText('Every budgeted category is within its amount');
    // the long sentences are gone from the screen (the meter's meaning is in its label and accessible name)
    await expect(page.locator('main')).not.toContainText('A monthly amount for each category');
    await expect(page.locator('main')).not.toContainText('The small mark shows');
    await expect(page.getByRole('img', { name: '25% of the budget spent, 43% of the month gone' })).toBeVisible();
  });

  test('budgeted categories first; spending without a budget is always listed; quiet categories collapse', async ({ page }) => {
    await sample(page, 390, 'light', 844);
    await go(page, '/budget');
    const budgets = page.getByRole('region', { name: 'Budgets' });
    await expect(budgets.locator('.budget-row:not(.head) .name button')).toHaveText(['Groceries', 'Dining out', 'Transport', 'Shopping', 'Entertainment']); // Phase 10K: 12 default categories; coffee is in Dining out, fuel in Transport
    const notBudgeted = page.getByRole('region', { name: 'Not budgeted' });
    await expect(notBudgeted.locator(':scope > .budget-row .name button')).toHaveText(['Health', 'Rent & mortgage', 'Subscriptions']);
    await expect(notBudgeted.locator('.card-head')).toContainText('$1,484.48 spent');
    const idle = page.getByTestId('budget-idle');
    await expect(idle).not.toHaveAttribute('open', '');
    const n = Number((await idle.locator('summary').textContent())!.match(/^(\d+)/)![1]);
    expect(n).toBe(4); // Phase 10K: 12 categories − 5 budgeted − 3 with spending
    await expect(idle.locator('.budget-row')).toHaveCount(n);
    await expect(idle.locator('.budget-row .name button')).toHaveText(['Utilities', 'Internet & phone', 'Insurance', 'Other']);
    expect(await noSideways(page)).toBeLessThanOrEqual(0);
  });

  test('editing stays one tap away: setting a budget on a collapsed category moves it to Budgets and updates the total', async ({ page }) => {
    await sample(page);
    await go(page, '/budget');
    await page.getByTestId('budget-idle').locator('summary').click();
    await expect(page.getByRole('textbox', { name: 'Monthly budget for Insurance' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Set budget for Insurance' }).click(); // Phase 64: Set budget opens the field
    const gifts = page.getByRole('textbox', { name: 'Monthly budget for Insurance' }); // Phase 10K: Gifts is no longer a default category
    await gifts.fill('25');
    await gifts.press('Enter');
    await expect(page.getByTestId('budget-total')).toHaveText('$985.00'); // $960.00 + $25.00
    await expect(page.getByTestId('budget-left')).toHaveText('$745.75'); // $985.00 − $239.25
    await expect(page.getByRole('region', { name: 'Budgets' }).getByRole('button', { name: 'Insurance: view transactions' })).toBeVisible();
  });
});

test.describe('Transactions', () => {
  test('the period and its net lead, then income and spending, on two lines; the scope in one short line', async ({ page }) => {
    await sample(page);
    await go(page, '/transactions');
    const totals = page.getByTestId('tx-totals');
    await expect(totals.getByRole('heading')).toHaveText('November 2026');
    await expect(totals.getByTestId('tx-net')).toHaveText('+$136.27');
    await expect(totals.locator('.sub')).toHaveText('$1,860.00 income, $1,723.73 spendingnet');
    await expect(page.getByTestId('tx-scope')).toHaveText('11 recorded transactions · November 2026');
    expect(await totals.locator('.v.lead').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(18); // Phase 23: the size of the month beside it
  });

  test('phones: search, Filters and Select share one row; filters open in a sheet; checkboxes only when selecting', async ({ page }) => {
    for (const w of [375, 390, 430]) {
      await sample(page, w, 'light', 844);
      await go(page, '/transactions');
      const [search, filters, select] = [page.getByLabel('Search transactions'), page.getByTestId('tx-filters'), page.getByTestId('tx-select')];
      for (const l of [search, filters, select]) await expect(l).toBeVisible();
      // one measurement: the page may still be settling into place
      const ys = await page.evaluate(() => ['[aria-label="Search transactions"]', '[data-testid="tx-filters"]', '[data-testid="tx-select"]'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return r.y + r.height / 2; }));
      expect(Math.max(...ys) - Math.min(...ys)).toBeLessThanOrEqual(2);
      await expect(page.getByLabel('Period')).toHaveCount(0); // not taking space on the screen
      await expect(page.getByTestId('tx-list').getByRole('checkbox')).toHaveCount(0);
      expect(await noSideways(page)).toBeLessThanOrEqual(0);
    }
    await filtersFlow(page);
  });
});

async function filtersFlow(page: Page) {
  await page.getByTestId('tx-filters').click();
  const sheet = page.getByRole('dialog', { name: 'Filters' });
  for (const l of ['Period', 'Account', 'Category', 'Type']) await expect(sheet.getByLabel(l, { exact: true })).toBeVisible();
  await sheet.getByLabel('Account', { exact: true }).selectOption({ label: 'Visa Card' });
  await sheet.getByRole('button', { name: /^Show \d+ transactions?$/ }).click();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByTestId('tx-filters')).toContainText('Filters1');
  await expect(page.getByTestId('tx-scope')).toContainText('filtered');
  for (const t of await page.getByTestId('tx-list').locator('.tx-item').all()) await expect(t.locator('.tx-main')).toHaveAccessibleDescription(/Account: Visa Card/);
  // select mode: checkboxes appear, bulk actions work, Done clears the selection
  await page.waitForTimeout(900); // the sheet has slid away (lib/clickThrough.ts)
  await page.getByTestId('tx-select').click();
  await expect(page.getByTestId('tx-select')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('tx-list').getByRole('checkbox', { name: 'Select Whole Foods' }).check();
  await expect(page.getByRole('region', { name: 'Bulk actions' })).toContainText('1 selected');
  await page.getByTestId('tx-select').click();
  await expect(page.getByRole('region', { name: 'Bulk actions' })).toHaveCount(0);
  await expect(page.getByTestId('tx-list').getByRole('checkbox')).toHaveCount(0);
}

test('both themes, Budget and Transactions: no sideways scroll at 375–1440 px; no text under 13 px on the blue', async ({ page }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 1440, scheme);
    for (const w of [375, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const path of ['/budget', '/transactions']) {
        await go(page, path);
        await expect(page.locator('main h1')).toBeVisible();
        expect(await noSideways(page), `${scheme} ${w}px ${path}`).toBeLessThanOrEqual(0);
        const tiny = await page.locator('.statement *').evaluateAll((els) => els.filter((e) => e.childNodes.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).length);
        expect(tiny, `${scheme} ${w}px ${path}`).toBe(0);
      }
    }
  }
});
