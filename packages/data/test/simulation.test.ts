import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canIAfford } from '@clarity/engine';
import { createNobleProvider } from '@clarity/security/noble';
import type { WorkspaceData } from '@clarity/shared';
import {
  applyOps, applyScenario, createRecurring, disallowedOps, editOps, engineInput, evaluate, MemoryAdapter, scenarioIdFactory, simulate, validateScenario,
  WorkspaceStore, type Op, type ScenarioEdit,
} from '../src';
import { Book } from './fixtures/settlement-harness';

/**
 * Phase 5B.1: what-if simulations. Expected figures are worked out by hand in the comments (today Mon, Nov 16, 2026;
 * reserve $0; with no income the Safe to Spend horizon is the end of next month, Dec 31, and so is the Planning window).
 */
const TODAY = '2026-11-16';
const NOW = Date.UTC(2026, 10, 16, 12);
function book(accounts: [string, 'checking' | 'savings' | 'credit_card', number][]) {
  const b = new Book(); b.at('2026-11-01');
  const ids = accounts.map(([n, t, c]) => b.acct(n, t, c));
  return { b, ids };
}
function rec(b: Book, name: string, kind: string, accountId: string, amount: object, day: number | 'last', extra: object = {}) {
  const r = createRecurring(b.ctx(), { name, kind, accountId, categoryId: null, schedule: { freq: 'monthly', interval: 1, day, anchor: '2026-01-01' } as never, amount, ...extra } as never);
  b.data = applyOps(b.data, r.ops); return r.item.id;
}
const fixed = (cents: number) => ({ type: 'fixed', cents });
const run = (b: Book, edits: ScenarioEdit[]) => { b.at(TODAY); const r = simulate(b.data, TODAY, NOW, edits); if (!r.ok) throw new Error(JSON.stringify(r.issues)); return r; };
const day = (r: ReturnType<typeof run>, accountId: string, date: string) => r.scenario.accounts[accountId]!.days.find((d) => d.date === date)!;

