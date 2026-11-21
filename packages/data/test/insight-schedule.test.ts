import { describe, expect, it } from 'vitest';
import { buildDailyLedger } from '@clarity/engine';
import {
  cadenceSchedule, checkScheduleProposal, detectRecurringPayments, nameRecognized, proposalFromPattern, scheduleProposal, type ScheduleProposal,
} from '@clarity/insights';
import type { RecurringItem, WorkspaceData } from '@clarity/shared';
import { applyOps, createRecurring, engineInput, type Ctx, type RecurringInput } from '../src';

/** Phase 8D: a repeated payment proposed as a scheduled item. Records: fixtures/insight-schedule.ts. */
import { NOW, TODAY, workspace } from './fixtures/insight-schedule';
const input = (d: WorkspaceData) => ({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today: TODAY });
const proposal = (d: WorkspaceData, payee: string): ScheduleProposal => {
  const p = detectRecurringPayments(input(d)).patterns.find((x) => x.merchant === payee);
  if (!p) throw new Error(`no pattern for ${payee}`);
  return proposalFromPattern(p, input(d));
};
/** What the Planning form saves for these choices (the same schedule shape as the form builds from its fields). */
const formInput = (p: ScheduleProposal, more: Partial<RecurringInput> = {}): RecurringInput => ({
  name: p.name, kind: p.kind, accountId: p.accountId ?? 'chk', categoryId: p.categoryId, schedule: cadenceSchedule(p.freq, p.nextDate, p.lastDay), amount: p.amount, weekendRule: 'none', ...more,
});
let id = 0;
const ctx = (d: WorkspaceData): Ctx => ({ data: d, now: NOW, today: TODAY, newId: (pfx) => `${pfx}_new${++id}` });
const save = (d: WorkspaceData, i: RecurringInput) => { const r = createRecurring(ctx(d), i); return { data: applyOps(d, r.ops), item: r.item, ops: r.ops }; };

describe('the proposal: only what the records support', () => {
  it('monthly, the same each time: fixed $24.50, the card, Shopping; next Dec 10 (Nov 10 is already paid)', () => {
    const p = proposal(workspace(), 'Bookshop');
    expect(p).toMatchObject({ name: 'Bookshop', kind: 'bill', accountId: 'card', categoryId: 'shop', amount: { type: 'fixed', cents: 2450 }, freq: 'monthly', lastDay: false, nextDate: '2026-12-10', currency: 'USD' });
    expect(p.notes[0]).toBe('Every one of the 4 payments was $24.50, so the amount is proposed as the same every time.');
  });
  it('weekly, varying: an estimate (median $11.50), never a fixed amount; paid today, so next Nov 28', () => {
    const p = proposal(workspace(), 'Gym');
    expect(p).toMatchObject({ amount: { type: 'variable', cents: 1150 }, freq: 'weekly', nextDate: '2026-11-28', accountId: 'chk', categoryId: null });
    expect(p.notes[0]).toBe('The payments varied from $10.00 to $13.00, so the amount is proposed as varying, with $11.50 (the typical payment) as the estimate.');
  });
  it('every two weeks from two accounts: no account guessed; next is today (Nov 7 + 14 days)', () => {
    const p = proposal(workspace(), 'Cleaner');
    expect(p).toMatchObject({ freq: 'biweekly', accountId: null, nextDate: '2026-11-21', amount: { type: 'fixed', cents: 8000 } });
    expect(p.notes).toContain('The payments came from more than one account: choose the one it is paid from.');
  });
  it('month ends: on the last day of the month; next Nov 30', () => {
    expect(proposal(workspace(), 'Landlord')).toMatchObject({ freq: 'monthly', lastDay: true, nextDate: '2026-11-30', categoryId: 'housing' });
  });
  it('another currency: proposed in EUR on the EUR account', () => {
    expect(proposal(workspace(), 'Bäckerei')).toMatchObject({ currency: 'EUR', accountId: 'eur', nextDate: '2026-12-05' });
  });
  it('a pattern that is no longer found gives no proposal; making proposals changes nothing', () => {
    const d = workspace();
    const before = JSON.stringify(d);
    const detection = JSON.stringify(detectRecurringPayments(input(d)));
    for (const x of detectRecurringPayments(input(d)).patterns) scheduleProposal(x.id, input(d));
    expect(scheduleProposal('recurring:USD:nothing:monthly', input(d))).toBeNull();
    expect(JSON.stringify(d)).toBe(before);
    expect(JSON.stringify(detectRecurringPayments(input(d)))).toBe(detection);
  });
});

