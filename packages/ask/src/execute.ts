import { backupDue, budgetSplit, compareSafeToSpend, engineInput, queryTransactions, simulate, type EventChange, type ScenarioEdit, type TracedTx } from '@clarity/data';
import {
  accountBalance, balanceOnDate, scheduleDates, buildDailyLedger, buildDashboard, canIAfford, computeSafeToSpend, describeSchedule, ledgerDayExplanation, monthlySeries, pendingItems, postedBalance,
  monthsEnding, periodTotals, planningWindowEnd, spendingByCategory, expandOccurrences, nextIncome, INCOME_LOOKAHEAD_DAYS, type IncomeRef, type Dashboard, type EngineInput, type LedgerBasis, type UpcomingItem,
} from '@clarity/engine';
import { buildInsightsView, buildLowPointExplanation, spendingViewCached, buildUnusualView, type InsightStates } from '@clarity/insights';
import { addDays, endOfMonth, formatShortDate, formatWeekdayDate, minISO, type Account, type Cents, type CurrencyCode, type ID, type ISODate, type Transaction, tr } from '@clarity/shared';
import { payeesOf } from './entities';
import { evidenceOfEvent, evidenceOfLedgerEntry, evidenceOfUpcoming, uniqueEvidence } from './evidence';
import { monthPeriod } from './period';
import { averageCents, balanceHistoryOn, findScheduled, payeeKeyOf, scopedTransactions, spendingFor, type Component } from './queries';
import { BASIS_LABEL, type AnswerResponse, type AskContext, type Basis, type ComponentRule, type Evidence, type Fact, type Line, type Query, type Reconciliation, type Scope, type SuggestedAction, type TxFilters } from './types';
import { ASK, CARD, RUN_OUT, STS_CHANGE, SUBSCRIPTIONS } from './wording';

/** How many rows a list answer shows; the rest are counted and reachable through the action (e.g. Transactions). */
export const LIST_LIMIT = 50;

/** Collects one answer: facts get sequential ids (f1, f2…) so the same question always gives the same answer. */
class Builder {
  facts: Fact[] = [];
  lines: Line[] = [];
  headline: Line = [];
  evidence: (Evidence | null)[] = [];
  reconciliations: Reconciliation[] = [];
  caveats: string[] = [];
  actions: SuggestedAction[] = [];
  constructor(public currency: CurrencyCode | null) {}
  fact(label: string, cents: Cents, basis: Basis, source: string, extra: Partial<Fact> = {}): { fact: string } {
    const id = `f${this.facts.length + 1}`;
    if (!Number.isSafeInteger(cents)) throw new Error(`Not integer cents: ${label}`);
    const currency = extra.currency ?? this.currency;
    if (!currency) throw new Error('A fact needs a currency');
    const sep = this.currency !== null && currency !== this.currency ? { separateCurrency: true as const } : {};
    this.facts.push({ id, label, cents, currency, basis, source, ...sep, ...extra, ...(extra.currency ? { currency } : {}) });
    return { fact: id };
  }
  /** A fact equal to one transaction's own amount (checked against the record). */
  txFact(t: Transaction, today: ISODate, currency: CurrencyCode, source: string, label = t.merchant || kindLabel(t.kind)): { fact: string } {
    const ref = this.fact(label, t.amountCents, txBasis(t, today), source, { date: t.date, currency });
    this.reconciliations.push({ factId: ref.fact, rule: 'amount', components: [{ transactionId: t.id, cents: t.amountCents }] });
    this.evidence.push({ kind: 'transaction', id: t.id });
    return ref;
  }
  reconcile(ref: { fact: string }, rule: ComponentRule, components: readonly Component[]) {
    // ordered by record id, so the answer is the same whatever the order of the records
    const sorted = [...components].sort((a, c) => (a.transactionId < c.transactionId ? -1 : a.transactionId > c.transactionId ? 1 : 0));
    this.reconciliations.push({ factId: ref.fact, rule, components: sorted });
    for (const c of sorted) this.evidence.push({ kind: 'transaction', id: c.transactionId });
  }
  done(q: Query, ctx: AskContext): AnswerResponse {
    if (ctx.demo) this.caveats.push(ASK.demo);
    return {
      type: 'answer', intent: q.intent, query: q, asOf: { today: ctx.today, revision: ctx.revision }, demo: !!ctx.demo, currency: this.currency,
      headline: this.headline, lines: this.lines, facts: this.facts, evidence: uniqueEvidence(this.evidence), reconciliations: this.reconciliations,
      caveats: [...new Set(this.caveats)], actions: this.actions,
    };
  }
}

export function txBasis(t: Transaction, today: ISODate): Basis {
  if (t.date > today) return 'scheduled';
  return t.status === 'pending' ? 'pending' : 'recorded';
}
const LEDGER_BASIS_TO: Record<LedgerBasis, Basis> = { planned: 'scheduled', scheduled: 'scheduled', estimated: 'estimated', overdue: 'scheduled', hypothetical: 'hypothetical', overdrawn: 'projected' };
function upcomingBasis(u: UpcomingItem): Basis {
  if (u.status === 'scheduled_tx') return 'scheduled';
  if (u.status === 'estimated' || u.status === 'unknown' || u.occurrence?.amountBasis === 'history_average' || u.occurrence?.amountBasis === 'user_estimate' || u.occurrence?.amountBasis === 'card_balance') return 'estimated';
  return 'scheduled';
}
const accountName = (ctx: AskContext, id: ID) => ctx.data.accounts.find((a) => a.id === id)?.name ?? tr('Account', 'Cuenta');
const isCard = (a: Account | undefined) => a?.type === 'credit_card';

/** Lazily shared engine results for one question. */
class Engine {
  private _input?: EngineInput;
  private _dash?: Dashboard;
  constructor(private ctx: AskContext) {}
  get input() { return (this._input ??= engineInput(this.ctx.data, this.ctx.today)); }
  get dashboard() { return (this._dash ??= buildDashboard(this.input)); }
  /**
   * The next income, estimated income included and marked (the dashboard's own `nextIncome` leaves estimated income
   * out, as Safe to Spend does; saying "no income is scheduled" would then be wrong). Same engine function and look-ahead.
   */
  get nextIncomeAny(): IncomeRef | null {
    const i = this.input;
    const occ = expandOccurrences(i.recurring, i.exceptions, i.transactions, { from: i.today, to: addDays(i.today, INCOME_LOOKAHEAD_DAYS), today: i.today });
    return nextIncome(occ, i.today, true);
  }
}

