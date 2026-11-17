import type { Account, Category, Transaction, WorkspaceData } from '@clarity/shared';

/**
 * Phase 6E fixture (shared by the insights and mobile tests). Today Fri, Nov 13, 2026; "recent" = the last 60 days
 * (Sep 15 – Nov 13). USD: Checking; EUR: Euro Account; Savings and Visa only for transfers. Hand-worked:
 *
 * Detected
 *   Corner Grocery $190.00 on Nov 8: 9 earlier purchases $60, $61, $62, $63, $64, $65, $66, $68, $68 (Oct 25)
 *     → median $64.00, MAD $2.00, scale max($2.00, 5% of $64.00 = $3.20, $1.00) = $3.20;
 *     $126.00 above: 0.6745 × 126.00 / 3.20 = 26.6 ≥ 3.5 and ≥ $50 → Unusually large
 *   Furniture Hub $850.00 on Nov 2: first purchase from this payee; 64 earlier purchases over 6 months (Jun–Nov),
 *     95th percentile (nearest rank, the 61st of 64) $90.00 (Whole Foods), and ≥ $100 → Large first purchase
 *   Cinema $28.00 twice on Nov 10, same account, both entered by hand → Possible duplicate
 *   Daily Lunch: Jul 2, Aug 2, Sep 2 purchases (June is the first month of records), October 8
 *     → median 2; 8 ≥ 2 + 3 and ≥ 2 × 2 → More often than usual
 *   Dining (Daily Lunch + Coffee Spot): Jul–Sep 3 a month, October 10 → More often than usual
 *   Café Paris €150.00 on Nov 9 (EUR): 6 earlier purchases of €4.00 (MAD €0.00, scale €1.00) → Unusually large, in euros
 * Deliberately not flagged
 *   Corner Grocery $68.00 on Oct 25 (ordinary variation); Rare Shop $400.00 (only 4 earlier purchases);
 *   Coffee Spot $40.00 (6 × $4.00 before: an outlier, but only $36.00 above the median, under $50);
 *   Gadget Store $300.00 refunded $280.00 (net $20.00); Gym $250.00 linked to a scheduled item;
 *   WHOLE FOODS #123 $95.00 (the same payee as "Whole Foods", not new; within its usual range);
 *   Bakery New $30.00 (new, but under $100); Parking (linked to a scheduled item) 6 in October vs 1 a month;
 *   Kiosk $15.00 twice on Nov 11 with different bank ids; a $500 transfer to savings twice on Nov 12; card payments.
 */
export const UNUSUAL_TODAY = '2026-11-13';
const T = 1_700_000_000_000;
const acct = (id: string, name: string, type: Account['type'], currency: string): Account =>
  ({ id, name, type, currency, openingBalanceCents: 0, openingDate: '2026-06-01', spendable: type !== 'credit_card' && type !== 'savings', archived: false, createdAt: T, updatedAt: T }) as Account;
const cat = (id: string, name: string): Category => ({ id, name, kind: 'expense', group: 'Everyday', icon: 'tag', archived: false, createdAt: T, updatedAt: T }) as Category;

