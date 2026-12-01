import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace, buildHomeView, buildMonthChecklist } from '../src';
import { SAMPLE_NOW, SAMPLE_TODAY } from './fixtures/home-sample-nov13';

/**
 * Phase 11B: Home's "Bills and income" checklist for November, on the sample data (Fri, Nov 13, 2026). Worked by hand
 * from packages/data/src/demo.ts: recorded and linked this month: Rent Nov 1 (−1,450.00), Paycheck Nov 5 (+1,860.00),
 * Streaming Nov 9 (−15.49, on the card). Still to come in November: Electricity Nov 18 (≈ −91.40), Paycheck Nov 19
 * (+1,860.00), Phone Nov 22 (−65.00), Card payment Nov 25 (−253.41), Savings Nov 30 (−250.00). So 3 of 8 done.
 */
const base = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
const list = (d: WorkspaceData, today = SAMPLE_TODAY) => buildMonthChecklist(d, today, buildHomeView(d, today).dashboard);

describe('month checklist', () => {
  it('done (Paid / Received) and to come, in date order; 3 of 8', () => {
    const c = list(base);
    expect([c.from, c.to]).toEqual(['2026-11-01', '2026-11-30']);
    expect(c.done.map((x) => [x.date, x.label, x.cents, x.status, x.isIncome])).toEqual([
      ['2026-11-01', 'Rent', -145000, 'confirmed', false],
      ['2026-11-05', 'Paycheck', 186000, 'confirmed', true],
      ['2026-11-09', 'Streaming', -1549, 'confirmed', false],
    ]);
    expect(c.toCome.map((u) => [u.date, u.label, u.cents, u.status])).toEqual([
      ['2026-11-18', 'Electricity', -9140, 'estimated'],
      ['2026-11-19', 'Paycheck', 186000, 'expected'],
      ['2026-11-22', 'Phone', -6500, 'expected'],
      ['2026-11-25', 'Card payment', -25341, 'estimated'],
      ['2026-11-30', 'Savings', -25000, 'expected'],
    ]);
    expect(c.total).toBe(8);
  });

  it('to come is the dashboard’s own items through month end (same objects, so Mark paid / Record keep their occurrence)', () => {
    const d = buildHomeView(base, SAMPLE_TODAY).dashboard;
    const c = buildMonthChecklist(base, SAMPLE_TODAY, d);
    for (const u of c.toCome) expect(d.upcoming).toContain(u);
    expect(c.toCome.every((u) => u.occurrence)).toBe(true);
    expect(d.upcomingLater.length).toBeGreaterThan(0);
    expect(d.upcomingLater.every((u) => u.date > c.to)).toBe(true); // December items stay out (they are Safe to Spend's "Later")
  });

  it('recording the Electricity bill moves it to done with the recorded amount; a skipped one is done as Skipped', () => {
    const elec = base.recurring.find((r) => r.name === 'Electricity')!;
    const chk = base.accounts.find((a) => a.type === 'checking')!;
    const paid: WorkspaceData = { ...base, transactions: [...base.transactions, { ...base.transactions[0]!, id: 'tx_elec_paid', accountId: chk.id, date: '2026-11-13', amountCents: -8875, kind: 'expense', merchant: 'Electricity', categoryId: elec.categoryId, status: 'confirmed', occurrenceRef: { recurringId: elec.id, originalDate: '2026-11-18' } }] };
    const c = list(paid);
    expect(c.done.find((x) => x.label === 'Electricity')).toMatchObject({ cents: -8875, status: 'confirmed', date: '2026-11-13' });
    expect(c.toCome.some((u) => u.label === 'Electricity')).toBe(false);
    expect(c.total).toBe(8);
    const phone = base.recurring.find((r) => r.name === 'Phone')!;
    const skipped: WorkspaceData = { ...base, exceptions: [...base.exceptions, { id: 'ex_skip', recurringId: phone.id, originalDate: '2026-11-22', action: 'skip', createdAt: 0, updatedAt: 0 } as never] };
    const s = list(skipped, '2026-11-23');
    expect(s.done.find((x) => x.label === 'Phone')).toMatchObject({ status: 'skipped', cents: -6500 });
  });
});
