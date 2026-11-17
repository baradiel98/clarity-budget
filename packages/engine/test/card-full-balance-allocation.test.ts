import { describe, expect, it } from 'vitest';
import { FULL_BALANCE_COVERED, formatCents, type RecurringItem } from '@clarity/shared';
import { buildForecast, type Forecast } from '../src/forecast';
import { buildDailyLedger, ledgerDayExplanation } from '../src/ledger';
import { buildDashboard, type EngineInput } from '../src/plan';
import { account, input, rec, tx } from './builders';

/**
 * Several full-balance payments to the same card on the same forecast day pay the same debt (fixed 2026-11-16).
 * Before: each one was sized from the card's balance at the start of the day, so two unrecorded monthly payments
 * (the overdue one and the next) each paid the whole balance and the card ended in credit. Now together they pay
 * what the card owes at the start of the day: the oldest pays it, the later ones pay what is left ($0).
 *
 * Hand-worked setup, both accounts opened Sun, Nov 1, 2026: Checking $3,000.00; Visa owes $0, then charges of
 * $200.00 (Nov 10) and $30.00 (Dec 5). "Card payment": monthly on the 25th from Nov 25, full balance, never recorded.
 */
const since = (d: string) => ({ startDate: d, trackFrom: d });
const chk = account({ id: 'chk', name: 'Checking', openingBalanceCents: 300000, openingDate: '2026-11-01' });
const visa = account({ id: 'card', name: 'Visa', type: 'credit_card', openingBalanceCents: 0, openingDate: '2026-11-01' });
const charges = [tx({ accountId: 'card', date: '2026-11-10', amountCents: -20000, merchant: 'Store' }), tx({ accountId: 'card', date: '2026-12-05', amountCents: -3000, merchant: 'Cafe' })];
const monthlyFull = (id = 'pay', card = 'card', anchor = '2026-11-25'): RecurringItem =>
  rec({ id, name: 'Card payment', kind: 'transfer', accountId: 'chk', toAccountId: card, ...since(anchor), schedule: { freq: 'monthly', interval: 1, day: 25, anchor }, amount: { type: 'card_full_balance' } });
const base = (today: string, extra: Partial<EngineInput> = {}) => input({ today, accounts: [chk, visa], transactions: charges, recurring: [monthlyFull()], ...extra });
const forecast = (i: EngineInput, horizonEnd = '2027-01-31'): Forecast =>
  buildForecast({ today: i.today, horizonEnd, accounts: i.accounts, transactions: i.transactions, recurring: i.recurring, exceptions: i.exceptions, baseCurrency: 'USD', includeEstimatedIncome: true });
/** Every card payment counted on a day: [due date, amount paid, covered by an earlier one]. */
const paymentsOn = (f: Forecast, date: string, name = 'Card payment') =>
  f.days.find((d) => d.date === date)!.events.filter((e) => e.label === name).map((e) => [e.occurrence!.date, e.occurrence!.amountCents, !!e.coveredByEarlierPayment] as const);
const day = (f: Forecast, date: string) => f.days.find((d) => d.date === date)!;

