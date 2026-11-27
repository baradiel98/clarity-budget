import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDashboard, computeSafeToSpend } from '@clarity/engine';
import type { Transaction } from '@clarity/shared';
import { buildInsightsView, createSessionDismissals, INSIGHTS_DISMISS_NOTE, type InsightsInput } from '../src';
import { INSIGHTS_NOW, INSIGHTS_TODAY, insightsWorkspace } from './fixtures/workspace';

/** Phase 6B: what the Insights screen shows. Every expected value is worked out by hand in fixtures/workspace.ts. */
const inputOf = (d = insightsWorkspace(), today = INSIGHTS_TODAY): InsightsInput => ({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today, baseCurrency: d.settings.baseCurrency });

describe('Insights view (shared presentation)', () => {
  const v = buildInsightsView(inputOf());

  it('Likely and Possible are separate lists, in the detector\'s order; the four scheduled payees are not listed', () => {
    expect(v.state).toBe('ready');
    expect(v.likely.map((c) => [c.payee, c.currency])).toEqual([['Musikdienst', 'EUR'], ['City Gym', 'USD']]);
    expect(v.possible.map((c) => c.payee).sort()).toEqual(['Lunch Club', 'Mobile Carrier']);
    expect(v.alreadyScheduledCount).toBe(4); // Electricity, Phone, Rent, Streaming (linked)
    for (const c of [...v.likely, ...v.possible]) {
      expect(c.kindLabel).toBe('Repeated payment');
      expect(JSON.stringify(c)).not.toMatch(/subscription|bill/i);
    }
  });

  it('a Likely fixed monthly payment: amount, frequency, last payment, count, why and evidence', () => {
    const gym = v.likely.find((c) => c.payee === 'City Gym')!;
    expect(gym).toMatchObject({ confidenceLabel: 'Likely', frequency: 'Every month', amountText: '$45.00', amountKind: 'About the same each time', count: 4, lastPaidDate: '2026-11-03', lastPaidText: 'Tue, Nov 3' });
    expect(gym.currencyNote).toBeUndefined();
    expect(gym.inactiveText).toBeUndefined();
    expect(gym.scheduledNote).toBeUndefined();
    expect(gym.why).toBe('4 recorded payments to City Gym, about a month apart (31, 30, 31 days between them), for about the same amount each time. It is listed as Likely: 4 payments in a row at the same rhythm.');
    expect(gym.evidence.map((e) => [e.dateText, e.amountText, e.accountName])).toEqual([['Nov 3', '$45.00', 'Everyday Checking'], ['Oct 3', '$45.00', 'Everyday Checking'], ['Sep 3', '$45.00', 'Everyday Checking'], ['Aug 3', '$45.00', 'Everyday Checking']]);
    expect(gym.transactions).toEqual({ q: 'City Gym', from: '2026-08-03', to: '2026-11-03' });
  });

  it('a Possible weekly payment that varies: the range and the typical (median) amount', () => {
    const lunch = v.possible.find((c) => c.payee === 'Lunch Club')!;
    expect(lunch).toMatchObject({ confidenceLabel: 'Possible', frequency: 'Every week', amountText: '$12.00 to $15.50, typically $13.00', amountKind: 'Amount varies', count: 3, lastPaidText: 'Fri, Nov 6' });
    expect(lunch.why).toBe('3 recorded payments to Lunch Club, about a week apart (7, 7 days between them), for amounts that vary. It is listed as Possible: only 3 payments so far.');
  });

  it('a Possible match that may already be scheduled says so, with the scheduled item\'s name', () => {
    const carrier = v.possible.find((c) => c.payee === 'Mobile Carrier')!;
    expect(carrier.count).toBe(4);
    expect(carrier.scheduledNote).toBe('May already be in your schedule as “Phone”. Check Planning before adding anything.');
    expect(carrier.why).toContain('It is listed as Possible because a scheduled item looks similar.');
  });

  it('currencies stay separate: the euro payee is in euros and marked, never converted or added to dollars', () => {
    const eur = v.likely.find((c) => c.payee === 'Musikdienst')!;
    expect(eur).toMatchObject({ currency: 'EUR', currencyNote: 'Amounts in EUR', amountText: '€10.99' });
    expect(eur.evidence.every((e) => e.amountText === '€10.99' && e.accountName === 'Euro Account')).toBe(true);
  });

  it('an old pattern is marked as possibly stopped (no payment in more than 1.5 cycles)', () => {
    const late = buildInsightsView(inputOf(insightsWorkspace(), '2026-12-31')).likely.find((c) => c.payee === 'City Gym')!;
    expect(late.inactiveText).toBe('No payment in the last 58 days; it may have stopped.'); // Nov 3 → Dec 31
  });
});

