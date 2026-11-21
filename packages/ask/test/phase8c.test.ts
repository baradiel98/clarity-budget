import { describe, expect, it } from 'vitest';
import type { Account, RecurringItem, Transaction, WorkspaceData } from '@clarity/shared';
import { answer, ask, matchIntent, renderLine, validateResponse, type AnswerResponse, type Query, type Response } from '../src';
import { HISTORY_CHANGE_EXAMPLES, HISTORY_NONE, NO_CARD, RUN_OUT } from '../src/wording';
import { askWorkspace, ctxOf } from './fixture';

/**
 * Phase 8C: routing, coverage and accuracy. Fixture (fixture.ts): today Tue, Nov 17, 2026; values worked out by hand.
 */
const base = askWorkspace();
function run(q: string | Query, data: WorkspaceData = base): Response {
  const r = typeof q === 'string' ? ask(q, ctxOf(data)) : answer(q, ctxOf(data));
  expect([typeof q === 'string' ? q : q.intent, validateResponse(r, data).issues]).toEqual([typeof q === 'string' ? q : q.intent, []]);
  return r;
}
function a(q: string | Query, data: WorkspaceData = base): AnswerResponse {
  const r = run(q, data);
  if (r.type !== 'answer') throw new Error(`expected an answer to ${JSON.stringify(q)}, got ${r.type}: ${'question' in r ? r.question : 'message' in r ? r.message : ''}`);
  return r;
}
/** Picks a clarification option by label and answers it. */
function pick(q: string, label: string, data: WorkspaceData = base): AnswerResponse {
  const r = run(q, data);
  if (r.type !== 'clarify') throw new Error(`expected a clarification for ${q}, got ${r.type}`);
  const o = r.options.find((x) => x.label === label);
  if (!o) throw new Error(`no option ${label}: ${r.options.map((x) => x.label).join(', ')}`);
  return a(o.query, data);
}
const head = (r: AnswerResponse) => renderLine(r.headline, r.facts);
const lines = (r: AnswerResponse) => r.lines.map((l) => renderLine(l, r.facts));
const factOf = (r: AnswerResponse, label: string) => r.facts.find((f) => f.label === label);
let n = 0;
const tx = (accountId: string, date: string, amountCents: number, kind: Transaction['kind'], merchant: string, categoryId: string | null, extra: Partial<Transaction> = {}): Transaction =>
  ({ id: `x${++n}`, accountId, date, amountCents, kind, status: 'confirmed', merchant, categoryId, notes: '', provenance: { source: 'manual' }, createdAt: 1000 + n, updatedAt: 0, ...extra });
const card = (id: string, name: string, currency = 'USD'): Account => ({ id, name, type: 'credit_card', currency, openingBalanceCents: 0, openingDate: '2026-08-31', spendable: false, archived: false, createdAt: 0, updatedAt: 0 });
const withTx = (...txs: Transaction[]): WorkspaceData => ({ ...base, transactions: [...base.transactions, ...txs] });
const usdOnly = (d: WorkspaceData): WorkspaceData => ({ ...d, accounts: d.accounts.filter((x) => x.currency === 'USD'), transactions: d.transactions.filter((t) => t.accountId !== 'eur') });

