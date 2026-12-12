import { merchantKey, normalizeDescription } from '@clarity/engine';
import type { Account, Category, ID, RecurringItem, Transaction, WorkspaceData } from '@clarity/shared';

/**
 * Phase 7A: names in a question matched against the user's own records only: accounts, categories, payees (from recorded
 * transactions) and scheduled items. Nothing is matched against a built-in list of merchants, so Ask can never name a
 * payee the user has no record of. When a word fits more than one record the caller asks which one; it never picks.
 *
 * Matching (documented in docs/ask.md):
 *  - a name written in full ("Everyday Checking") is an exact match; one distinctive word of it ("checking") is partial;
 *  - plurals are folded ("groceries" = "grocery");
 *  - "checking", "savings", "card"/"credit card" also match accounts of that type when no account name matches;
 *  - payees use the engine's `merchantKey` (the same identity the Insights use); payees whose key is a common word of a
 *    question ("rent", "pay", "bill"…) are matched only when written exactly with "at"/"to"/"from" before them.
 */
export interface NameMatch<T> {
  item: T;
  /** The words in the question that matched. */
  text: string;
  start: number;
  end: number;
  exact: boolean;
}
export interface Payee { key: string; name: string }

export interface EntityResult {
  accounts: NameMatch<Account>[];
  categories: NameMatch<Category>[];
  payees: NameMatch<Payee>[];
  scheduled: NameMatch<RecurringItem>[];
}

/** Words that are part of how questions are asked: never matched as a partial name on their own. */
const QUESTION_WORDS = new Set([
  'the', 'and', 'for', 'from', 'with', 'what', 'when', 'where', 'which', 'how', 'much', 'many', 'did', 'does', 'will', 'would', 'can', 'could', 'should',
  'have', 'has', 'had', 'my', 'me', 'mine', 'our', 'your', 'you', 'this', 'that', 'last', 'next', 'month', 'months', 'week', 'weeks', 'year', 'day', 'days',
  'today', 'spend', 'spent', 'spending', 'income', 'earn', 'earned', 'balance', 'balances', 'money', 'cash', 'budget', 'budgets', 'bill', 'bills', 'pay', 'paid',
  'payment', 'payments', 'show', 'find', 'list', 'transactions', 'transaction', 'purchases', 'purchase', 'account', 'accounts', 'total', 'left', 'over', 'due',
  'upcoming', 'coming', 'afford', 'safe', 'save', 'saved', 'savings', 'checking', 'card', 'cards', 'credit', 'other', 'all', 'every', 'each', 'average',
  'largest', 'biggest', 'more', 'less', 'than', 'compare', 'compared', 'versus', 'between', 'since', 'until', 'through', 'about', 'around', 'into', 'out',
  'new', 'big', 'low', 'lowest', 'why', 'whats', 'is', 'are', 'was', 'were', 'be', 'on', 'in', 'at', 'to', 'of', 'by', 'a', 'an', 'it', 'i', 'do', 'if',
  'skip', 'move', 'delay', 'end', 'category', 'categories', 'payee', 'payees', 'merchant', 'merchants', 'store', 'shop', 'unusual', 'duplicate', 'duplicates',
  'repeated', 'recurring', 'subscription', 'subscriptions', 'changes', 'change', 'history', 'monthly', 'scheduled', 'schedule', 'backup', 'insights',
]);