export function execute(q: Query, ctx: AskContext, opts: { insightStates?: InsightStates } = {}): AnswerResponse {
  const base = ctx.data.settings.baseCurrency;
  const eng = new Engine(ctx);
  const today = ctx.today;
  switch (q.intent) {
    case 'safe_to_spend': {
      const b = new Builder(base);
      const s = computeSafeToSpend(eng.input);
      if (s.shortfallCents > 0) b.headline = [tr('Safe to Spend: you’re short by ', 'Disponible para gastar: te faltan '), b.fact(tr('Short by', 'Faltan'), s.shortfallCents, 'projected', 'engine.computeSafeToSpend'), tr(' through ', ' hasta el '), formatShortDate(s.horizonEnd), '.'];
      else b.headline = [tr('Safe to Spend is ', 'Disponible para gastar es '), b.fact(tr('Safe to Spend', 'Disponible para gastar'), s.cents, 'projected', 'engine.computeSafeToSpend'), tr(' through ', ' hasta el '), formatShortDate(s.horizonEnd), '.'];
      b.lines.push([tr('Available cash today: ', 'Efectivo disponible hoy: '), b.fact(tr('Available cash today', 'Efectivo disponible hoy'), s.availableCashCents, 'recorded', 'engine.computeSafeToSpend')]);
      b.lines.push([tr('Lowest projected point: ', 'Punto proyectado más bajo: '), b.fact(tr('Lowest projected point', 'Punto proyectado más bajo'), s.lowPoint.cents, 'projected', 'engine.computeSafeToSpend', { date: s.lowPoint.date }), tr(' on ', ' el '), formatWeekdayDate(s.lowPoint.date), '.']);
      if (s.reserveCents) b.lines.push([tr('Minimum reserve you set aside: ', 'Reserva mínima que apartaste: '), b.fact(tr('Minimum reserve', 'Reserva mínima'), s.reserveCents, 'set_by_you', 'settings.minReserveCents')]);
      if (s.nextAfterHorizon) b.lines.push([tr('Next after ', 'Lo siguiente después del '), formatShortDate(s.horizonEnd), ': ', { name: s.nextAfterHorizon.label }, ' ', b.fact(s.nextAfterHorizon.label, -s.nextAfterHorizon.cents, s.nextAfterHorizon.estimated ? 'estimated' : 'scheduled', 'engine.computeSafeToSpend', { date: s.nextAfterHorizon.date }), tr(' on ', ' el '), formatShortDate(s.nextAfterHorizon.date), tr(', not included.', ', no incluido.')]);
      b.caveats.push(s.caption);
      if (s.excludedIncome.length) b.caveats.push(tr('Estimated income isn’t counted in Safe to Spend.', 'Los ingresos estimados no se cuentan en Disponible para gastar.'));
      if (s.unknownAmounts.length) b.caveats.push(tr(`${s.unknownAmounts.length} scheduled item${s.unknownAmounts.length === 1 ? ' has' : 's have'} no amount and ${s.unknownAmounts.length === 1 ? 'isn’t' : 'aren’t'} counted.`, `${s.unknownAmounts.length === 1 ? '1 elemento programado no tiene monto y no se cuenta' : `${s.unknownAmounts.length} elementos programados no tienen monto y no se cuentan`}.`));
      b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' }, ...s.lowPoint.obligations.map(evidenceOfEvent), ...s.lowPoint.incomeBefore.map(evidenceOfEvent));
      b.actions.push({ kind: 'open_explain', label: tr('Why this number?', '¿Por qué esta cifra?'), target: 'safe_to_spend' });
      return b.done(q, ctx);
    }

    case 'balance_now': {
      const b = new Builder(base);
      const bs = eng.dashboard.balances;
      const lines = q.accountId ? bs.lines.filter((l) => l.accountId === q.accountId) : bs.lines;
      const other = ctx.data.accounts.filter((a) => a.currency !== base && !a.archived && (!q.accountId || a.id === q.accountId));
      if (!q.accountId) {
        b.headline = [tr('Available cash today: ', 'Efectivo disponible hoy: '), b.fact(tr('Available cash', 'Efectivo disponible'), bs.availableCashCents, 'recorded', 'engine.balanceSummary'), '.'];
        if (bs.cardOwedCents) b.lines.push([tr('Owed on cards: ', 'Adeudado en tarjetas: '), b.fact(tr('Owed on cards', 'Adeudado en tarjetas'), bs.cardOwedCents, 'recorded', 'engine.balanceSummary'), '.']);
      }
      for (const l of lines) {
        const owed = l.type === 'credit_card';
        const ref = b.fact(owed ? tr(`${l.name} (owed)`, `${l.name} (adeudado)`) : l.name, owed ? -l.balanceCents : l.balanceCents, 'recorded', 'engine.balanceSummary');
        const line: Line = [{ name: l.name }, owed ? (l.balanceCents > 0 ? tr(': in credit ', ': a favor ') : tr(': owed ', ': adeudado ')) : ': ', owed && l.balanceCents > 0 ? b.fact(tr(`${l.name} (in credit)`, `${l.name} (a favor)`), l.balanceCents, 'recorded', 'engine.balanceSummary') : ref];
        if (l.pendingCents) line.push(tr(', including ', ', incluidos '), b.fact(tr(`${l.name} pending`, `${l.name} pendiente`), owed ? -l.pendingCents : l.pendingCents, 'pending', 'engine.balanceSummary'), tr(' pending', ' pendientes'));
        line.push(l.countsAsCash ? '' : owed ? tr(' (a card: not cash)', ' (una tarjeta: no es efectivo)') : tr(' (not counted as spendable cash)', ' (no se cuenta como efectivo disponible)'), '.');
        if (q.accountId) b.headline = line;
        else b.lines.push(line);
      }
      for (const a of other) {
        const bal = accountBalance(a, ctx.data.transactions, today);
        const line: Line = [{ name: a.name }, ': ', b.fact(a.name, isCard(a) ? -bal : bal, 'recorded', 'engine.accountBalance', { currency: a.currency }), isCard(a) ? tr(' owed', ' adeudado') : '', tr(` (in ${a.currency}).`, ` (en ${a.currency}).`)];
        if (q.accountId) b.headline = line;
        else b.lines.push(line);
        b.caveats.push(ASK.otherCurrency(a.currency));
      }
      if (q.accountId && !lines.length && !other.length) b.headline = [tr('That account isn’t listed: it is archived with nothing owed.', 'Esa cuenta no aparece: está archivada y no debe nada.')];
      b.caveats.push(ASK.balanceIncludesPending);
      b.actions.push({ kind: 'open_explain', label: tr('How today’s balance is reached', 'Cómo se llega al saldo de hoy'), target: { day: today, scope: q.accountId ? { kind: 'account', accountId: q.accountId } : { kind: 'cash' } } });
      return b.done(q, ctx);
    }

    case 'balance_on': {
      if (q.date < today) {
        const h = balanceHistoryOn(ctx.data, q.date, q.scope, today);
        const cur = q.scope.kind === 'account' ? (ctx.data.accounts.find((a) => a.id === (q.scope as { accountId: ID }).accountId)?.currency ?? base) : base;
        const b = new Builder(cur);
        const day = formatWeekdayDate(q.date);
        for (const l of h.lines) {
          if (l.state === 'ok') b.lines.push([{ name: l.name }, l.type === 'credit_card' ? tr(': owed ', ': adeudado ') : ': ', b.fact(l.name, l.type === 'credit_card' ? -l.cents : l.cents, 'recorded', 'engine.accountBalance', { date: q.date, currency: l.currency }), '.']);
          else if (l.state === 'before_opening') b.lines.push([{ name: l.name }, tr(`: not known. Its opening date in Clarity is ${formatShortDate(l.openingDate)}, after that day.`, `: no se conoce. Su fecha de apertura en Clarity es el ${formatShortDate(l.openingDate)}, después de ese día.`)]);
          else b.lines.push([{ name: l.name }, tr(`: not shown. Some transactions before then are kept as history in the balance you confirmed on ${formatShortDate(l.confirmedDate)}, so the recorded figure for that day would be wrong.`, `: no se muestra. Algunos movimientos anteriores se guardan como historial en el saldo que confirmaste el ${formatShortDate(l.confirmedDate)}, así que la cifra registrada para ese día sería incorrecta.`)]);
        }
        if (h.scope.kind === 'cash') {
          b.headline = h.cashCents !== null
            ? [tr('Spendable cash at the end of ', 'Efectivo disponible al final del '), day, ': ', b.fact(tr('Spendable cash', 'Efectivo disponible'), h.cashCents, 'recorded', 'engine.cashHistory', { date: q.date }), '.']
            : [tr(`The total for ${day} can’t be given: not every spendable account’s balance is known for that day.`, `No se puede dar el total del ${day}: no se conoce el saldo de todas las cuentas disponibles para ese día.`)];
        } else b.headline = b.lines[0] ?? [tr('That account isn’t in Clarity.', 'Esa cuenta no está en Clarity.')];
        b.caveats.push(ASK.historicalRule);
        b.actions.push({ kind: 'open_transactions', label: tr('Transactions on that day', 'Movimientos de ese día'), filter: { from: q.date, to: q.date, ...(q.scope.kind === 'account' ? { account: q.scope.accountId } : {}) } });
        return b.done(q, ctx);
      }
      if (q.date === today) return execute({ intent: 'balance_now', ...(q.scope.kind === 'account' ? { accountId: q.scope.accountId } : {}) }, ctx, opts);
      if (q.scope.kind === 'cash') {
        const b = new Builder(base);
        const p = balanceOnDate(eng.input, q.date);
        b.headline = [tr('Projected spendable cash at the end of ', 'Efectivo disponible proyectado al final del '), formatWeekdayDate(q.date), ': ', b.fact(tr('Projected balance', 'Saldo proyectado'), p.cents, 'projected', 'engine.balanceOnDate', { date: q.date }), '.'];
        b.caveats.push(ASK.projectedRule);
        b.evidence.push({ kind: 'explanation', target: { day: q.date, scope: { kind: 'cash' } } });
        b.actions.push({ kind: 'open_planning', label: tr('See it in Planning', 'Verlo en Planificación'), date: q.date });
        return b.done(q, ctx);
      }
      return dayAnswer(q, q.date, q.scope, ctx, eng, 'balance');
    }

    case 'month_end': {
      const b = new Builder(base);
      const me = eng.dashboard.monthEnd;
      b.headline = [tr('Projected spendable cash at the end of the month (', 'Efectivo disponible proyectado a fin de mes ('), formatShortDate(me.date), '): ', b.fact(tr('Month-end balance', 'Saldo a fin de mes'), me.cents, 'projected', 'engine.buildDashboard.monthEnd', { date: me.date }), '.'];
      const items = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater].filter((u) => u.date <= me.date && u.affectsCash);
      b.evidence.push({ kind: 'explanation', target: 'month_end' }, ...items.map(evidenceOfUpcoming));
      b.caveats.push(ASK.projectedRule);
      b.actions.push({ kind: 'open_explain', label: tr('Why this number?', '¿Por qué esta cifra?'), target: 'month_end' });
      return b.done(q, ctx);
    }

    case 'lowest_point': {
      const scope = q.scope;
      const account = scope.kind === 'account' ? ctx.data.accounts.find((a) => a.id === scope.accountId) : undefined;
      const b = new Builder(account?.currency ?? base);
      const ledger = buildDailyLedger(eng.input, scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scope.accountId });
      const v = buildLowPointExplanation(ledger, account?.name ?? tr('All spendable cash', 'Todo el efectivo disponible'));
      if (v.state === 'card') b.headline = [tr('A card shows what is owed, not money you have, so it has no lowest balance.', 'Una tarjeta muestra lo que se debe, no dinero que tienes, así que no tiene un saldo mínimo.')];
      else if (v.state === 'nothing_scheduled' || v.state === 'no_drop') b.headline = [tr('Nothing scheduled through ', 'Nada programado hasta el '), v.throughText, tr(' takes the balance below today’s ', ' baja el saldo de los '), b.fact(tr('Today', 'Hoy'), v.startCents, 'recorded', 'insights.buildLowPointExplanation'), '.'];
      else {
        const low = v.low!;
        b.headline = low.shortfall
          ? [tr('Projected to be ', 'Se proyecta '), b.fact(tr('Below zero by', 'Por debajo de cero'), -low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), tr(' below zero on ', ' por debajo de cero el '), low.dateText, '.']
          : [tr('Lowest projected balance: ', 'Saldo proyectado más bajo: '), b.fact(tr('Lowest projected balance', 'Saldo proyectado más bajo'), low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), tr(' on ', ' el '), low.dateText, '.'];
        const entries = ledger.days.filter((d) => d.date <= low.date).flatMap((d) => d.entries);
        for (const c of v.contributors.slice(0, LIST_LIMIT)) {
          const e = entries.find((x) => x.eventId === c.key);
          b.lines.push([c.dateText, ': ', { name: c.label }, ' ', b.fact(c.label, c.deltaCents, e ? LEDGER_BASIS_TO[e.basis] : c.estimated ? 'estimated' : 'scheduled', 'engine.buildDailyLedger', { date: c.date }), c.estimated ? tr(' (estimated)', ' (estimado)') : '']);
        }
        b.evidence.push(...entries.map(evidenceOfLedgerEntry), { kind: 'explanation', target: { day: low.date, scope } });
        b.caveats.push(...v.notes);
        b.actions.push({ kind: 'open_explain', label: tr('Day details', 'Detalles del día'), target: { day: low.date, scope } });
      }
      const ni = eng.nextIncomeAny;
      if (ni && scope.kind === 'cash') b.lines.push([tr('Next income: ', 'Próximo ingreso: '), { name: ni.name }, ' ', b.fact(ni.name, ni.amountCents, ni.status === 'estimated' ? 'estimated' : 'scheduled', 'engine.nextIncome', { date: ni.date }), tr(' on ', ' el '), formatWeekdayDate(ni.date), ni.status === 'estimated' ? tr(' (estimated)', ' (estimado)') : '', '.']);
      b.caveats.push(tr('From Planning’s forecast, which counts estimated income (marked Estimated).', 'Del pronóstico de Planificación, que cuenta los ingresos estimados (marcados como Estimado).'));
      return b.done(q, ctx);
    }

    case 'next_income': {
      const b = new Builder(base);
      const ni = eng.nextIncomeAny;
      if (!ni) b.headline = [tr(`No income is scheduled in the next ${INCOME_LOOKAHEAD_DAYS} days.`, `No hay ingresos programados en los próximos ${INCOME_LOOKAHEAD_DAYS} días.`)];
      else {
        b.headline = [tr('Next income: ', 'Próximo ingreso: '), { name: ni.name }, ' ', b.fact(ni.name, ni.amountCents, ni.status === 'estimated' ? 'estimated' : 'scheduled', 'engine.nextIncome', { date: ni.date }), tr(' on ', ' el '), formatWeekdayDate(ni.date), ni.status === 'estimated' ? tr(' (estimated)', ' (estimado)') : '', '.'];
        const u = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater].find((x) => x.isIncome && x.date === ni.date && x.label === ni.name);
        if (u) b.evidence.push(evidenceOfUpcoming(u));
        if (ni.status === 'estimated') b.caveats.push(tr('Estimated income isn’t counted in Safe to Spend.', 'Los ingresos estimados no se cuentan en Disponible para gastar.'));
      }
      return b.done(q, ctx);
    }

    case 'upcoming': {
      const b = new Builder(base);
      const d = eng.dashboard;
      const until = d.upcomingLaterUntil;
      const all = [...d.upcoming, ...d.upcomingLater].filter((u) => (u.date >= q.period.from || (u.status === 'overdue' && q.period.from <= today)) && u.date <= q.period.to)
        .filter((u) => (q.direction === 'all' ? true : q.direction === 'in' ? u.isIncome : !u.isIncome))
        .sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : a.id < c.id ? -1 : 1));
      b.headline = all.length
        ? [tr(`${all.length} ${q.direction === 'in' ? 'income item' : q.direction === 'out' ? 'payment' : 'item'}${all.length === 1 ? '' : 's'} scheduled for ${q.period.label}.`, `${all.length} ${q.direction === 'in' ? (all.length === 1 ? 'ingreso programado' : 'ingresos programados') : q.direction === 'out' ? (all.length === 1 ? 'pago programado' : 'pagos programados') : (all.length === 1 ? 'elemento programado' : 'elementos programados')} para ${q.period.label}.`)]
        : [tr(`Nothing ${q.direction === 'in' ? 'coming in' : q.direction === 'out' ? 'to pay' : ''} is scheduled for ${q.period.label}.`.replace('  ', ' '), `No hay nada ${q.direction === 'in' ? 'por recibir ' : q.direction === 'out' ? 'por pagar ' : ''}programado para ${q.period.label}.`)];
      for (const u of all.slice(0, LIST_LIMIT)) {
        const cur = u.currency ?? base;
        const line: Line = [formatShortDate(u.date), ': ', { name: u.label }];
        const unknown = u.status === 'unknown' || (u.cents === 0 && u.occurrence?.amountBasis === 'unknown');
        if (unknown) line.push(tr(', amount not known (not counted)', ', monto desconocido (no se cuenta)'));
        else line.push(' ', b.fact(u.label, u.cents, upcomingBasis(u), 'engine.buildDashboard.upcoming', { date: u.date, currency: cur }), upcomingBasis(u) === 'estimated' ? tr(' (estimated)', ' (estimado)') : '');
        if (u.status === 'overdue') line.push(tr(', past due', ', vencido'));
        if (!u.affectsCash && !unknown) line.push(tr(', charged to a card', ', cargado a una tarjeta'));
        b.lines.push(line);
        b.evidence.push(evidenceOfUpcoming(u));
      }
      if (all.length > LIST_LIMIT) b.lines.push([tr(`And ${all.length - LIST_LIMIT} more.`, `Y ${all.length - LIST_LIMIT} más.`)]);
      if (q.period.to > until) b.caveats.push(tr(`Scheduled items are listed through ${formatShortDate(until)}, the end of the Safe to Spend period.`, `Los elementos programados se muestran hasta el ${formatShortDate(until)}, el final del periodo de Disponible para gastar.`));
      if (all.some((u) => upcomingBasis(u) === 'estimated')) b.caveats.push(ASK.estimates);
      if (all.some((u) => u.currency && u.currency !== base)) b.caveats.push(ASK.otherCurrency(all.find((u) => u.currency && u.currency !== base)!.currency!));
      b.actions.push({ kind: 'open_planning', label: tr('Open Planning', 'Abrir Planificación') });
      return b.done(q, ctx);
    }

    case 'explain_day':
      return dayAnswer(q, q.date, q.scope, ctx, eng, 'explain');

    case 'afford': {
      const b = new Builder(base);
      const r = canIAfford(eng.input, { amountCents: q.amountCents, accountId: q.accountId, date: q.date, label: tr('This purchase', 'Esta compra') });
      const H = formatShortDate(r.before.horizonEnd);
      const amount = b.fact(tr('This purchase', 'Esta compra'), q.amountCents, 'hypothetical', 'ask.query');
      const before = b.fact(tr('Safe to Spend now', 'Disponible para gastar ahora'), r.before.cents, 'projected', 'engine.canIAfford');
      const after = b.fact(tr('Safe to Spend with this purchase', 'Disponible para gastar con esta compra'), r.after.cents, 'hypothetical', 'engine.canIAfford');
      const acct = { name: accountName(ctx, q.accountId) };
      switch (r.verdict) {
        case 'yes': b.headline = [tr('Yes, through ', 'Sí, hasta el '), H, tr(': a purchase of ', ': una compra de '), amount, tr(' from ', ' desde '), acct, tr(' on ', ' el '), formatShortDate(q.date), tr(' leaves Safe to Spend at ', ' deja Disponible para gastar en '), after, '.']; break;
        case 'tight': b.headline = [tr('Tight: a purchase of ', 'Justo: una compra de '), amount, tr(' on ', ' el '), formatShortDate(q.date), tr(' dips into your minimum reserve before ', ' toca tu reserva mínima antes del '), H, tr('. Safe to Spend would be ', '. Disponible para gastar sería '), after, '.']; break;
        case 'no': b.headline = [tr('Not without coming up short: you would be short by ', 'No sin quedarte corto: te faltarían '), b.fact(tr('Short by', 'Faltan'), r.shortfallCents, 'hypothetical', 'engine.canIAfford'), tr(' before ', ' antes del '), H, ...(eng.input.minReserveCents > 0 ? [tr(', counting your minimum cash reserve of ', ', contando tu reserva mínima de efectivo de '), b.fact(tr('Minimum cash reserve', 'Reserva mínima de efectivo'), eng.input.minReserveCents, 'recorded', 'settings.minReserveCents')] : []), '.']; break;
        case 'move_first': b.headline = [tr('Only if you move ', 'Solo si mueves '), b.fact(tr('Move first', 'Mover primero'), r.requiredMove!.cents, 'hypothetical', 'engine.canIAfford'), tr(' into ', ' a '), { name: accountName(ctx, r.requiredMove!.accountId) }, tr(' by ', ' antes del '), formatShortDate(r.requiredMove!.by), '.']; break;
        case 'unverified': b.headline = [tr('Clarity can’t check this: ', 'Clarity no puede revisarlo: '), formatShortDate(q.date), tr(` is after the forecast ends (${H}).`, ` es después de que termina el pronóstico (${H}).`)]; break;
      }
      b.lines.push([tr('The purchase: ', 'La compra: '), amount, tr(' from ', ' desde '), acct, tr(' on ', ' el '), formatShortDate(q.date), '.']);
      b.lines.push([tr('Safe to Spend now: ', 'Disponible para gastar ahora: '), before, tr('; with this purchase: ', '; con esta compra: '), after, '.']);
      b.caveats.push(r.before.caption, tr('Nothing was saved: this only checks the purchase against your forecast.', 'No se guardó nada: esto solo revisa la compra contra tu pronóstico.'));
      if (r.before.unknownAmounts.length) b.caveats.push(tr('Scheduled items without an amount aren’t counted.', 'Los elementos programados sin monto no se cuentan.'));
      if (r.before.unreliableCards.length) b.caveats.push(tr('Some card balances can’t be included reliably; see Can I afford this? for details.', 'Algunos saldos de tarjeta no se pueden incluir con fiabilidad; consulta ¿Me alcanza para esto? para ver los detalles.'));
      b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' });
      b.actions.push({ kind: 'open_afford', label: tr('Open Can I afford this?', 'Abrir ¿Me alcanza para esto?'), prefill: { amountCents: q.amountCents, accountId: q.accountId, date: q.date } });
      return b.done(q, ctx);
    }

    case 'spending': {
      const b = new Builder(q.currency);
      const r = spendingFor(ctx.data, q.period, q.filters, q.currency, today);
      const what = describeFilters(q.filters, ctx);
      const spanText = r.countedTo < q.period.to ? tr(`${q.period.label} (through today)`, `${q.period.label} (hasta hoy)`) : q.period.label;
      const showSpend = q.measure !== 'income';
      const showIncome = q.measure !== 'spending' || (!!r.incomeCents && !q.filters.categoryId && !q.filters.payeeKey);
      if (showSpend) {
        const spend = b.fact(tr('Spending', 'Gastos'), r.spendingCents, 'recorded', q.filters.categoryId ? 'engine.spendingByCategory' : 'engine.periodTotals', { date: r.countedTo });
        b.reconcile(spend, q.filters.categoryId ? { category: q.filters.categoryId } : 'spending', r.spendingComponents);
        b.headline = [tr('Spending', 'Gastos'), ...what, tr(' in ', ' en '), spanText, ': ', spend, '.'];
      }
      if (showIncome) {
        const income = b.fact(tr('Income', 'Ingresos'), r.incomeCents, 'recorded', 'engine.periodTotals', { date: r.countedTo });
        b.reconcile(income, 'income', r.incomeComponents);
        if (showSpend) b.lines.push([tr('Income in the same period: ', 'Ingresos en el mismo periodo: '), income, '.']);
        else b.headline = [tr('Income', 'Ingresos'), ...what, tr(' in ', ' en '), spanText, ': ', income, '.'];
      }
      const n = (showSpend ? r.spendingComponents.length : 0) + (showIncome ? r.incomeComponents.length : 0);
      b.lines.push([tr(`${n} transaction${n === 1 ? '' : 's'} counted.`, `${n === 1 ? '1 movimiento contado' : `${n} movimientos contados`}.`)]);
      spendingCaveats(b, r.pendingCount, r.plannedAfterToday, !!q.filters.categoryId || !!q.filters.payeeKey);
      b.actions.push({ kind: 'open_transactions', label: tr('See these transactions', 'Ver estos movimientos'), filter: txFilter(q.filters, q.period, ctx) });
      return b.done(q, ctx);
    }

    case 'spending_by': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const scoped = scopedTransactions(ctx.data, {}, q.currency).filter((t) => t.date >= q.period.from && t.date <= countedTo);
      const total = periodTotals(scoped, q.period.from, countedTo);
      b.headline = [tr('Spending in ', 'Gastos en '), q.period.label, ': ', b.fact(tr('Spending', 'Gastos'), total.spendingCents, 'recorded', 'engine.periodTotals', { date: countedTo }), tr(`, by ${q.by}`, `, por ${q.by === 'category' ? 'categoría' : q.by === 'payee' ? 'beneficiario' : 'cuenta'}`), '.'];
      const rows: { name: string; cents: Cents; rule: ComponentRule; comps: Component[] }[] = [];
      if (q.by === 'category') {
        const m = spendingByCategory(scoped, q.period.from, countedTo);
        for (const [id, cents] of m) {
          const r = spendingFor(ctx.data, q.period, { categoryId: id ?? undefined }, q.currency, today);
          const comps = id === null ? scoped.filter((t) => (t.kind === 'expense' || t.kind === 'refund') && !t.splits?.length && t.categoryId === null).map((t) => ({ transactionId: t.id, cents: -t.amountCents })) : r.spendingComponents;
          rows.push({ name: id === null ? tr('No category', 'Sin categoría') : ctx.data.categories.find((c) => c.id === id)?.name ?? tr('Category', 'Categoría'), cents, rule: { category: id }, comps });
        }
      } else if (q.by === 'payee') {
        const byId = new Map(ctx.data.transactions.map((t) => [t.id, t]));
        // one pass: each record's payee key once, then each payee's total from the engine's periodTotals
        const groups = new Map<string, Transaction[]>();
        for (const t of scoped) {
          if (t.kind !== 'expense' && t.kind !== 'refund') continue;
          const k = payeeKeyOf(t, byId);
          const g = groups.get(k);
          if (g) g.push(t); else groups.set(k, [t]);
        }
        for (const [, mine] of groups) {
          const name = mine.filter((t) => t.kind === 'expense').sort((a, c) => (a.date < c.date ? 1 : a.date > c.date ? -1 : a.id < c.id ? 1 : -1))[0]?.merchant ?? mine[0]?.merchant ?? '';
          rows.push({ name: name || tr('No payee', 'Sin beneficiario'), cents: periodTotals(mine, q.period.from, countedTo).spendingCents, rule: 'spending', comps: mine.map((t) => ({ transactionId: t.id, cents: -t.amountCents })) });
        }
      } else {
        for (const a of ctx.data.accounts.filter((x) => x.currency === q.currency)) {
          const mine = scoped.filter((t) => t.accountId === a.id && (t.kind === 'expense' || t.kind === 'refund'));
          if (!mine.length) continue;
          rows.push({ name: a.name, cents: periodTotals(scoped, q.period.from, countedTo, new Set([a.id])).spendingCents, rule: 'spending', comps: mine.map((t) => ({ transactionId: t.id, cents: -t.amountCents })) });
        }
      }
      rows.sort((a, c) => c.cents - a.cents || (a.name < c.name ? -1 : 1));
      const refs: { fact: string }[] = [];
      for (const r of rows.slice(0, LIST_LIMIT)) {
        const ref = b.fact(r.name, r.cents, 'recorded', q.by === 'category' ? 'engine.spendingByCategory' : 'engine.periodTotals');
        b.reconcile(ref, r.rule, r.comps);
        b.lines.push([{ name: r.name }, ': ', ref]);
        refs.push(ref);
      }
      // Phase 8C: "my biggest category": the same ranked breakdown, led by the largest (ties said, never a guess)
      if (q.top) {
        const top = rows[0];
        const totalLine = b.headline;
        if (!top || top.cents <= 0) b.headline = [tr('No spending by category was recorded in ', 'No se registraron gastos por categoría en '), q.period.label, '.'];
        else {
          const tied = rows.filter((r) => r.cents === top.cents).length;
          b.headline = tied > 1
            ? [tr(`${tied} categories are tied for the most spending in `, `${tied} categorías empatan con el mayor gasto en `), q.period.label, tr(', each ', ', cada una '), refs[0]!, '.']
            : [tr('Your biggest spending category in ', 'Tu categoría de mayor gasto en '), q.period.label, tr(' is ', ' es '), { name: top.name }, ': ', refs[0]!, '.'];
          b.lines.unshift([tr('Ranked by spending (', 'Ordenadas por gasto ('), ...totalLine.slice(3, 4), tr(' in all):', ' en total):')]);
        }
      }
      if (rows.length > LIST_LIMIT) b.lines.push([tr(`And ${rows.length - LIST_LIMIT} more.`, `Y ${rows.length - LIST_LIMIT} más.`)]);
      spendingCaveats(b, 0, 0, true);
      b.actions.push({ kind: 'open_transactions', label: tr('See these transactions', 'Ver estos movimientos'), filter: { from: q.period.from, to: countedTo } });
      return b.done(q, ctx);
    }

    case 'monthly_history': {
      const b = new Builder(q.currency);
      const months = monthsEnding(today, q.months);
      const scoped = scopedTransactions(ctx.data, {}, q.currency);
      const series = monthlySeries(scoped, months, today);
      b.headline = [tr(`Spending and income for the last ${q.months} month${q.months === 1 ? '' : 's'} (this month through today).`, `Gastos e ingresos de ${q.months === 1 ? 'el último mes' : `los últimos ${q.months} meses`} (este mes hasta hoy).`)];
      for (const p of series) {
        const label = monthPeriod(Number(p.month.slice(0, 4)), Number(p.month.slice(5, 7))).label;
        const from = `${p.month}-01`;
        const to = minISO(endOfMonth(from), today);
        const r = spendingFor(ctx.data, { from, to, label }, {}, q.currency, today);
        const s = b.fact(tr(`Spending ${label}`, `Gastos ${label}`), p.spendingCents, 'recorded', 'engine.monthlySeries');
        const i = b.fact(tr(`Income ${label}`, `Ingresos ${label}`), p.incomeCents, 'recorded', 'engine.monthlySeries');
        b.reconcile(s, 'spending', r.spendingComponents);
        b.reconcile(i, 'income', r.incomeComponents);
        b.lines.push([label, tr(': spending ', ': gastos '), s, tr(', income ', ', ingresos '), i, '.']);
      }
      spendingCaveats(b, 0, 0, false);
      return b.done(q, ctx);
    }

    case 'compare': {
      const b = new Builder(q.currency);
      const ra = spendingFor(ctx.data, q.a, q.filters, q.currency, today);
      const rb = spendingFor(ctx.data, q.b, q.filters, q.currency, today);
      const pick = (r: typeof ra) => (q.measure === 'income' ? r.incomeCents : r.spendingCents);
      const rule: ComponentRule = q.measure === 'income' ? 'income' : q.filters.categoryId ? { category: q.filters.categoryId } : 'spending';
      const src = q.measure === 'spending' && q.filters.categoryId ? 'engine.spendingByCategory' : 'engine.periodTotals';
      const fa = b.fact(q.a.label, pick(ra), 'recorded', src);
      const fb = b.fact(q.b.label, pick(rb), 'recorded', src);
      b.reconcile(fa, rule, q.measure === 'income' ? ra.incomeComponents : ra.spendingComponents);
      b.reconcile(fb, rule, q.measure === 'income' ? rb.incomeComponents : rb.spendingComponents);
      const diff = pick(ra) - pick(rb);
      const d = b.fact(tr('Difference', 'Diferencia'), Math.abs(diff), 'recorded', 'ask.comparePeriods', diff >= 0 ? { derivedFrom: { op: 'difference', minuend: fa.fact, subtrahend: fb.fact } } : { derivedFrom: { op: 'difference', minuend: fb.fact, subtrahend: fa.fact } });
      const what = describeFilters(q.filters, ctx);
      const noun = q.measure === 'income' ? tr('Income', 'Ingresos') : tr('Spending', 'Gastos');
      b.headline = diff === 0 ? [noun, ...what, tr(' was the same in ', ' fueron iguales en '), q.a.label, tr(' and ', ' y '), q.b.label, ': ', fa, '.']
        : [noun, ...what, tr(' in ', ' en '), q.a.label, ': ', fa, tr('; in ', '; en '), q.b.label, ': ', fb, tr('. That is ', '. Son '), d, diff > 0 ? tr(' more', ' más') : tr(' less', ' menos'), tr(' in ', ' en '), q.a.label, '.'];
      if (ra.countedTo < q.a.to || rb.countedTo < q.b.to) b.caveats.push(tr('A period that hasn’t ended yet is counted through today, so the comparison isn’t of equal lengths.', 'Un periodo que aún no termina se cuenta hasta hoy, así que la comparación no es de periodos iguales.'));
      spendingCaveats(b, ra.pendingCount + rb.pendingCount, ra.plannedAfterToday + rb.plannedAfterToday, !!q.filters.categoryId || !!q.filters.payeeKey);
      return b.done(q, ctx);
    }

    case 'budget': {
      const b = new Builder(base);
      const from = `${q.month}-01`;
      const to = endOfMonth(from);
      const label = monthPeriod(Number(q.month.slice(0, 4)), Number(q.month.slice(5, 7))).label;
      const txs = scopedTransactions(ctx.data, {}, base);
      // Phase 9A (audit M1): Spent is what was recorded through today, as on the Budget screen; planned transactions
      // dated later in the month are a separate figure (never added to Spent, Left or Over)
      const split = budgetSplit(ctx.data.categories, txs, q.month, today);
      const s = split.actual;
      const spentTo = split.actualTo;
      const plannedLine = (cents: number, cat: ID | null) => {
        if (!cents) return;
        const f = b.fact(cat ? tr(`${ctx.data.categories.find((c) => c.id === cat)?.name ?? 'Category'} planned`, `${ctx.data.categories.find((c) => c.id === cat)?.name ?? 'Categoría'} planeado`) : tr('Planned in budgeted categories', 'Planeado en categorías con presupuesto'), cents, 'scheduled', 'engine.spendingByCategory');
        if (cat) b.reconcile(f, { category: cat }, budgetComponents(txs, split.plannedFrom, to, cat));
        b.lines.push([tr('Also planned later in ', 'También planeado más adelante en '), label, ': ', f, tr(', dated after today and not spent yet.', ', con fecha posterior a hoy y aún sin gastar.')]);
      };
      if (q.categoryId) {
        const row = s.rows.find((r) => r.categoryId === q.categoryId);
        const name = ctx.data.categories.find((c) => c.id === q.categoryId)?.name ?? tr('That category', 'Esa categoría');
        if (!row || row.budgetCents === null) {
          const spent = b.fact(tr(`${name} spent`, `${name} gastado`), row?.spentCents ?? 0, 'recorded', 'engine.budgetSummary');
          b.reconcile(spent, { category: q.categoryId }, budgetComponents(txs, from, spentTo, q.categoryId));
          b.headline = [{ name }, tr(' has no budget for ', ' no tiene presupuesto para '), label, tr('. Spent so far: ', '. Gastado hasta ahora: '), spent, '.'];
          plannedLine(split.plannedByCategory.get(q.categoryId) ?? 0, q.categoryId);
        } else {
          const budget = b.fact(tr(`${name} budget`, `Presupuesto de ${name}`), row.budgetCents, 'set_by_you', 'category.budgetCents');
          const spent = b.fact(tr(`${name} spent`, `${name} gastado`), row.spentCents, 'recorded', 'engine.budgetSummary');
          b.reconcile(spent, { category: q.categoryId }, budgetComponents(txs, from, spentTo, q.categoryId));
          const rem = b.fact(row.over ? tr('Over by', 'Excedido por') : tr('Left', 'Restante'), Math.abs(row.remainingCents!), 'recorded', 'engine.budgetSummary', row.over ? { derivedFrom: { op: 'difference', minuend: spent.fact, subtrahend: budget.fact } } : { derivedFrom: { op: 'difference', minuend: budget.fact, subtrahend: spent.fact } });
          b.headline = row.over ? [{ name }, tr(' in ', ' en '), label, tr(': over budget by ', ': excedido por '), rem, tr(' (spent ', ' (gastado '), spent, tr(' of ', ' de '), budget, ').'] : [{ name }, tr(' in ', ' en '), label, ': ', rem, tr(' left (spent ', ' restantes (gastado '), spent, tr(' of ', ' de '), budget, ').'];
          plannedLine(split.plannedByCategory.get(q.categoryId) ?? 0, q.categoryId);
        }
      } else {
        const budgeted = b.fact(tr('Budgeted', 'Presupuestado'), s.budgetedCents, 'set_by_you', 'engine.budgetSummary');
        const spentB = b.fact(tr('Spent in budgeted categories', 'Gastado en categorías con presupuesto'), s.spentBudgetedCents, 'recorded', 'engine.budgetSummary');
        if (s.budgetedCents === 0) b.headline = [tr('No category has a budget for ', 'Ninguna categoría tiene presupuesto para '), label, '.'];
        else {
          const rem = b.fact(s.remainingCents < 0 ? tr('Over by', 'Excedido por') : tr('Left', 'Restante'), Math.abs(s.remainingCents), 'recorded', 'engine.budgetSummary', s.remainingCents < 0 ? { derivedFrom: { op: 'difference', minuend: spentB.fact, subtrahend: budgeted.fact } } : { derivedFrom: { op: 'difference', minuend: budgeted.fact, subtrahend: spentB.fact } });
          b.headline = s.remainingCents < 0 ? [tr('Budgets for ', 'Presupuestos de '), label, tr(': over by ', ': excedido por '), rem, tr(' (spent ', ' (gastado '), spentB, tr(' of ', ' de '), budgeted, ').'] : [tr('Budgets for ', 'Presupuestos de '), label, ': ', rem, tr(' left (spent ', ' restantes (gastado '), spentB, tr(' of ', ' de '), budgeted, ').'];
        }
        if (s.overCount) b.lines.push([tr(`${s.overCount} categor${s.overCount === 1 ? 'y is' : 'ies are'} over budget.`, `${s.overCount === 1 ? '1 categoría se pasó' : `${s.overCount} categorías se pasaron`} del presupuesto.`)]);
        for (const r of s.rows.filter((x) => x.budgetCents !== null).slice(0, LIST_LIMIT)) {
          const sp = b.fact(tr(`${r.name} spent`, `${r.name} gastado`), r.spentCents, 'recorded', 'engine.budgetSummary');
          b.reconcile(sp, { category: r.categoryId }, budgetComponents(txs, from, spentTo, r.categoryId));
          b.lines.push([{ name: r.name }, tr(': spent ', ': gastado '), sp, tr(' of ', ' de '), b.fact(tr(`${r.name} budget`, `Presupuesto de ${r.name}`), r.budgetCents!, 'set_by_you', 'category.budgetCents'), r.over ? tr(' (over)', ' (excedido)') : '', '.']);
        }
        if (s.spentUnbudgetedCents) b.lines.push([tr('Spending without a budget: ', 'Gastos sin presupuesto: '), b.fact(tr('Not budgeted', 'Sin presupuesto'), s.spentUnbudgetedCents, 'recorded', 'engine.budgetSummary'), '.']);
        plannedLine(split.plannedBudgetedCents, null);
      }
      if (ctx.data.accounts.some((a) => a.currency !== base)) b.caveats.push(ASK.budgetScope(base));
      if (to > today) b.caveats.push(ASK.budgetSpentRule);
      b.caveats.push(ASK.splitRule, ASK.transfersExcluded);
      b.actions.push({ kind: 'open_transactions', label: tr('See these transactions', 'Ver estos movimientos'), filter: { from, to, ...(q.categoryId ? { category: q.categoryId } : {}) } });
      return b.done(q, ctx);
    }

    case 'find_transactions': {
      const cats = ctx.data.categories;
      const byId = new Map(ctx.data.transactions.map((t) => [t.id, t]));
      let rows = queryTransactions(ctx.data.transactions, cats, {
        ...(q.period ? { from: q.period.from, to: q.period.to } : {}), ...(q.filters.accountId ? { accountId: q.filters.accountId } : {}),
        ...(q.filters.categoryId ? { categoryId: q.filters.categoryId } : {}), type: q.type, ...(q.text ? { text: q.text } : {}), searchRawDescription: true,
      });
      if (q.filters.payeeKey) rows = rows.filter((t) => payeeKeyOf(t, byId) === q.filters.payeeKey);
      const curOf = (t: Transaction) => ctx.data.accounts.find((a) => a.id === t.accountId)?.currency ?? base;
      const curs = [...new Set(rows.map(curOf))];
      const b = new Builder(curs.length === 1 ? curs[0]! : base);
      const what = describeFilters(q.filters, ctx);
      b.headline = [tr(`${rows.length} transaction${rows.length === 1 ? '' : 's'}`, `${rows.length === 1 ? '1 movimiento' : `${rows.length} movimientos`}`), ...what, q.text ? tr(` matching “${q.text}”`, ` que coinciden con “${q.text}”`) : '', q.period ? tr(` in ${q.period.label}`, ` en ${q.period.label}`) : '', rows.length > LIST_LIMIT ? tr(`; the ${LIST_LIMIT} newest are listed.`, `; se muestran los ${LIST_LIMIT} más recientes.`) : '.'];
      for (const t of rows.slice(0, LIST_LIMIT)) {
        b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || kindLabel(t.kind) }, ' ', b.txFact(t, today, curOf(t), 'data.queryTransactions'), t.status === 'pending' ? tr(' (pending)', ' (pendiente)') : '', t.date > today ? tr(' (planned)', ' (planeado)') : '', ` · ${accountName(ctx, t.accountId)}`]);
      }
      if (curs.length > 1) b.caveats.push(tr('These transactions are in more than one currency; each is shown in its account’s currency and nothing is added up.', 'Estos movimientos están en más de una moneda; cada uno se muestra en la moneda de su cuenta y no se suma nada.'));
      b.actions.push({ kind: 'open_transactions', label: tr('Open in Transactions', 'Abrir en Movimientos'), filter: txFilter(q.filters, q.period, ctx, q.text) });
      return b.done(q, ctx);
    }

    case 'largest': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const rows = scopedTransactions(ctx.data, q.filters, q.currency)
        .filter((t) => t.date >= q.period.from && t.date <= countedTo && t.kind === 'expense' && !t.transferGroupId && t.amountCents < 0 && (!q.filters.categoryId || t.categoryId === q.filters.categoryId || !!t.splits?.some((s) => s.categoryId === q.filters.categoryId)))
        .sort((a, c) => a.amountCents - c.amountCents || (a.date < c.date ? 1 : a.date > c.date ? -1 : a.id < c.id ? -1 : 1))
        .slice(0, q.limit);
      b.headline = rows.length ? [tr(`The ${rows.length} largest purchase${rows.length === 1 ? '' : 's'}`, `${rows.length === 1 ? 'La compra más grande' : `Las ${rows.length} compras más grandes`}`), ...describeFilters(q.filters, ctx), tr(` in ${q.period.label}:`, ` en ${q.period.label}:`)] : [tr('No purchases', 'Sin compras'), ...describeFilters(q.filters, ctx), tr(` in ${q.period.label}.`, ` en ${q.period.label}.`)];
      for (const t of rows) b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || tr('No description', 'Sin descripción') }, ' ', b.txFact(t, today, q.currency, 'ask.largest'), t.status === 'pending' ? tr(' (pending)', ' (pendiente)') : '']);
      b.caveats.push(tr('Purchases only: refunds, income and transfers aren’t listed. Amounts are as recorded, before any refunds.', 'Solo compras: no se muestran reembolsos, ingresos ni transferencias. Los montos son los registrados, antes de reembolsos.'));
      return b.done(q, ctx);
    }

    case 'count_average': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const rows = scopedTransactions(ctx.data, q.filters, q.currency)
        .filter((t) => t.date >= q.period.from && t.date <= countedTo && t.kind === 'expense' && t.amountCents < 0 && (!q.filters.categoryId || t.categoryId === q.filters.categoryId || !!t.splits?.some((s) => s.categoryId === q.filters.categoryId)));
      const what = describeFilters(q.filters, ctx);
      if (!rows.length) b.headline = [tr('No purchases', 'Sin compras'), ...what, tr(` in ${q.period.label}.`, ` en ${q.period.label}.`)];
      else {
        const total = b.fact(tr('Total of these purchases', 'Total de estas compras'), rows.reduce((a, t) => a - t.amountCents, 0), 'recorded', 'ask.count_average');
        b.reconcile(total, 'spending', rows.map((t) => ({ transactionId: t.id, cents: -t.amountCents })));
        const avg = b.fact(tr('Average purchase', 'Compra promedio'), averageCents(b.facts.find((f) => f.id === total.fact)!.cents, rows.length), 'recorded', 'ask.count_average', { derivedFrom: { op: 'average', total: total.fact, count: rows.length } });
        b.headline = [tr(`${rows.length} purchase${rows.length === 1 ? '' : 's'}`, `${rows.length === 1 ? '1 compra' : `${rows.length} compras`}`), ...what, tr(` in ${q.period.label}, averaging `, ` en ${q.period.label}, con un promedio de `), avg, '.'];
        b.lines.push([tr('Together: ', 'En total: '), total, tr(' (before any refunds).', ' (antes de reembolsos).')]);
      }
      b.caveats.push(tr('Purchases only: refunds, income and transfers aren’t counted.', 'Solo compras: no se cuentan reembolsos, ingresos ni transferencias.'));
      b.actions.push({ kind: 'open_transactions', label: tr('See these transactions', 'Ver estos movimientos'), filter: txFilter(q.filters, q.period, ctx) });
      return b.done(q, ctx);
    }

    case 'scheduled': {
      const info = findScheduled(ctx.data, q.recurringId, today)!;
      const acc = ctx.data.accounts.find((a) => a.id === info.item.accountId);
      const b = new Builder(acc?.currency ?? base);
      const it = info.item;
      b.evidence.push({ kind: 'scheduled_item', recurringId: it.id });
      const a = info.amount;
      const amountLine: Line =
        a.kind === 'fixed' ? [tr('Amount: ', 'Monto: '), b.fact(it.name, a.forecastCents, 'scheduled', 'data.recurringAmountView'), tr(' (fixed).', ' (fijo).')]
          : a.kind === 'estimate' ? [tr('Amount varies. The forecast uses ', 'El monto varía. El pronóstico usa '), b.fact(tr(`${it.name} estimate`, `Estimado de ${it.name}`), a.forecastCents, 'estimated', 'data.recurringAmountView'), a.basis === 'history_average' ? tr(' (the average of the last recorded payments); your usual amount is ', ' (el promedio de los últimos pagos registrados); tu monto usual es ') : tr(' (your usual amount; no payments recorded yet)', ' (tu monto usual; aún no hay pagos registrados)'), ...(a.basis === 'history_average' ? [b.fact(tr(`${it.name} usual`, `Monto usual de ${it.name}`), a.typicalCents, 'set_by_you', 'recurring.amount'), '.'] as Line : ['.'])]
            : a.kind === 'unknown' ? [tr('Amount not known: it isn’t counted in Safe to Spend or the forecast.', 'Monto desconocido: no se cuenta en Disponible para gastar ni en el pronóstico.')]
              : [tr('Amount: the card’s full balance on the day, calculated by the forecast.', 'Monto: el saldo total de la tarjeta ese día, calculado por el pronóstico.')];
      b.headline = it.paused ? [{ name: it.name }, tr(' is paused.', ' está en pausa.')] : info.next.length ? [{ name: it.name }, info.next[0]!.status === 'overdue' ? tr(' is past due since ', ' está vencido desde el ') : tr(' is next due on ', ' vence el '), formatWeekdayDate(info.next[0]!.date), '.'] : [{ name: it.name }, tr(' has no upcoming due date.', ' no tiene una próxima fecha de vencimiento.')];
      b.lines.push(amountLine);
      for (const o of info.next.slice(1)) b.lines.push([tr('Then ', 'Luego, '), formatWeekdayDate(o.date), o.status === 'skipped' ? tr(' (skipped)', ' (omitido)') : '', '.']);
      for (const o of info.next) b.evidence.push({ kind: 'occurrence', recurringId: o.recurringId, originalDate: o.originalDate });
      for (const r of info.recent) b.lines.push([tr('Recorded on ', 'Registrado el '), formatShortDate(r.transaction.date), ': ', b.txFact(r.transaction, today, acc?.currency ?? base, 'data.findScheduled'), '.']);
      if (a.kind === 'estimate' || a.kind === 'card_full_balance') b.caveats.push(ASK.estimates);
      b.actions.push({ kind: 'open_planning', label: tr('Open Planning', 'Abrir Planificación') });
      return b.done(q, ctx);
    }

    case 'insights':
      return insightsAnswer(q, ctx, opts.insightStates ?? ctx.data.insightStates);

    case 'what_if':
      return whatIfAnswer(q, ctx);

    case 'subscriptions':
      return subscriptionsAnswer(q, ctx, opts.insightStates ?? ctx.data.insightStates);

    case 'run_out':
      return runOutAnswer(q, ctx, eng);

    case 'card_owed':
      return cardOwedAnswer(q, ctx, eng);

    case 'sts_change':
      return stsChangeAnswer(q, ctx);

    case 'backup': {
      const b = new Builder(null);
      const r = backupDue(ctx.data, ctx.now);
      b.headline = r.due ? [tr('A backup is due. ', 'Toca hacer una copia de seguridad. '), r.reason ?? ''] : [tr('No backup is due right now.', 'Por ahora no hace falta una copia de seguridad.')];
      if (ctx.data.settings.lastBackupAt !== null) b.lines.push([tr(`Last backup: ${formatShortDate(new Date(ctx.data.settings.lastBackupAt).toISOString().slice(0, 10))}.`, `Última copia de seguridad: ${formatShortDate(new Date(ctx.data.settings.lastBackupAt).toISOString().slice(0, 10))}.`)]);
      b.caveats.push(tr('Your data is only on this device; an encrypted backup is the only copy elsewhere.', 'Tus datos solo están en este dispositivo; una copia de seguridad cifrada es la única copia en otro lugar.'));
      b.actions.push({ kind: 'open_backup', label: tr('Open Backup', 'Abrir Copia de seguridad') });
      return b.done(q, ctx);
    }
  }
}

