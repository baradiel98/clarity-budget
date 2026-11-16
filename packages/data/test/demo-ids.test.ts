import { describe, expect, it } from 'vitest';
import { buildDemoWorkspace } from '../src';

/**
 * Sample-data ids (fixed 2026-11-16). The old generator multiplied past 2^53, so its low byte barely varied and ids
 * repeated: three sample transactions were silently replaced (Phone Sep 22, Shell Sep 26, Blue Bottle Coffee Nov 11).
 *
 * Hand count of what the builder creates for Fri, Nov 13, 2026 (accounts opened Oct 14):
 *   2 recent paychecks (Oct 22, Nov 5) + 4 linked bills (Rent Nov 1, Electricity Oct 18, Phone Oct 22, Streaming Nov 9)
 *   + 13 recent purchases + Jun–Sep 4 × (2 paychecks + 16 history items) + Oct before the 14th (1 paycheck + 8 items) = 100.
 */
const TODAY = '2026-11-13';
const NOW = Date.UTC(2026, 10, 13, 10);

describe('sample data ids', () => {
  const d = buildDemoWorkspace(TODAY, NOW);
  const tables = { accounts: d.accounts, transactions: d.transactions, recurring: d.recurring, exceptions: d.exceptions, categories: d.categories, importBatches: d.importBatches, mappingProfiles: d.mappingProfiles };

  it('every id in the whole sample is unique, and generated ids have the real shape (prefix + 16 base-36 characters)', () => {
    const all = Object.values(tables).flatMap((rows) => rows.map((r) => r.id));
    expect(new Set(all).size).toBe(all.length);
    for (const r of [...d.accounts, ...d.transactions, ...d.recurring]) expect(r.id).toMatch(/^[a-z]+_[0-9a-z]{16}$/);
  });

  it('nothing is overwritten: all 100 transactions are there, month by month', () => {
    expect(d.transactions).toHaveLength(100);
    const perMonth: Record<string, number> = {};
    for (const t of d.transactions) perMonth[t.date.slice(0, 7)] = (perMonth[t.date.slice(0, 7)] ?? 0) + 1;
    // Jun–Sep 18 each; Oct: 9 history + 5 purchases + Electricity and Phone + the Oct 22 paycheck = 17;
    // Nov: 8 purchases + Rent and Streaming + the Nov 5 paycheck = 11
    expect(perMonth).toEqual({ '2026-06': 18, '2026-07': 18, '2026-08': 18, '2026-09': 18, '2026-10': 17, '2026-11': 11 });
    expect([d.accounts.length, d.recurring.length]).toEqual([3, 7]);
  });

  it('the three records the old ids lost are present', () => {
    const has = (date: string, merchant: string, cents: number) => d.transactions.some((t) => t.date === date && t.merchant === merchant && t.amountCents === cents);
    expect(has('2026-09-22', 'Phone', -6500)).toBe(true);
    expect(has('2026-09-26', 'Shell', -3990)).toBe(true);
    expect(has('2026-11-11', 'Blue Bottle Coffee', -575)).toBe(true);
  });

  it('the same inputs give identical data, ids included; another seed changes only the ids', () => {
    expect(buildDemoWorkspace(TODAY, NOW)).toEqual(d);
    const other = buildDemoWorkspace(TODAY, NOW, 2);
    expect(other.transactions.map((t) => t.id)).not.toEqual(d.transactions.map((t) => t.id));
    const strip = (rows: readonly { id: string }[]) => rows.map(({ id: _id, ...rest }) => JSON.stringify(rest).replace(/"(acct|rec|tx)_[0-9a-z]{16}"/g, '"id"'));
    expect(strip(other.transactions)).toEqual(strip(d.transactions));
  });
});
