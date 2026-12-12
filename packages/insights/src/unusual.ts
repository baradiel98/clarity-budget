import { merchantKey, normalizeDescription } from '@clarity/engine';
import { addDays, endOfMonth, formatCents, formatShortDate, formatWeekdayDate, type Account, type Category, type Cents, type CurrencyCode, type ID, type ISODate, type RecurringItem, type Transaction, tr, onLocale } from '@clarity/shared';
import { detectRecurringPayments } from './recurring';
import { insightResolver, markOf, type InsightMark, type InsightStates } from './state';
import { compare, joinList, lastMonthTarget, medianCents, monthsBefore, monthShortLabel, spendingAccountRecords, SPENDING_RULES } from './spending';

/**
 * Phase 6E: recorded transactions that are unusual compared with the user's own recorded history. This is NOT fraud
 * detection: nothing here says a transaction is wrong, unauthorized or suspicious, only that it stands out from what
 * was recorded before. Deterministic and local; it never changes a record, and it can't know about spending that was
 * never recorded.
 *
 * What counts: recorded purchases (kind 'expense', not part of a transfer). A purchase's amount is net of refunds that
 * point to it (`refundOfId`), so a refunded purchase isn't "large". Transfers, card payments and adjustments are never
 * purchases. Purchases linked to a scheduled item (`occurrenceRef`) are not flagged as large or new: they are planned.
 * Payees are compared by the engine's `merchantKey` (so "WHOLE FOODS #123" and "Whole Foods" are the same payee).
 * Every comparison is within one currency; amounts in different currencies are never compared or combined.
 */
export const UNUSUAL_RULES = {
  /** Only transactions in the last `recentDays` days (up to today) are checked as large, new or duplicated. */
  recentDays: 60,
  large: {
    /** Earlier recorded purchases from the same payee (same currency) needed before comparing. */
    minHistory: 5,
    /**
     * Robust outlier test (Iglewicz & Hoaglin's modified z-score): 0.6745 × (amount − median) / MAD ≥ 3.5. The median
     * and the median absolute deviation (MAD) aren't pulled by one odd purchase, unlike an average and a standard
     * deviation. Integer form: (amount − median) × 6745 ≥ 35000 × scale.
     */
    zNumerator: 6745,
    zDenominator: 35000,
    /** The scale is never below 5% of the median or $1.00, so identical history (MAD $0) doesn't flag a few cents. */
    minScalePctOfMedian: 5,
    minScaleCents: 100,
    /** …and the purchase must be at least this much above the median (inclusive): $50.00. */
    minAboveMedianCents: 5000,
  },
  newPayee: {
    /** Earlier recorded purchases in the currency needed to know what "large" means for this user… */
    minHistory: 30,
    /** …spread over at least this many different months. */
    minHistoryMonths: 3,
    /** The purchase must be at or above this percentile of those earlier purchases (nearest-rank)… */
    percentile: 95,
    /** …and at least this amount (inclusive): $100.00. */
    minCents: 10000,
  },
  frequency: {
    /** Months with recorded transactions needed, as in Phase 6D (same accounts, never an account's first month). */
    minHistoryMonths: SPENDING_RULES.minHistoryMonths,
    lookBackMonths: SPENDING_RULES.maxHistoryMonths,
    /** The usual (median) monthly count must be at least 1 (a payee or category already part of the user's months)… */
    minMedianCount: 1,
    /** …and the last month's count at least `minExtra` more AND at least `minRatio` × the median. */
    minExtra: 3,
    minRatio: 2,
  },
  /** At most this many listed per currency; the rest are counted. */
  maxShown: 8,
} as const;

