import { describe, expect, it } from 'vitest';
import { buildForecast, planningWindowEnd } from '@clarity/engine';
import { MERCHANT_MAX, merchantProblem, setLocale, shortName, type WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace, cardPaymentNotes, engineInput, planTotals, recurringAmountView } from '../src';

/** The QA review's day. Every figure below is worked out by hand from the rows the sample data shows. */
const TODAY = '2026-12-26';
const data = buildDemoWorkspace(TODAY, Date.parse('2026-12-26T15:00:00Z'));
const forecastOf = (d: WorkspaceData) => buildForecast({ today: TODAY, horizonEnd: planningWindowEnd(engineInput(d, TODAY)), accounts: d.accounts, transactions: d.transactions, recurring: d.recurring, exceptions: d.exceptions, baseCurrency: 'USD', includeEstimatedIncome: true });
const rows = (d: WorkspaceData) => {
  const f = forecastOf(d), notes = cardPaymentNotes(d, f);
  return { f, notes, list: f.days.flatMap((day) => day.events.map((e) => ({ date: day.date, label: e.label, cash: e.cashDeltaCents, end: day.endCashCents, note: notes.get(e.id) ?? null }))) };
};
const kinds = (...k: string[]) => data.recurring.filter((r) => k.includes(r.kind));

describe('H2: card items name the payment that moves the cash', () => {
  it('Streaming on Jan 9 and Feb 9 leaves the balance alone and says which card payment holds it', () => {
    const { list } = rows(data);
    const streaming = list.filter((r) => r.label === 'Streaming');
    expect(streaming.map((r) => [r.date, r.cash, r.note])).toEqual([
      ['2027-01-09', 0, 'On Visa Card: counted in Card payment on Jan 25'],
      ['2027-02-09', 0, 'On Visa Card: counted in Card payment on Feb 25, after this list ends'],
    ].filter(([d]) => (d as string) <= forecastOf(data).horizonEnd));
    // $253.41 owed today + $15.49 = $268.90, what leaves the bank on Jan 25
    const pay = list.find((r) => r.label === 'Card payment')!;
    expect([pay.date, pay.cash, pay.note]).toEqual(['2027-01-25', -26890, '$253.41 owed today + Streaming $15.49']);
  });

  it('every change of the balance is the sum of the visible rows’ cash; a row that moves nothing has a note', () => {
    const { f, list } = rows(data);
    let was = f.startCashCents;
    for (const d of f.days) {
      const here = list.filter((r) => r.date === d.date);
      expect(d.endCashCents - was).toBe(here.reduce((n, r) => n + r.cash, 0));
      for (const r of here) if (r.cash === 0) expect(r.note).toMatch(/^On Visa Card: /);
      was = d.endCashCents;
    }
  });

  it('no scheduled full payment: says the cash changes when the card is paid', () => {
    const d = { ...data, recurring: data.recurring.filter((r) => r.amount.type !== 'card_full_balance') };
    expect(rows(d).list.find((r) => r.label === 'Streaming')!.note).toBe('On Visa Card: your cash changes when you pay the card');
  });

  it('a skipped payment is not named, and the next one says what it is made of', () => {
    const pay = data.recurring.find((r) => r.amount.type === 'card_full_balance')!;
    const d = { ...data, exceptions: [...data.exceptions, { id: 'x', recurringId: pay.id, originalDate: '2027-01-25', action: 'skip' as const }] } as WorkspaceData;
    expect(rows(d).list.find((r) => r.label === 'Streaming')!.note).toBe('On Visa Card: counted in Card payment on Feb 25, after this list ends');
  });

  it('a charge on the payment’s own day belongs to the next payment (the payment is what was owed that morning)', () => {
    const d = { ...data, recurring: data.recurring.map((r) => (r.name === 'Streaming' ? { ...r, schedule: { ...r.schedule, day: 25 } } : r)) } as WorkspaceData;
    const { list } = rows(d);
    expect(list.find((r) => r.label === 'Streaming' && r.date === '2027-01-25')!.note).toBe('On Visa Card: counted in Card payment on Feb 25, after this list ends');
  });
});

describe('H3: a list’s total is the sum of its rows, or says what it leaves out', () => {
  it('Bills: 1,450.00 + 91.40 + 65.00 + 15.49 = 1,621.89 a month and 19,462.68 a year (was 1,618.49, from the usual 88.00)', () => {
    const bills = kinds('bill', 'subscription');
    const shown = bills.map((r) => { const v = recurringAmountView(r, data.transactions); return 'forecastCents' in v ? v.forecastCents : 0; });
    expect([...shown].sort((a, b) => b - a)).toEqual([145000, 9140, 6500, 1549]);
    const t = planTotals(bills, data.transactions, TODAY);
    expect(t).toEqual({ monthlyCents: 162189, annualCents: 1946268, notes: [], without: null });
    expect(t.monthlyCents).toBe(shown.reduce((a, b) => a + b, 0));
  });

  it('Transfers: 250.00, and the card payment is named', () => {
    const t = planTotals(kinds('transfer', 'savings', 'card_payment'), data.transactions, TODAY);
    expect([t.monthlyCents, t.without, t.notes]).toEqual([25000, 'without Card payment', ['Card payment isn’t included: it pays whatever the card owes, so its amount changes.']]);
  });

  it('Income: 1,860.00 every two weeks is 26 a year: 48,360.00 / 12 = 4,030.00, and it says so', () => {
    const t = planTotals(kinds('income'), data.transactions, TODAY);
    expect([t.monthlyCents, t.annualCents, t.notes]).toEqual([403000, 4836000, ['Paycheck isn’t once a month: its yearly amount is divided by 12.']]);
  });

  it('paused, one-time and unknown items are named; Spanish too', () => {
    const [a, b, c, ...rest] = kinds('bill', 'subscription');
    const items = [{ ...a!, paused: true }, { ...b!, schedule: { freq: 'once' as const, date: '2027-01-10' } }, { ...c!, amount: { type: 'unknown' as const } }, ...rest] as WorkspaceData['recurring'];
    const t = planTotals(items, data.transactions, TODAY);
    expect(t.notes).toEqual([`${c!.name} isn’t included: it has no amount yet.`, `${b!.name} isn’t included: it happens only once.`, `${a!.name} isn’t included: it’s paused.`]);
    setLocale('es');
    try { expect(planTotals(items, data.transactions, TODAY).notes.at(-1)).toBe(`${a!.name} no se incluye: está en pausa.`); } finally { setLocale('en'); }
  });
});

describe('H4: a merchant name’s limit', () => {
  it('100 can be saved, 120 says how much to take off, and an imported longer one can stay', () => {
    expect(MERCHANT_MAX).toBe(100);
    expect(merchantProblem('M'.repeat(100))).toBeNull();
    expect(merchantProblem('M'.repeat(120))).toBe('This name has 120 characters. The most is 100: shorten it by 20.');
    expect(merchantProblem('B'.repeat(120), 'B'.repeat(120))).toBeNull();
  });
  it('in a message a long name ends in an ellipsis', () => {
    expect(shortName('Corner Bistro')).toBe('Corner Bistro');
    expect(shortName('M'.repeat(100))).toBe(`${'M'.repeat(23)}…`);
  });
});