describe('5B.1 C1: validation (all-or-nothing)', () => {
  const setup = () => {
    const { b, ids: [C, S] } = book([['Checking', 'checking', 100000], ['Savings', 'savings', 50000]]);
    const phone = rec(b, 'Phone', 'bill', C!, fixed(6500), 10);
    b.at(TODAY);
    return { b, C: C!, S: S!, phone };
  };
  const issues = (b: Book, edits: ScenarioEdit[]) => validateScenario(b.data, TODAY, edits).map((i) => [i.editId, i.field]);
  it('accepts a valid scenario; rejects an empty one', () => {
    const { b, C } = setup();
    expect(issues(b, [{ id: 'a', kind: 'purchase', accountId: C, date: TODAY, amountCents: 100, label: 'x' }])).toEqual([]);
    expect(issues(b, [])).toEqual([['', 'edits']]);
  });
  it('amounts, dates, accounts, ids', () => {
    const { b, C, S } = setup();
    expect(issues(b, [
      { id: 'a', kind: 'purchase', accountId: C, date: '2026-11-15', amountCents: 100, label: 'past' },
      { id: 'b', kind: 'purchase', accountId: C, date: '2027-01-01', amountCents: 100, label: 'after the window (Dec 31)' },
      { id: 'c', kind: 'purchase', accountId: C, date: '2026-11-31', amountCents: 100, label: 'not a date' },
      { id: 'd', kind: 'income', accountId: C, date: TODAY, amountCents: 0, label: 'zero' },
      { id: 'e', kind: 'income', accountId: C, date: TODAY, amountCents: 1.5, label: 'fraction' },
      { id: 'f', kind: 'purchase', accountId: 'nope', date: TODAY, amountCents: 100, label: 'unknown account' },
      { id: 'g', kind: 'transfer', fromAccountId: C, toAccountId: C, date: TODAY, amountCents: 100, label: 'same account' },
      { id: 'g', kind: 'transfer', fromAccountId: C, toAccountId: S, date: TODAY, amountCents: 100, label: 'duplicate id' },
    ])).toEqual([['a', 'date'], ['b', 'date'], ['c', 'date'], ['d', 'amount'], ['e', 'amount'], ['f', 'accountId'], ['g', 'toAccountId'], ['g', 'id']]);
    b.data = { ...b.data, accounts: b.data.accounts.map((a) => (a.id === S ? { ...a, archived: true } : a)) };
    expect(issues(b, [{ id: 'h', kind: 'transfer', fromAccountId: C, toAccountId: S, date: TODAY, amountCents: 100, label: 'to archived' }])).toEqual([['h', 'toAccountId']]);
  });
  it('occurrence edits: must exist, not be paid, be edited once; a move needs a different date in range', () => {
    const { b, C, phone } = setup();
    expect(issues(b, [
      { id: 'a', kind: 'skip', recurringId: phone, originalDate: '2026-11-11' },
      { id: 'b', kind: 'skip', recurringId: phone, originalDate: '2026-12-10' },
      { id: 'c', kind: 'setAmount', recurringId: phone, originalDate: '2026-12-10', amountCents: 100 },
      { id: 'd', kind: 'move', recurringId: phone, originalDate: '2026-11-10', newDate: '2026-11-10' },
      { id: 'e', kind: 'setAmount', recurringId: 'nope', originalDate: '2026-11-10', amountCents: -1 },
    ])).toEqual([['a', 'occurrence'], ['c', 'occurrence'], ['d', 'newDate'], ['d', 'newDate'], ['e', 'occurrence']]);
    // already paid: Nov 10 recorded as paid → can't be edited
    b.add({ kind: 'expense', accountId: C, date: '2026-11-12', amountCents: 6500, merchant: 'Phone', categoryId: null, occurrenceRef: { recurringId: phone, originalDate: '2026-11-10' } });
    b.at(TODAY);
    expect(issues(b, [{ id: 'p', kind: 'skip', recurringId: phone, originalDate: '2026-11-10' }])).toEqual([['p', 'occurrence']]);
  });
  it('a command error rejects the whole scenario (all-or-nothing): a transfer between two currencies', () => {
    const { b, C } = setup();
    const E = b.acct('Euro', 'checking', 10000);
    b.data = { ...b.data, accounts: b.data.accounts.map((a) => (a.id === E ? { ...a, currency: 'EUR' } : a)) };
    b.at(TODAY);
    const r = simulate(b.data, TODAY, NOW, [
      { id: 'ok', kind: 'purchase', accountId: C, date: TODAY, amountCents: 100, label: 'fine' },
      { id: 'x', kind: 'transfer', fromAccountId: C, toAccountId: E, date: TODAY, amountCents: 100, label: 'currencies differ' },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.map((i) => i.editId)).toEqual(['x']);
  });
});

describe('5B.1 C2: the temporary copy', () => {
  it('only the copy changes; temporary ids never collide; disallowed tables are refused', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    b.at(TODAY);
    const before = JSON.stringify(b.data);
    const r = applyScenario(b.data, TODAY, NOW, [{ id: 'p', kind: 'purchase', accountId: C!, date: TODAY, amountCents: 2000, label: 'Shoes' }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.stringify(b.data)).toBe(before);
    expect(r.data.transactions.length).toBe(b.data.transactions.length + 1);
    expect(r.marks.createdIds.get('p')).toEqual(['sim_tx_1']);
    // a real record that happens to use the next temporary id is skipped over
    const clash: WorkspaceData = { ...b.data, transactions: [...b.data.transactions, { ...r.data.transactions.at(-1)!, id: 'sim_tx_1' }] };
    const f = scenarioIdFactory(clash);
    expect(f('tx')).toBe('sim_tx_2');
    expect(disallowedOps([{ t: 'put', table: 'accounts', value: b.data.accounts[0]! } as Op, { t: 'del', table: 'transactions', id: 'x' }]).map((o) => o.table)).toEqual(['accounts']);
  });
  it('an empty copy (no edits applied) gives exactly the baseline', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    rec(b, 'Rent', 'bill', C!, fixed(60000), 25);
    b.at(TODAY);
    const r = applyScenario(b.data, TODAY, NOW, []);
    expect(r.ok && JSON.stringify(evaluate(r.data, TODAY))).toBe(JSON.stringify(evaluate(b.data, TODAY)));
  });
  it('the input may be deeply frozen: nothing tries to change it', () => {
    const { b, ids: [C, S] } = book([['Checking', 'checking', 100000], ['Savings', 'savings', 50000]]);
    const bill = rec(b, 'Phone', 'bill', C!, fixed(6500), 20);
    // records of several kinds, so any change to their list or contents would show
    b.add({ kind: 'expense', accountId: C!, date: '2026-11-05', amountCents: 1200, merchant: 'Cafe', categoryId: null });
    b.add({ kind: 'income', accountId: C!, date: '2026-11-06', amountCents: 5000, merchant: 'Gift', categoryId: null, status: 'pending' });
    b.transfer(C!, S!, '2026-11-07', 3000, 'confirmed');
    b.at(TODAY);
    const json = JSON.stringify(b.data);
    const freeze = (o: unknown): void => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) freeze(v); } };
    freeze(b.data);
    const r = simulate(b.data, TODAY, NOW, [
      { id: 'a', kind: 'purchase', accountId: C!, date: TODAY, amountCents: 100, label: 'x' },
      { id: 'b', kind: 'transfer', fromAccountId: C!, toAccountId: S!, date: '2026-11-20', amountCents: 100, label: 'y' },
      { id: 'c', kind: 'move', recurringId: bill, originalDate: '2026-11-20', newDate: '2026-11-27' },
    ]);
    expect(r.ok).toBe(true);
    expect(JSON.stringify(b.data)).toBe(json);
  });
  it('one simulation leaves the workspace object exactly as it was (unfrozen: a change would not throw, so compare)', () => {
    const b = mixedBook();
    const json = JSON.stringify(b.data);
    expect(run(b, mixed(b)).ok).toBe(true);
    expect(JSON.stringify(b.data)).toBe(json);
  });
  it('an edit to an occurrence that already has a real exception replaces it in the copy only', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const el = rec(b, 'Electricity', 'bill', C!, { type: 'variable', cents: 9000 }, 18);
    b.at(TODAY);
    const real = editOps({ data: b.data, now: NOW, today: TODAY, newId: (p) => `${p}_real` }, { id: 'm', kind: 'move', recurringId: el, originalDate: '2026-11-18', newDate: '2026-11-22' }).ops;
    b.data = applyOps(b.data, real);
    const r = applyScenario(b.data, TODAY, NOW, [{ id: 's', kind: 'setAmount', recurringId: el, originalDate: '2026-11-18', amountCents: 15000 }]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(b.data.exceptions.map((e) => [e.id, e.action, e.newDate])).toEqual([['exc_real', 'move', '2026-11-22']]);
    expect(r.data.exceptions.map((e) => [e.id, e.action, e.amountCents])).toEqual([['exc_real', 'override', 15000]]);
  });
});