describe('Full-balance card payments on the same day share the card debt', () => {
  it('Sat, Dec 26: the overdue Nov 25 payment pays the $230.00 owed; the overdue Dec 25 one does not pay it again', () => {
    const f = forecast(base('2026-12-26'));
    // owed at the start of Dec 26: $200.00 + $30.00 = $230.00 (was: 2 × $230.00 paid, Visa $230.00 in credit)
    expect(day(f, '2026-12-26').accountStartCents.card).toBe(-23000);
    expect(paymentsOn(f, '2026-12-26')).toEqual([['2026-11-25', 23000, false], ['2026-12-25', 0, true]]);
    expect(day(f, '2026-12-26').accountEndCents).toMatchObject({ chk: 300000 - 23000, card: 0 });
    expect(day(f, '2026-12-26').endCashCents).toBe(277000);
  });

  it('the day after: card purchases after the payment stay owed, and the next payment pays exactly them', () => {
    const streaming = rec({ id: 'stream', name: 'Streaming', kind: 'subscription', accountId: 'card', ...since('2026-12-01'), schedule: { freq: 'monthly', interval: 1, day: 9, anchor: '2026-12-09' }, amount: { type: 'fixed', cents: 1549 } });
    const later = rec({ id: 'gift', name: 'Gift', kind: 'bill', accountId: 'card', ...since('2026-12-28'), schedule: { freq: 'once', date: '2026-12-28' }, amount: { type: 'fixed', cents: 4000 } });
    const f = forecast(base('2026-12-26', { recurring: [monthlyFull(), streaming, later] }));
    // Dec 26: $230.00 paid once; the overdue Dec 9 Streaming charge, counted today after the payments (same-day order
    // unchanged), stays owed: $15.49
    expect(paymentsOn(f, '2026-12-26')).toEqual([['2026-11-25', 23000, false], ['2026-12-25', 0, true]]);
    expect(day(f, '2026-12-26').accountEndCents.card).toBe(-1549);
    // Dec 28 gift $40.00 → owes $55.49; Jan 9 Streaming $15.49 → $70.98, all of it paid on Jan 25 (a later day: sized alone)
    expect(day(f, '2026-12-28').accountEndCents.card).toBe(-5549);
    expect(paymentsOn(f, '2027-01-25')).toEqual([['2027-01-25', 7098, false]]);
    expect(day(f, '2027-01-25').accountEndCents).toMatchObject({ card: 0, chk: 300000 - 23000 - 7098 });
  });

  it('due today with last month unrecorded (Fri, Dec 25): one payment of $230.00, the due-today one $0', () => {
    const f = forecast(base('2026-12-25'));
    expect(paymentsOn(f, '2026-12-25')).toEqual([['2026-11-25', 23000, false], ['2026-12-25', 0, true]]);
    expect(day(f, '2026-12-25').accountEndCents).toMatchObject({ chk: 277000, card: 0 });
  });

  it('weekly full-balance payments, four overdue (Tue, Nov 24): $200.00 paid in total, never more than owed', () => {
    const weekly = rec({ id: 'wk', name: 'Card payment', kind: 'transfer', accountId: 'chk', toAccountId: 'card', ...since('2026-11-02'), schedule: { freq: 'weekly', interval: 1, anchor: '2026-11-02' }, amount: { type: 'card_full_balance' } });
    const f = forecast(base('2026-11-24', { recurring: [weekly] }));
    // Nov 2, 9, 16, 23 are overdue (Nov 30 is next); owed at the start of Nov 24: the Nov 10 $200.00
    const p = paymentsOn(f, '2026-11-24');
    expect(p).toEqual([['2026-11-02', 20000, false], ['2026-11-09', 0, true], ['2026-11-16', 0, true], ['2026-11-23', 0, true]]);
    expect(p.reduce((s, x) => s + x[1], 0)).toBe(20000);
    expect(day(f, '2026-11-24').accountEndCents).toMatchObject({ chk: 280000, card: 0 });
  });

  it('fixed-amount overdue payments are still separate scheduled amounts (unchanged): 2 × $100.00', () => {
    const fixed = rec({ id: 'fx', name: 'Card payment', kind: 'transfer', accountId: 'chk', toAccountId: 'card', ...since('2026-11-25'), schedule: { freq: 'monthly', interval: 1, day: 25, anchor: '2026-11-25' }, amount: { type: 'fixed', cents: 10000 } });
    const f = forecast(base('2026-12-26', { recurring: [fixed] }));
    expect(paymentsOn(f, '2026-12-26')).toEqual([['2026-11-25', 10000, false], ['2026-12-25', 10000, false]]);
    expect(day(f, '2026-12-26').accountEndCents).toMatchObject({ chk: 280000, card: -3000 });
  });

  it('a single overdue full-balance payment is unchanged (Tue, Dec 1): it pays the $200.00 owed', () => {
    const f = forecast(base('2026-12-01'));
    expect(paymentsOn(f, '2026-12-01')).toEqual([['2026-11-25', 20000, false]]);
    expect(day(f, '2026-12-01').accountEndCents).toMatchObject({ chk: 280000, card: 0 });
    expect(f.days.flatMap((d) => d.events).some((e) => e.coveredByEarlierPayment)).toBe(false);
  });

  it('full-balance payments on different future dates are each sized from their own day (Fri, Nov 13)', () => {
    const f = forecast(base('2026-11-13'));
    // Nov 25 pays the $200.00 then owed; Dec 25 pays the Dec 5 $30.00; Jan 25 nothing is owed
    expect(paymentsOn(f, '2026-11-25')).toEqual([['2026-11-25', 20000, false]]);
    expect(paymentsOn(f, '2026-12-25')).toEqual([['2026-12-25', 3000, false]]);
    expect(paymentsOn(f, '2027-01-25')).toEqual([['2027-01-25', 0, false]]);
    expect(f.days.flatMap((d) => d.events).some((e) => e.coveredByEarlierPayment)).toBe(false);
  });

  it('separate cards are allocated separately: Visa $230.00 and Store card $80.00, each paid once', () => {
    const store = account({ id: 'card2', name: 'Store card', type: 'credit_card', openingBalanceCents: -8000, openingDate: '2026-11-01' });
    const f = forecast(base('2026-12-26', { accounts: [chk, visa, store], recurring: [monthlyFull(), monthlyFull('pay2', 'card2')] }));
    const evs = day(f, '2026-12-26').events.filter((e) => e.label === 'Card payment').map((e) => [e.occurrence!.toAccountId, e.occurrence!.date, e.occurrence!.amountCents, !!e.coveredByEarlierPayment]);
    expect(evs).toEqual([
      ['card', '2026-11-25', 23000, false], ['card2', '2026-11-25', 8000, false],
      ['card', '2026-12-25', 0, true], ['card2', '2026-12-25', 0, true],
    ]);
    expect(day(f, '2026-12-26').accountEndCents).toMatchObject({ chk: 300000 - 23000 - 8000, card: 0, card2: 0 });
  });

  it('the $0 payment stays visible, never as −$0.00, with "Covered by an earlier full-balance payment"', () => {
    const i = base('2026-12-26');
    const dec25 = <E extends { occurrence?: { date: string } }>(es: readonly E[]) => es.find((e) => e.occurrence?.date === '2026-12-25');
    // all spendable cash and each account's own view keep it, with the note
    for (const scope of [{ kind: 'cash' } as const, { kind: 'account', accountId: 'chk' } as const, { kind: 'account', accountId: 'card' } as const]) {
      const ledger = buildDailyLedger(i, scope);
      const today = ledger.days.find((d) => d.date === '2026-12-26')!;
      const e = dec25(today.entries)!;
      expect(e).toMatchObject({ label: 'Card payment', deltaCents: 0, coveredByEarlierPayment: true, basis: 'overdue' });
      expect(e.notes).toContain(FULL_BALANCE_COVERED);
      expect(formatCents(e.deltaCents, 'USD', { sign: 'always' })).toBe('$0.00');
      // Day details lists it as information with the note
      const ex = ledgerDayExplanation(i, ledger, '2026-12-26')!;
      const line = ex.lines.filter((l) => l.label === 'Card payment').find((l) => l.kind === 'info')!;
      expect(line.note).toContain(FULL_BALANCE_COVERED);
    }
    expect(FULL_BALANCE_COVERED).toBe('Covered by an earlier full-balance payment');
    // Home and Planning's past-due list: still listed, $0, a payment from cash (not "charged to a card"), with the flag
    const up = buildDashboard(i).upcoming.filter((u) => u.label === 'Card payment');
    expect(up.map((u) => [u.date, u.cents, u.affectsCash, !!u.coveredByEarlierPayment])).toEqual([['2026-11-25', -23000, true, false], ['2026-12-25', 0, true, true]]);
  });
});
