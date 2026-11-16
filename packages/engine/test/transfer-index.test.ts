import { describe, expect, it } from 'vitest';
import type { Account, Cents, ID, ISODate, Transaction } from '@clarity/shared';
import { addDays } from '@clarity/shared';
import {
  accountBalance, affectsBalance, balanceAsOfDate, buildTransferIndex, cardPaymentsInTransit, effectiveAmount, inOpeningBalance, isCardPaymentInTransit,
  isHistoryOnly, isPendingCredit, isUnpostedAsOf, isVoidedReturnLeg, pendingCreditTotal, pendingItems, pendingTotal, postedBalance, returnedWhileUnposted,
} from '../src/balances';
import { account, tx } from './builders';

/**
 * Phase 5B.1a: the card-payment and return lookups use a per-call index (performance only). These tests pin the
 * behaviour to the scanning implementation it replaced: a frozen copy of those functions (exactly as they were at
 * ef62618, renamed ref*) is the reference, and every result must be identical, with the index and without it (the
 * fallback scan used by callers that check a single transaction).
 */

// ---- Frozen reference: the scanning implementation as it was before Phase 5B.1a (do not "improve") ----
function refIsVoidedReturnLeg(account: Account, tx: Transaction, transactions: readonly Transaction[]): boolean {
  if (account.type !== 'credit_card' || tx.status !== 'pending' || !tx.returnOf || tx.accountId !== account.id) return false;
  return transactions.some((t) => t.transferGroupId === tx.returnOf && t.accountId === account.id && t.status === 'pending' && t.amountCents > 0);
}
function refReturnedWhileUnposted(account: Account, cardLeg: Transaction, transactions: readonly Transaction[]): Cents {
  let total = 0;
  for (const t of transactions) if (t.returnOf === cardLeg.transferGroupId && refIsVoidedReturnLeg(account, t, transactions)) total += -t.amountCents;
  return Math.min(total, cardLeg.amountCents);
}
function refEffectiveAmount(account: Account, tx: Transaction, transactions: readonly Transaction[] | undefined): Cents {
  if (!transactions || account.type !== 'credit_card' || tx.status !== 'pending' || tx.amountCents <= 0 || !tx.transferGroupId || tx.returnOf) return tx.amountCents;
  return tx.amountCents - refReturnedWhileUnposted(account, tx, transactions);
}
function refAffectsBalance(account: Account, tx: Transaction, balanceDate: ISODate, transactions?: readonly Transaction[]): boolean {
  return tx.accountId === account.id && !inOpeningBalance(account, tx) && !isHistoryOnly(tx, balanceDate) && !(transactions && refIsVoidedReturnLeg(account, tx, transactions));
}
function refIsCardPaymentInTransit(account: Account | undefined, tx: Transaction, transactions: readonly Transaction[]): boolean {
  return !!account && account.type === 'credit_card' && tx.accountId === account.id && tx.status === 'pending' && tx.amountCents > 0 && !!tx.transferGroupId && !tx.returnOf &&
    transactions.some((x) => x.transferGroupId === tx.transferGroupId && x.id !== tx.id && x.amountCents < 0) &&
    refReturnedWhileUnposted(account, tx, transactions) < tx.amountCents;
}
function refPendingCreditTotal(account: Account, transactions: readonly Transaction[], asOf: ISODate): Cents {
  const bd = balanceAsOfDate(account, transactions);
  let total = 0;
  for (const t of transactions) {
    if (!refAffectsBalance(account, t, bd, transactions) || t.date > asOf || !isPendingCredit(t)) continue;
    if (!refIsCardPaymentInTransit(account, t, transactions)) total += refEffectiveAmount(account, t, transactions);
  }
  return total;
}
function refCardPaymentsInTransit(accounts: readonly Account[], transactions: readonly Transaction[], asOf: ISODate) {
  const out: { cardId: ID; fromAccountId: ID | null; cents: Cents; txId: ID }[] = [];
  for (const a of accounts) {
    if (a.type !== 'credit_card') continue;
    const bd = balanceAsOfDate(a, transactions);
    for (const t of transactions) {
      if (!refAffectsBalance(a, t, bd, transactions) || t.date > asOf || !refIsCardPaymentInTransit(a, t, transactions)) continue;
      const from = transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id);
      out.push({ cardId: a.id, fromAccountId: from?.accountId ?? null, cents: t.amountCents - refReturnedWhileUnposted(a, t, transactions), txId: t.id });
    }
  }
  return out;
}
function refPendingItems(account: Account, transactions: readonly Transaction[], asOf: ISODate): Transaction[] {
  const bd = balanceAsOfDate(account, transactions);
  return transactions.filter((t) => refAffectsBalance(account, t, bd, transactions) && t.date <= asOf && t.status === 'pending' && refEffectiveAmount(account, t, transactions) !== 0);
}
function refAccountBalance(account: Account, transactions: readonly Transaction[], asOf: ISODate): Cents {
  const bd = balanceAsOfDate(account, transactions);
  let total = account.openingBalanceCents;
  for (const t of transactions) if (refAffectsBalance(account, t, bd, transactions) && t.date <= asOf) total += refEffectiveAmount(account, t, transactions);
  return total;
}
function refPendingTotal(account: Account, transactions: readonly Transaction[], asOf: ISODate): Cents {
  const bd = balanceAsOfDate(account, transactions);
  let total = 0;
  for (const t of transactions) if (refAffectsBalance(account, t, bd, transactions) && t.date <= asOf && isUnpostedAsOf(t, asOf)) total += refEffectiveAmount(account, t, transactions);
  return total;
}
// ---- end of frozen reference ----

