import { expect, test, type Page } from '@playwright/test';
import { fresh, onboard, PASS, TODAY, toDashboard, section } from './helpers';

/**
 * Phase 9G: every web lock path (Lock button, idle check, tab visibility change) waits for a save or key operation in
 * progress before the key is cleared, and the workspace leaves the page meanwhile. Production build, real vault and real
 * WebCrypto. The page's own SubtleCrypto is wrapped by the test (not the app) so that an encryption can be held open with
 * a controlled promise, made to fail, and every AES key the app imports can be checked for a cleared (all-zero) key.
 */
const NEW = 'a brand new passphrase';

async function instrument(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __t: Record<string, unknown> };
    const t: Record<string, unknown> = { hold: null, held: 0, zeroKey: false, fail: false, sawLocking: false };
    w.__t = t;
    const proto = SubtleCrypto.prototype as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>;
    const importKey = proto.importKey!;
    const encrypt = proto.encrypt!;
    proto.importKey = function (this: unknown, ...a: unknown[]) {
      const [format, data, alg] = a as [string, ArrayBuffer | ArrayBufferView, { name?: string } | string];
      if (format === 'raw' && typeof alg === 'object' && alg?.name === 'AES-GCM') {
        const b = data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        if (b.length === 32 && b.every((x) => x === 0)) t.zeroKey = true; // a record or key slot encrypted with a cleared key
      }
      return importKey.apply(this, a);
    };
    proto.encrypt = async function (this: unknown, ...a: unknown[]) {
      if (t.hold) { t.held = (t.held as number) + 1; await (t.hold as Promise<void>); }
      if (t.fail) throw new Error('disk full');
      return encrypt.apply(this, a);
    };
    t.holdNext = () => { t.hold = new Promise<void>((r) => { t.release = () => { t.hold = null; r(); }; }); };
    // records whether the "Locking" screen ever appeared
    new MutationObserver(() => { if (document.querySelector('[data-testid="locking"]')) t.sawLocking = true; }).observe(document.body, { childList: true, subtree: true });
  });
}
const t = <T,>(page: Page, key: string) => page.evaluate((k) => (window as unknown as { __t: Record<string, unknown> }).__t[k], key) as Promise<T>;
const hold = (page: Page) => page.evaluate(() => ((window as unknown as { __t: { holdNext(): void } }).__t.holdNext()));
const release = (page: Page) => page.evaluate(() => ((window as unknown as { __t: { release(): void } }).__t.release()));
const setFail = (page: Page, on: boolean) => page.evaluate((v) => { (window as unknown as { __t: Record<string, unknown> }).__t.fail = v; }, on);
const held = async (page: Page) => expect.poll(() => t<number>(page, 'held')).toBeGreaterThan(0);

