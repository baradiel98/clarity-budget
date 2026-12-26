import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/** Phase 31: a week of spending opens into a card of what made it up. */
const SHOTS = process.env.PREVIEW_SHOTS;
const cents = (s: string) => Math.round(Number(s.replace(/[^\d.−-]/g, '').replace('−', '-')) * 100);
async function sample(page: Page, es = false) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  if (es) { await page.evaluate(() => localStorage.setItem('clarity-lang', 'es')); await page.reload(); }
  await page.locator('.wl-demo').click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const go = (page: Page, to: string) => page.evaluate((t) => { history.pushState({}, '', t); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, to);
const sum = async (page: Page) => (await page.locator('[data-testid=week-category] > .num, [data-testid=week-rest] > .num').allTextContents()).reduce((n, t) => n + cents(t), 0);

test('a week opens by keyboard and closes; its parts add up to the bar; the purchase and the list open', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await sample(page);
  await go(page, '/reports');
  const s = page.getByTestId('report-by-week');
  const weeks = s.getByTestId('week-open');
  await expect(weeks).toHaveCount(2); // only weeks with spending open
  await weeks.nth(1).focus();
  await page.keyboard.press('Enter');
  await expect(weeks.nth(1)).toHaveAttribute('aria-expanded', 'true');
  const card = s.getByTestId('week-card');
  await expect(card).toHaveCount(1);
  await expect(card.getByTestId('week-against')).toHaveText(/ (more|less) than Oct 8–13$/);
  expect(await sum(page)).toBe(17216);
  await page.keyboard.press('Enter');
  await expect(card).toHaveCount(0);
  await weeks.nth(0).click();
  expect(await sum(page)).toBe(155157);
  const buy = card.getByTestId('week-purchase').first();
  await buy.click();
  await expect(page.getByRole('dialog').getByTestId('tx-amount')).toBeVisible(); // Phase 47: read first
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(buy).toBeFocused();
  await card.getByRole('button', { name: 'See this week in Transactions' }).click();
  await expect(page.getByTestId('tx-totals')).toContainText('$1,551.57'); // the same week, the same total
});

for (const [n, w, h, scheme, es] of [['phone', 390, 844, 'light'], ['phone-dark', 390, 844, 'dark'], ['small', 320, 700, 'light'], ['es', 390, 844, 'light', true], ['small-es', 320, 700, 'dark', true], ['desktop', 1280, 900, 'light']] as const) {
  test(`fits its panel: ${n}`, async ({ browser, baseURL }) => {
    const c = await browser.newContext({ baseURL, viewport: { width: w, height: h }, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: scheme, ...(es ? { locale: 'es-MX' } : {}) });
    const page = await c.newPage();
    const errors: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await sample(page, !!es);
    const where = n === 'desktop' ? page.getByTestId('report-by-week') : page.getByTestId('pace-line');
    if (n === 'desktop') await go(page, '/reports'); else await where.getByRole('button').first().click();
    await where.getByTestId('week-open').nth(1).click();
    await expect(where.getByTestId('week-card')).toBeVisible();
    await page.waitForTimeout(1300);
    const bad = await where.evaluate((e) => {
      const p = e.getBoundingClientRect();
      return [...e.querySelectorAll<HTMLElement>('.wkc *, .wkb-row *')].filter((x) => !x.closest('.sr-only, svg')).flatMap((x) => {
        const r = x.getBoundingClientRect(), text = [...x.childNodes].some((k) => k.nodeType === 3 && k.textContent!.trim());
        return [...(r.right > p.right + 1 || r.left < p.left - 1 ? [`outside ${x.className}`] : []), ...(text && parseFloat(getComputedStyle(x).fontSize) < 13 ? [`small ${x.textContent}`] : [])];
      });
    });
    expect(bad).toEqual([]);
    // nothing widens the list: the bars and the card end where their panel's own text column ends
    const spill = await where.locator('.wkb').evaluate((e) => { const p = e.parentElement!, right = p.getBoundingClientRect().right - parseFloat(getComputedStyle(p).paddingRight); return [e, ...e.querySelectorAll('.wkb-row, .wkc, .wkc > *')].map((x) => Math.round(x.getBoundingClientRect().right - right)).filter((d) => d > 1); });
    expect(spill).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    for (const b of await where.locator('.wkb button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
    if (SHOTS) { await where.getByTestId('week-open').nth(1).evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - (innerWidth < 900 ? 230 : 330))); await page.waitForTimeout(400); await page.screenshot({ path: `${SHOTS}/week-${n}.png` }); }
    expect(errors).toEqual([]);
    await c.close();
  });
}

test('reduced motion: the card is complete at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sample(page);
  await go(page, '/reports');
  await page.getByTestId('week-open').first().click();
  expect(await page.getByTestId('week-card').evaluate((e) => [...e.querySelectorAll('*')].filter((x) => getComputedStyle(x).animationName !== 'none').length)).toBe(0);
});
