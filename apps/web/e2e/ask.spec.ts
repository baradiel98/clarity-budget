import { expect, test, type Page } from '@playwright/test';
import { openFullForm, startOver } from './helpers';

/**
 * Phase 7B: Ask Clarity on the web (production build, sample data, Fri Nov 13, 2026, Chromium). Every figure checked
 * here is compared with what another screen of the app shows, never with a value typed into the UI.
 */
const SHOTS = process.env.SHOTS_DIR;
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
async function askQ(page: Page, q: string) {
  const before = await page.getByTestId('ask-entry').count();
  await page.getByTestId('ask-input').fill(q);
  await page.getByTestId('ask-input').press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(before + 1);
  return page.getByTestId('ask-entry').first(); // newest first
}
const noSideScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);

test('Home has an Ask Clarity entry (and, since Phase 8F, the sidebar too); the page explains itself; suggestions are supported questions', async ({ page }) => {
  await sample(page);
  await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Ask Clarity' })).toHaveCount(1); // Phase 8F (was: no sidebar item)
  await page.getByTestId('home-ask').click();
  await expect(page).toHaveURL(/\/ask$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Ask Clarity' })).toBeVisible();
  await expect(page.getByTestId('ask-privacy')).toHaveText('Questions and answers stay on this device and aren’t saved. They are cleared when Clarity locks or the page is reloaded.');
  const n = await page.getByTestId('ask-suggestion').count();
  expect(n).toBe(6);
  for (let i = 0; i < n; i++) await page.getByTestId('ask-suggestion').nth(i).click();
  const types = await page.getByTestId('ask-entry').evaluateAll((els) => els.map((e) => e.getAttribute('data-type')));
  expect(types).toEqual(Array(n).fill('answer'));
});

test('an answer: the same Safe to Spend as Home, with currency, basis and date; explanation from the answer’s own evidence', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const e = await askQ(page, 'What is my Safe to Spend?');
  await expect(e).toHaveAttribute('data-type', 'answer');
  await expect(e.getByTestId('ask-headline')).toContainText('Safe to Spend is $2,421.42 through');
  const sts = e.getByTestId('ask-fact').filter({ hasText: 'Safe to Spend' }).first();
  await expect(sts).toContainText('$2,421.42');
  await expect(sts).toContainText('USD');
  await expect(sts.getByTestId('ask-basis')).toHaveText('Projection');
  await expect(e.getByTestId('ask-fact').filter({ hasText: 'Available cash today' }).getByTestId('ask-basis')).toHaveText('Recorded');
  await expect(e.getByTestId('ask-fact').filter({ hasText: 'Lowest projected point' })).toContainText(/Nov|Dec/);
  await expect(e.getByTestId('ask-caveats')).toContainText('if your paychecks arrive as scheduled');
  await expect(page.getByTestId('ask-announce')).toContainText('Answer: Safe to Spend is $2,421.42');
  await e.getByTestId('ask-action-open_explain').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('$2,421.42');
});

test('records are behind “Show records”; an answer without records has none', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const e = await askQ(page, 'Show transactions in Groceries this month');
  const recs = e.getByTestId('ask-records');
  await expect(recs).toBeVisible();
  await expect(e.getByTestId('ask-record').first()).toBeHidden(); // collapsed until opened
  await recs.locator('summary').click();
  await expect(e.getByTestId('ask-record').first()).toBeVisible();
  const shown = await e.getByTestId('ask-record').count();
  await expect(recs.locator('summary')).toHaveText(`Show records (${shown})`);
  const b = await askQ(page, 'Do I need a backup?');
  await expect(b.getByTestId('ask-records')).toHaveCount(0);
  await expect(b.getByTestId('ask-figures')).toHaveCount(0);
});

