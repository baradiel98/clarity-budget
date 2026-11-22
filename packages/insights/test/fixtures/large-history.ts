import type { Account, Category, Transaction } from '@clarity/shared';
import { addDays } from '@clarity/shared';

/**
 * Phase 9B: a deterministic, realistic large history for equivalence tests and benchmarks (seeded PRNG, no Date.now()).
 * USD: Everyday Checking, Rewards Card (with a missing month), Savings (transfers only), an archived old card; EUR:
 * Girokonto. ~300 payees with a skewed (Zipf-like) frequency, 12 categories, about 5% split purchases, 4% refunds (half
 * linked to an earlier purchase, some landing in a later month), 3% transfers, monthly income, a few balance
 * adjustments, 5% pending. Dates spread over the three years up to `today`.
 */
const T = 1_700_000_000_000;
function prng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const acct = (id: string, name: string, type: Account['type'], currency: string, archived = false): Account =>
  ({ id, name, type, currency, openingBalanceCents: 0, openingDate: '2020-01-01', spendable: type !== 'credit_card', archived, createdAt: T, updatedAt: T }) as Account;
const CAT_IDS = ['groceries', 'dining', 'coffee', 'fuel', 'transport', 'shopping', 'health', 'travel', 'utilities', 'subs', 'gifts', 'pets'];

export const largeAccounts: Account[] = [acct('chk', 'Everyday Checking', 'checking', 'USD'), acct('card', 'Rewards Card', 'credit_card', 'USD'), acct('sav', 'Savings', 'savings', 'USD'), acct('old', 'Old Card', 'credit_card', 'USD', true), acct('eur', 'Girokonto', 'checking', 'EUR')];
export const largeCategories: Category[] = CAT_IDS.map((id) => ({ id, name: id[0]!.toUpperCase() + id.slice(1), kind: 'expense', group: 'Everyday', icon: 'tag', archived: false, createdAt: T, updatedAt: T }) as Category);

export function largeHistory(count: number, today: string, seed = 42): Transaction[] {
  const r = prng(seed);
  const pick = <X,>(xs: readonly X[]) => xs[Math.floor(r() * xs.length)]!;
  const payee = () => `Payee ${Math.floor(300 * Math.pow(r(), 2.2))}`; // skewed: low numbers are frequent
  const out: Transaction[] = [];
  const purchases: Transaction[] = [];
  let n = 0;
  const tx = (p: Partial<Transaction> & Pick<Transaction, 'accountId' | 'date' | 'amountCents' | 'merchant' | 'kind'>): Transaction => {
    const t = { id: `lh_${String(++n).padStart(6, '0')}`, status: r() < 0.05 ? 'pending' : 'confirmed', categoryId: null, notes: '', provenance: { source: 'import' }, createdAt: T + n, updatedAt: T + n, ...p } as Transaction;
    out.push(t);
    return t;
  };
  for (let i = 0; i < count; i++) {
    const date = addDays(today, -Math.floor(r() * 1095));
    // the card has no records at all in the month three months ago (a coverage gap the rules must skip)
    const gapMonth = addDays(today, -95).slice(0, 7);
    const x = r();
    const usdAcc = date.slice(0, 7) === gapMonth ? 'chk' : r() < 0.55 ? 'chk' : r() < 0.85 ? 'card' : 'old';
    if (x < 0.12) tx({ kind: 'expense', accountId: 'eur', date, amountCents: -(200 + Math.floor(r() * 15000)), merchant: payee(), categoryId: pick(CAT_IDS) });
    else if (x < 0.17) {
      const a = 300 + Math.floor(r() * 9000), b = 200 + Math.floor(r() * 6000);
      purchases.push(tx({ kind: 'expense', accountId: usdAcc, date, amountCents: -(a + b), merchant: payee(), categoryId: null, splits: [{ categoryId: pick(CAT_IDS), amountCents: -a }, { categoryId: pick(CAT_IDS), amountCents: -b }] } as never));
    } else if (x < 0.21) {
      const orig = purchases.length && r() < 0.5 ? pick(purchases) : null;
      const rdate = orig ? addDays(orig.date, Math.floor(r() * 40)) : date;
      if (rdate <= today) tx({ kind: 'refund', accountId: orig?.accountId ?? usdAcc, date: rdate, amountCents: 100 + Math.floor(r() * 4000), merchant: orig ? `Refund ${orig.merchant}` : payee(), categoryId: orig?.categoryId ?? pick(CAT_IDS), ...(orig ? { refundOfId: orig.id } : {}) } as never);
    } else if (x < 0.24) {
      const amt = 1000 + Math.floor(r() * 50000);
      const g = `grp_${n}`;
      tx({ kind: 'transfer', accountId: 'chk', date, amountCents: -amt, merchant: 'To savings', transferGroupId: g } as never);
      tx({ kind: 'transfer', accountId: 'sav', date, amountCents: amt, merchant: 'From checking', transferGroupId: g } as never);
    } else if (x < 0.27) tx({ kind: 'income', accountId: 'chk', date, amountCents: 150000 + Math.floor(r() * 100000), merchant: 'Employer', categoryId: null });
    else if (x < 0.28) tx({ kind: 'adjustment', accountId: usdAcc, date, amountCents: Math.floor(r() * 2000) - 1000, merchant: 'Balance adjustment' });
    else purchases.push(tx({ kind: 'expense', accountId: usdAcc, date, amountCents: -(100 + Math.floor(r() * (r() < 0.1 ? 60000 : 9000))), merchant: payee(), categoryId: r() < 0.06 ? null : pick(CAT_IDS) }));
  }
  return out;
}
