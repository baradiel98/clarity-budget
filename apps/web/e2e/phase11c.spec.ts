import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, PASS, TODAY, tabLabelContrast, toDashboard, openFullForm, startOver } from './helpers';

/** Phase 11C. Automated Chromium only: nothing here says anything about Safari or a real phone. */
const go = (p: Page, path: string) => p.evaluate((to) => { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
const sts = (p: Page) => p.getByTestId('safe-to-spend');
const PHONE = { width: 390, height: 740 };
async function start(page: Page) { await fresh(page); await onboard(page); await toDashboard(page); await expect(sts(page)).toHaveText('$1,200.00'); }
async function unlock(p: Page) {
  await p.getByLabel('Passphrase', { exact: true }).fill(PASS);
  await p.getByRole('button', { name: 'Unlock', exact: true }).click();
}

test.describe('1. after unlocking, the page is on screen at once', () => {
  /*
   * The cause of the "two seconds blank" seen in Phase 11B: Playwright's clock.setFixedTime also moves performance.now()
   * away from the browser's animation clock, by the time since the browser context's clock was first set, and Motion
   * started the page's fade at that later moment. Without the fake clock the page was fully visible about 0.25 s after
   * unlocking. The page must not depend on the two clocks agreeing, so here they differ by five seconds.
   */
  test('also when the page’s clock runs ahead of the animation clock', async ({ page, context }) => {
    await start(page);
    const p = await context.newPage();
    await p.addInitScript(() => { const real = performance.now.bind(performance); performance.now = () => real() + 5000; });
    await p.clock.setFixedTime(TODAY);
    await p.goto('/');
    await unlock(p);
    await expect(sts(p)).toHaveText('$1,200.00');
    await expect.poll(() => p.locator('.main-inner').evaluate((e) => getComputedStyle(e).opacity), { timeout: 1500 }).toBe('1');
  });

  test('every frame from Unlock on shows the lock screen or the loaded page, and never another figure', async ({ page }) => {
    await start(page);
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await page.getByLabel('Passphrase', { exact: true }).fill(PASS);
    await page.evaluate(() => {
      const seen = new Set<string>();
      (window as unknown as { __seen: Set<string> }).__seen = seen;
      const frame = () => {
        const figure = document.querySelector('[data-testid="safe-to-spend"]');
        const unlocking = document.querySelector('#root [type="submit"][aria-busy="true"], #root [type="submit"]:disabled');
        const locked = [...document.querySelectorAll('h1')].some((h) => h.textContent === 'Unlock Clarity');
        seen.add(figure ? `page ${figure.textContent}` : locked ? (unlocking ? 'lock screen, unlocking' : 'lock screen') : `nothing: ${document.getElementById('root')!.textContent!.slice(0, 80)}`);
        requestAnimationFrame(frame);
      };
      frame();
    });
    await page.getByRole('button', { name: 'Unlock', exact: true }).click();
    await expect(sts(page)).toBeVisible();
    await page.waitForTimeout(300);
    const seen = await page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);
    expect(seen.filter((s) => !s.startsWith('lock screen'))).toEqual(['page $1,200.00']);
  });

  test('storage that can’t be read while unlocking: a message on the lock screen, no figures, and trying again works', async ({ page }) => {
    await page.addInitScript(() => {
      const real = IDBObjectStore.prototype.getAll;
      IDBObjectStore.prototype.getAll = function (this: IDBObjectStore, ...a: Parameters<typeof real>) {
        if ((window as unknown as { __failReads?: boolean }).__failReads) throw new DOMException('simulated', 'UnknownError');
        return real.apply(this, a);
      };
    });
    await start(page);
    await page.getByRole('button', { name: 'Lock', exact: true }).click();
    await page.evaluate(() => { (window as unknown as { __failReads?: boolean }).__failReads = true; });
    await unlock(page);
    await expect(page.locator('[role="alert"]').first()).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Unlock Clarity' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText('$');
    await page.evaluate(() => { (window as unknown as { __failReads?: boolean }).__failReads = false; });
    await unlock(page);
    await expect(sts(page)).toHaveText('$1,200.00');
  });
});

test.describe('3. tab names keep 4.5:1 on the Clear bar, measured on the screen', () => {
  async function sample(page: Page, dark: boolean) {
    await page.setViewportSize(PHONE);
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: dark ? 'dark' : 'light' });
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).click();
    await expect(sts(page)).toBeVisible();
    await go(page, '/settings#preferences');
  }
  for (const mode of ['light', 'dark', 'OLED'] as const) {
    test(`${mode}: all six colours, over the page, a card, the accent, text, white and black`, async ({ page }) => {
      test.setTimeout(60_000);
      await sample(page, mode !== 'light');
      await page.getByRole('group', { name: 'Bar style' }).getByRole('button', { name: 'Clear' }).click();
      if (mode === 'OLED') await page.getByRole('group', { name: 'Dark style' }).getByRole('button', { name: 'OLED' }).click();
      const looks = page.locator('.looks > button');
      await expect(looks).toHaveCount(6);
      for (let i = 0; i < 6; i++) {
        await go(page, '/settings#preferences');
        const look = (await looks.nth(i).textContent())!;
        await looks.nth(i).click();
        await go(page, '/');
        const all = await tabLabelContrast(page);
        expect(all).toHaveLength(30); // 5 names × 6 backdrops
        const low = all.reduce((a, b) => (b.ratio < a.ratio ? b : a));
        console.log(`contrast | ${mode} | ${look} | lowest ${low.ratio}:1 (${low.name}${low.current ? ', current' : ''}, over ${low.over})`);
        expect(all.filter((x) => x.ratio < 4.5), look).toEqual([]);
      }
    });
  }
  test('the measure sees what is really behind the names: without the bar’s tint, blur and drawn rim it finds the bad pairs', async ({ page }) => {
    await sample(page, false);
    await go(page, '/');
    await page.locator('.tabbar').evaluate((e: HTMLElement) => { for (const [k, v] of [['background-color', 'transparent'], ['backdrop-filter', 'none'], ['transition', 'none']]) e.style.setProperty(k!, v!, 'important'); e.querySelector<HTMLElement>('.glass-bar')?.style.setProperty('display', 'none', 'important'); });
    const other = (await tabLabelContrast(page)).filter((x) => !x.current);
    // by hand: ink #1C1930 on itself is 1:1, on white 17.1:1
    for (const x of other.filter((o) => o.over === '--c-text')) expect(x.ratio).toBeLessThan(1.05);
    for (const x of other.filter((o) => o.over === 'white')) { expect(x.ratio).toBeGreaterThan(16.9); expect(x.ratio).toBeLessThan(17.3); }
  });
});