function budgetComponents(txs: readonly Transaction[], from: ISODate, to: ISODate, cat: ID): Component[] {
  const out: Component[] = [];
  for (const t of txs) {
    if (t.date < from || t.date > to || (t.kind !== 'expense' && t.kind !== 'refund')) continue;
    if (t.splits?.length) { if (t.splits.some((s) => s.categoryId === cat)) out.push({ transactionId: t.id, cents: t.splits.filter((s) => s.categoryId === cat).reduce((a, s) => a - s.amountCents, 0) }); }
    else if (t.categoryId === cat) out.push({ transactionId: t.id, cents: -t.amountCents });
  }
  return out;
}

function spendingCaveats(b: Builder, pending: number, planned: number, filtered: boolean) {
  b.caveats.push(ASK.recordedOnly, ASK.transfersExcluded);
  if (filtered) b.caveats.push(ASK.splitRule);
  if (pending) b.caveats.push(ASK.pendingIncluded(pending));
  if (planned) b.caveats.push(ASK.plannedLeftOut(planned));
}

const payeeName = (key: string, ctx: AskContext) => payeesOf(ctx.data.transactions).find((p) => p.key === key)?.name ?? key;

function describeFilters(f: TxFilters, ctx: AskContext): Line {
  const out: Line = [];
  if (f.payeeKey) out.push(tr(' at ', ' en '), { name: payeeName(f.payeeKey, ctx) });
  if (f.categoryId) out.push(tr(' on ', ' en '), { name: ctx.data.categories.find((c) => c.id === f.categoryId)?.name ?? tr('that category', 'esa categoría') });
  if (f.accountId) out.push(tr(' from ', ' desde '), { name: accountName(ctx, f.accountId) });
  return out;
}