export type UnusualKind = 'duplicate' | 'large' | 'new_payee' | 'frequency';
const UNUSUAL_TITLE__ = () => (tr('Unusual activity', 'Actividad inusual'));
export let UNUSUAL_TITLE = UNUSUAL_TITLE__();
const UNUSUAL_INTRO__ = () => (tr('Recorded transactions that stand out from your own recorded history. This doesn’t mean anything is wrong: it can only compare with what you have recorded or imported, and spending that was never entered isn’t included.', 'Movimientos registrados que destacan frente a tu propio historial registrado. No significa que algo esté mal: solo puede comparar con lo que registraste o importaste, y los gastos que nunca se ingresaron no se incluyen.'));
export let UNUSUAL_INTRO = UNUSUAL_INTRO__();
const UNUSUAL_KIND_LABEL__ = (): Record<UnusualKind, string> => ({
  duplicate: tr('Possible duplicate', 'Posible duplicado'),
  large: tr('Unusually large', 'Inusualmente grande'),
  new_payee: tr('Large first purchase', 'Primera compra grande'),
  frequency: tr('More often than usual', 'Más seguido de lo usual'),
});
export let UNUSUAL_KIND_LABEL: Record<UnusualKind, string> = UNUSUAL_KIND_LABEL__();
const UNUSUAL_INSUFFICIENT_TITLE__ = () => (tr('Not enough recorded history yet', 'Todavía no hay suficiente historial registrado'));
export let UNUSUAL_INSUFFICIENT_TITLE = UNUSUAL_INSUFFICIENT_TITLE__();
const UNUSUAL_INSUFFICIENT__ = () => (tr(`Clarity needs more recorded history to tell what is unusual: ${UNUSUAL_RULES.large.minHistory} earlier purchases from a payee, ${UNUSUAL_RULES.newPayee.minHistory} purchases over ${UNUSUAL_RULES.newPayee.minHistoryMonths} months, or ${UNUSUAL_RULES.frequency.minHistoryMonths} earlier months with recorded transactions. Possible duplicates are still checked.`, `Clarity necesita más historial registrado para saber qué es inusual: ${UNUSUAL_RULES.large.minHistory} compras anteriores a un beneficiario, ${UNUSUAL_RULES.newPayee.minHistory} compras en ${UNUSUAL_RULES.newPayee.minHistoryMonths} meses, o ${UNUSUAL_RULES.frequency.minHistoryMonths} meses anteriores con movimientos registrados. Los posibles duplicados se revisan de todos modos.`));
export let UNUSUAL_INSUFFICIENT = UNUSUAL_INSUFFICIENT__();
const UNUSUAL_NONE_TITLE__ = () => (tr('Nothing unusual in your recent records', 'Nada inusual en tus registros recientes'));
export let UNUSUAL_NONE_TITLE = UNUSUAL_NONE_TITLE__();
const UNUSUAL_NONE__ = () => (tr(`Nothing recorded in the last ${UNUSUAL_RULES.recentDays} days stands out from your recorded history, and no possible duplicates were found.`, `Nada registrado en los últimos ${UNUSUAL_RULES.recentDays} días destaca frente a tu historial registrado, y no se encontraron posibles duplicados.`));
export let UNUSUAL_NONE = UNUSUAL_NONE__();

export interface UnusualEvidence { transactionId: ID; date: ISODate; dateText: string; label: string; amountText: string; accountName: string; note?: string }

export interface UnusualCard extends InsightMark {
  id: string;
  kind: UnusualKind;
  kindLabel: string;
  currency: CurrencyCode;
  currencyNote?: string;
  title: string;
  /** The transaction it is about (the newest, for a duplicate); absent for a frequency card. */
  transactionId?: ID;
  date: ISODate;
  dateText: string;
  amountText: string;
  /** Why it is listed, in plain words. */
  reason: string;
  /** What it was compared with (the baseline). */
  baseline: string;
  /** The transactions behind it: the flagged one(s) first, then the history compared with (newest first). */
  evidence: UnusualEvidence[];
  /** Existing Transactions filter for the payee or category, when there is one. */
  transactions?: { from: ISODate; to: ISODate; q?: string; category?: string };
}

export interface UnusualView {
  state: 'insufficient_history' | 'none' | 'ready';
  cards: UnusualCard[];
  moreCount: number;
  dismissedCount: number;
  /** Keys of the findings hidden now (for "Show dismissed"). */
  dismissedKeys: string[];
}

export interface UnusualInput {
  transactions: readonly Transaction[];
  accounts: readonly Pick<Account, 'id' | 'name' | 'currency'>[];
  categories: readonly Pick<Category, 'id' | 'name'>[];
  recurring: readonly RecurringItem[];
  today: ISODate;
  baseCurrency: CurrencyCode;
}

const byDateId = (a: Transaction, b: Transaction) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const isPurchase = (t: Transaction) => t.kind === 'expense' && !t.transferGroupId && t.amountCents < 0;

/** Median absolute deviation (integer cents, same rounding as the median). */
export function madCents(values: readonly Cents[], median: Cents): Cents {
  return medianCents(values.map((v) => Math.abs(v - median)));
}

