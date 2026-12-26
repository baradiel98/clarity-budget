import { expect, test, type Page } from '@playwright/test';
import { openPlanning, startOver } from './helpers';

/**
 * Phase 14 (owner-approved combined design) in Chromium: Planning. Hand-checked (sample data, Fri, Nov 13, 2026):
 * Electricity next Nov 18 → "In 5 days"; Rent next Dec 1 → "In 18 days"; paydays Nov 19 → "In 6 days", Dec 3 → "In 20 days".
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 390) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}

for (const width of [390, 1280]) {
  test(`Planning › how far away, in words, and category tiles (${width} px)`, async ({ page }) => {
    await sample(page, width);
    await go(page, '/planning');
    await openPlanning(page);
    const elec = page.locator('.item-row').filter({ hasText: 'Electricity' }).first();
    await expect(elec.getByTestId('item-next-when')).toHaveText('· In 5 days');
    await expect(elec).toContainText('next Nov 18');
    const rent = page.locator('.item-row').filter({ hasText: 'Rent' }).first();
    await expect(rent.getByTestId('item-next-when')).toHaveText('· In 18 days');
    // a bill's tile carries its category colour; a paycheck's is the inflow green
    const tile = rent.getByTestId('plan-tile');
    expect(await tile.evaluate((e) => getComputedStyle(e).backgroundColor)).not.toMatch(/rgba\(0, 0, 0, 0\)/);
    expect(await tile.evaluate((e) => e.classList.contains('cc'))).toBe(true);
    await expect(page.getByTestId('payday-when').nth(0)).toHaveText('In 6 days');
    await expect(page.getByTestId('payday-when').nth(1)).toHaveText('In 20 days');
    await expect(page.getByTestId('tl-day-when').filter({ hasText: 'In 5 days' })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

test('Transactions and Reports › month and total rows span their list on desktop (not squeezed into the first column)', async ({ page }) => {
  await sample(page, 1440);
  await go(page, '/transactions');
  // Phase 23: months have their own row only when the period spans several (this month is named above the list)
  await expect(page.locator('table.data tr.group')).toHaveCount(0);
  await page.getByLabel('Period').selectOption({ label: 'Last 90 days' });
  const month = page.locator('table.data tr.group').first();
  await expect(month).toContainText('November 2026');
  expect(await month.evaluate((e) => getComputedStyle(e).display)).toBe('table-row');
  // the month label sits under the Date heading, on one line, and the row stays one line tall
  const [label, dateHead] = [(await month.locator('td').nth(1).boundingBox())!, (await page.getByRole('columnheader', { name: /Date/ }).boundingBox())!];
  expect(Math.abs(label.x - dateHead.x)).toBeLessThanOrEqual(2);
  expect((await month.boundingBox())!.height).toBeLessThan(48);
  await go(page, '/reports');
  // Phase 26: Reports' months are rows, not a table; the total still spans the same full width as the months, on two lines
  const total = page.getByTestId('report-total');
  await expect(total).toContainText('Total,');
  const [t, m] = [(await total.boundingBox())!, (await page.getByTestId('report-row-2026-10').boundingBox())!];
  expect(Math.abs(t.x - m.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(t.width - m.width)).toBeLessThanOrEqual(1);
  expect(t.height).toBeLessThan(72);
});