export function unusualWorkspace(base: WorkspaceData): WorkspaceData {
  let n = 0;
  const tx = (p: Partial<Transaction> & Pick<Transaction, 'date' | 'amountCents' | 'merchant'>): Transaction =>
    ({ id: `un_${String(++n).padStart(3, '0')}`, accountId: 'chk', kind: 'expense', status: 'confirmed', categoryId: null, notes: '', provenance: { source: 'manual' }, createdAt: T + n, updatedAt: T + n, ...p }) as Transaction;
  const out: Transaction[] = [];
  // Corner Grocery: 8 earlier purchases (groceries), then the large one
  ['2026-06-03', '2026-06-20', '2026-07-03', '2026-07-20', '2026-08-03', '2026-08-20', '2026-09-03', '2026-09-20'].forEach((date, i) => out.push(tx({ date, amountCents: -[6000, 6100, 6200, 6300, 6400, 6500, 6600, 6800][i]!, merchant: 'Corner Grocery', categoryId: 'groceries' })));
  out.push(tx({ date: '2026-10-25', amountCents: -6800, merchant: 'Corner Grocery', categoryId: 'groceries' }));
  out.push(tx({ date: '2026-11-08', amountCents: -19000, merchant: 'Corner Grocery', categoryId: 'groceries' }));
  // Daily Lunch (dining): June 3 (first month), Jul–Sep 2 each, October 8
  for (const [m, days] of [['06', [2, 9, 16]], ['07', [7, 21]], ['08', [7, 21]], ['09', [7, 21]], ['10', [1, 3, 6, 8, 13, 15, 20, 27]]] as const) for (const d of days) out.push(tx({ date: `2026-${m}-${String(d).padStart(2, '0')}`, amountCents: -1200, merchant: 'Daily Lunch', categoryId: 'dining' }));
  // Coffee Spot: 6 × $4.00, then $40.00
  ['2026-06-10', '2026-07-10', '2026-08-10', '2026-09-10', '2026-10-10', '2026-10-11'].forEach((date) => out.push(tx({ date, amountCents: -400, merchant: 'Coffee Spot', categoryId: 'dining' })));
  out.push(tx({ date: '2026-11-03', amountCents: -4000, merchant: 'Coffee Spot', categoryId: 'dining' }));
  // Rare Shop: 4 × $20.00, then $400.00
  ['2026-06-12', '2026-07-12', '2026-08-12', '2026-09-12'].forEach((date) => out.push(tx({ date, amountCents: -2000, merchant: 'Rare Shop' })));
  out.push(tx({ date: '2026-11-04', amountCents: -40000, merchant: 'Rare Shop' }));
  // Gadget Store: 6 × $30.00, then $300.00 mostly refunded
  ['2026-06-14', '2026-07-14', '2026-08-14', '2026-09-14', '2026-10-14', '2026-10-16'].forEach((date) => out.push(tx({ date, amountCents: -3000, merchant: 'Gadget Store' })));
  const gadget = tx({ date: '2026-11-01', amountCents: -30000, merchant: 'Gadget Store' });
  out.push(gadget, tx({ date: '2026-11-06', amountCents: 28000, kind: 'refund', merchant: 'Gadget Store refund', refundOfId: gadget.id }));
  // Gym: linked to a scheduled item; the last one is much larger
  ['2026-06-05', '2026-07-05', '2026-08-05', '2026-09-05', '2026-10-05'].forEach((date) => out.push(tx({ date, amountCents: -5000, merchant: 'Gym', occurrenceRef: { recurringId: 'rec_gym', originalDate: date } })));
  out.push(tx({ date: '2026-11-05', amountCents: -25000, merchant: 'Gym', occurrenceRef: { recurringId: 'rec_gym', originalDate: '2026-11-05' } }));
  // Whole Foods vs WHOLE FOODS #123
  ['2026-06-25', '2026-07-25', '2026-08-25', '2026-09-25', '2026-10-24', '2026-10-26'].forEach((date) => out.push(tx({ date, amountCents: -9000, merchant: 'Whole Foods', categoryId: 'groceries' })));
  out.push(tx({ date: '2026-11-07', amountCents: -9500, merchant: 'WHOLE FOODS #123', categoryId: 'groceries' }));
  // new payees
  out.push(tx({ date: '2026-11-02', amountCents: -85000, merchant: 'Furniture Hub' }));
  out.push(tx({ date: '2026-11-03', amountCents: -3000, merchant: 'Bakery New' }));
  // Parking: linked, 1 a month, then 6 in October
  for (const [m, days] of [['06', [4]], ['07', [4]], ['08', [4]], ['09', [4]], ['10', [2, 4, 9, 11, 18, 25]]] as const) for (const d of days) { const date = `2026-${m}-${String(d).padStart(2, '0')}`; out.push(tx({ date, amountCents: -800, merchant: 'Parking', occurrenceRef: { recurringId: 'rec_parking', originalDate: date } })); }
  // duplicates and look-alikes
  out.push(tx({ date: '2026-11-10', amountCents: -2800, merchant: 'Cinema' }), tx({ date: '2026-11-10', amountCents: -2800, merchant: 'Cinema' }));
  out.push(tx({ date: '2026-11-11', amountCents: -1500, merchant: 'Kiosk', provenance: { source: 'import', externalId: 'bank-1' } }), tx({ date: '2026-11-11', amountCents: -1500, merchant: 'Kiosk', provenance: { source: 'import', externalId: 'bank-2' } }));
  for (const g of ['t1', 't2']) out.push(tx({ date: '2026-11-12', amountCents: -50000, kind: 'transfer', merchant: 'To savings', transferGroupId: g }), tx({ accountId: 'sav', date: '2026-11-12', amountCents: 50000, kind: 'transfer', merchant: 'From checking', transferGroupId: g }));
  out.push(tx({ date: '2026-10-30', amountCents: -30000, kind: 'transfer', merchant: 'Card payment', transferGroupId: 'cp' }), tx({ accountId: 'visa', date: '2026-10-30', amountCents: 30000, kind: 'transfer', merchant: 'Card payment', transferGroupId: 'cp' }));
  // EUR: Café Paris 6 × €4.00, then €150.00
  ['2026-06-09', '2026-07-09', '2026-08-09', '2026-09-09', '2026-10-09', '2026-10-19'].forEach((date) => out.push(tx({ accountId: 'eur', date, amountCents: -400, merchant: 'Café Paris' })));
  out.push(tx({ accountId: 'eur', date: '2026-11-09', amountCents: -15000, merchant: 'Café Paris' }));
  return {
    ...base,
    accounts: [acct('chk', 'Checking', 'checking', 'USD'), acct('sav', 'Savings', 'savings', 'USD'), acct('visa', 'Visa', 'credit_card', 'USD'), acct('eur', 'Euro Account', 'checking', 'EUR')],
    categories: [cat('groceries', 'Groceries'), cat('dining', 'Dining')],
    transactions: out,
    recurring: [],
    exceptions: [],
  };
}