test('clarification, unsupported and Capture handoff are shown distinctly; choosing an option answers that complete question', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const c = await askQ(page, 'How much did I spend recently?');
  await expect(c).toHaveAttribute('data-type', 'clarify');
  await expect(c.getByTestId('ask-clarify')).toContainText('“recently” isn’t a period Clarity can turn into dates.');
  await c.getByTestId('ask-option').filter({ hasText: 'Last month' }).click();
  const chosen = page.getByTestId('ask-entry').first();
  await expect(chosen).toHaveAttribute('data-type', 'answer');
  await expect(chosen.getByTestId('ask-choice')).toHaveText('Your choice: Last month');
  await expect(chosen.getByTestId('ask-headline')).toContainText('Spending in October 2026');

  const u = await askQ(page, 'tell me a joke');
  await expect(u).toHaveAttribute('data-type', 'unsupported');
  await expect(u.getByTestId('ask-unsupported')).toContainText('Clarity can’t answer that yet.');
  await expect(u.getByTestId('ask-example').first()).toBeVisible();

  const cap = await askQ(page, 'I spent $45 at Walmart yesterday');
  await expect(cap).toHaveAttribute('data-type', 'capture_handoff');
  await expect(cap).toContainText('Nothing was recorded. Ask Clarity never adds or changes transactions.');
  await expect(cap.getByTestId('ask-fact')).toHaveCount(0);
  // nothing was added: Walmart appears nowhere in Transactions
  await go(page, '/transactions');
  await page.getByLabel('Search transactions').fill('walmart');
  await expect(page.getByText('Try a different period or clear the search.')).toBeVisible();
});

test('What-if: shown as hypothetical, “Nothing was saved”, and Home’s Safe to Spend is unchanged', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const w = await askQ(page, 'What if I spend $300 today from Everyday Checking?');
  await expect(w).toHaveAttribute('data-type', 'answer');
  await expect(w.getByTestId('ask-whatif')).toHaveText('What-ifHypothetical. Nothing was saved.');
  await expect(w.getByTestId('ask-headline')).toContainText('instead of $2,421.42. Nothing was saved.');
  await expect(w.getByTestId('ask-fact').filter({ hasText: 'Safe to Spend in this What-if' }).getByTestId('ask-basis')).toHaveText('What-if');
  await go(page, '/');
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
});

test('each question stands alone: a follow-up reference is not read as part of the previous question', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  await askQ(page, 'How much did I spend last month?');
  const f = await askQ(page, 'And the month before?');
  await expect(f).not.toHaveAttribute('data-type', 'answer');
  const g = await askQ(page, 'What about Groceries?');
  await expect(g).not.toHaveAttribute('data-type', 'answer');
});

test('out of date after the data changes or the day rolls over: marked, never recalculated; “Ask again” adds a new answer', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const first = await askQ(page, 'How much did I spend this month?');
  const text = await first.getByTestId('ask-headline').textContent();
  await expect(first).toHaveAttribute('data-stale', 'false');
  // change the data: add a $25.00 purchase
  await page.keyboard.press('Escape');
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await openFullForm(page);
  await page.getByTestId('amount').fill('25');
  await page.getByTestId('merchant').fill('Bakery');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const old = page.getByTestId('ask-entry').first();
  await expect(old).toHaveAttribute('data-stale', 'true');
  await expect(old.getByTestId('ask-stale')).toContainText('Your data has changed since this answer was calculated');
  await expect(old.getByTestId('ask-headline')).toHaveText(text!); // unchanged
  await expect(old.getByTestId('ask-action-open_explain')).toHaveCount(0);
  await old.getByTestId('ask-again').click();
  await expect(page.getByTestId('ask-entry')).toHaveCount(2);
  const again = page.getByTestId('ask-entry').first();
  await expect(again).toHaveAttribute('data-stale', 'false');
  await expect(again.getByTestId('ask-headline')).not.toHaveText(text!);
  await expect(page.getByTestId('ask-entry').nth(1).getByTestId('ask-headline')).toHaveText(text!);
  // the next day
  await page.clock.setFixedTime(new Date('2026-11-14T09:00:00'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.getByTestId('ask-entry').first()).toHaveAttribute('data-stale', 'true');
  await expect(page.getByTestId('ask-entry').first().getByTestId('ask-stale')).toContainText('The date has changed');
});

