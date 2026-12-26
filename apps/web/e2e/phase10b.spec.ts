import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { MemoryAdapter, WorkspaceStore, type Op } from '@clarity/data';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import type { TableName } from '@clarity/shared';
import { buildMixedCurrencyWorkspace, MIXED_NOW, MIXED_PASSPHRASE } from '../../../packages/data/test/fixtures/mixed-currency';
import { fresh, PASS, openDetails, SETTINGS, startOver } from './helpers';

/**
 * Phase 10B in Chromium (production build): Home's hierarchy and the navigation structure. Presentation only: every
 * figure is the engine's own; these tests check where and how large figures appear, not how they are calculated.
 * Sample data (Fri, Nov 13, 2026): Safe to Spend $2,421.42 through Dec 31; month-end $4,071.42 on Nov 30.
 * Phase 11B (Budget First): the Home layout tests follow the owner-approved order; the old Phase 10B/10H layout is gone.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width = 1440, scheme: 'light' | 'dark' = 'light', height = 900) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
  await page.setViewportSize({ width, height });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
  await settled(page);
}
/** Entrance animations finished (they move sections by a few px for one frame even with reduced motion). */
const settled = (page: Page) => page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined)))).then(() => undefined);
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const fontPx = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test.describe('Home hierarchy', () => {
  // Phase 23 (owner: direction A): Safe to Spend · Next up · Budgets · Your bank should show (with Balance details)
  test('one headline: Safe to Spend is the only figure at hero size; the budget total is its section title, 18 px; account figures 17 px', async ({ page }) => {
    await sample(page);
    await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
    // every money figure on Home, by size: exactly one at 44 px or more
    const big = await page.locator('.home11 .money').evaluateAll((els) => [...new Set(els.filter((e) => parseFloat(getComputedStyle(e).fontSize) >= 44).map((e) => e.textContent))]); // the hero nests two .money elements
    expect(big).toEqual(['$2,421.42']);
    expect(await fontPx(page, '[data-testid="home-budget-left"]')).toBe(18);
    for (const id of ['month-end', 'lowest', 'available-cash']) expect(await fontPx(page, `[data-testid="${id}"]`), id).toBe(17);
    // nothing in the checklist is as large as the account figures
    const supporting = await page.locator('.upcoming-card .money').evaluateAll((els) => Math.max(...els.map((e) => parseFloat(getComputedStyle(e).fontSize))));
    expect(supporting).toBeLessThanOrEqual(17);
  });

  test('the qualifications stay: Safe to Spend’s period and what is not included beside it; month-end and next income where they now live', async ({ page }) => {
    await sample(page);
    await expect(page.getByTestId('sts-caption')).toContainText('through Dec 31');
    await expect(page.getByTestId('sts-next')).toContainText('not included');
    await expect(page.getByTestId('why-sts')).toBeVisible();
    await openDetails(page);
    await expect(page.getByTestId('month-end')).toHaveText('$4,071.42');
    await expect(page.getByTestId('month-end-delta')).toHaveText('$1,200.19 more than you have today, by Nov 30.');
    for (const label of ['Projected month-end balance', 'Lowest balance this month', 'Current recorded balance']) {
      await expect(page.getByRole('button', { name: `Why this number? ${label}` })).toBeVisible();
    }
    await expect(page.locator('.upcoming-note')).toHaveText('Select an item to mark it paid or record it. Nothing here is recorded until you do. Estimated amounts (≈) may change.');
    await expect(page.getByTestId('upcoming-later-toggle')).toContainText('Later · also counted in Safe to Spend · through Dec 31');
    // the next income moved to Planning with the cash chart (unchanged)
    await expect(page.getByTestId('next-income')).toHaveCount(0);
    await go(page, '/planning');
    await expect(page.getByTestId('cash-outlook').getByTestId('next-income')).toContainText('Paycheck · Thu, Nov 19');
    await expect(page.getByTestId('next-income')).toContainText('+$1,860.00');
  });

  test('desktop (1100 px and wider): Safe to Spend across the page, then three columns side by side: Next up, Budgets, Your bank should show', async ({ page }) => {
    for (const w of [1100, 1440]) {
      await sample(page, w);
      const [sts, up, bud, bank] = [await box(page, '[data-testid="sts-group"]'), await box(page, '.upcoming-card'), await box(page, '[data-testid="home-budget"]'), await box(page, '[data-testid="bank-today"]')];
      expect(Math.round(up.y - (sts.y + sts.height)), `${w}`).toBe(30);
      for (const c of [bud, bank]) expect(Math.abs(c.y - up.y)).toBeLessThan(1); // one row
      expect(Math.abs(up.x - sts.x)).toBeLessThan(1);
      expect(Math.round(bud.x - (up.x + up.width))).toBe(40);
      expect(Math.round(bank.x - (bud.x + bud.width))).toBe(40);
      expect(Math.abs(bud.width - bank.width)).toBeLessThan(1);
      expect(up.width / bud.width).toBeCloseTo(1.15, 2); // Next up is a little wider
      expect(Math.abs(bank.x + bank.width - (sts.x + sts.width))).toBeLessThan(1); // the row ends where the card does
      expect(await noSideways(page)).toBeLessThanOrEqual(0);
    }
  });

  test('phones and tablets (under 1100 px): one column, Safe to Spend → Next up → Budgets → Your bank should show; separate groups', async ({ page }) => {
    for (const w of [375, 390, 430, 768, 1024, 1099]) {
      await sample(page, w, 'light', 844);
      const bs = [];
      for (const sel of ['[data-testid="sts-group"]', '.upcoming-card', '[data-testid="home-budget"]', '[data-testid="bank-today"]']) bs.push(await box(page, sel));
      for (let i = 1; i < bs.length; i++) {
        expect(bs[i]!.y, `${w} #${i}`).toBeGreaterThan(bs[i - 1]!.y);
        expect(bs[i]!.y - (bs[i - 1]!.y + bs[i - 1]!.height), `${w} gap #${i}`).toBeGreaterThan(20); // not joined
        expect(Math.abs(bs[i]!.x - bs[0]!.x)).toBeLessThan(1);
      }
      expect(await noSideways(page)).toBeLessThanOrEqual(0);
    }
  });

  test('phone first screen: the label, the whole Safe to Spend figure and its period are visible above the tab bar', async ({ page }) => {
    await sample(page, 375, 'light', 667); // a small phone
    const tabTop = (await box(page, '.tabbar')).y;
    for (const sel of ['#h-sts', '[data-testid="safe-to-spend"]', '[data-testid="sts-caption"]']) {
      const b = await box(page, sel);
      expect(b.y + b.height).toBeLessThanOrEqual(tabTop);
    }
  });

  test('accounts: what each bank account should show, then the card as owed; the recorded balance they add up to is in the details', async ({ page }) => {
    await sample(page, 390, 'light', 844);
    const rows = page.getByTestId('bank-today').getByRole('listitem');
    await expect(rows).toHaveText([/^Everyday Checking\s*\$2,871\.23$/, /^Savings\s*\$5,200\.00$/, /^Visa Card\s*\$253\.41 owed$/]);
    await expect(page.getByTestId('available-cash')).toBeHidden();
    await openDetails(page);
    await expect(page.getByTestId('available-cash')).toHaveText('$2,871.23'); // the one spendable account
    await expect(page.locator('[data-testid="recorded-balance"] .h11-fs')).toHaveText('Across spendable accounts · $253.41 owed on cards');
    const [last, total] = [(await rows.last().boundingBox())!, await box(page, '[data-testid="recorded-balance"]')];
    expect(total.y).toBeGreaterThan(last.y + last.height - 1);
  });
});

