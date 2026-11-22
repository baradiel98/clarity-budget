import { describe, expect, it } from 'vitest';
import { buildDailyLedger, computeSafeToSpend } from '@clarity/engine';
import { engineInput } from '@clarity/data';
import { answer, ask, renderLine, validateResponse, type AnswerResponse, type Query, type Response } from '../src';
import { askWorkspace, ctxOf, TODAY } from './fixture';
import { ASK } from '../src/wording';

/**
 * Phase 7A: every supported question type against the hand-worked fixture (see fixture.ts for every record).
 * Expected values are worked out by hand from that list, not taken from the code under test.
 */
const data = askWorkspace();
const ctx = ctxOf(data);
function a(q: string | Query): AnswerResponse {
  const r: Response = typeof q === 'string' ? ask(q, ctx) : answer(q, ctx);
  if (r.type !== 'answer') throw new Error(`expected an answer to ${JSON.stringify(q)}, got ${r.type}: ${'question' in r ? r.question : 'message' in r ? r.message : ''}`);
  expect(validateResponse(r, data)).toEqual({ ok: true, issues: [] });
  return r;
}
const fact = (r: AnswerResponse, label: string) => {
  const f = r.facts.find((x) => x.label === label);
  if (!f) throw new Error(`no fact “${label}” in ${r.facts.map((x) => x.label).join(', ')}`);
  return f;
};
const headline = (r: AnswerResponse) => renderLine(r.headline, r.facts);
const lines = (r: AnswerResponse) => r.lines.map((l) => renderLine(l, r.facts));
const oct = { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' };
const sep = { from: '2026-09-01', to: '2026-09-30', label: 'September 2026' };
const nov = { from: '2026-11-01', to: '2026-11-30', label: 'November 2026' };

describe('balances and cash flow', () => {
  it('current balances: spendable cash $815.00 + $200.00; card owed $12.50; EUR shown apart', () => {
    const r = a('What is my balance?');
    expect(fact(r, 'Available cash')).toMatchObject({ cents: 101500, currency: 'USD', basis: 'recorded', source: 'engine.balanceSummary' });
    expect(fact(r, 'Owed on cards').cents).toBe(1250);
    expect(fact(r, 'Everyday Checking').cents).toBe(81500); // 1,000 −100 −1,200 +2,000 −88 −1,200 −150 +20 −80 −92 +2,000 −5 −1,200 −60 −30
    expect(fact(r, 'Everyday Checking pending')).toMatchObject({ cents: -6000, basis: 'pending' });
    expect(fact(r, 'Euro Account')).toMatchObject({ cents: 43500, currency: 'EUR', separateCurrency: true }); // €500 − €40 − €25
    expect(r.caveats).toContain('Accounts in EUR are shown in EUR and never added to the totals.');
  });

  it('one account by its full name', () => {
    const r = a('What is in my Everyday Checking?');
    expect(headline(r)).toBe('Everyday Checking: $815.00, including −$60.00 pending.');
  });

  it('historical balance uses recorded history, never the forecast: Oct 31 = $2,105.00 + $200.00', () => {
    const r = a('What was my balance on Oct 31?');
    expect(r.query).toEqual({ intent: 'balance_on', date: '2026-10-31', scope: { kind: 'cash' } });
    expect(fact(r, 'Spendable cash')).toMatchObject({ cents: 230500, basis: 'recorded', source: 'engine.cashHistory', date: '2026-10-31' });
    expect(fact(r, 'Everyday Checking').cents).toBe(210500);
  });

  it('a date before the accounts were opened is "not known", not zero', () => {
    const r = a('What was my balance on Aug 15?');
    expect(r.facts).toEqual([]);
    expect(lines(r)[0]).toBe('Everyday Checking: not known. Its opening date in Clarity is Aug 31, after that day.');
  });

  it('projected balances: month-end $2,825.00; Dec 2 $1,625.00', () => {
    // 1,015.00 − Electricity 90.00 (Nov 18, average of 88 and 92) − planned Costco 100.00 (Nov 20) + Paycheck 2,000.00 (Nov 25)
    const me = a('How much will I have at the end of the month?');
    expect(fact(me, 'Month-end balance')).toMatchObject({ cents: 282500, basis: 'projected', date: '2026-11-30' });
    const d2 = a('How much will I have on Dec 2?'); // − Rent 1,200.00 on Dec 1
    expect(fact(d2, 'Projected balance')).toMatchObject({ cents: 162500, basis: 'projected', source: 'engine.balanceOnDate' });
  });

  it('Safe to Spend: lowest point $825.00 on Nov 20, less the $12.50 owed on the card = $812.50', () => {
    const r = a('What is my Safe to Spend?');
    expect(fact(r, 'Safe to Spend')).toMatchObject({ cents: 81250, basis: 'projected', source: 'engine.computeSafeToSpend' });
    expect(fact(r, 'Safe to Spend').cents).toBe(computeSafeToSpend(engineInput(data, TODAY)).cents);
    expect(fact(r, 'Available cash today').cents).toBe(101500);
    expect(r.caveats).toContain('1 scheduled item has no amount and isn’t counted.'); // Gym
    expect(r.actions).toContainEqual({ kind: 'open_explain', label: 'Why this number?', target: 'safe_to_spend' });
  });

  it('lowest point and next income (Planning’s forecast)', () => {
    const r = a('What is my lowest projected balance?');
    expect(fact(r, 'Lowest projected balance')).toMatchObject({ cents: 82500, date: '2026-11-20' });
    expect(fact(r, 'Paycheck')).toMatchObject({ cents: 200000, basis: 'scheduled', date: '2026-11-25' });
    expect(r.evidence).toContainEqual({ kind: 'transaction', id: 't13' }); // the planned purchase on Nov 20
    expect(r.evidence).toContainEqual({ kind: 'occurrence', recurringId: 'r_elec', originalDate: '2026-11-18' });
    expect(fact(a('When is my next paycheck?'), 'Paycheck')).toMatchObject({ cents: 200000, date: '2026-11-25' });
  });

  it('upcoming payments this week (Mon Nov 16 – Sun Nov 22): Electricity (estimated) and the planned Costco purchase; Gym past due twice with no amount', () => {
    const r = a('What bills are due this week?');
    expect(r.query).toMatchObject({ intent: 'upcoming', direction: 'out', period: { from: '2026-11-17', to: '2026-11-22' } });
    expect(lines(r)).toEqual(['Oct 10: Gym, amount not known (not counted), past due', 'Nov 10: Gym, amount not known (not counted), past due', 'Nov 18: Electricity −$90.00 (estimated)', 'Nov 20: Costco −$100.00']);
    expect(r.facts.map((f) => [f.label, f.basis])).toEqual([['Electricity', 'estimated'], ['Costco', 'scheduled']]);
    const inc = a('What income is coming up in the next 14 days?');
    expect(lines(inc)).toEqual(['Nov 25: Paycheck $2,000.00']);
  });

  it('why a day is low: the ledger’s own figures for Dec 1 (−$1,200.00 Rent)', () => {
    const r = a('What happens on Dec 1?');
    const day = buildDailyLedger(engineInput(data, TODAY), { kind: 'cash' }).days.find((d) => d.date === '2026-12-01')!;
    expect(fact(r, 'Start of day').cents).toBe(day.startCents);
    expect(fact(r, 'End of day').cents).toBe(day.endCents);
    expect(day.startCents - day.endCents).toBe(120000);
    expect(fact(r, 'Rent')).toMatchObject({ cents: -120000, basis: 'scheduled' });
    expect(r.evidence).toContainEqual({ kind: 'occurrence', recurringId: 'r_rent', originalDate: '2026-12-01' });
  });

  it('can I afford: $300 on Friday from Everyday Checking leaves $512.50 (lowest $525.00 − $12.50)', () => {
    const r = a('Can I afford $300 on Friday from Everyday Checking?');
    expect(r.query).toEqual({ intent: 'afford', amountCents: 30000, date: '2026-11-20', accountId: 'chk' });
    expect(fact(r, 'Safe to Spend with this purchase')).toMatchObject({ cents: 51250, basis: 'hypothetical' });
    expect(headline(r)).toBe('Yes, through Dec 31: a purchase of $300.00 from Everyday Checking on Nov 20 leaves Safe to Spend at $512.50.');
    expect(r.actions[0]).toMatchObject({ kind: 'open_afford', prefill: { amountCents: 30000, accountId: 'chk', date: '2026-11-20' } });
    const no = a('Can I afford $2,000 today from Everyday Checking?');
    expect(fact(no, 'Short by').cents).toBe(118750); // 1,015 − 2,000 − 90 − 100 = −1,175 at Nov 20, − 12.50 card → short by 1,187.50
  });
});

describe('spending and budgets (recorded transactions only)', () => {
  it('USD spending in October: $1,507.00 (refund −$20.00 counted, card payment and the EUR purchase not); income $2,000.00', () => {
    const r = a({ intent: 'spending', period: oct, filters: {}, currency: 'USD', measure: 'spending' });
    expect(fact(r, 'Spending').cents).toBe(150700); // 1,200 + 150 + 80 + 92 + 5 − 20
    expect(fact(r, 'Income').cents).toBe(200000);
    const rec = r.reconciliations.find((x) => x.factId === fact(r, 'Spending').id)!;
    expect(rec.components.map((c) => c.transactionId).sort()).toEqual(['t1', 't2', 't20', 't3', 't4', 't7']);
    expect(rec.components.some((c) => c.transactionId.startsWith('t5'))).toBe(false); // the card payment
  });

  it('this month so far: $1,302.50; one pending included; the planned Nov 20 purchase not counted', () => {
    const r = a('How much did I spend in dollars this month?');
    expect(fact(r, 'Spending').cents).toBe(130250); // 1,200 + 60 + 12.50 + 30
    expect(fact(r, 'Spending').date).toBe(TODAY);
    expect(r.caveats).toContain('Includes 1 pending transaction.');
    expect(r.caveats).toContain('1 planned transaction dated after today is not counted.');
  });

  it('category with a split and a refund: Groceries in October = 150 + 50 (split part) − 20 = $180.00', () => {
    const r = a('How much did I spend on Groceries in October?');
    expect(r.query).toMatchObject({ filters: { categoryId: 'groc' }, currency: 'USD' });
    expect(fact(r, 'Spending')).toMatchObject({ cents: 18000, source: 'engine.spendingByCategory' });
    expect(fact(a({ intent: 'spending', period: oct, filters: { categoryId: 'house' }, currency: 'USD', measure: 'spending' }), 'Spending').cents).toBe(3000);
  });

  it('payee: Costco in October = 150 + 80 − 20 (the refund counts against the purchase it refunds) = $210.00', () => {
    const r = a('How much did I spend at Costco in October?');
    expect(r.query).toMatchObject({ filters: { payeeKey: 'costco' } });
    expect(fact(r, 'Spending').cents).toBe(21000);
  });

  it('account and currency: the Euro Account in October is €40.00, never mixed with USD', () => {
    const r = a('How much did I spend from Euro Account last month?');
    expect(fact(r, 'Spending')).toMatchObject({ cents: 4000, currency: 'EUR' });
    expect(r.currency).toBe('EUR');
    expect(fact(a('How much did I spend in euros last month?'), 'Spending')).toMatchObject({ cents: 4000, currency: 'EUR' });
  });

  it('income for a period', () => {
    const r = a('How much did I earn in October in dollars?');
    expect(r.facts.map((f) => [f.label, f.cents])).toEqual([['Income', 200000]]);
  });

  it('by category, payee and account (October, USD)', () => {
    const cat = a({ intent: 'spending_by', period: oct, by: 'category', currency: 'USD' });
    expect(lines(cat)).toEqual(['Housing: $1,200.00', 'Groceries: $180.00', 'Utilities: $92.00', 'Household: $30.00', 'Coffee: $5.00']);
    const pay = a({ intent: 'spending_by', period: oct, by: 'payee', currency: 'USD' });
    expect(lines(pay)).toEqual(['Rent: $1,200.00', 'Costco: $210.00', 'Electricity: $92.00', 'Coffee: $5.00']);
    const acc = a({ intent: 'spending_by', period: oct, by: 'account', currency: 'USD' });
    expect(lines(acc)).toEqual(['Everyday Checking: $1,427.00', 'Rewards Visa: $80.00']);
  });

  it('monthly history: Sep $1,388.00, Oct $1,507.00, Nov (to date) $1,302.50', () => {
    const r = a({ intent: 'monthly_history', months: 3, currency: 'USD' });
    expect(lines(r)).toEqual([
      'September 2026: spending $1,388.00, income $2,000.00.',
      'October 2026: spending $1,507.00, income $2,000.00.',
      'November 2026: spending $1,302.50, income $0.00.',
    ]);
  });

  it('two periods compared: October $1,507.00 vs September $1,388.00 → $119.00 more', () => {
    const r = a('Compare spending in October with September in dollars');
    expect(r.query).toMatchObject({ a: oct, b: sep });
    expect(fact(r, 'Difference')).toMatchObject({ cents: 11900, derivedFrom: { op: 'difference' } });
    expect(headline(r)).toBe('Spending in October 2026: $1,507.00; in September 2026: $1,388.00. That is $119.00 more in October 2026.');
  });

  it('budget for the month and one category (USD accounts only, like the Budget screen’s month)', () => {
    const r = a('How is my budget this month?');
    // Phase 9A (audit M1): Spent is recorded through today (60 + 30 groceries, 12.50 dining = 102.50); the $100.00 Costco
    // purchase dated Nov 20 is planned, shown on its own line and never counted as spent (it was, before 9A: $190.00)
    expect(headline(r)).toBe('Budgets for November 2026: $397.50 left (spent $102.50 of $500.00).');
    expect(lines(r)).toContain('Groceries: spent $90.00 of $400.00.');
    expect(lines(r)).toContain('Dining: spent $12.50 of $100.00.'); // the €25.00 Le Bistro purchase is not added in
    expect(lines(r)).toContain('Also planned later in November 2026: $100.00, dated after today and not spent yet.');
    expect(fact(r, 'Planned in budgeted categories')).toMatchObject({ cents: 10000, basis: 'scheduled' });
    expect(r.caveats).toContain('Budgets count spending on your USD accounts only.');
    expect(r.caveats).toContain(ASK.budgetSpentRule);
    const g = a('How much is left in my Groceries budget?');
    expect(headline(g)).toBe('Groceries in November 2026: $310.00 left (spent $90.00 of $400.00).');
    expect(lines(g)).toContain('Also planned later in November 2026: $100.00, dated after today and not spent yet.');
    expect(fact(g, 'Groceries planned')).toMatchObject({ cents: 10000, basis: 'scheduled' });
    expect(fact(g, 'Left').derivedFrom).toEqual({ op: 'difference', minuend: fact(g, 'Groceries budget').id, subtrahend: fact(g, 'Groceries spent').id });
  });
});

describe('transactions', () => {
  it('find by payee and period, newest first, with status labels', () => {
    const r = a('Show transactions at Costco this month');
    expect(lines(r)).toEqual(['Nov 20: Costco −$100.00 (planned) · Everyday Checking', 'Nov 16: Costco −$30.00 · Everyday Checking', 'Nov 3: Costco −$60.00 (pending) · Everyday Checking']);
    expect(r.facts.map((f) => f.basis)).toEqual(['scheduled', 'recorded', 'pending']);
  });
  it('find by category, account, date range and description text', () => {
    expect(lines(a({ intent: 'find_transactions', period: oct, filters: { categoryId: 'groc' }, type: 'all' }))).toEqual([
      'Oct 15: Costco $20.00 · Everyday Checking', 'Oct 12: Costco −$80.00 · Rewards Visa', 'Oct 5: Costco −$150.00 · Everyday Checking',
    ]);
    expect(a({ intent: 'find_transactions', period: nov, filters: { accountId: 'card' }, type: 'all' }).facts.map((f) => f.cents)).toEqual([-1250]);
    expect(a({ intent: 'find_transactions', filters: {}, text: 'luna', type: 'all' }).facts.map((f) => f.cents)).toEqual([-1250]);
  });
  it('largest purchases (purchases only; refunds and transfers never listed)', () => {
    const r = a({ intent: 'largest', period: oct, filters: {}, currency: 'USD', limit: 3 });
    expect(r.facts.map((f) => f.cents)).toEqual([-120000, -15000, -9200]);
  });
  it('count and average: 2 Costco purchases in October, $230.00 together, averaging $115.00', () => {
    const r = a('How many purchases at Costco last month?');
    expect(headline(r)).toBe('2 purchases at Costco in October 2026, averaging $115.00.');
    expect(fact(r, 'Average purchase').derivedFrom).toEqual({ op: 'average', total: fact(r, 'Total of these purchases').id, count: 2 });
  });
});

describe('scheduled items', () => {
  it('fixed: Rent $1,200.00, next due Tue, Dec 1, with recent recorded payments', () => {
    const r = a('When is Rent due?');
    expect(headline(r)).toBe('Rent is next due on Tue, Dec 1.');
    expect(lines(r)).toEqual(['Amount: $1,200.00 (fixed).', 'Then Fri, Jan 1.', 'Then Mon, Feb 1.', 'Recorded on Nov 1: −$1,200.00.', 'Recorded on Oct 1: −$1,200.00.', 'Recorded on Sep 1: −$1,200.00.']);
  });
  it('variable: the forecast’s estimate is the average of recorded payments ($90.00); the usual amount is yours ($85.00)', () => {
    const r = a('When do I pay Electric?'); // "Electric" is the start of "Electricity"
    expect(fact(r, 'Electricity estimate')).toMatchObject({ cents: 9000, basis: 'estimated' });
    expect(fact(r, 'Electricity usual')).toMatchObject({ cents: 8500, basis: 'set_by_you' });
  });
  it('unknown amount: said plainly, no amount invented', () => {
    const r = a('When is Gym due?');
    expect(r.facts).toEqual([]);
    expect(lines(r)[0]).toBe('Amount not known: it isn’t counted in Safe to Spend or the forecast.');
    expect(headline(r)).toBe('Gym is past due since Sat, Oct 10.');
  });
});

describe('what-if (existing simulation API)', () => {
  it('spend $300 on Friday: Safe to Spend $812.50 → $512.50; says nothing was saved; data untouched', () => {
    const before = JSON.stringify(data);
    const r = a('What if I spend $300 on Friday from Everyday Checking?');
    expect(fact(r, 'Safe to Spend now').cents).toBe(81250);
    expect(fact(r, 'Safe to Spend in this What-if')).toMatchObject({ cents: 51250, basis: 'hypothetical' });
    expect(headline(r)).toContain('Nothing was saved.');
    expect(r.caveats[0]).toBe('Nothing was saved: this What-if was calculated on a temporary copy of your data.');
    expect(JSON.stringify(data)).toBe(before);
  });
  it('skip the next Electricity bill (Nov 18): lowest point 1,015 − 100 = $915.00 → Safe to Spend $902.50', () => {
    const r = a('What if I skip Electricity?');
    expect(r.query).toEqual({ intent: 'what_if', edits: [{ id: 'ask_whatif_1', kind: 'skip', recurringId: 'r_elec', originalDate: '2026-11-18' }] });
    expect(fact(r, 'Safe to Spend in this What-if').cents).toBe(90250);
    expect(r.actions[0]).toMatchObject({ kind: 'open_what_if', seed: { kind: 'skip', recurringId: 'r_elec' } });
  });
  it('move and change a scheduled payment', () => {
    expect(a('What if I move Rent to Jan 4?').query).toMatchObject({ edits: [{ kind: 'move', recurringId: 'r_rent', originalDate: '2026-12-01', newDate: '2027-01-04' }] });
    expect(a('What if Electricity is $150 on Nov 18?').query).toMatchObject({ edits: [{ kind: 'setAmount', recurringId: 'r_elec', originalDate: '2026-11-18', amountCents: 15000 }] });
  });
});

describe('insights and backup', () => {
  it('insight questions use the existing views and say what they are', () => {
    for (const q of ['What repeated payments do I have?', 'Any spending changes?', 'Is there any unusual activity?', 'Do I have any duplicate charges?']) {
      const r = a(q);
      expect(r.intent).toBe('insights');
      expect(r.caveats).toContain('Found by Clarity’s Insights in your records: a pattern, not a confirmed fact about the payee, and not fraud detection.');
    }
  });
  it('backup due (backupDue): never backed up, with transactions → due', () => {
    expect(headline(a('Do I need a backup?'))).toBe('A backup is due. You have not made a backup yet.');
    const fresh = { ...data, settings: { ...data.settings, lastBackupAt: NOW_MINUS(2), txSinceBackup: 0 } };
    const r = answer({ intent: 'backup' }, ctxOf(fresh));
    expect(r.type === 'answer' && headline(r)).toBe('No backup is due right now.');
  });
});

function NOW_MINUS(days: number) { return Date.UTC(2026, 10, 17, 12) - days * 86_400_000; }
