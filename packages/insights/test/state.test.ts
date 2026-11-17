import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace } from '@clarity/data';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { buildInsightsView, buildSpendingView, buildUnusualView, insightResolver, mtdBand, type InsightStateLike } from '../src';
import { insightsWorkspace } from './fixtures/workspace';
import { spendingWorkspace } from './fixtures/spending';
import { unusualWorkspace } from './fixtures/unusual';

/**
 * Phase 6F: stable keys, fingerprints and how saved dismissals and acknowledgements apply. Values from the 6B, 6D and
 * 6E fixtures (Fri, Nov 13, 2026 unless stated).
 */
const base = () => buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13));
const dismissed = (insightKey: string, fingerprint: string): InsightStateLike => ({ insightKey, status: 'dismissed', fingerprint });
const reviewed = (insightKey: string, fingerprint: string): InsightStateLike => ({ insightKey, status: 'acknowledged', fingerprint });
const recIn = (d: WorkspaceData, today = '2026-11-13') => ({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today, baseCurrency: d.settings.baseCurrency });
const spIn = (d: WorkspaceData, today = '2026-11-13') => ({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, today, baseCurrency: d.settings.baseCurrency });
const unIn = (d: WorkspaceData, today = '2026-11-13') => ({ ...spIn(d, today), recurring: d.recurring });
const extraLunch = (d: WorkspaceData, date: string, id: string, cents = 1200) => ({ ...d.transactions.find((t) => t.merchant === 'Daily Lunch')!, id, date, amountCents: -cents }) as Transaction;

describe('month-so-far bands', () => {
  it('25-percentage-point bands of the absolute change, both sides of each boundary; $0 median is "new"', () => {
    const m = 10000;
    expect([2499, 2500, 4999, 5000, 7499, 7500, 9999, 10000, 12499, 12500].map((c) => mtdBand(c, m))).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5]);
    expect([-2500, -4999, -5000].map((c) => mtdBand(c, m))).toEqual([1, 1, 2]); // decreases by their absolute change
    expect(mtdBand(5000, 0)).toBe('new');
  });
});

describe('keys include their calendar month where they need one', () => {
  it('spending: whole month vs month so far, each with its month; currencies apart', () => {
    const d = spendingWorkspace(base());
    const extra = { ...d.transactions.find((t) => t.date === '2026-11-05')!, id: 'sp_extra', date: '2026-11-09' } as Transaction;
    const v = buildSpendingView(spIn({ ...d, transactions: [...d.transactions, extra] }));
    expect(v.cards.map((c) => c.id)).toEqual([
      'spending:USD:month:2026-10:total:all', 'spending:USD:mtd:2026-11:total:all', 'spending:USD:month:2026-10:merchant:costco',
      'spending:USD:month:2026-10:category:groceries', 'spending:USD:month:2026-10:category:none', 'spending:USD:month:2026-10:category:household',
      'spending:EUR:month:2026-10:total:all',
    ]);
    expect(v.cards.find((c) => c.comparison === 'month_to_date')).toMatchObject({ period: '2026-11', fingerprint: 'up|4' }); // +$200 on $200
    expect(v.cards[0]).toMatchObject({ period: '2026-10', fingerprint: 'up' });
  });
  it('frequency: its month in the key; large, first purchase and duplicate keep their transaction ids', () => {
    const v = buildUnusualView(unIn(unusualWorkspace(base())));
    expect(v.cards.map((c) => [c.kind, c.id.replace(/un_\d+/g, 'TX'), c.fingerprint.replace(/un_\d+/g, 'TX'), c.period ?? ''])).toEqual([
      ['duplicate', 'unusual:USD:duplicate:TX+TX', 'TX+TX', ''],
      ['large', 'unusual:USD:large:TX', '19000', ''],
      ['new_payee', 'unusual:USD:new_payee:TX', '85000', ''],
      ['frequency', 'unusual:USD:frequency:2026-10:category:dining', '10', '2026-10'],
      ['frequency', 'unusual:USD:frequency:2026-10:payee:daily lunch', '8', '2026-10'],
      ['large', 'unusual:EUR:large:TX', '15000', ''],
    ]);
  });
});

