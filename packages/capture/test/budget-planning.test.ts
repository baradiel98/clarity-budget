import { describe, expect, it } from 'vitest';
import { applyOps, applyPlanningChanges, buildDemoWorkspace, inverseOps, type Ctx } from '@clarity/data';
import type { Account, RecurringAmount, RecurringItem, RecurringKind, Schedule } from '@clarity/shared';
import { comparePlanning, type PlanLine } from '../src';

const TODAY = '2026-12-25';
const acc = (id: string, type: string, name: string, currency = 'USD') => ({ id, type, name, currency, spendable: true, archived: false }) as unknown as Account;
const accounts = [acc('chk', 'checking', 'Checking'), acc('sav', 'savings', 'Rainy day'), acc('visa', 'credit_card', 'Visa Card'), acc('eur', 'checking', 'Euro', 'EUR')];
const monthly: Schedule = { freq: 'monthly', interval: 1, day: 1, anchor: '2026-01-01' }, biweekly: Schedule = { freq: 'weekly', interval: 2, anchor: '2026-01-02' };
const rec = (name: string, kind: RecurringKind, cents: number | RecurringAmount, schedule: Schedule = monthly, more: Partial<RecurringItem> = {}) =>
  ({ id: name, name, kind, accountId: 'chk', categoryId: null, schedule, amount: typeof cents === 'number' ? { type: 'fixed', cents } : cents, weekendRule: 'none', startDate: '2026-01-01', trackFrom: '2026-01-01', paused: false, createdAt: 1, updatedAt: 1, ...more }) as RecurringItem;
let n = 0;
const line = (name: string, cents: number, kind: PlanLine['kind'] = 'spending', more: Partial<PlanLine> = {}): PlanLine => ({ id: n++, name, section: null, kind, written: cents, every: 'month', cents, due: false, categoryId: null, ...more });
const cmp = (lines: PlanLine[], recurring: RecurringItem[], chosen?: ReadonlyMap<number, string>, transactions: never[] = []) => comparePlanning(lines, { recurring, accounts, transactions, currency: 'USD', today: TODAY }, chosen);
const brief = (r: ReturnType<typeof cmp>) => r.map((m) => [m.lines.map((l) => l.name).join('+'), m.state, m.items.map((i) => i.name).join('+'), m.payments ?? m.note ?? m.suggested]);