/** A transaction with no description is named by its kind, in the app's language. */
function kindLabel(kind: Transaction['kind']): string {
  switch (kind) {
    case 'expense': return tr('Expense', 'Gasto');
    case 'income': return tr('Income', 'Ingreso');
    case 'transfer': return tr('Transfer', 'Transferencia');
    case 'refund': return tr('Refund', 'Reembolso');
    case 'adjustment': return tr('Adjustment', 'Ajuste');
    default: return String(kind);
  }
}

function txFilter(f: TxFilters, period: { from: ISODate; to: ISODate } | undefined, ctx: AskContext, text?: string): Extract<SuggestedAction, { kind: 'open_transactions' }>['filter'] {
  const payee = f.payeeKey ? payeeName(f.payeeKey, ctx) : undefined;
  return { ...(period ? { from: period.from, to: period.to } : {}), ...(payee ? { q: payee } : text ? { q: text } : {}), ...(f.categoryId ? { category: f.categoryId } : {}), ...(f.accountId ? { account: f.accountId } : {}) };
}

/** One day of Planning's daily ledger: a projected balance on an account, or "why is this day low?". */
function dayAnswer(q: Query, date: ISODate, scope: Scope, ctx: AskContext, eng: Engine, mode: 'balance' | 'explain'): AnswerResponse {
  const base = ctx.data.settings.baseCurrency;
  const account = scope.kind === 'account' ? ctx.data.accounts.find((a) => a.id === scope.accountId) : undefined;
  const b = new Builder(account?.currency ?? base);
  const ledger = buildDailyLedger(eng.input, scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scope.accountId });
  const day = ledger.days.find((d) => d.date === date);
  const windowEnd = planningWindowEnd(eng.input);
  if (!day) {
    b.headline = [tr(`${formatWeekdayDate(date)} is outside Planning’s forecast, which runs from today through ${formatShortDate(windowEnd)}.`, `${formatWeekdayDate(date)} está fuera del pronóstico de Planificación, que va de hoy al ${formatShortDate(windowEnd)}.`)];
    return b.done(q, ctx);
  }
  const k = ledger.isCard ? -1 : 1;
  const name: Line = [{ name: account?.name ?? tr('All spendable cash', 'Todo el efectivo disponible') }];
  const end = b.fact(ledger.isCard ? tr('Owed at end of day', 'Adeudado al final del día') : tr('End of day', 'Final del día'), k * day.endCents, 'projected', 'engine.buildDailyLedger', { date });
  b.headline = mode === 'balance'
    ? [...name, ledger.isCard ? tr(': projected to owe ', ': se proyecta que deba ') : tr(': projected ', ': proyectado '), end, tr(' at the end of ', ' al final del '), formatWeekdayDate(date), '.']
    : [...name, tr(' on ', ' el '), formatWeekdayDate(date), tr(': starts at ', ': empieza en '), b.fact(tr('Start of day', 'Inicio del día'), k * day.startCents, 'projected', 'engine.buildDailyLedger', { date }), tr(', ends at ', ', termina en '), end, '.'];
  if (!ledger.isCard && day.lowCents < Math.min(day.startCents, day.endCents)) b.lines.push([tr('Lowest during the day: ', 'Lo más bajo durante el día: '), b.fact(tr('Lowest during the day', 'Lo más bajo durante el día'), day.lowCents, 'projected', 'engine.buildDailyLedger', { date }), '.']);
  for (const e of day.entries.slice(0, LIST_LIMIT)) {
    const basis = LEDGER_BASIS_TO[e.basis];
    b.lines.push([{ name: e.label }, ' ', b.fact(e.label, k * e.deltaCents, basis, 'engine.buildDailyLedger', { date }), basis === 'estimated' ? tr(' (estimated)', ' (estimado)') : '', ` · ${BASIS_LABEL[basis]}`]);
    b.evidence.push(evidenceOfLedgerEntry(e));
  }
  if (!day.entries.length) b.lines.push([tr('Nothing is scheduled that day.', 'No hay nada programado ese día.')]);
  for (const e of day.notCounted) b.lines.push([{ name: e.label }, tr(': listed but not counted.', ': aparece pero no se cuenta.')]);
  if (date === ctx.today) b.caveats.push(tr('Today’s start includes every transaction you’ve recorded through today, pending ones too.', 'El inicio de hoy incluye cada movimiento que registraste hasta hoy, también los pendientes.'));
  if (day.entries.some((e) => e.basis === 'estimated')) b.caveats.push(ASK.estimates);
  b.caveats.push(ASK.projectedRule);
  // the existing explanation for this day must exist (the same one Day details shows)
  if (ledgerDayExplanation(eng.input, ledger, date)) b.evidence.push({ kind: 'explanation', target: { day: date, scope } });
  b.actions.push({ kind: 'open_explain', label: tr('Day details', 'Detalles del día'), target: { day: date, scope } });
  return b.done(q, ctx);
}