test('keyboard: type and press Enter, focus stays in the box; suggestions, options and “Show records” work from the keyboard with a visible focus ring', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  await page.getByTestId('ask-input').focus();
  await page.keyboard.type('What bills are due this week?');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(1);
  await expect(page.getByTestId('ask-input')).toBeFocused();
  await expect(page.getByTestId('ask-input')).toHaveValue('');
  await page.keyboard.press('Tab'); // the Ask button is disabled while the box is empty, so the first suggestion is next
  await expect(page.getByTestId('ask-suggestion').first()).toBeFocused();
  const ring = await page.getByTestId('ask-suggestion').first().evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(ring).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(2);
  const e = page.getByTestId('ask-entry').first();
  const summary = e.getByTestId('ask-records').locator('summary');
  if (await summary.count()) {
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(e.getByTestId('ask-record').first()).toBeVisible();
  }
  // landmarks and labels
  await expect(page.getByRole('search', { name: 'Ask Clarity' })).toBeVisible();
  await expect(page.getByLabel('Your question')).toBeVisible();
  await expect(page.getByRole('list', { name: 'Answers, newest first' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(2);
});

test('no network request and no browser storage while asking; clearing empties the list', async ({ page }) => {
  await sample(page);
  await go(page, '/ask');
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const before = await page.evaluate(async () => ({ local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), dbs: JSON.stringify((await indexedDB.databases()).map((d) => d.name).sort()) }));
  for (const q of ['What is my Safe to Spend?', 'How much did I spend at Whole Foods last month?', 'What if I skip Rent?', 'I spent $45 at Walmart yesterday']) await askQ(page, q);
  const after = await page.evaluate(async () => ({ local: JSON.stringify({ ...localStorage }), session: JSON.stringify({ ...sessionStorage }), dbs: JSON.stringify((await indexedDB.databases()).map((d) => d.name).sort()) }));
  expect(after).toEqual(before);
  expect(after.local + after.session).not.toMatch(/Whole Foods|Walmart|Safe to Spend/);
  expect(page.url()).toMatch(/\/ask$/);
  expect(requests).toEqual([]);
  await page.getByTestId('ask-clear').click();
  await expect(page.getByTestId('ask-entry')).toHaveCount(0);
});

for (const scheme of ['light', 'dark'] as const) {
  test(`responsive (${scheme}): 320, 390, 834, 1080 and 1440 px without sideways scrolling`, async ({ page }) => {
    await sample(page, 1440, scheme);
    for (const width of [320, 390, 834, 1080, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      await go(page, '/ask');
      if ((await page.getByTestId('ask-entry').count()) === 0) {
        await askQ(page, 'How much did I spend recently?');
        await askQ(page, 'What if I skip Rent?');
        await askQ(page, 'What bills are due this week?');
        await askQ(page, 'Spending by category last month');
        await askQ(page, 'What is my Safe to Spend?');
      }
      for (const d of await page.locator('details').all()) await d.evaluate((el) => ((el as HTMLDetailsElement).open = true));
      expect([width, await noSideScroll(page)]).toEqual([width, true]);
      const overflowing = await page.evaluate(() => [...document.querySelectorAll('.ask *')].filter((el) => el.getBoundingClientRect().right > document.documentElement.clientWidth + 0.5).map((el) => el.className).slice(0, 3));
      expect([width, overflowing]).toEqual([width, []]);
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/7b-${scheme}-${width}.png`, fullPage: true });
    }
    await go(page, '/');
    await page.setViewportSize({ width: 390, height: 900 });
    await expect(page.getByRole('link', { name: 'Ask Clarity' }).first()).toBeVisible(); // Phase 10G: on phones Ask is in the top bar
    expect(await noSideScroll(page)).toBe(true);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/7b-${scheme}-home-390.png` });
  });
}
