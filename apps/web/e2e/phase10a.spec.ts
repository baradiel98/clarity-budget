import { expect, test, type Page } from '@playwright/test';
import { addExpense, fresh, onboard, toDashboard } from './helpers';

/**
 * Phase 10A in Chromium (production build): the readability foundation and the motion rules.
 * Type: nothing visible below 13 px; body 16; secondary text 14; section titles 18; key figures 24; page titles 26;
 * the headline 48 px on wide screens and 44 px on phones. Secondary greys #4E5C71 (light) and #9AA7BC (dark).
 * Motion: a figure animates only when its value changes (never on first render); reduced motion makes it instant;
 * disclosures open with their natural height. Values are hand-written from the design tokens.
 */
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function sample(page: Page, width: number, scheme: 'light' | 'dark' = 'light', reduced = true) {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduced ? 'reduce' : 'no-preference' });
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toBeVisible();
}
const px = (page: Page, selector: string, prop: 'fontSize' | 'lineHeight' | 'fontWeight' = 'fontSize') =>
  page.locator(selector).first().evaluate((e, p) => parseFloat(getComputedStyle(e)[p as 'fontSize']), prop);

/** Visible text smaller than 13 px (element, size), ignoring hidden and aria-hidden content; tab bar names may be 12 px. */
const tinyText = (page: Page) => page.evaluate(() => {
  const out: string[] = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement;
    if (!el || !n.textContent?.trim() || el.closest('[aria-hidden="true"],[inert]')) continue;
    if (!el.checkVisibility({ visibilityProperty: true }) || el.getBoundingClientRect().width === 0) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    // one owner-approved exception (Phase 18c, "maybe make the font smaller"): the phone tab bar's names are 12 px, never less
    if (el.matches('.tabnav .tab-label') && fs >= 12) continue;
    if (fs < 13) out.push(`${el.tagName.toLowerCase()}.${el.className} "${n.textContent.trim().slice(0, 30)}" ${fs}px`);
  }
  return out;
});

const SCREENS = ['/', '/transactions', '/budget', '/planning', '/what-if', '/insights', '/ask', '/capture', '/reports', '/settings', '/import'];

test.describe('Phase 10A type foundation', () => {
  for (const scheme of ['light', 'dark'] as const) {
    test(`no visible text under 13 px and no horizontal overflow on any screen, 375–1440 px, ${scheme}`, async ({ page }) => {
      test.setTimeout(240_000);
      await sample(page, 1440, scheme);
      const problems: string[] = [];
      for (const width of [375, 390, 430, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of SCREENS) {
          await go(page, path);
          await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
          for (const t of await tinyText(page)) problems.push(`${width}px ${path}: ${t}`);
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (overflow > 1) problems.push(`${width}px ${path}: horizontal overflow ${overflow}px`);
        }
      }
      expect(problems).toEqual([]);
    });
  }

  test('type roles (Phase 17): body 14/21, page title 28/34, section title 15/20, figure label 14, headline 64 wide, 13.5 vw (max 50, Phase 10I card) on phones', async ({ page }) => {
    await sample(page, 1440);
    // Phase 16 (BoardUI): body 14 px (BoardUI body 14/20; Clarity keeps its 1.5 line height: 21 px)
    expect(await px(page, 'body')).toBe(14);
    expect(await px(page, 'body', 'lineHeight')).toBe(21);
    expect(await px(page, '[data-testid="safe-to-spend"]')).toBe(64); // Phase 10G: the Moonsight-size headline
    expect(await px(page, '#h-sts')).toBe(14); // the "Safe to Spend" label: read, not decoration
    expect(await px(page, '[data-testid="month-end"]')).toBe(17); // Phase 11B: Accounts figures in list rows, 17 px (were 22 px tiles; phase10b.spec.ts)
    // Phase 11B (Budget First): Home's section titles sit above their groups, semibold, in sentence case (were Phase 10G
    // small caps); Phase 17: 15/20 (were 13/18), one step above body for a clearer hierarchy
    expect(await px(page, '.g11-title h2')).toBe(15);
    expect(await px(page, '.g11-title h2', 'lineHeight')).toBe(20);
    expect(await px(page, '.g11-title h2', 'fontWeight')).toBe(600);
    expect(await page.locator('.g11-title h2').first().evaluate((e) => getComputedStyle(e).textTransform)).toBe('none');
    await expect(page.locator('.g11-title h2').first()).toHaveText('Your bank should show today'); // Phase 19c: the first section after Safe to Spend
    expect(await px(page, '.list-row .meta')).toBe(14);
    await go(page, '/transactions');
    expect(await px(page, 'main h1')).toBe(28); // Phase 17: 28/34 weight 700 (Phase 16 was 24/34)
    expect(await px(page, 'main h1', 'fontWeight')).toBe(700);
    expect(await px(page, 'main h1', 'lineHeight')).toBe(34);
    expect(await px(page, 'table.data th')).toBe(13);
    await page.setViewportSize({ width: 390, height: 844 });
    await go(page, '/');
    expect(await px(page, '[data-testid="safe-to-spend"]')).toBe(50); // Phase 10I: 13.5 vw of 390 px is 52.65, capped at 50 px inside the padded card
    // weights: 400, 500 and 600 only, across the whole Home screen
    const weights = await page.evaluate(() => [...new Set([...document.querySelectorAll('body *')].map((e) => getComputedStyle(e).fontWeight))].sort());
    for (const w of weights) expect(['400', '500', '600', '700', '800']).toContain(w); // Phase 10G, Schibsted Grotesk: body 400, labels 500, emphasis 600, figures 700, titles and headlines 800
  });

  test('secondary greys: #545D6F in light, #9AA2B1 in Dim (Phase 17 neutrals, Phase 18 shared tokens, ≥ 5.5:1)', async ({ page }) => {
    await sample(page, 1440, 'light');
    expect(await page.locator('.list-row .meta').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(84, 93, 111)'); // Phase 18: #545D6F, 6.6:1 on white, 6.1:1 on the #F3F5F9 ground, 5.6:1 on #E9EDF3 pressed (hand-calculated)
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => page.locator('.list-row .meta').first().evaluate((e) => getComputedStyle(e).color)).toBe('rgb(154, 162, 177)'); // Phase 18: #9AA2B1, 6.9:1 on the #141922 Dim surface, 5.5:1 on #242B38 pressed (hand-calculated)
  });

  test('Budget on a phone: what is left leads the row; the editable amount does not outweigh it', async ({ page }) => {
    await sample(page, 390);
    await go(page, '/budget');
    const row = page.locator('.budget-row:not(.head):not(.idle)').first();
    const left = await row.locator('.col-left').evaluate((e) => ({ fs: parseFloat(getComputedStyle(e).fontSize), fw: getComputedStyle(e).fontWeight }));
    const input = await row.locator('.input').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    const spent = await row.locator('.col-spent').evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
    expect(left).toEqual({ fs: 16, fw: '600' });
    expect(input).toBeLessThanOrEqual(left.fs);
    expect(spent).toBe(14);
  });

  test('Reports: the six-month total row reads as a total (16 px), not as a small group label', async ({ page }) => {
    await sample(page, 1440);
    await go(page, '/reports');
    const total = page.locator('tr.group.total td').first();
    await expect(total).toHaveText('Total, 6 months');
    expect(await total.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))).toBe(16);
  });
});

