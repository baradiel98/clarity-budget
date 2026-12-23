import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { MemoryAdapter, onboard as firstData, WorkspaceStore, type Op } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { fresh, onboard, PASS, TODAY, toDashboard, toTransactions, openFullForm, section } from './helpers';

/** Phase 13A: the four defects of the 12C audit. Two tabs editing one record; restore; and a saved unlock that can't be removed. */
const go = (p: Page, path: string) => p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const unlock = async (p: Page, pass = PASS) => { await p.getByLabel('Passphrase', { exact: true }).fill(pass); await p.getByRole('button', { name: 'Unlock', exact: true }).click(); };
const edit = async (p: Page, name = 'Shop') => { await p.locator('tr', { hasText: name }).first().dblclick(); await expect(p.getByRole('dialog')).toBeVisible(); };
const save = async (p: Page) => { await p.getByTestId('save-tx').click(); await expect(p.getByRole('dialog')).toHaveCount(0); };

async function twoTabs(context: BrowserContext) {
  const a = await context.newPage();
  await fresh(a);
  await onboard(a);
  await toDashboard(a);
  await toTransactions(a);
  await openFullForm(a);
  await a.getByTestId('amount').fill('6.50');
  await a.getByTestId('merchant').fill('Shop');
  await save(a);
  const b = await context.newPage();
  await b.clock.setFixedTime(TODAY);
  await b.goto('/');
  await unlock(b);
  await expect(b.getByRole('navigation', { name: 'Main' })).toBeVisible();
  await toTransactions(b);
  return { a, b };
}

test('a second Save after a refusal keeps the other tab’s change; a field changed in both is asked about', async ({ context }) => {
  const { a, b } = await twoTabs(context);
  await edit(a);
  await a.getByTestId('merchant').fill('Shop renamed');
  await edit(b);
  await b.getByTestId('amount').fill('99.00');
  await save(b);
  await a.getByTestId('save-tx').click();
  await expect(a.getByTestId('form-error')).toContainText('this change was not saved');
  await expect(a.getByTestId('amount')).toHaveValue('99.00');
  await expect(a.getByTestId('merchant')).toHaveValue('Shop renamed');
  await expect(a.getByTestId('form-changes')).toContainText('Now up to date here: Amount.');
  await save(a);
  await expect(a.locator('tr', { hasText: 'Shop renamed' })).toContainText('99.00');

  // both change the amount
  await expect(b.locator('tr', { hasText: 'Shop renamed' })).toBeVisible();
  await edit(a);
  await a.getByTestId('amount').fill('20.00');
  await edit(b);
  await b.getByTestId('amount').fill('30.00');
  await save(b);
  await a.getByTestId('save-tx').click();
  await expect(a.getByTestId('form-conflict-amount')).toBeInViewport();
  await expect(a.getByTestId('form-conflict-amount')).toContainText('Amount: it was changed to 30.00. You entered 20.00.');
  await a.getByTestId('save-tx').click(); // not decided: nothing is saved
  await expect(a.getByTestId('form-error')).toHaveText('Choose which value to keep first.');
  await a.getByRole('button', { name: 'Use 30.00' }).click();
  await expect(a.getByTestId('amount')).toHaveValue('30.00');
  await save(a);
  await expect(a.locator('tr', { hasText: 'Shop renamed' })).toContainText('30.00');
});

test('a transaction deleted in the other tab is not brought back by the open form', async ({ context }) => {
  const { a, b } = await twoTabs(context);
  await edit(a);
  await a.getByTestId('merchant').fill('Shop renamed');
  await edit(b);
  await b.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await a.getByTestId('save-tx').click();
  await expect(a.getByTestId('edit-gone')).toContainText('This was deleted somewhere else');
  await a.getByRole('dialog').getByRole('button', { name: 'Close' }).last().click();
  await expect(a.locator('tr', { hasText: 'Shop' })).toHaveCount(0);
});

test('a scheduled item and an account: the refusal is shown and the other tab’s value kept', async ({ context }) => {
  const { a, b } = await twoTabs(context);
  const open = async (p: Page) => { await go(p, '/planning'); const btn = p.getByRole('button', { name: 'Edit Rent' }).first(); await expect(btn).toBeVisible(); await btn.click(); await expect(p.getByRole('dialog')).toBeVisible(); };
  await open(a);
  await a.getByRole('dialog').getByLabel('Name').fill('Rent and water');
  await open(b);
  await b.getByRole('dialog').getByRole('textbox', { name: 'Amount' }).fill('1500');
  await b.getByTestId('recurring-save').click();
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await a.getByTestId('recurring-save').click();
  await expect(a.getByTestId('recurring-form-error')).toContainText('this change was not saved');
  await expect(a.getByRole('dialog').getByRole('textbox', { name: 'Amount' })).toHaveValue('1500.00');
  await a.getByTestId('recurring-save').click();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await expect(a.locator('main')).toContainText('Rent and water');

  const account = async (p: Page) => { await go(p, '/settings#accounts'); await p.getByRole('button', { name: /^Edit .*Checking/ }).click(); await expect(p.getByRole('dialog')).toBeVisible(); };
  await account(a);
  await a.getByRole('dialog').getByRole('checkbox').first().click();
  await account(b);
  await b.getByRole('dialog').getByLabel('Name').fill('Main Checking');
  await b.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(b.getByRole('dialog')).toHaveCount(0);
  await a.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(a.getByRole('dialog').getByLabel('Name')).toHaveValue('Main Checking');
  await a.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(a.getByRole('dialog')).toHaveCount(0);
  await expect(a.getByRole('button', { name: 'Edit Main Checking' })).toBeVisible();
});

