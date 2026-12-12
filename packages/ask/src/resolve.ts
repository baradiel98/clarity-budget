import { findAmounts, type AmountMatch } from '@clarity/capture';
import type { ScenarioEdit } from '@clarity/data';
import { addDays, endOfMonth, formatShortDate, formatWeekdayDate, startOfMonth, type Account, type CurrencyCode, type ID, type ISODate, tr } from '@clarity/shared';
import { resolveEntities, type EntityResult, type NameMatch } from './entities';
import type { IntentId } from './intents';
import { SUPPORTED_EXAMPLES } from './intents';
import { backToSpanish } from './spanish';
import { dayPeriod, parsePeriod, rangePeriod, type Lean, type PeriodMatch } from './period';
import { findScheduled, payeeKeyOf } from './queries';
import type { AsOf, AskContext, ClarifyOption, ClarifyReason, InsightKind, Period, Query, Response, Scope, TxFilters } from './types';
import { compareSafeToSpend } from '@clarity/data';
import { ADVICE, HISTORY_CHANGE_EXAMPLES, HISTORY_NONE, HISTORY_NONE_WEEK, HISTORY_NOT_COMPARABLE, NO_CARD } from './wording';

/** What the interpreter produced (validated by parseQuery). Names and dates are read from `text` here, on the device. */
export interface AskRequest {
  v: 1;
  intent: IntentId;
  rule: string;
  text: string;
  params?: { insight?: InsightKind; by?: 'category' | 'payee' | 'account' };
}

/** Choices already made (by the user picking a clarification option): they win over what the text says. */
export interface Overrides {
  accountId?: ID;
  categoryId?: ID | null;
  payeeKey?: string | null;
  period?: Period;
  date?: ISODate;
  currency?: CurrencyCode;
  recurringId?: ID;
  /** Which scheduled occurrence (its due date) a What-if is about. */
  occurrenceDate?: ISODate;
  /** How many choices deep this resolution is (options are never built more than two levels down). */
  depth?: number;
}

export type Resolved = { kind: 'query'; query: Query } | { kind: 'response'; response: Response };

const LEAN: Partial<Record<IntentId, Lean>> = {
  run_out: 'future', card_owed: 'any',
  spending: 'past', income: 'past', spending_by: 'past', compare: 'past', find_transactions: 'past', largest: 'past', count_average: 'past', monthly_history: 'past',
  upcoming: 'future', afford: 'future', what_if: 'future', explain_day: 'any', scheduled: 'future', balance: 'any', budget: 'any',
};
const WRITTEN_CURRENCY: [RegExp, CurrencyCode][] = [
  [/\b(?:usd|dollars?|bucks)\b|\$/i, 'USD'], [/\b(?:eur|euros?)\b|€/i, 'EUR'], [/\b(?:gbp|pounds?)\b|£/i, 'GBP'], [/\b(?:mxn|pesos?)\b/i, 'MXN'], [/\bcad\b/i, 'CAD'], [/\b(?:jpy|yen)\b|¥/i, 'JPY'],
];
const WORD_NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };

interface Slots {
  periods: PeriodMatch[];
  unresolved: { text: string }[];
  amounts: AmountMatch[];
  ent: EntityResult;
}

function slots(text: string, ctx: AskContext, lean: Lean): Slots {
  const pp = parsePeriod(text, ctx.today, lean);
  const spans = [...pp.matches, ...pp.unresolved];
  const amounts = findAmounts(text, spans);
  const ent = resolveEntities(text, ctx.data, [...spans, ...amounts]);
  return { periods: pp.matches, unresolved: pp.unresolved, amounts, ent };
}

