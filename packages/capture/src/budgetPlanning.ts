import { historyEstimate, monthlyEquivalentCents } from '@clarity/engine';
import type { BudgetEvery, BudgetLineKind } from '@clarity/import';
import type { Account, Cents, ID, ISODate, RecurringItem, Schedule, Transaction } from '@clarity/shared';

/**
 * Phase 56 (owner: "what if the budget has all the incomes and I already setup my planning, how will it know?"): the
 * income, bills, savings and card payments of a budget PDF beside what Planning already has. Rules only, and only a
 * comparison: nothing is saved here, a name that says nothing clear is never paired, and an amount that would have to
 * be guessed (a month's pay split into paychecks) is left for the person to write.
 */
export interface PlanLine {
  id: number;
  name: string;
  section: string | null;
  kind: BudgetLineKind;
  /** As written, and how often. */
  written: Cents;
  every: BudgetEvery;
  /** The same for one month. */
  cents: Cents;
  due: boolean;
  dueDay?: number;
  categoryId: ID | null;
}
export type PlanKind = 'income' | 'bill' | 'savings' | 'card';
/** Why there is nothing to change, or what stands in the way of comparing. */
export type PlanNote = 'rounded' | 'close' | 'average' | 'full_card' | 'currency' | 'paused' | 'once' | 'whole' | null;
export interface PlanMatch {
  /** The first line's id: stays the same while the person works on the page. */
  id: number;
  kind: PlanKind;
  /** More than one when the PDF writes one thing on several lines ("Paycheck 1", "Paycheck 2"). */
  lines: PlanLine[];
  /** Usually one; several when a single line stands for all the income ("Income 6,000"); none when Planning has nothing like it. */
  items: RecurringItem[];
  state: 'different' | 'missing' | 'same';
  note: PlanNote;
  /** "2 payments of $1,860.00": how many of the item's payments make the PDF's month. */
  payments: number | null;
  /** The amount of ONE payment by the PDF; null when it can't be told without guessing. */
  suggested: Cents | null;
  /** The PDF's amount and rhythm for all the lines together. */
  written: Cents;
  every: BudgetEvery;
  cents: Cents;
}

const B = (s: string) => new RegExp(`(?<![\\p{L}])(?:${s})(?![\\p{L}])`, 'iu');
/** Words for one same thing. A line and an item that both say it are the same bill, whatever else they say. */
const SAME: ReadonlyArray<RegExp> = [
  B('rent|mortgage|renta|alquiler|arriendo|hipoteca'), B('electric(?:ity)?|power|electricidad|luz|energ[ií]a'), B('water|agua'),
  B('phones?|cell(?:phone)?s?|mobile|tel[eé]fonos?|celular(?:es)?|m[oó]vil'), B('internet|wi-?fi|broadband'), B('natural gas|gas bill|gas natural'),
  B('trash|garbage|basura'), B('(?:car|auto|vehicle) (?:payments?|loans?|notes?)|(?:pago|mensualidad|pr[eé]stamo) del (?:auto|coche|carro)'),
  B('student loans?|pr[eé]stamo estudiantil'), B('gym|gimnasio'),
];
const INSURANCE = B('insurance|seguros?');
const PAY = B('pay ?checks?|salar(?:y|ies)|wages?|pay|payroll|net pay|take[- ]home|job|work|incomes?|sueldos?|salarios?|n[oó]mina|quincena|trabajo|ingresos?');
/** "Income", "Total income", "Monthly salary": all of it, not one employer. */
const GENERIC = new Set(['paycheck', 'pay', 'check', 'salary', 'salarie', 'wage', 'payroll', 'net', 'take', 'home', 'job', 'work', 'income', 'total', 'main', 'sueldo', 'salario', 'nomina', 'quincena', 'trabajo', 'ingreso']);
const STOP = new Set(['the', 'and', 'for', 'bill', 'payment', 'pmt', 'monthly', 'weekly', 'biweekly', 'yearly', 'autopay', 'my', 'our', 'due', 'on', 'every', 'month', 'week', 'pago', 'factura', 'mensual', 'mi', 'el', 'la', 'los', 'las', 'de', 'del', 'para', 'y', 'e', 'vence', 'dia']);
const BILL_SECTION = B('bills?|fixed|recurring|utilities|subscriptions?|loans?|debts?|facturas?|fijos|recurrentes|servicios|suscripciones|deudas?|pr[eé]stamos');
const BILL_CATEGORIES = new Set(['cat_housing', 'cat_utilities', 'cat_internet', 'cat_insurance', 'cat_loans', 'cat_subscriptions']);

const words = (s: string): string[] => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ')
  .filter((w) => w && !/\d/.test(w)).map((w) => (w === 'auto' || w === 'coche' || w === 'carro' || w === 'vehicle' ? 'car' : w.length > 3 ? w.replace(/s$/, '') : w));
