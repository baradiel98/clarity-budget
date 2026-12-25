import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, toDashboard, toTransactions } from './helpers';

const animNames = (page: Page, selector: string) =>
  page.evaluate((sel) => {
    const el = document.querySelector(sel);
    return el ? el.getAnimations().map((a) => (a as CSSAnimation).animationName) : null;
  }, selector);

test.describe('motion system', () => {
  test('dashboard: page, sections and chart animate; values are exact from the first frame', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    // sections enter one after another
    const delays = await page.evaluate(() => [...document.querySelectorAll('.stagger > *')].map((el) => getComputedStyle(el).animationDelay));
    // Phase 11B: each Home column is a stagger; its first two groups enter one after another
    expect(delays.slice(0, 2)).toEqual(['0s', '0.045s']);
    // Phase 11B: the forecast (now on Planning, Cash over time) draws in from left to right
    await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
    await expect(page.locator('.fc-reveal')).toHaveCount(1);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.fc-reveal')!).animationName)).toBe('reveal-x');
    // navigating plays the page transition
    await page.getByRole('link', { name: /Transactions/ }).first().click();
    expect(await animNames(page, '.main-inner')).toContain('page-in');
    expect(errors).toEqual([]);
  });

  test('a changed number rolls to the new one while its text is already the exact amount (never another value); new rows are highlighted', async ({ page }) => {
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    await expect(page.getByTestId('available-cash')).toHaveText('$1,200.00');
    await page.evaluate(() => {
      const w = window as unknown as { __seen: Set<string>; __rolled?: boolean };
      w.__seen = new Set();
      const el = document.querySelector('[data-testid="available-cash"]')!;
      new MutationObserver(() => { w.__seen.add(el.textContent ?? ''); if (el.querySelector('[data-rolling]')) w.__rolled = true; }).observe(el, { subtree: true, childList: true, characterData: true });
    });
    await addExpense(page, '43.21', 'Trader Joes');
    await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79');
    const seen = await page.evaluate(() => [...(window as unknown as { __seen: Set<string> }).__seen]);
    for (const v of seen) expect(['$1,200.00', '$1,156.79']).toContain(v);
    expect(await page.evaluate(() => (window as unknown as { __rolled?: boolean }).__rolled)).toBe(true); // Phase 57: digit by digit (NumberFlow)
    // the new transaction is highlighted briefly at the top of Transactions (Phase 23: not repeated on Home)
    await toTransactions(page);
    await expect(page.locator('table.data tr.fresh')).toHaveCount(1);
    await expect(page.locator('table.data tr.fresh')).toContainText('Trader Joes');
  });

  test('dialogs leave with a short exit; the segmented control slides', async ({ page }) => {
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    await page.getByRole('button', { name: 'Add Transaction' }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.overlay.closing')).toHaveCount(1);
    await expect(dialog).toHaveCount(0);
    // range control (Phase 11B: on Planning with the chart): the selection indicator moves under the chosen option
    await page.evaluate(() => { history.pushState({}, '', '/planning'); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); });
    const seg = page.getByRole('group', { name: 'Chart range' });
    const target = seg.getByRole('button').nth(1);
    // every frame is noted from before the click on: reading only after it can come too late on a busy computer
    await expect(seg.locator('.seg-thumb')).toBeAttached();
    await seg.evaluate((el) => {
      const seen: number[] = []; (window as unknown as { __thumb: number[] }).__thumb = seen;
      const step = () => { const t = el.querySelector('.seg-thumb'); if (t) seen.push(t.getBoundingClientRect().left); requestAnimationFrame(step); };
      step();
    });
    await target.click();
    await expect(target).toHaveAttribute('aria-pressed', 'true');
    // Phase 57: one shared element (Motion layoutId) slides from option to option
    const measure = () => seg.evaluate((el) => {
      const t = el.querySelector<HTMLElement>('.seg-thumb')!.getBoundingClientRect();
      const b = el.querySelector<HTMLElement>('button[aria-pressed="true"]')!.getBoundingClientRect();
      return { x: Math.round(t.left * 10) / 10, w: Math.round(t.width * 10) / 10, target: Math.round(b.left * 10) / 10, targetW: Math.round(b.width * 10) / 10 };
    });
    // it lands exactly under the option, by way of places in between
    await expect.poll(async () => { const m = await measure(); return m.x === m.target && m.w === m.targetW; }).toBe(true);
    const xs = await page.evaluate(() => (window as unknown as { __thumb: number[] }).__thumb);
    const from = xs[0]!, to = xs.at(-1)!;
    expect(Math.abs(to - from)).toBeGreaterThan(10);
    expect(xs.filter((x) => x > Math.min(from, to) + 0.5 && x < Math.max(from, to) - 0.5).length).toBeGreaterThan(0); // a jump has none
  });

  test('budget: month changes slide in the direction of travel', async ({ page }) => {
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    await page.getByRole('link', { name: /Budget/ }).first().click();
    await page.getByRole('button', { name: 'Previous month' }).click();
    await expect(page.locator('.month-body')).toHaveAttribute('data-dir', 'prev');
    expect(await animNames(page, '.month-body')).toContain('month-prev');
    await page.getByRole('button', { name: 'Next month' }).click();
    await expect(page.locator('.month-body')).toHaveAttribute('data-dir', 'next');
  });

  test('busy buttons show a spinner while work happens (setup encrypts)', async ({ page }) => {
    await fresh(page);
    await page.evaluate(() => {
      const w = window as unknown as { __spun: boolean };
      w.__spun = false;
      new MutationObserver(() => { if (document.querySelector('button[aria-busy="true"] .spinner')) w.__spun = true; }).observe(document.body, { subtree: true, childList: true, attributes: true });
    });
    await onboard(page);
    expect(await page.evaluate(() => (window as unknown as { __spun: boolean }).__spun)).toBe(true);
  });

  test('reduced motion: everything is instant, nothing waits on a delay, dialogs close at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    const slow = await page.evaluate(() =>
      document.getAnimations()
        .map((a) => ({ name: (a as CSSAnimation).animationName, t: a.effect!.getComputedTiming() }))
        .filter((x) => x.name !== 'spin' && x.name !== 'auth-spin' && ((x.t.duration as number) > 1 || (x.t.delay ?? 0) > 0)),
    );
    expect(slow).toEqual([]);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.stagger > :nth-child(2)')!).animationDelay)).toBe('0s'); // Phase 8F: Home has two staggered sections (was the 3rd)
    await page.getByRole('button', { name: 'Add Transaction' }).first().click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 100 });
  });
});
