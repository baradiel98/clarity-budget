import type { Category, ID, ISODate, Transaction } from '@clarity/shared';

/**
 * Phase 7A: the transaction search both Transactions screens used inline (web `Transactions.tsx`, mobile
 * `(tabs)/transactions.tsx`), extracted without changing either screen's results, so Ask Clarity can use the same rules.
 *
 * The two screens differ, and the differences are kept as explicit options rather than unified:
 *  - the web screen's text search also looks in the bank's raw description (`searchRawDescription: true`); mobile doesn't;
 *  - the web screen filters by account, category ('__none' = uncategorised) and type, and sorts by date, payee or amount;
 *    mobile only filters by date range and text and always lists newest first.
 * Reads only; never changes a record.
 */
export type TransactionTypeFilter = 'all' | 'expense' | 'income' | 'transfer';
export type TransactionSort = { key: 'date' | 'merchant' | 'amount'; dir: 1 | -1 };

export interface TransactionFilter {
  /** Inclusive ISO dates. Omitted = no limit on that side. */
  from?: ISODate;
  to?: ISODate;
  /** '' or omitted = every account. */
  accountId?: ID;
  /** '' or omitted = every category; '__none' = no category (and not a transfer, adjustment or split). A split matches any of its parts. */
  categoryId?: ID | '__none';
  /** 'expense' also lists refunds (as the web screen does). */
  type?: TransactionTypeFilter;
  /** Case-insensitive text, matched against payee, notes and category name (and the raw description when asked). */
  text?: string;
  searchRawDescription?: boolean;
  /** Default: date, newest first (same-day records: most recently created first). */
  sort?: TransactionSort;
}

export const DEFAULT_TRANSACTION_SORT: TransactionSort = { key: 'date', dir: -1 };

export function queryTransactions(
  transactions: readonly Transaction[],
  categories: ReadonlyMap<ID, Category> | readonly Category[],
  filter: TransactionFilter = {},
): Transaction[] {
  const cats: ReadonlyMap<ID, Category> = Array.isArray(categories) ? new Map((categories as readonly Category[]).map((c) => [c.id, c])) : (categories as ReadonlyMap<ID, Category>);
  const from = filter.from ?? '0000-01-01';
  const to = filter.to ?? '9999-12-31';
  const { accountId, categoryId, type = 'all', searchRawDescription = false } = filter;
  const needle = (filter.text ?? '').trim().toLowerCase();
  const list = transactions.filter((t) => {
    if (t.date < from || t.date > to) return false;
    if (accountId && t.accountId !== accountId) return false;
    if (categoryId === '__none' ? t.categoryId !== null || t.kind === 'transfer' || t.kind === 'adjustment' || (t.splits?.length ?? 0) > 0 : categoryId && t.categoryId !== categoryId && !t.splits?.some((s) => s.categoryId === categoryId)) return false;
    if (type === 'expense' && t.kind !== 'expense' && t.kind !== 'refund') return false;
    if (type === 'income' && t.kind !== 'income') return false;
    if (type === 'transfer' && t.kind !== 'transfer') return false;
    if (needle) {
      const hay = searchRawDescription
        ? `${t.merchant} ${t.notes} ${t.provenance.rawDescription ?? ''} ${cats.get(t.categoryId ?? '')?.name ?? ''}`
        : `${t.merchant} ${t.notes} ${cats.get(t.categoryId ?? '')?.name ?? ''}`;
      if (!hay.toLowerCase().includes(needle)) return false;
    }
    return true;
  });
  const sort = filter.sort ?? DEFAULT_TRANSACTION_SORT;
  const dir = sort.dir;
  list.sort((a, b) => {
    if (sort.key === 'amount') return (a.amountCents - b.amountCents) * dir;
    if (sort.key === 'merchant') return a.merchant.localeCompare(b.merchant) * dir;
    return (a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt) * dir;
  });
  return list;
}
