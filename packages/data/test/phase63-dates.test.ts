import { afterEach, describe, expect, it } from 'vitest';
import { addDays, setLocale, type RecurringItem, type Schedule, type WorkspaceData } from '@clarity/shared';
import { buildDashboard, computeSafeToSpend, expandOccurrences } from '@clarity/engine';
import { applyPlanningChanges, buildDemoWorkspace, CommandError, createRecurring, DATE_PASSED, engineInput, itemWhen, onboard, planTotals, setOccurrenceException, setRecurringPaused, updateRecurring, type Ctx, type RecurringInput } from '../src';
import { applyOps } from '../src/ops';

/** Phase 63 (owner): a saved item must never be invisible and uncounted. The sample on the owner's own day, Dec 26. */
const TODAY = '2026-12-26';
const base = buildDemoWorkspace(TODAY, Date.parse('2026-12-26T10:00:00'));
let n = 0;
const ctx = (data: WorkspaceData = base, today = TODAY): Ctx => ({ data, now: 1, today, newId: (p) => `${p}_t${n++}` });
const checking = base.accounts.find((a) => a.spendable)!.id;
const monthly = (date: string): Schedule => ({ freq: 'monthly', interval: 1, day: Number(date.slice(8)), anchor: date });
const input = (schedule: Schedule, more: Partial<RecurringInput> = {}): RecurringInput => ({ name: 'Test tires', kind: 'bill', accountId: checking, categoryId: null, schedule, amount: { type: 'fixed', cents: 300_00 }, ...more });
const refused = (f: () => unknown) => { try { f(); } catch (e) { if (e instanceof CommandError) return e.issues[0]!; throw e; } return null; };
const safe = (data: WorkspaceData, today = TODAY) => computeSafeToSpend(engineInput(data, today)).cents;
const occurrences = (data: WorkspaceData, id: string, today = TODAY, days = 800) => expandOccurrences(data.recurring, data.exceptions, data.transactions, { from: addDays(today, -62), to: addDays(today, days), today }).filter((o) => o.recurringId === id);
const save = (i: RecurringInput, data = base) => { const r = createRecurring(ctx(data), i); return { data: applyOps(data, r.ops), item: r.item }; };
afterEach(() => setLocale('en'));

describe('a one-time item on a day that has passed', () => {
  it.each(['bill', 'income', 'subscription', 'savings'] as const)('%s: refused with the owner\'s words, on the date', (kind) => {
    const more = kind === 'savings' ? { kind, toAccountId: base.accounts.find((a) => a.id !== checking)!.id } : { kind };
    for (const date of ['2026-12-20', '2026-12-25', '1999-05-05']) {
      expect(refused(() => createRecurring(ctx(), input({ freq: 'once', date }, more)))).toEqual({ field: 'date', message: 'That date has passed. Choose today or a future date, or record it as a transaction instead.' });
    }
  });
  it('says it in Spanish', () => {
    setLocale('es');
    expect(DATE_PASSED()).toBe('Esa fecha ya pasó. Elige hoy o una fecha futura, o regístralo como movimiento.');
  });
  it('today and later are saved and counted, to the cent', () => {
    expect(safe(base)).toBe(971_23);
    for (const date of [TODAY, '2026-12-30']) expect(safe(save(input({ freq: 'once', date })).data)).toBe(671_23);
  });
  it('a weekend rule or an end left over from another choice in the form cannot hide it', () => {
    for (const more of [{ weekendRule: 'before' as const }, { endDate: '2026-12-01' }]) { // today is a Saturday: "Friday before" was yesterday
      const { data, item } = save(input({ freq: 'once', date: TODAY }, more));
      expect(occurrences(data, item.id).map((o) => o.date)).toEqual([TODAY]);
      expect(safe(data)).toBe(671_23);
    }
  });
  it('the budget PDF and setup go through the same check, and save nothing', () => {
    expect(refused(() => applyPlanningChanges(ctx(), { add: [input({ freq: 'once', date: '2026-12-20' })], amounts: [] }))?.message).toBe(DATE_PASSED());
    const empty = { ...base, accounts: [], transactions: [], recurring: [], exceptions: [], categories: [] };
    expect(refused(() => onboard(ctx(empty), { checkingBalanceCents: 1000_00, bill: { name: 'Rent', amountCents: 500_00, date: '2026-12-20', monthly: false } }))?.message).toBe(DATE_PASSED());
  });
});