test.describe('4. the out-of-date message has its own room on phones', () => {
  /** Two tabs on phone screens; B is left to fill something in. */
  async function two(page: Page, width = 390) {
    await start(page);
    const b = await page.context().newPage();
    await b.setViewportSize({ width, height: PHONE.height });
    await b.emulateMedia({ reducedMotion: 'reduce' });
    await b.clock.setFixedTime(TODAY);
    await b.goto('/');
    await unlock(b);
    await expect(sts(b)).toBeVisible();
    return b;
  }
  /** Names of controls the message lies over (what is scrolled out of its container does not count). */
  const covered = (b: Page) => b.evaluate(() => {
    const note = document.querySelector('[data-testid="behind-banner"]')!;
    const n = note.getBoundingClientRect();
    const scope = document.querySelector('[role="dialog"]') ?? document;
    return [...scope.querySelectorAll<HTMLElement>('input, select, textarea, button, a, label, h1, h2')].filter((e) => !note.contains(e) && !e.contains(note)).filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.left < n.right - 1 && r.right > n.left + 1 && r.top < n.bottom - 1 && r.bottom > n.top + 1;
    }).map((e) => e.getAttribute('aria-label') ?? e.textContent ?? e.tagName);
  });

  for (const width of [390, 320]) {
    test(`in an open form (${width} px): it covers nothing, the typing and the cursor stay, and the outdated save is refused`, async ({ page }) => {
      const b = await two(page, width);
      await openFullForm(b, () => b.getByRole('button', { name: 'Add Transaction' }).last().click());
      await b.getByTestId('merchant').fill('Half typed');
      await b.getByTestId('amount').fill('77.77');
      await addExpense(page, '45.10', 'Corner Shop');
      const note = b.getByRole('dialog').getByTestId('behind-banner'); // inside the dialog, so also inside its focus order
      await expect(note).toContainText('out of date');
      expect(await covered(b)).toEqual([]);
      const r = (await note.boundingBox())!;
      expect(r.x).toBeGreaterThanOrEqual(0);
      expect(r.x + r.width).toBeLessThanOrEqual(width);
      expect(r.height).toBeLessThanOrEqual(width === 390 ? 100 : 120);
      await expect(b.getByTestId('amount')).toHaveValue('77.77');
      await expect(b.getByTestId('merchant')).toHaveValue('Half typed');
      await expect(b.getByTestId('amount')).toBeFocused();
      await b.getByTestId('save-tx').click();
      await expect(b.getByTestId('form-error')).toContainText('this change was not saved');
      await expect(sts(page)).toHaveText('$1,154.90');
    });
  }

  test('on a page: a field scrolled up to the top is moved clear of it, and Show latest is a full-size button', async ({ page }) => {
    const b = await two(page);
    await go(b, '/settings#preferences');
    const field = b.getByLabel('Minimum cash reserve');
    await field.fill('99');
    await field.evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 70)); // right under the top buttons
    await addExpense(page, '45.10', 'Corner Shop');
    const note = b.getByTestId('behind-banner');
    await expect(note).toBeVisible();
    const n = (await note.boundingBox())!, f = (await field.boundingBox())!;
    expect(n.y).toBeGreaterThanOrEqual(0);
    expect(f.y).toBeGreaterThanOrEqual(n.y + n.height);
    for (const sel of ['.appbar-menu', '.appbar-pill', '.appbar-add', '.tabbar']) {
      const c = (await b.locator(sel).boundingBox())!;
      expect(c.y + c.height <= n.y || c.y >= n.y + n.height, sel).toBe(true);
    }
    await expect(field).toHaveValue('99');
    await expect(field).toBeFocused();
    expect((await note.getByRole('button', { name: 'Show latest' }).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  });
});

