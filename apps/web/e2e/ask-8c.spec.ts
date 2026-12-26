import { expect, test, type Page } from '@playwright/test';
import { startOver } from './helpers';
import { ask, HISTORY_CHANGE_EXAMPLES, HISTORY_NONE, lineText, type AnswerResponse } from '@clarity/ask';
import { buildDemoWorkspace } from '@clarity/data';

/**
 * Phase 8C on the web (production build, sample data, Fri Nov 13, 2026, Chromium): the new answers are the shared
 * functions' answers, word for word; a change question is answered honestly, not with the current breakdown.
 */
const CLOCK = new Date('2026-11-13T10:00:00');
const TODAY = '2026-11-13';
const demo = buildDemoWorkspace(TODAY, CLOCK.getTime());
const shared = (q: string) => ask(q, { data: demo, today: TODAY, now: CLOCK.getTime(), revision: null, demo: true }) as AnswerResponse;
const go = (page: Page, path: string) => page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); scrollTo(0, 0); }, path);
async function askQ(page: Page, q: string) {
  const before = await page.getByTestId('ask-entry').count();
  await page.getByTestId('ask-input').fill(q);
  await page.getByTestId('ask-input').press('Enter');
  await expect(page.getByTestId('ask-entry')).toHaveCount(before + 1);
  return page.getByTestId('ask-entry').first();
}

test('biggest category, subscriptions, run out and card owed: the same answers as the shared functions', async ({ page }) => {
  await page.clock.setFixedTime(CLOCK);
  await startOver(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore sample data' }).click();
  await expect(page.getByTestId('safe-to-spend')).toHaveText('$2,421.42');
  await go(page, '/ask');
  for (const [q, intent] of [['What is my biggest expense category this month?', 'spending_by'], ['What are my subscriptions?', 'subscriptions'], ['Will I run out of money?', 'run_out'], ['How much do I owe on my Visa Card?', 'card_owed']] as const) {
    const e = await askQ(page, q);
    const r = shared(q);
    expect([q, r.type, r.intent]).toEqual([q, 'answer', intent]);
    await expect(e.getByTestId('ask-answer')).toHaveAttribute('data-intent', intent);
    await expect(e.getByTestId('ask-headline')).toHaveText(lineText(r.headline, r.facts));
    if (r.lines.length) await expect(e.getByTestId('ask-lines').locator('li')).toHaveText(r.lines.map((l) => lineText(l, r.facts)));
  }
  // hand-checked: November so far, Rent ($1,450.00 on Nov 1) is the largest category; largest purchases stay purchases
  await expect((await askQ(page, 'What is my biggest expense category this month?')).getByTestId('ask-headline')).toHaveText('Your biggest spending category in November 2026 is Rent & mortgage: $1,450.00.');
  await expect((await askQ(page, 'What are my largest purchases this month?')).getByTestId('ask-answer')).toHaveAttribute('data-intent', 'largest');
  // a change over time: said plainly, with the current calculation offered as its own question
  const h = await askQ(page, 'Why did my Safe to Spend change?');
  await expect(h).toHaveAttribute('data-type', 'unsupported');
  await expect(h.getByTestId('ask-unsupported')).toContainText(HISTORY_NONE); // Phase 8E: sample data saves no figure
  await expect(h.getByTestId('ask-example')).toHaveText(HISTORY_CHANGE_EXAMPLES);
  await h.getByTestId('ask-example').first().click();
  await expect(page.getByTestId('ask-entry').first().getByTestId('ask-answer')).toHaveAttribute('data-intent', 'safe_to_spend');
});