function insightsAnswer(q: Extract<Query, { intent: 'insights' }>, ctx: AskContext, states: InsightStates): AnswerResponse {
  const d = ctx.data;
  const base = d.settings.baseCurrency;
  const b = new Builder(base);
  const byId = new Map(d.transactions.map((t) => [t.id, t]));
  const curOf = (t: Transaction) => d.accounts.find((a) => a.id === t.accountId)?.currency ?? base;
  const input = { transactions: d.transactions, accounts: d.accounts, categories: d.categories, recurring: d.recurring, today: ctx.today, baseCurrency: base };
  b.caveats.push(ASK.detected);
  b.actions.push({ kind: 'open_insights', label: tr('Open Insights', 'Abrir Análisis') });
  if (q.kind === 'recurring') {
    const v = buildInsightsView(input, states);
    const cards = [...v.likely, ...v.possible];
    b.headline = v.state === 'insufficient_history' ? [tr('There isn’t enough history yet to find repeated payments.', 'Todavía no hay suficiente historial para encontrar pagos repetidos.')] : cards.length ? [tr(`${cards.length} repeated payment${cards.length === 1 ? '' : 's'} found that aren’t in your schedule.`, `${cards.length === 1 ? 'Se encontró 1 pago repetido que no está' : `Se encontraron ${cards.length} pagos repetidos que no están`} en tu programación.`)] : [tr('No repeated payments found that aren’t already in your schedule.', 'No se encontraron pagos repetidos que no estén ya en tu programación.')];
    for (const c of cards.slice(0, LIST_LIMIT)) {
      const last = c.evidence.find((e) => e.date === c.lastPaidDate) ?? c.evidence[c.evidence.length - 1];
      const t = last ? byId.get(last.transactionId) : undefined;
      const line: Line = [{ name: c.payee }, tr(`: ${c.confidenceLabel}, ${c.frequency}, ${c.count} payments`, `: ${c.confidenceLabel}, ${c.frequency}, ${c.count} pagos`)];
      if (t) line.push(tr('; latest ', '; el más reciente '), b.txFact(t, ctx.today, curOf(t), 'insights.buildInsightsView'), tr(' on ', ' el '), formatShortDate(t.date));
      line.push(c.reviewed ? tr(' (reviewed).', ' (revisado).') : '.');
      b.lines.push(line);
      b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
    }
    if (v.dismissedCount) b.lines.push([tr(`${v.dismissedCount} dismissed finding${v.dismissedCount === 1 ? ' is' : 's are'} hidden.`, `${v.dismissedCount === 1 ? '1 hallazgo descartado está oculto' : `${v.dismissedCount} hallazgos descartados están ocultos`}.`)]);
    return b.done(q, ctx);
  }
  if (q.kind === 'spending') {
    const v = spendingViewCached(input, states); // Phase 9B: reuses the Insights screen's result for the same records
    b.headline = v.state === 'insufficient_history' ? [tr('There isn’t enough history yet to compare spending.', 'Todavía no hay suficiente historial para comparar gastos.')] : v.cards.length ? [tr(`${v.cards.length} change${v.cards.length === 1 ? '' : 's'} in spending found.`, `${v.cards.length === 1 ? 'Se encontró 1 cambio' : `Se encontraron ${v.cards.length} cambios`} en los gastos.`)] : [tr('No meaningful changes in spending found.', 'No se encontraron cambios importantes en los gastos.')];
    for (const c of v.cards.slice(0, LIST_LIMIT)) {
      b.lines.push([{ name: c.title }, `, ${c.periodText}: `, c.direction === 'up' ? tr('up ', 'subió ') : tr('down ', 'bajó '), b.fact(tr(`${c.title} change`, `Cambio en ${c.title}`), Math.abs(c.changeCents), 'detected', 'insights.buildSpendingView', { currency: c.currency }), tr(' compared with the typical month', ' frente al mes típico'), c.pct !== null ? ` (${c.pct}%)` : '', c.reviewed ? tr(' (reviewed).', ' (revisado).') : '.']);
      b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
    }
    if (v.dismissedCount) b.lines.push([tr(`${v.dismissedCount} dismissed finding${v.dismissedCount === 1 ? ' is' : 's are'} hidden.`, `${v.dismissedCount === 1 ? '1 hallazgo descartado está oculto' : `${v.dismissedCount} hallazgos descartados están ocultos`}.`)]);
    return b.done(q, ctx);
  }
  const v = buildUnusualView(input, states);
  const cards = v.cards.filter((c) => (q.kind === 'duplicates' ? c.kind === 'duplicate' : true));
  b.headline = v.state === 'insufficient_history' ? [tr('There isn’t enough history yet to find unusual activity.', 'Todavía no hay suficiente historial para encontrar actividad inusual.')]
    : cards.length ? [tr(`${cards.length} ${q.kind === 'duplicates' ? 'possible duplicate' : 'unusual finding'}${cards.length === 1 ? '' : 's'}.`, `${cards.length} ${q.kind === 'duplicates' ? (cards.length === 1 ? 'posible duplicado' : 'posibles duplicados') : (cards.length === 1 ? 'hallazgo inusual' : 'hallazgos inusuales')}.`)]
      : [q.kind === 'duplicates' ? tr('No possible duplicates found.', 'No se encontraron posibles duplicados.') : tr('Nothing unusual found.', 'No se encontró nada inusual.')];
  for (const c of cards.slice(0, LIST_LIMIT)) {
    const line: Line = [`${c.kindLabel}: `, { name: c.title }, `, ${c.dateText}`];
    const ids = c.kind === 'duplicate' ? c.fingerprint.split('+') : c.transactionId ? [c.transactionId] : []; // a duplicate's fingerprint is its records' ids (Phase 6F)
    for (const id of ids) { const t = byId.get(id); if (t) line.push(' ', b.txFact(t, ctx.today, curOf(t), 'insights.buildUnusualView')); }
    line.push(c.reviewed ? tr(' (reviewed).', ' (revisado).') : '.');
    b.lines.push(line);
    b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
  }
  if (q.kind === 'duplicates') b.caveats.push(tr('A possible duplicate is two records that look alike; it may be two real purchases. Nothing is deleted.', 'Un posible duplicado son dos registros parecidos; pueden ser dos compras reales. No se elimina nada.'));
  return b.done(q, ctx);
}

