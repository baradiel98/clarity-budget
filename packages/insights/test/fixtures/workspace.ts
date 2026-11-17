import { buildDemoWorkspace } from '@clarity/data';
import type { Account, Transaction, WorkspaceData } from '@clarity/shared';

/**
 * Phase 6B fixture, shared by the insights, mobile and web tests: the sample workspace (Fri, Nov 13, 2026), which has no
 * repeated payment of its own (Rent, Streaming, Electricity and Phone are already scheduled), plus a euro account and
 * four payees that repeat. Hand-worked from the dates and amounts below (intervals in days):
 *   City Gym       Everyday Checking  $45.00 on Aug 3, Sep 3, Oct 3, Nov 3       monthly, 31/30/31, 4 payments → Likely, fixed
 *   Lunch Club     Everyday Checking  $12.00, $15.50, $13.00 on Oct 23, 30, Nov 6 weekly, 7/7, 3 payments → Possible, variable
 *                                     (median $13.00; spread $3.50 > 10% of it)
 *   Mobile Carrier Everyday Checking  $65.00 on Jul 21, Aug 21, Sep 21, Oct 21    monthly, 31/31/30, 4 payments, but the
 *                                     scheduled "Phone" ($65.00 on the 22nd, same category) looks similar → Possible
 *   Musikdienst    Euro Account       €10.99 on Aug 10, Sep 10, Oct 10, Nov 10    monthly, 31/30/31, 4 payments → Likely, EUR
 */
export const INSIGHTS_TODAY = '2026-11-13';
export const INSIGHTS_NOW = Date.UTC(2026, 10, 13);

export function insightsWorkspace(): WorkspaceData {
  const d = buildDemoWorkspace(INSIGHTS_TODAY, INSIGHTS_NOW);
  const chk = d.accounts.find((a) => a.name === 'Everyday Checking')!;
  const eur: Account = { ...chk, id: 'acct_eur', name: 'Euro Account', currency: 'EUR', openingBalanceCents: 50000, spendable: false };
  const base = d.transactions.find((t) => t.accountId === chk.id && t.kind === 'expense' && !t.occurrenceRef && !t.transferGroupId)!;
  let n = 0;
  const tx = (accountId: string, merchant: string, date: string, cents: number, categoryId: string | null = null): Transaction => {
    const { occurrenceRef: _o, transferGroupId: _g, ...rest } = base;
    return { ...rest, id: `tx_ins_${String(++n).padStart(3, '0')}`, accountId, merchant, date, amountCents: -cents, categoryId, notes: '', status: 'confirmed', kind: 'expense' } as Transaction;
  };
  const added = [
    ...['2026-08-03', '2026-09-03', '2026-10-03', '2026-11-03'].map((date) => tx(chk.id, 'City Gym', date, 4500)),
    tx(chk.id, 'Lunch Club', '2026-10-23', 1200), tx(chk.id, 'Lunch Club', '2026-10-30', 1550), tx(chk.id, 'Lunch Club', '2026-11-06', 1300),
    ...['2026-07-21', '2026-08-21', '2026-09-21', '2026-10-21'].map((date) => tx(chk.id, 'Mobile Carrier', date, 6500, 'cat_internet')),
    ...['2026-08-10', '2026-09-10', '2026-10-10', '2026-11-10'].map((date) => tx(eur.id, 'Musikdienst', date, 1099)),
  ];
  return { ...d, accounts: [...d.accounts, eur], transactions: [...d.transactions, ...added] };
}