const TODAY = '2026-11-16';
const D = '2026-11-10';
const chk = account({ id: 'chk', openingBalanceCents: 500000 });
const sav = account({ id: 'sav', type: 'savings', openingBalanceCents: 100000 });
const visa = account({ id: 'visa', type: 'credit_card', openingBalanceCents: -50000 });
const mc = account({ id: 'mc', type: 'credit_card', openingBalanceCents: -10000 });
const leg = (id: string, accountId: string, amountCents: number, group: string | undefined, extra: Partial<Transaction> = {}) =>
  tx({ id, accountId, date: D, amountCents, kind: 'transfer', ...(group !== undefined ? { transferGroupId: group } : {}), ...extra });
/** $200 card payment from checking: sent (posted at the bank), not yet posted by the card issuer. */
const payment = () => [leg('pay_out', 'chk', -20000, 'g1'), leg('pay_in', 'visa', 20000, 'g1', { status: 'pending' })];
const ret = (n: string, cents: number, cardStatus: Transaction['status'] = 'pending', cardAccount = 'visa') =>
  [leg(`${n}_chk`, 'chk', cents, n, { returnOf: 'g1' }), leg(`${n}_card`, cardAccount, -cents, n, { returnOf: 'g1', status: cardStatus })];

/** Every function, three ways: frozen reference, new with the caller's index, new without one (fallback scan). */
function sameAsReference(accounts: readonly Account[], txs: readonly Transaction[], asOfs: readonly ISODate[]): number {
  let checks = 0;
  const ix = buildTransferIndex(txs);
  const eq = (a: unknown, b: unknown) => { checks++; expect(b).toEqual(a); };
  for (const a of accounts) {
    const bd = balanceAsOfDate(a, txs);
    for (const t of txs) {
      const want = [refIsVoidedReturnLeg(a, t, txs), refReturnedWhileUnposted(a, t, txs), refEffectiveAmount(a, t, txs), refAffectsBalance(a, t, bd, txs), refIsCardPaymentInTransit(a, t, txs)];
      eq(want, [isVoidedReturnLeg(a, t, txs, ix), returnedWhileUnposted(a, t, txs, ix), effectiveAmount(a, t, txs, ix), affectsBalance(a, t, bd, txs, ix), isCardPaymentInTransit(a, t, txs, ix)]);
      eq(want, [isVoidedReturnLeg(a, t, txs), returnedWhileUnposted(a, t, txs), effectiveAmount(a, t, txs), affectsBalance(a, t, bd, txs), isCardPaymentInTransit(a, t, txs)]);
      eq(refEffectiveAmount(a, t, undefined), effectiveAmount(a, t, undefined));
    }
    for (const d of asOfs) {
      eq(refAccountBalance(a, txs, d), accountBalance(a, txs, d));
      eq(refPendingTotal(a, txs, d), pendingTotal(a, txs, d));
      eq(refPendingCreditTotal(a, txs, d), pendingCreditTotal(a, txs, d));
      eq(refPendingItems(a, txs, d).map((t) => t.id), pendingItems(a, txs, d).map((t) => t.id));
    }
  }
  for (const t of txs) eq(refIsCardPaymentInTransit(undefined, t, txs), isCardPaymentInTransit(undefined, t, txs, ix));
  for (const d of asOfs) eq(refCardPaymentsInTransit(accounts, txs, d), cardPaymentsInTransit(accounts, txs, d));
  return checks;
}