async function mixedBackup(): Promise<string> {
  const data = buildMixedCurrencyWorkspace();
  const { store } = await WorkspaceStore.create(new MemoryAdapter('mixed'), createWebCryptoProvider(globalThis.crypto), MIXED_PASSPHRASE, { withRecoveryKey: false, now: MIXED_NOW });
  const tables: TableName[] = ['accounts', 'categories', 'transactions', 'recurring', 'exceptions', 'importBatches', 'mappingProfiles', 'insightStates'];
  const ops: Op[] = [{ t: 'put', table: 'settings', value: data.settings }];
  for (const t of tables) for (const value of data[t] as never[]) ops.push({ t: 'put', table: t, value } as Op);
  await store.apply(ops, { now: MIXED_NOW });
  const file = join(mkdtempSync(join(tmpdir(), 'clarity-10b-')), 'mixed.claritybackup');
  writeFileSync(file, await store.exportBackup('test', MIXED_NOW));
  return file;
}

test.describe('Home states', () => {
  test('several currencies: Accounts says which accounts are left out; no total mixes currencies', async ({ page }) => {
    const file = await mixedBackup();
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
    await go(page, '/');
    await expect(page.getByTestId('home-currency-note')).toContainText('Some accounts are not included. Accounts in a currency other than USD are left out of totals.');
    // every amount in Accounts is in the base currency (USD); euro balances are never added in
    // (a euro account's own balance is in the bank list, in euros)
    for (const t of await page.locator('.bal-details .money').allTextContents()) expect(t).not.toContain('€');
    await expect(page.getByTestId('bank-today').getByRole('listitem').filter({ hasText: 'EUR Girokonto' })).toContainText('€');
    await expect(page.getByTestId('bank-today').getByRole('listitem').filter({ hasText: 'EUR Girokonto' })).not.toContainText('$');
    expect(await noSideways(page)).toBeLessThanOrEqual(0);
  });

  test('a shortfall: Safe to Spend reads "Short by"; the forecast shows the negative low; nothing overflows on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await fresh(page); // Thu, Sep 3, 2026
    await page.getByRole('button', { name: 'Get started' }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.getByLabel('Confirm passphrase').fill(PASS);
    await page.getByRole('button', { name: 'Continue' }).click();
    const key = (await page.getByTestId('recovery-key').textContent())!;
    await page.getByLabel(/type the last group/).fill(key.split('-').pop()!);
    await page.getByRole('button', { name: "I've saved it" }).click();
    await page.getByLabel('Current checking balance').fill('1200');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Next payday').fill('2026-09-12');
    await page.getByLabel('Usual paycheck amount (optional)').fill('1800');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByLabel('Name').fill('Rent');
    await page.getByLabel('Amount').fill('1400');
    await page.getByLabel('Due date').fill('2026-09-05'); // before payday: $1,200.00 − $1,400.00 = −$200.00 on Sep 5
    await page.getByRole('button', { name: 'See my overview' }).click();
    await page.getByTestId('go-dashboard').click();
    await expect(page.getByTestId('safe-to-spend')).toContainText('Short by');
    await expect(page.locator('.home11')).toContainText('−$200.00');
    await expect(page.locator('.home11 .neg').first()).toBeVisible();
    expect(await noSideways(page)).toBeLessThanOrEqual(0);
    // empty recent activity: a clear next step, not a blank card
    await expect(page.getByText('Nothing recorded yet. Add a purchase or import a statement.')).toBeVisible();
  });
});

