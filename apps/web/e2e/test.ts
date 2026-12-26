import { test as base, type Locator } from '@playwright/test';

/**
 * Phase 64: the suite's own `test`. For a picture or two after a form has slid away the page does not answer yet
 * (lib/clickThrough.ts, rule 1). Nobody can aim a press into that, but Playwright presses the moment the form is gone, and
 * never learns that the press did not count: some 75 tests could fail that way, a different one or two in each whole run.
 * So a click waits like a person: until the page answers, and only when a form has just closed. What tests check is
 * unchanged, and those of the guard itself press through the mouse or the touch screen directly, which nothing here touches.
 */
const answers = async (at: Locator, ready: () => Promise<void>) => {
  /** 'now': no form is open and none has closed in the last 15 pictures. */
  const look = (wait: boolean) => at.page().evaluate((wait) => new Promise<'now' | 'form'>((done) => {
    const COVER = '[role="dialog"], .overlay, .sheet-view, .sheet-back';
    const w = window as unknown as { sinceForm?: { pictures: number } };
    if (!w.sinceForm) {
      const s = w.sinceForm = { pictures: Infinity };
      const count = () => { s.pictures++; if (s.pictures < 15) requestAnimationFrame(count); else s.pictures = Infinity; };
      new MutationObserver((all) => {
        if (!all.some((m) => [...m.removedNodes].some((n) => n instanceof Element && (n.matches(COVER) || n.querySelector(COVER))))) return;
        const going = s.pictures !== Infinity;
        s.pictures = 0;
        if (!going) requestAnimationFrame(count);
      }).observe(document, { childList: true, subtree: true });
    }
    const s = w.sinceForm;
    if (!wait) { done(s.pictures === Infinity && !document.querySelector(COVER) ? 'now' : 'form'); return; }
    const next = () => { if (s.pictures === Infinity) done('now'); else requestAnimationFrame(next); };
    next();
  }), wait);
  if (await look(false) === 'now') return;
  await ready(); // what is pressed can be reached: a form that was over it has gone
  await look(true);
};

export * from '@playwright/test';
export const test = base.extend<object, { patient: void }>({
  patient: [async ({ browser }, use) => {
    const page = await browser.newPage();
    const locator = Object.getPrototypeOf(page.locator('body')) as Record<'click' | 'dblclick' | 'check' | 'uncheck' | 'tap', (o?: { force?: boolean; trial?: boolean }) => Promise<void>>;
    await page.close();
    for (const name of ['click', 'dblclick', 'check', 'uncheck', 'tap'] as const) {
      const press = locator[name];
      locator[name] = async function (this: Locator, o) {
        if (!o?.force && !o?.trial) await answers(this, () => press.call(this, { ...o, trial: true }));
        return press.call(this, o);
      };
    }
    await use();
  }, { scope: 'worker', auto: true }],
});
