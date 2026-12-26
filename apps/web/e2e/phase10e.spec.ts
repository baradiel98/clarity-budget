import { expect, test, type Page } from './test';
import { DAY, startOver } from './helpers';

/**
 * Phase 10E in Chromium (production build, sample data, Fri, Nov 13, 2026): Planning and Insights in direction B.
 * Presentation only: the figures are the engine's and the insights package's; the hand-checked values confirm they are
 * shown unchanged.
 *   Planning (all spendable cash): start of today $2,871.23; lowest $2,621.42 on Tue, Dec 1, after Rent −$1,450.00 that
 *   day (low-point.spec.ts lists the six items); the forecast runs through Dec 31 (Safe to Spend's horizon).
 *   Insights: sample data alone has no findings; the import in insights.spec.ts adds two repeated payments
 *   (City Gym, monthly; Lunch Club, weekly).
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
/** Phase 27: the headline is a glass panel. */
const PANEL = [DAY.light.glass, '26px', '1px'];
const bg = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const c = getComputedStyle(e); return [c.backgroundImage, c.borderTopLeftRadius, c.borderTopWidth]; });
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Planning', () => {
  test('the statement leads with the lowest projected balance, its date, today and the forecast end', async ({ page }) => {
    await sample(page);
    await go(page, '/planning');
    await expect(page.locator('.page-head h1')).toHaveText('Planning'); // the title and actions stay on the neutral head
    await expect(page.locator('.page-head').getByRole('button', { name: 'Add bill' })).toBeVisible();
    expect(await bg(page, '.statement')).toEqual(PANEL);
    const s = page.getByRole('region', { name: 'Forecast summary' });
    await expect(s.getByTestId('plan-low')).toHaveText('$2,621.42');
    await expect(s.getByTestId('plan-low-date')).toHaveText('Tue, Dec 1');
    await expect(s.getByTestId('plan-today')).toHaveText('$2,871.23');
    await expect(s).toContainText('ThroughDec 31');
    expect(await s.getByTestId('plan-low').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(64); // Phase 10G headline size (wide)
    expect(await s.getByTestId('plan-low').evaluate((e) => getComputedStyle(e).color)).toBe(DAY.light.text);
    // the same figure as the schedule's own day
    await expect(page.getByTestId('tl-day').filter({ has: page.getByRole('button', { name: /^Day details: Tue, Dec 1,/ }) }).getByTestId('tl-day-end')).toContainText('$2,621.42');
  });

  test('qualifications stay visible; the secondary explanation is one tap away', async ({ page }) => {
    await sample(page, 390);
    await go(page, '/planning');
    await expect(page.getByTestId('timeline-scope')).toBeVisible();
    await expect(page.getByTestId('timeline-scope')).toContainText('Next after Dec 31: Rent $1,450.00 on Jan 1, not included.');
    await expect(page.getByTestId('ledger-scope')).toBeVisible();
    const about = page.getByTestId('forecast-about');
    // Phase 16: an Animate UI Collapsible (was <details>): closed by default, its button reports the state
    const aboutToggle = page.getByTestId('forecast-about-toggle');
    await expect(aboutToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByTestId('tl-what')).toBeHidden();
    await aboutToggle.click();
    await expect(aboutToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByTestId('tl-what')).toBeVisible();
    await expect(page.getByTestId('tl-what')).toContainText('Each day shows its projected available cash: what you have now, plus the income and minus the bills scheduled up to that day.');
    await expect(about).toContainText('From the same forecast as the schedule below: nothing is recalculated.');
    // the low-point panel no longer repeats the headline
    await expect(page.getByTestId('low-point')).toBeVisible();
    await expect(page.getByTestId('low-point')).not.toContainText('Lowest projected balance:');
  });

  test('the statement follows the scope: one account, then a card (no lowest balance, so no statement)', async ({ page }) => {
    await sample(page);
    await go(page, '/planning');
    await page.getByTestId('ledger-scope').selectOption({ label: 'Everyday Checking' });
    await expect(page.getByTestId('plan-statement')).toContainText('Lowest projected balance · Everyday Checking');
    await page.getByTestId('ledger-scope').selectOption({ label: 'Visa Card' });
    await expect(page.getByTestId('plan-statement')).toHaveCount(0);
    await expect(page.getByTestId('low-point-empty')).toContainText('A card shows what is owed, not money you have');
  });
});

