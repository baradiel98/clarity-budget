import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from './test';
import { openPlanning, SETTINGS, startOver } from './helpers';
import { MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import type { TableName } from '@clarity/shared';
import { buildMixedCurrencyWorkspace, MIXED_NOW, MIXED_PASSPHRASE } from '../../../packages/data/test/fixtures/mixed-currency';

/**
 * Phase 9P in Chromium (production build).
 * L1: Home's recent transactions show each transaction's own account currency (USD base + EUR accounts; the same
 * fixture and hand-written values as packages/data/test/home-recent-currency.test.ts).
 * M3: a WCAG 2.2 target-size check (SC 2.5.8, 24×24 CSS px). It measures each control's EFFECTIVE clickable area (the
 * element, grown by a positioned ::after/::before hit area or a wrapping <label>) and accepts an undersized one only
 * under an exception it can verify: spacing (a 24 px circle centred on it overlaps no other target and no other
 * undersized target's circle) or inline (inside a line of text). Automated: it does not prove full WCAG conformance.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);

async function mixedBackup(): Promise<string> {
  const data = buildMixedCurrencyWorkspace();
  const { store } = await WorkspaceStore.create(new MemoryAdapter('mixed'), createWebCryptoProvider(globalThis.crypto), MIXED_PASSPHRASE, { withRecoveryKey: false, now: MIXED_NOW });
  const tables: TableName[] = ['accounts', 'categories', 'transactions', 'recurring', 'exceptions', 'importBatches', 'mappingProfiles', 'insightStates'];
  const ops: Op[] = [{ t: 'put', table: 'settings', value: data.settings }];
  for (const t of tables) for (const value of data[t] as never[]) ops.push({ t: 'put', table: t, value } as Op);
  await store.apply(ops, { now: MIXED_NOW });
  const file = join(mkdtempSync(join(tmpdir(), 'clarity-9p-')), 'mixed.claritybackup');
  writeFileSync(file, await store.exportBackup('test', MIXED_NOW));
  return file;
}

test.describe('L1: Home recent transactions in the account currency', () => {
  for (const width of [390, 1440]) {
    test(`mixed USD/EUR list at ${width}px: each row in its own account currency, amounts unchanged`, async ({ page }) => {
      const file = await mixedBackup();
      await page.clock.setFixedTime(new Date('2026-11-19T10:00:00'));
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width, height: 1000 });
      await page.goto('/');
      await page.getByRole('button', { name: 'Restore a backup' }).click();
      const chooser = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Choose backup file' }).click();
      await (await chooser).setFiles(file);
      await page.getByLabel('Passphrase used when the backup was made').fill(MIXED_PASSPHRASE);
      await page.getByRole('button', { name: 'Restore' }).click();
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
      // Phase 23: recent transactions are on Transactions; every row of the fixture is seen there
      await go(page, '/transactions');
      const wide = await page.evaluate(() => innerWidth >= 768);
      const rows = wide ? page.locator('table.data tbody tr:not(.group)') : page.getByTestId('tx-list').locator('.tx-item');
      const amounts = await rows.evaluateAll((els) => els.map((e) => [...e.querySelectorAll('.money')].pop()!.textContent));
      expect(amounts).toEqual(['−$70.00', '−€25.00', '−$45.00', '−€400.00', '+€400.00', '−$500.00', '+$500.00', '+€50.00', '+$20.00', '−€100.00', '−$90.00', '−€200.00', '−$120.00', '+€3,000.00', '+$2,000.00']);
      for (const [i, name] of ['Market', 'Café', 'Bistro'].entries()) await expect(rows.nth(i)).toContainText(name);
    });
  }
});

const PAGES = ['/', '/transactions', '/planning', '/budget', '/reports', '/insights', '/ask', '/capture', '/what-if', '/import', ...SETTINGS, '/privacy'];

/** Undersized targets on the page that meet neither the spacing nor the inline exception (by effective hit area). */
const failingTargets = (page: Page) => page.evaluate(() => {
  const sel = 'button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=checkbox], [role=switch], [role=radio], summary';
  const els = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => {
    const b = el.getBoundingClientRect();
    return b.width > 0 && b.height > 0 && !el.closest('[inert]') && !(el as HTMLButtonElement).disabled && el.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true });
  });
  const eff = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    let [L, T, R, B] = [r.left, r.top, r.right, r.bottom];
    if (getComputedStyle(el).position !== 'static') {
      for (const ps of ['::after', '::before']) {
        const cs = getComputedStyle(el, ps);
        if (cs.content === 'none' || cs.position !== 'absolute') continue;
        const n = (v: string) => (v.endsWith('px') ? parseFloat(v) : 0);
        L = Math.min(L, r.left + n(cs.left)); T = Math.min(T, r.top + n(cs.top)); R = Math.max(R, r.right - n(cs.right)); B = Math.max(B, r.bottom - n(cs.bottom));
      }
    }
    const lab = el.tagName === 'INPUT' ? el.closest('label') : null;
    if (lab) { const q = lab.getBoundingClientRect(); L = Math.min(L, q.left); T = Math.min(T, q.top); R = Math.max(R, q.right); B = Math.max(B, q.bottom); }
    return { left: L, top: T, right: R, bottom: B, width: R - L, height: B - T };
  };
  const rects = els.map(eff);
  const small = rects.map((r) => r.width < 24 || r.height < 24);
  const centre = (r: { left: number; top: number; width: number; height: number }) => [r.left + r.width / 2, r.top + r.height / 2] as const;
  const circleHitsRect = (c: readonly [number, number], r: { left: number; top: number; right: number; bottom: number }) => {
    const x = Math.max(r.left, Math.min(c[0], r.right));
    const y = Math.max(r.top, Math.min(c[1], r.bottom));
    return (x - c[0]) ** 2 + (y - c[1]) ** 2 < 144 - 0.01;
  };
  const out: string[] = [];
  els.forEach((el, i) => {
    if (!small[i]) return;
    const c = centre(rects[i]!);
    const spaced = els.every((o, j) => {
      if (i === j || el.contains(o) || o.contains(el)) return true;
      if (circleHitsRect(c, rects[j]!)) return false;
      if (small[j]) { const d = centre(rects[j]!); if ((d[0] - c[0]) ** 2 + (d[1] - c[1]) ** 2 < 576 - 0.01) return false; }
      return true;
    });
    const parent = el.parentElement;
    const inline = getComputedStyle(el).display.startsWith('inline') && el.tagName !== 'INPUT' && !!parent && [...parent.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim().length > 2);
    if (!spaced && !inline) out.push(`${el.tagName.toLowerCase()} '${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 40)}' ${Math.round(rects[i]!.width)}x${Math.round(rects[i]!.height)}`);
  });
  return out;
});