describe('states', () => {
  const sample = buildDemoWorkspace(INSIGHTS_TODAY, INSIGHTS_NOW);
  it('sample data alone: enough history, nothing new (its repeated payees are all scheduled) → none', () => {
    const v = buildInsightsView(inputOf(sample));
    expect([v.state, v.likely.length, v.possible.length, v.alreadyScheduledCount]).toEqual(['none', 0, 0, 4]);
  });
  it('fewer than 3 purchases from any one payee → insufficient history', () => {
    const two = sample.transactions.filter((t) => t.merchant === 'Whole Foods').slice(0, 2);
    expect(buildInsightsView(inputOf({ ...sample, transactions: two })).state).toBe('insufficient_history');
    expect(buildInsightsView(inputOf({ ...sample, transactions: [] })).state).toBe('insufficient_history');
  });
  it('three purchases from one payee with no rhythm → none (enough to look, nothing found)', () => {
    const t = sample.transactions.find((x) => x.kind === 'expense' && !x.occurrenceRef)!;
    const odd = ['2026-09-01', '2026-09-03', '2026-10-20'].map((date, i) => ({ ...t, id: `odd${i}`, date, merchant: 'Odd Shop' }) as Transaction);
    expect(buildInsightsView(inputOf({ ...sample, transactions: odd })).state).toBe('none');
  });
});

describe('session dismissals', () => {
  it('dismissing hides one insight, counts it, and can be undone for the session; all dismissed → its own state', () => {
    const d = createSessionDismissals();
    let events = 0;
    const off = d.subscribe(() => events++);
    const input = inputOf();
    const all = buildInsightsView(input);
    const gym = all.likely.find((c) => c.payee === 'City Gym')!.id;
    d.dismiss(gym);
    d.dismiss(gym); // once only
    let v = buildInsightsView(input, d.ids());
    expect(v.likely.map((c) => c.payee)).toEqual(['Musikdienst']);
    expect(v.dismissedCount).toBe(1);
    for (const c of [...all.likely, ...all.possible]) d.dismiss(c.id);
    v = buildInsightsView(input, d.ids());
    expect([v.state, v.dismissedCount]).toEqual(['all_dismissed', 4]);
    d.restoreAll();
    expect(buildInsightsView(input, d.ids())).toEqual(all);
    off();
    d.dismiss(gym);
    expect(events).toBe(5); // gym, 3 others, restore; not after unsubscribing
    expect(INSIGHTS_DISMISS_NOTE).toContain('doesn’t delete any transaction or change any figure');
  });

  it('nothing is stored or changed: the workspace and the engine\'s figures are identical before and after', () => {
    const data = insightsWorkspace();
    const before = JSON.stringify(data);
    const e = engineInput(data, INSIGHTS_TODAY);
    const sts = computeSafeToSpend(e);
    const dash = JSON.stringify(buildDashboard(e));
    const d = createSessionDismissals();
    const v = buildInsightsView(inputOf(data), d.ids());
    for (const c of v.likely) d.dismiss(c.id);
    buildInsightsView(inputOf(data), d.ids());
    expect(JSON.stringify(data)).toBe(before);
    expect(computeSafeToSpend(engineInput(data, INSIGHTS_TODAY))).toEqual(sts);
    expect(JSON.stringify(buildDashboard(engineInput(data, INSIGHTS_TODAY)))).toBe(dash);
  });
});