async function backupText() {
  const now = TODAY.getTime();
  const { store } = await WorkspaceStore.create(new MemoryAdapter(), createWebCryptoProvider(globalThis.crypto), 'copper meadow violin', { withRecoveryKey: false, now });
  await store.apply(firstData(store.ctx(now, '2026-09-03'), { checkingBalanceCents: 77_700 }) as Op[]);
  return (await store.makeBackupFile('web', now)).text;
}
const chooseBackup = async (p: Page, text: string) => {
  const chooser = p.waitForEvent('filechooser');
  await p.getByRole('button', { name: /Choose backup file/ }).click();
  await (await chooser).setFiles({ name: 'b.claritybackup', mimeType: 'application/json', buffer: Buffer.from(text) });
};
/** From now on this page's browser refuses changes to the saved unlock databases. */
const refuseKeys = (p: Page) => p.evaluate(() => {
  const real = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...a: Parameters<typeof real>) {
    if (/^clarity-(device|passkey)$/.test(this.name) && a[1] === 'readwrite') throw new DOMException('failed', 'UnknownError');
    return real.apply(this, a);
  };
});
const keyStored = (p: Page) => p.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((r) => { const q = indexedDB.open('clarity-device', 1); q.onsuccess = () => r(q.result); });
  const v = await new Promise<unknown>((r) => { const q = db.transaction('trust').objectStore('trust').get('device'); q.onsuccess = () => r(q.result); });
  db.close();
  return !!v;
});
const remember = async (p: Page) => {
  await fresh(p);
  await onboard(p);
  await toDashboard(p);
  await p.getByRole('button', { name: 'Lock' }).click();
  await p.getByRole('checkbox', { name: 'Remember this device' }).check();
  await p.getByRole('radio', { name: '30 days' }).check();
  await unlock(p);
  await expect(p.getByTestId('safe-to-spend')).toBeVisible();
  expect(await keyStored(p)).toBe(true);
};

test('a restore the browser refuses part way changes nothing', async ({ page }) => {
  await fresh(page);
  await page.getByRole('button', { name: /Restore/ }).first().click();
  await chooseBackup(page, await backupText());
  await page.getByLabel('Passphrase used when the backup was made').fill('copper meadow violin');
  await page.evaluate(() => {
    const real = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: Parameters<typeof real>) {
      if ((a[0] as { key?: string })?.key === 'revision') throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      return real.apply(this, a);
    };
  });
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('alert')).toContainText('quota');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible(); // it said it failed, and it did
});

test('Delete all data says when a remembered device could not be removed, and removes it at the next start', async ({ page }) => {
  await remember(page);
  await page.getByRole('button', { name: 'Lock' }).click();
  await refuseKeys(page);
  await page.getByRole('button', { name: 'Forgot your passphrase?' }).click();
  await page.getByRole('button', { name: 'Erase data on this device…' }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByTestId('welcome-notice')).toContainText('could not confirm that a saved unlock');
  expect(await keyStored(page)).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  await expect.poll(() => keyStored(page)).toBe(false);
});

test('Forget this device and a restore tell the truth when the browser refuses', async ({ page }) => {
  await remember(page);
  await go(page, '/settings#security');
  await refuseKeys(page);
  await page.getByRole('button', { name: 'Forget this device' }).click();
  await expect(page.locator('.toast-host')).toContainText('it is still on');
  await expect(page.getByTestId('device-row')).toContainText('Remembered until');
  await section(page, 'Backup & export');
  await page.getByRole('button', { name: 'Restore', exact: true }).click();
  await chooseBackup(page, await backupText());
  await page.getByRole('dialog').locator('input').last().fill('copper meadow violin');
  await page.getByRole('button', { name: 'Replace data on this device' }).click();
  await expect(page.locator('.toast-host')).toContainText('Your backup was restored');
  await page.reload();
  await expect(page.getByLabel('Passphrase', { exact: true })).toBeVisible(); // the old key opens nothing
  await expect.poll(() => keyStored(page)).toBe(false);
  await unlock(page, 'copper meadow violin');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
});
