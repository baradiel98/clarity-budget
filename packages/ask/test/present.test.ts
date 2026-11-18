import { describe, expect, it } from 'vitest';
import { answer, ask, askAnnouncement, ASK_UI, evidenceRecords, explanationFor, lineText, workingActions, type AnswerResponse } from '../src';
import { ctxOf, askWorkspace, TODAY } from './fixture';

/** Phase 7C: the presentation helpers shared by the web and mobile screens (no figure is calculated here). */
const data = askWorkspace();
const ctx = ctxOf(data);
const get = (q: string) => { const r = ask(q, ctx); if (r.type !== 'answer') throw new Error(r.type); return r as AnswerResponse; };

describe('shared presentation', () => {
  it('lineText and the announcement use the Facts’ own amounts', () => {
    const r = get('What is my Safe to Spend?');
    expect(lineText(r.headline, r.facts)).toBe('Safe to Spend is $812.50 through Dec 31.');
    expect(askAnnouncement(r)).toBe('Answer: Safe to Spend is $812.50 through Dec 31.');
    expect(askAnnouncement(ask('tell me a joke', ctx))).toMatch(/^Not answered: /);
    expect(askAnnouncement(ask('I spent $45 at Walmart yesterday', ctx))).toMatch(/^Not a question: /);
  });

  it('records: transactions as they are now (status, account, currency); a deleted one is said to be gone', () => {
    const r = get('Show transactions at Costco this month');
    const rows = evidenceRecords(r.evidence, data, TODAY);
    expect(rows.map((x) => x.meta)).toEqual(['Nov 20 · Everyday Checking · Planned', 'Nov 16 · Everyday Checking · Recorded', 'Nov 3 · Everyday Checking · Pending']);
    expect(rows[0]).toMatchObject({ cents: -10000, currency: 'USD' });
    const gone = evidenceRecords(r.evidence, { ...data, transactions: data.transactions.filter((t) => t.id !== 't12') }, TODAY);
    expect(gone[1]).toMatchObject({ missing: true, title: 'A record that is no longer in Clarity' });
  });

  it('working actions: never the 7D handoffs; explanation only when current and named by the evidence; Transactions per platform', () => {
    const sts = get('What is my Safe to Spend?');
    expect(workingActions(sts, false, { transactionsLink: 'none' }).map((a) => a.kind)).toEqual(['open_explain']);
    expect(workingActions(sts, true, { transactionsLink: 'none' })).toEqual([]);
    const spend = get('How much did I spend at Costco in October?');
    expect(workingActions(spend, false, { transactionsLink: 'filtered' }).map((a) => a.kind)).toEqual(['open_transactions']);
    expect(workingActions(spend, false, { transactionsLink: 'none' })).toEqual([]);
    const byAccount = answer({ intent: 'spending', period: { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' }, filters: { accountId: 'chk' }, currency: 'USD', measure: 'spending' }, ctx) as AnswerResponse;
    expect(workingActions(byAccount, false, { transactionsLink: 'filtered' })).toEqual([]); // the Transactions screen has no account link
    const w = get('What if I skip Electricity?');
    expect(w.actions.map((a) => a.kind)).toContain('open_what_if');
    expect(workingActions(w, false, { transactionsLink: 'filtered' }).map((a) => a.kind)).not.toContain('open_what_if');
  });

  it('explanationFor returns the engine’s own explanation for the target', () => {
    expect(explanationFor('safe_to_spend', data, TODAY)!.resultCents).toBe(81250);
    expect(explanationFor({ day: '2026-12-01', scope: { kind: 'cash' } }, data, TODAY)).not.toBeNull();
    expect(ASK_UI.whatIf).toBe('Hypothetical. Nothing was saved.');
  });
});