async function unlockedVault(page: Page) {
  await fresh(page);
  await onboard(page, { withBill: false });
  await toDashboard(page);
  await instrument(page);
}
async function toSettings(page: Page) {
  await page.getByRole('link', { name: 'Settings' }).click();
  await section(page, 'Preferences');
  await expect(page.getByLabel('Minimum cash reserve')).toBeVisible();
}
/** Starts a save (the reserve field saves on blur) and holds its encryption open. */
async function heldSave(page: Page, value: string) {
  await hold(page);
  await page.getByLabel('Minimum cash reserve').fill(value);
  await page.getByLabel('Minimum cash reserve').blur();
  await held(page);
}
/** Waiting: no workspace data, nothing to click or type into; the key has not been cleared. */
async function expectWaiting(page: Page) {
  await expect(page.getByTestId('locking')).toBeVisible();
  await expect(page.getByTestId('locking')).toHaveText('Locking Clarity…');
  await expect(page.locator('button, input, select, textarea, a, [tabindex]')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('$');
  expect(await t<boolean>(page, 'zeroKey')).toBe(false);
}
const lockScreen = (page: Page) => expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
async function unlock(page: Page, pass = PASS) {
  await page.getByLabel('Passphrase', { exact: true }).fill(pass);
  await page.getByRole('button', { name: 'Unlock', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible(); // back on the page it was locked from
}
async function reserveAfterUnlock(page: Page) {
  await toSettings(page);
  return page.getByLabel('Minimum cash reserve').inputValue();
}
/** The idle check runs on every tab visibility change; `hidden` makes the page report itself hidden first. */
async function visibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((s) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => s === 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}
const minutesLater = (page: Page, m: number) => page.clock.setFixedTime(new Date(TODAY.getTime() + m * 60_000));

test.describe('save-safe locking on the web', () => {
  test('Lock with nothing being saved: the lock screen at once, no waiting screen', async ({ page }) => {
    await unlockedVault(page);
    await page.getByRole('button', { name: 'Lock' }).click();
    await lockScreen(page);
    expect(await t<boolean>(page, 'sawLocking')).toBe(false);
    await unlock(page);
  });

  test('Lock during a save: the workspace leaves the page, the save finishes with the real key, then the lock screen', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await unlockedVault(page);
    await toSettings(page);
    await heldSave(page, '150');
    await page.getByRole('button', { name: 'Lock' }).click();
    await expectWaiting(page);
    await page.keyboard.press('n'); // shortcuts are gone with the workspace: no Add dialog
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await release(page);
    await lockScreen(page);
    expect(await t<boolean>(page, 'zeroKey')).toBe(false);
    await unlock(page);
    expect(await reserveAfterUnlock(page)).toBe('150.00');
    expect(errors).toEqual([]);
  });

  test('Phase 54: a second change, made while the first is still being saved, is saved too before the key is cleared', async ({ page }) => {
    await unlockedVault(page);
    await toSettings(page);
    await heldSave(page, '150');
    await page.getByLabel('Lock automatically after').selectOption('5'); // waits its turn behind the reserve
    await page.getByRole('button', { name: 'Lock' }).click();
    await expectWaiting(page);
    await release(page);
    await lockScreen(page);
    expect(await t<boolean>(page, 'zeroKey')).toBe(false);
    await unlock(page);
    expect(await reserveAfterUnlock(page)).toBe('150.00');
    await expect(page.getByLabel('Lock automatically after')).toHaveValue('5');
  });

  test('idle lock during a save (interval or visibility check): same wait, then "Locked after a period of inactivity."', async ({ page }) => {
    await unlockedVault(page);
    await toSettings(page);
    await heldSave(page, '75');
    await minutesLater(page, 16); // default Auto-lock: 15 minutes
    await visibility(page, 'visible');
    await expectWaiting(page);
    await release(page);
    await lockScreen(page);
    await expect(page.getByTestId('lock-reason')).toHaveText(/Locked after a period of inactivity\./);
    expect(await t<boolean>(page, 'zeroKey')).toBe(false);
    await unlock(page);
    expect(await reserveAfterUnlock(page)).toBe('75.00');
  });

  test('tab hidden during a save, repeated visibility events, back to the tab while still waiting: one lock, after the save', async ({ page }) => {
    await unlockedVault(page);
    await toSettings(page);
    await heldSave(page, '33');
    await minutesLater(page, 20);
    await visibility(page, 'hidden');
    await visibility(page, 'visible');
    await visibility(page, 'hidden');
    await visibility(page, 'visible'); // back to the tab: still waiting, nothing shown
    await expectWaiting(page);
    await release(page);
    await lockScreen(page);
    await visibility(page, 'hidden');
    await visibility(page, 'visible');
    await lockScreen(page);
    expect(await t<boolean>(page, 'zeroKey')).toBe(false);
    await unlock(page);
    expect(await reserveAfterUnlock(page)).toBe('33.00');
  });

  test('a passphrase change in progress when the lock comes: it finishes, then only the new passphrase opens Clarity', async ({ page }) => {
    await unlockedVault(page);
    await toSettings(page);
    await section(page, 'Security');
    await page.getByRole('button', { name: 'Change', exact: true }).click();
    const dlg = page.getByRole('dialog', { name: 'Change passphrase' });
    await dlg.getByLabel('Current passphrase').fill(PASS);
    await dlg.getByLabel('Passphrase', { exact: true }).fill(NEW);
    await dlg.getByLabel('Confirm passphrase').fill(NEW);
    await hold(page);
    await dlg.getByRole('button', { name: 'Change passphrase' }).click();
    await held(page); // re-wrapping the key
    await minutesLater(page, 16);
    await visibility(page, 'visible');
    await expectWaiting(page);
    await release(page);
    await lockScreen(page);
    expect(await t<boolean>(page, 'zeroKey')).toBe(false); // the new key slot wraps the real key, not a cleared one
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await unlock(page, NEW);
  });

  test('a save that fails while the lock waits: nothing is changed, and Clarity still locks', async ({ page }) => {
    await unlockedVault(page);
    await toSettings(page);
    await setFail(page, true);
    await heldSave(page, '999');
    await page.getByRole('button', { name: 'Lock' }).click();
    await expectWaiting(page);
    await release(page);
    await lockScreen(page);
    await setFail(page, false);
    await unlock(page);
    expect(await reserveAfterUnlock(page)).toBe('0.00');
  });

  test('two tabs: each locks its own copy; a lock in one never waits for, or interrupts, a save in the other', async ({ page, context }) => {
    await unlockedVault(page);
    const other = await context.newPage();
    await other.clock.setFixedTime(TODAY);
    await other.goto('/');
    await unlock(other);
    await toSettings(page);
    await heldSave(page, '44'); // tab 1: a save in progress
    await other.getByRole('button', { name: 'Lock' }).click();
    await lockScreen(other); // tab 2 had nothing running: locked at once
    await expect(page.getByLabel('Minimum cash reserve')).toBeVisible(); // tab 1 untouched
    await release(page);
    await page.getByRole('button', { name: 'Lock' }).click(); // tab 1 locks after its save
    await lockScreen(page);
    await unlock(other); // tab 2 reads the saved change from storage
    expect(await reserveAfterUnlock(other)).toBe('44.00');
  });
});