test.describe('M3: target size (WCAG 2.2 SC 2.5.8, automated check)', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`no undersized control without a verified exception, at 390/768/1440 px, ${scheme}`, async ({ page }) => {
      test.setTimeout(180_000);
      await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1440, height: 900 });
      await startOver(page);
      await page.goto('/');
      await page.getByRole('button', { name: 'Explore sample data' }).click();
      await expect(page.getByTestId('safe-to-spend')).toBeVisible();
      const failures: string[] = [];
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of PAGES) {
          await go(page, path);
          await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
          for (const open of [false, true]) {
            if (open) await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
            for (const f of await failingTargets(page)) failures.push(`${width}px ${path}${open ? ' (details open)' : ''}: ${f}`);
          }
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (overflow > 1) failures.push(`${width}px ${path}: horizontal overflow ${overflow}px`);
        }
      }
      expect(failures).toEqual([]);
    });
  }

  test('the Low point "Show the N items in date order" disclosure is 24 px tall and still works with the keyboard', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
    await page.setViewportSize({ width: 390, height: 900 });
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).click(); await expect(page.locator('.shell')).toBeVisible();
    await go(page, '/planning');
    await openPlanning(page);
    const summary = page.locator('.insight-why summary').filter({ hasText: /in date order/ });
    await expect(summary).toBeVisible();
    const box = (await summary.boundingBox())!;
    expect(box.height).toBeGreaterThanOrEqual(24);
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('low-point-items')).toBeVisible();
    expect(await summary.evaluate((s) => s.matches(':focus-visible'))).toBe(true);
  });
});
