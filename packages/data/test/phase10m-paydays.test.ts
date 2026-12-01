import { describe, expect, it } from 'vitest';
import type { WorkspaceData } from '@clarity/shared';
import { buildDemoWorkspace, nextPaydays, previewScheduleDates } from '../src';

/**
 * Phase 10M: two paychecks. Hand-checked on Tue, Dec 15, 2026:
 *   "My paycheck" every 2 weeks (the sample's; last received Mon, Dec 7): Dec 21, Jan 4, Jan 18.
 *   "Wife's paycheck" twice a month on the 5th and 20th, $1,450.00: Dec 20 (a Sunday), Jan 5, Jan 20.
 * Weekend rule: Sun, Dec 20 → Fri, Dec 18 ("Friday before") or Mon, Dec 21 ("Monday after"); "Keep the date" keeps it.
 */
const TODAY = '2026-12-15';
const base = buildDemoWorkspace(TODAY, Date.UTC(2026, 11, 15, 10));
const pay = base.recurring.find((r) => r.name === 'Paycheck')!;
const wifeSchedule = { freq: 'twice_monthly', day1: 5, day2: 20 } as const;
const two: WorkspaceData = { ...base, recurring: [...base.recurring.map((r) => (r.id === pay.id ? { ...r, name: 'My paycheck' } : r)), { ...pay, id: 'rec_wife', name: 'Wife’s paycheck', schedule: wifeSchedule, amount: { type: 'fixed', cents: 145000 } }] };

describe('next paydays across both paychecks', () => {
  it('worked out from each schedule, in date order, with each amount', () => {
    expect(nextPaydays(two, TODAY).map((p) => [p.date, p.name, p.cents])).toEqual([
      ['2026-12-20', 'Wife’s paycheck', 145000], ['2026-12-21', 'My paycheck', 186000], ['2027-01-04', 'My paycheck', 186000],
      ['2027-01-05', 'Wife’s paycheck', 145000], ['2027-01-18', 'My paycheck', 186000], ['2027-01-20', 'Wife’s paycheck', 145000],
    ]);
  });
  it('a paused paycheck isn’t listed; a skipped payday isn’t either', () => {
    const paused = { ...two, recurring: two.recurring.map((r) => (r.id === 'rec_wife' ? { ...r, paused: true } : r)) };
    expect(nextPaydays(paused, TODAY).every((p) => p.name === 'My paycheck')).toBe(true);
    const skipped: WorkspaceData = { ...two, exceptions: [...two.exceptions, { id: 'ex1', recurringId: 'rec_wife', originalDate: '2026-12-20', action: 'skip', createdAt: 1, updatedAt: 1 } as never] };
    expect(nextPaydays(skipped, TODAY)[0]).toMatchObject({ date: '2026-12-21', name: 'My paycheck' });
  });
});

describe('form preview', () => {
  it('twice a month on the 5th and 20th: keep the date (the default), or move a Sunday payday', () => {
    expect(previewScheduleDates(wifeSchedule, 'none', TODAY)).toEqual(['2026-12-20', '2027-01-05', '2027-01-20']);
    expect(previewScheduleDates(wifeSchedule, 'before', TODAY)).toEqual(['2026-12-18', '2027-01-05', '2027-01-20']);
    expect(previewScheduleDates(wifeSchedule, 'after', TODAY)).toEqual(['2026-12-21', '2027-01-05', '2027-01-20']);
  });
  it('every 2 weeks from the next payday; an end date stops it', () => {
    expect(previewScheduleDates({ freq: 'weekly', interval: 2, anchor: '2026-12-21' }, 'none', TODAY)).toEqual(['2026-12-21', '2027-01-04', '2027-01-18']);
    expect(previewScheduleDates({ freq: 'weekly', interval: 2, anchor: '2026-12-21' }, 'none', TODAY, 3, '2027-01-10')).toEqual(['2026-12-21', '2027-01-04']);
  });
});