describe('saving with the existing command', () => {
  it('exactly one scheduled item; the payee is then counted as scheduled (linked to the new item), not listed again', () => {
    const d = workspace();
    const p = proposal(d, 'Bookshop');
    expect(checkScheduleProposal(p, { name: p.name, kind: p.kind, accountId: 'card' }, input(d))).toEqual({ ok: true, needsConfirmation: null });
    const r = save(d, formInput(p));
    expect(r.ops).toEqual([{ t: 'put', table: 'recurring', value: r.item }]); // one write, to the schedule only
    expect(r.data.recurring).toHaveLength(1);
    expect(r.data.transactions).toBe(d.transactions);
    expect(r.data.accounts).toBe(d.accounts);
    expect(r.item).toMatchObject({ name: 'Bookshop', kind: 'bill', accountId: 'card', amount: { type: 'fixed', cents: 2450 }, schedule: { freq: 'monthly', interval: 1, day: 10, anchor: '2026-12-10' }, trackFrom: TODAY });
    const after = detectRecurringPayments(input(r.data));
    expect(after.patterns.some((x) => x.merchantKey === 'bookshop')).toBe(false);
    expect(after.suppressed).toContainEqual(expect.objectContaining({ merchantKey: 'bookshop', reason: 'name_match', recurringId: r.item.id }));
    // the other findings are untouched
    expect(after.patterns.map((x) => x.id)).toEqual(detectRecurringPayments(input(d)).patterns.map((x) => x.id).filter((x) => !x.includes('bookshop')));
    // a second save of the same proposal is refused: already planned
    expect(checkScheduleProposal(p, { name: p.name, kind: p.kind, accountId: 'card' }, input(r.data))).toMatchObject({ ok: false, reason: 'already_planned', recurringId: r.item.id });
  });

  it('the forecast counts it from the next date only, through the existing schedule (the paid Nov 10 is never planned again)', () => {
    const d = workspace();
    const r = save(d, formInput(proposal(d, 'Bookshop')));
    const ledger = buildDailyLedger(engineInput(r.data, TODAY), { kind: 'account', accountId: 'card' });
    const entries = ledger.days.flatMap((x) => x.entries.map((e) => ({ date: x.date, label: e.label, cents: e.deltaCents })));
    expect(entries.filter((e) => e.label === 'Bookshop')[0]).toEqual({ date: '2026-12-10', label: 'Bookshop', cents: -2450 });
    expect(entries.some((e) => e.label === 'Bookshop' && e.date < '2026-12-10')).toBe(false);
  });

  it('a varying amount stays an estimate (the forecast marks it estimated)', () => {
    const d = workspace();
    const r = save(d, formInput(proposal(d, 'Gym')));
    expect(r.item.amount).toEqual({ type: 'variable', cents: 1150 });
    const ledger = buildDailyLedger(engineInput(r.data, TODAY), { kind: 'account', accountId: 'chk' });
    expect(ledger.days.find((x) => x.date === '2026-11-28')!.entries.find((e) => e.label === 'Gym')).toMatchObject({ deltaCents: -1150, basis: 'estimated' });
  });

  it('every proposed field can be changed; a renamed item is saved, and the form says Insights will keep listing the payments', () => {
    const d = workspace();
    const p = proposal(d, 'Bookshop');
    const r = save(d, formInput(p, { name: 'Reading club', kind: 'subscription', accountId: 'chk', categoryId: null, amount: { type: 'variable', cents: 3000 }, schedule: { freq: 'monthly', interval: 1, day: 12, anchor: '2026-12-12' } }));
    expect(r.item).toMatchObject({ name: 'Reading club', kind: 'subscription', accountId: 'chk', categoryId: null, amount: { type: 'variable', cents: 3000 }, schedule: { day: 12 } });
    expect(nameRecognized('Reading club', p)).toBe(false);
    expect(nameRecognized('Bookshop', p)).toBe(true);
    expect(nameRecognized('Bookshop membership', p)).toBe(true);
    expect(detectRecurringPayments(input(r.data)).patterns.some((x) => x.merchantKey === 'bookshop')).toBe(true);
  });
});

