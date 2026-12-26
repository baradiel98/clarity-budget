import { expect, test, type Page } from './test';
import { fresh, PASS, toDashboard, openDetails, startOver } from './helpers';
// Same fixture as the mobile jest test and the engine test: the two apps must show the same things.
import { HOME_SAMPLE as X } from '../../../packages/data/test/fixtures/home-sample-nov13';

const LONG_BILL = 'Comcast Xfinity Internet, TV and Home Phone Bundle Monthly Payment';
const LONG_PAY = 'Paycheck from Northwestern Regional Medical Center Payroll Services';

/** Onboard with chosen numbers (and optionally long names). Today is Sep 3, 2026. */
async function onboardWith(page: Page, o: { balance: string; pay: string; payName?: string; bill: string; billName: string; billDate: string }) {
  await fresh(page);
  await page.getByRole('button', { name: 'Get started' }).click();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Confirm passphrase').fill(PASS);
  await page.getByRole('checkbox', { name: /Create a recovery key/ }).uncheck();
  await page.getByRole('checkbox', { name: /cannot be recovered/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Current checking balance').fill(o.balance);
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Next payday').fill('2026-09-12');
  await page.getByLabel('Usual paycheck amount (optional)').fill(o.pay);
  if (o.payName) {
    // a second, long-named paycheck (the first keeps its default name)
    await page.getByRole('button', { name: 'Add another paycheck' }).click();
    const g = page.getByRole('group', { name: 'Paycheck 2' });
    await g.getByLabel('Name').fill(o.payName);
    const g2 = page.getByRole('group', { name: o.payName });
    await g2.getByLabel('Next payday').fill('2026-09-18');
    await g2.getByLabel('Usual paycheck amount (optional)').fill('950');
  }
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByLabel('Name').fill(o.billName);
  await page.getByLabel('Amount').fill(o.bill);
  await page.getByLabel('Due date').fill(o.billDate);
  await page.getByRole('button', { name: 'See my overview' }).click();
  await toDashboard(page);
}

const toPlanning = (page: Page) => page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });

test.describe('Upcoming rows on narrow screens', () => {
  for (const w of [320, 360, 390, 430]) {
    test(`${w}px: long names are shown in full; amount and action stay visible`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 900 });
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
      await onboardWith(page, { balance: '1200', pay: '1800', payName: LONG_PAY, bill: '1234567.89', billName: LONG_BILL, billDate: '2026-09-25' });
      const rows = page.getByTestId('upcoming').locator('.up-row');
      await expect(rows.first()).toBeVisible();
      await page.getByTestId('next-up-more').click(); // the bill is after the first three
      for (const name of [LONG_BILL, LONG_PAY]) {
        const row = rows.filter({ hasText: name }).first();
        await row.scrollIntoViewIfNeeded();
        const title = row.locator('.title');
        await expect(title).toHaveText(name);
        // not clipped: the whole text fits its box (no ellipsis / overflow)
        const clip = await title.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth, sh: e.scrollHeight, ch: e.clientHeight, ws: getComputedStyle(e).whiteSpace }));
        expect(clip.sw, name).toBeLessThanOrEqual(clip.cw);
        expect(clip.sh, name).toBeLessThanOrEqual(clip.ch);
        const box = (sel: string) => row.locator(sel).first().boundingBox();
        // Phase 23: the whole row is the action (phase10h checks the hit area); what it leaves is at its right end
        await expect(row).toHaveRole('button');
        const [t, a, b] = [await box('.title'), await box('.up-amount'), await box('.nx-left')];
        for (const r of [t!, a!, b!]) { expect(r.x).toBeGreaterThanOrEqual(0); expect(r.x + r.width).toBeLessThanOrEqual(w); }
        // the amount is under the name; neither runs under what is left
        expect(t!.y + t!.height).toBeLessThanOrEqual(a!.y + 0.5);
        for (const r of [t!, a!]) expect(r.x + r.width).toBeLessThanOrEqual(b!.x + 0.5);
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44); // the whole row is the target
        // font size not shrunk to force things onto one line
        expect(await row.locator('.title').evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(14);
      }
      await expect(rows.filter({ hasText: LONG_BILL }).locator('.up-amount')).toHaveText('−$1,234,567.89');
      const wide = await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => !e.closest('.sky') /* fixed, clipped to the window, behind everything */ && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 8).map((e) => e.tagName + "." + e.className + " " + Math.round(e.getBoundingClientRect().right) + " " + (e.textContent ?? "").slice(0, 50)));
      expect(wide, wide.join("\n")).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('empty Upcoming list says so with the real window', async ({ page }) => {
    await fresh(page);
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByLabel('Confirm passphrase').fill(PASS);
    await page.getByRole('checkbox', { name: /Create a recovery key/ }).uncheck();
    await page.getByRole('checkbox', { name: /cannot be recovered/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Current checking balance').fill('500');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await page.getByRole('button', { name: 'Skip' }).click();
    await toDashboard(page);
    await expect(page.getByText('No bills, paychecks or planned expenses through Oct 31.')).toBeVisible(); // the Safe to Spend horizon (Phase 4A)
  });
});

