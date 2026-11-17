import type { Account, Category, Transaction, WorkspaceData } from '@clarity/shared';

/**
 * Phase 6D fixture (shared by the insights and mobile tests). Today Fri, Nov 13, 2026. Records start Mon, Jun 1, so
 * Jun–Oct are complete months on record (5). USD accounts: Checking, Visa; EUR: Euro Account.
 *
 * Each month Jun–Sep (USD):  Market $200 on the 5th and $200 on the 20th (Groceries) = $400
 *                            Bistro on the 15th (Dining): $100, but $900 in August (one unusual month)
 * October (USD):             Market $200 (5th) + $260 (20th) − a $60 refund of the 20th purchase (Oct 22) = $400
 *                            Costco $150 on Oct 12, split Groceries $100 / Household $50
 *                            Bistro $100 (15th); Misc Shop $80 on Oct 25, uncategorized
 *                            plus a $1,000 transfer Checking → savings and a $300 card payment (never spending)
 * November so far:           Market $200 (5th)
 * EUR:                       Bäckerei €100 on the 10th of Jun–Sep (Jun 1 in June), €300 on Oct 10, €100 on Nov 10 (uncategorized)
 *
 * Hand-worked, October against the median of Jun–Sep (4 complete months):
 *   All spending  Jun $500, Jul $500, Aug $1,300, Sep $500 → median $500; Oct $400 + $150 + $100 + $80 = $730: +$230 (+46%)
 *   Groceries     $400 each → median $400; Oct $400 − ... = $200 + $260 − $60 + $100 (split) = $500: +$100 (+25%, boundary)
 *   Household     $0 → Oct $50 (+$50: the $50 boundary; new)
 *   Costco        $0 → Oct $150 (new)
 *   Uncategorized $0 → Oct $80 (new); Misc Shop has the same figures, so it isn't listed twice
 *   Dining        $100, $100, $900, $100 → median $100 (a mean would say $300); Oct $100: no change
 *   Market        $400 each; Oct $200 + $260 − $60 refund = $400: no change
 *   EUR total     €100 ×4 → median €100; Oct €300: +€200 (+200%), in euros only (Bäckerei/Uncategorized: same figures)
 * November 1–13 against the same days of Jun–Oct: USD $200 vs $200, $200, $200, $200, $350 (Costco) → median $200: no
 * change; EUR €100 vs €100 ×4, €300 → median €100: no change.
 */
export const SPENDING_TODAY = '2026-11-13';
const T = 1_700_000_000_000;
const acct = (id: string, name: string, type: Account['type'], currency: string): Account =>
  ({ id, name, type, currency, openingBalanceCents: 0, openingDate: '2026-06-01', spendable: type !== 'credit_card', archived: false, createdAt: T, updatedAt: T }) as Account;
const cat = (id: string, name: string): Category => ({ id, name, kind: 'expense', group: 'Everyday', icon: 'tag', archived: false, createdAt: T, updatedAt: T }) as Category;

export function spendingWorkspace(base: WorkspaceData): WorkspaceData {
  let n = 0;
  const tx = (p: Partial<Transaction> & Pick<Transaction, 'accountId' | 'date' | 'amountCents' | 'merchant'>): Transaction =>
    ({ id: `sp_${String(++n).padStart(3, '0')}`, kind: 'expense', status: 'confirmed', categoryId: null, notes: '', provenance: { source: 'manual' }, createdAt: T + n, updatedAt: T + n, ...p }) as Transaction;
  const out: Transaction[] = [];
  for (const m of ['06', '07', '08', '09']) {
    out.push(tx({ accountId: 'chk', date: `2026-${m}-05`, amountCents: -20000, merchant: 'Market', categoryId: 'groceries' }));
    out.push(tx({ accountId: 'chk', date: `2026-${m}-20`, amountCents: -20000, merchant: 'Market', categoryId: 'groceries' }));
    out.push(tx({ accountId: 'visa', date: `2026-${m}-15`, amountCents: m === '08' ? -90000 : -10000, merchant: 'Bistro', categoryId: 'dining' }));
    out.push(tx({ accountId: 'eur', date: `2026-${m}-10`, amountCents: -10000, merchant: 'Bäckerei' }));
  }
  // records start on Jun 1 in both currencies, so June is a complete month on record
  out[0] = { ...out[0]!, date: '2026-06-01' };
  out[3] = { ...out[3]!, date: '2026-06-01' };
  out.push(tx({ accountId: 'chk', date: '2026-10-05', amountCents: -20000, merchant: 'Market', categoryId: 'groceries' }));
  const big = tx({ accountId: 'chk', date: '2026-10-20', amountCents: -26000, merchant: 'Market', categoryId: 'groceries' });
  out.push(big);
  out.push(tx({ accountId: 'chk', date: '2026-10-22', amountCents: 6000, kind: 'refund', merchant: 'Market refund', categoryId: 'groceries', refundOfId: big.id }));
  out.push(tx({ accountId: 'visa', date: '2026-10-12', amountCents: -15000, merchant: 'Costco', categoryId: null, splits: [{ categoryId: 'groceries', amountCents: -10000 }, { categoryId: 'household', amountCents: -5000 }] } as Partial<Transaction> & Pick<Transaction, 'accountId' | 'date' | 'amountCents' | 'merchant'>));
  out.push(tx({ accountId: 'visa', date: '2026-10-15', amountCents: -10000, merchant: 'Bistro', categoryId: 'dining' }));
  out.push(tx({ accountId: 'chk', date: '2026-10-25', amountCents: -8000, merchant: 'Misc Shop' }));
  out.push(tx({ accountId: 'chk', date: '2026-10-28', amountCents: -100000, kind: 'transfer', merchant: 'To savings', transferGroupId: 'g1' }));
  out.push(tx({ accountId: 'sav', date: '2026-10-28', amountCents: 100000, kind: 'transfer', merchant: 'From checking', transferGroupId: 'g1' }));
  out.push(tx({ accountId: 'chk', date: '2026-10-30', amountCents: -30000, kind: 'transfer', merchant: 'Card payment', transferGroupId: 'g2' }));
  out.push(tx({ accountId: 'visa', date: '2026-10-30', amountCents: 30000, kind: 'transfer', merchant: 'Card payment', transferGroupId: 'g2' }));
  out.push(tx({ accountId: 'eur', date: '2026-10-10', amountCents: -30000, merchant: 'Bäckerei' }));
  out.push(tx({ accountId: 'chk', date: '2026-11-05', amountCents: -20000, merchant: 'Market', categoryId: 'groceries' }));
  out.push(tx({ accountId: 'eur', date: '2026-11-10', amountCents: -10000, merchant: 'Bäckerei' }));
  return {
    ...base,
    accounts: [acct('chk', 'Checking', 'checking', 'USD'), acct('sav', 'Savings', 'savings', 'USD'), acct('visa', 'Visa', 'credit_card', 'USD'), acct('eur', 'Euro Account', 'checking', 'EUR')],
    categories: [cat('groceries', 'Groceries'), cat('dining', 'Dining'), cat('household', 'Household')],
    transactions: out,
    recurring: [],
    exceptions: [],
  };
}