test.describe('Insights', () => {
  test('sample data: the statement says nothing was found, with its qualification; the explanations are in disclosures', async ({ page }) => {
    await sample(page);
    await go(page, '/insights');
    await expect(page.locator('.page-head h1')).toHaveText('Insights');
    const s = page.getByRole('region', { name: 'Insights summary' });
    expect(await bg(page, '.statement')).toEqual(PANEL);
    await expect(s.getByTestId('insights-total')).toHaveText('No findings right now'); // Phase 28: one quiet line instead of a large "None"
    await expect(s).toContainText('Based only on what you have recorded or imported. A finding doesn’t mean anything is wrong.');
    await expect(s.getByTestId('insights-count-repeated')).toHaveCount(0); // no breakdown of zeros
    await expect(page.getByTestId('insights-intro')).toBeHidden();
    await expect(page.getByTestId('spending-intro')).toBeHidden();
    await expect(page.getByTestId('unusual-intro')).toBeHidden();
    await page.getByTestId('insights-about').locator('summary').click();
    await expect(page.getByTestId('insights-boundary')).toBeVisible();
    await page.getByTestId('spending').getByText('How this is compared').click();
    await expect(page.getByTestId('spending-intro')).toBeVisible();
  });

  test('with findings: the statement counts what each section lists', async ({ page }) => {
    await sample(page);
    await go(page, '/import');
    await page.getByLabel('Import into account').selectOption({ label: 'Everyday Checking' });
    const csv = ['2026-08-03,CITY GYM,-45.00,', '2026-09-03,CITY GYM,-45.00,', '2026-10-03,CITY GYM,-45.00,', '2026-11-03,CITY GYM,-45.00,',
      '2026-10-23,LUNCH CLUB,-12.00,', '2026-10-30,LUNCH CLUB,-15.50,', '2026-11-06,LUNCH CLUB,-13.00,'].join('\n') + '\n';
    await page.getByTestId('import-file').setInputFiles({ name: 'gym.csv', mimeType: 'text/csv', buffer: Buffer.from('Date,Description,Amount,Balance\n' + csv) });
    await page.getByTestId('to-review').click();
    await page.getByTestId('commit-import').click();
    await expect(page.getByTestId('import-result')).toHaveText('7 new transactions imported');
    await go(page, '/insights');
    const s = page.getByRole('region', { name: 'Insights summary' });
    await expect(s.getByTestId('insights-count-repeated')).toHaveText('2'); // City Gym + Lunch Club
    await expect(page.getByTestId('insight')).toHaveCount(2);
    const n = async (id: string) => Number(await s.getByTestId(id).textContent());
    const total = Number(await s.getByTestId('insights-total').textContent());
    expect(total).toBe((await n('insights-count-repeated')) + (await n('insights-count-spending')) + (await n('insights-count-unusual')));
    // each count is the number shown in its section's title
    for (const [id, sec] of [['insights-count-spending', 'spending'], ['insights-count-unusual', 'unusual']] as const) {
      const title = (await page.getByTestId(sec).locator('.card-title').textContent())!;
      const m = title.match(/· (\d+)$/);
      expect(await n(id)).toBe(m ? Number(m[1]) : 0);
    }
  });
});

test('Planning and Insights, both themes: no sideways scroll at 375–1440 px; no text under 13 px on the blue', async ({ page }) => {
  test.setTimeout(120_000);
  for (const scheme of ['light', 'dark'] as const) {
    await sample(page, 1440, scheme);
    for (const w of [375, 390, 430, 768, 1024, 1440]) {
      await page.setViewportSize({ width: w, height: 900 });
      for (const path of ['/planning', '/insights']) {
        await go(page, path);
        await expect(page.locator('.statement')).toBeVisible();
        expect(await noSideways(page), `${scheme} ${w}px ${path}`).toBeLessThanOrEqual(0);
        const tiny = await page.locator('.statement *').evaluateAll((els) => els.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()) && parseFloat(getComputedStyle(e).fontSize) < 13).length);
        expect(tiny, `${scheme} ${w}px ${path}`).toBe(0);
      }
    }
  }
});
