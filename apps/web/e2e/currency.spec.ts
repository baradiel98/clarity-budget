import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';
import { MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import type { TableName } from '@clarity/shared';
import { buildMixedCurrencyWorkspace, MIXED_NOW, MIXED_PASSPHRASE } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 8A in Chromium (production build): a workspace with USD (base) and EUR accounts, built in Node with the real
 * data commands, encrypted into a real backup file and restored through the Welcome screen (the web app can't create a
 * EUR account). Budget, Reports and Transactions add up one currency only; each row shows its own account's currency.
 * Hand-calculated values: packages/data/test/fixtures/mixed-currency.ts (today Thu, Nov 19, 2026).
 */
const NOTE = 'Not included: 1 EUR account. Amounts in other currencies aren’t converted or added to USD totals.';
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);

async function backupFile(path: string): Promise<void> {
  const data = buildMixedCurrencyWorkspace();
  const { store } = await WorkspaceStore.create(new MemoryAdapter('mixed'), createWebCryptoProvider(globalThis.crypto), MIXED_PASSPHRASE, { withRecoveryKey: false, now: MIXED_NOW });
  const tables: TableName[] = ['accounts', 'categories', 'transactions', 'recurring', 'exceptions', 'importBatches', 'mappingProfiles', 'insightStates'];
  const ops: Op[] = [{ t: 'put', table: 'settings', value: data.settings }];
  for (const t of tables) for (const value of data[t] as never[]) ops.push({ t: 'put', table: t, value } as Op);
  await store.apply(ops, { now: MIXED_NOW });
  writeFileSync(path, await store.exportBackup('test', MIXED_NOW));
}

