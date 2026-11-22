import { describe, expect, it } from 'vitest';
import { accountBalance, computeSafeToSpend } from '@clarity/engine';
import { addTransaction, applyOps, buildHomeView, createRecurring, engineInput, occurrenceSuggestionFor, saveCaptured, seedCategories, setOccurrenceException, type CaptureItem } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';
import { draftOccurrenceLink, interpretLocal, reviewDraft, toCaptureItem, type CaptureContext, type CaptureDraft } from '../src';
import { Book } from '../../data/test/fixtures/settlement-harness';

/**
 * Phase 9A (audit H1): Clarity Capture recognises a scheduled payment the way the Add form does (the shared
 * `occurrenceSuggestionFor`, rule of Phase 4A.9). The audit's case, worked out by hand:
 *   Checking $3,000. Rent $1,450 monthly on the 15th. Today Sun, Nov 15, 2026. Safe to Spend looks through Dec 31:
 *   3,000 − 1,450 (Nov 15) − 1,450 (Dec 15) = $100.
 *   "Rent $1,450" captured AND linked: cash 1,550; the Nov 15 rent is recorded (not expected again) → 1,550 − 1,450 = $100.
 *   Captured without a link (the old behaviour, still what "don't link" does): 1,550 − 1,450 − 1,450 = −$1,350.
 */
const TODAY = '2026-11-15';
const monthly = (day: number) => ({ freq: 'monthly', interval: 1, day, anchor: '2026-01-15' }) as never;

function setup(extra: { name: string; cents: number }[] = []) {
  const b = new Book(); b.at('2026-11-01'); b.data = applyOps(b.data, seedCategories(b.ctx()));
  const chk = b.acct('Checking', 'checking', 300000);
  for (const x of [{ name: 'Rent', cents: 145000 }, ...extra]) {
    b.data = applyOps(b.data, createRecurring(b.ctx(), { name: x.name, kind: 'bill', accountId: chk, categoryId: 'cat_housing', schedule: monthly(15), amount: { type: 'fixed', cents: x.cents } }).ops);
  }
  b.at(TODAY);
  return { b, chk, rent: b.data.recurring.find((r) => r.name === 'Rent')! };
}
const ctxOf = (d: WorkspaceData): CaptureContext => ({ today: TODAY, currency: d.settings.baseCurrency, categories: d.categories, accounts: d.accounts, defaultAccountId: d.settings.defaultAccountId, transactions: d.transactions, recurring: d.recurring, exceptions: d.exceptions });
const read = (text: string, d: WorkspaceData) => interpretLocal(text, ctxOf(d)).drafts.map((x) => ({ ...x, acknowledged: [...x.acknowledged, 'date_assumed' as const, 'account_default' as const] }));
const sts = (d: WorkspaceData) => computeSafeToSpend(engineInput(d, TODAY)).cents;
const save = (b: Book, ds: CaptureDraft[]) => {
  const items = ds.map((x) => toCaptureItem(x, ctxOf(b.data)));
  expect(items.every(Boolean)).toBe(true);
  b.data = applyOps(b.data, saveCaptured(b.ctx(), items as CaptureItem[]).ops);
};
const upcomingRent = (d: WorkspaceData) => buildHomeView(d, TODAY).dashboard.upcoming.filter((u) => u.label === 'Rent').map((u) => [u.date, u.status]);

describe('the audit case: "Rent $1,450" on the day it is due', () => {
  it('a strong suggestion is shown and linked; balance and Safe to Spend count the payment once', () => {
    const { b, chk, rent } = setup();
    expect(sts(b.data)).toBe(10000);
    const [d] = read('Rent $1,450', b.data);
    const link = draftOccurrenceLink(d!, ctxOf(b.data));
    expect([link.suggestion?.strong, link.suggestion?.evidence, link.occurrence?.key]).toEqual([true, 'name', `${rent.id}|2026-11-15`]);
    expect(reviewDraft(d!, ctxOf(b.data)).filter((i) => i.blocking)).toEqual([]);
    save(b, [d!]);
    const tx = b.data.transactions.find((t) => t.merchant === 'Rent')!;
    expect(tx.occurrenceRef).toEqual({ recurringId: rent.id, originalDate: '2026-11-15' });
    expect(accountBalance(b.data.accounts.find((a) => a.id === chk)!, b.data.transactions, TODAY)).toBe(155000);
    expect(sts(b.data)).toBe(10000); // 1,550 − 1,450 (Dec 15)
    expect(upcomingRent(b.data)).toEqual([]); // Nov 15 recorded; Dec 15 is after the Upcoming window
    expect(buildHomeView(b.data, TODAY).dashboard.warnings.map((w) => w.title)).not.toContain('Short by $1,350.00');
  });

  it('the user rejects the suggestion: saved without a link, exactly as before (counted twice: −$1,350)', () => {
    const { b } = setup();
    const [d] = read('Rent $1,450', b.data);
    const no = { ...d!, occurrenceChoice: 'none' as const };
    expect(draftOccurrenceLink(no, ctxOf(b.data)).occurrence).toBeNull();
    save(b, [no]);
    expect(b.data.transactions.find((t) => t.merchant === 'Rent')!.occurrenceRef).toBeUndefined();
    expect(sts(b.data)).toBe(-135000);
  });
});

