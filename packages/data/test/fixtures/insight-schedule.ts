import type { Account, Transaction, WorkspaceData } from '@clarity/shared';
import { defaultSettings, emptyWorkspace } from '@clarity/data';

/**
 * Phase 8D: a repeated payment proposed as a scheduled item ("Add to Planning"). Hand-built records; today Sat, Nov 21,
 * 2026. Nothing is saved except by `createRecurring`, the same command the Planning form uses.
 *
 *   Bookshop   monthly on the 10th, $24.50 × 4 (Aug–Nov), Rewards card, Shopping      → fixed, Likely
 *   Gym        weekly (Oct 31, Nov 7, 14, 21), 10.00 / 12.00 / 11.00 / 13.00, Checking → varies, median (11 + 12) / 2 = 11.50
 *   Cleaner    every 2 weeks (Sep 26, Oct 10, 24, Nov 7), $80.00, Checking and Joint    → two accounts: the user chooses
 *   Landlord   month ends (Aug 31, Sep 30, Oct 31), $900.00, Checking, Housing          → last day of the month, Possible
 *   Bäckerei   monthly on the 5th, €12.00 × 3, Euro account                              → EUR
 */
export const TODAY = '2026-11-21';
export const NOW = Date.UTC(2026, 10, 21, 12);
const acct = (id: string, name: string, type: Account['type'], currency = 'USD', archived = false): Account =>
  ({ id, name, type, currency, openingBalanceCents: 500000, openingDate: '2026-07-01', spendable: type !== 'credit_card', archived, createdAt: 0, updatedAt: 0 });
let n = 0;
const tx = (accountId: string, date: string, cents: number, merchant: string, categoryId: string | null): Transaction =>
  ({ id: `t${++n}`, accountId, date, amountCents: -cents, kind: 'expense', status: 'confirmed', merchant, categoryId, notes: '', provenance: { source: 'manual' }, createdAt: n, updatedAt: 0 });
export function workspace(): WorkspaceData {
  n = 0;
  const w = emptyWorkspace({ ...defaultSettings(0, 'USD'), onboardingComplete: true, defaultAccountId: 'chk' });
  return {
    ...w,
    accounts: [acct('chk', 'Checking', 'checking'), acct('joint', 'Joint', 'checking'), acct('card', 'Rewards Card', 'credit_card'), acct('eur', 'Euro account', 'checking', 'EUR'), acct('old', 'Old account', 'checking', 'USD', true)],
    categories: [{ id: 'shop', name: 'Shopping', group: 'g', icon: 'bag', kind: 'expense', archived: false, createdAt: 0, updatedAt: 0 }, { id: 'housing', name: 'Housing', group: 'g', icon: 'home', kind: 'expense', archived: false, createdAt: 0, updatedAt: 0 }],
    transactions: [
      ...['2026-08-10', '2026-09-10', '2026-10-10', '2026-11-10'].map((d) => tx('card', d, 2450, 'Bookshop', 'shop')),
      ...([['2026-10-31', 1000], ['2026-11-07', 1200], ['2026-11-14', 1100], ['2026-11-21', 1300]] as const).map(([d, c]) => tx('chk', d, c, 'Gym', null)),
      ...([['2026-09-26', 'chk'], ['2026-10-10', 'joint'], ['2026-10-24', 'chk'], ['2026-11-07', 'joint']] as const).map(([d, a]) => tx(a, d, 8000, 'Cleaner', null)),
      ...['2026-08-31', '2026-09-30', '2026-10-31'].map((d) => tx('chk', d, 90000, 'Landlord', 'housing')),
      ...['2026-09-05', '2026-10-05', '2026-11-05'].map((d) => tx('eur', d, 1200, 'Bäckerei', null)),
    ],
  };
}