describe('1. category questions are categories, purchase questions are purchases', () => {
  it('routing', () => {
    for (const q of ['What is my biggest expense category this month?', 'Which category did I spend the most on last month?', 'Top spending categories in October', 'What was my largest category in October?']) expect([q, matchIntent(q)?.id]).toEqual([q, 'top_category']);
    for (const q of ['What are my largest purchases this month?', 'Biggest purchases this month', 'Top 3 purchases in October']) expect([q, matchIntent(q)?.id]).toEqual([q, 'largest']);
    expect(matchIntent('How much did I spend on groceries last month?')?.id).toBe('spending');
  });

  it('biggest category in October (USD): Housing $1,200.00, ranked: Groceries 150 + 50 (split part) − 20 (refund) = $180.00, Utilities $92.00, Household $30.00 (split part), Coffee $5.00', () => {
    const r = pick('What is my biggest expense category in October?', 'In USD');
    expect(r.query).toMatchObject({ intent: 'spending_by', by: 'category', currency: 'USD', top: true });
    expect(head(r)).toBe('Your biggest spending category in October 2026 is Housing: $1,200.00.');
    expect(lines(r)).toEqual(['Ranked by spending ($1,507.00 in all):', 'Housing: $1,200.00', 'Groceries: $180.00', 'Utilities: $92.00', 'Household: $30.00', 'Coffee: $5.00']);
    // the card payment (a transfer) and the EUR dinner are never in it
    expect(r.facts.every((f) => f.currency === 'USD')).toBe(true);
    expect(r.evidence).not.toContainEqual({ kind: 'transaction', id: 't5a' });
    expect(r.evidence).not.toContainEqual({ kind: 'transaction', id: 't8' });
    // EUR on its own: Dining €40.00
    expect(head(pick('What is my biggest expense category in October?', 'In EUR'))).toBe('Your biggest spending category in October 2026 is Dining: €40.00.');
  });

  it('one currency only: no question about currency; a tie is said, never guessed', () => {
    const r = a('Which category did I spend the most on in September?', usdOnly(base)); // Housing 1,200 > Groceries 100 > Utilities 88
    expect(head(r)).toBe('Your biggest spending category in September 2026 is Housing: $1,200.00.');
    const tie = usdOnly(withTx(tx('chk', '2026-09-20', -120000, 'expense', 'Market', 'groc'), tx('chk', '2026-09-21', -10000, 'expense', 'Market', 'groc', { kind: 'refund', amountCents: 10000 })));
    expect(head(a('Which category did I spend the most on in September?', tie))).toBe('2 categories are tied for the most spending in September 2026, each $1,200.00.');
  });

  it('largest purchases still list single transactions (purchases only)', () => {
    const r = pick('What were my largest purchases in October?', 'In USD');
    expect(r.intent).toBe('largest');
    expect(lines(r)).toEqual(['Oct 1: Rent −$1,200.00', 'Oct 5: Costco −$150.00', 'Oct 18: Electricity −$92.00', 'Oct 12: Costco −$80.00', 'Oct 28: Coffee −$5.00']);
  });

  it('a category total keeps refunds, splits, pending and currency rules', () => {
    expect(head(a('How much did I spend on Groceries in October?'))).toBe('Spending on Groceries in October 2026: $180.00.');
    // November so far: pending Costco 60 + Costco 30; the planned Nov 20 purchase isn't spending yet
    const nov = a('How much did I spend on Groceries this month?');
    expect(head(nov)).toBe('Spending on Groceries in November 2026 (through today): $90.00.');
    expect(nov.caveats).toContain('Includes 1 pending transaction.');
    // Dining in November is in two currencies: asked, and each answer stays in its own
    expect(head(pick('How much did I spend on Dining this month?', 'In USD'))).toBe('Spending on Dining in November 2026 (through today): $12.50.');
    expect(head(pick('How much did I spend on Dining this month?', 'In EUR'))).toBe('Spending on Dining in November 2026 (through today): €25.00.');
  });
});