/** Is `amount` an unusually large outlier above `history` (both rules: modified z-score and the dollar floor)? */
export function isLargeOutlier(amount: Cents, history: readonly Cents[], rules = UNUSUAL_RULES.large): { outlier: boolean; median: Cents; mad: Cents; scale: Cents } {
  const median = medianCents(history);
  const mad = madCents(history, median);
  const scale = Math.max(mad, Math.ceil((median * rules.minScalePctOfMedian) / 100), rules.minScaleCents);
  const above = amount - median;
  const outlier = history.length >= rules.minHistory && above >= rules.minAboveMedianCents && above * rules.zNumerator >= rules.zDenominator * scale;
  return { outlier, median, mad, scale };
}

/**
 * Phase 9C (performance only): isLargeOutlier for a history already sorted ascending, with the same results (outlier,
 * median, MAD, scale): the median is read from the sorted list as `medianCents` reads it after sorting, and the absolute
 * deviations are produced in ascending order by merging the two sides of the median instead of sorting them again.
 * Proved equal to isLargeOutlier on random and edge-case histories (test/unusual-equivalence.test.ts).
 */
export function isLargeOutlierSorted(amount: Cents, sorted: readonly Cents[], rules = UNUSUAL_RULES.large): { outlier: boolean; median: Cents; mad: Cents; scale: Cents } {
  const pick = (s: (i: number) => Cents, n: number) => { const mid = n >> 1; return n % 2 ? s(mid) : Math.floor((s(mid - 1) + s(mid)) / 2); };
  const n = sorted.length;
  const median = pick((i) => sorted[i]!, n);
  // deviations |v − median|: below the median they shrink towards it, from it they grow: two ascending runs, merged
  let split = 0;
  while (split < n && sorted[split]! < median) split++;
  const dev: Cents[] = new Array(n);
  for (let i = split - 1, j = split, k = 0; k < n; k++) {
    const left = i >= 0 ? median - sorted[i]! : Infinity;
    const right = j < n ? sorted[j]! - median : Infinity;
    if (left <= right) { dev[k] = left; i--; } else { dev[k] = right; j++; }
  }
  const mad = pick((i) => dev[i]!, n);
  const scale = Math.max(mad, Math.ceil((median * rules.minScalePctOfMedian) / 100), rules.minScaleCents);
  const above = amount - median;
  const outlier = n >= rules.minHistory && above >= rules.minAboveMedianCents && above * rules.zNumerator >= rules.zDenominator * scale;
  return { outlier, median, mad, scale };
}

/** Nearest-rank percentile of integer cents. */
export function percentileCents(values: readonly Cents[], p: number): Cents {
  const s = [...values].sort((a, b) => a - b);
  return s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)]!;
}

/**
 * `states`: session-dismissed keys or saved dismissals and acknowledgements (Phase 6F). Fingerprints: a large or first
 * purchase's amount after linked refunds; a duplicate's records (also in its key); a frequency finding's count for its
 * month (the month is in its key).
 */