describe('5B.1a hand-calculated card payment and return cases', () => {
  const all = [chk, sav, visa, mc];
  it('$200 paid, $80 returned before the issuer posted either: $120 on its way, the return leg does not count', () => {
    const txs = [...payment(), ...ret('r1', 8000)];
    expect(effectiveAmount(visa, txs[1]!, txs)).toBe(12000);
    expect(isVoidedReturnLeg(visa, txs[3]!, txs)).toBe(true);
    expect(accountBalance(visa, txs, TODAY)).toBe(-38000); // -500.00 + 120.00
    expect(pendingTotal(visa, txs, TODAY)).toBe(12000);
    expect(postedBalance(visa, txs, TODAY)).toBe(-50000);
    expect(pendingCreditTotal(visa, txs, TODAY)).toBe(0); // in transit lowers the debt, not held back
    expect(pendingItems(visa, txs, TODAY).map((t) => t.id)).toEqual(['pay_in']);
    expect(cardPaymentsInTransit(all, txs, TODAY)).toEqual([{ cardId: 'visa', fromAccountId: 'chk', cents: 12000, txId: 'pay_in' }]);
    sameAsReference(all, txs, [TODAY]);
  });
  it('two partial returns ($50 + $30) leave $120', () => {
    const txs = [...payment(), ...ret('r1', 5000), ...ret('r2', 3000)];
    expect(returnedWhileUnposted(visa, txs[1]!, txs)).toBe(8000);
    expect(accountBalance(visa, txs, TODAY)).toBe(-38000);
    sameAsReference(all, txs, [TODAY]);
  });
  it('full return: nothing on its way, nothing pending', () => {
    const txs = [...payment(), ...ret('r1', 20000)];
    expect(effectiveAmount(visa, txs[1]!, txs)).toBe(0);
    expect(accountBalance(visa, txs, TODAY)).toBe(-50000);
    expect(pendingItems(visa, txs, TODAY)).toEqual([]);
    expect(cardPaymentsInTransit(all, txs, TODAY)).toEqual([]);
    expect(pendingCreditTotal(visa, txs, TODAY)).toBe(0);
    sameAsReference(all, txs, [TODAY]);
  });
  it('over-return ($250 against $200) is capped at the payment', () => {
    const txs = [...payment(), ...ret('r1', 25000)];
    expect(returnedWhileUnposted(visa, txs[1]!, txs)).toBe(20000);
    expect(effectiveAmount(visa, txs[1]!, txs)).toBe(0);
    expect(accountBalance(visa, txs, TODAY)).toBe(-50000);
    sameAsReference(all, txs, [TODAY]);
  });
  it('return already posted on the card: it counts, the payment stays whole', () => {
    const txs = [...payment(), ...ret('r1', 8000, 'confirmed')];
    expect(isVoidedReturnLeg(visa, txs[3]!, txs)).toBe(false);
    expect(effectiveAmount(visa, txs[1]!, txs)).toBe(20000);
    expect(accountBalance(visa, txs, TODAY)).toBe(-38000); // -500 + 200 - 80
    expect(pendingTotal(visa, txs, TODAY)).toBe(20000);
    expect(postedBalance(visa, txs, TODAY)).toBe(-58000);
    expect(cardPaymentsInTransit(all, txs, TODAY)).toEqual([{ cardId: 'visa', fromAccountId: 'chk', cents: 20000, txId: 'pay_in' }]);
    sameAsReference(all, txs, [TODAY]);
  });
  it('payment posted by the issuer, return still pending: the return counts as a pending debit', () => {
    const txs = [leg('pay_out', 'chk', -20000, 'g1'), leg('pay_in', 'visa', 20000, 'g1'), ...ret('r1', 8000)];
    expect(isVoidedReturnLeg(visa, txs[3]!, txs)).toBe(false);
    expect(accountBalance(visa, txs, TODAY)).toBe(-38000);
    expect(pendingTotal(visa, txs, TODAY)).toBe(-8000);
    expect(pendingItems(visa, txs, TODAY).map((t) => t.id)).toEqual(['r1_card']);
    expect(cardPaymentsInTransit(all, txs, TODAY)).toEqual([]);
    sameAsReference(all, txs, [TODAY]);
  });
  it('return recorded on another card: not a cancelled leg of this payment', () => {
    const txs = [...payment(), ...ret('r1', 8000, 'pending', 'mc')];
    expect(isVoidedReturnLeg(mc, txs[3]!, txs)).toBe(false);
    expect(returnedWhileUnposted(visa, txs[1]!, txs)).toBe(0);
    expect(accountBalance(visa, txs, TODAY)).toBe(-30000);
    expect(accountBalance(mc, txs, TODAY)).toBe(-18000);
    sameAsReference(all, txs, [TODAY]);
  });
  it('the paying account is the FIRST other leg in array order (three-leg group)', () => {
    const a = [leg('in', 'visa', 20000, 'g', { status: 'pending' }), leg('s', 'sav', -5000, 'g'), leg('c', 'chk', -15000, 'g')];
    expect(cardPaymentsInTransit(all, a, TODAY)[0]!.fromAccountId).toBe('sav');
    const b = [a[0]!, a[2]!, a[1]!];
    expect(cardPaymentsInTransit(all, b, TODAY)[0]!.fromAccountId).toBe('chk');
    sameAsReference(all, a, [TODAY]); sameAsReference(all, b, [TODAY]);
  });
  it('missing or empty group / return ids never match anything', () => {
    const txs = [
      leg('nogroup', 'visa', 5000, undefined, { status: 'pending' }), leg('empty', 'visa', 4000, '', { status: 'pending' }), leg('emptyout', 'chk', -4000, ''),
      leg('emptyret', 'visa', -1000, 'x', { status: 'pending', returnOf: '' }), leg('noret', 'chk', 1000, 'x'),
    ];
    for (const t of txs) expect(isCardPaymentInTransit(visa, t, txs)).toBe(false);
    expect(effectiveAmount(visa, txs[0]!, txs)).toBe(5000);
    expect(pendingCreditTotal(visa, txs, TODAY)).toBe(9000); // both held back: not payments
    const ix = buildTransferIndex(txs);
    expect([...ix.byGroup.keys()]).toEqual(['x']);
    expect([...ix.returnsOf.keys()]).toEqual([]);
    sameAsReference(all, txs, [TODAY]);
  });
  it('duplicate ids and a reused group id behave exactly as before', () => {
    const txs = [...payment(), leg('pay_in', 'visa', 7000, 'g1', { status: 'pending' }), leg('dup', 'chk', -7000, 'g1'), leg('dup', 'visa', 3000, 'g1', { status: 'pending' }), ...ret('r1', 8000)];
    sameAsReference(all, txs, [TODAY, addDays(TODAY, -10)]);
  });
  it('a sending leg that shares the card leg\'s id is not "another" leg: the payment is not in transit', () => {
    // (corrupt data: both legs of group gd have id "same"; the other-leg check compares ids, as before)
    const txs = [leg('same', 'visa', 3000, 'gd', { status: 'pending' }), leg('same', 'chk', -3000, 'gd')];
    expect(isCardPaymentInTransit(visa, txs[0]!, txs)).toBe(false);
    expect(pendingCreditTotal(visa, txs, TODAY)).toBe(3000); // held back like any pending credit
    expect(cardPaymentsInTransit([visa], txs, TODAY)).toEqual([]);
    sameAsReference([chk, visa], txs, [TODAY]);
  });
  it('archived card and confirmed balance', () => {
    const arch = { ...visa, archived: true, balanceConfirmedDate: '2026-11-05' };
    const txs = [...payment(), ...ret('r1', 8000), leg('old', 'visa', 3000, 'g9', { status: 'pending', date: '2026-11-01' }), leg('oldout', 'chk', -3000, 'g9', { date: '2026-11-01' })];
    sameAsReference([chk, arch], txs, [TODAY, '2026-11-05']);
  });
});