const telling = (s: string) => { const w = words(s), t = w.filter((x) => !STOP.has(x)); return [...new Set(t.length ? t : w)]; };
const subset = (a: readonly string[], b: readonly string[]) => a.length > 0 && a.every((w) => b.includes(w));

const itemKind = (r: RecurringItem, accounts: readonly Account[]): PlanKind => (r.kind === 'income' ? 'income' : r.kind === 'bill' || r.kind === 'subscription' ? 'bill'
  : accounts.find((a) => a.id === r.toAccountId)?.type === 'credit_card' ? 'card' : 'savings');
const lineKind = (l: PlanLine): PlanKind | null => ({ income: 'income', saving: 'savings', card: 'card', spending: 'bill', total: null } as const)[l.kind];

/** 0: nothing says they are the same. 3: the same words. */
function likeness(line: PlanLine, kind: PlanKind, item: RecurringItem, accounts: readonly Account[]): number {
  const a = telling(line.name), b = telling(item.name);
  if (subset(a, b) && subset(b, a)) return 3;
  const insured = INSURANCE.test(line.name);
  if (kind === 'bill' && insured !== INSURANCE.test(item.name)) return 0; // "Car insurance" is not the car payment, nor renters insurance the rent
  if (subset(b, a) || subset(a, b)) return 2;
  if (kind === 'bill' && !insured && SAME.some((re) => re.test(line.name) && re.test(item.name))) return 2;
  if (kind === 'income' && a.every((w) => GENERIC.has(w)) && PAY.test(item.name)) return 1;
  if (kind === 'card' || kind === 'savings') { // "Visa" pays the account called "Visa Card"
    const to = telling(accounts.find((x) => x.id === item.toAccountId)?.name ?? '').filter((w) => w !== 'card' && w !== 'tarjeta' && w !== 'account' && w !== 'cuenta');
    if (to.some((w) => a.includes(w))) return 2;
  }
  return 0;
}

export function scheduleEvery(s: Schedule): BudgetEvery | null {
  switch (s.freq) {
    case 'weekly': return s.interval === 1 ? 'week' : s.interval === 2 ? 'two-weeks' : null;
    case 'every_n_days': return s.interval === 7 ? 'week' : s.interval === 14 ? 'two-weeks' : null;
    case 'twice_monthly': return 'half-month';
    case 'monthly': return s.interval === 1 ? 'month' : s.interval === 3 ? 'quarter' : s.interval === 12 ? 'year' : null;
    case 'once': return null;
  }
}

type Verdict = Pick<PlanMatch, 'state' | 'note' | 'payments' | 'suggested'>;
const same = (note: PlanNote = null, payments: number | null = null): Verdict => ({ state: 'same', note, payments, suggested: null });

function verdict(m: { written: Cents; every: BudgetEvery; cents: Cents }, item: RecurringItem, ctx: { accounts: readonly Account[]; transactions: readonly Transaction[]; currency: string }): Verdict {
  if ((ctx.accounts.find((a) => a.id === item.accountId)?.currency ?? ctx.currency) !== ctx.currency) return same('currency');
  if (item.paused) return same('paused');
  if (item.schedule.freq === 'once') return same('once');
  if (item.amount.type === 'card_full_balance') return same('full_card');
  const rhythm = scheduleEvery(item.schedule);
  const s = item.schedule;
  const suggested = rhythm === m.every ? m.written
    : s.freq === 'monthly' ? m.cents * s.interval
      : s.freq === 'twice_monthly' && m.cents % 2 === 0 ? m.cents / 2 : null;
  const different: Verdict = { state: 'different', note: null, payments: null, suggested };
  if (item.amount.type === 'unknown') return different;
  // what the forecast uses is what counts: an estimate gives way to the average of the real payments
  const average = item.amount.type === 'variable' ? historyEstimate(item.id, ctx.transactions) : null;
  if (average !== null) return same('average');
  const one = item.amount.cents, theirs = rhythm === m.every ? m.written : m.cents, ours = rhythm === m.every ? one : monthlyEquivalentCents(s, one);
  if (Math.abs(theirs - ours) <= 1) return same();
  const often = rhythm === 'week' ? [4, 5] : rhythm === 'two-weeks' ? [2, 3] : [];
  const n = m.every === rhythm ? undefined : often.find((k) => one * k === m.cents);
  if (n) return same(null, n);
  if (theirs % 100 === 0 && Math.abs(theirs - ours) < 100) return same('rounded'); // "15" for 15.49
  if (item.amount.type === 'variable' && Math.abs(theirs - ours) * 10 <= ours) return same('close');
  return different;
}

/**
 * `chosen`: what the person said a match is, by its id: an item, or '' for "not in Planning". It wins over the names.
 */