describe('strong, weak, several and no matches', () => {
  it('weak (amount and date only, "Landlord"): offered, never linked unless the user ticks it', () => {
    const { b, rent } = setup();
    const [d] = read('Paid $1,450 to Landlord', b.data);
    const link = draftOccurrenceLink(d!, ctxOf(b.data));
    expect([link.suggestion?.strong, link.suggestion?.occurrence.key, link.occurrence]).toEqual([false, `${rent.id}|2026-11-15`, null]);
    expect((toCaptureItem(d!, ctxOf(b.data)) as { input: { occurrenceRef?: unknown } }).input.occurrenceRef).toBeUndefined();
    const ticked = { ...d!, occurrenceChoice: link.suggestion!.occurrence.key };
    save(b, [ticked]);
    expect(b.data.transactions.find((t) => t.merchant === 'Landlord')!.occurrenceRef).toEqual({ recurringId: rent.id, originalDate: '2026-11-15' });
    expect(sts(b.data)).toBe(10000);
  });

  it('two bills of $1,450 due the same day: "Rent" links Rent only; no name is ambiguous and never linked', () => {
    const { b, rent } = setup([{ name: 'Storage unit', cents: 145000 }]);
    const [named] = read('Rent $1,450', b.data);
    expect(draftOccurrenceLink(named!, ctxOf(b.data)).occurrence?.recurringId).toBe(rent.id);
    const [plain] = read('Paid $1,450', b.data);
    const l = draftOccurrenceLink(plain!, ctxOf(b.data));
    expect([l.suggestion?.strong, l.suggestion?.ambiguous, l.occurrence]).toEqual([false, true, null]);
  });

  it('no match (coffee): nothing is offered and nothing is linked', () => {
    const { b } = setup();
    const [d] = read('Coffee $5', b.data);
    expect(draftOccurrenceLink(d!, ctxOf(b.data))).toEqual({ occurrence: null, suggestion: null, stale: false });
    save(b, [d!]);
    expect(b.data.transactions.some((t) => t.occurrenceRef)).toBe(false);
    expect(sts(b.data)).toBe(10000 - 500);
  });

  it('the same rule as the Add form (shared function), and a refund never settles a bill', () => {
    const { b } = setup();
    const [d] = read('Rent $1,450', b.data);
    const viaAdd = occurrenceSuggestionFor(b.data, TODAY, { kind: 'expense', accountId: d!.accountId!, date: d!.date!, amountCents: 145000, merchant: 'Rent' });
    expect(draftOccurrenceLink(d!, ctxOf(b.data)).suggestion).toEqual(viaAdd);
    expect(occurrenceSuggestionFor(b.data, TODAY, { kind: 'refund', accountId: d!.accountId!, date: TODAY, amountCents: 145000, merchant: 'Rent' })).toBeNull();
  });
});

describe('already paid, stale and duplicate links', () => {
  it('already paid with Mark paid: no suggestion, no second link; Safe to Spend unchanged except the new spending', () => {
    const { b, chk, rent } = setup();
    b.data = applyOps(b.data, addTransaction(b.ctx(), { kind: 'expense', accountId: chk, date: TODAY, amountCents: 145000, merchant: 'Rent', categoryId: 'cat_housing', occurrenceRef: { recurringId: rent.id, originalDate: '2026-11-15' } }).ops);
    const [d] = read('Rent $1,450', b.data);
    expect(draftOccurrenceLink(d!, ctxOf(b.data)).suggestion).toBeNull();
  });

  it('stale at review: the occurrence was skipped after it was chosen → blocking, nothing saved until chosen again', () => {
    const { b, rent } = setup();
    const [d] = read('Rent $1,450', b.data);
    const chosen = { ...d!, occurrenceChoice: `${rent.id}|2026-11-15` };
    b.data = applyOps(b.data, setOccurrenceException(b.ctx(), { recurringId: rent.id, originalDate: '2026-11-15' }, 'skip'));
    expect(draftOccurrenceLink(chosen, ctxOf(b.data))).toMatchObject({ occurrence: null, stale: true });
    expect(reviewDraft(chosen, ctxOf(b.data)).filter((i) => i.blocking).map((i) => i.code)).toEqual(['occurrence_unavailable']);
    expect(toCaptureItem(chosen, ctxOf(b.data))).toBeNull();
    expect(toCaptureItem({ ...chosen, occurrenceChoice: 'none' }, ctxOf(b.data))).not.toBeNull(); // "Don't link" clears it
  });

  it('stale at save (another tab): skipped, or recorded by another transaction, since the review → refused, nothing saved', () => {
    const { b, chk, rent } = setup();
    const [d] = read('Rent $1,450', b.data);
    const item = toCaptureItem(d!, ctxOf(b.data)) as CaptureItem;
    const skipped = applyOps(b.data, setOccurrenceException(b.ctx(), { recurringId: rent.id, originalDate: '2026-11-15' }, 'skip'));
    expect(() => saveCaptured({ ...b.ctx(), data: skipped }, [item])).toThrow(/Rent due Nov 15 was skipped since you reviewed this/);
    const paid = applyOps(b.data, addTransaction(b.ctx(), { kind: 'expense', accountId: chk, date: TODAY, amountCents: 145000, merchant: 'Rent paid', categoryId: null, occurrenceRef: { recurringId: rent.id, originalDate: '2026-11-15' } }).ops);
    expect(() => saveCaptured({ ...b.ctx(), data: paid }, [item])).toThrow(/Rent due Nov 15 is already recorded/);
  });

  it('two drafts in one batch both recording the same rent: refused as a whole (one transaction per scheduled payment)', () => {
    const { b } = setup();
    const ds = [...read('Rent $1,450', b.data), ...read('Rent $1,450', b.data)];
    const items = ds.map((x) => toCaptureItem(x, ctxOf(b.data))) as CaptureItem[];
    const before = b.data;
    expect(() => saveCaptured(b.ctx(), items)).toThrow(/Item 2: .*already recorded/);
    expect(b.data).toBe(before);
  });
});
