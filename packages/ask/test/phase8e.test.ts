import { describe, expect, it } from 'vitest';
import { addTransaction, applyOps, dailySnapshotOps, deleteTransaction, setOccurrenceException, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { ask, matchIntent, renderLine, savedAtText, validateResponse, type AnswerResponse, type Response } from '../src';
import { HISTORY_CHANGE_EXAMPLES, HISTORY_NONE, HISTORY_NONE_WEEK, HISTORY_NOT_COMPARABLE, STS_CHANGE } from '../src/wording';
import { askWorkspace, ctxOf } from './fixture';

/**
 * Phase 8E: "Why did my Safe to Spend change?" compared with the figure Clarity saved on Mon, Nov 16 at 9:14 AM (local
 * time); asked on Tue, Nov 17 (fixture.ts). Hand-worked: $812.50 then (see packages/data/test/sts-history.test.ts).
 */
const SAVED_AT = new Date(2026, 10, 16, 9, 14).getTime(); // local time, so the text is the same in every time zone
const WHEN = 'Mon, Nov 16 at 9:14 AM';
let n = 0;
const c = (data: WorkspaceData, today: string, now: number): Ctx => ({ data, now, today, newId: (p) => `${p}_q${++n}` });
const saved = (): WorkspaceData => { const d = askWorkspace(); return applyOps(d, dailySnapshotOps(c(d, '2026-11-16', SAVED_AT))); };
const change = (d: WorkspaceData, f: (x: Ctx) => Op[] | { ops: Op[] }) => { const r = f(c(d, '2026-11-17', SAVED_AT + 86_400_000)); return applyOps(d, Array.isArray(r) ? r : r.ops); };
function run(q: string, data: WorkspaceData): Response {
  const r = ask(q, ctxOf(data));
  expect([q, validateResponse(r, data).issues]).toEqual([q, []]);
  return r;
}
function a(q: string, data: WorkspaceData): AnswerResponse {
  const r = run(q, data);
  if (r.type !== 'answer') throw new Error(`expected an answer, got ${r.type}: ${'message' in r ? r.message : ''}`);
  return r;
}
const head = (r: AnswerResponse) => renderLine(r.headline, r.facts);
const lines = (r: AnswerResponse) => r.lines.map((l) => renderLine(l, r.facts));

describe('routing and the time it was saved', () => {
  it('change questions go to the comparison; "Why is Safe to Spend so low?" stays the current figure', () => {
    for (const q of ['Why did my Safe to Spend change?', 'What changed since yesterday?', 'Why is it lower than last week?', 'Why is Safe to Spend lower than last week?']) expect([q, matchIntent(q)?.intent]).toEqual([q, 'history_change']);
    expect(matchIntent('Why is Safe to Spend so low?')?.intent).toBe('safe_to_spend');
    expect(savedAtText('2026-11-16', SAVED_AT)).toBe(WHEN);
    expect(savedAtText('2026-11-16', new Date(2026, 10, 16, 0, 5).getTime())).toBe('Mon, Nov 16 at 12:05 AM');
    expect(savedAtText('2026-11-16', new Date(2026, 10, 16, 15, 0).getTime())).toBe('Mon, Nov 16 at 3:00 PM');
  });
});

describe('with a saved figure', () => {
  it('nothing changed: the same figure, with when it was saved', () => {
    const r = a('Why did my Safe to Spend change?', saved());
    expect(r.intent).toBe('sts_change');
    expect(head(r)).toBe(`Safe to Spend is the same as on ${WHEN}: $812.50.`);
    expect(r.caveats).toContain(STS_CHANGE.saved);
  });

  it('a purchase recorded since: lower by $40.00, then and now with their dates, the recorded change listed, the parts add up', () => {
    const d = change(saved(), (x) => addTransaction(x, { kind: 'expense', accountId: 'chk', date: '2026-11-17', amountCents: 4000, merchant: 'Garage', categoryId: null }));
    const r = a('What changed since yesterday?', d);
    expect(head(r)).toBe(`Safe to Spend is $40.00 lower than on ${WHEN}: $772.50 now, $812.50 then.`);
    expect(r.facts.find((f) => f.label === 'Safe to Spend then')).toMatchObject({ cents: 81250, basis: 'projected', date: '2026-11-16', source: 'data.stsSnapshot' });
    expect(r.facts.find((f) => f.label === 'Safe to Spend now')).toMatchObject({ cents: 77250, basis: 'projected', date: '2026-11-17' });
    expect(r.facts.find((f) => f.label === 'Difference')).toMatchObject({ cents: 4000, derivedFrom: { op: 'difference' } });
    expect(lines(r)).toEqual([
      'Recorded balances (actual, pending included): down $40.00.',
      'Nov 17: Garage (recorded) −$40.00 · Everyday Checking',
      'These changes add up to the difference.',
    ]);
    const garage = d.transactions.find((t) => t.merchant === 'Garage')!;
    expect(r.evidence).toContainEqual({ kind: 'transaction', id: garage.id });
    expect(r.facts.find((f) => f.label === 'Garage recorded')!.basis).toBe('recorded');
  });

  it('a scheduled payment moved past payday: higher by $90.00; shown as a forecast item, still an estimate', () => {
    const r = a('Why did my Safe to Spend change?', change(saved(), (x) => setOccurrenceException(x, { recurringId: 'r_elec', originalDate: '2026-11-18' }, 'move', { newDate: '2026-11-26' })));
    expect(head(r)).toBe(`Safe to Spend is $90.00 higher than on ${WHEN}: $902.50 now, $812.50 then.`);
    expect(lines(r)).toEqual([
      'Forecast items up to the lowest point (scheduled or planned, not yet happened):',
      'Electricity (moved from Nov 18 to Nov 26, estimated): $90.00',
      'These changes add up to the difference.',
    ]);
    expect(r.facts.find((f) => f.label === 'Electricity effect')!.basis).toBe('estimated');
    expect(r.evidence).toContainEqual({ kind: 'occurrence', recurringId: 'r_elec', originalDate: '2026-11-18' });
    expect(r.caveats).toContain('Estimated amounts are Clarity’s estimates, not recorded transactions; what you actually pay or receive can differ.');
  });

  it('a deleted transaction is named as deleted (its name is gone; no evidence that no longer exists)', () => {
    const r = a('Why did my Safe to Spend change?', change(saved(), (x) => deleteTransaction(x, 't12')));
    expect(head(r)).toBe(`Safe to Spend is $30.00 higher than on ${WHEN}: $842.50 now, $812.50 then.`);
    expect(lines(r)).toContain('Nov 16: A deleted transaction (deleted) $30.00 · Everyday Checking');
    expect(r.evidence).not.toContainEqual({ kind: 'transaction', id: 't12' });
  });

  it('when the saved parts don’t add up exactly, the difference is shown and said not to be traceable', () => {
    const d = saved();
    d.stsSnapshots[0] = { ...d.stsSnapshots[0]!, cents: 81350 }; // a figure its own parts don't rebuild
    const r = a('Why did my Safe to Spend change?', d);
    expect(head(r)).toBe(`Safe to Spend is $1.00 lower than on ${WHEN}: $812.50 now, $813.50 then.`);
    expect(lines(r)).toEqual(['Part of the difference, −$1.00, can’t be tied reliably to a single change: it comes from how the lowest point and the amounts set aside are worked out.']);
  });
});

describe('without a usable saved figure: said plainly, never rebuilt', () => {
  it('none saved yet; none from a week ago; another currency', () => {
    expect(run('Why did my Safe to Spend change?', askWorkspace())).toMatchObject({ type: 'unsupported', message: HISTORY_NONE, examples: HISTORY_CHANGE_EXAMPLES });
    expect(run('Why is it lower than last week?', saved())).toMatchObject({ type: 'unsupported', message: HISTORY_NONE_WEEK('Mon, Nov 16') });
    const eur = saved();
    eur.stsSnapshots[0] = { ...eur.stsSnapshots[0]!, currency: 'EUR' };
    expect(run('Why did my Safe to Spend change?', eur)).toMatchObject({ type: 'unsupported', message: HISTORY_NOT_COMPARABLE });
  });
});