test.describe('5. CSV: only what the browser tells', () => {
  async function dialog(page: Page) {
    await start(page);
    await addExpense(page, '45.10', 'Corner Shop');
    await go(page, '/settings#backup');
    await page.getByRole('button', { name: /Export CSV/ }).click();
    return page.getByRole('dialog', { name: 'Export unencrypted CSV' });
  }
  const confirm = 'I understand, export';

  test('a started download is called that, not saved; the file is the same as before', async ({ page }) => {
    const d = await dialog(page);
    const [file] = await Promise.all([page.waitForEvent('download'), d.getByRole('button', { name: confirm }).click()]);
    expect(file.suggestedFilename()).toBe('clarity-transactions-2026-09-03.csv');
    expect(readFileSync(await file.path(), 'utf8')).toMatch(/Corner Shop.*-?45\.10/);
    await expect(page.getByText('Your browser was asked to download clarity-transactions-2026-09-03.csv. Check that you have it.')).toBeVisible();
    await expect(page.getByText(/saved to/i)).toHaveCount(0);
  });

  test('a browser that can’t download, and a download that can’t start: a message in the dialog, no claim', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __fail?: boolean };
      const real = URL.createObjectURL.bind(URL);
      URL.createObjectURL = (o: Blob) => { if (w.__fail) throw new Error('simulated'); return real(o); };
    });
    const d = await dialog(page);
    await page.evaluate(() => { (window as unknown as { __fail?: boolean }).__fail = true; });
    await d.getByRole('button', { name: confirm }).click();
    await expect(d.getByTestId('csv-problem')).toHaveText('The download couldn’t start. Try again.');
    await page.evaluate(() => { delete (HTMLAnchorElement.prototype as { download?: string }).download; });
    await d.getByRole('button', { name: confirm }).click();
    await expect(d.getByTestId('csv-problem')).toHaveText('This browser can’t download files from Clarity.');
    await expect(page.getByText(/was asked to download/)).toHaveCount(0);
  });
});