export function resolve(req: AskRequest, ctx: AskContext, ov: Overrides = {}): Resolved {
  const asOf: AsOf = { today: ctx.today, revision: ctx.revision };
  const today = ctx.today;
  const data = ctx.data;
  const base = data.settings.baseCurrency;
  const s = slots(req.text, ctx, LEAN[req.intent] ?? 'any');
  const q = (query: Query): Resolved => ({ kind: 'query', query });
  const clarify = (reason: ClarifyReason, question: string, options: ClarifyOption[] = []): Resolved => ({ kind: 'response', response: { type: 'clarify', asOf, reason, question, options } });
  const unsupported = (message: string, examples = SUPPORTED_EXAMPLES): Resolved => ({ kind: 'response', response: { type: 'unsupported', asOf, message, examples } });
  /** Options: the same question, re-resolved with one choice made. */
  const opt = (label: string, more: Overrides): ClarifyOption | null => {
    if ((ov.depth ?? 0) >= 2) return null;
    const r = resolve(req, ctx, { ...ov, ...more, depth: (ov.depth ?? 0) + 1 });
    return r.kind === 'query' ? { label, query: r.query } : null;
  };
  const opts = (xs: (ClarifyOption | null)[]) => xs.filter((x): x is ClarifyOption => !!x);

  // ── dates ──
  const ambiguousDate = s.periods.find((p) => p.alternatives && p.alternatives.length > 1);
  const dateClarify = (): Resolved | null => {
    if (ov.date || ov.period || !ambiguousDate) return null;
    return clarify('ambiguous_date', tr(`“${ambiguousDate.text}” could be more than one date. Which did you mean?`, `“${backToSpanish(ambiguousDate.text)}” podría ser más de una fecha. ¿Cuál quisiste decir?`),
      opts(ambiguousDate.alternatives!.map((a) => opt(formatWeekdayDate(a.from), ambiguousDate.kind === 'day' ? { date: a.from } : { period: a }))));
  };
  const day = (): ISODate | undefined => ov.date ?? (ov.period ? ov.period.from : s.periods.find((p) => p.kind === 'day')?.period.from ?? s.periods.find((p) => p.kind === 'range')?.period.to);
  const periodClarify = (question: string, choices: [string, Period][]): Resolved =>
    clarify(s.unresolved.length ? 'unresolved_period' : 'missing_date', s.unresolved.length ? tr(`“${s.unresolved[0]!.text}” isn’t a period Clarity can turn into dates. ${question}`, `“${backToSpanish(s.unresolved[0]!.text)}” no es un periodo que Clarity pueda convertir en fechas. ${question}`) : question, opts(choices.map(([l, p]) => opt(l, { period: p }))));
  const pastChoices = (): [string, Period][] => {
    const lastStart = startOfMonth(addDays(startOfMonth(today), -1));
    return [[tr('This month', 'Este mes'), rangePeriod(startOfMonth(today), endOfMonth(today))], [tr('Last month', 'El mes pasado'), rangePeriod(lastStart, endOfMonth(lastStart))], [tr('The last 30 days', 'Los últimos 30 días'), rangePeriod(addDays(today, -29), today)]];
  };
  const pastPeriod = (): Period | Resolved => {
    if (ov.period) return ov.period;
    const dc = dateClarify(); if (dc) return dc;
    const p = s.periods[0];
    if (!p || s.unresolved.length) return periodClarify(tr('Which period?', '¿Qué periodo?'), pastChoices());
    if (p.period.from > today) return clarify('past_date', tr(`${p.period.label} hasn’t started yet, so there’s nothing recorded. Which period did you mean?`, `${p.period.label} todavía no empieza, así que no hay nada registrado. ¿Qué periodo quisiste decir?`), opts(pastChoices().map(([l, x]) => opt(l, { period: x }))));
    return p.period;
  };

  // ── names ──
  const overlap = (a: NameMatch<unknown>, b: NameMatch<unknown>) => a.start < b.end && b.start < a.end;
  const account = (): ID | undefined | Resolved => {
    if (ov.accountId) return ov.accountId;
    const ids = [...new Set(s.ent.accounts.map((m) => m.item.id))];
    if (ids.length <= 1) return ids[0];
    return clarify('ambiguous_account', tr(`More than one account matches “${s.ent.accounts[0]!.text}”. Which one?`, `Más de una cuenta coincide con “${s.ent.accounts[0]!.text}”. ¿Cuál?`), opts(s.ent.accounts.map((m) => opt(m.item.name, { accountId: m.item.id }))));
  };
  const filters = (): TxFilters | Resolved => {
    const f: TxFilters = {};
    const a = account(); if (typeof a === 'object') return a; if (a) f.accountId = a;
    const cats = ov.categoryId === null ? [] : ov.categoryId ? [] : s.ent.categories.filter((c) => !s.ent.accounts.some((x) => overlap(x, c)));
    const pays = ov.payeeKey === null ? [] : ov.payeeKey ? [] : s.ent.payees.filter((p) => !s.ent.accounts.some((x) => overlap(x, p)));
    if (ov.categoryId) f.categoryId = ov.categoryId;
    if (ov.payeeKey) f.payeeKey = ov.payeeKey;
    // the same words name a category and a payee: ask which
    const both = cats.find((c) => pays.some((p) => overlap(c, p)));
    if (both && !ov.categoryId && !ov.payeeKey) {
      const p = pays.find((x) => overlap(both, x))!;
      return clarify('ambiguous_name', tr(`“${both.text}” is both a category and a payee in your records. Which did you mean?`, `“${both.text}” es a la vez una categoría y un beneficiario en tus registros. ¿Cuál quisiste decir?`),
        opts([opt(tr(`The category ${both.item.name}`, `La categoría ${both.item.name}`), { categoryId: both.item.id, payeeKey: null }), opt(tr(`The payee ${p.item.name}`, `El beneficiario ${p.item.name}`), { payeeKey: p.item.key, categoryId: null })]));
    }
    const catIds = [...new Set(cats.map((c) => c.item.id))];
    if (catIds.length > 1) return clarify('ambiguous_category', tr(`More than one category matches. Which one?`, 'Más de una categoría coincide. ¿Cuál?'), opts(cats.map((c) => opt(c.item.name, { categoryId: c.item.id, payeeKey: null }))));
    if (catIds.length === 1 && !f.categoryId) f.categoryId = catIds[0];
    const payKeys = [...new Set(pays.map((p) => p.item.key))];
    if (payKeys.length > 1) return clarify('ambiguous_payee', tr(`More than one payee matches. Which one?`, 'Más de un beneficiario coincide. ¿Cuál?'), opts(pays.map((p) => opt(p.item.name, { payeeKey: p.item.key, categoryId: null }))));
    if (payKeys.length === 1 && !f.payeeKey) f.payeeKey = payKeys[0];
    // a capitalised name after "at"/"from" that matches nothing in the records: say so instead of answering for everything
    if (!f.payeeKey && !f.categoryId && !f.accountId) {
      const m = /\b(?:at|from|to)\s+((?:[A-Z][\w&'.-]*)(?:\s+[A-Z][\w&'.-]*)*)/.exec(req.text);
      if (m && !s.periods.some((p) => p.start <= m.index + m[0].length && p.end >= m.index + 3)) {
        return clarify('no_match', tr(`There’s no payee, category or account called “${m[1]}” in your records.`, `No hay un beneficiario, categoría ni cuenta llamado “${m[1]}” en tus registros.`));
      }
    }
    return f;
  };
  const currency = (f: TxFilters, period?: Period): CurrencyCode | Resolved => {
    if (ov.currency) return ov.currency;
    const acct = f.accountId ? data.accounts.find((a) => a.id === f.accountId) : undefined;
    if (acct) return acct.currency;
    const written = WRITTEN_CURRENCY.find(([re]) => re.test(req.text.replace(/\$\s?\d[\d,.]*/g, '')))?.[1];
    const used = [...new Set(data.accounts.filter((a) => !a.archived || data.transactions.some((t) => t.accountId === a.id)).map((a) => a.currency))].sort();
    if (written) return used.includes(written) ? written : clarify('missing_currency', tr(`You have no accounts in ${written}.`, `No tienes cuentas en ${written}.`), opts(used.map((c) => opt(tr(`In ${c}`, `En ${c}`), { currency: c }))));
    if (used.length <= 1) return used[0] ?? base;
    if (f.payeeKey || f.categoryId) {
      const byId = new Map(data.transactions.map((t) => [t.id, t]));
      const cur = new Map(data.accounts.map((a) => [a.id, a.currency]));
      const seen = new Set(data.transactions.filter((t) => (!period || (t.date >= period.from && t.date <= period.to)) && ((f.payeeKey && payeeKeyOf(t, byId) === f.payeeKey) || (f.categoryId && (t.categoryId === f.categoryId || t.splits?.some((x) => x.categoryId === f.categoryId))))).map((t) => cur.get(t.accountId)!));
      if (seen.size === 1) return [...seen][0]!;
    }
    return clarify('missing_currency', tr(`Your accounts are in more than one currency (${used.join(', ')}), and Clarity never adds different currencies together. Which currency?`, `Tus cuentas están en más de una moneda (${used.join(', ')}), y Clarity nunca suma monedas distintas. ¿Qué moneda?`), opts(used.map((c) => opt(tr(`In ${c}`, `En ${c}`), { currency: c }))));
  };
  const scope = (): Scope | Resolved => {
    const a = account(); if (typeof a === 'object') return a;
    return a ? { kind: 'account', accountId: a } : { kind: 'cash' };
  };
  const isRes = (x: unknown): x is Resolved => !!x && typeof x === 'object' && 'kind' in x && ((x as Resolved).kind === 'query' || (x as Resolved).kind === 'response');

  switch (req.intent) {
    case 'capture':
      return { kind: 'response', response: { type: 'capture_handoff', asOf, message: '', actions: [] } }; // filled in by ask()
    case 'advice':
      return unsupported(ADVICE);
    case 'safe_to_spend': return q({ intent: 'safe_to_spend' });
    case 'backup': return q({ intent: 'backup' });
    case 'month_end': return q({ intent: 'month_end' });
    case 'next_income': return q({ intent: 'next_income' });
    case 'lowest_point': { const sc = scope(); return isRes(sc) ? sc : q({ intent: 'lowest_point', scope: sc }); }

    case 'balance': {
      const dc = dateClarify(); if (dc) return dc;
      if (s.unresolved.length && !ov.date) return clarify('unresolved_period', tr(`“${s.unresolved[0]!.text}” isn’t a date Clarity can use. Which day?`, `“${backToSpanish(s.unresolved[0]!.text)}” no es una fecha que Clarity pueda usar. ¿Qué día?`), opts([opt(tr('Today', 'Hoy'), { date: today })]));
      const sc = scope(); if (isRes(sc)) return sc;
      const d = day();
      if (!d || d === today) return q({ intent: 'balance_now', ...(sc.kind === 'account' ? { accountId: sc.accountId } : {}) });
      return q({ intent: 'balance_on', date: d, scope: sc });
    }

    case 'explain_day': {
      const dc = dateClarify(); if (dc) return dc;
      const sc = scope(); if (isRes(sc)) return sc;
      const d = day();
      if (!d) {
        if (/\bsafe to spend\b/i.test(req.text)) return q({ intent: 'safe_to_spend' });
        return clarify('missing_date', tr('Which day should Clarity explain?', '¿Qué día debe explicar Clarity?'), opts([opt(tr('Today', 'Hoy'), { date: today }), opt(tr('Tomorrow', 'Mañana'), { date: addDays(today, 1) })]));
      }
      if (d < today) return clarify('past_date', tr(`${formatWeekdayDate(d)} has passed, so there’s no forecast to explain. Do you want the transactions recorded that day?`, `El ${formatWeekdayDate(d)} ya pasó, así que no hay pronóstico que explicar. ¿Quieres los movimientos registrados ese día?`), [{ label: tr(`Transactions on ${formatShortDate(d)}`, `Movimientos del ${formatShortDate(d)}`), query: { intent: 'find_transactions', period: dayPeriod(d), filters: sc.kind === 'account' ? { accountId: sc.accountId } : {}, type: 'all' } }]);
      return q({ intent: 'explain_day', date: d, scope: sc });
    }

    case 'upcoming': {
      const dc = dateClarify(); if (dc) return dc;
      const p0 = ov.period ?? s.periods[0]?.period ?? rangePeriod(today, addDays(today, 13));
      if (p0.to < today) return clarify('past_date', tr(`${p0.label} has passed. Do you want the transactions recorded then?`, `${p0.label} ya pasó. ¿Quieres los movimientos registrados entonces?`), [{ label: tr(`Transactions in ${p0.label}`, `Movimientos de ${p0.label}`), query: { intent: 'find_transactions', period: p0, filters: {}, type: 'all' } }]);
      const period = p0.from < today ? rangePeriod(today, p0.to) : p0;
      const t = req.text.toLowerCase();
      const direction = /\b(income|pay ?checks?|paid|salary|coming in|deposits?)\b/.test(t) && !/\bbills?\b|\bto pay\b/.test(t) ? 'in' : /\bbills?\b|\bpayments?\b|\bto pay\b|\bowe\b/.test(t) ? 'out' : 'all';
      return q({ intent: 'upcoming', period, direction });
    }

    case 'afford': {
      const dc = dateClarify(); if (dc) return dc;
      const amt = s.amounts.filter((a) => !a.range);
      if (amt.length !== 1) return clarify('missing_amount', amt.length ? tr('Which amount should Clarity check? Ask again with just one amount.', '¿Qué monto debe revisar Clarity? Vuelve a preguntar con un solo monto.') : tr('How much is it? Ask again with the amount, and the day and account if you like.', '¿Cuánto es? Vuelve a preguntar con el monto y, si quieres, el día y la cuenta.'));
      const d = day() ?? today;
      if (d < today) return clarify('past_date', tr(`${formatWeekdayDate(d)} has passed. Clarity checks purchases from today on.`, `El ${formatWeekdayDate(d)} ya pasó. Clarity revisa compras de hoy en adelante.`), opts([opt(tr('Today', 'Hoy'), { date: today })]));
      const a = account(); if (isRes(a)) return a;
      let accountId = a;
      if (!accountId) {
        const candidates = data.accounts.filter((x) => !x.archived && x.currency === base && (x.spendable || x.type === 'credit_card'));
        if (candidates.length === 1) accountId = candidates[0]!.id;
        else return clarify('missing_account', tr('Which account would you pay from?', '¿Desde qué cuenta pagarías?'), opts(candidates.map((x) => opt(x.name, { accountId: x.id }))));
      }
      const acct = data.accounts.find((x) => x.id === accountId)!;
      if (acct.currency !== base || acct.archived) return unsupported(tr(`Clarity can only check purchases from active ${base} accounts.`, `Clarity solo puede revisar compras desde cuentas activas en ${base}.`));
      return q({ intent: 'afford', amountCents: amt[0]!.cents, date: d, accountId });
    }

    case 'spending': case 'income': {
      const f = filters(); if (isRes(f)) return f;
      const period = pastPeriod(); if (isRes(period)) return period;
      const cur = currency(f, period); if (isRes(cur)) return cur;
      const measure = req.intent === 'income' ? 'income' : /\bincome\b|\bearn/i.test(req.text) ? 'both' : 'spending';
      return q({ intent: 'spending', period, filters: f, currency: cur, measure });
    }

    case 'spending_by': {
      const period = pastPeriod(); if (isRes(period)) return period;
      const cur = currency({}, period); if (isRes(cur)) return cur;
      return q({ intent: 'spending_by', period, by: req.params?.by ?? 'category', currency: cur, ...(req.rule === 'top_category' ? { top: true as const } : {}) });
    }

    case 'monthly_history': {
      const m = /\b(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+months?\b/i.exec(req.text);
      const months = Math.min(24, Math.max(1, m ? WORD_NUM[m[1]!.toLowerCase()] ?? Number(m[1]) : 6));
      const cur = currency({}); if (isRes(cur)) return cur;
      return q({ intent: 'monthly_history', months, currency: cur });
    }

    case 'compare': {
      const dc = dateClarify(); if (dc) return dc;
      const f = filters(); if (isRes(f)) return f;
      const ps = s.periods.map((p) => p.period);
      if (ps.length < 2) {
        const choices = pastChoices();
        const prevStart = startOfMonth(addDays(choices[1]![1].from, -1));
        const pairs: [string, Period, Period][] = [[tr('This month and last month', 'Este mes y el mes pasado'), choices[0]![1], choices[1]![1]], [tr('Last month and the month before', 'El mes pasado y el anterior'), choices[1]![1], rangePeriod(prevStart, endOfMonth(prevStart))]];
        const options: ClarifyOption[] = [];
        for (const [label, a, b] of pairs) {
          const cur = currency(f); if (isRes(cur)) continue;
          options.push({ label, query: { intent: 'compare', a, b, filters: f, currency: cur, measure: /\bincome|earn/i.test(req.text) ? 'income' : 'spending' } });
        }
        return clarify(s.unresolved.length ? 'unresolved_period' : 'missing_date', tr('Which two periods should Clarity compare?', '¿Qué dos periodos debe comparar Clarity?'), options);
      }
      const [a, b] = [ps[0]!, ps[1]!];
      if (a.from > today || b.from > today) return clarify('past_date', tr('Clarity compares recorded spending, so both periods need to have started.', 'Clarity compara gastos registrados, así que ambos periodos deben haber empezado.'));
      const cur = currency(f); if (isRes(cur)) return cur;
      return q({ intent: 'compare', a, b, filters: f, currency: cur, measure: /\bincome|earn/i.test(req.text) ? 'income' : 'spending' });
    }

    case 'budget': {
      const dc = dateClarify(); if (dc) return dc;
      const p = ov.period ?? s.periods[0]?.period;
      const month = (p ? p.from : today).slice(0, 7);
      const f = filters(); if (isRes(f)) return f;
      if (f.payeeKey && !f.categoryId) return clarify('no_match', tr('Budgets are set per category, not per payee. Which category?', 'Los presupuestos se definen por categoría, no por beneficiario. ¿Qué categoría?'), opts(data.categories.filter((c) => c.kind === 'expense' && !c.archived && c.budgetCents != null).map((c) => opt(c.name, { categoryId: c.id, payeeKey: null }))));
      return q({ intent: 'budget', month, ...(f.categoryId ? { categoryId: f.categoryId } : {}) });
    }

    case 'find_transactions': {
      const dc = dateClarify(); if (dc) return dc;
      if (s.unresolved.length && !ov.period) return periodClarify(tr('Which period?', '¿Qué periodo?'), pastChoices());
      const f = filters(); if (isRes(f)) return f;
      const period = ov.period ?? s.periods[0]?.period;
      const t = req.text.toLowerCase();
      const type = /\bincome\b|\bdeposits?\b/.test(t) ? 'income' : /\btransfers?\b|\bcard payments?\b/.test(t) ? 'transfer' : /\bpurchases?\b|\bspending\b|\bexpenses?\b/.test(t) ? 'expense' : 'all';
      const quoted = /["“]([^"”]+)["”]/.exec(req.text)?.[1];
      return q({ intent: 'find_transactions', ...(period ? { period } : {}), filters: f, ...(quoted ? { text: quoted } : {}), type });
    }

    case 'largest': case 'count_average': {
      const f = filters(); if (isRes(f)) return f;
      const period = pastPeriod(); if (isRes(period)) return period;
      const cur = currency(f, period); if (isRes(cur)) return cur;
      if (req.intent === 'count_average') return q({ intent: 'count_average', period, filters: f, currency: cur });
      const n = /\btop\s+(\d{1,2})\b/i.exec(req.text)?.[1] ?? /\b(\d{1,2}|three|five|ten)\s+(?:largest|biggest)\b/i.exec(req.text)?.[1];
      const limit = Math.min(50, Math.max(1, n ? WORD_NUM[n.toLowerCase()] ?? Number(n) : 5));
      return q({ intent: 'largest', period, filters: f, currency: cur, limit });
    }

    case 'scheduled': {
      if (ov.recurringId) return q({ intent: 'scheduled', recurringId: ov.recurringId });
      const ids = [...new Set(s.ent.scheduled.map((m) => m.item.id))];
      if (ids.length === 1) return q({ intent: 'scheduled', recurringId: ids[0]! });
      const list = ids.length ? s.ent.scheduled.map((m) => m.item) : data.recurring.filter((r) => !r.paused);
      return clarify(ids.length ? 'ambiguous_name' : 'no_match', ids.length ? tr('More than one scheduled item matches. Which one?', 'Más de un elemento programado coincide. ¿Cuál?') : tr('Which scheduled item? No scheduled item with that name was found.', '¿Qué elemento programado? No se encontró ninguno con ese nombre.'), opts(list.slice(0, 12).map((r) => opt(r.name, { recurringId: r.id }))));
    }

    case 'insights':
      return q({ intent: 'insights', kind: req.params?.insight ?? 'recurring' });

    // ── Phase 8C ──
    case 'history_change': {
      // Phase 8E: only against a figure Clarity saved earlier; never rebuilt from today's records
      const since = /\b(?:last week|a week|week ago|7 days|seven days)\b/i.test(req.text) ? 'week' : 'previous_day';
      const c = compareSafeToSpend(data, today, since);
      if (c.state === 'none') return unsupported(c.reason === 'none_old_enough' && c.earliestDay ? HISTORY_NONE_WEEK(formatWeekdayDate(c.earliestDay)) : HISTORY_NONE, HISTORY_CHANGE_EXAMPLES);
      if (c.state === 'not_comparable') return unsupported(HISTORY_NOT_COMPARABLE, HISTORY_CHANGE_EXAMPLES);
      return q({ intent: 'sts_change', since });
    }

    case 'subscriptions':
      return q({ intent: 'subscriptions' });

    case 'run_out': { const sc = scope(); return isRes(sc) ? sc : q({ intent: 'run_out', scope: sc }); }

    case 'card_owed': {
      const owes = (a: Account) => a.type === 'credit_card' && (!a.archived || data.transactions.some((t) => t.accountId === a.id));
      const cards = data.accounts.filter(owes);
      if (ov.accountId) return q({ intent: 'card_owed', accountId: ov.accountId });
      const named = [...new Map(s.ent.accounts.map((m) => [m.item.id, m.item])).values()];
      const namedCards = named.filter((a) => a.type === 'credit_card');
      if (namedCards.length === 1) return q({ intent: 'card_owed', accountId: namedCards[0]!.id });
      if (namedCards.length > 1) return clarify('ambiguous_account', tr(`More than one card matches “${s.ent.accounts[0]!.text}”. Which one?`, `Más de una tarjeta coincide con “${s.ent.accounts[0]!.text}”. ¿Cuál?`), opts(namedCards.map((a) => opt(a.name, { accountId: a.id }))));
      if (!cards.length) return unsupported(NO_CARD);
      if (named.length) return clarify('no_match', tr(`${named[0]!.name} isn’t a credit card. Which card do you mean?`, `${named[0]!.name} no es una tarjeta de crédito. ¿Qué tarjeta quieres decir?`), opts(cards.map((a) => opt(a.name, { accountId: a.id }))));
      if (cards.length === 1) return q({ intent: 'card_owed', accountId: cards[0]!.id });
      return clarify('ambiguous_account', tr('You have more than one credit card. Which one?', 'Tienes más de una tarjeta de crédito. ¿Cuál?'), opts(cards.map((a) => opt(a.name, { accountId: a.id }))));
    }

    case 'what_if':
      return whatIf(req, ctx, s, ov, { q, clarify, unsupported, opt, opts, account, isRes });
  }
}

function whatIf(
  req: AskRequest, ctx: AskContext, s: Slots, ov: Overrides,
  h: {
    q: (x: Query) => Resolved; clarify: (r: ClarifyReason, qs: string, o?: ClarifyOption[]) => Resolved; unsupported: (m: string, e?: string[]) => Resolved;
    opt: (l: string, o: Overrides) => ClarifyOption | null; opts: (x: (ClarifyOption | null)[]) => ClarifyOption[]; account: () => ID | undefined | Resolved; isRes: (x: unknown) => x is Resolved;
  },
): Resolved {
  const t = req.text.toLowerCase();
  const today = ctx.today;
  const data = ctx.data;
  const base = data.settings.baseCurrency;
  const days = s.periods.filter((p) => p.kind === 'day').map((p) => p.period.from);
  const amounts = s.amounts.filter((a) => !a.range);
  const examples = [tr('What if I skip Rent on Dec 1?', '¿Qué pasa si omito la Renta del 1 de diciembre?'), tr('What if I move Phone bill to Dec 20?', '¿Qué pasa si muevo la factura del Teléfono al 20 de diciembre?'), tr('What if Electric is $150?', '¿Qué pasa si la Luz es de $150?'), tr('What if I spend $300 on Friday from Everyday Checking?', '¿Qué pasa si gasto $300 el viernes desde Cuenta de cheques?'), tr('What if I get $500 on Dec 5?', '¿Qué pasa si recibo $500 el 5 de diciembre?')];
  const wantsItem = /\b(skip|miss|move|delay|push|postpone)\b/.test(t) || (/\b(is|was|costs?|becomes?|goes up to|increases to|drops to)\b/.test(t) && s.ent.scheduled.length > 0);
  if (wantsItem) {
    const ids = ov.recurringId ? [ov.recurringId] : [...new Set(s.ent.scheduled.map((m) => m.item.id))];
    if (ids.length !== 1) return h.clarify(ids.length ? 'ambiguous_name' : 'no_match', ids.length ? tr('More than one scheduled item matches. Which one?', 'Más de un elemento programado coincide. ¿Cuál?') : tr('Which scheduled item? No scheduled item with that name was found.', '¿Qué elemento programado? No se encontró ninguno con ese nombre.'), h.opts((ids.length ? s.ent.scheduled.map((m) => m.item) : data.recurring.filter((r) => !r.paused)).slice(0, 12).map((r) => h.opt(r.name, { recurringId: r.id }))));
    const info = findScheduled(data, ids[0]!, today)!;
    const isMove = /\b(move|delay|push|postpone)\b/.test(t);
    // which occurrence: a date written first (for a move, the one before "to"), else the next one due
    const which = ov.occurrenceDate ?? (isMove ? (days.length >= 2 ? days[0] : undefined) : days[0]);
    const occ = which ? info.next.find((o) => o.date === which || o.originalDate === which) : info.next.find((o) => o.status !== 'skipped');
    if (!occ) return h.clarify('missing_date', tr(`Which ${info.item.name} payment? ${which ? `Nothing is due on ${formatShortDate(which)}.` : 'None is coming up.'}`, `¿Qué pago de ${info.item.name}? ${which ? `No hay nada que venza el ${formatShortDate(which)}.` : 'No hay ninguno próximo.'}`), h.opts(info.next.filter((o) => o.status !== 'skipped').map((o) => h.opt(formatWeekdayDate(o.date), { recurringId: info.item.id, occurrenceDate: o.date }))));
    const id = 'ask_whatif_1';
    if (isMove) {
      const to = ov.date ?? days[days.length - 1];
      if (!to || (days.length < 2 && which && !ov.occurrenceDate && !ov.date)) return h.clarify('missing_date', tr(`Move ${info.item.name} to which day?`, `¿A qué día mover ${info.item.name}?`));
      if (to < today) return h.clarify('past_date', tr('A payment can only be moved to today or later.', 'Un pago solo se puede mover a hoy o a una fecha posterior.'));
      return h.q({ intent: 'what_if', edits: [{ id, kind: 'move', recurringId: info.item.id, originalDate: occ.originalDate, newDate: to }] });
    }
    if (/\b(skip|miss)\b/.test(t)) return h.q({ intent: 'what_if', edits: [{ id, kind: 'skip', recurringId: info.item.id, originalDate: occ.originalDate }] });
    if (amounts.length !== 1) return h.clarify('missing_amount', tr(`What amount should ${info.item.name} be?`, `¿De qué monto debe ser ${info.item.name}?`));
    return h.q({ intent: 'what_if', edits: [{ id, kind: 'setAmount', recurringId: info.item.id, originalDate: occ.originalDate, amountCents: amounts[0]!.cents }] });
  }
  const purchase = /\b(spend|spent|buy|bought|purchase|pay for)\b/.test(t);
  const income = /\b(get|got|receive|received|earn|earned|paid)\b/.test(t) && !purchase;
  if (purchase || income) {
    if (amounts.length !== 1) return h.clarify('missing_amount', tr('Which amount? Ask again with one amount, and the day if you like.', '¿Qué monto? Vuelve a preguntar con un solo monto y, si quieres, el día.'));
    const date = ov.date ?? days[0] ?? today;
    if (date < today) return h.clarify('past_date', tr('A What-if starts from today: choose today or a later date.', 'Una simulación empieza desde hoy: elige hoy o una fecha posterior.'), h.opts([h.opt(tr('Today', 'Hoy'), { date: today })]));
    const a = h.account(); if (h.isRes(a)) return a;
    let accountId = a;
    if (!accountId) {
      const c = data.accounts.filter((x) => !x.archived && x.currency === base && (income ? x.type !== 'credit_card' : x.spendable || x.type === 'credit_card'));
      if (c.length === 1) accountId = c[0]!.id;
      else return h.clarify('missing_account', income ? tr('Into which account?', '¿A qué cuenta?') : tr('From which account?', '¿Desde qué cuenta?'), h.opts(c.map((x: Account) => h.opt(x.name, { accountId: x.id }))));
    }
    const edit: ScenarioEdit = { id: 'ask_whatif_1', kind: income ? 'income' : 'purchase', accountId, date, amountCents: amounts[0]!.cents, label: income ? tr('Income', 'Ingreso') : tr('Purchase', 'Compra') };
    return h.q({ intent: 'what_if', edits: [edit] });
  }
  return h.unsupported(tr('Ask Clarity can try these What-ifs: skipping, moving or changing a scheduled payment, or adding one purchase or income.', 'Clarity puede probar estas simulaciones: omitir, mover o cambiar un pago programado, o agregar una compra o un ingreso.'), examples);
}