describe('2. subscriptions: scheduled and found in the records, kept apart, never counted twice', () => {
  const streaming: RecurringItem = { id: 'r_stream', name: 'Streaming', kind: 'subscription', accountId: 'card', categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 9, anchor: '2026-09-01' }, amount: { type: 'fixed', cents: 1500 }, weekendRule: 'none', startDate: '2026-09-01', trackFrom: '2026-09-01', paused: false, createdAt: 0, updatedAt: 0 };
  const data: WorkspaceData = {
    ...base,
    recurring: [...base.recurring, streaming],
    transactions: [
      ...base.transactions,
      // linked to the scheduled subscription (and named like it): must not be found again
      ...['2026-09-09', '2026-10-09', '2026-11-09'].map((d) => tx('card', d, -1500, 'expense', 'Streaming', null, { occurrenceRef: { recurringId: 'r_stream', originalDate: d } })),
      // a repeated payee nobody scheduled: Bookstore, $20.00 on the 2nd, three months running
      ...['2026-09-02', '2026-10-02', '2026-11-02'].map((d) => tx('chk', d, -2000, 'expense', 'Bookstore', null)),
    ],
  };

  it('routing: subscriptions and recurring payments; repeated payments stay with Insights; one subscription by name stays a scheduled question', () => {
    for (const q of ['What are my subscriptions?', 'Show my subscriptions', 'What recurring payments do I have?', 'Do I have any recurring bills?']) expect([q, matchIntent(q)?.id]).toEqual([q, 'subscriptions']);
    expect(matchIntent('What repeated payments do I have?')?.id).toBe('recurring');
    expect(matchIntent('How much is my Streaming subscription?')?.id).toBe('scheduled');
  });

  it('Streaming (scheduled) and Bookstore (found) each listed once; bills aren’t called subscriptions; nothing added up', () => {
    const r = a('What are my subscriptions?', data);
    expect(head(r)).toBe('1 subscription is scheduled in Planning; 1 more repeated payment was found in your records that isn’t scheduled.');
    const ls = lines(r);
    expect(ls[0]).toBe('Scheduled in Planning (future payments you set up):');
    expect(ls[1]).toBe('Streaming: −$15.00, monthly on the 9th, next Dec 9 · Rewards Visa; last recorded payment −$15.00 on Nov 9.');
    expect(ls[2]).toBe('Found in your records, not scheduled (a pattern of past payments):');
    expect(ls[3]).toMatch(/^Bookstore: Possible, Every month, 3 payments; latest −\$20\.00 on Nov 2\.$/);
    expect(ls.filter((l) => l.startsWith('Streaming'))).toHaveLength(1);
    expect(ls).toContain('3 other scheduled bills (rent, utilities and the like) aren’t listed: they aren’t marked as subscriptions.'); // Rent, Electricity, Gym
    expect(ls.some((l) => /Rent|Electricity|Gym/.test(l.split(':')[0]!))).toBe(false);
    expect(r.facts.some((f) => /total/i.test(f.label))).toBe(false);
    expect(r.evidence).toContainEqual({ kind: 'scheduled_item', recurringId: 'r_stream' });
    expect(r.evidence).toContainEqual({ kind: 'occurrence', recurringId: 'r_stream', originalDate: '2026-12-09' });
    expect(r.caveats).toContain('Only items scheduled in Planning as subscriptions are called subscriptions. Repeated payments found in your records are patterns, not confirmed subscriptions.');
  });

  it('nothing scheduled as a subscription: said, and only patterns are listed', () => {
    const r = a('What are my subscriptions?', withTx(...['2026-09-02', '2026-10-02', '2026-11-02'].map((d) => tx('chk', d, -2000, 'expense', 'Bookstore', null))));
    expect(head(r)).toBe('No subscriptions are scheduled in Planning; 1 more repeated payment was found in your records that isn’t scheduled.');
  });
});

describe('3. "Why did my Safe to Spend change?": honest, never the current breakdown presented as the reason', () => {
  it('change questions get the plain explanation and the current calculation offered separately', () => {
    for (const q of ['Why did my Safe to Spend change?', 'Why did Safe to Spend go down?', 'Is my Safe to Spend lower than last week?', 'Why did my month-end balance drop?', 'What changed since yesterday?']) {
      const r = run(q);
      expect([q, r.type]).toEqual([q, 'unsupported']);
      if (r.type === 'unsupported') { expect(r.message).toBe(HISTORY_NONE); expect(r.examples).toEqual(HISTORY_CHANGE_EXAMPLES); } // Phase 8E: no saved figure in the fixture
    }
    // the offered question answers the current calculation, as its own question
    expect(a(HISTORY_CHANGE_EXAMPLES[0]!).intent).toBe('safe_to_spend');
  });
  it('questions about the current figure are unchanged', () => {
    for (const q of ['What is my Safe to Spend?', 'Why is Safe to Spend so low?', 'How much can I spend?']) expect(a(q).intent).toBe('safe_to_spend');
  });
});