function whatIfAnswer(q: Extract<Query, { intent: 'what_if' }>, ctx: AskContext): AnswerResponse {
  const base = ctx.data.settings.baseCurrency;
  const b = new Builder(base);
  const r = simulate(ctx.data, ctx.today, ctx.now, q.edits);
  b.caveats.push(ASK.nothingSaved);
  const seed = q.edits[0] as ScenarioEdit;
  b.actions.push({ kind: 'open_what_if', label: tr('Open in What-if', 'Abrir en Simulación'), seed });
  for (const e of q.edits) if (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount') b.evidence.push({ kind: 'occurrence', recurringId: e.recurringId, originalDate: e.originalDate });
  if (!r.ok) {
    b.headline = [tr('This What-if can’t be calculated as asked. Nothing was saved.', 'Esta simulación no se puede calcular como se pidió. No se guardó nada.')];
    for (const i of r.issues) b.lines.push([i.message]);
    return b.done(q, ctx);
  }
  const d = r.diff;
  const stsB = b.fact(tr('Safe to Spend now', 'Disponible para gastar ahora'), d.safeToSpend.cents.before, 'projected', 'data.simulate');
  const stsA = b.fact(tr('Safe to Spend in this What-if', 'Disponible para gastar en esta simulación'), d.safeToSpend.cents.after, 'hypothetical', 'data.simulate');
  b.headline = [tr('What-if: Safe to Spend would be ', 'Simulación: Disponible para gastar sería '), stsA, tr(' instead of ', ' en lugar de '), stsB, tr('. Nothing was saved.', '. No se guardó nada.')];
  b.lines.push([tr('Month-end: ', 'Fin de mes: '), b.fact(tr('Month-end now', 'Fin de mes ahora'), d.monthEnd.before, 'projected', 'data.simulate'), tr(' now, ', ' ahora, '), b.fact(tr('Month-end in this What-if', 'Fin de mes en esta simulación'), d.monthEnd.after, 'hypothetical', 'data.simulate'), tr(' in this What-if.', ' en esta simulación.')]);
  b.lines.push([tr('Lowest point through month-end: ', 'Punto más bajo hasta fin de mes: '), b.fact(tr('Lowest now', 'Más bajo ahora'), d.lowestThroughMonthEnd.before.cents, 'projected', 'data.simulate', { date: d.lowestThroughMonthEnd.before.date }), tr(` (${formatShortDate(d.lowestThroughMonthEnd.before.date)}) now, `, ` (${formatShortDate(d.lowestThroughMonthEnd.before.date)}) ahora, `), b.fact(tr('Lowest in this What-if', 'Más bajo en esta simulación'), d.lowestThroughMonthEnd.after.cents, 'hypothetical', 'data.simulate', { date: d.lowestThroughMonthEnd.after.date }), tr(` (${formatShortDate(d.lowestThroughMonthEnd.after.date)}) in this What-if.`, ` (${formatShortDate(d.lowestThroughMonthEnd.after.date)}) en esta simulación.`)]);
  if (d.warnings.added.length) b.lines.push([tr(`${d.warnings.added.length} new warning${d.warnings.added.length === 1 ? '' : 's'} in this What-if.`, `${d.warnings.added.length === 1 ? '1 aviso nuevo' : `${d.warnings.added.length} avisos nuevos`} en esta simulación.`)]);
  return b.done(q, ctx);
}

/**
 * Phase 8C: subscriptions. Two lists kept apart and never added up:
 *  - scheduled in Planning as a subscription (the item's own kind; a bill is never called a subscription);
 *  - repeated payments found in the records that aren't scheduled (the Insights detector, which already leaves out any
 *    payee linked to, or named like, a scheduled item, so nothing appears twice).
 */
function subscriptionsAnswer(q: Extract<Query, { intent: 'subscriptions' }>, ctx: AskContext, states: InsightStates): AnswerResponse {
  const d = ctx.data;
  const base = d.settings.baseCurrency;
  const b = new Builder(base);
  const today = ctx.today;
  const curOfAcct = (id: ID) => d.accounts.find((a) => a.id === id)?.currency ?? base;
  const subs = d.recurring.filter((r) => r.kind === 'subscription').sort((a, c) => (a.paused === c.paused ? (a.name < c.name ? -1 : 1) : a.paused ? 1 : -1));
  const v = buildInsightsView({ transactions: d.transactions, accounts: d.accounts, recurring: d.recurring, today, baseCurrency: base }, states);
  const found = [...v.likely, ...v.possible];
  const otherBills = d.recurring.filter((r) => r.kind === 'bill' && !r.paused).length;
  const n = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  b.headline = [subs.length ? tr(`${n(subs.length, 'subscription is', 'subscriptions are')} scheduled in Planning`, `${subs.length === 1 ? '1 suscripción programada' : `${subs.length} suscripciones programadas`} en Planificación`) : tr('No subscriptions are scheduled in Planning', 'No hay suscripciones programadas en Planificación'),
    v.state === 'insufficient_history' ? tr('; there isn’t enough history yet to find repeated payments.', '; todavía no hay suficiente historial para encontrar pagos repetidos.') : found.length ? tr(`; ${n(found.length, 'more repeated payment was', 'more repeated payments were')} found in your records that ${found.length === 1 ? 'isn’t' : 'aren’t'} scheduled.`, `; ${found.length === 1 ? 'se encontró 1 pago repetido más' : `se encontraron ${found.length} pagos repetidos más`} en tus registros que ${found.length === 1 ? 'no está programado' : 'no están programados'}.`) : tr('; no other repeated payments were found in your records.', '; no se encontraron otros pagos repetidos en tus registros.')];
  if (subs.length) b.lines.push([tr('Scheduled in Planning (future payments you set up):', 'Programado en Planificación (pagos futuros que configuraste):')]);
  for (const r of subs.slice(0, LIST_LIMIT)) {
    const info = findScheduled(d, r.id, today)!;
    const cur = curOfAcct(r.accountId);
    const a = info.amount;
    const line: Line = [{ name: r.name }, ': '];
    if (a.kind === 'fixed') line.push(b.fact(r.name, -a.forecastCents, 'scheduled', 'data.recurringAmountView', { currency: cur }));
    else if (a.kind === 'estimate') line.push(tr('about ', 'cerca de '), b.fact(tr(`${r.name} estimate`, `Estimado de ${r.name}`), -a.forecastCents, 'estimated', 'data.recurringAmountView', { currency: cur }), tr(' (varies)', ' (varía)'));
    else line.push(tr('amount not known', 'monto desconocido'));
    line.push(`, ${describeSchedule(r.schedule).toLowerCase()}`);
    if (r.paused) line.push(tr(' (paused)', ' (en pausa)'));
    else if (info.next[0]) line.push(info.next[0].status === 'overdue' ? tr(`, past due since ${formatShortDate(info.next[0].date)}`, `, vencido desde el ${formatShortDate(info.next[0].date)}`) : tr(`, next ${formatShortDate(info.next[0].date)}`, `, próximo: ${formatShortDate(info.next[0].date)}`));
    line.push(' · ', { name: accountName(ctx, r.accountId) });
    const last = info.recent[0];
    if (last) line.push(tr('; last recorded payment ', '; último pago registrado '), b.txFact(last.transaction, today, cur, 'data.findScheduled'), tr(` on ${formatShortDate(last.transaction.date)}`, ` el ${formatShortDate(last.transaction.date)}`));
    line.push('.');
    b.lines.push(line);
    b.evidence.push({ kind: 'scheduled_item', recurringId: r.id }, ...info.next.map((o) => ({ kind: 'occurrence' as const, recurringId: o.recurringId, originalDate: o.originalDate })));
  }
  if (found.length) b.lines.push([tr('Found in your records, not scheduled (a pattern of past payments):', 'Encontrado en tus registros, sin programar (un patrón de pagos pasados):')]);
  const byId = new Map(d.transactions.map((t) => [t.id, t]));
  for (const c of found.slice(0, LIST_LIMIT)) {
    const lastEv = c.evidence.find((e) => e.date === c.lastPaidDate) ?? c.evidence[c.evidence.length - 1];
    const t = lastEv ? byId.get(lastEv.transactionId) : undefined;
    const line: Line = [{ name: c.payee }, tr(`: ${c.confidenceLabel}, ${c.frequency}, ${c.count} payments`, `: ${c.confidenceLabel}, ${c.frequency}, ${c.count} pagos`)];
    if (t) line.push(tr('; latest ', '; el más reciente '), b.txFact(t, today, curOfAcct(t.accountId), 'insights.buildInsightsView'), tr(` on ${formatShortDate(t.date)}`, ` el ${formatShortDate(t.date)}`));
    line.push(c.reviewed ? tr(' (reviewed).', ' (revisado).') : '.');
    b.lines.push(line);
    b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
  }
  if (v.alreadyScheduledCount) b.lines.push([tr(`${n(v.alreadyScheduledCount, 'payee in your records is', 'payees in your records are')} already linked to, or named like, a scheduled item, so ${v.alreadyScheduledCount === 1 ? 'it isn’t' : 'they aren’t'} listed again.`, `${v.alreadyScheduledCount === 1 ? '1 beneficiario de tus registros ya está vinculado' : `${v.alreadyScheduledCount} beneficiarios de tus registros ya están vinculados`} a un elemento programado o tiene un nombre parecido, así que no se vuelve a mostrar.`)]);
  if (v.dismissedCount) b.lines.push([tr(`${n(v.dismissedCount, 'dismissed finding is', 'dismissed findings are')} hidden.`, `${v.dismissedCount === 1 ? '1 hallazgo descartado está oculto' : `${v.dismissedCount} hallazgos descartados están ocultos`}.`)]);
  if (otherBills) b.lines.push([tr(`${n(otherBills, 'other scheduled bill', 'other scheduled bills')} (rent, utilities and the like) ${otherBills === 1 ? 'isn’t' : 'aren’t'} listed: ${otherBills === 1 ? 'it isn’t' : 'they aren’t'} marked as subscriptions.`, `${otherBills === 1 ? '1 factura programada más' : `${otherBills} facturas programadas más`} (renta, servicios y similares) no aparecen: no están marcadas como suscripciones.`)]);
  b.caveats.push(SUBSCRIPTIONS.meaning, SUBSCRIPTIONS.noTotal);
  if (found.length) b.caveats.push(ASK.detected);
  if (subs.some((r) => curOfAcct(r.accountId) !== base)) b.caveats.push(ASK.otherCurrency(curOfAcct(subs.find((r) => curOfAcct(r.accountId) !== base)!.accountId)));
  b.actions.push({ kind: 'open_planning', label: tr('Open Planning', 'Abrir Planificación') }, { kind: 'open_insights', label: tr('Open Insights', 'Abrir Análisis') });
  return b.done(q, ctx);
}

/**
 * Phase 8C: "Will I run out of money?" from Planning's forecast (the daily ledger) for the chosen view. Kept apart: an
 * account overdrawn NOW (recorded), a projected shortfall (forecast), and, for all spendable cash, a single account that
 * the forecast takes below zero on its own. No shortfall is never presented as a promise.
 */
function runOutAnswer(q: Extract<Query, { intent: 'run_out' }>, ctx: AskContext, eng: Engine): AnswerResponse {
  const d = ctx.data;
  const base = d.settings.baseCurrency;
  const today = ctx.today;
  const scope = q.scope;
  const account = scope.kind === 'account' ? d.accounts.find((a) => a.id === scope.accountId) : undefined;
  const cur = account?.currency ?? base;
  const b = new Builder(cur);
  const ledger = buildDailyLedger(eng.input, scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scope.accountId });
  const name = account?.name ?? tr('your spendable cash', 'tu efectivo disponible');
  if (ledger.isCard) {
    b.headline = [tr('A card shows what is owed, not money you have, so it can’t run out. Ask “How much do I owe on ', 'Una tarjeta muestra lo que se debe, no dinero que tienes, así que no se puede quedar sin dinero. Pregunta “¿Cuánto debo en '), { name }, tr('?” instead.', '?” en su lugar.')];
    return b.done(q, ctx);
  }
  const v = buildLowPointExplanation(ledger, account?.name ?? tr('All spendable cash', 'Todo el efectivo disponible'));
  // recorded: overdrawn now
  const overdrawn = eng.dashboard.balances.lines.filter((l) => l.type !== 'credit_card' && l.balanceCents < 0 && (scope.kind === 'cash' ? l.countsAsCash : l.accountId === scope.accountId));
  for (const l of overdrawn) b.lines.push([{ name: l.name }, tr(' is overdrawn now: its recorded balance is ', ' está sobregirada ahora: su saldo registrado es '), b.fact(tr(`${l.name} now`, `${l.name} ahora`), l.balanceCents, 'recorded', 'engine.balanceSummary', { date: today }), '.']);
  // forecast: the first day below zero and the lowest point
  const firstBelow = ledger.days.find((x) => x.lowCents < 0);
  const low = v.low;
  if (firstBelow && low) {
    b.headline = [tr('Yes, the forecast shows a shortfall: ', 'Sí, el pronóstico muestra un faltante: '), { name }, tr(' is projected to go below zero on ', ' se proyecta por debajo de cero el '), formatWeekdayDate(firstBelow.date), tr(', reaching ', ', llegando a '), b.fact(tr('Lowest projected balance', 'Saldo proyectado más bajo'), low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), tr(' on ', ' el '), low.dateText, '.'];
    const entries = ledger.days.filter((x) => x.date <= low.date).flatMap((x) => x.entries);
    b.lines.push([tr('What leads there:', 'Qué lleva ahí:')]);
    for (const c of v.contributors.slice(0, LIST_LIMIT)) {
      const e = entries.find((x) => x.eventId === c.key);
      b.lines.push([c.dateText, ': ', { name: c.label }, ' ', b.fact(c.label, c.deltaCents, e ? LEDGER_BASIS_TO[e.basis] : c.estimated ? 'estimated' : 'scheduled', 'engine.buildDailyLedger', { date: c.date }), c.estimated ? tr(' (estimated)', ' (estimado)') : '']);
    }
    b.evidence.push(...entries.map(evidenceOfLedgerEntry), { kind: 'explanation', target: { day: low.date, scope } });
    b.caveats.push(RUN_OUT.projection);
    b.actions.push({ kind: 'open_explain', label: tr('Day details', 'Detalles del día'), target: { day: firstBelow.date, scope } });
  } else {
    const lowRef = low ? b.fact(tr('Lowest projected balance', 'Saldo proyectado más bajo'), low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }) : b.fact(tr('Today', 'Hoy'), v.startCents, 'recorded', 'insights.buildLowPointExplanation');
    b.headline = [tr('The forecast doesn’t show ', 'El pronóstico no muestra que '), { name }, tr(' going below zero through ', ' baje de cero hasta el '), v.throughText, tr('. Lowest projected: ', '. Lo más bajo proyectado: '), lowRef, low ? tr(` on ${low.dateText}.`, ` el ${low.dateText}.`) : tr(' (today’s balance; nothing scheduled takes it lower).', ' (el saldo de hoy; nada programado lo baja más).')];
    if (low) b.evidence.push(...ledger.days.filter((x) => x.date <= low.date).flatMap((x) => x.entries).map(evidenceOfLedgerEntry), { kind: 'explanation', target: { day: low.date, scope } });
    b.caveats.push(RUN_OUT.notGuaranteed);
  }
  // all spendable cash can stay above zero while one account goes below it (money may need to move between accounts)
  if (scope.kind === 'cash') {
    for (const a of d.accounts.filter((x) => !x.archived && x.spendable && x.type !== 'credit_card' && x.currency === base)) {
      const one = buildDailyLedger(eng.input, { kind: 'account', accountId: a.id });
      const below = one.days.find((x) => x.lowCents < 0);
      if (!below || (below.date === today && overdrawn.some((l) => l.accountId === a.id))) continue;
      const lowDay = one.days.reduce((m, x) => (x.lowCents < m.lowCents ? x : m), below);
      b.lines.push([tr('On its own, ', 'Por sí sola, '), { name: a.name }, tr(' is projected to go below zero on ', ' se proyecta por debajo de cero el '), formatShortDate(below.date), tr(' (lowest ', ' (lo más bajo: '), b.fact(tr(`${a.name} lowest`, `${a.name} más bajo`), lowDay.lowCents, 'projected', 'engine.buildDailyLedger', { date: lowDay.date }), tr(` on ${formatShortDate(lowDay.date)}), even if your other accounts cover it.`, ` el ${formatShortDate(lowDay.date)}), aunque tus otras cuentas lo cubran.`)]);
      b.evidence.push({ kind: 'explanation', target: { day: below.date, scope: { kind: 'account', accountId: a.id } } });
    }
  }
  const sts = computeSafeToSpend(eng.input);
  if (scope.kind === 'cash' && sts.shortfallCents > 0) b.lines.push([tr('Safe to Spend shows you short by ', 'Disponible para gastar muestra que te faltan '), b.fact(tr('Safe to Spend short by', 'Faltante en Disponible para gastar'), sts.shortfallCents, 'projected', 'engine.computeSafeToSpend'), tr(` through ${formatShortDate(sts.horizonEnd)} (it also keeps your minimum reserve and what is owed on cards).`, ` hasta el ${formatShortDate(sts.horizonEnd)} (también conserva tu reserva mínima y lo que se debe en tarjetas).`)]);
  if (firstBelow) b.lines.push([tr(`The forecast runs from today through ${v.throughText}.`, `El pronóstico va de hoy al ${v.throughText}.`)]);
  if (scope.kind === 'cash') b.caveats.push(RUN_OUT.combined);
  b.caveats.push(...v.notes, ASK.projectedRule);
  if (overdrawn.length) b.caveats.push(tr('“Overdrawn now” is your recorded balance today, pending transactions included; the rest is a projection.', '“Sobregirada ahora” es tu saldo registrado de hoy, incluidos los movimientos pendientes; lo demás es una proyección.'));
  b.actions.push({ kind: 'open_planning', label: tr('Open Planning', 'Abrir Planificación') });
  return b.done(q, ctx);
}