export function buildUnusualView(input: UnusualInput, states: InsightStates = new Set()): UnusualView {
  const resolve = insightResolver(states);
  const mk = (key: string, fingerprint: string, txIds: readonly ID[], period?: string) => { const { hidden: _h, ...m } = markOf(resolve, key, fingerprint, txIds, period); return m; };
  const curOf = new Map(input.accounts.map((a) => [a.id, a.currency] as const));
  const accountName = (id: ID) => input.accounts.find((a) => a.id === id)?.name ?? tr('Account', 'Cuenta');
  const catName = new Map(input.categories.map((c) => [c.id, c.name] as const));
  const all = input.transactions.filter((t) => t.date <= input.today).slice().sort(byDateId); // order-independent
  const since = addDays(input.today, -(UNUSUAL_RULES.recentDays - 1));
  const currencies = [...new Set(input.accounts.map((a) => a.currency))].sort((a, b) => (a === input.baseCurrency ? -1 : b === input.baseCurrency ? 1 : a < b ? -1 : 1));
  // payees already in the schedule (Phase 6A: linked or named like a scheduled item) never count as "more often"
  const scheduled = new Set(detectRecurringPayments({ transactions: input.transactions, accounts: input.accounts, recurring: input.recurring, today: input.today }).suppressed.map((s) => `${s.currency}\u0000${s.merchantKey}`));
  const found: UnusualCard[] = [];
  let enoughHistory = false;

  for (const cur of currencies) {
    const txs = all.filter((t) => curOf.get(t.accountId) === cur);
    if (txs.length === 0) continue;
    const money = (c: Cents) => formatCents(c, cur);
    const curNote = cur !== input.baseCurrency ? { currencyNote: tr(`Amounts in ${cur}`, `Montos en ${cur}`) } : {};
    // net amount of each purchase: refunds that point to it are taken off (engine semantics: refunds reduce spending)
    const refunded = new Map<ID, Cents>();
    for (const t of txs) if (t.kind === 'refund' && t.refundOfId) refunded.set(t.refundOfId, (refunded.get(t.refundOfId) ?? 0) + t.amountCents);
    const purchases = txs.filter(isPurchase).map((t) => ({ t, cents: Math.max(0, -t.amountCents - (refunded.get(t.id) ?? 0)), key: merchantKey(t.merchant) }));
    const ev = (t: Transaction, cents: Cents, note?: string): UnusualEvidence => ({ transactionId: t.id, date: t.date, dateText: formatShortDate(t.date), label: t.merchant || tr('Purchase', 'Compra'), amountText: money(cents), accountName: accountName(t.accountId), ...(note ? { note } : {}) });
    const recent = purchases.filter((p) => p.t.date >= since && p.key);
    // Phase 9C (performance only): each purchase's position in `purchases` (sorted by date and id) and, per payee key,
    // its purchases in that same order. They replace a scan of every purchase for each recent one.
    const position = new Map<Transaction, number>();
    const byKey = new Map<string, (typeof purchases)[number][]>();
    purchases.forEach((p, i) => { position.set(p.t, i); const l = byKey.get(p.key); if (l) l.push(p); else byKey.set(p.key, [p]); });

    // 1. Possible duplicates: the existing manual-entry rule (same account, date, amount and payee), unchanged.
    // Phase 9C: the engine's findPossibleDuplicates (same account, amount and date, same normalizeDescription of the
    // payee, another id), answered from an index of this currency's transactions by account, date and amount (kept in
    // `txs` order, as the filter returned them), each payee normalized once instead of once per comparison.
    const sameSlot = new Map<string, Transaction[]>();
    for (const t of txs) { const k = `${t.accountId}\u0000${t.date}\u0000${t.amountCents}`; const l = sameSlot.get(k); if (l) l.push(t); else sameSlot.set(k, [t]); }
    const normal = new Map<Transaction, string>();
    const norm = (t: Transaction) => { let v = normal.get(t); if (v === undefined) { v = normalizeDescription(t.merchant); normal.set(t, v); } return v; };
    const possibleDuplicates = (c: Transaction) => { const m = norm(c); return (sameSlot.get(`${c.accountId}\u0000${c.date}\u0000${c.amountCents}`) ?? []).filter((t) => t.id !== c.id && norm(t) === m); };
    const seen = new Set<string>();
    for (const p of recent) {
      const others = possibleDuplicates(p.t).filter((o) => isPurchase(o)
        // the user or the bank already said they are different
        && !(p.t.provenance.separateFrom ?? []).includes(o.id) && !(o.provenance.separateFrom ?? []).includes(p.t.id)
        && !(p.t.provenance.externalId && o.provenance.externalId && p.t.provenance.externalId !== o.provenance.externalId));
      if (others.length === 0) continue;
      const group = [p.t, ...others].sort(byDateId);
      const id = `unusual:${cur}:duplicate:${group.map((t) => t.id).join('+')}`;
      if (seen.has(id)) continue;
      seen.add(id);
      found.push({
        ...mk(id, group.map((t) => t.id).join('+'), group.map((t) => t.id)),
        id, kind: 'duplicate', kindLabel: UNUSUAL_KIND_LABEL.duplicate, currency: cur, ...curNote,
        title: p.t.merchant || tr('Purchase', 'Compra'), transactionId: group.at(-1)!.id, date: p.t.date, dateText: formatWeekdayDate(p.t.date), amountText: money(-p.t.amountCents),
        reason: tr(`${group.length} recorded transactions have the same account, date, amount and payee. They may be one purchase recorded twice, or separate purchases; only you can tell.`, `${group.length} movimientos registrados tienen la misma cuenta, fecha, monto y beneficiario. Pueden ser una compra registrada dos veces o compras distintas; solo tú lo sabes.`),
        baseline: tr(`Matched on: ${accountName(p.t.accountId)}, ${formatWeekdayDate(p.t.date)}, ${money(-p.t.amountCents)}, ${p.t.merchant || 'no payee'}.`, `Coincide en: ${accountName(p.t.accountId)}, ${formatWeekdayDate(p.t.date)}, ${money(-p.t.amountCents)}, ${p.t.merchant || 'sin beneficiario'}.`),
        evidence: group.map((t) => ev(t, -t.amountCents, t.provenance.source === 'import' ? tr('Imported', 'Importado') : tr('Entered by hand', 'Ingresado a mano'))),
      });
    }

    // 2. Unusually large for this payee (5+ earlier purchases from it, same currency)
    // Phase 9C (performance only): per payee, the earlier purchases' amounts are kept sorted as the recent purchases are
    // taken in date order (they only ever grow), so the median and MAD don't sort the whole history again each time.
    const sortedSoFar = new Map<string, { next: number; cents: Cents[] }>();
    for (const p of recent) {
      if (p.t.occurrenceRef || p.cents === 0) continue;
      // earlier means an earlier day: a purchase from the same day isn't history for this one
      const list = byKey.get(p.key)!;
      const history = list.filter((h) => h.t.date < p.t.date); // Phase 9C: this payee's purchases only (same order)
      if (history.length >= UNUSUAL_RULES.large.minHistory) enoughHistory = true;
      let acc = sortedSoFar.get(p.key);
      if (!acc) { acc = { next: 0, cents: [] }; sortedSoFar.set(p.key, acc); }
      while (acc.next < history.length) { // history is a prefix of `list` (sorted by date); add what is new to it, in order
        const c = list[acc.next++]!.cents;
        let lo = 0, hi = acc.cents.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (acc.cents[mid]! <= c) lo = mid + 1; else hi = mid; }
        acc.cents.splice(lo, 0, c);
      }
      // fewer than minHistory earlier purchases can never be an outlier (isLargeOutlier's own condition)
      if (history.length < UNUSUAL_RULES.large.minHistory) continue;
      const r = isLargeOutlierSorted(p.cents, acc.cents);
      if (!r.outlier) continue;
      found.push({
        ...mk(`unusual:${cur}:large:${p.t.id}`, String(p.cents), [p.t.id]),
        id: `unusual:${cur}:large:${p.t.id}`, kind: 'large', kindLabel: UNUSUAL_KIND_LABEL.large, currency: cur, ...curNote,
        title: p.t.merchant, transactionId: p.t.id, date: p.t.date, dateText: formatWeekdayDate(p.t.date), amountText: money(p.cents),
        reason: tr(`Unusually large compared with your recorded history: ${money(p.cents)} is ${money(p.cents - r.median)} more than the usual (median) amount of your ${history.length} earlier recorded purchases from this payee.`, `Inusualmente grande frente a tu historial registrado: ${money(p.cents)} es ${money(p.cents - r.median)} más que el monto usual (mediana) de tus ${history.length} compras anteriores registradas a este beneficiario.`),
        baseline: tr(`Median of ${history.length} earlier purchases: ${money(r.median)}; their usual variation (median absolute deviation): ${money(r.mad)}.`, `Mediana de ${history.length} compras anteriores: ${money(r.median)}; su variación usual (desviación absoluta mediana): ${money(r.mad)}.`),
        evidence: [ev(p.t, p.cents, tr('This purchase', 'Esta compra')), ...history.slice().reverse().slice(0, 12).map((h) => ev(h.t, h.cents))],
        transactions: { q: p.t.merchant, from: history[0]!.t.date, to: p.t.date },
      });
    }

    // 3. A large first purchase from a payee never recorded before (in this currency).
    // Phase 9C: `purchases` is sorted by date and id, so the purchases before this one are exactly the ones before its
    // position, and the payee is new exactly when its first purchase is this one. The distinct months before each
    // position are counted once. The earlier list is only built for a new payee (the rest are skipped first, as before).
    const monthsBeforeAt: number[] = [];
    { const m = new Set<string>(); for (const p of purchases) { monthsBeforeAt.push(m.size); m.add(p.t.date.slice(0, 7)); } }
    for (const p of recent) {
      if (p.t.occurrenceRef || p.cents === 0) continue;
      const at = position.get(p.t)!;
      if (byKey.get(p.key)![0] !== p) continue; // not new
      if (at < UNUSUAL_RULES.newPayee.minHistory || monthsBeforeAt[at]! < UNUSUAL_RULES.newPayee.minHistoryMonths) continue;
      const earlier = purchases.slice(0, at);
      const months = { size: monthsBeforeAt[at]! };
      enoughHistory = true;
      const p95 = percentileCents(earlier.map((h) => h.cents), UNUSUAL_RULES.newPayee.percentile);
      if (p.cents < p95 || p.cents < UNUSUAL_RULES.newPayee.minCents) continue;
      const largest = earlier.slice().sort((a, b) => b.cents - a.cents || byDateId(b.t, a.t)).slice(0, 5);
      found.push({
        ...mk(`unusual:${cur}:new_payee:${p.t.id}`, String(p.cents), [p.t.id]),
        id: `unusual:${cur}:new_payee:${p.t.id}`, kind: 'new_payee', kindLabel: UNUSUAL_KIND_LABEL.new_payee, currency: cur, ...curNote,
        title: p.t.merchant, transactionId: p.t.id, date: p.t.date, dateText: formatWeekdayDate(p.t.date), amountText: money(p.cents),
        reason: tr(`Your first recorded purchase from this payee, and larger than ${UNUSUAL_RULES.newPayee.percentile}% of your ${earlier.length} earlier recorded purchases in ${cur}.`, `Tu primera compra registrada a este beneficiario, y mayor que el ${UNUSUAL_RULES.newPayee.percentile}% de tus ${earlier.length} compras anteriores registradas en ${cur}.`),
        baseline: tr(`${UNUSUAL_RULES.newPayee.percentile}th percentile of ${earlier.length} earlier purchases over ${months.size} months: ${money(p95)}. Your largest earlier purchases are listed.`, `Percentil ${UNUSUAL_RULES.newPayee.percentile} de ${earlier.length} compras anteriores en ${months.size} meses: ${money(p95)}. Se muestran tus compras anteriores más grandes.`),
        evidence: [ev(p.t, p.cents, tr('This purchase', 'Esta compra')), ...largest.map((h) => ev(h.t, h.cents))],
      });
    }

    // 4. More purchases than usual from a payee or in a category last month (Phase 6D months and accounts)
    const accounts = spendingAccountRecords(txs, accountName);
    const current = input.today.slice(0, 7);
    const target = lastMonthTarget(current);
    const cmp = compare('month', target, monthsBefore(target.month, UNUSUAL_RULES.frequency.lookBackMonths, (m) => endOfMonth(`${m}-01`)), accounts, { ...SPENDING_RULES, minHistoryMonths: UNUSUAL_RULES.frequency.minHistoryMonths });
    if (!('none' in cmp)) {
      enoughHistory = true;
      const ids = new Set(cmp.accounts.map((a) => a.id));
      const mine = purchases.filter((p) => ids.has(p.t.accountId));
      const inPeriod = (p: (typeof mine)[number], from: ISODate, to: ISODate) => p.t.date >= from && p.t.date <= to;
      type G = { kind: 'payee' | 'category'; key: string; title: string; members: typeof mine; link: { q?: string; category?: string } };
      const groups: G[] = [];
      const payees = new Map<string, typeof mine>();
      for (const p of mine) if (p.key) { const l = payees.get(p.key); if (l) l.push(p); else payees.set(p.key, [p]); } // Phase 9C: appended, not copied
      for (const [k, ms] of payees) if (!scheduled.has(`${cur}\u0000${k}`) && !ms.some((m) => m.t.occurrenceRef)) groups.push({ kind: 'payee', key: k, title: ms.at(-1)!.t.merchant, members: ms, link: { q: ms.at(-1)!.t.merchant } });
      const cats = new Map<string, typeof mine>();
      for (const p of mine) {
        if (p.t.occurrenceRef) continue; // scheduled payments repeat by design
        const ids2 = p.t.splits?.length ? [...new Set(p.t.splits.map((s) => s.categoryId))] : [p.t.categoryId];
        for (const c of ids2) { const l = cats.get(c ?? 'none'); if (l) l.push(p); else cats.set(c ?? 'none', [p]); } // a split purchase counts once per category it touches (Phase 9C: appended, not copied)
      }
      // a category whose purchases are all from one payee would only repeat that payee's card
      for (const [k, ms] of cats) if (new Set(ms.map((m) => m.key)).size > 1) groups.push({ kind: 'category', key: k, title: k === 'none' ? tr('Uncategorized', 'Sin categoría') : catName.get(k) ?? tr('Unknown category', 'Categoría desconocida'), members: ms, link: { category: k === 'none' ? '__none' : k } });
      const used = cmp.used.map((p) => monthShortLabel(p.month));
      for (const g of groups) {
        const n = g.members.filter((m) => inPeriod(m, target.from, target.to)).length;
        const past = cmp.used.map((u) => g.members.filter((m) => inPeriod(m, u.from, u.to)).length);
        const med = medianCents(past);
        const f = UNUSUAL_RULES.frequency;
        if (med < f.minMedianCount || n - med < f.minExtra || n < f.minRatio * med) continue;
        const these = g.members.filter((m) => inPeriod(m, target.from, target.to)).slice().reverse();
        const fkey = `unusual:${cur}:frequency:${target.month}:${g.kind}:${g.key}`;
        found.push({
          ...mk(fkey, String(n), these.map((m) => m.t.id), target.month),
          id: fkey, kind: 'frequency', kindLabel: UNUSUAL_KIND_LABEL.frequency, currency: cur, ...curNote,
          title: g.title, date: target.to, dateText: target.label, amountText: tr(`${n} purchases`, `${n} compras`),
          reason: tr(`${n} recorded purchases ${g.kind === 'payee' ? 'from' : 'in'} ${g.title} in ${target.label}, compared with a usual (median) ${med} a month.`, `${n} compras registradas ${g.kind === 'payee' ? 'a' : 'en'} ${g.title} en ${target.label}, frente a lo usual (mediana) de ${med} al mes.`),
          baseline: tr(`Median of ${cmp.used.length} earlier months with recorded transactions (${joinList(used)}): ${past.join(', ')} a month. Accounts compared: ${joinList(cmp.accounts.map((a) => a.name))}.`, `Mediana de ${cmp.used.length} meses anteriores con movimientos registrados (${joinList(used)}): ${past.join(', ')} al mes. Cuentas comparadas: ${joinList(cmp.accounts.map((a) => a.name))}.`),
          evidence: these.slice(0, 15).map((m) => ev(m.t, m.cents)),
          transactions: { from: target.from, to: target.to, ...g.link },
        });
      }
    }
  }

  // Duplicates first, then large, new payee, frequency; newest first within each; per currency (base first).
  const order: Record<UnusualKind, number> = { duplicate: 0, large: 1, new_payee: 2, frequency: 3 };
  let moreCount = 0;
  const cards: UnusualCard[] = [];
  for (const cur of currencies) {
    const mine = found.filter((c) => c.currency === cur && !resolve(c.id, c.fingerprint).hidden).sort((a, b) => order[a.kind] - order[b.kind] || (a.date > b.date ? -1 : a.date < b.date ? 1 : a.id < b.id ? -1 : 1));
    cards.push(...mine.slice(0, UNUSUAL_RULES.maxShown));
    moreCount += Math.max(0, mine.length - UNUSUAL_RULES.maxShown);
  }
  return {
    state: found.length > 0 ? 'ready' : enoughHistory ? 'none' : 'insufficient_history',
    cards,
    moreCount,
    dismissedCount: found.filter((c) => resolve(c.id, c.fingerprint).hidden).length,
    dismissedKeys: found.filter((c) => resolve(c.id, c.fingerprint).hidden).map((c) => c.id),
  };
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  UNUSUAL_TITLE = UNUSUAL_TITLE__();
  UNUSUAL_INTRO = UNUSUAL_INTRO__();
  UNUSUAL_KIND_LABEL = UNUSUAL_KIND_LABEL__();
  UNUSUAL_INSUFFICIENT_TITLE = UNUSUAL_INSUFFICIENT_TITLE__();
  UNUSUAL_INSUFFICIENT = UNUSUAL_INSUFFICIENT__();
  UNUSUAL_NONE_TITLE = UNUSUAL_NONE_TITLE__();
  UNUSUAL_NONE = UNUSUAL_NONE__();
});