const stem = (w: string) => (w.length > 4 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
/** Lowercase words without accents or punctuation, each with its position in the original text. */
function words(text: string): { w: string; s: string; start: number; end: number }[] {
  const out: { w: string; s: string; start: number; end: number }[] = [];
  const re = /[\p{L}\p{N}&']+/gu;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const w = m[0].toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/'/g, '');
    if (w) out.push({ w, s: stem(w), start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function matchNames<T>(text: string, items: readonly T[], nameOf: (t: T) => string, skip: (start: number, end: number) => boolean): NameMatch<T>[] {
  const q = words(text);
  const out: NameMatch<T>[] = [];
  for (const item of items) {
    const name = words(nameOf(item)).map((x) => x.s);
    if (name.length === 0) continue;
    let found: NameMatch<T> | null = null;
    for (let i = 0; i + name.length <= q.length && !found; i++) {
      if (name.every((n, j) => q[i + j]!.s === n) && !skip(q[i]!.start, q[i + name.length - 1]!.end)) {
        found = { item, text: text.slice(q[i]!.start, q[i + name.length - 1]!.end), start: q[i]!.start, end: q[i + name.length - 1]!.end, exact: true };
      }
    }
    if (!found) {
      for (const n of name) {
        if (n.length < 4 || QUESTION_WORDS.has(n)) continue;
        // the same word, or the start of it written in the question ("Electric" for "Electricity"; at least 5 letters)
        const hit = q.find((x) => (x.s === n || (x.s.length >= 5 && n.startsWith(x.s))) && !QUESTION_WORDS.has(x.s) && !skip(x.start, x.end));
        if (hit) { found = { item, text: text.slice(hit.start, hit.end), start: hit.start, end: hit.end, exact: false }; break; }
      }
    }
    if (found) out.push(found);
  }
  return out;
}

/** Keep the best matches: exact ones (longest first, no two overlapping different spans dropped), else the partial ones. */
function best<T>(ms: NameMatch<T>[]): NameMatch<T>[] {
  const exact = ms.filter((m) => m.exact);
  const pool = exact.length ? exact : ms;
  // a longer exact match wins over a shorter one inside it ("Costco Gas" over "Costco")
  return pool.filter((m) => !pool.some((o) => o !== m && o.start <= m.start && o.end >= m.end && o.end - o.start > m.end - m.start));
}

export function payeesOf(transactions: readonly Transaction[]): Payee[] {
  const latest = new Map<string, { name: string; date: string; id: string }>();
  for (const t of transactions) {
    if (t.kind === 'transfer' || t.kind === 'adjustment' || !t.merchant.trim()) continue;
    const key = merchantKey(t.merchant);
    if (!key) continue;
    const cur = latest.get(key);
    if (!cur || t.date > cur.date || (t.date === cur.date && t.id > cur.id)) latest.set(key, { name: t.merchant, date: t.date, id: t.id });
  }
  return [...latest].map(([key, v]) => ({ key, name: v.name })).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

const TYPE_WORDS: { re: RegExp; type: Account['type'] }[] = [
  { re: /\b(?:checking|cheques)\b/i, type: 'checking' },
  { re: /\b(?:savings?|ahorros?)\b/i, type: 'savings' },
  { re: /\b(?:(?:credit\s+)?cards?|tarjetas?(?:\s+de\s+cr[eé]dito)?)\b/i, type: 'credit_card' },
];

/**
 * `exclude`: spans of the question already read as dates or amounts, never read as names.
 * Archived accounts and categories are matched too (a question can be about the past), but listed after active ones.
 */
export function resolveEntities(text: string, data: Pick<WorkspaceData, 'accounts' | 'categories' | 'transactions' | 'recurring'>, exclude: readonly { start: number; end: number }[] = []): EntityResult {
  const skip = (s: number, e: number) => exclude.some((x) => s < x.end && e > x.start);
  let accounts = best(matchNames(text, data.accounts, (a) => a.name, skip));
  if (accounts.length === 0) {
    for (const t of TYPE_WORDS) {
      const m = t.re.exec(text);
      if (!m || skip(m.index, m.index + m[0].length)) continue;
      // "Rewards Card": a capitalised name before the type word is the name of an account, not the type; it matched none
      if (/(?:^|\s)[A-Z][\w&'-]*\s+$/.test(text.slice(0, m.index)) && !/^\s*[A-Z][\w&'-]*\s+$/.test(text.slice(0, m.index))) continue;
      const of = data.accounts.filter((a) => a.type === t.type && !a.archived);
      accounts = of.map((a) => ({ item: a, text: m[0], start: m.index, end: m.index + m[0].length, exact: false }));
      if (accounts.length) break;
    }
  }
  const categories = best(matchNames(text, data.categories, (c) => c.name, skip));
  const scheduled = best(matchNames(text, data.recurring, (r) => r.name, skip));
  const norm = ` ${normalizeDescription(text)} `;
  const payees: NameMatch<Payee>[] = [];
  for (const p of payeesOf(data.transactions)) {
    if (p.key.length < 3) continue;
    const common = p.key.split(' ').every((w) => QUESTION_WORDS.has(w));
    if (!norm.includes(` ${p.key} `)) continue;
    // locate it in the original text for the span (first word of the key)
    const first = p.key.split(' ')[0]!;
    const w = words(text).find((x) => x.w === first || x.w.startsWith(first));
    if (!w || skip(w.start, w.end)) continue;
    if (common && !new RegExp(`\\b(?:at|to|from)\\s+${first}`, 'i').test(text)) continue;
    const last = words(text).filter((x) => x.start >= w.start).slice(0, p.key.split(' ').length).pop()!;
    payees.push({ item: p, text: text.slice(w.start, last.end), start: w.start, end: last.end, exact: true });
  }
  const order = <T extends { archived?: boolean }>(xs: NameMatch<T>[]) => [...xs].sort((a, b) => Number(!!a.item.archived) - Number(!!b.item.archived));
  return { accounts: order(accounts), categories: order(categories), payees: best(payees), scheduled: order(scheduled as NameMatch<RecurringItem & { archived?: boolean }>[]) as NameMatch<RecurringItem>[] };
}

export const ids = <T extends { id: ID }>(ms: readonly NameMatch<T>[]) => [...new Set(ms.map((m) => m.item.id))];
