import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '@clarity/shared';
import { ask, captureTextWith, checkHandoff, handoffOf, type PendingHandoff } from '../src';
import { askWorkspace, ctxOf, TODAY } from './fixture';

/**
 * Phase 7D: the handoffs an Ask answer offers, built only from what Ask resolved, and the checks that refuse an
 * out-of-date or no-longer-valid handoff (fixture: today Tue, Nov 17, 2026; see fixture.ts).
 */
const data = askWorkspace();
const ctx = ctxOf(data);
const now = (d: WorkspaceData = data, revision: string | null = 'rev-1', today = TODAY) => ({ data: d, today, revision });
const of = (q: string) => { const p = handoffOf(ask(q, ctx)); if (!p) throw new Error(`no handoff for ${q}`); return p; };

describe('handoffOf: only resolved values, never a guess', () => {
  it('Capture: the original sentence, unchanged', () => {
    const q = 'I spent $45 at Walmart yesterday';
    expect(of(q)).toEqual({ handoff: { kind: 'capture', text: q }, asOf: { today: TODAY, revision: 'rev-1' } });
  });
  it('What-if: each operation keeps its own type and fields (purchases get no made-up label)', () => {
    expect(of('What if I spend $300 on Friday from Everyday Checking?').handoff).toEqual({ kind: 'what_if', edit: { id: 'ask_whatif_1', kind: 'purchase', accountId: 'chk', date: '2026-11-20', amountCents: 30000, label: '' } });
    expect(of('What if I get $500 on Dec 5 into Joint Checking?').handoff).toEqual({ kind: 'what_if', edit: { id: 'ask_whatif_1', kind: 'income', accountId: 'joint', date: '2026-12-05', amountCents: 50000, label: '' } });
    expect(of('What if I skip Electricity?').handoff).toEqual({ kind: 'what_if', edit: { id: 'ask_whatif_1', kind: 'skip', recurringId: 'r_elec', originalDate: '2026-11-18' } });
    expect(of('What if I move Rent to Dec 4?').handoff).toEqual({ kind: 'what_if', edit: { id: 'ask_whatif_1', kind: 'move', recurringId: 'r_rent', originalDate: '2026-12-01', newDate: '2026-12-04' } });
    expect(of('What if Electricity is $150?').handoff).toEqual({ kind: 'what_if', edit: { id: 'ask_whatif_1', kind: 'setAmount', recurringId: 'r_elec', originalDate: '2026-11-18', amountCents: 15000 } });
  });
  it('Can I afford?: amount, date and account exactly as resolved', () => {
    expect(of('Can I afford $300 on Friday from Everyday Checking?').handoff).toEqual({ kind: 'afford', amountCents: 30000, date: '2026-11-20', accountId: 'chk' });
  });
  it('nothing for other answers, clarifications or refusals (an ambiguous account is asked about, not handed over)', () => {
    for (const q of ['What is my Safe to Spend?', 'Can I spend $45 today?', 'What if I spend $45 today?', 'tell me a joke', 'How much did I spend last month in dollars?']) expect([q, handoffOf(ask(q, ctx))]).toEqual([q, null]);
    // a transfer or a two-change scenario is never handed over (Ask doesn't build them; checked anyway)
    const r = ask('What if I skip Electricity?', ctx);
    if (r.type !== 'answer' || r.query.intent !== 'what_if') throw new Error('x');
    expect(handoffOf({ ...r, query: { intent: 'what_if', edits: [{ id: 't', kind: 'transfer', fromAccountId: 'chk', toAccountId: 'sav', date: TODAY, amountCents: 100, label: '' }] } })).toBeNull();
    expect(handoffOf({ ...r, query: { intent: 'what_if', edits: [r.query.edits[0]!, r.query.edits[0]!] } })).toBeNull();
  });
});