describe('4. "Will I run out of money?" from the forecast', () => {
  it('no shortfall: the lowest point and the horizon, and no promise', () => {
    // 1,015.00 − Electricity 90.00 (Nov 18, estimated) − planned Costco 100.00 (Nov 20) = 825.00
    const r = a('Will I run out of money?');
    expect(r.query).toEqual({ intent: 'run_out', scope: { kind: 'cash' } });
    expect(head(r)).toBe('The forecast doesn’t show your spendable cash going below zero through Jan 1. Lowest projected: $825.00 on Fri, Nov 20.');
    expect(r.caveats).toContain(RUN_OUT.notGuaranteed);
    expect(r.caveats).toContain(RUN_OUT.combined);
    expect(JSON.stringify(r)).not.toMatch(/won’t run out|will not run out|you’re safe|guaranteed/i);
  });

  it('a projected shortfall: first day below zero, the lowest point and what leads there; not called an overdraft', () => {
    // planned −2,000.00 on Nov 19: 1,015 − 90 (Nov 18) − 2,000 (Nov 19) = −1,075; − 100 (Nov 20) = −1,175; + 2,000 (Nov 25)
    const d = withTx(tx('chk', '2026-11-19', -200000, 'expense', 'Laptop', null));
    const r = a('Will I run out of money?', d);
    expect(head(r)).toBe('Yes, the forecast shows a shortfall: your spendable cash is projected to go below zero on Thu, Nov 19, reaching −$1,175.00 on Fri, Nov 20.');
    expect(lines(r)).toContain('What leads there:');
    expect(lines(r)).toContain('Nov 19: Laptop −$2,000.00');
    // Everyday Checking on its own: 815 − 90 − 2,000 − 100 = −1,375 on Nov 20
    expect(lines(r)).toContain('On its own, Everyday Checking is projected to go below zero on Nov 19 (lowest −$1,375.00 on Nov 20), even if your other accounts cover it.');
    expect(r.caveats).toContain(RUN_OUT.projection);
    expect(r.facts.find((f) => f.label === 'Lowest projected balance')).toMatchObject({ basis: 'projected', date: '2026-11-20', cents: -117500 });
    expect(lines(r).some((l) => /overdrawn now/.test(l))).toBe(false); // nothing is overdrawn today
    expect(r.evidence).toContainEqual({ kind: 'explanation', target: { day: '2026-11-20', scope: { kind: 'cash' } } });
  });

  it('overdrawn now (recorded) is kept apart from the forecast; one account short while all cash stays above zero', () => {
    // Joint Checking: 200 − 300 (Nov 16, recorded) = −100 now; all spendable cash 1,015 − 300 = 715 → lowest 715 − 90 − 100 = 525
    const now = a('Will I run out of money?', withTx(tx('joint', '2026-11-16', -30000, 'expense', 'Garage', null)));
    expect(head(now)).toBe('The forecast doesn’t show your spendable cash going below zero through Jan 1. Lowest projected: $525.00 on Fri, Nov 20.');
    expect(lines(now)).toContain('Joint Checking is overdrawn now: its recorded balance is −$100.00.');
    expect(factOf(now, 'Joint Checking now')).toMatchObject({ basis: 'recorded', cents: -10000 });
    // Joint alone goes below zero on Nov 19 (200 − 300 planned); together 1,015 − 90 − 300 − 100 = 525
    const later = a('Will I run out of money?', withTx(tx('joint', '2026-11-19', -30000, 'expense', 'Garage', null)));
    expect(head(later)).toBe('The forecast doesn’t show your spendable cash going below zero through Jan 1. Lowest projected: $525.00 on Fri, Nov 20.');
    expect(lines(later)).toContain('On its own, Joint Checking is projected to go below zero on Nov 19 (lowest −$100.00 on Nov 19), even if your other accounts cover it.');
  });

  it('one account asked about by name; a card can’t run out', () => {
    expect(head(a('Will Everyday Checking go negative?'))).toBe('The forecast doesn’t show Everyday Checking going below zero through Jan 1. Lowest projected: $625.00 on Fri, Nov 20.'); // 815 − 90 − 100
    expect(head(a('Will Rewards Visa go negative?'))).toBe('A card shows what is owed, not money you have, so it can’t run out. Ask “How much do I owe on Rewards Visa?” instead.');
  });
});

