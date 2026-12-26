import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, toDashboard, openDetails, openFullForm, startOver } from './helpers';

/** Phase 2: dashboard reconciliation and explanations, chart, transactions totals, responsive layout. */
async function sampleOn(page: Page, date: string, width = 1440) {
  await page.clock.setFixedTime(new Date(`${date}T10:00:00`));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: 1000 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

test.describe('dashboard (sample data, Nov 13 2026)', () => {
  test('every item behind the month-end figure is listed; Safe to Spend explains the later items', async ({ page }) => {
    await sampleOn(page, '2026-11-13');
    await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
    // Phase 11B: the month's bills and income checklist (through Nov 30, the same period as the month-end figure)
    await expect(page.getByRole('heading', { name: 'Next up' })).toBeVisible();
    const up = page.getByTestId('upcoming');
    await expect(up.locator('.h11-check')).toHaveCount(5);
    // each with what it leaves, by hand from $2,871.23; the last is the month-end figure
    for (const [name, amt, leaves] of [['Electricity', '−$91.40', '$2,779.83'], ['Paycheck', '+$1,860.00', '$4,639.83'], ['Phone', '−$65.00', '$4,574.83'], ['Card payment', '−$253.41', '$4,321.42'], ['Savings', '−$250.00', '$4,071.42']] as const) {
      await expect(up.locator('.h11-check', { hasText: name }).locator('.up-amount')).toContainText(amt);
      await expect(up.locator('.h11-check', { hasText: name }).locator('.nx-left .money')).toHaveText(leaves);
    }
    // Phase 4A: Safe to Spend now covers the Dec 1 rent (horizon = end of next month); it was $2,579.83 when it stopped at Nov 30.
    await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
    // Phase 4B.2: the sentence about the later items is in "Why this number?" (no longer on the card), with each item listed
    await expect(page.getByTestId('sts-after')).toHaveCount(0);
    await page.getByTestId('why-sts').click();
    await expect(page.getByRole('dialog')).toContainText("After the Dec 1 low, $5,580.00 comes in (Paycheck on Dec 3, Dec 17 and Dec 31) and $421.89 goes out (Electricity, Phone, Card payment and Savings). Your balance stays at or above that low through Dec 31, so those payments don't lower Safe to Spend.");
    await expect(page.getByRole('dialog')).toContainText("after the lowest point, doesn't lower it");
    await page.keyboard.press('Escape');
  });

  test('upcoming states are explained and estimated amounts are marked; record/mark paid still offered', async ({ page }) => {
    await sampleOn(page, '2026-11-13');
    // Phase 11B: Phase 23: the whole row is the action, named for its item
    const elec = page.getByTestId('upcoming').locator('.h11-check', { hasText: 'Electricity' });
    await expect(elec.locator('.badge')).toHaveAttribute('title', /estimate/);
    await expect(elec.getByLabel('about')).toHaveText('≈');
    await expect(page.getByTestId('upcoming').getByRole('button', { name: 'Mark paid: Electricity' })).toBeVisible();
    const pay = page.getByTestId('upcoming').locator('.h11-check', { hasText: 'Paycheck' });
    await expect(pay.locator('.badge')).toHaveAttribute('title', /not received yet/);
    await expect(page.getByTestId('upcoming').getByRole('button', { name: 'Record: Paycheck' })).toBeVisible();
    await expect(page.getByText('Select an item to mark it paid or record it. Nothing here is recorded until you do.')).toBeVisible();
  });

  test('repeated figures are not repeated (Phase 4B.2: hidden; they used to be greyed and said in words)', async ({ page }) => {
    await sampleOn(page, '2026-11-13');
    // the lowest before next income is this month's low (Nov 18); end of today is the recorded balance
    await expect(page.getByTestId('lowest-before-income')).toHaveCount(0);
    await expect(page.getByTestId('end-of-day')).toHaveCount(0);
    await openDetails(page);
    // "Why this number?" on every figure shown: recorded balance, month-end, this month's low, Safe to Spend
    await expect(page.getByRole('button', { name: /Why this number\?/ })).toHaveCount(4);
  });

  test('chart (Phase 11B: on Planning, Cash over time) fills its card, labels do not collide, and stays usable on a phone', async ({ page }) => {
    await sampleOn(page, '2026-11-13', 1440);
    await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
    const area = page.getByTestId('cash-outlook').locator('.chart-area');
    expect((await area.boundingBox())!.height).toBeGreaterThan(300);
    const noCollisions = async () => {
      const boxes = await page.locator('.chart-area text.fc-x').evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
      boxes.sort((a, b) => a[0]! - b[0]!);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]![0]!).toBeGreaterThanOrEqual(boxes[i - 1]![1]!);
      return boxes.length;
    };
    expect(await noCollisions()).toBeGreaterThanOrEqual(4);
    await expect(page.locator('.chart-area text.fc-x.strong')).toHaveText('Today');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(150);
    expect(await noCollisions()).toBeGreaterThanOrEqual(2);
    expect((await area.boundingBox())!.height).toBeGreaterThanOrEqual(247);
  });
});

test('transactions: totals say what they cover; planned items are listed but not totalled', async ({ page }) => {
  await fresh(page); // Sep 3, 2026
  await onboard(page);
  await toDashboard(page);
  await openFullForm(page);
  await page.getByTestId('amount').fill('100');
  await page.getByTestId('merchant').fill('Concert tickets');
  await page.getByLabel('Date', { exact: true }).fill('2026-09-20');
  await page.getByTestId('save-tx').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openFullForm(page);
  await page.getByTestId('amount').fill('25');
  await page.getByTestId('merchant').fill('Bakery');
  await page.getByTestId('save-tx').click();
  await page.getByRole('link', { name: /^Transactions/ }).first().click();
  await expect(page.getByTestId('tx-scope')).toHaveText('1 recorded transaction · September 2026 · 1 planned not included'); // Phase 10C: shorter, same qualifiers
  await expect(page.getByTestId('tx-totals')).toContainText('$25.00');
  await expect(page.getByTestId('tx-planned')).toContainText('−$100.00');
  await expect(page.locator('tr.planned')).toContainText('Concert tickets');
  await expect(page.locator('tr.planned')).toContainText('Planned');
  await page.getByLabel('Search transactions').fill('bak');
  await expect(page.getByTestId('tx-scope')).toHaveText('1 recorded transaction · September 2026 · filtered');
  await expect(page.getByTestId('tx-planned')).toHaveCount(0);
});

test('one content width; no horizontal scroll on Home and Transactions from phone to 2048px', async ({ page }) => {
  const expected: Record<number, number> = { 1280: 971, 1440: 1122, 1920: 1440, 2048: 1440 };
  for (const w of [390, 834, 1280, 1440, 1920, 2048]) {
    await sampleOn(page, '2026-11-13', w);
    for (const name of ['Home', 'Transactions']) {
      // the sidebar on desktop and the tab bar on phones both have these links
      await page.getByRole('link', { name: new RegExp(`^${name}`) }).first().click();
      await page.waitForTimeout(100);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} @ ${w}`).toBeLessThanOrEqual(0);
      if (expected[w]) expect(Math.round(await page.locator('.main-inner').evaluate((e) => e.getBoundingClientRect().width)), `${name} @ ${w}`).toBe(expected[w]);
    }
  }
});