describe('5B.1 C3: hand-worked financial results (each through the unchanged engine)', () => {
  it('a $200 purchase today: Safe to Spend $1,000 → $800; posted and pending alike (money out counts at once)', () => {
    for (const status of ['confirmed', 'pending'] as const) {
      const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
      const r = run(b, [{ id: 'p', kind: 'purchase', accountId: C!, date: TODAY, amountCents: 20000, label: 'Shoes', status }]);
      expect([r.diff.safeToSpend.cents, r.diff.safeToSpend.deltaCents]).toEqual([{ before: 100000, after: 80000 }, -20000]);
      expect(r.scenario.dashboard.balances.availableCashCents).toBe(80000);
      expect(r.diff.cashDays[0]).toEqual({ date: TODAY, before: 100000, after: 80000 });
      expect(r.diff.cashDays).toHaveLength(46); // Nov 16 – Dec 31
    }
  });
  it('a $200 purchase on Nov 20: Safe to Spend $800; nothing changes before Nov 20', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const r = run(b, [{ id: 'p', kind: 'purchase', accountId: C!, date: '2026-11-20', amountCents: 20000, label: 'Shoes' }]);
    expect([r.diff.safeToSpend.cents.after, r.diff.monthEnd.after, r.diff.cashDays[0]]).toEqual([80000, 80000, { date: '2026-11-20', before: 100000, after: 80000 }]);
  });
  it('$300 income today: posted → $1,300; pending → recorded $1,300 but Safe to Spend stays $1,000 (not available until it clears)', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const posted = run(b, [{ id: 'i', kind: 'income', accountId: C!, date: TODAY, amountCents: 30000, label: 'Refund' }]);
    expect(posted.diff.safeToSpend.cents.after).toBe(130000);
    const pending = run(b, [{ id: 'i', kind: 'income', accountId: C!, date: TODAY, amountCents: 30000, label: 'Refund', status: 'pending' }]);
    expect([pending.diff.safeToSpend.cents.after, pending.scenario.dashboard.balances.availableCashCents]).toEqual([100000, 130000]);
  });
  it('$300 income on Nov 20: Safe to Spend unchanged ($1,000, lowest today); month-end $1,300', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const r = run(b, [{ id: 'i', kind: 'income', accountId: C!, date: '2026-11-20', amountCents: 30000, label: 'Bonus' }]);
    expect([r.diff.safeToSpend.cents.after, r.diff.monthEnd.after]).toEqual([100000, 130000]);
  });
  it('$400 from Checking to Savings today: Safe to Spend $600; Savings $900 in its own view', () => {
    const { b, ids: [C, S] } = book([['Checking', 'checking', 100000], ['Savings', 'savings', 50000]]);
    const r = run(b, [{ id: 't', kind: 'transfer', fromAccountId: C!, toAccountId: S!, date: TODAY, amountCents: 40000, label: 'To savings' }]);
    expect([r.diff.safeToSpend.cents.after, day(r, S!, TODAY).endCents, day(r, C!, TODAY).endCents]).toEqual([60000, 90000, 60000]);
  });
  it('$700 from Savings ($500) to Checking on Nov 20: only $500 can move; Safe to Spend $1,000; month-end $1,500; the warning is flagged as from the scenario', () => {
    const { b, ids: [C, S] } = book([['Checking', 'checking', 100000], ['Savings', 'savings', 50000]]);
    const r = run(b, [{ id: 't', kind: 'transfer', fromAccountId: S!, toAccountId: C!, date: '2026-11-20', amountCents: 70000, label: 'From savings' }]);
    expect([r.diff.safeToSpend.cents.after, r.diff.monthEnd.after, day(r, S!, '2026-11-20').endCents]).toEqual([100000, 150000, 0]);
    const unfunded = r.diff.warnings.added.find((w) => w.warning.id.startsWith('unfunded:'))!;
    expect(unfunded.scenarioGenerated).toBe(true);
  });
  it('card debt counted as owed now ($300, no payment scheduled): paying it today or on Nov 20 leaves Safe to Spend at $700', () => {
    for (const date of [TODAY, '2026-11-20']) {
      const { b, ids: [C, V] } = book([['Checking', 'checking', 100000], ['Visa', 'credit_card', 30000]]);
      const r = run(b, [{ id: 'c', kind: 'transfer', fromAccountId: C!, toAccountId: V!, date, amountCents: 30000, label: 'Visa payment' }]);
      expect([r.diff.safeToSpend.cents.before, r.diff.safeToSpend.cents.after]).toEqual([70000, 70000]);
      expect(day(r, V!, '2026-11-30').endCents).toBe(0);
    }
  });
  it('a $300 card payment from Savings ($100) on Nov 20: Savings pays $100, $200 comes from spendable money; Safe to Spend $700 → $800', () => {
    const { b, ids: [, S, V] } = book([['Checking', 'checking', 100000], ['Savings', 'savings', 10000], ['Visa', 'credit_card', 30000]]);
    const r = run(b, [{ id: 'c', kind: 'transfer', fromAccountId: S!, toAccountId: V!, date: '2026-11-20', amountCents: 30000, label: 'Visa from savings' }]);
    expect([r.diff.safeToSpend.cents.before, r.diff.safeToSpend.cents.after]).toEqual([70000, 80000]);
    // Savings' own view: $100 − $300 = −$200 (the $200 shortfall is counted against spendable money, not chosen from an account)
    expect(day(r, S!, '2026-11-20').endCents).toBe(-20000);
  });
  /**
   * Checking $200; Paycheck $1,000 on the 20th; Rent $600 on the 25th. Baseline: lowest $200 today → Safe to Spend $200.
   * Delay the Nov 20 paycheck to Nov 27: Nov 25 $200 − $600 = −$400 → Safe to Spend −$400 (short by $400).
   */
  it('delaying a paycheck past the rent: Safe to Spend $200 → short by $400; lowest before next income moves to Nov 25', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 20000]]);
    const pay = rec(b, 'Paycheck', 'income', C!, fixed(100000), 20);
    rec(b, 'Rent', 'bill', C!, fixed(60000), 25);
    const r = run(b, [{ id: 'd', kind: 'move', recurringId: pay, originalDate: '2026-11-20', newDate: '2026-11-27' }]);
    expect([r.diff.safeToSpend.cents, r.diff.safeToSpend.shortfallCents]).toEqual([{ before: 20000, after: -40000 }, { before: 0, after: 40000 }]);
    expect(r.diff.lowestBeforeNextIncome).toEqual({ before: { cents: 20000, date: TODAY, incomeDate: '2026-11-20' }, after: { cents: -40000, date: '2026-11-25', incomeDate: '2026-11-27' } });
    expect(r.diff.warnings.added.map((w) => w.warning.id)).toContain('shortfall');
  });
  /** Paycheck $1,000 on the 1st (Dec 1, Jan 1). Skipping Dec 1 makes the first paycheck after November Jan 1 > Dec 31. */
  it('skipping a paycheck moves the Safe to Spend end date (Dec 31 → Jan 1, next income) and the forecast window', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 200000]]);
    const pay = rec(b, 'Paycheck', 'income', C!, fixed(100000), 1);
    const r = run(b, [{ id: 's', kind: 'skip', recurringId: pay, originalDate: '2026-12-01' }]);
    expect([r.diff.safeToSpend.horizonEnd, r.diff.safeToSpend.horizonReason, r.diff.windowEnd]).toEqual([
      { before: '2026-12-31', after: '2027-01-01' }, { before: 'next_month_end', after: 'next_income' }, { before: '2026-12-31', after: '2027-01-01' },
    ]);
    // Jan 1 exists only in the scenario's window: shown as not forecast before (null), never as $0
    expect(r.diff.cashDays.find((d) => d.date === '2027-01-01')).toEqual({ date: '2027-01-01', before: null, after: 300000 });
  });
  /** Phone $65 on the 10th (from Nov 1): Nov 10 is past due, counted today; Dec 10 too → $1,000 − $65 − $65 = $870. */
  it('skipping an overdue bill: Safe to Spend $870 → $935; its past-due warning is removed', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const phone = rec(b, 'Phone', 'bill', C!, fixed(6500), 10);
    const r = run(b, [{ id: 's', kind: 'skip', recurringId: phone, originalDate: '2026-11-10' }]);
    expect(r.diff.safeToSpend.cents).toEqual({ before: 87000, after: 93500 });
    expect(r.diff.warnings.removed.map((w) => w.id).some((id) => id.startsWith('overdue:'))).toBe(true);
  });
  /** Electricity, variable, estimate $90 (Nov 18, Dec 18): $1,000 − $90 − $90 = $820; set Nov 18 to $150 → $760. */
  it('changing a variable bill\'s amount: Safe to Spend $820 → $760', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 100000]]);
    const el = rec(b, 'Electricity', 'bill', C!, { type: 'variable', cents: 9000 }, 18);
    const r = run(b, [{ id: 'a', kind: 'setAmount', recurringId: el, originalDate: '2026-11-18', amountCents: 15000 }]);
    expect(r.diff.safeToSpend.cents).toEqual({ before: 82000, after: 76000 });
  });
  /** A full-balance card bill (allowed, as Planning's Change amount allows it): Nov 25 pays $100 instead of the $300 owed. */
  it('changing a full-balance card payment: Nov 25 pays $100 (Checking $900), the rest on Dec 25 (Checking $700)', () => {
    const { b, ids: [C, V] } = book([['Checking', 'checking', 100000], ['Visa', 'credit_card', 30000]]);
    const pay = rec(b, 'Visa payment', 'transfer', C!, { type: 'card_full_balance' }, 25, { toAccountId: V });
    const r = run(b, [{ id: 'a', kind: 'setAmount', recurringId: pay, originalDate: '2026-11-25', amountCents: 10000 }]);
    expect([day(r, C!, '2026-11-25').endCents, day(r, C!, '2026-12-25').endCents]).toEqual([90000, 70000]);
  });
});

