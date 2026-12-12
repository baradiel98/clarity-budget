import { describe, expect, it } from 'vitest';
import { engineInput } from '@clarity/data';
import { balanceOnDate } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import { answer, ask, isStale, NOT_VERIFIED, validateResponse, type AnswerResponse, type Query } from '../src';
import { askWorkspace, ctxOf, TODAY } from './fixture';

/**
 * Phase 7A: response integrity (mutation tests: each tampered answer must be rejected), financial basis and date
 * handling, staleness, determinism and read-only behaviour.
 */
const data = askWorkspace();
const ctx = ctxOf(data);
const oct = { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' };
const get = (q: Query): AnswerResponse => {
  const r = answer(q, ctx);
  if (r.type !== 'answer') throw new Error(r.type);
  return r;
};
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;
const spending = () => get({ intent: 'spending', period: oct, filters: {}, currency: 'USD', measure: 'spending' });
const rejects = (r: AnswerResponse, pattern: RegExp) => {
  const v = validateResponse(r, data);
  expect(v.ok).toBe(false);
  expect(v.issues.join(' | ')).toMatch(pattern);
};

describe('validateResponse rejects tampered answers', () => {
  it('the untampered answer passes', () => expect(validateResponse(spending(), data)).toEqual({ ok: true, issues: [] }));
  it('a total that doesn’t match its components', () => { const r = clone(spending()); r.facts[0]!.cents += 1; rejects(r, /add up to 150700, the figure is 150701/); });
  it('a component that doesn’t match its record', () => { const r = clone(spending()); r.reconciliations[0]!.components[0]!.cents += 100; rejects(r, /but the record gives/); });
  it('a partial list presented as complete', () => { const r = clone(spending()); r.reconciliations[0]!.components.pop(); rejects(r, /add up to/); });
  it('a card payment (transfer) counted as spending', () => {
    const r = clone(spending()); r.reconciliations[0]!.components.push({ transactionId: 't5a', cents: 8000 }); r.facts[0]!.cents += 8000; r.evidence.push({ kind: 'transaction', id: 't5a' });
    rejects(r, /t5a doesn't count under this rule/);
  });
  it('a euro purchase added to a dollar total', () => {
    const r = clone(spending()); r.reconciliations[0]!.components.push({ transactionId: 't8', cents: 4000 }); r.facts[0]!.cents += 4000; r.evidence.push({ kind: 'transaction', id: 't8' });
    rejects(r, /t8 is in another currency/);
  });
  it('a fact in another currency without being kept apart', () => { const r = clone(spending()); r.facts[1]!.currency = 'EUR'; rejects(r, /EUR in a USD answer/); });
  it('an invented transaction as evidence', () => { const r = clone(spending()); r.evidence.push({ kind: 'transaction', id: 'tx_made_up' }); rejects(r, /tx_made_up doesn't exist/); });
  it('a scheduled date that isn’t one', () => { const r = clone(spending()); r.evidence.push({ kind: 'occurrence', recurringId: 'r_rent', originalDate: '2026-12-02' }); rejects(r, /isn't scheduled on 2026-12-02/); });
  it('money written into template text instead of a Fact', () => { const r = clone(spending()); r.lines.push(['You also spent $12.00 elsewhere.']); rejects(r, /money written as text/); });
  it('a figure carried but never shown', () => { const r = clone(spending()); r.facts.push({ ...r.facts[0]!, id: 'f99' }); rejects(r, /f99 .* is never shown/); });
  it('non-integer cents', () => { const r = clone(spending()); r.facts[1]!.cents = 0.5; rejects(r, /not integer cents/); });
  it('a wrong difference', () => {
    const r = clone(get({ intent: 'compare', a: oct, b: { from: '2026-09-01', to: '2026-09-30', label: 'September 2026' }, filters: {}, currency: 'USD', measure: 'spending' }));
    r.facts.find((f) => f.label === 'Difference')!.cents += 1; rejects(r, /isn't 11901/);
  });
  it('claims that an action was completed', () => {
    for (const claim of ['I’ve saved this purchase.', 'Your transfer has been scheduled.', 'Done.', 'Clarity has recorded it.', 'The payment was saved.']) {
      const r = clone(spending()); r.caveats.push(claim); rejects(r, /claims an action was completed/);
    }
    const ok = clone(spending()); ok.caveats.push('Nothing was saved: this What-if was calculated on a temporary copy of your data.');
    expect(validateResponse(ok, data).ok).toBe(true);
    // Phase 20b: the same claims in Spanish are rejected; the Spanish "nothing was saved" wording is not a claim
    for (const claim of ['He guardado esta compra.', 'Tu transferencia ha sido programada.', 'Listo.', 'Clarity registró el pago.', 'Se guardó el pago.', 'Ya quedó registrado.']) {
      const r = clone(spending()); r.caveats.push(claim); rejects(r, /claims an action was completed/);
    }
    for (const safe of ['No se guardó nada: esta simulación se calculó en una copia temporal de tus datos.', 'Hipotético. No se guardó nada.', 'No se registró nada.', '1 suscripción programada en Planificación.']) {
      const r = clone(spending()); r.caveats.push(safe);
      expect([safe, validateResponse(r, data).ok]).toEqual([safe, true]);
    }
  });
  it('ask() never returns an answer that fails validation', () => {
    const broken: WorkspaceData = { ...data, transactions: data.transactions.filter((t) => t.id !== 't2') };
    const r = ask('How much did I spend at Costco in October?', ctxOf(data));
    expect(r.type).toBe('answer');
    // the same answer checked against other data (t2 gone) fails, so it would be replaced by the honest message
    expect(validateResponse(r, broken).ok).toBe(false);
    expect(NOT_VERIFIED).toMatch(/couldn’t verify/);
  });
});

describe('financial basis and dates', () => {
  it('a past date never uses the forecast (balanceOnDate would return today’s projection)', () => {
    const r = get({ intent: 'balance_on', date: '2026-11-01', scope: { kind: 'cash' } });
    const f = r.facts.find((x) => x.label === 'Spendable cash')!;
    expect(f).toMatchObject({ basis: 'recorded', source: 'engine.cashHistory', date: '2026-11-01' });
    expect(f.cents).toBe(110500 - 0 + 0); // Nov 1: chk 905.00 + joint 200.00
    expect(balanceOnDate(engineInput(data, TODAY), '2026-11-01').date).toBe(TODAY); // what the forecast would have said instead
    expect(f.cents).not.toBe(balanceOnDate(engineInput(data, TODAY), '2026-11-01').cents);
  });
  it('a history-only transaction before a later confirmed balance makes that day "not shown", never a wrong figure', () => {
    const d: WorkspaceData = { ...data, accounts: data.accounts.map((a) => (a.id === 'chk' ? { ...a, balanceConfirmedDate: '2026-11-01' } : a)), transactions: data.transactions.map((t) => (t.id === 't7' ? { ...t, includedInBalance: true } : t)) };
    const r = answer({ intent: 'balance_on', date: '2026-10-31', scope: { kind: 'cash' } }, ctxOf(d));
    expect(r.type === 'answer' && r.facts.map((f) => f.label)).toEqual(['Joint Checking']);
  });
  it('estimated income is labelled Estimated, never confirmed', () => {
    const d: WorkspaceData = { ...data, recurring: data.recurring.map((r) => (r.id === 'r_pay' ? { ...r, amount: { type: 'variable', cents: 200000 } } : r)) };
    const r = answer({ intent: 'next_income' }, ctxOf(d));
    expect(r.type === 'answer' && r.facts[0]!.basis).toBe('estimated');
    expect(r.type === 'answer' && r.caveats).toContain('Estimated income isn’t counted in Safe to Spend.');
  });
  it('pending and planned records carry their own basis', () => {
    const r = get({ intent: 'find_transactions', period: { from: '2026-11-01', to: '2026-11-30', label: 'November 2026' }, filters: { payeeKey: 'costco' }, type: 'all' });
    expect(r.facts.map((f) => [f.date, f.basis])).toEqual([['2026-11-20', 'scheduled'], ['2026-11-16', 'recorded'], ['2026-11-03', 'pending']]);
  });
  it('every fact in every answer has integer cents, a currency, a basis and a source', () => {
    for (const q of ['What is my balance?', 'What is my Safe to Spend?', 'How much did I spend at Costco in October?', 'How is my budget this month?', 'When is Rent due?', 'What if I skip Electricity?']) {
      const r = ask(q, ctx);
      if (r.type !== 'answer') throw new Error(q);
      for (const f of r.facts) expect(Number.isSafeInteger(f.cents) && !!f.currency && !!f.basis && !!f.source).toBe(true);
      expect(r.asOf).toEqual({ today: TODAY, revision: 'rev-1' });
    }
  });
});

describe('staleness, determinism, read-only', () => {
  const QUESTIONS = ['What is my balance?', 'What was my balance on Oct 31?', 'What is my Safe to Spend?', 'How much did I spend at Costco in October?', 'How much did I spend on Groceries in October?',
    'How is my budget this month?', 'Show transactions at Costco this month', 'How many purchases at Costco last month?', 'When is Rent due?', 'What bills are due this week?',
    'What if I spend $300 on Friday from Everyday Checking?', 'Can I afford $300 on Friday from Everyday Checking?', 'What happens on Dec 1?', 'What is my lowest projected balance?', 'Is there any unusual activity?', 'Do I need a backup?'];

  it('an answer is stale once the workspace revision or the day changes', () => {
    const r = ask('What is my balance?', ctx);
    expect(isStale(r, { revision: 'rev-1', today: TODAY })).toBe(false);
    expect(isStale(r, { revision: 'rev-2', today: TODAY })).toBe(true);
    expect(isStale(r, { revision: 'rev-1', today: '2026-11-18' })).toBe(true);
  });
  it('the same answers whatever the order of the transactions', () => {
    const shuffled = { ...data, transactions: [...data.transactions].reverse() };
    const mid = { ...data, transactions: [...data.transactions.slice(9), ...data.transactions.slice(0, 9)] };
    for (const q of QUESTIONS) {
      const r = ask(q, ctx);
      expect([q, ask(q, ctxOf(shuffled))]).toEqual([q, r]);
      expect([q, ask(q, ctxOf(mid))]).toEqual([q, r]);
    }
  });
  it('never changes the workspace: every question runs on deeply frozen data', () => {
    const freeze = <T,>(o: T): T => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
    const frozen = freeze(askWorkspace());
    const before = JSON.stringify(frozen);
    for (const q of [...QUESTIONS, 'What if I skip Electricity?', 'What if I move Rent to Jan 4?', 'I spent $45 at Walmart yesterday']) expect(() => ask(q, ctxOf(frozen))).not.toThrow();
    expect(JSON.stringify(frozen)).toBe(before);
  });
  it('demo mode is labelled', () => {
    const r = ask('What is my balance?', ctxOf(data, { demo: true, revision: null }));
    expect(r.type === 'answer' && r.caveats).toContain('This is sample data (demo mode).');
    expect(r.asOf.revision).toBeNull();
  });
  it('suggested actions only navigate or pre-fill; none is labelled as done', () => {
    for (const q of QUESTIONS) {
      const r = ask(q, ctx);
      const actions = r.type === 'answer' || r.type === 'capture_handoff' ? r.actions : [];
      for (const a of actions) {
        expect(a.kind).toMatch(/^open_/);
        expect(a.label).not.toMatch(/\b(saved|recorded|added|paid|done)\b/i);
      }
    }
  });
});