async function restoreMixed(page: Page, file: string) {
  await page.clock.setFixedTime(new Date('2026-11-19T10:00:00'));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Restore a backup' }).click();
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choose backup file' }).click();
  await (await chooser).setFiles(file);
  await page.getByLabel('Passphrase used when the backup was made').fill(MIXED_PASSPHRASE);
  await page.getByRole('button', { name: 'Restore' }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
}

test.describe('USD and EUR accounts in one workspace', () => {
  let file = '';
  test.beforeAll(async () => { file = join(mkdtempSync(join(tmpdir(), 'clarity-8a-')), 'mixed.claritybackup'); await backupFile(file); });

  test('Budget: USD spending only against the budgets; the EUR account is named, not added', async ({ page }) => {
    await restoreMixed(page, file);
    await go(page, '/budget');
    // Phase 9A (audit M1): Nov budgeted 500.00; spent (recorded through today) 160 groceries + 75 dining = 235.00; left
    // 265.00. The $70.00 groceries dated Nov 25 is shown as planned, never as spent (before 9A: 305.00 spent, 195.00 left)
    await expect(page.getByTestId('budget-total')).toHaveText('$500.00');
    await expect(page.getByTestId('budget-spent')).toHaveText('$235.00');
    await expect(page.getByTestId('budget-left')).toHaveText('$265.00');
    await expect(page.getByTestId('budget-planned-cat_groceries')).toHaveText('$70.00 planned');
    await expect(page.getByTestId('budget-planned')).toContainText('Planned later this month: $70.00, dated after today and not spent yet.');
    await expect(page.getByTestId('currency-note')).toHaveText(NOTE);
    // Oct: USD groceries 80.00 → 420.00 left; the EUR Oct 16 dinner is named, not added
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page.getByTestId('budget-spent')).toHaveText('$80.00');
    await expect(page.getByTestId('budget-left')).toHaveText('$420.00');
    await expect(page.getByTestId('currency-note')).toHaveText(NOTE);
  });

  test('Reports: monthly series and categories in USD only', async ({ page }) => {
    await restoreMixed(page, file);
    await go(page, '/reports');
    await expect(page.getByTestId('currency-note')).toHaveText(NOTE);
    // Nov through today: income 2,000.00 − spending 235.00 = +1,765.00
    await expect(page.getByTestId('report-net')).toHaveText('+$1,765.00');
    const cats = page.getByTestId('report-categories');
    await expect(cats).toContainText('Groceries');
    await expect(cats).toContainText('$160.00');
    await expect(cats).toContainText('$75.00');
    await expect(cats).not.toContainText('€');
    await expect(cats).not.toContainText('$380.00'); // groceries with EUR added
    // Phase 9A (audit M2): what makes up each net, shares of purchases (180.00 + 75.00 = 255.00), and the sum
    await expect(cats).toContainText('Purchases $180.00 · refunds $20.00');
    await expect(cats.getByTestId('report-category').first()).toHaveAttribute('aria-label', 'Groceries: $160.00 (purchases $180.00, refunds $20.00), 71% of purchases. View transactions.');
    await expect(page.getByTestId('report-reconcile')).toHaveText('Purchases $255.00 − refunds $20.00 = spending $235.00');
    // 6 months: income 1,000 + 2,000 = 3,000.00; spending 80 + 235 = 315.00; net +2,685.00
    const total = page.getByTestId('report-table').getByTestId('report-total');
    await expect(total).toContainText('$3,000.00');
    await expect(total).toContainText('$315.00');
    await expect(total).toContainText('+$2,685.00');
    await page.getByTestId('bar-2026-10').click();
    await expect(page.getByTestId('report-net')).toHaveText('+$920.00');
  });

  test('Transactions: rows in their own currency; totals in one currency (USD, or the chosen account’s)', async ({ page }) => {
    await restoreMixed(page, file);
    await go(page, '/transactions');
    const row = (merchant: string) => page.locator('tr', { has: page.getByRole('button', { name: merchant, exact: true }) });
    await expect(row('Markt')).toHaveCount(2); // purchase and refund
    await expect(row('Markt').first()).toContainText('+€50.00');
    await expect(row('Markt').last()).toContainText('−€200.00');
    await expect(row('Kaufhaus')).toContainText('−€100.00');
    await expect(row('Gehalt')).toContainText('+€3,000.00');
    await expect(row('Superstore')).toContainText('−$90.00');
    await expect(row('Bistro')).toContainText('−$45.00');
    await expect(page.locator('tr', { hasText: 'To EUR Sparkonto' })).toContainText('−€400.00');
    await expect(page.locator('tr', { hasText: 'From USD Everyday' })).toContainText('+$500.00');
    await expect(page.locator('table.data')).not.toContainText('$200.00'); // the EUR purchase is never shown in dollars
    // USD totals: income 2,000.00; spending 235.00; net +1,765.00; planned −70.00
    const totals = page.getByTestId('tx-totals');
    await expect(totals).toContainText('$2,000.00 income');
    await expect(totals).toContainText('$235.00 spending');
    await expect(totals.getByTestId('tx-net')).toHaveText('+$1,765.00');
    await expect(page.getByTestId('tx-planned')).toContainText('−$70.00');
    await expect(page.getByTestId('tx-currency-note')).toHaveText(NOTE);
    // the November group header: USD net through today and the planned Nov 25 (1,765.00 − 70.00 = +1,695.00)
    await page.getByLabel('Period').selectOption({ label: 'All time' }); // months have their own row when several are shown
    await expect(page.locator('tr.group').first()).toContainText('+$1,695.00');
    await page.getByLabel('Period').selectOption({ label: 'This month' });
    // choose the EUR account: totals in EUR, nothing left out
    await page.getByLabel('Account').selectOption({ label: 'EUR Girokonto' });
    await expect(page.getByTestId('tx-scope')).toContainText('in EUR');
    await expect(totals).toContainText('€3,000.00 income');
    await expect(totals).toContainText('€275.00 spending');
    await expect(totals.getByTestId('tx-net')).toHaveText('+€2,725.00');
    await expect(page.getByTestId('tx-currency-note')).toHaveCount(0);
    // a USD account: USD totals, no note
    await page.getByLabel('Account').selectOption({ label: 'USD Everyday' });
    await expect(totals).toContainText('$235.00 spending');
    await expect(page.getByTestId('tx-currency-note')).toHaveCount(0);
  });

  test('phone width: rows keep their currency, totals stay USD, no horizontal scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await restoreMixed(page, file);
    await go(page, '/transactions');
    await expect(page.getByTestId('tx-list')).toContainText('−€200.00');
    await expect(page.getByTestId('tx-totals')).toContainText('$235.00 spending');
    await expect(page.getByTestId('tx-currency-note')).toHaveText(NOTE);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

test('USD-only sample data: no currency note anywhere, figures as before', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  for (const p of ['/budget', '/reports', '/transactions']) {
    await go(page, p);
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByTestId('currency-note')).toHaveCount(0);
    await expect(page.getByTestId('tx-currency-note')).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('€');
  }
});