describe('5B.1 C3: comparison', () => {
  it('warnings: added / removed / changed, and which come from a what-if record', () => {
    const { b, ids: [C] } = book([['Checking', 'checking', 10000]]);
    const r = run(b, [{ id: 'p', kind: 'purchase', accountId: C!, date: '2026-11-20', amountCents: 20000, label: 'Big' }]);
    // $100 − $200 on Nov 20 = −$100: "Short by $100.00" and below zero on Nov 20; effects, not records of the scenario
    expect(r.diff.warnings.removed).toEqual([]);
    expect(r.diff.warnings.added.map((w) => [w.warning.id, w.warning.title, w.scenarioGenerated])).toEqual([
      ['shortfall', 'Short by $100.00', false], ['below-zero', 'Cash projected below zero on Nov 20', false],
    ]);
    // an existing warning that changes: Checking $100, Rent $200 on the 25th → short by $100 (and again Dec 25: $300 by Dec 31);
    // a $50 purchase today makes it $150 → the same warning, changed
    const { b: b2, ids: [C2] } = book([['Checking', 'checking', 10000]]);
    rec(b2, 'Rent', 'bill', C2!, fixed(20000), 25);
    const r2 = run(b2, [{ id: 'p', kind: 'purchase', accountId: C2!, date: TODAY, amountCents: 5000, label: 'Lunch' }]);
    const short = r2.diff.warnings.changed.find((c) => c.after.id === 'shortfall')!;
    expect([short.before.title, short.after.title, short.scenarioGenerated]).toEqual(['Short by $300.00', 'Short by $350.00', false]);
    expect(r2.diff.warnings.added.map((w) => w.warning.id)).not.toContain('shortfall');
  });
});