/** Y-axis labels must stay left of everything plotted, and never overlap each other. */
async function checkChartLabels(page: Page, label: string) {
  const r = await page.locator('.chart-area svg').evaluate((svg) => {
    const rect = (e: Element) => e.getBoundingClientRect();
    const ys = [...svg.querySelectorAll('text.fc-y')].map(rect);
    const plotted = [...svg.querySelectorAll('path.fc-line, circle, .fc-reveal text:not(.fc-x)')].map(rect).filter((b) => b.width > 0 || b.height > 0);
    // the "Lowest …" label: no sample point of its box lies on a recorded/projected line's stroke
    const low = svg.querySelector('text.fc-low') as SVGTextElement | null;
    let lowHits = 0;
    if (low) {
      const b = low.getBBox();
      const lines = [...svg.querySelectorAll('path.fc-line')] as SVGPathElement[];
      for (let i = 0; i <= 12; i++) for (let j = 0; j <= 4; j++) {
        const pt = new DOMPoint(b.x + (b.width * i) / 12, b.y + (b.height * j) / 4);
        if (lines.some((l) => l.isPointInStroke(pt))) lowHits++;
      }
    }
    return {
      lowHits, hasLow: !!low,
      labelsRight: Math.max(...ys.map((b) => b.right)),
      plotLeft: Math.min(...plotted.map((b) => b.left)),
      ys: ys.map((b) => [b.top, b.bottom]).sort((a, b) => a[0]! - b[0]!),
      count: ys.length,
    };
  });
  expect(r.count, label).toBeGreaterThanOrEqual(2);
  // the lowest point is always labelled: next to its dot, or (narrow charts with no clear spot) in a caption above
  expect(r.hasLow || (await page.locator('.fc-low-caption').count()) === 1, label).toBe(true);
  expect(r.lowHits, `${label}: "Lowest" label crosses a line`).toBe(0);
  expect(r.labelsRight, label).toBeLessThanOrEqual(r.plotLeft);
  for (let i = 1; i < r.ys.length; i++) expect(r.ys[i]![0]!, label).toBeGreaterThanOrEqual(r.ys[i - 1]![1]!);
}

test.describe('chart axis labels never cover the data', () => {
  test('sample data: every range, desktop widths and a phone', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 1000 });
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
    await toPlanning(page); // Phase 11B: the cash chart moved to Planning (Cash over time)
    for (const w of [1280, 1440, 1920, 2048, 834, 430, 390, 360, 320]) {
      await page.setViewportSize({ width: w, height: 1000 });
      for (const range of ['Month-end', '30 days', '90 days']) {
        await page.getByTestId('cash-outlook').getByRole('group', { name: 'Chart range' }).getByRole('button', { name: range }).click();
        await page.waitForTimeout(120);
        await checkChartLabels(page, `${w} ${range}`);
      }
    }
  });

  for (const [name, o] of [
    ['tiny balance', { balance: '12.34', pay: '50', bill: '20', billName: 'Phone', billDate: '2026-09-10' }],
    ['large balance', { balance: '1234567.89', pay: '25000', bill: '9000', billName: 'Mortgage', billDate: '2026-09-15' }],
    ['goes negative', { balance: '100', pay: '1800', bill: '1400', billName: 'Rent', billDate: '2026-09-05' }],
  ] as const) {
    test(`${name}: labels stay clear at 1280 and on a phone`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 1000 });
      await onboardWith(page, o);
      await toPlanning(page);
      for (const w of [1280, 390, 320]) {
        await page.setViewportSize({ width: w, height: 1000 });
        for (const range of ['Month-end', '90 days']) {
          await page.getByRole('group', { name: 'Chart range' }).getByRole('button', { name: range }).click();
          await page.waitForTimeout(120);
          await checkChartLabels(page, `${name} ${w} ${range}`);
        }
      }
    });
  }
});


