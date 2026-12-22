import { expect, test } from '@playwright/test';
import { addExpense, TODAY, toTransactions, openFullForm } from './helpers';

/**
 * Phase 5B.2: What-if with two tabs on the same stored workspace (the test-mode build, which keeps a real IndexedDB
 * vault). A tab with a form open learns of another tab's change when it tries to save (Phase 4A.5.14: refused, then
 * refreshed); without one it is refreshed at once (Phase 11B, phase11b.spec.ts).
 * When that refresh happens, What-if recalculates from the refreshed real data; its own changes were never saved.
 */
test('two tabs: after the refresh, What-if is recalculated from the latest real data; nothing hypothetical is stored', async ({ context }) => {
  const open = async () => { const p = await context.newPage(); await p.clock.setFixedTime(TODAY); await p.goto('/'); await expect(p.getByTestId('safe-to-spend')).toBeVisible(); return p; };
  const a = await open();
  const b = await open();
  await b.evaluate(() => { history.pushState({}, '', '/what-if'); dispatchEvent(new PopStateEvent('popstate')); });
  await b.getByTestId('whatif-add').click();
  await b.getByTestId('whatif-kind-purchase').click();
  await b.getByTestId('whatif-amount').fill('25');
  await b.getByTestId('whatif-label').fill('Tab B what-if');
  await b.getByTestId('whatif-save').click();
  const before = await b.getByTestId('whatif-row-sts').getByTestId('before').textContent();
  // tab B tries a real save, started before the other tab's change: refused as out of date, and refreshed
  await openFullForm(b);
  await b.getByTestId('amount').fill('1.00');
  await b.getByTestId('merchant').fill('Tab B Cafe');
  await addExpense(a, '12.34', 'Tab A Bakery'); // a real change in the other tab
  await b.getByTestId('save-tx').click();
  await expect(b.getByTestId('form-error')).toContainText('changed in another tab or window');
  await b.keyboard.press('Escape');
  // What-if now shows Now from the refreshed data ($12.34 lower), never the earlier figure
  const after = await b.getByTestId('whatif-row-sts').getByTestId('before').textContent();
  expect(after).not.toBe(before);
  await expect(b.getByTestId('whatif-card')).toHaveCount(1);
  await a.reload();
  await toTransactions(a);
  await expect(a.locator('table.data')).toContainText('Tab A Bakery');
  await expect(a.locator('body')).not.toContainText('Tab B what-if');
});
