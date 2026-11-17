import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace } from '@clarity/data';
import { ask, INTENT_RULES, localAskInterpreter, matchIntent, parseQuery, resolveEntities, SUPPORTED_EXAMPLES, validateResponse, type Response } from '../src';
import { askWorkspace, ctxOf, TODAY } from './fixture';

/**
 * Phase 7A: the documented phrasings, ambiguous and unsupported questions, Capture handoff and name matching.
 */
const data = askWorkspace();
const ctx = ctxOf(data);
const run = (q: string): Response => {
  const r = ask(q, ctx);
  expect(validateResponse(r, data).issues).toEqual([]);
  return r;
};

describe('documented phrasings', () => {
  it('every example in the rule table selects its own rule', () => {
    for (const rule of INTENT_RULES) for (const ex of rule.examples) expect([ex, matchIntent(ex)?.id]).toEqual([ex, rule.id]);
  });
  it('every documented example, asked of the sample workspace, gets a validated answer or a specific clarification (never a crash or an unverified answer)', () => {
    const today = '2026-11-17';
    const demo = buildDemoWorkspace(today, Date.UTC(2026, 10, 17));
    const dctx = ctxOf(demo, { today });
    for (const ex of [...INTENT_RULES.flatMap((r) => r.examples), ...SUPPORTED_EXAMPLES]) {
      const r = ask(ex, dctx);
      expect([ex, validateResponse(r, demo).issues]).toEqual([ex, []]);
      if (r.type === 'unsupported') expect([ex, r.message]).not.toEqual([ex, expect.stringContaining('couldn’t verify')]);
    }
  });
});

