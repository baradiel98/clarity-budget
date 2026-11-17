import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace, engineInput } from '@clarity/data';
import { buildDailyLedger, buildDashboard, buildForecast, computeSafeToSpend, lowestBetween, planningWindowEnd, type LedgerScope } from '@clarity/engine';
import type { RecurringItem, Transaction, WorkspaceData } from '@clarity/shared';
import { buildLowPointExplanation, LOW_ESTIMATES } from '../src';
import { insightsWorkspace } from './fixtures/workspace';

/**
 * Phase 6C: the low-point explanation shows the ledger's own figures. Sample data (Fri, Nov 13, 2026), all spendable
 * cash, hand-worked (Planning counts estimated income): start $2,871.23; Electricity Nov 18 −$91.40 (estimated);
 * Paycheck Nov 19 +$1,860.00; Phone Nov 22 −$65.00; Card payment Nov 25 −$253.41 (estimated, full balance);
 * Savings Nov 30 −$250.00; Rent Dec 1 −$1,450.00 → lowest $2,621.42 on Tue, Dec 1 (nothing comes in that day).
 */
const TODAY = '2026-11-13';
const NOW = Date.UTC(2026, 10, 13);
const sample = () => buildDemoWorkspace(TODAY, NOW);
const view = (data: WorkspaceData, scope: LedgerScope = { kind: 'cash' }, today = TODAY, name = 'All spendable cash') => {
  const input = engineInput(data, today);
  const ledger = buildDailyLedger(input, scope);
  return { input, ledger, v: buildLowPointExplanation(ledger, name) };
};
const planningForecast = (data: WorkspaceData, today: string) => {
  const i = engineInput(data, today);
  return buildForecast({ today, horizonEnd: planningWindowEnd(i), accounts: i.accounts, transactions: i.transactions, recurring: i.recurring, exceptions: i.exceptions, baseCurrency: i.baseCurrency, includeEstimatedIncome: true });
};

describe('low point (all spendable cash)', () => {
  it('positive low: the engine\'s lowestBetween date and amount; the items before it in date order', () => {
    const { v } = view(sample());
    const f = planningForecast(sample(), TODAY);
    const e = lowestBetween(f, TODAY, f.horizonEnd)!;
    expect(v.state).toBe('ready');
    expect([v.low!.date, v.low!.cents]).toEqual([e.date, e.cents]);
    expect(v.low).toMatchObject({ date: '2026-12-01', cents: 262142, text: '$2,621.42', shortfall: false, headline: 'Lowest projected balance: $2,621.42 on Tue, Dec 1' });
    expect(v.startText).toBe('$2,871.23');
    expect(v.contributors.map((c) => [c.dateText, c.label, c.deltaText, c.basisLabel])).toEqual([
      ['Nov 18', 'Electricity', '−$91.40', 'Estimated'],
      ['Nov 19', 'Paycheck', '+$1,860.00', 'Scheduled'],
      ['Nov 22', 'Phone', '−$65.00', 'Scheduled'],
      ['Nov 25', 'Card payment', '−$253.41', 'Estimated'],
      ['Nov 30', 'Savings', '−$250.00', 'Scheduled'],
      ['Dec 1', 'Rent', '−$1,450.00', 'Scheduled'],
    ]);
    // the ledger's own running balances lead exactly to the low (a check of the list; nothing is summed for display)
    expect(v.startCents + v.contributors.reduce((s, c) => s + c.deltaCents, 0)).toBe(v.low!.cents);
    expect(v.contributors.at(-1)!.balanceAfterText).toBe('$2,621.42');
    // every contribution is the engine's: the same events lowestBetween lists (obligations through the low day, income before it)
    expect(v.contributors.map((c) => c.key).sort()).toEqual([...e.obligations, ...e.incomeBefore].map((x) => x.id).sort());
    expect(v.largest.map((l) => l.replace(/\u2060/g, ''))).toEqual([
      'The largest amounts going out before then: Rent, −$1,450.00 on Tue, Dec 1; Card payment, −$253.41 on Wed, Nov 25 (estimated); Savings, −$250.00 on Mon, Nov 30.',
      'The largest amounts coming in before then: Paycheck, +$1,860.00 on Thu, Nov 19.',
    ]);
    expect(v.notes).toContain(LOW_ESTIMATES);
    expect(v.days).toEqual(['2026-11-18', '2026-11-19', '2026-11-22', '2026-11-25', '2026-11-30', '2026-12-01']);
  });

  it('traceable: scheduled items carry their schedule id and due date; a planned transaction its id', () => {
    const d = sample();
    const chk = d.accounts.find((a) => a.name === 'Everyday Checking')!;
    const base = d.transactions.find((t) => t.accountId === chk.id && t.kind === 'expense' && !t.occurrenceRef)!;
    const planned = { ...base, id: 'tx_planned_1', date: '2026-11-20', merchant: 'Dentist', amountCents: -12000, occurrenceRef: undefined } as Transaction;
    const { v } = view({ ...d, transactions: [...d.transactions, planned] });
    const rent = d.recurring.find((r) => r.name === 'Rent')!;
    expect(v.contributors.find((c) => c.label === 'Rent')!.source).toEqual({ kind: 'scheduled', recurringId: rent.id, name: 'Rent', dueDate: '2026-12-01' });
    const dentist = v.contributors.find((c) => c.label === 'Dentist')!;
    expect(dentist).toMatchObject({ basisLabel: 'Planned', deltaText: '−$120.00', source: { kind: 'transaction', transactionId: 'tx_planned_1' } });
    expect(v.low!.cents).toBe(262142 - 12000);
  });

  it('shortfall: viewed Sun, Jan 10, 2027, the low is today, −$1,094.98 (two past-due bills each month counted today)', () => {
    const { v } = view(sample(), { kind: 'cash' }, '2027-01-10');
    const f = planningForecast(sample(), '2027-01-10');
    const e = lowestBetween(f, '2027-01-10', f.horizonEnd)!;
    expect([v.low!.date, v.low!.cents]).toEqual([e.date, e.cents]);
    expect(v.low).toMatchObject({ date: '2027-01-10', cents: -109498, shortfall: true, headline: 'Projected to be $1,094.98 below zero on Sun, Jan 10' });
    expect(v.contributors.every((c) => c.date === '2027-01-10')).toBe(true);
    expect(v.contributors.filter((c) => c.basisLabel === 'Past due, counted today').length).toBeGreaterThan(0);
    expect(v.startCents + v.contributors.reduce((s, c) => s + c.deltaCents, 0)).toBe(-109498);
  });
});