/** Phase 8C: what is owed on one card: the engine's recorded balance, its posted part and pending items, and the next scheduled payment. */
function cardOwedAnswer(q: Extract<Query, { intent: 'card_owed' }>, ctx: AskContext, eng: Engine): AnswerResponse {
  const d = ctx.data;
  const today = ctx.today;
  const a = d.accounts.find((x) => x.id === q.accountId)!;
  const b = new Builder(a.currency);
  const name = { name: a.name };
  if (a.type !== 'credit_card') {
    b.headline = [name, tr(' isn’t a credit card.', ' no es una tarjeta de crédito.')];
    return b.done(q, ctx);
  }
  const bal = accountBalance(a, d.transactions, today); // a card is negative when money is owed
  const posted = postedBalance(a, d.transactions, today);
  const pend = pendingItems(a, d.transactions, today);
  if (bal < 0) b.headline = [tr('You owe ', 'Debes '), b.fact(tr(`${a.name} owed`, `${a.name} adeudado`), -bal, 'recorded', 'engine.accountBalance', { date: today }), tr(' on ', ' en '), name, '.'];
  else if (bal > 0) b.headline = [name, tr(' is in credit by ', ' tiene a favor '), b.fact(tr(`${a.name} in credit`, `${a.name} a favor`), bal, 'recorded', 'engine.accountBalance', { date: today }), tr(': nothing is owed.', ': no se debe nada.')];
  else b.headline = [tr('Nothing is owed on ', 'No se debe nada en '), name, '.'];
  if (pend.length) {
    b.lines.push([tr('Posted, as your card company shows it: ', 'Procesado, como lo muestra el emisor de tu tarjeta: '), posted <= 0 ? tr('owed ', 'adeudado ') : tr('in credit ', 'a favor '), b.fact(tr(`${a.name} posted`, `${a.name} procesado`), Math.abs(posted), 'recorded', 'engine.postedBalance', { date: today }), '.']);
    b.lines.push([tr(`Pending (included above, not posted yet):`, 'Pendiente (incluido arriba, aún no procesado):')]);
    for (const t of pend.slice(0, LIST_LIMIT)) {
      const kind = t.kind === 'transfer' ? (t.amountCents > 0 ? tr('payment', 'pago') : tr('transfer out', 'transferencia saliente')) : t.kind === 'refund' ? tr('refund', 'reembolso') : t.amountCents < 0 ? tr('purchase', 'compra') : tr('credit', 'abono');
      b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || kind }, tr(` (pending ${kind}) `, ` (${kind} pendiente) `), b.txFact(t, today, a.currency, 'engine.pendingItems')]);
    }
  }
  const payments = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater]
    .filter((u) => u.occurrence && d.recurring.find((r) => r.id === u.occurrence!.recurringId)?.toAccountId === a.id && (u.currency ?? d.settings.baseCurrency) === a.currency)
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  const next = payments[0];
  if (next) {
    const basis = upcomingBasis(next);
    b.lines.push([tr('Next scheduled payment to it: ', 'Próximo pago programado a ella: '), { name: next.label }, ' ', b.fact(tr(`${next.label} (scheduled payment)`, `${next.label} (pago programado)`), Math.abs(next.cents), basis, 'engine.buildDashboard.upcoming', { date: next.date }), basis === 'estimated' ? tr(' (estimated)', ' (estimado)') : '', tr(` on ${formatShortDate(next.date)}.`, ` el ${formatShortDate(next.date)}.`)]);
    b.evidence.push(evidenceOfUpcoming(next));
  }
  b.caveats.push(CARD.notCash, CARD.recorded);
  if (a.currency !== d.settings.baseCurrency) b.caveats.push(ASK.otherCurrency(a.currency));
  if (next && upcomingBasis(next) === 'estimated') b.caveats.push(ASK.estimates);
  b.evidence.push({ kind: 'explanation', target: { day: today, scope: { kind: 'account', accountId: a.id } } });
  b.actions.push({ kind: 'open_explain', label: tr('How this balance is reached', 'Cómo se llega a este saldo'), target: { day: today, scope: { kind: 'account', accountId: a.id } } });
  return b.done(q, ctx);
}