describe('dismissed until the evidence changes; reviewed stays listed', () => {
  it('repeated payment: hidden while confidence, scheduled match, fixed/variable and cadence are unchanged', () => {
    const d = insightsWorkspace();
    const v0 = buildInsightsView(recIn(d));
    const gym = v0.likely.find((c) => c.payee === 'City Gym')!;
    expect(gym.fingerprint).toBe('likely|new|fixed|monthly');
    const states = [dismissed(gym.key, gym.fingerprint)];
    expect(buildInsightsView(recIn(d), states).likely.some((c) => c.payee === 'City Gym')).toBe(false);
    // a fifth $45.00 payment (Dec 3, viewed Dec 5): still Likely, fixed, monthly → still hidden
    const dec = { ...d.transactions.find((t) => t.merchant === 'City Gym')!, id: 'gym_dec', date: '2026-12-03' } as Transaction;
    const d2 = { ...d, transactions: [...d.transactions, dec] };
    expect(buildInsightsView(recIn(d2, '2026-12-05'), states).likely.some((c) => c.payee === 'City Gym')).toBe(false);
    // an unrelated new purchase doesn't bring it back either
    const other = { ...dec, id: 'other_1', merchant: 'Bookshop', amountCents: -1999 } as Transaction;
    expect(buildInsightsView(recIn({ ...d2, transactions: [...d2.transactions, other] }, '2026-12-05'), states).likely.some((c) => c.payee === 'City Gym')).toBe(false);
    // the fifth payment is $80.00: the amounts now vary → fingerprint changes → shown again, labelled
    const d3 = { ...d, transactions: [...d.transactions, { ...dec, amountCents: -8000 } as Transaction] };
    const back = buildInsightsView(recIn(d3, '2026-12-05'), states);
    const card = [...back.likely, ...back.possible].find((c) => c.payee === 'City Gym')!;
    expect(card).toMatchObject({ fingerprint: 'likely|new|variable|monthly', changedFrom: 'dismissed', reviewed: false });
  });

  it('acknowledged: listed as Reviewed; when its evidence changes it is no longer Reviewed', () => {
    const d = insightsWorkspace();
    const gym = buildInsightsView(recIn(d)).likely.find((c) => c.payee === 'City Gym')!;
    const states = [reviewed(gym.key, gym.fingerprint)];
    const v = buildInsightsView(recIn(d), states);
    expect(v.likely.find((c) => c.payee === 'City Gym')).toMatchObject({ reviewed: true });
    expect(v.likely.find((c) => c.payee === 'City Gym')!.changedFrom).toBeUndefined();
    const changed = buildInsightsView(recIn(d), [reviewed(gym.key, 'possible|new|fixed|monthly')]).likely.find((c) => c.payee === 'City Gym')!;
    expect(changed).toMatchObject({ reviewed: false, changedFrom: 'acknowledged' });
  });

  it('spending this month so far: a change within the same 25-point band stays hidden; the next band shows it again', () => {
    const d = spendingWorkspace(base());
    const m = d.transactions.find((t) => t.date === '2026-11-05')!;
    const withNov = (extra: number[]) => ({ ...d, transactions: [...d.transactions, ...extra.map((c, i) => ({ ...m, id: `mx${i}`, date: '2026-11-09', amountCents: -c }) as Transaction)] });
    const mtd = (w: WorkspaceData, s: InsightStateLike[] = []) => buildSpendingView(spIn(w), s).cards.find((c) => c.id === 'spending:USD:mtd:2026-11:total:all');
    const first = mtd(withNov([20000]))!; // $400 vs $200: +100%, band 4
    const states = [dismissed(first.key, first.fingerprint)];
    expect(mtd(withNov([20000, 4999]), states)).toBeUndefined(); // +124.995% → still band 4: hidden
    expect(mtd(withNov([20000, 5000]), states)).toMatchObject({ fingerprint: 'up|5', changedFrom: 'dismissed' }); // +125%
    // a full-month change carries only its direction: another month's dismissal never hides it (different key)
    expect(buildSpendingView(spIn(d), [dismissed('spending:USD:month:2026-09:total:all', 'up')]).cards[0]!.id).toBe('spending:USD:month:2026-10:total:all');
  });

  it('unusual: a refund linked to the large purchase changes its amount after refunds → shown again; frequency count likewise', () => {
    const d = unusualWorkspace(base());
    const v = buildUnusualView(unIn(d));
    const large = v.cards.find((c) => c.kind === 'large' && c.title === 'Corner Grocery')!;
    const lunch = v.cards.find((c) => c.title === 'Daily Lunch')!;
    const states = [dismissed(large.key, large.fingerprint), dismissed(lunch.key, lunch.fingerprint)];
    expect(buildUnusualView(unIn(d), states).cards.map((c) => c.title)).not.toContain('Corner Grocery');
    const refund = { ...d.transactions.find((t) => t.id === large.transactionId)!, id: 'rf1', kind: 'refund', date: '2026-11-09', amountCents: 2000, refundOfId: large.transactionId } as Transaction;
    const ninth = extraLunch(d, '2026-10-29', 'dl9');
    const v2 = buildUnusualView(unIn({ ...d, transactions: [...d.transactions, refund, ninth] }), states);
    expect(v2.cards.find((c) => c.title === 'Corner Grocery')).toMatchObject({ fingerprint: '17000', changedFrom: 'dismissed' });
    expect(v2.cards.find((c) => c.title === 'Daily Lunch')).toMatchObject({ fingerprint: '9', changedFrom: 'dismissed' });
  });

  it('a duplicate pair stays dismissed; a third matching record is a new finding (new key)', () => {
    const d = unusualWorkspace(base());
    const dup = buildUnusualView(unIn(d)).cards.find((c) => c.kind === 'duplicate')!;
    const states = [dismissed(dup.key, dup.fingerprint)];
    expect(buildUnusualView(unIn(d), states).cards.some((c) => c.kind === 'duplicate')).toBe(false);
    const third = { ...d.transactions.find((t) => t.merchant === 'Cinema')!, id: 'un_999' } as Transaction;
    const v = buildUnusualView(unIn({ ...d, transactions: [...d.transactions, third] }), states);
    expect(v.cards.find((c) => c.kind === 'duplicate')!.evidence).toHaveLength(3);
  });

  it('dismissed keys are listed for "Show dismissed"; the same result whatever the order of the transactions', () => {
    const d = unusualWorkspace(base());
    const all = buildUnusualView(unIn(d)).cards;
    const states = all.slice(0, 2).map((c) => dismissed(c.key, c.fingerprint)).concat([reviewed(all[2]!.key, all[2]!.fingerprint)]);
    const v = buildUnusualView(unIn(d), states);
    expect(v.dismissedKeys).toEqual(all.slice(0, 2).map((c) => c.id));
    expect(v.cards.find((c) => c.id === all[2]!.id)!.reviewed).toBe(true);
    expect(buildUnusualView(unIn({ ...d, transactions: [...d.transactions].reverse() }), states)).toEqual(v);
  });

  it('a session set (demo mode) still hides by key alone, as in Phase 6B', () => {
    const r = insightResolver(new Set(['k']));
    expect([r('k', 'anything'), r('other', 'x')]).toEqual([{ hidden: true, reviewed: false }, { hidden: false, reviewed: false }]);
    expect(insightResolver([dismissed('k', '*')])('k', 'whatever')).toEqual({ hidden: true, reviewed: false });
  });
});