describe('5B.1a index', () => {
  it('keeps array order and never changes its input', () => {
    const txs = Object.freeze([...payment(), ...ret('r1', 8000), ...ret('r2', 2000), leg('z', 'sav', -1, 'g1')].map((t) => Object.freeze(t)));
    const before = JSON.stringify(txs);
    const ix = buildTransferIndex(txs);
    for (const [g, list] of ix.byGroup) expect(list).toEqual(txs.filter((t) => t.transferGroupId === g));
    for (const [g, list] of ix.returnsOf) expect(list).toEqual(txs.filter((t) => t.returnOf === g));
    expect([...ix.byGroup.keys()]).toEqual(['g1', 'r1', 'r2']);
    expect(ix.byGroup.get('g1')!.map((t) => t.id)).toEqual(['pay_out', 'pay_in', 'z']);
    expect(ix.returnsOf.get('g1')!.map((t) => t.id)).toEqual(['r1_chk', 'r1_card', 'r2_chk', 'r2_card']);
    // every function runs on frozen input (any write would throw in strict mode) and leaves it unchanged
    for (const a of [chk, visa]) { accountBalance(a, txs, TODAY); pendingTotal(a, txs, TODAY); pendingCreditTotal(a, txs, TODAY); pendingItems(a, txs, TODAY); }
    cardPaymentsInTransit([visa], txs, TODAY);
    expect(JSON.stringify(txs)).toBe(before);
  });
});