/** "Wed, Nov 18 at 9:14 AM" (the device's local time). */
export function savedAtText(day: ISODate, takenAt: number): string {
  const d = new Date(takenAt);
  const h = d.getHours();
  return tr(`${formatWeekdayDate(day)} at ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`, `${formatWeekdayDate(day)} a las ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'a. m.' : 'p. m.'}`);
}

/**
 * Phase 8E: today's Safe to Spend compared with one Clarity saved earlier (`compareSafeToSpend`). Recorded balances and
 * forecast items are kept apart; each listed change comes from the saved inputs and today's records by id and amount.
 * The parts are said to add up only when the arithmetic proves it; otherwise the rest is shown as not traceable.
 */
function stsChangeAnswer(q: Extract<Query, { intent: 'sts_change' }>, ctx: AskContext): AnswerResponse {
  const d = ctx.data;
  const base = d.settings.baseCurrency;
  const b = new Builder(base);
  const c = compareSafeToSpend(d, ctx.today, q.since);
  if (c.state !== 'ok') { b.headline = [tr('There is no earlier figure to compare with.', 'No hay una cifra anterior con la cual comparar.')]; return b.done(q, ctx); }
  const when = savedAtText(c.before.day, c.before.takenAt);
  const diff = c.differenceCents;
  const now = b.fact(tr('Safe to Spend now', 'Disponible para gastar ahora'), c.now.cents, 'projected', 'engine.computeSafeToSpend', { date: ctx.today });
  if (diff === 0) b.headline = [tr('Safe to Spend is the same as on ', 'Disponible para gastar es igual que el '), when, ': ', now, '.'];
  else {
    const then = b.fact(tr('Safe to Spend then', 'Disponible para gastar entonces'), c.before.cents, 'projected', 'data.stsSnapshot', { date: c.before.day });
    const delta = b.fact(tr('Difference', 'Diferencia'), Math.abs(diff), 'projected', 'ask.compareSnapshots', diff > 0 ? { derivedFrom: { op: 'difference', minuend: now.fact, subtrahend: then.fact } } : { derivedFrom: { op: 'difference', minuend: then.fact, subtrahend: now.fact } });
    b.headline = [tr('Safe to Spend is ', 'Disponible para gastar está '), delta, diff < 0 ? tr(' lower', ' más bajo') : tr(' higher', ' más alto'), tr(' than on ', ' que el '), when, ': ', now, tr(' now, ', ' ahora, '), then, tr(' then.', ' entonces.')];
  }

  const acctName = (id: ID) => d.accounts.find((a) => a.id === id)?.name ?? tr('An account no longer in Clarity', 'Una cuenta que ya no está en Clarity');
  // recorded balances
  const cd = c.cash.differenceCents;
  if (cd !== 0 || c.cash.traced.length) {
    b.lines.push([tr('Recorded balances (actual, pending included): ', 'Saldos registrados (reales, incluidos los pendientes): '), cd === 0 ? tr('no overall change', 'sin cambio general') : cd < 0 ? tr('down ', 'bajó ') : tr('up ', 'subió '), ...(cd === 0 ? [] : [b.fact(tr('Change in recorded balances', 'Cambio en los saldos registrados'), Math.abs(cd), 'recorded', 'engine.balanceSummary')]), '.']);
    for (const a of c.cash.accounts) {
      if (a.before === null && a.now !== null) b.lines.push([{ name: acctName(a.accountId) }, tr(' is now counted as spendable cash: ', ' ahora cuenta como efectivo disponible: '), b.fact(tr(`${acctName(a.accountId)} now counted`, `${acctName(a.accountId)} ahora contado`), a.now, 'recorded', 'engine.balanceSummary'), '.']);
      else if (a.now === null && a.before !== null) b.lines.push([{ name: acctName(a.accountId) }, tr(' is no longer counted as spendable cash (it held ', ' ya no cuenta como efectivo disponible (tenía '), b.fact(tr(`${acctName(a.accountId)} no longer counted`, `${acctName(a.accountId)} ya no contado`), a.before, 'recorded', 'data.stsSnapshot'), ').']);
    }
    for (const t of c.cash.traced.slice(0, LIST_LIMIT)) b.lines.push(tracedLine(b, t, ctx, acctName));
    if (c.cash.traced.length > LIST_LIMIT) b.lines.push([tr(`And ${c.cash.traced.length - LIST_LIMIT} more recorded changes.`, `Y ${c.cash.traced.length - LIST_LIMIT} cambios registrados más.`)]);
    if (c.cash.untracedCents !== 0) b.lines.push([tr('Not traced to a specific record: ', 'Sin rastrear a un registro específico: '), b.fact(tr('Not traced to a record', 'Sin rastrear a un registro'), c.cash.untracedCents, 'recorded', 'ask.compareSnapshots'), tr(' (a change to a record older than 62 days, or to how a balance is counted).', ' (un cambio en un registro de hace más de 62 días, o en cómo se cuenta un saldo).')]);
  }
  // forecast items up to the lowest point
  const counted = c.events.filter((e) => e.lowEffectCents !== 0);
  if (counted.length) b.lines.push([tr('Forecast items up to the lowest point (scheduled or planned, not yet happened):', 'Elementos del pronóstico hasta el punto más bajo (programados o planeados, aún no ocurridos):')]);
  for (const e of counted.slice(0, LIST_LIMIT)) b.lines.push(eventLine(b, e, ctx));
  const later = c.events.length - counted.length;
  if (later) b.lines.push([tr(`${later} other forecast change${later === 1 ? '' : 's'} came after the lowest point, so ${later === 1 ? 'it doesn’t' : 'they don’t'} change Safe to Spend.`, `${later === 1 ? 'Otro cambio del pronóstico ocurrió' : `Otros ${later} cambios del pronóstico ocurrieron`} después del punto más bajo, así que no ${later === 1 ? 'cambia' : 'cambian'} Disponible para gastar.`)]);
  if (c.cardSetAside.before !== c.cardSetAside.now) b.lines.push([tr('Set aside for what you owe on cards: ', 'Apartado para lo que debes en tarjetas: '), b.fact(tr('Card set-aside then', 'Apartado de tarjetas entonces'), c.cardSetAside.before, 'projected', 'data.stsSnapshot'), tr(' then, ', ' entonces, '), b.fact(tr('Card set-aside now', 'Apartado de tarjetas ahora'), c.cardSetAside.now, 'projected', 'engine.computeSafeToSpend'), tr(' now.', ' ahora.')]);
  if (c.reserve.before !== c.reserve.now) b.lines.push([tr('Your minimum reserve: ', 'Tu reserva mínima: '), b.fact(tr('Reserve then', 'Reserva entonces'), c.reserve.before, 'set_by_you', 'data.stsSnapshot'), tr(' then, ', ' entonces, '), b.fact(tr('Reserve now', 'Reserva ahora'), c.reserve.now, 'set_by_you', 'settings.minReserveCents'), tr(' now.', ' ahora.')]);
  if (c.before.horizonEnd !== c.now.horizonEnd) b.lines.push([tr(`The period now runs through ${formatShortDate(c.now.horizonEnd)} (it ran through ${formatShortDate(c.before.horizonEnd)}).`, `El periodo ahora llega hasta el ${formatShortDate(c.now.horizonEnd)} (llegaba hasta el ${formatShortDate(c.before.horizonEnd)}).`)]);
  if (c.before.lowDate !== c.now.lowDate) b.lines.push([tr(`The lowest point is now on ${formatShortDate(c.now.lowDate)} (it was on ${formatShortDate(c.before.lowDate)}).`, `El punto más bajo ahora es el ${formatShortDate(c.now.lowDate)} (era el ${formatShortDate(c.before.lowDate)}).`)]);
  if (diff !== 0) {
    if (c.exact) b.lines.push([tr('These changes add up to the difference.', 'Estos cambios suman la diferencia.')]);
    else b.lines.push([tr('Part of the difference, ', 'Parte de la diferencia, '), b.fact(tr('Not attributed', 'Sin atribuir'), c.unexplainedCents, 'projected', 'ask.compareSnapshots'), tr(', can’t be tied reliably to a single change: it comes from how the lowest point and the amounts set aside are worked out.', ', no se puede atribuir con seguridad a un solo cambio: viene de cómo se calculan el punto más bajo y los montos apartados.')]);
  }
  b.caveats.push(STS_CHANGE.saved, STS_CHANGE.kinds);
  if (counted.some((e) => (e.after ?? e.before)?.basis === 'estimated')) b.caveats.push(ASK.estimates);
  b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' });
  b.actions.push({ kind: 'open_explain', label: tr('Why this number?', '¿Por qué esta cifra?'), target: 'safe_to_spend' });
  return b.done(q, ctx);
}

function tracedLine(b: Builder, t: TracedTx, ctx: AskContext, acctName: (id: ID) => string): Line {
  const tx = ctx.data.transactions.find((x) => x.id === t.id);
  const what = t.change === 'added' ? tr('recorded', 'registrado') : t.change === 'edited' ? tr('changed', 'modificado') : t.change === 'deleted' ? tr('deleted', 'eliminado') : tr('planned before, now recorded', 'antes planeado, ahora registrado');
  const basis: Basis = t.pending ? 'pending' : 'recorded';
  if (tx) b.evidence.push({ kind: 'transaction', id: tx.id });
  return [formatShortDate(t.date), ': ', { name: tx ? tx.merchant || kindLabel(tx.kind) : tr('A deleted transaction', 'Un movimiento eliminado') }, tr(` (${what}${t.pending ? ', pending' : ''}) `, ` (${what}${t.pending ? ', pendiente' : ''}) `), b.fact(tr(`${tx?.merchant || 'Transaction'} ${what}`, `${tx?.merchant || 'Movimiento'} ${what}`), t.cents, basis, 'ask.compareSnapshots', { date: t.date }), ' · ', { name: acctName(t.accountId) }];
}

function eventLine(b: Builder, e: EventChange, ctx: AskContext): Line {
  const d = ctx.data;
  const cur = e.after ?? e.before!;
  const [kind, id, orig] = e.key.split(':') as [string, string, string | undefined];
  let name = tr('A forecast item', 'Un elemento del pronóstico');
  if (kind === 'occ') {
    const item = d.recurring.find((r) => r.id === id);
    if (item) { name = item.name; b.evidence.push({ kind: 'scheduled_item', recurringId: id }); if (orig && scheduleDates(item.schedule, orig, orig).includes(orig)) b.evidence.push({ kind: 'occurrence', recurringId: id, originalDate: orig }); }
    else name = tr('A scheduled item that was deleted', 'Un elemento programado que se eliminó');
  } else if (kind === 'tx') {
    const tx = d.transactions.find((x) => x.id === id);
    if (tx) { name = tx.merchant || tr('Planned transaction', 'Movimiento planeado'); b.evidence.push({ kind: 'transaction', id }); } else name = tr('A planned transaction that was deleted', 'Un movimiento planeado que se eliminó');
  }
  const what = e.change === 'added' ? tr(`added, ${formatShortDate(cur.date)}`, `agregado, ${formatShortDate(cur.date)}`)
    : e.change === 'removed' ? tr(`no longer counted (paid, skipped, deleted or now outside the period), was ${formatShortDate(cur.date)}`, `ya no se cuenta (pagado, omitido, eliminado o ahora fuera del periodo), era el ${formatShortDate(cur.date)}`)
      : e.change === 'moved' ? tr(`moved from ${formatShortDate(e.before!.date)} to ${formatShortDate(e.after!.date)}`, `movido del ${formatShortDate(e.before!.date)} al ${formatShortDate(e.after!.date)}`)
        : tr(`amount changed, ${formatShortDate(cur.date)}`, `monto cambiado, ${formatShortDate(cur.date)}`);
  const basis: Basis = cur.basis === 'estimated' ? 'estimated' : 'scheduled';
  return [{ name }, tr(` (${what}${cur.basis === 'estimated' ? ', estimated' : ''}): `, ` (${what}${cur.basis === 'estimated' ? ', estimado' : ''}): `), b.fact(tr(`${name} effect`, `Efecto de ${name}`), e.lowEffectCents, basis, 'ask.compareSnapshots', { date: cur.date })];
}
