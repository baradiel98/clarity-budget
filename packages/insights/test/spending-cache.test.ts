import { describe, expect, it } from 'vitest';
import { ask, lineText, type AnswerResponse } from '@clarity/ask';
import { defaultSettings, emptyWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { buildSpendingView, spendingViewCached, SPENDING_RULES, type SpendingInput } from '../src';
import { buildSpendingView as referenceView } from './fixtures/spending-reference';
import { largeAccounts, largeCategories, largeHistory } from './fixtures/large-history';

/** Phase 9B: the identity-keyed cache (shared by the Insights screens and Ask) and Ask's spending-change answer. */
const TODAY = '2026-11-13';
const input = (txs = largeHistory(2100, TODAY)): SpendingInput => ({ transactions: txs, accounts: largeAccounts, categories: largeCategories, today: TODAY, baseCurrency: 'USD' });

describe('spendingViewCached', () => {
  it('the same records (same arrays) → the same view object; equal to an uncached build', () => {
    const i = input();
    const states = new Set<string>();
    const a = spendingViewCached(i, states);
    expect(spendingViewCached({ ...i }, states)).toBe(a); // a new input object around the same arrays still hits
    expect(a).toEqual(buildSpendingView(i, states));
  });

  it('any change → computed again: new records, other states, another day, other rules; workspaces never share', () => {
    const i = input();
    const states = new Set<string>();
    const a = spendingViewCached(i, states);
    const edited = { ...i, transactions: [...i.transactions] }; // what any saved change produces
    expect(spendingViewCached(edited, states)).not.toBe(a);
    expect(spendingViewCached(i, new Set([a.cards[0]?.id ?? 'x']))).not.toBe(a);
    expect(spendingViewCached({ ...i, today: '2026-11-14' }, states)).not.toBe(a);
    expect(spendingViewCached(i, states, { ...SPENDING_RULES, maxShown: 1 })).not.toBe(a);
    const other = input(largeHistory(2100, TODAY, 7));
    expect(spendingViewCached(other, states)).toEqual(buildSpendingView(other, states));
    expect(spendingViewCached(other, states)).not.toBe(a);
  });
});

describe('Ask: spending changes come from the optimized view, the same answer as before', () => {
  const workspace = (txs = largeHistory(2100, TODAY)): WorkspaceData => ({ ...emptyWorkspace(defaultSettings(0)), accounts: largeAccounts, categories: largeCategories, transactions: txs });
  const run = (d: WorkspaceData) => ask('Any spending changes?', { data: d, today: TODAY, now: 0, revision: 'r' }, { insightStates: new Set() }) as AnswerResponse;

  it('the cards Ask lists are the reference view’s, in the same order, with the same amounts', () => {
    const d = workspace();
    const r = run(d);
    expect(r.type).toBe('answer');
    const want = referenceView({ transactions: d.transactions, accounts: d.accounts, categories: d.categories, today: TODAY, baseCurrency: 'USD' }, new Set());
    expect(want.cards.length).toBeGreaterThan(0);
    expect(lineText(r.headline, r.facts)).toBe(`${want.cards.length} change${want.cards.length === 1 ? '' : 's'} in spending found.`);
    expect(r.facts.filter((f) => f.source === 'insights.buildSpendingView').map((f) => [f.label, f.cents])).toEqual(want.cards.slice(0, r.facts.filter((f) => f.source === 'insights.buildSpendingView').length).map((c) => [`${c.title} change`, Math.abs(c.changeCents)]));
  });

  it('a change to the records is reflected (never a stale cached answer)', () => {
    const d = workspace();
    const before = run(d);
    const d2 = { ...d, transactions: d.transactions.filter((t) => t.date < '2026-11-01') }; // November removed
    const after = run(d2);
    const want = referenceView({ transactions: d2.transactions, accounts: d2.accounts, categories: d2.categories, today: TODAY, baseCurrency: 'USD' }, new Set());
    expect(lineText(after.headline, after.facts)).toBe(want.cards.length ? `${want.cards.length} change${want.cards.length === 1 ? '' : 's'} in spending found.` : 'No meaningful changes in spending found.');
    expect(after).not.toBe(before);
  });
});