describe('clarification instead of guessing', () => {
  it('two accounts match "checking": asks which, each option a complete question', () => {
    const r = run('What is in my checking?');
    expect(r).toMatchObject({ type: 'clarify', reason: 'ambiguous_account' });
    if (r.type !== 'clarify') return;
    expect(r.options.map((o) => o.label)).toEqual(['Everyday Checking', 'Joint Checking', 'Euro Account']);
    expect(r.options[0]!.query).toEqual({ intent: 'balance_now', accountId: 'chk' });
  });
  it('a word that is both a category and a payee: asks which', () => {
    const r = run('How much did I spend on coffee in October?');
    expect(r).toMatchObject({ type: 'clarify', reason: 'ambiguous_name' });
    if (r.type === 'clarify') expect(r.options.map((o) => o.query)).toEqual([
      { intent: 'spending', period: { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' }, filters: { categoryId: 'coffee' }, currency: 'USD', measure: 'spending' },
      { intent: 'spending', period: { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' }, filters: { payeeKey: 'coffee' }, currency: 'USD', measure: 'spending' },
    ]);
  });
  it('more than one currency and none named: asks which (never adds USD and EUR)', () => {
    const r = run('How much did I spend last month?');
    expect(r).toMatchObject({ type: 'clarify', reason: 'missing_currency' });
    if (r.type === 'clarify') expect(r.options.map((o) => (o.query as { currency: string }).currency)).toEqual(['EUR', 'USD']);
    // a payee only ever paid in USD settles it
    expect(run('How much did I spend at Costco last month?')).toMatchObject({ type: 'answer', currency: 'USD' });
  });
  it('one currency only: the base currency is used without asking', () => {
    const usd = { ...data, accounts: data.accounts.filter((x) => x.currency === 'USD'), transactions: data.transactions.filter((t) => t.accountId !== 'eur') };
    expect(ask('How much did I spend last month?', ctxOf(usd))).toMatchObject({ type: 'answer', currency: 'USD' });
  });
  it('an ambiguous date: asks which reading', () => {
    const r = run('What was my balance on 3/4?');
    expect(r).toMatchObject({ type: 'clarify', reason: 'ambiguous_date' });
    if (r.type === 'clarify') expect(r.options.map((o) => o.query)).toEqual([
      { intent: 'balance_on', date: '2026-03-04', scope: { kind: 'cash' } }, { intent: 'balance_on', date: '2026-04-03', scope: { kind: 'cash' } },
    ]);
  });
  it('a period that can’t be resolved, or none at all: asks which', () => {
    expect(run('How much did I spend at Costco recently?')).toMatchObject({ type: 'clarify', reason: 'unresolved_period' });
    expect(run('How much did I spend at Costco?')).toMatchObject({ type: 'clarify', reason: 'missing_date' });
  });
  it('a required account or amount is missing: asks for it', () => {
    const r = run('Can I spend $45 today?');
    expect(r).toMatchObject({ type: 'clarify', reason: 'missing_account' });
    if (r.type === 'clarify') expect(r.options.map((o) => o.label)).toEqual(['Everyday Checking', 'Joint Checking', 'Rewards Visa']);
    expect(run('Can I afford a new phone?')).toMatchObject({ type: 'clarify', reason: 'missing_amount' });
  });
  it('a name that isn’t in the records is said so, not answered for everything', () => {
    expect(run('How much did I spend at Starbucks in October?')).toMatchObject({ type: 'clarify', reason: 'no_match' });
    expect(run('Spending from Travel Card last month')).toMatchObject({ type: 'clarify', reason: 'no_match' });
  });
  it('past dates where only the future makes sense, and the other way round', () => {
    expect(run('Why is Oct 3 so low?')).toMatchObject({ type: 'clarify', reason: 'past_date', options: [{ query: { intent: 'find_transactions' } }] });
    expect(run('How much did I spend at Costco next month?')).toMatchObject({ type: 'clarify', reason: 'past_date' });
  });
});

describe('unsupported, advice and Capture handoff', () => {
  it('unsupported questions get an honest answer with examples', () => {
    for (const q of ['tell me a joke', 'What is the weather?', '', 'Will Costco raise prices?']) {
      const r = run(q);
      expect(r.type).toBe('unsupported');
      if (r.type === 'unsupported') expect(r.examples).toEqual(SUPPORTED_EXAMPLES);
    }
  });
  it('advice is declined', () => {
    expect(run('Should I pay off my card or save?')).toMatchObject({ type: 'unsupported', message: 'Ask Clarity doesn’t give financial advice. It can tell you what your records and forecast show.' });
  });
  it('a record to add is handed to Capture, which is only opened; nothing is created', () => {
    const before = JSON.stringify(data);
    for (const q of ['I spent $45 at Walmart yesterday', 'Paid 1200 rent today', 'Got paid $2,000 this morning']) {
      const r = run(q);
      expect(r).toMatchObject({ type: 'capture_handoff', actions: [{ kind: 'open_capture', text: q }] });
    }
    expect(JSON.stringify(data)).toBe(before);
    // a question about spending is not a record
    expect(run('How much did I spend at Costco in October?').type).toBe('answer');
  });
  it('parseQuery accepts only known question types and fields (untrusted interpreter output)', () => {
    expect(parseQuery(localAskInterpreter.interpret('What is my Safe to Spend?', TODAY))).toMatchObject({ ok: true, request: { intent: 'safe_to_spend' } });
    for (const bad of [null, 'x', { v: 2, intent: 'spending', rule: 'r', text: 't' }, { v: 1, intent: 'transfer_money', rule: 'r', text: 't' }, { v: 1, intent: 'spending', rule: 'r', text: 't', params: { amountCents: 5 } }, { v: 1, intent: 'insights', rule: 'r', text: 't', params: { insight: 'fraud' } }])
      expect(parseQuery(bad).ok).toBe(false);
  });
});

describe('names are matched against the user’s own records only', () => {
  it('full names, partial distinctive words, plurals and word starts', () => {
    const e = resolveEntities('spending on grocery at Costco from Everyday Checking for Electric', data);
    expect(e.categories.map((m) => m.item.name)).toEqual(['Groceries']);
    expect(e.payees.map((m) => m.item.key)).toEqual(['costco']);
    expect(e.accounts.map((m) => m.item.id)).toEqual(['chk']);
    expect(e.scheduled.map((m) => m.item.name)).toEqual(['Electricity']);
  });
  it('a refund’s payee comes from the purchase it refunds; payees with no records are never invented', () => {
    expect(resolveEntities('Starbucks', data).payees).toEqual([]);
    expect(resolveEntities('Walmart', data).payees).toEqual([]);
  });
  it('words already read as dates or amounts are not read as names', () => {
    const e = resolveEntities('rent on Dec 1', data, [{ start: 8, end: 13 }]);
    expect(e.scheduled.map((m) => m.item.name)).toEqual(['Rent']);
  });
});