/** Seeded PRNG (mulberry32), so failures reproduce. */
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Card payments and returns in every state, odd and duplicate ids, reused groups, history flags, shuffled order. */
function adversarial(seed: number): { accounts: Account[]; txs: Transaction[] } {
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const int = (lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
  const opening = () => pick(['2026-01-01', '2026-10-01', '2026-11-05']);
  const confirmed = () => (r() < 0.3 ? { balanceConfirmedDate: pick(['2026-11-01', '2026-11-10', '2026-11-16']) } : {});
  const accounts = [
    account({ id: 'C', openingBalanceCents: int(-50000, 500000), openingDate: opening(), ...confirmed() }),
    account({ id: 'S', type: 'savings', openingBalanceCents: int(0, 200000), openingDate: opening(), ...confirmed() }),
    account({ id: 'V', type: 'credit_card', openingBalanceCents: -int(0, 90000), openingDate: opening(), ...confirmed() }),
    account({ id: 'M', type: 'credit_card', openingBalanceCents: -int(0, 50000), openingDate: opening(), archived: r() < 0.2, ...confirmed() }),
  ];
  const cards = ['V', 'M'], cashes = ['C', 'S'];
  const status = (): Transaction['status'] => (r() < 0.55 ? 'pending' : 'confirmed');
  const date = () => addDays(TODAY, int(-60, 20));
  let n = 0;
  const id = (p: string) => (r() < 0.03 ? `dup_${int(0, 3)}` : `${p}_${n++}`);
  const opt = (t: Transaction): Transaction => ({ ...t, ...(t.status !== 'pending' && r() < 0.15 ? { postedDate: addDays(t.date, int(0, 5)) } : {}), ...(r() < 0.08 ? { includedInBalance: true } : {}) });
  const txs: Transaction[] = [];
  for (let i = 0, k = int(5, 40); i < k; i++) txs.push(opt(tx({ id: id('e'), accountId: pick([...cards, ...cashes]), date: date(), amountCents: r() < 0.85 ? -int(1, 20000) : int(1, 20000), status: status() })));
  const groups: string[] = [];
  for (let i = 0, k = int(0, 30); i < k; i++) {
    const g = r() < 0.05 && groups.length ? pick(groups) : `g${i}`; groups.push(g);
    const d = date(), amt = int(1, 30000), to = pick(cards), from = r() < 0.9 ? pick(cashes) : pick(cards);
    if (r() < 0.95) txs.push(opt(tx({ id: id('po'), kind: 'transfer', accountId: from, date: r() < 0.9 ? d : date(), amountCents: -amt, transferGroupId: g, status: status() })));
    txs.push(opt(tx({ id: id('pi'), kind: 'transfer', accountId: to, date: d, amountCents: r() < 0.95 ? amt : -amt, transferGroupId: g, status: status() })));
    for (let j = 0, m = pick([0, 0, 1, 1, 2, 3]); j < m; j++) {
      const rg = `r${i}_${j}`, ra = pick([int(1, amt), amt, amt + int(1, 5000)]), rd = r() < 0.8 ? d : date();
      txs.push(opt(tx({ id: id('ro'), kind: 'transfer', accountId: r() < 0.9 ? from : pick(cashes), date: rd, amountCents: ra, transferGroupId: rg, returnOf: g, status: status() })));
      const ri = tx({ id: id('ri'), kind: 'transfer', accountId: r() < 0.9 ? to : pick(cards), date: rd, amountCents: r() < 0.95 ? -ra : ra, returnOf: r() < 0.97 ? g : pick(['nope', `${g}x`]), status: status() });
      txs.push(opt(r() < 0.95 ? { ...ri, transferGroupId: rg } : ri));
    }
  }
  for (let i = 0, k = int(0, 3); i < k; i++) txs.push(tx({ id: id('adj'), kind: 'adjustment', accountId: pick([...cards, ...cashes]), date: addDays(TODAY, int(-30, 0)), amountCents: int(-5000, 5000) }));
  for (let i = 0, k = int(0, 3); i < k; i++) txs.push(tx({ id: id('odd'), kind: 'transfer', accountId: pick(cards), date: date(), amountCents: int(1, 5000), status: 'pending', ...(r() < 0.5 ? { transferGroupId: '' } : {}), ...(r() < 0.5 ? { returnOf: '' } : {}) }));
  for (let i = txs.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [txs[i], txs[j]] = [txs[j]!, txs[i]!]; }
  return { accounts, txs };
}

describe('5B.1a randomized differential (frozen reference vs indexed and fallback paths)', () => {
  it('300 adversarial workspaces: identical results', () => {
    let checks = 0, voided = 0, inTransit = 0, capped = 0;
    for (let s = 1; s <= 300; s++) {
      const { accounts, txs } = adversarial(s);
      checks += sameAsReference(accounts, txs, [addDays(TODAY, -30), addDays(TODAY, -1), TODAY, addDays(TODAY, 10)]);
      for (const a of accounts) for (const t of txs) {
        if (refIsVoidedReturnLeg(a, t, txs)) voided++;
        if (refIsCardPaymentInTransit(a, t, txs)) inTransit++;
        if (refEffectiveAmount(a, t, txs) === 0 && t.amountCents > 0 && t.accountId === a.id && a.type === 'credit_card' && t.status === 'pending' && t.transferGroupId) capped++;
      }
    }
    // the generator really reaches the rules (not a vacuous pass)
    expect(voided).toBeGreaterThan(500);
    expect(inTransit).toBeGreaterThan(500);
    expect(capped).toBeGreaterThan(100);
    expect(checks).toBeGreaterThan(100000);
  });
});