async function storeWith(data: WorkspaceData) {
  const noble = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
  const adapter = new MemoryAdapter();
  const { store } = await WorkspaceStore.create(adapter, noble, 'correct horse battery', { withRecoveryKey: false, now: NOW });
  const ops: Op[] = [];
  for (const t of ['accounts', 'transactions', 'recurring', 'exceptions', 'categories'] as const) for (const v of data[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  ops.push({ t: 'put', table: 'settings', value: { ...data.settings } } as Op);
  await store.apply(ops, { now: NOW });
  return { store, adapter };
}
function mixed(b: Book) {
  const [C, S, V] = b.data.accounts.map((a) => a.id);
  const pay = b.data.recurring.find((r) => r.name === 'Paycheck')!.id;
  const rent = b.data.recurring.find((r) => r.name === 'Rent')!.id;
  const el = b.data.recurring.find((r) => r.name === 'Electricity')!.id;
  return [
    { id: '1', kind: 'purchase', accountId: C!, date: TODAY, amountCents: 4500, label: 'Groceries' },
    { id: '2', kind: 'income', accountId: C!, date: TODAY, amountCents: 2500, label: 'Refund', status: 'pending' },
    { id: '3', kind: 'transfer', fromAccountId: C!, toAccountId: S!, date: '2026-11-21', amountCents: 10000, label: 'Save' },
    { id: '4', kind: 'transfer', fromAccountId: C!, toAccountId: V!, date: '2026-11-22', amountCents: 15000, label: 'Card' },
    { id: '5', kind: 'move', recurringId: pay, originalDate: '2026-11-20', newDate: '2026-11-24' },
    { id: '6', kind: 'skip', recurringId: rent, originalDate: '2026-12-25' },
    { id: '7', kind: 'setAmount', recurringId: el, originalDate: '2026-11-18', amountCents: 12000 },
  ] as ScenarioEdit[];
}
function mixedBook() {
  const { b, ids: [C, S, V] } = book([['Checking', 'checking', 150000], ['Savings', 'savings', 50000], ['Visa', 'credit_card', 40000]]);
  rec(b, 'Paycheck', 'income', C!, fixed(180000), 20);
  rec(b, 'Rent', 'bill', C!, fixed(120000), 25);
  rec(b, 'Electricity', 'bill', C!, { type: 'variable', cents: 9000 }, 18);
  b.add({ kind: 'expense', accountId: V!, date: '2026-11-10', amountCents: 5000, merchant: 'Shop', categoryId: null });
  b.add({ kind: 'refund', accountId: V!, date: '2026-11-12', amountCents: 2000, merchant: 'Shop refund', categoryId: null, status: 'pending' });
  void S;
  b.at(TODAY);
  return b;
}

describe('5B.1 C4: the same result as recording the change for real', () => {
  it('each edit kind and the mixed scenario: the real store gives exactly the scenario outcome', async () => {
    const b = mixedBook();
    const all = mixed(b);
    for (const edits of [...all.map((e) => [e]), all]) {
      const r = simulate(b.data, TODAY, NOW, edits, { newId: scenarioIdFactory(b.data) });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const { store } = await storeWith(b.data);
      const newId = scenarioIdFactory(b.data);
      for (const e of edits) await store.apply(editOps({ data: store.data, now: NOW, today: TODAY, newId }, e).ops, { now: NOW });
      expect(JSON.stringify(evaluate(store.data, TODAY))).toBe(JSON.stringify(r.scenario));
    }
  });
  it('a purchase gives the same Safe to Spend as "Can I afford this?" (a separate code path)', () => {
    const b = mixedBook();
    const C = b.data.accounts[0]!.id;
    for (const date of [TODAY, '2026-11-19', '2026-11-26']) {
      const r = run(b, [{ id: 'p', kind: 'purchase', accountId: C, date, amountCents: 30000, label: 'Laptop' }]);
      expect(r.diff.safeToSpend.cents.after).toBe(canIAfford(engineInput(b.data, TODAY), { amountCents: 30000, accountId: C, date }).after.cents);
    }
  });
});

describe('5B.1 C5: nothing is ever saved', () => {
  it('50 simulations (adding, removing, reordering) leave the stored data, revision, undo history and backup state unchanged', async () => {
    const b = mixedBook();
    const { store, adapter } = await storeWith(b.data);
    const snap = () => JSON.stringify({ rows: [...adapter.rows.entries()].sort(), revision: adapter.revision, data: store.data, undo: store.canUndo, settings: store.data.settings });
    const before = snap();
    const all = mixed(b);
    for (let i = 0; i < 50; i++) {
      const edits = all.filter((_, k) => (i >> (k % 6)) & 1 || k === i % all.length);
      const ordered = i % 2 ? [...edits].reverse() : edits;
      const r = simulate(store.data, TODAY, NOW, ordered);
      expect(r.ok).toBe(true);
    }
    expect(snap()).toBe(before);
    expect([...adapter.rows.keys()].some((k) => k.includes('sim_'))).toBe(false);
    const backup = await store.exportBackup('test', NOW);
    expect(JSON.parse(backup).rows.some((row: { id: string }) => row.id.startsWith('sim_'))).toBe(false);
  });
  it('removing an edit = simulating without it; the order of independent edits doesn\'t change any figure', () => {
    const b = mixedBook();
    const all = mixed(b);
    const figures = (edits: ScenarioEdit[]) => { const r = run(b, edits); return JSON.stringify([r.diff.safeToSpend, r.diff.monthEnd, r.diff.cashDays, r.diff.accountDays, r.diff.windowEnd]); };
    expect(figures(all.filter((e) => e.id !== '3'))).toBe(figures([all[0]!, all[1]!, all[3]!, all[4]!, all[5]!, all[6]!]));
    expect(figures([...all].reverse())).toBe(figures(all));
    // and repeating gives the same result
    expect(figures(all)).toBe(figures(all));
  });
});
