import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';

/**
 * Phase 18b/18c (owner's phone check, V2–V4: "the full name", "smooth", "not sloppy"; then "I want the name to always
 * appear, on all of them"; "some words are out of the bubble"). Every tab shows its icon with its whole name under it,
 * 12 px (owner asked for smaller tab names; the rest of the app keeps 13 px); the current name sits inside the lens's
 * rounded shape with ≥ 12 px either side; the lens is
 * exactly the current tab; the tab widths and the lens move on one curve, cubic-bezier(0.32, 0.72, 0, 1), which never
 * goes past its end (both control-point y values are ≤ 1), so nothing bounces.
 */
const EASE = 'cubic-bezier(0.32, 0.72, 0, 1)';
const TABS = [['Home', '/'], ['Transactions', '/transactions'], ['Budget', '/budget'], ['Planning', '/planning'], ['Reports', '/reports']] as const;

async function sample(page: Page, width: number, motion: 'reduce' | 'no-preference') {
  await page.clock.setFixedTime(new Date('2026-11-13T10:00:00'));
  await page.emulateMedia({ reducedMotion: motion, colorScheme: 'light' });
  await page.setViewportSize({ width, height: 900 });
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
}
async function go(page: Page, path: string) {
  await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
}

test('every name is shown whole, under its icon, 12 px, the current one inside the lens\'s rounded shape; the lens is exactly the current tab; at every phone width (320–430 px)', async ({ page }) => {
  for (const w of [320, 344, 360, 375, 390, 430]) {
    await sample(page, w, 'reduce');
    const bar = page.locator('.tabnav .tabbar');
    for (const [name, path] of TABS) {
      await go(page, path);
      await expect(bar.locator('.tab[aria-current="page"]')).toHaveAttribute('aria-label', name);
      const m = () => bar.evaluate((b) => {
        // all four corners of the name's box lie inside the lens's capsule (a rectangle with fully rounded ends)
        const inCapsule = (r: DOMRect, c: DOMRect) => {
          const rad = Math.min(c.width, c.height) / 2;
          return [[r.left, r.top], [r.right, r.top], [r.left, r.bottom], [r.right, r.bottom]].every(([x, y]) => {
            const cx = Math.min(Math.max(x!, c.left + rad), c.right - rad), cy = Math.min(Math.max(y!, c.top + rad), c.bottom - rad);
            return Math.hypot(x! - cx, y! - cy) <= rad + 0.5;
          });
        };
        const cur = b.querySelector<HTMLElement>('.tab[aria-current="page"]')!;
        const lens = b.querySelector('.tab-lens')!.getBoundingClientRect(), tab = cur.getBoundingClientRect(), bar = b.getBoundingClientRect();
        const tabs = [...b.querySelectorAll<HTMLElement>('.tab')];
        const each = tabs.map((t) => {
          const r = t.getBoundingClientRect(), l = t.querySelector<HTMLElement>('.tab-label')!, lr = l.getBoundingClientRect(), ir = t.querySelector('svg')!.getBoundingClientRect();
          const cs = getComputedStyle(l);
          return { text: l.textContent, w: r.width, h: r.height, size: parseFloat(cs.fontSize), visible: cs.visibility === 'visible' && cs.opacity === '1' && lr.width > 1,
            inside: lr.left >= r.left - 0.5 && lr.right <= r.right + 0.5, under: lr.top >= ir.bottom - 0.5 && Math.abs((lr.left + lr.right) / 2 - (ir.left + ir.right) / 2) < 1.5,
            inBar: r.left >= bar.left - 0.5 && r.right <= bar.right + 0.5, inLens: t !== cur || (lr.left >= lens.left + 12 - 0.5 && lr.right <= lens.right - 12 + 0.5 && inCapsule(lr, lens)) };
        });
        return { dl: Math.abs(lens.left - tab.left), dw: Math.abs(lens.width - tab.width), each };
      });
      await expect.poll(async () => { const r = await m(); return r.dl < 0.5 && r.dw < 0.5 && r.each.every((e) => e.visible && e.inside && e.inBar && e.inLens) ? 'ok' : JSON.stringify(r); },
        { message: `${name} at ${w}px` }).toBe('ok');
      const r = await m();
      expect(r.each.map((e) => e.text)).toEqual(TABS.map(([n]) => n));
      for (const e of r.each) {
        expect(e.size, e.text!).toBe(12);
        expect(e.under, `${e.text} under its icon`).toBe(true);
        expect(e.w, `${e.text} at ${w}px`).toBeGreaterThanOrEqual(44);
        expect(e.h).toBeGreaterThanOrEqual(44);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(w);
  }
});

test('one curve with no overshoot for the lens, the tab widths and the bar hiding', async ({ page }) => {
  await sample(page, 390, 'no-preference');
  const t = await page.evaluate(() => {
    const q = (s: string) => getComputedStyle(document.querySelector(s)!);
    const pick = (cs: CSSStyleDeclaration, prop: string) => {
      const props = cs.transitionProperty.split(', '), fns = cs.transitionTimingFunction.split(/,\s*(?![^(]*\))/);
      const i = props.indexOf(prop);
      return i < 0 ? null : fns[i % fns.length];
    };
    return {
      lensT: pick(q('.tab-lens'), 'transform'), lensW: pick(q('.tab-lens'), 'width'), tabW: pick(q('.tabbar .tab'), 'width'),
      bar: pick(q('.tabnav .tabbar'), 'transform'),
      all: [...document.querySelectorAll('.tabnav, .tabnav *')].flatMap((e) => getComputedStyle(e).transitionTimingFunction.split(/,\s*(?![^(]*\))/)),
    };
  });
  for (const k of ['lensT', 'lensW', 'tabW', 'bar'] as const) expect(t[k], k).toBe(EASE);
  // no curve anywhere in the tab bar goes past its end point (the old one used 1.15, a bounce)
  for (const f of t.all) {
    const m = f.match(/cubic-bezier\(([^)]+)\)/);
    if (m) { const [, y1, , y2] = m[1]!.split(',').map(Number); expect(y1!, f).toBeLessThanOrEqual(1); expect(y2!, f).toBeLessThanOrEqual(1); }
  }
});

test('switching tabs: the lens slides and resizes continuously, in one direction, and never passes its target', async ({ page }) => {
  await sample(page, 390, 'no-preference');
  const bar = page.locator('.tabnav .tabbar');
  await page.waitForTimeout(500); // let the first layout settle
  const frames = await bar.evaluate(async (b) => {
    const lens = b.querySelector('.tab-lens')!;
    const out: { x: number; w: number }[] = [];
    (b.querySelector('.tab[aria-label="Planning"]') as HTMLElement).click();
    const t0 = performance.now(); // 1 s: on a busy machine the first frame of the new page delays the start of the slide
    await new Promise<void>((done) => {
      const tick = () => { const r = lens.getBoundingClientRect(); out.push({ x: r.left, w: r.width }); if (performance.now() - t0 < 1000) requestAnimationFrame(tick); else done(); };
      requestAnimationFrame(tick);
    });
    const cur = b.querySelector('.tab[aria-current="page"]')!.getBoundingClientRect();
    return { out, end: { x: cur.left, w: cur.width } };
  });
  const { out, end } = frames;
  const first = out[0]!, last = out[out.length - 1]!;
  expect(Math.abs(last.x - end.x)).toBeLessThan(0.5);
  expect(Math.abs(last.w - end.w)).toBeLessThan(0.5);
  // Home → Planning moves right; the width goes from Home's pill to Planning's (both one-directional, no overshoot)
  const between = out.filter((f) => f.x > first.x + 1 && f.x < end.x - 1);
  expect(between.length, 'frames in between (a slide, not a jump)').toBeGreaterThanOrEqual(3);
  const dir = Math.sign(end.w - first.w);
  for (let i = 1; i < out.length; i++) {
    expect(out[i]!.x).toBeGreaterThanOrEqual(out[i - 1]!.x - 0.25);
    if (dir) expect((out[i]!.w - out[i - 1]!.w) * dir).toBeGreaterThanOrEqual(-0.25);
    expect(out[i]!.x).toBeLessThanOrEqual(end.x + 0.25);
  }
});

test('reduced motion: nothing in the tab bar animates', async ({ page }) => {
  await sample(page, 390, 'reduce');
  const durs = await page.evaluate(() => ['.tab-lens', '.tabnav .tabbar', '.tabbar .tab', '.tabbar .tab .tab-label']
    .map((s) => getComputedStyle(document.querySelector(s)!).transitionDuration));
  for (const d of durs) expect(d.split(', ').every((x) => x === '0s')).toBe(true);
});
