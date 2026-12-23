import { expect, test, type CDPSession, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, PASS, toDashboard, section } from './helpers';

/**
 * Passkey unlock (owner: "a better way to login instead of always use a passphrase"). Chromium's virtual WebAuthn
 * authenticator stands in for Face ID / Touch ID / Windows Hello, with the PRF extension. Real devices and Safari are
 * NOT covered here (see docs/device-test-script.md).
 */
const lockScreen = (page: Page) => page.getByRole('heading', { name: 'Unlock Clarity' });
const passkeyButton = (page: Page) => page.getByTestId('passkey-unlock');

async function authenticator(page: Page, opts: { prf?: boolean } = {}): Promise<{ cdp: CDPSession; id: string }> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', ctap2Version: 'ctap2_1', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, hasPrf: opts.prf ?? true, automaticPresenceSimulation: true },
  });
  return { cdp, id: authenticatorId };
}
async function setUp(page: Page) {
  await fresh(page);
  await onboard(page);
  await toDashboard(page);
}
async function openSecurity(page: Page) {
  await page.getByRole('link', { name: /Settings/ }).first().click();
  await section(page, 'Security');
  await expect(page.getByTestId('passkey-row')).toBeVisible();
}
async function turnOn(page: Page) {
  await openSecurity(page);
  await page.getByTestId('passkey-setup').click();
  await expect(page.getByTestId('passkey-row')).toContainText('On for this browser since');
}
async function lock(page: Page) {
  await page.getByRole('link', { name: 'Home' }).first().click(); // unlocking returns to the page that was open
  await page.getByRole('button', { name: 'Lock' }).click();
  await expect(lockScreen(page)).toBeVisible();
}
const stored = (page: Page) =>
  page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('clarity-passkey', 1); r.onupgradeneeded = () => r.result.createObjectStore('passkey', { keyPath: 'id' }); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const rec = await new Promise<Record<string, unknown> | undefined>((res) => { const r = db.transaction('passkey').objectStore('passkey').get('passkey'); r.onsuccess = () => res(r.result); });
    db.close();
    return rec ? { fields: Object.keys(rec).sort(), ctBytes: (rec.ct as ArrayBuffer).byteLength } : null;
  });

test('set up, lock, unlock with the passkey; it survives a reload; data unchanged', async ({ page }) => {
  await setUp(page);
  await authenticator(page);
  await addExpense(page, '43.21', 'Trader Joes');
  await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79');
  await turnOn(page);
  // only the passkey's id, the salt and the wrapped key are stored: 32-byte master key + 16-byte GCM tag
  expect(await stored(page)).toEqual({ fields: ['createdAt', 'credentialId', 'ct', 'id', 'iv', 'salt', 'v', 'vaultId'], ctBytes: 48 });

  await lock(page);
  await expect(passkeyButton(page)).toBeFocused();
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).toHaveClass(/auth-primary-quiet/);
  await passkeyButton(page).click();
  await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79');

  await page.reload();
  await expect(lockScreen(page)).toBeVisible(); // a passkey is asked each time; nothing opens by itself
  await passkeyButton(page).click();
  await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79');
});

test('a declined check fails safely; the passphrase still works', async ({ page }) => {
  await setUp(page);
  const { cdp, id } = await authenticator(page);
  await turnOn(page);
  await lock(page);
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId: id, isUserVerified: false });
  await passkeyButton(page).click();
  await expect(page.getByRole('alert')).toHaveText('The passkey wasn’t used. Try again, or use your passphrase.');
  await expect(lockScreen(page)).toBeVisible();
  await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await page.getByLabel('Passphrase', { exact: true }).press('Enter');
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
});

test('a passkey deleted from the device cannot open Clarity', async ({ page }) => {
  await setUp(page);
  const { cdp, id } = await authenticator(page);
  await turnOn(page);
  await lock(page);
  await cdp.send('WebAuthn.clearCredentials', { authenticatorId: id });
  await passkeyButton(page).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(lockScreen(page)).toBeVisible();
});

test('turning it off removes the button; the stored record is deleted', async ({ page }) => {
  await setUp(page);
  await authenticator(page);
  await turnOn(page);
  await page.getByTestId('passkey-off').click();
  await expect(page.getByTestId('passkey-setup')).toBeVisible();
  expect(await stored(page)).toBeNull();
  await lock(page);
  await expect(passkeyButton(page)).toHaveCount(0);
  await expect(page.getByLabel('Passphrase', { exact: true })).toBeFocused();
});

test('an authenticator without the PRF extension: setup says so and nothing is stored', async ({ page }) => {
  await setUp(page);
  await authenticator(page, { prf: false });
  await openSecurity(page);
  await page.getByTestId('passkey-setup').click();
  await expect(page.getByTestId('passkey-error')).toHaveText('This browser or device can’t unlock Clarity with a passkey. Your passphrase still works.');
  expect(await stored(page)).toBeNull();
});

test('the lock screen without a passkey is unchanged', async ({ page }) => {
  await setUp(page);
  await lock(page);
  await expect(passkeyButton(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Unlock', exact: true })).not.toHaveClass(/auth-primary-quiet/);
});

test('changing the passphrase keeps passkey unlock working (the key it protects is unchanged)', async ({ page }) => {
  await setUp(page);
  await authenticator(page);
  await turnOn(page);
  await page.getByRole('button', { name: 'Change', exact: true }).click();
  const dlg = page.getByRole('dialog', { name: 'Change passphrase' });
  await dlg.getByLabel('Current passphrase').fill(PASS);
  await dlg.getByLabel('Passphrase', { exact: true }).fill('quiet harbor maple');
  await dlg.getByLabel('Confirm passphrase').fill('quiet harbor maple');
  await dlg.getByRole('button', { name: 'Change passphrase' }).click();
  await expect(dlg).toHaveCount(0);
  await lock(page);
  await passkeyButton(page).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
});

test('Delete all data also turns passkey unlock off', async ({ page }) => {
  await setUp(page);
  await authenticator(page);
  await turnOn(page);
  await section(page, 'Privacy & data');
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByLabel('Type DELETE to confirm').fill('DELETE');
  await page.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(page.getByRole('button', { name: 'Get started' })).toBeVisible();
  expect(await stored(page)).toBeNull();
});