test.describe('web Home shows the cross-platform sample figures (Nov 13, 2026)', () => {
  for (const w of [390, 1280]) {
    test(`${w}px`, async ({ page }) => {
      await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: w, height: 1000 });
      await startOver(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Explore sample data' }).click(); await expect(page.locator('.shell')).toBeVisible();
      await openDetails(page);
      await expect(page.getByTestId('month-end')).toHaveText(X.monthEnd);
      await expect(page.getByTestId('month-end-delta')).toHaveText(X.monthEndDelta);
      // V2 hierarchy: Safe to Spend (the headline) first; the recorded balance, then month-end, in Accounts
      const y = async (id: string) => (await page.getByTestId(id).boundingBox())!.y;
      expect((await y('safe-to-spend')) < (await y('available-cash')) && (await y('available-cash')) < (await y('month-end'))).toBe(true);
      if (w >= 1100) {
        // Phase 23: Safe to Spend runs across the page; Next up starts the row under it
        const [sts, up] = await page.evaluate(() => ['[data-testid="sts-group"]', '.upcoming-card'].map((q) => { const r = document.querySelector(q)!.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; })) as [{ x: number; y: number; width: number }, { x: number; y: number; width: number }]; // one measurement
        expect(up.y > sts.y && Math.abs(up.x - sts.x) < 1 && up.width < sts.width / 2).toBe(true);
      }
      await expect(page.getByTestId('safe-to-spend')).toHaveText(X.safeToSpend);
      await expect(page.getByTestId('sts-group')).toContainText(`$49.41 a day ${X.safeToSpendThrough}`);
      await expect(page.getByTestId('sts-after')).toHaveCount(0); // in "Why this number?" since Phase 4B.2
      await expect(page.getByTestId('sts-next')).toHaveText(X.safeToSpendNext);
      await expect(page.getByTestId('available-cash')).toHaveText(X.recordedBalance);
      // the two low points, each named by its span
      await expect(page.getByTestId('lowest-month')).toContainText(`${X.lowestSub}${X.lowest}`); // Phase 11B: a list row, the amount at the end
      await expect(page.getByTestId('sts-low')).toHaveText('Lowest Dec 1: $2,621.42');
      // repeats are hidden: the lowest before next income is this month's low; end of today is the recorded balance
      await expect(page.getByTestId('lowest-before-income')).toHaveCount(0);
      await expect(page.getByTestId('end-of-day')).toHaveCount(0);
      // Phase 11B: the month's checklist runs through the month's end (X.upcomingUntil, Nov 30)
      expect(X.upcomingUntil).toBe('Nov 30');
      await expect(page.locator('#h-up')).toHaveText('Next up');
      if (w < 1100) await page.getByTestId('next-up-more').click(); // phones start with three
      const rows = page.getByTestId('upcoming').locator('.up-row');
      await expect(rows).toHaveCount(X.upcoming.length);
      for (const [i, [date, name, status, amount]] of X.upcoming.entries()) {
        await expect(rows.nth(i).locator('.title')).toHaveText(name);
        await expect(rows.nth(i).locator('.meta')).toContainText(date);
        await expect(rows.nth(i).locator('.meta')).toContainText(status);
        await expect(rows.nth(i).locator('.up-amount')).toHaveText(amount);
      }
      const later = page.getByTestId('upcoming-later');
      await expect(later).toBeHidden(); // Phase 11B: folded
      await page.getByTestId('upcoming-later-toggle').click();
      await expect(later.locator('li')).toHaveCount(X.upcomingLater.length);
      for (const [i, [date, name, amount]] of X.upcomingLater.entries()) await expect(later.locator('li').nth(i)).toHaveText(`${date}${name}${amount}`);
      await expect(later).toContainText(X.upcomingLaterMore);
      // Phase 23: recent transactions are the top of Transactions, not repeated on Home
      await expect(page.getByTestId('recent')).toHaveCount(0);
      await page.evaluate(() => { history.pushState({}, '', '/transactions'); dispatchEvent(new PopStateEvent('popstate')); });
      const recent = w < 768 ? page.getByTestId('tx-list').locator('.tx-item') : page.locator('table.data tbody tr:not(.group)');
      for (const [i, [date, title, cat, amount]] of X.recent.entries()) for (const t of [title, cat, amount, w < 768 ? date.replace(/^\w+ /, '') : date]) await expect(recent.nth(i)).toContainText(t);
    });
  }
});