describe('one account', () => {
  it('Everyday Checking: the ledger\'s own low for that account, and its items', () => {
    const d = sample();
    const chk = d.accounts.find((a) => a.name === 'Everyday Checking')!;
    const { v, ledger } = view(d, { kind: 'account', accountId: chk.id }, TODAY, chk.name);
    const min = Math.min(...ledger.days.map((x) => x.lowCents));
    expect(v.low!.cents).toBe(min);
    expect(v.low!.date).toBe(ledger.days.find((x) => x.lowCents === min)!.date);
    expect(v.scopeName).toBe('Everyday Checking');
    expect(v.startCents + v.contributors.reduce((s, c) => s + c.deltaCents, 0)).toBe(v.low!.cents);
  });

  it('a card has no lowest balance to explain', () => {
    const d = sample();
    const visa = d.accounts.find((a) => a.type === 'credit_card')!;
    expect(view(d, { kind: 'account', accountId: visa.id }, TODAY, visa.name).v.state).toBe('card');
  });

  it('currencies stay separate: a euro account is explained in euros; its bill is not in all spendable cash', () => {
    const d = insightsWorkspace();
    const eur = d.accounts.find((a) => a.currency === 'EUR')!;
    const bill: RecurringItem = { ...d.recurring.find((r) => r.name === 'Phone')!, id: 'rec_eur_bill', name: 'Hausverwaltung', accountId: eur.id, categoryId: null, schedule: { freq: 'once', date: '2026-11-20' }, amount: { type: 'fixed', cents: 30000 } };
    const data = { ...d, recurring: [...d.recurring, bill] };
    const { v } = view(data, { kind: 'account', accountId: eur.id }, TODAY, eur.name);
    expect(v.currency).toBe('EUR');
    expect(v.contributors.map((c) => [c.label, c.deltaText])).toEqual([['Hausverwaltung', '−€300.00']]);
    expect(v.largest[0]).toBe('The largest amounts going out before then: Hausverwaltung, −\u2060€300.00 on Fri, Nov 20.');
    expect(v.low!.text).toMatch(/^€/);
    expect(JSON.stringify(v)).not.toContain('$');
    expect(view(data).v.contributors.some((c) => c.label === 'Hausverwaltung')).toBe(false);
  });
});

describe('no meaningful low point', () => {
  const bare = (): WorkspaceData => {
    const d = sample();
    const chk = d.accounts.find((a) => a.name === 'Everyday Checking')!;
    return { ...d, accounts: [chk], transactions: [], recurring: [], exceptions: [] };
  };
  it('nothing scheduled → an honest empty state, not an insight', () => {
    const { v } = view(bare());
    expect(v.state).toBe('nothing_scheduled');
    expect(v.low).toBeUndefined();
    expect(v.contributors).toEqual([]);
  });
  it('only income scheduled → the balance never goes below today\'s', () => {
    const d = bare();
    const pay: RecurringItem = { ...sample().recurring.find((r) => r.kind === 'income')!, accountId: d.accounts[0]!.id };
    expect(view({ ...d, recurring: [pay] }).v.state).toBe('no_drop');
  });
});

it('opening the explanation changes nothing: stored data and engine results are identical', () => {
  const d = sample();
  const before = JSON.stringify(d);
  const i = engineInput(d, TODAY);
  const sts = computeSafeToSpend(i);
  const dash = JSON.stringify(buildDashboard(i));
  view(d);
  view(d, { kind: 'account', accountId: d.accounts[0]!.id });
  expect(JSON.stringify(d)).toBe(before);
  expect(computeSafeToSpend(engineInput(d, TODAY))).toEqual(sts);
  expect(JSON.stringify(buildDashboard(engineInput(d, TODAY)))).toBe(dash);
});