describe('5. what is owed on a card', () => {
  it('the matching card and its currency: Rewards Visa −80.00 (split) + 80.00 (payment) − 12.50 = $12.50 owed', () => {
    const r = a('How much do I owe on my Rewards Visa?');
    expect(r.query).toEqual({ intent: 'card_owed', accountId: 'card' });
    expect(head(r)).toBe('You owe $12.50 on Rewards Visa.');
    expect(factOf(r, 'Rewards Visa owed')).toMatchObject({ cents: 1250, currency: 'USD', basis: 'recorded', source: 'engine.accountBalance' });
    expect(r.caveats[0]).toBe('What you owe on a card isn’t spending cash: it isn’t part of Available cash. Purchases on the card add to what you owe; payments to it reduce it.');
    // one card: "How much do I owe?" needs no choice
    expect(a('How much do I owe?').query).toEqual({ intent: 'card_owed', accountId: 'card' });
  });

  it('pending purchases and payments are listed apart from the posted amount', () => {
    // owed 12.50 + pending purchase 40.00 − pending payment 10.00 = 42.50; posted 12.50
    const d = withTx(
      tx('card', '2026-11-16', -4000, 'expense', 'Hardware', null, { status: 'pending' }),
      tx('chk', '2026-11-16', -1000, 'transfer', 'Card payment', null, { status: 'pending', transferGroupId: 'gp' }),
      tx('card', '2026-11-16', 1000, 'transfer', 'Card payment', null, { status: 'pending', transferGroupId: 'gp' }),
    );
    const r = a('How much do I owe on my Rewards Visa?', d);
    expect(head(r)).toBe('You owe $42.50 on Rewards Visa.');
    expect(lines(r)).toEqual([
      'Posted, as your card company shows it: owed $12.50.',
      'Pending (included above, not posted yet):',
      'Nov 16: Hardware (pending purchase) −$40.00',
      'Nov 16: Card payment (pending payment) $10.00', // money in: shown without a sign, like every positive amount
    ]);
  });

  it('several cards: asks which (never guesses); a named card or a name that matches two cards', () => {
    const two = { ...base, accounts: [...base.accounts, card('store', 'Store Card'), card('travel', 'Travel Visa')] };
    const r = run('How much do I owe?', two);
    expect(r).toMatchObject({ type: 'clarify', reason: 'ambiguous_account' });
    if (r.type === 'clarify') expect(r.options.map((o) => o.label)).toEqual(['Rewards Visa', 'Store Card', 'Travel Visa']);
    expect(a('How much do I owe on my Store Card?', two).query).toEqual({ intent: 'card_owed', accountId: 'store' });
    const visa = run('How much do I owe on my Visa?', two);
    expect(visa).toMatchObject({ type: 'clarify', reason: 'ambiguous_account' });
    if (visa.type === 'clarify') expect(visa.options.map((o) => o.label)).toEqual(['Rewards Visa', 'Travel Visa']);
  });

  it('a card in another currency answers in that currency; no card at all, or a named account that isn’t a card, is said', () => {
    const eur = { ...base, accounts: [...base.accounts.filter((x) => x.id !== 'card'), card('ecard', 'Euro Card', 'EUR')], transactions: [...base.transactions.filter((t) => t.accountId !== 'card'), tx('ecard', '2026-11-12', -3000, 'expense', 'Hotel', null)] };
    const r = a('How much do I owe on my Euro Card?', eur);
    expect(r.currency).toBe('EUR');
    expect(head(r)).toBe('You owe €30.00 on Euro Card.');
    const none = { ...base, accounts: base.accounts.filter((x) => x.id !== 'card'), transactions: base.transactions.filter((t) => t.accountId !== 'card') };
    expect(run('How much do I owe?', none)).toMatchObject({ type: 'unsupported', message: NO_CARD });
    const sav = run('How much do I owe on Savings?');
    expect(sav).toMatchObject({ type: 'clarify', reason: 'no_match', question: 'Savings isn’t a credit card. Which card do you mean?' });
  });

  it('a card in credit: nothing owed, the credit shown', () => {
    const d = withTx(tx('chk', '2026-11-16', -5000, 'transfer', 'Card payment', null, { transferGroupId: 'gc' }), tx('card', '2026-11-16', 5000, 'transfer', 'Card payment', null, { transferGroupId: 'gc' }));
    expect(head(a('How much do I owe on my Rewards Visa?', d))).toBe('Rewards Visa is in credit by $37.50: nothing is owed.'); // 50.00 − 12.50
  });
});

describe('ambiguous and unsupported questions stay honest', () => {
  it('no period for a category ranking: asks which period', () => {
    expect(run('What is my biggest expense category?')).toMatchObject({ type: 'clarify' });
  });
  it('questions outside the fixed set are still not answered', () => {
    for (const q of ['Where is my money going?', 'tell me a joke', 'What will my credit score be?']) expect([q, run(q).type]).toEqual([q, 'unsupported']);
  });
});
