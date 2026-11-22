import { addDays, type RecurringItem, type Transaction } from '@clarity/shared';
import type { UnusualInput } from '../../src';
import { largeAccounts, largeCategories, largeHistory } from './large-history';

const T = 1_700_000_000_000;
/**
 * The generated history plus what Unusual activity looks for, injected deterministically in the last 60 days:
 * exact duplicates (some imported with different bank ids, some with the same id, some marked separate), large first
 * purchases from new payees, large outliers for frequent payees, a burst of purchases last month, scheduled items (one
 * linked purchase per month, one named like a frequent payee), and split purchases across categories.
 */
export function unusualLarge(n: number, today: string, seed = 42): UnusualInput {
  const base = largeHistory(n, today, seed);
  const extra: Transaction[] = [];
  let k = 0;
  const id = () => `ux_${String(++k).padStart(5, '0')}`;
  const recentExp = base.filter((t) => t.kind === 'expense' && !t.transferGroupId && t.date >= addDays(today, -59) && t.amountCents < 0);
  recentExp.slice(0, 40).forEach((t, i) => {
    const prov = i % 4 === 0 ? { source: 'import', externalId: `bank-${i}` } : i % 4 === 1 ? { source: 'import', externalId: `same-${i}` } : i % 4 === 2 ? { source: 'manual', separateFrom: [t.id] } : { source: 'manual' };
    if (i % 4 === 0) Object.assign(t, { provenance: { source: 'import', externalId: `bank-other-${i}` } });
    if (i % 4 === 1) Object.assign(t, { provenance: { source: 'import', externalId: `same-${i}` } });
    extra.push({ ...t, id: id(), provenance: prov } as Transaction);
  });
  for (let i = 0; i < 6; i++) extra.push({ ...recentExp[0]!, id: id(), date: addDays(today, -i * 7), merchant: `Brand New Store ${i}`, amountCents: -(250000 + i * 1000), splits: undefined, provenance: { source: 'manual' } } as Transaction);
  for (let i = 0; i < 4; i++) extra.push({ ...recentExp[0]!, id: id(), date: addDays(today, -i * 9), merchant: 'Payee 0', amountCents: -(90000 + i), splits: undefined, provenance: { source: 'manual' } } as Transaction);
  const last = addDays(`${today.slice(0, 7)}-01`, -1);
  for (let i = 0; i < 9; i++) extra.push({ ...recentExp[0]!, id: id(), accountId: 'chk', date: `${last.slice(0, 7)}-${String(2 + i * 3).padStart(2, '0')}`, merchant: 'Corner Bakery', categoryId: 'dining', amountCents: -(800 + i), splits: undefined, provenance: { source: 'manual' } } as Transaction);
  for (let m = 0; m < 8; m++) { const d = addDays(today, -m * 30); extra.push({ ...recentExp[0]!, id: id(), accountId: 'chk', date: d, merchant: 'City Power', categoryId: 'utilities', amountCents: -(9000 + m * 700), splits: undefined, occurrenceRef: { recurringId: 'r_power', originalDate: d }, provenance: { source: 'manual' } } as Transaction); }
  extra.push({ ...recentExp[0]!, id: id(), accountId: 'chk', date: addDays(today, -3), merchant: 'Split Mart', categoryId: null, amountCents: -30000, splits: [{ categoryId: 'groceries', amountCents: -20000 }, { categoryId: 'shopping', amountCents: -10000 }], provenance: { source: 'manual' } } as Transaction);
  const rec = (rid: string, name: string): RecurringItem => ({ id: rid, name, kind: 'bill', accountId: 'chk', categoryId: 'utilities', schedule: { freq: 'monthly', interval: 1, day: 5, anchor: '2024-01-05' }, amount: { type: 'fixed', cents: 9000 }, weekendRule: 'none', startDate: '2024-01-05', trackFrom: '2024-01-05', paused: false, createdAt: T, updatedAt: T } as never);
  return { transactions: [...base, ...extra], accounts: largeAccounts, categories: largeCategories, recurring: [rec('r_power', 'City Power'), rec('r_p3', 'Payee 3')], today, baseCurrency: 'USD' };
}