describe('a repeating item', () => {
  const kinds: [string, (d: string) => Schedule][] = [['weekly', (d) => ({ freq: 'weekly', interval: 1, anchor: d })], ['every 2 weeks', (d) => ({ freq: 'weekly', interval: 2, anchor: d })], ['monthly', monthly], ['quarterly', (d) => ({ ...monthly(d), interval: 3 }) as Schedule], ['yearly', (d) => ({ ...monthly(d), interval: 12 }) as Schedule]];
  it.each(kinds)('%s: a first date that has passed is safe: the next one is there', (_name, of) => {
    for (const d of ['2026-12-20', '2026-12-25', '1999-05-05']) {
      const { data, item } = save(input(of(d)));
      const first = occurrences(data, item.id)[0]!;
      expect(first.date >= TODAY && first.status === 'expected').toBe(true);
      expect(itemWhen(item, data, TODAY)).toMatchObject({ counted: true });
    }
  });
  it('that would end before it ever happens is refused, on its end date', () => {
    expect(refused(() => createRecurring(ctx(), input(monthly('2027-01-10'), { endDate: '2026-12-01' })))).toEqual({ field: 'endDate', message: 'That end date has passed, so this would never be counted. Choose a later date, or leave it empty.' });
    expect(refused(() => createRecurring(ctx(), input(monthly('2027-01-10'), { endDate: '2027-01-05' })))).toEqual({ field: 'endDate', message: 'This would end before its next date, Jan 10. Choose a later date, or leave it empty.' });
    // a Saturday moved to the Friday before was yesterday; the next one comes after the end
    expect(refused(() => createRecurring(ctx(), input({ freq: 'weekly', interval: 1, anchor: TODAY }, { weekendRule: 'before', endDate: '2026-12-28' })))?.field).toBe('endDate');
    expect(save(input(monthly('2027-01-10'), { endDate: '2027-01-10' })).item.endDate).toBe('2027-01-10');
  });
  it('every item that can be saved is seen', () => {
    for (const [, of] of kinds) for (const d of ['2026-12-20', TODAY, '2026-12-27', '2027-01-10']) for (const weekendRule of ['none', 'before', 'after'] as const) for (const endDate of [undefined, '2026-12-01', '2026-12-28', '2027-01-05']) {
      const i = input(of(d), { weekendRule, ...(endDate ? { endDate } : {}) });
      if (refused(() => createRecurring(ctx(), i))) continue;
      const { data, item } = save(i);
      expect(occurrences(data, item.id).length, JSON.stringify(i)).toBeGreaterThan(0);
    }
  });
});

describe('changing one that is there', () => {
  const later = '2027-01-05';
  const { data, item } = save(input({ freq: 'once', date: '2026-12-30' }));
  const edit = (date: string, more: Partial<RecurringInput> = {}) => updateRecurring(ctx(data, later), item.id, input({ freq: 'once', date }, more));
  it('an overdue one keeps its day; a new day may not have passed', () => {
    const renamed = applyOps(data, edit('2026-12-30', { name: 'New tires' }));
    expect(occurrences(renamed, item.id, later).map((o) => [o.name, o.date, o.status])).toEqual([['New tires', '2026-12-30', 'overdue']]);
    expect(refused(() => edit('2027-01-04'))).toEqual({ field: 'date', message: DATE_PASSED() });
    expect(edit('2027-01-05')).toHaveLength(1);
  });
  it('a repeating one may be ended, and its row and the total say so', () => {
    const r = save(input(monthly('2027-01-10')));
    const ended = applyOps(r.data, updateRecurring(ctx(r.data), r.item.id, input(monthly('2027-01-10'), { endDate: '2026-12-01' })));
    const it = ended.recurring.find((x) => x.id === r.item.id)!;
    expect(itemWhen(it, ended, TODAY)).toEqual({ text: 'ended Dec 1', counted: false });
    expect(planTotals([it], ended.transactions, TODAY)).toMatchObject({ monthlyCents: 0, notes: ['Test tires isn’t included: it has ended.'] });
  });
  it('one that an earlier version saved behind today says it is not counted', () => {
    const old: RecurringItem = { ...item, id: 'rec_old', schedule: { freq: 'once', date: '2026-12-20' }, trackFrom: TODAY };
    const d = { ...base, recurring: [...base.recurring, old] };
    expect(safe(d)).toBe(971_23);
    expect(itemWhen(old, d, TODAY)).toEqual({ text: 'Dec 20 has passed: not counted', counted: false });
  });
  it('one paused over its day and resumed later says so too', () => {
    const p = applyOps(data, setRecurringPaused(ctx(data), item.id, true));
    const back = applyOps(p, setRecurringPaused(ctx(p, later), item.id, false));
    expect(itemWhen(back.recurring.find((x) => x.id === item.id)!, back, later)).toEqual({ text: 'Dec 30 has passed: not counted', counted: false });
    expect(itemWhen(item, data, later)).toEqual({ text: 'was due Dec 30', counted: true });
  });
});

describe('moving one date', () => {
  const bill = save(input(monthly('2027-02-05')));
  const jan = { recurringId: bill.item.id, originalDate: '2027-01-05' };
  const feb = { recurringId: bill.item.id, originalDate: '2027-02-05' };
  it('to a day that has passed is refused; staying where it is is not', () => {
    expect(refused(() => setOccurrenceException(ctx(bill.data), jan, 'move', { newDate: '2026-12-20' }))).toEqual({ field: 'date', message: DATE_PASSED() });
    expect(setOccurrenceException(ctx(bill.data, '2027-01-08'), jan, 'move', { newDate: '2027-01-05' })).toHaveLength(1);
  });
  it('far forward or far back, it is still there on its new day, and counted', () => {
    const before = safe(bill.data);
    const early = applyOps(bill.data, setOccurrenceException(ctx(bill.data), feb, 'move', { newDate: '2026-12-29' }));
    expect(before - safe(early)).toBe(300_00); // brought forward from past the forecast: it was left out of Safe to Spend
    const late = applyOps(bill.data, setOccurrenceException(ctx(bill.data), jan, 'move', { newDate: '2027-06-01' }));
    const day = occurrences(late, bill.item.id, '2027-06-01', 45).filter((o) => o.originalDate === jan.originalDate);
    expect(day.map((o) => [o.date, o.status])).toEqual([['2027-06-01', 'expected']]);
    expect(buildDashboard(engineInput(late, TODAY)).safeToSpend.cents).toBe(safe(late));
  });
});