export function comparePlanning(
  lines: readonly PlanLine[],
  data: { recurring: readonly RecurringItem[]; accounts: readonly Account[]; transactions: readonly Transaction[]; currency: string; today: ISODate },
  chosen: ReadonlyMap<number, ID | ''> = new Map(),
): PlanMatch[] {
  const items = data.recurring.filter((r) => !(r.endDate && r.endDate < data.today) && !(r.schedule.freq === 'once' && r.schedule.date < data.today));
  // lines that say the same thing are one ("Paycheck 1", "Paycheck 2"); a bill keeps its section ("Insurance" of the car, of the home)
  const groups = new Map<string, { kind: PlanKind; lines: PlanLine[] }>();
  for (const l of lines) {
    const kind = lineKind(l);
    if (!kind || l.cents <= 0) continue;
    const key = [kind, telling(l.name).sort().join(' '), kind === 'bill' ? l.section ?? '' : ''].join('|');
    const g = groups.get(key);
    if (g) g.lines.push(l); else groups.set(key, { kind, lines: [l] });
  }
  const all = [...groups.values()].map((g) => {
    const every = g.lines.every((l) => l.every === g.lines[0]!.every) ? g.lines[0]!.every : 'month';
    const cents = g.lines.reduce((n, l) => n + l.cents, 0);
    return { ...g, id: g.lines[0]!.id, every, cents, written: g.lines.every((l) => l.every === every) ? g.lines.reduce((n, l) => n + l.written, 0) : cents };
  });

  const taken = new Set<ID>(), paired = new Map<number, RecurringItem[]>();
  for (const g of all) {
    const id = chosen.get(g.id);
    if (id === undefined) continue;
    const it = items.find((r) => r.id === id);
    paired.set(g.id, it ? [it] : []);
    if (it) taken.add(it.id);
  }
  const income = items.filter((r) => r.kind === 'income' && !r.paused && r.schedule.freq !== 'once' && (data.accounts.find((a) => a.id === r.accountId)?.currency ?? data.currency) === data.currency);
  const incomes = all.filter((g) => g.kind === 'income');
  // "Income 6,000" alone, with several incomes in Planning: it can only be all of them
  const whole = incomes.length === 1 && income.length > 1 && !paired.has(incomes[0]!.id) && telling(incomes[0]!.lines[0]!.name).every((w) => GENERIC.has(w)) && !income.some((r) => likeness(incomes[0]!.lines[0]!, 'income', r, data.accounts) === 3) ? incomes[0]! : null;
  if (whole) { paired.set(whole.id, income); for (const r of income) taken.add(r.id); }

  const pairs = all.filter((g) => !paired.has(g.id)).flatMap((g) => items.filter((r) => !taken.has(r.id) && itemKind(r, data.accounts) === g.kind).map((r) => {
    let score = Math.max(...g.lines.map((l) => likeness(l, g.kind, r, data.accounts)));
    // the only card payment on both sides
    if (!score && g.kind === 'card' && all.filter((x) => x.kind === 'card').length === 1 && items.filter((x) => itemKind(x, data.accounts) === 'card').length === 1) score = 1;
    const v = verdict(g, r, data), off = 'cents' in r.amount ? Math.abs(monthlyEquivalentCents(r.schedule, r.amount.cents) - g.cents) : Infinity;
    return { g, r, score, fits: v.state === 'same' ? 0 : 1, off };
  })).filter((p) => p.score > 0).sort((a, b) => b.score - a.score || a.fits - b.fits || (a.off === b.off ? 0 : a.off - b.off));
  for (const p of pairs) if (!paired.has(p.g.id) && !taken.has(p.r.id)) { paired.set(p.g.id, [p.r]); taken.add(p.r.id); }

  return all.flatMap((g): PlanMatch[] => {
    const its = paired.get(g.id) ?? [], base = { id: g.id, kind: g.kind, lines: g.lines, items: its, written: g.written, every: g.every, cents: g.cents };
    if (its.length > 1) {
      const month = (r: RecurringItem, usual: boolean): Cents => {
        if (!('cents' in r.amount)) return 0;
        const every = scheduleEvery(r.schedule), n = usual ? (every === 'week' ? 4 : every === 'two-weeks' ? 2 : null) : null;
        return n ? r.amount.cents * n : monthlyEquivalentCents(r.schedule, r.amount.cents);
      };
      const total = (usual: boolean) => its.reduce((n, r) => n + month(r, usual), 0);
      const ok = its.every((r) => 'cents' in r.amount) && (Math.abs(total(false) - g.cents) < 100 || total(true) === g.cents);
      return [{ ...base, state: ok ? 'same' : 'different', note: 'whole', payments: null, suggested: null }];
    }
    if (its[0]) return [{ ...base, ...verdict(g, its[0], data) }];
    if (g.kind === 'bill' && !chosen.has(g.id) && !g.lines.some((l) => l.due || (l.section && BILL_SECTION.test(l.section)) || (l.categoryId && BILL_CATEGORIES.has(l.categoryId)) || SAME.some((re) => re.test(l.name)))) return []; // food and fun aren't bills
    return [{ ...base, state: 'missing', note: null, payments: null, suggested: null }];
  });
}
