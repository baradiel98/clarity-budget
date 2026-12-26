import { afterEach, describe, expect, it } from 'vitest';
import { setLocale, type RecurringItem, type WorkspaceData } from '@clarity/shared';
import { computeSafeToSpend } from '@clarity/engine';
import { buildDemoWorkspace, buildHomeView, createRecurring, engineInput, setOccurrenceException, type Ctx } from '../src';
import { applyOps } from '../src/ops';

/** Phase 64 (owner): the figure that dropped when a moved bill came back must say why, by how much, and only to those it touches. */
const TODAY = '2026-12-26';
const base = buildDemoWorkspace(TODAY, Date.parse('2026-12-26T10:00:00'));
const BEFORE = Date.parse('2026-12-20T10:00:00Z'), AFTER = Date.parse('2027-01-05T10:00:00Z');
let n = 0;
const ctx = (data: WorkspaceData, now: number): Ctx => ({ data, now, today: TODAY, newId: (p) => `${p}_m${n++}` });
const checking = base.accounts.find((a) => a.spendable)!.id;
/** An item on `usual` (monthly bill or once-only paycheck), moved to `to`. */
const moved = (usual: string, to: string, { now = BEFORE, kind = 'bill', name = 'Insurance', data = base }: { now?: number; kind?: RecurringItem['kind']; name?: string; data?: WorkspaceData } = {}) => {
  const r = createRecurring(ctx(data, now), { name, kind, accountId: checking, categoryId: null, schedule: { freq: 'once', date: usual }, amount: { type: 'fixed', cents: 300_00 } });
  const next = applyOps(data, r.ops);
  return applyOps(next, setOccurrenceException(ctx(next, now), { recurringId: r.item.id, originalDate: usual }, 'move', { newDate: to }));
};
const notice = (data: WorkspaceData) => buildHomeView(data, TODAY).stsExplanation.notice;
const sts = (data: WorkspaceData) => computeSafeToSpend(engineInput(data, TODAY));
afterEach(() => setLocale('en'));

describe('a bill whose move used to leave it out', () => {
  it('says by how much the figure dropped, which bill, and from when to when', () => {
    const data = moved('2027-02-20', '2026-12-29');
    expect(sts(base).cents).toBe(971_23); // what the version before showed: the bill was missing
    expect(sts(data).cents).toBe(671_23);
    expect(notice(data)).toBe('This is $300.00 lower than earlier versions of Clarity showed. They left out Insurance (moved from Feb 20 to Dec 29) by mistake; it is counted now.');
    setLocale('es');
    expect(notice(data)).toBe('Es $300.00 menos de lo que mostraban las versiones anteriores de Clarity. Omitían por error Insurance (movido del 20 feb al 29 dic); ahora se cuenta.');
  });
  it('two of them: one amount, both named', () => {
    const data = moved('2027-03-10', '2026-12-30', { name: 'Car tax', data: moved('2027-02-20', '2026-12-29') });
    expect(sts(data).cents).toBe(371_23);
    expect(notice(data)).toContain('$600.00 lower');
    expect(notice(data)).toContain('Insurance (moved from Feb 20 to Dec 29) and Car tax (moved from Mar 10 to Dec 30) by mistake; they are counted now.');
  });
  it('nobody else is told anything', () => {
    expect(notice(base)).toBeUndefined();
    expect(notice(moved('2027-01-20', '2026-12-29'))).toBeUndefined(); // was always counted
    expect(notice(moved('2027-02-05', '2026-12-29'))).toBeUndefined(); // within the week the old rule looked past the end
    expect(notice(moved('2027-02-20', '2026-12-29', { now: AFTER }))).toBeUndefined(); // moved once it was right
    expect(notice(moved('2027-02-20', '2027-03-20'))).toBeUndefined(); // not in the period
  });
  it('it goes once the bill is paid or its move is taken back', () => {
    const data = moved('2027-02-20', '2026-12-29');
    expect(notice({ ...data, exceptions: data.exceptions.map((e) => (e.newDate ? { ...e, action: 'skip' as const } : e)) })).toBeUndefined();
    expect(notice({ ...data, exceptions: base.exceptions })).toBeUndefined();
  });
});

describe('every moved item says so where it is counted', () => {
  it('in "Why this number?", with the day it was moved from', () => {
    for (const usual of ['2027-01-05', '2027-02-20']) {
      const line = sts(moved(usual, '2026-12-29')).explanation.lines.find((l) => l.label === 'Insurance')!;
      expect(line).toMatchObject({ date: '2026-12-29', cents: -300_00 });
      expect(line.note).toBe(usual === '2027-01-05' ? 'moved from Jan 5' : 'moved from Feb 20');
    }
  });
  it('an item that only follows its weekend rule was not moved by anyone', () => {
    expect(sts(base).explanation.lines.every((l) => !l.note?.includes('moved from'))).toBe(true);
  });
});