test.describe('navigation', () => {
  // Phase 10G (owner): tabs in a capsule with Add beside it; More moved to the top bar. Labels ≥ 13 px from 370 px. Phase 11A (owner): Reports is the fifth tab.
  test('phones: Home, Transactions, Budget, Planning, Reports; every slot a 44 px target; every name shown, 12 px, from 370 px; Add and More in the top bar', async ({ page }) => {
    for (const w of [370, 375, 390, 430]) {
      await sample(page, w, 'light', 844);
      const bar = page.getByRole('navigation', { name: 'Main (compact)' });
      const slots = bar.locator('.tabbar .tab'); // Phase 10I: the bar also holds the decorative lens
      const names = await slots.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      expect(names).toEqual(['Home', 'Transactions', 'Budget', 'Planning', 'Reports']);
      await expect(page.getByRole('button', { name: 'More', exact: true })).toBeVisible(); // in the top bar
      const add = (await page.locator('.appbar').getByRole('button', { name: 'Add Transaction' }).boundingBox())!; // Phase 23: Add too
      expect([Math.round(add.width), Math.round(add.height)]).toEqual([44, 44]);
      for (const b of await slots.all()) { const r = (await b.boundingBox())!; expect(r.width).toBeGreaterThanOrEqual(44); expect(r.height).toBeGreaterThanOrEqual(44); }
      // Phase 18c (owner: "I want the name to always appear, on all of them"; was 17b's current-name-only): every tab shows its whole name,
      // 12 px (owner: "maybe make the font smaller", so names fit inside the lens; the rest of the app keeps 13 px)
      const shown = bar.locator('.tab .tab-label');
      await expect(shown).toHaveText(['Home', 'Transactions', 'Budget', 'Planning', 'Reports']);
      for (const l of await shown.all()) await expect(l).toBeVisible();
      expect(await shown.evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize) === 12 && e.getBoundingClientRect().width > 1))).toEqual([true, true, true, true, true]);
      const b = (await bar.boundingBox())!;
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
    }
  });

  test('narrow phones (320 px): every tab, More and Add within reach; nothing clipped', async ({ page }) => {
    await sample(page, 320, 'light', 700);
    const bar = page.getByRole('navigation', { name: 'Main (compact)' });
    for (const name of ['Home', 'Transactions', 'Budget', 'Planning', 'Reports']) await expect(bar.getByRole('link', { name })).toBeVisible();
    await expect(page.locator('.appbar').getByRole('button', { name: 'Add Transaction' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'More', exact: true })).toBeVisible(); // Phase 10G: in the top bar
    const b = (await bar.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(320);
    await bar.getByRole('link', { name: 'Budget' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
  });

  test('More (phones): Insights, Ask, Capture, Import, then Settings and Privacy; Budget and Reports are tabs, not in More (Phase 11A)', async ({ page }) => {
    await sample(page, 390, 'light', 844);
    const bar = page.getByRole('navigation', { name: 'Main (compact)' });
    const more = page.getByRole('button', { name: 'More', exact: true }); // Phase 10G: in the top bar
    await more.click();
    const sheet = page.getByRole('dialog', { name: 'More' });
    await expect(sheet.getByRole('link')).toHaveText([/^Net worth/, 'Insights', 'Ask Clarity', 'Clarity Capture', 'Import Statement', 'Settings', 'Privacy Center']); // Phase 19a: Net worth first (with its total, Phase 46)
    await sheet.getByRole('link', { name: 'Insights' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Insights' })).toBeVisible();
    await expect(more).toHaveAttribute('aria-current', 'page');
    await bar.getByRole('link', { name: 'Budget' }).click();
    await expect(bar.getByRole('link', { name: 'Budget' })).toHaveAttribute('aria-current', 'page');
    await expect(more).not.toHaveAttribute('aria-current', 'page');
  });

  test('desktop: Add first; five main destinations; a labelled Tools group; Settings at the foot; keyboard order follows', async ({ page }) => {
    await sample(page, 1440);
    const nav = page.getByRole('navigation', { name: 'Main' });
    await expect(nav.locator('.nav-main').getByRole('link')).toHaveText([/Home/, /Transactions/, /Budget/, /Planning/, /Reports/]);
    const tools = nav.getByRole('group', { name: 'Tools' });
    await expect(tools.getByRole('link')).toHaveText([/Net worth/, /Insights/, /Ask Clarity/, /Clarity Capture/, /Import Statement/]); // Phase 19a
    await expect(nav.locator('.sidebar-foot').getByRole('link').first()).toHaveText(/Settings/);
    const [add, home] = [await box(page, '.sidebar-add'), await box(page, '.nav-main .nav-item')];
    expect(add.y).toBeLessThan(home.y);
    // Tab order through the sidebar matches what is seen
    await page.locator('.sidebar-add').focus();
    const order: string[] = [];
    for (let i = 0; i < 12; i++) { order.push((await page.evaluate(() => (document.activeElement as HTMLElement).innerText.replace(/\s+[NC1-6]$/, '').trim()))); await page.keyboard.press('Tab'); }
    expect(order).toEqual(['Add Transaction', 'Home', 'Transactions', 'Budget', 'Planning', 'Reports', 'Net worth', 'Insights', 'Ask Clarity', 'Clarity Capture', 'Import Statement', 'Settings']);
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe('none'); // a visible focus ring
  });

  test('routes and history unchanged: back and forward move between pages; deep links open directly', async ({ page }) => {
    await sample(page, 390, 'light', 844);
    const bar = page.getByRole('navigation', { name: 'Main (compact)' });
    await bar.getByRole('link', { name: 'Transactions' }).click();
    await bar.getByRole('link', { name: 'Budget' }).click();
    await bar.getByRole('link', { name: 'Planning' }).click();
    await expect(page).toHaveURL(/\/planning$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/budget$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { level: 1, name: 'Transactions' })).toBeVisible();
    await page.goForward();
    await expect(page.getByRole('heading', { level: 1, name: 'Budget' })).toBeVisible();
    for (const [path, h1] of [['/reports', 'Reports'], ['/insights', 'Insights'], ['/import', 'Import Statement'], ['/settings', 'Settings']] as const) {
      await go(page, path);
      await expect(page.getByRole('heading', { level: 1, name: h1 })).toBeVisible();
    }
  });

  // Phase 10F: the current page is marked in the sidebar; Phase 17: the marker is one highlight (.nav-thumb) that slides
  // to the current item; with reduced motion it jumps there at once
  test('selection motion: the current page fills in (140 ms); with reduced motion it is instant', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
    await page.setViewportSize({ width: 1440, height: 900 });
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).click();
    const marker = () => page.locator('.nav-main .nav-item[aria-current="page"]').evaluate((e) => ({ t: getComputedStyle(e).transitionDuration.split(',')[0]!.trim(), s: getComputedStyle(e).backgroundColor }));
    const thumb = page.locator('.nav-main .nav-thumb');
    // the thumb covers the current item (within 1 px) once settled
    const aligned = () => page.evaluate(() => {
      const t = document.querySelector('.nav-main .nav-thumb')!.getBoundingClientRect();
      const i = document.querySelector('.nav-main .nav-item[aria-current="page"]')!.getBoundingClientRect();
      return Math.abs(t.top - i.top) <= 1 && Math.abs(t.height - i.height) <= 1;
    });
    expect((await marker()).t).toBe('0.14s');
    expect((await marker()).s).toBe('rgba(0, 0, 0, 0)'); // the item itself paints nothing: the thumb is the marker
    // a 10 % tint of Daybreak's accent #3F2A86: channels 63/255, 42/255, 134/255 (= 0.247059, 0.164706, 0.525490), alpha 0.1; compared to 5 decimals
    // because Chromium's color-mix() rounds the last digit differently between builds
    await expect.poll(() => thumb.evaluate((e) => getComputedStyle(e).backgroundColor)).toMatch(/^color\(srgb /);
    const tint = (await thumb.evaluate((e) => getComputedStyle(e).backgroundColor)).match(/[\d.]+/g)!.map(Number);
    expect(tint.map((v) => v.toFixed(5))).toEqual([63 / 255, 42 / 255, 134 / 255, 0.1].map((v) => v.toFixed(5)));
    await expect.poll(aligned).toBe(true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect((await marker()).t).toBe('0.001s');
    // no slide: sampled every frame from the click on, the thumb is only ever on Home (before React commits the new
    // route) or on Budget, never in between, and it is on Budget within 3 frames of the route changing (Phase 20a: the
    // old "two frames after click" check also counted the route commit and failed about 1 run in 3 on a busy machine)
    const from = await thumb.evaluate((e) => Math.round(e.getBoundingClientRect().top));
    const to = await page.locator('.nav-main .nav-item', { hasText: 'Budget' }).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    expect(Math.abs(to - from)).toBeGreaterThan(20);
    const sampling = page.evaluate(() => new Promise<{ tops: number[]; afterRoute: number }>((res) => {
      const tops: number[] = []; let afterRoute = -1;
      const f = () => {
        tops.push(Math.round(document.querySelector('.nav-main .nav-thumb')!.getBoundingClientRect().top));
        const onBudget = document.querySelector('.nav-main .nav-item[aria-current="page"]')?.textContent?.includes('Budget');
        if (onBudget) afterRoute++;
        if (afterRoute >= 3 || tops.length > 60) res({ tops, afterRoute }); else requestAnimationFrame(f);
      };
      f();
    }));
    await page.locator('.nav-main').getByRole('link', { name: 'Budget' }).click();
    const { tops, afterRoute } = await sampling;
    expect(afterRoute).toBe(3); // the route did change
    for (const t of tops) expect(Math.min(Math.abs(t - from), Math.abs(t - to))).toBeLessThanOrEqual(1);
    expect(Math.abs(tops.at(-1)! - to)).toBeLessThanOrEqual(1); // on Budget by the 3rd frame after the route change
    expect(await aligned()).toBe(true);
  });

  test('both themes, every main destination: no sideways scroll at 375–1440 px', async ({ page }) => {
    test.setTimeout(180_000);
    for (const scheme of ['light', 'dark'] as const) {
      await sample(page, 1440, scheme);
      for (const w of [375, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width: w, height: 900 });
        for (const path of ['/', '/transactions', '/budget', '/planning', '/reports', '/insights', '/ask', '/capture', '/import', ...SETTINGS]) {
          await go(page, path);
          await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
          expect(await noSideways(page), `${scheme} ${w}px ${path}`).toBeLessThanOrEqual(0);
        }
      }
    }
  });
});