describe('Phase 56: a budget PDF beside Planning', () => {
  it('knows the same bill by its name or by another word for it, and says what differs', () => {
    expect(brief(cmp([line('Rent / Mortgage', 145000), line('Electric', 9000), line('Cell phone', 6500), line('Netflix (due 5th)', 1700, 'spending', { due: true })],
      [rec('Rent', 'bill', 145000), rec('Electricity', 'bill', { type: 'variable', cents: 8800 }), rec('Phone', 'bill', 7000), rec('Netflix', 'subscription', 1549)])))
      .toEqual([['Rent / Mortgage', 'same', 'Rent', null], ['Electric', 'same', 'Electricity', 'close'], ['Cell phone', 'different', 'Phone', 6500], ['Netflix (due 5th)', 'different', 'Netflix', 1700]]);
  });
  it('never pairs things that only share a category or a word', () => {
    const r = cmp([line('Water', 4500), line('Renters insurance', 2000, 'spending', { categoryId: 'cat_insurance' }), line('Car insurance', 9000, 'spending', { categoryId: 'cat_insurance' })], [rec('Electricity', 'bill', 8800), rec('Rent', 'bill', 145000), rec('Car payment', 'bill', 30000)]);
    expect(brief(r)).toEqual([['Water', 'missing', '', null], ['Renters insurance', 'missing', '', null], ['Car insurance', 'missing', '', null]]);
  });
  it('leaves food and fun out: only what is a bill can be missing', () => {
    expect(brief(cmp([line('Food', 45000), line('Fun', 5000), line('Storage unit', 6000, 'spending', { section: 'Fixed bills' }), line('Insurance', 9000, 'spending', { categoryId: 'cat_insurance' })], [])))
      .toEqual([['Storage unit', 'missing', '', null], ['Insurance', 'missing', '', null]]);
  });
  it('understands a month of paychecks, however the PDF writes it, and never splits one by guessing', () => {
    const pay = rec('Acme paycheck', 'income', 186000, biweekly);
    expect(brief(cmp([line('Paycheck 1', 186000, 'income'), line('Paycheck 2', 186000, 'income')], [pay]))).toEqual([['Paycheck 1+Paycheck 2', 'same', 'Acme paycheck', 2]]);
    expect(brief(cmp([line('Salary', 403000, 'income')], [pay]))).toEqual([['Salary', 'same', 'Acme paycheck', null]]); // 26 a year
    expect(brief(cmp([line('Salary', 420000, 'income')], [pay]))).toEqual([['Salary', 'different', 'Acme paycheck', null]]);
    expect(brief(cmp([line('Salary', 411667, 'income', { written: 190000, every: 'two-weeks' })], [pay]))).toEqual([['Salary', 'different', 'Acme paycheck', 190000]]);
    expect(brief(cmp([line('Salary', 420000, 'income')], [rec('Pay', 'income', 200000, { freq: 'twice_monthly', day1: 1, day2: 15 })]))).toEqual([['Salary', 'different', 'Pay', 210000]]);
    expect(brief(cmp([line('Freelance', 50000, 'income')], [pay]))).toEqual([['Freelance', 'missing', '', null]]);
    expect(brief(cmp([line('Income', 300000, 'income')], [rec('Job', 'income', { type: 'unknown' })]))).toEqual([['Income', 'different', 'Job', 300000]]);
  });
  it('one line for all the income is compared with all of it, and proposes no change', () => {
    const two = [rec('Acme', 'income', 200000), rec('Side job', 'income', 50000)];
    expect(brief(cmp([line('Total monthly income', 250000, 'income')], two))).toEqual([['Total monthly income', 'same', 'Acme+Side job', 'whole']]);
    expect(brief(cmp([line('Income', 300000, 'income')], two))).toEqual([['Income', 'different', 'Acme+Side job', 'whole']]);
  });
  it('savings go by name, a card payment by its card, and a full-balance payment needs nothing', () => {
    const items = [rec('Savings', 'savings', 25000, monthly, { toAccountId: 'sav' }), rec('Card payment', 'transfer', { type: 'card_full_balance' }, monthly, { toAccountId: 'visa' })];
    expect(brief(cmp([line('Savings', 30000, 'saving'), line('Credit card', 20000, 'card')], items))).toEqual([['Savings', 'different', 'Savings', 30000], ['Credit card', 'same', 'Card payment', 'full_card']]);
    expect(brief(cmp([line('Emergency fund', 10000, 'saving')], items))).toEqual([['Emergency fund', 'missing', '', null]]);
  });
  it('yearly and rounded amounts, another currency, paused, planned once and ended items', () => {
    const yearly: Schedule = { freq: 'monthly', interval: 12, day: 3, anchor: '2026-03-03' };
    expect(brief(cmp([line('Car insurance', 10000, 'spending', { written: 120000, every: 'year' })], [rec('Car insurance', 'bill', 110000, yearly)]))).toEqual([['Car insurance', 'different', 'Car insurance', 120000]]);
    expect(brief(cmp([line('Streaming', 1500)], [rec('Streaming', 'subscription', 1549)]))).toEqual([['Streaming', 'same', 'Streaming', 'rounded']]);
    expect(brief(cmp([line('Rent', 1000)], [rec('Rent', 'bill', 900, monthly, { accountId: 'eur' })]))).toEqual([['Rent', 'same', 'Rent', 'currency']]);
    expect(brief(cmp([line('Rent', 1000)], [rec('Rent', 'bill', 900, monthly, { paused: true })]))).toEqual([['Rent', 'same', 'Rent', 'paused']]);
    expect(brief(cmp([line('Rent', 1000)], [rec('Rent', 'bill', 900, { freq: 'once', date: '2027-01-05' })]))).toEqual([['Rent', 'same', 'Rent', 'once']]);
    expect(brief(cmp([line('Rent', 1000, 'spending', { due: true })], [rec('Rent', 'bill', 1000, monthly, { endDate: '2026-05-01' })]))).toEqual([['Rent', 'missing', '', null]]);
  });
  it('what the person says wins over the names, and frees the item for another line', () => {
    const a = line('Oakwood', 145000), b = line('Rent', 5000), r = rec('Rent', 'bill', 145000);
    expect(brief(cmp([a, b], [r], new Map([[a.id, 'Rent']])))).toEqual([['Oakwood', 'same', 'Rent', null], ['Rent', 'missing', '', null]]);
    expect(brief(cmp([b], [r], new Map([[b.id, '']])))).toEqual([['Rent', 'missing', '', null]]);
  });
  it('the sample data: its own figures come back as already planned', () => {
    const d = buildDemoWorkspace(TODAY, Date.UTC(2026, 11, 25, 12));
    const r = comparePlanning([line('Paycheck', 372000, 'income'), line('Rent', 145000), line('Electricity', 9000), line('Savings', 25000, 'saving')], { recurring: d.recurring, accounts: d.accounts, transactions: d.transactions, currency: 'USD', today: TODAY });
    expect(brief(r)).toEqual([['Paycheck', 'same', 'Paycheck', 2], ['Rent', 'same', 'Rent', null], ['Electricity', 'same', 'Electricity', 'average'], ['Savings', 'same', 'Savings', null]]);
  });
  it('saves amounts and new items together, touching nothing else, and undoes as one', () => {
    const d = buildDemoWorkspace(TODAY, Date.UTC(2026, 11, 25, 12));
    let i = 0; const ctx: Ctx = { data: d, now: 5, today: TODAY, newId: (p) => `${p}_x${++i}` };
    const rent = d.recurring.find((r) => r.name === 'Rent')!, power = d.recurring.find((r) => r.name === 'Electricity')!;
    const ops = applyPlanningChanges(ctx, { amounts: [{ id: rent.id, cents: 150000 }, { id: power.id, cents: 9500 }], add: [{ name: 'Water', kind: 'bill', accountId: rent.accountId, categoryId: 'cat_utilities', schedule: monthly, amount: { type: 'fixed', cents: 4500 } }] });
    const next = applyOps(d, ops);
    expect(next.recurring.find((r) => r.id === rent.id)).toEqual({ ...rent, amount: { type: 'fixed', cents: 150000 }, updatedAt: 5 });
    expect(next.recurring.find((r) => r.id === power.id)!.amount).toEqual({ type: 'variable', cents: 9500 });
    expect(next.recurring.length).toBe(d.recurring.length + 1);
    expect(applyOps(next, inverseOps(d, ops)).recurring).toEqual(d.recurring);
    expect(() => applyPlanningChanges(ctx, { amounts: [{ id: rent.id, cents: 0 }], add: [] })).toThrow('greater than zero');
    expect(() => applyPlanningChanges(ctx, { amounts: [{ id: 'gone', cents: 100 }], add: [] })).toThrow('no longer exists');
  });
});
