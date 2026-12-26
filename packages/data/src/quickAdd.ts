import { balanceAsOfDate, buildMerchantMemory, findPossibleDuplicates, inclusionProblem, merchantKey } from '@clarity/engine';
import { addDays, amountProblem, AMOUNT_ZERO, formatCents, formatShortDate, merchantProblem, parseAmountInput, toISO, tr, type Category, type ISODate, type Transaction, type WorkspaceData } from '@clarity/shared';
import { occurrenceSuggestionFor, type TxInput } from './commands';
import type { BudgetPace } from './paceView';

/** Phase 30: Quick add shows the categories used most in the last 90 days first, then the usual order. */
export function quickCategories(data: WorkspaceData, today: ISODate): Category[] {
  const from = addDays(today, -90);
  const used = new Map<string, number>();
  for (const t of data.transactions) if (t.kind === 'expense' && t.categoryId && t.date >= from && t.date <= today) used.set(t.categoryId, (used.get(t.categoryId) ?? 0) + 1);
  return data.categories
    .filter((c) => c.kind === 'expense' && !c.archived)
    .map((c, i) => ({ c, i, n: used.get(c.id) ?? 0 }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.c);
}

/** What the person has set so far; null = not chosen, so the remembered or default value applies. */
export interface QuickDraft { amount: string; categoryId: string | null; where: string; accountId: string | null; date: ISODate; notes: string; link: boolean | null }

export interface QuickAddView {
  cents: number | null;
  category: Category | null;
  /** Where it was spent, or the category's name when that is left blank. */
  merchant: string;
  accountId: string;
  accountName: string;
  /** A scheduled payment this may be; `linked` = it will be marked paid. */
  occurrence: NonNullable<ReturnType<typeof occurrenceSuggestionFor>>['occurrence'] | null;
  linked: boolean;
  duplicate: Transaction | null;
  /** Dated before the account's confirmed balance: kept as history, the balance stays the same. */
  history: boolean;
  problem: { field: 'amount' | 'category' | 'where'; text: string } | null;
  /** Changes when the entry does, so "Save anyway" only covers what was asked about. */
  key: string;
  input: TxInput;
}

/** Phase 30: everything Quick add decides, for both apps, with the full form's own rules (memory, duplicates, scheduled payments, balance date). */
export function quickAddView(data: WorkspaceData, today: ISODate, d: QuickDraft, memory: ReturnType<typeof buildMerchantMemory> = buildMerchantMemory(data.transactions, merchantKey)): QuickAddView {
  const active = data.accounts.filter((a) => !a.archived);
  const where = d.where.trim();
  const mem = where ? memory.get(merchantKey(where)) : undefined;
  const usable = (id: string | null | undefined) => active.find((a) => a.id === id);
  const account = usable(d.accountId) ?? usable(mem?.accountId) ?? usable(data.settings.defaultAccountId) ?? active.find((a) => a.spendable) ?? active[0];
  const category = data.categories.find((c) => c.id === (d.categoryId ?? mem?.categoryId) && c.kind === 'expense' && !c.archived) ?? null;
  const cents = parseAmountInput(d.amount || '0', data.settings.baseCurrency);
  const merchant = where || category?.name || '';
  const accountId = account?.id ?? '';
  const some = cents !== null && cents > 0;
  const suggestion = some ? occurrenceSuggestionFor(data, today, { kind: 'expense', accountId, date: d.date, amountCents: cents, merchant, toAccountId: null }) : null;
  const occurrence = suggestion?.occurrence ?? null;
  const linked = !!occurrence && (d.link ?? suggestion!.strong);
  return {
    cents, category, merchant, accountId, accountName: account?.name ?? '', occurrence, linked,
    duplicate: some ? findPossibleDuplicates({ accountId, date: d.date, amountCents: -cents, merchant }, data.transactions)[0] ?? null : null,
    history: !!account && !inclusionProblem(account, data.transactions, d.date, 'confirmed', today) && d.date < balanceAsOfDate(account, data.transactions),
    problem: !some ? { field: 'amount', text: amountProblem(d.amount, data.settings.baseCurrency) ?? AMOUNT_ZERO() } : !merchant ? { field: 'category', text: QUICK_ADD_UI.choose } : merchantProblem(where) ? { field: 'where', text: merchantProblem(where)! } : null,
    key: [cents, d.date, accountId, merchant].join('|'),
    input: {
      kind: 'expense', accountId, date: d.date, amountCents: cents ?? 0, merchant, categoryId: category?.id ?? null, notes: d.notes, status: 'confirmed',
      ...(linked && occurrence ? { occurrenceRef: { recurringId: occurrence.recurringId, originalDate: occurrence.originalDate } } : {}),
    },
  };
}

/** What the full form opens with after "More options" or another type: only what was typed or chosen, never the category's name as the merchant. */
export function quickToFull(data: WorkspaceData, v: QuickAddView, d: QuickDraft, kind: TxInput['kind']): Partial<TxInput> {
  const categoryId = kind === 'income' ? data.categories.find((c) => c.id === 'cat_paycheck' && !c.archived)?.id : kind === 'transfer' ? undefined : v.category?.id;
  return {
    kind, accountId: v.accountId, date: d.date,
    ...(v.cents && v.cents > 0 ? { amountCents: v.cents } : {}), ...(d.where.trim() ? { merchant: d.where.trim() } : {}),
    ...(categoryId ? { categoryId } : {}), ...(d.notes ? { notes: d.notes } : {}),
  };
}

/** The first `n` categories, with the chosen one always among them. */
export function quickShown(cats: readonly Category[], chosen: Category | null, n: number): Category[] {
  const first = cats.slice(0, n);
  return chosen && !first.some((c) => c.id === chosen.id) ? [...first.slice(0, n - 1), chosen] : first;
}

export const QUICK_ADD_UI = {
  // getters, read in the current language
  get choose() { return tr('Choose a category, or type where you spent it.', 'Elige una categoría o escribe dónde lo gastaste.'); },
  get all() { return tr('All', 'Todas'); },
  get where() { return tr('Where? (optional)', '¿Dónde? (opcional)'); },
  get whereLabel() { return tr('Where you spent it (optional)', 'Dónde lo gastaste (opcional)'); },
  get addNote() { return tr('Add note', 'Agregar nota'); },
  get more() { return tr('More options', 'Más opciones'); },
  bill: (name: string, date: ISODate) => tr(`This is ${name}, due ${formatShortDate(date)}. It will count as paid.`, `Esto es ${name}, que vence el ${formatShortDate(date)}. Contará como pagado.`),
  history: (account: string) => tr(`Dated before the confirmed balance of ${account}, so it is kept as history and the balance stays the same. More options lets you change that.`, `Es anterior al saldo confirmado de ${account}, así que se guarda como historial y el saldo no cambia. En Más opciones puedes cambiarlo.`),
  get duplicate() { return tr('A very similar transaction is already recorded. Save it anyway?', 'Ya hay un movimiento muy parecido. ¿Guardarlo de todos modos?'); },
};

export const PACE_UI = {
  get counts() { return tr('The sentence counts only categories with a budget; the bars count all recorded spending.', 'La frase cuenta solo las categorías con presupuesto; las barras cuentan todo el gasto registrado.'); },
  /** Said only when Safe to Spend allows less per day than the budgets do. */
  cashLess: (cash: number, currency: string) => (cash > 0 ? tr(`Your cash allows less: Safe to Spend is ${formatCents(cash, currency)} a day.`, `Tu efectivo permite menos: Disponible para gastar es ${formatCents(cash, currency)} al día.`) : tr('Your cash allows less: Safe to Spend is at or below zero.', 'Tu efectivo permite menos: Disponible para gastar está en cero o por debajo.')),
};

export interface PaceHeadline { tone: 'over' | 'fast' | 'on' | 'slow'; title: string; rest: string; perDayCents: number | null }

/** Within this share of the month's budgets, the pace is called even: a few cents either way is not news. */
const EVEN_WITHIN = 0.05;

/**
 * Phase 30: the pace in one sentence. "A day from here" is what is left in the budgets over the days left,
 * today included, rounded down. Budgeted categories only, as Budget.
 */
export function paceHeadline(p: BudgetPace, currency: string): PaceHeadline {
  const left = p.budgetedCents - p.spentCents;
  const [y, m] = p.month.split('-').map(Number) as [number, number];
  const end = formatShortDate(toISO(y, m, p.daysInMonth));
  if (left <= 0) {
    const over = formatCents(-left, currency);
    return { tone: 'over', perDayCents: null, title: left < 0 ? tr('Over your budgets', 'Por encima de tus presupuestos') : tr('Budgets used up', 'Presupuestos agotados'), rest: left < 0 ? tr(`${over} over through ${end}`, `${over} de más hasta el ${end}`) : tr(`nothing left through ${end}`, `no queda nada hasta el ${end}`) };
  }
  const perDay = Math.floor(left / (p.daysInMonth - p.day + 1));
  const slack = p.budgetedCents * EVEN_WITHIN;
  const tone = -p.underCents > slack ? 'fast' : p.underCents > slack ? 'slow' : 'on';
  const title = tone === 'fast' ? tr('Spending fast', 'Gastas rápido') : tone === 'slow' ? tr('Room to spare', 'Vas con margen') : tr('On pace', 'Buen ritmo');
  return { tone, perDayCents: perDay, title, rest: tr(`${formatCents(perDay, currency)} a day from here`, `${formatCents(perDay, currency)} al día desde hoy`) };
}
