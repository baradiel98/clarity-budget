import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '@clarity/shared';
import { addDays } from '@clarity/shared';
import { planningWindowEnd } from '@clarity/engine';
import { buildBalanceDay, buildDemoWorkspace, engineInput } from '../src';

/**
 * Phase 10M: "Your bank should show" (Balance by day). Expected values worked out by hand from the sample on Tue, Dec 15,
 * 2026 (packages/data/src/demo.ts). Everyday Checking opened Nov 15 with $1,000.00; recorded since then:
 *   Nov 18 −91.40 −44.10 → 864.50 · Nov 21 −48.75 → 815.75 · Nov 22 −65.00 → 750.75 · Nov 23 +1,860.00 → 2,610.75
 *   Dec 1 −1,450.00 −30.00 → 1,130.75 · Dec 7 +1,860.00 −18.99 → 2,971.76 · Dec 9 −52.33 → 2,919.43 · Dec 12 −48.20 → 2,871.23
 * Savings $5,200.00 (no activity). Visa Card owes $253.41. Only Everyday Checking is spendable cash.
 * With a second paycheck ("Wife's paycheck", $1,450.00 on the 5th and 20th) the projection to Mon, Dec 21 is:
 *   2,871.23 − 91.40 (Electricity, estimated, Dec 18) = 2,779.83 · + 1,450.00 (Dec 20) = 4,229.83 · + 1,860.00 (Dec 21) = 6,089.83.
 */
const TODAY = '2026-12-15';
const base = buildDemoWorkspace(TODAY, Date.UTC(2026, 11, 15, 10));
const chk = base.accounts.find((a) => a.type === 'checking')!;
const withWife = (): WorkspaceData => {
  const pay = base.recurring.find((r) => r.name === 'Paycheck')!;
  return { ...base, recurring: [...base.recurring.map((r) => (r.id === pay.id ? { ...r, name: 'My paycheck' } : r)), { ...pay, id: 'rec_wife', name: 'Wife’s paycheck', schedule: { freq: 'twice_monthly', day1: 5, day2: 20 }, amount: { type: 'fixed', cents: 145000 } }] };
};
const acct = (v: ReturnType<typeof buildBalanceDay>, name: string) => v.accounts.find((a) => a.name === name)!;

describe('today', () => {
  it('each account’s recorded balance at the end of today, posted and pending; spendable cash', () => {
    const v = buildBalanceDay(base, TODAY, TODAY);
    expect(v.kind).toBe('today');
    expect(['Everyday Checking', 'Savings', 'Visa Card'].map((n) => { const a = acct(v, n); return [a.cents, a.postedCents, a.pendingCents, a.spendable, a.isCard]; })).toEqual([
      [287123, 287123, 0, true, false], [520000, 520000, 0, false, false], [-25341, -25341, 0, false, true],
    ]);
    expect(v.cashCents).toBe(287123);
    // the 7 days up to today for Everyday Checking: Dec 9 and Dec 12 changed it; today is quiet
    expect(v.focusId).toBe(chk.id);
    expect([v.startDate, v.startCents]).toEqual(['2026-12-08', 297176]);
    expect(v.rows.map((r) => [r.date, r.labels, r.changeCents, r.endCents])).toEqual([
      ['2026-12-09', ['Trader Joe’s'], -5233, 291943], ['2026-12-12', ['Shell'], -4820, 287123], ['2026-12-15', [], 0, 287123],
    ]);
  });

  it('a pending purchase is in the balance and shown apart: posted is what the bank shows as cleared', () => {
    const d: WorkspaceData = { ...base, transactions: [...base.transactions, { ...base.transactions.find((t) => t.merchant === 'Shell' && t.date === '2026-12-12')!, id: 'tx_pending_10m', date: TODAY, amountCents: -1000, merchant: 'Cafe', status: 'pending' }] };
    const a = acct(buildBalanceDay(d, TODAY, TODAY), 'Everyday Checking');
    expect([a.cents, a.postedCents, a.pendingCents]).toEqual([286123, 287123, -1000]); // 2,871.23 − 10.00 pending
  });
});

describe('looking back', () => {
  it('Sat, Dec 12: $2,871.23 after Shell; the table runs from Dec 6 (start $1,130.75 on Dec 5)', () => {
    const v = buildBalanceDay(base, TODAY, '2026-12-12');
    expect(v.kind).toBe('past');
    expect(acct(v, 'Everyday Checking').cents).toBe(287123);
    expect(acct(v, 'Visa Card').cents).toBe(-18354); // owed before the Dec 13–14 card purchases
    expect(v.cashCents).toBe(287123);
    expect([v.startDate, v.startCents]).toEqual(['2026-12-05', 113075]);
    expect(v.rows.map((r) => [r.date, r.labels, r.changeCents, r.endCents])).toEqual([
      ['2026-12-07', ['Paycheck', 'Pharmacy'], 184101, 297176], ['2026-12-09', ['Trader Joe’s'], -5233, 291943], ['2026-12-12', ['Shell'], -4820, 287123],
    ]);
  });

  it('before an account was opened its balance is not known: nothing is guessed', () => {
    const v = buildBalanceDay(base, TODAY, '2026-11-10');
    expect(v.accounts.every((a) => !a.known && a.cents === null && a.postedCents === null)).toBe(true);
    expect([v.cashCents, v.rows, v.startCents]).toEqual([null, [], null]);
    expect(acct(v, 'Everyday Checking').knownFrom).toBe('2026-11-15');
  });
});

describe('looking ahead', () => {
  it('Mon, Dec 21 with two paychecks: $6,089.83 projected, built from the scheduled items day by day', () => {
    const v = buildBalanceDay(withWife(), TODAY, '2026-12-21');
    expect(v.kind).toBe('future');
    expect(acct(v, 'Everyday Checking').cents).toBe(608983);
    expect([acct(v, 'Everyday Checking').postedCents, acct(v, 'Everyday Checking').pendingCents]).toEqual([null, null]); // projections aren't split
    expect(v.cashCents).toBe(608983);
    expect([v.startDate, v.startCents]).toEqual([TODAY, 287123]);
    expect(v.rows.map((r) => [r.date, r.labels, r.bases, r.changeCents, r.endCents])).toEqual([
      ['2026-12-18', ['Electricity'], ['estimated'], -9140, 277983],
      ['2026-12-20', ['Wife’s paycheck'], ['scheduled'], 145000, 422983],
      ['2026-12-21', ['My paycheck'], ['scheduled'], 186000, 608983],
    ]);
  });

  it('past the Planning window nothing is projected', () => {
    const end = planningWindowEnd(engineInput(base, TODAY));
    expect(buildBalanceDay(base, TODAY, end).kind).toBe('future');
    const v = buildBalanceDay(base, TODAY, addDays(end, 1));
    expect(v.kind).toBe('beyond');
    expect([v.cashCents, v.rows, v.accounts.every((a) => a.cents === null)]).toEqual([null, [], true]);
  });

  it('another account can be chosen for the table (Visa Card: the card payment on Dec 25)', () => {
    const visa = base.accounts.find((a) => a.type === 'credit_card')!;
    const v = buildBalanceDay(base, TODAY, '2026-12-26', visa.id);
    expect(v.focusId).toBe(visa.id);
    expect(v.startCents).toBe(-25341);
    expect(v.rows.at(-2)?.labels).toEqual(['Card payment']);
    expect(v.rows.at(-2)?.endCents).toBe(0); // paid in full: 253.41 owed − 253.41
  });
});