describe('checkHandoff: refused when out of date or no longer valid', () => {
  const ok = (p: PendingHandoff, n = now()) => expect(checkHandoff(p, n)).toEqual({ ok: true, handoff: p.handoff });
  const refused = (p: PendingHandoff, reason: 'stale' | 'invalid', n = now()) => expect(checkHandoff(p, n)).toEqual({ ok: false, reason });
  const purchase = () => of('What if I spend $300 on Friday from Everyday Checking?');
  const skip = () => of('What if I skip Electricity?');
  const afford = () => of('Can I afford $300 on Friday from Everyday Checking?');

  it('valid as asked', () => { ok(purchase()); ok(skip()); ok(afford()); ok(of('I spent $45 at Walmart yesterday')); ok(of('What if I move Rent to Dec 4?')); });
  it('another workspace revision or another day: stale', () => {
    for (const p of [purchase(), skip(), afford(), of('I spent $45 at Walmart yesterday')]) {
      refused(p, 'stale', now(data, 'rev-2'));
      refused(p, 'stale', now(data, 'rev-1', '2026-11-18'));
      refused(p, 'stale', now(data, null)); // a different (e.g. replaced) workspace
    }
  });
  const without = (f: (d: WorkspaceData) => WorkspaceData) => f(askWorkspace());
  it('a deleted, archived or other-currency account: invalid', () => {
    const gone = without((d) => ({ ...d, accounts: d.accounts.filter((a) => a.id !== 'chk') }));
    const archived = without((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === 'chk' ? { ...a, archived: true } : a)) }));
    const euro = without((d) => ({ ...d, accounts: d.accounts.map((a) => (a.id === 'chk' ? { ...a, currency: 'EUR' } : a)) }));
    for (const d of [gone, archived, euro]) { refused(purchase(), 'invalid', now(d)); refused(afford(), 'invalid', now(d)); }
  });
  it('a deleted scheduled item, or an occurrence already recorded as paid: invalid', () => {
    refused(skip(), 'invalid', now(without((d) => ({ ...d, recurring: d.recurring.filter((r) => r.id !== 'r_elec') }))));
    const paid = without((d) => ({ ...d, transactions: [...d.transactions, { ...d.transactions.find((t) => t.id === 't20')!, id: 'paid', date: '2026-11-17', occurrenceRef: { recurringId: 'r_elec', originalDate: '2026-11-18' } }] }));
    refused(skip(), 'invalid', now(paid));
    refused(of('What if Electricity is $150?'), 'invalid', now(paid));
  });
  it('values the destination form would not accept: invalid', () => {
    const p = purchase();
    refused({ ...p, handoff: { kind: 'what_if', edit: { ...(p.handoff as unknown as { edit: object }).edit, date: '2026-11-16' } } } as PendingHandoff, 'invalid'); // in the past
    refused({ ...p, handoff: { kind: 'what_if', edit: { ...(p.handoff as unknown as { edit: object }).edit, date: '2027-12-01' } } } as PendingHandoff, 'invalid'); // beyond the forecast
    const m = of('What if I move Rent to Dec 4?');
    refused({ ...m, handoff: { kind: 'what_if', edit: { ...(m.handoff as unknown as { edit: object }).edit, newDate: '2028-01-01' } } } as PendingHandoff, 'invalid');
    const a = afford();
    refused({ ...a, handoff: { kind: 'afford', amountCents: 0 } }, 'invalid');
    refused({ ...a, handoff: { kind: 'afford', date: '2026-11-01' } }, 'invalid');
    ok({ ...a, handoff: { kind: 'afford', amountCents: 500 } }); // missing fields are left for the user, never filled in
    refused({ ...a, handoff: { kind: 'capture', text: '   ' } }, 'invalid');
  });
});

describe('Capture text box', () => {
  it('the sentence as written; text already in the box is kept above it', () => {
    expect(captureTextWith('', 'I spent $45 at Walmart')).toBe('I spent $45 at Walmart');
    expect(captureTextWith('Lunch $12  \n', 'I spent $45 at Walmart')).toBe('Lunch $12\nI spent $45 at Walmart');
  });
});