test.describe('Phase 10A motion rules', () => {
  test('figures do not animate on first render; a changed value settles in once, already exact', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await fresh(page);
    await onboard(page);
    await toDashboard(page);
    await expect(page.getByTestId('available-cash')).toHaveText('$1,200.00');
    await expect(page.getByTestId('available-cash').locator('.value-in')).toHaveCount(0); // first render: no animation
    await addExpense(page, '43.21', 'Trader Joes');
    await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79'); // $1,200.00 − $43.21
    await expect(page.getByTestId('available-cash').locator('.value-in')).toHaveCount(1);
    // navigating away and back is a first render again: no replay
    await page.getByRole('link', { name: /Transactions/ }).first().click();
    await page.getByRole('link', { name: /Home/ }).first().click();
    await expect(page.getByTestId('available-cash')).toHaveText('$1,156.79');
    await expect(page.getByTestId('available-cash').locator('.value-in')).toHaveCount(0);
  });

  test('page change is quick (220 ms) and no section waits more than 135 ms; reduced motion makes both instant', async ({ page }) => {
    await sample(page, 1440, 'light', false);
    await go(page, '/budget');
    await go(page, '/');
    const timing = () => page.evaluate(() => ({
      page: getComputedStyle(document.querySelector('.main-inner')!).animationDuration,
      maxDelay: Math.max(...[...document.querySelectorAll('.stagger > *')].map((e) => parseFloat(getComputedStyle(e).animationDelay))),
    }));
    const t = await timing();
    expect(t.page).toBe('0.22s');
    expect(t.maxDelay).toBeLessThanOrEqual(0.135);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    expect(await timing()).toEqual({ page: '0.001s', maxDelay: 0 });
  });

  test('a disclosure opens with its natural height and is fully readable when open', async ({ page }) => {
    await sample(page, 390, 'light', false);
    await go(page, '/planning');
    const details = page.locator('details.insight-why').first();
    const summary = details.locator('summary');
    const t = await details.evaluate((d) => getComputedStyle(d, '::details-content').transitionProperty);
    expect(t).toContain('block-size');
    await summary.click();
    await expect(details).toHaveAttribute('open', '');
    await expect.poll(() => details.evaluate((d) => getComputedStyle(d, '::details-content').opacity)).toBe('1');
    await expect(page.getByTestId('low-point-items')).toBeVisible();
    await summary.click();
    await expect(details).not.toHaveAttribute('open', '');
  });

  test('buttons answer a press at once (80 ms), and the press never blocks the action', async ({ page }) => {
    await sample(page, 1440, 'light', false);
    const btn = page.getByRole('button', { name: 'Can I afford this?' });
    const box = (await btn.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    expect(await btn.evaluate((e) => getComputedStyle(e).transitionDuration.split(',')[0]!.trim())).toBe('0.08s');
    await page.mouse.up();
    await expect(page.getByRole('dialog')).toBeVisible(); // the action ran on release, not after an animation
  });
});