describe('checked again at save time', () => {
  it('the account: required, active, and in the payments’ currency', () => {
    const d = workspace();
    const eur = proposal(d, 'Bäckerei');
    expect(checkScheduleProposal(eur, { name: eur.name, kind: 'bill', accountId: 'chk' }, input(d))).toMatchObject({ ok: false, reason: 'account', message: 'These payments are in EUR. Choose an account in EUR; amounts in different currencies are never combined.' });
    expect(checkScheduleProposal(eur, { name: eur.name, kind: 'bill', accountId: '' }, input(d))).toMatchObject({ ok: false, reason: 'account' });
    expect(checkScheduleProposal(eur, { name: eur.name, kind: 'bill', accountId: 'old' }, input(d))).toMatchObject({ ok: false, reason: 'account' });
    expect(checkScheduleProposal(eur, { name: eur.name, kind: 'bill', accountId: 'eur' }, input(d))).toEqual({ ok: true, needsConfirmation: null });
  });

  it('changed records: a deleted payment, an amount that no longer fits the proposal, or no pattern any more → refused', () => {
    const d = workspace();
    const p = proposal(d, 'Bookshop');
    const chosen = { name: p.name, kind: p.kind, accountId: 'card' };
    const deleted = { ...d, transactions: d.transactions.filter((t) => t.id !== p.evidenceTxIds[0]) };
    expect(checkScheduleProposal(p, chosen, input(deleted))).toMatchObject({ ok: false, reason: 'stale' });
    const varied = { ...d, transactions: d.transactions.map((t) => (t.id === p.evidenceTxIds[1] ? { ...t, amountCents: -3900 } : t)) };
    expect(checkScheduleProposal(p, chosen, input(varied))).toMatchObject({ ok: false, reason: 'stale' });
    const gone = { ...d, transactions: d.transactions.filter((t) => t.merchant !== 'Bookshop' || t.date === '2026-11-10') };
    expect(checkScheduleProposal(p, chosen, input(gone))).toMatchObject({ ok: false, reason: 'stale' });
  });

  it('created or linked in the meantime (another tab): refused as already planned, naming the item', () => {
    const d = workspace();
    const p = proposal(d, 'Landlord');
    const other = save(d, formInput(p, { name: 'Landlord' })).data;
    const c = checkScheduleProposal(p, { name: p.name, kind: p.kind, accountId: 'chk' }, input(other));
    expect(c).toMatchObject({ ok: false, reason: 'already_planned', message: 'These payments are already planned as “Landlord” (it was added or linked since this form opened). Nothing was added; open Planning to check it.' });
  });

  it('a similar scheduled item, or one with the same name: never silently a duplicate, the user must confirm', () => {
    const similar: RecurringItem = { id: 'r_club', name: 'Book club', kind: 'bill', accountId: 'card', categoryId: 'shop', schedule: { freq: 'monthly', interval: 1, day: 10, anchor: '2026-08-10' }, amount: { type: 'fixed', cents: 2400 }, weekendRule: 'none', startDate: '2026-08-01', trackFrom: '2026-08-01', paused: false, createdAt: 0, updatedAt: 0 };
    const d = { ...workspace(), recurring: [similar] };
    const p = proposal(d, 'Bookshop');
    expect(p.similar).toEqual([{ recurringId: 'r_club', name: 'Book club' }]);
    expect(checkScheduleProposal(p, { name: p.name, kind: p.kind, accountId: 'card' }, input(d))).toEqual({ ok: true, needsConfirmation: { items: [{ recurringId: 'r_club', name: 'Book club' }], message: 'This may already be planned as “Book club”. Check Planning; add it only if it is a different payment.' } });
    const g = proposal(d, 'Gym');
    expect(checkScheduleProposal(g, { name: 'book club', kind: 'bill', accountId: 'chk' }, input(d))).toMatchObject({ ok: true, needsConfirmation: { items: [{ recurringId: 'r_club', name: 'Book club' }] } });
  });

  it('a similar item created while the form was open asks for confirmation (it isn’t treated as stale)', () => {
    const d = workspace();
    const p = proposal(d, 'Bookshop');
    const later = { ...d, recurring: [{ id: 'r_club', name: 'Book club', kind: 'bill' as const, accountId: 'card', categoryId: 'shop', schedule: { freq: 'monthly' as const, interval: 1, day: 10, anchor: '2026-08-10' }, amount: { type: 'fixed' as const, cents: 2400 }, weekendRule: 'none' as const, startDate: '2026-08-01', trackFrom: '2026-08-01', paused: false, createdAt: 0, updatedAt: 0 }] };
    expect(checkScheduleProposal(p, { name: p.name, kind: p.kind, accountId: 'card' }, input(later))).toMatchObject({ ok: true, needsConfirmation: { items: [{ recurringId: 'r_club' }] } });
  });
});
