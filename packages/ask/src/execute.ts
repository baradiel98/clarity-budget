import { backupDue, budgetSplit, compareSafeToSpend, engineInput, queryTransactions, simulate, type EventChange, type ScenarioEdit, type TracedTx } from '@clarity/data';
import {
  accountBalance, balanceOnDate, scheduleDates, buildDailyLedger, buildDashboard, canIAfford, computeSafeToSpend, describeSchedule, ledgerDayExplanation, monthlySeries, pendingItems, postedBalance,
  monthsEnding, periodTotals, planningWindowEnd, spendingByCategory, expandOccurrences, nextIncome, INCOME_LOOKAHEAD_DAYS, type IncomeRef, type Dashboard, type EngineInput, type LedgerBasis, type UpcomingItem,
} from '@clarity/engine';
import { buildInsightsView, buildLowPointExplanation, spendingViewCached, buildUnusualView, type InsightStates } from '@clarity/insights';
import { addDays, endOfMonth, formatShortDate, formatWeekdayDate, minISO, type Account, type Cents, type CurrencyCode, type ID, type ISODate, type Transaction } from '@clarity/shared';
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
  txFact(t: Transaction, today: ISODate, currency: CurrencyCode, source: string, label = t.merchant || t.kind): { fact: string } {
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
const accountName = (ctx: AskContext, id: ID) => ctx.data.accounts.find((a) => a.id === id)?.name ?? 'Account';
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
      if (s.shortfallCents > 0) b.headline = ['Safe to Spend: you’re short by ', b.fact('Short by', s.shortfallCents, 'projected', 'engine.computeSafeToSpend'), ' through ', formatShortDate(s.horizonEnd), '.'];
      else b.headline = ['Safe to Spend is ', b.fact('Safe to Spend', s.cents, 'projected', 'engine.computeSafeToSpend'), ' through ', formatShortDate(s.horizonEnd), '.'];
      b.lines.push(['Available cash today: ', b.fact('Available cash today', s.availableCashCents, 'recorded', 'engine.computeSafeToSpend')]);
      b.lines.push(['Lowest projected point: ', b.fact('Lowest projected point', s.lowPoint.cents, 'projected', 'engine.computeSafeToSpend', { date: s.lowPoint.date }), ' on ', formatWeekdayDate(s.lowPoint.date), '.']);
      if (s.reserveCents) b.lines.push(['Minimum reserve you set aside: ', b.fact('Minimum reserve', s.reserveCents, 'set_by_you', 'settings.minReserveCents')]);
      if (s.nextAfterHorizon) b.lines.push(['Next after ', formatShortDate(s.horizonEnd), ': ', { name: s.nextAfterHorizon.label }, ' ', b.fact(s.nextAfterHorizon.label, -s.nextAfterHorizon.cents, s.nextAfterHorizon.estimated ? 'estimated' : 'scheduled', 'engine.computeSafeToSpend', { date: s.nextAfterHorizon.date }), ' on ', formatShortDate(s.nextAfterHorizon.date), ', not included.']);
      b.caveats.push(s.caption);
      if (s.excludedIncome.length) b.caveats.push('Estimated income isn’t counted in Safe to Spend.');
      if (s.unknownAmounts.length) b.caveats.push(`${s.unknownAmounts.length} scheduled item${s.unknownAmounts.length === 1 ? ' has' : 's have'} no amount and ${s.unknownAmounts.length === 1 ? 'isn’t' : 'aren’t'} counted.`);
      b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' }, ...s.lowPoint.obligations.map(evidenceOfEvent), ...s.lowPoint.incomeBefore.map(evidenceOfEvent));
      b.actions.push({ kind: 'open_explain', label: 'Why this number?', target: 'safe_to_spend' });
      return b.done(q, ctx);
    }

    case 'balance_now': {
      const b = new Builder(base);
      const bs = eng.dashboard.balances;
      const lines = q.accountId ? bs.lines.filter((l) => l.accountId === q.accountId) : bs.lines;
      const other = ctx.data.accounts.filter((a) => a.currency !== base && !a.archived && (!q.accountId || a.id === q.accountId));
      if (!q.accountId) {
        b.headline = ['Available cash today: ', b.fact('Available cash', bs.availableCashCents, 'recorded', 'engine.balanceSummary'), '.'];
        if (bs.cardOwedCents) b.lines.push(['Owed on cards: ', b.fact('Owed on cards', bs.cardOwedCents, 'recorded', 'engine.balanceSummary'), '.']);
      }
      for (const l of lines) {
        const owed = l.type === 'credit_card';
        const ref = b.fact(owed ? `${l.name} (owed)` : l.name, owed ? -l.balanceCents : l.balanceCents, 'recorded', 'engine.balanceSummary');
        const line: Line = [{ name: l.name }, owed ? (l.balanceCents > 0 ? ': in credit ' : ': owed ') : ': ', owed && l.balanceCents > 0 ? b.fact(`${l.name} (in credit)`, l.balanceCents, 'recorded', 'engine.balanceSummary') : ref];
        if (l.pendingCents) line.push(', including ', b.fact(`${l.name} pending`, owed ? -l.pendingCents : l.pendingCents, 'pending', 'engine.balanceSummary'), ' pending');
        line.push(l.countsAsCash ? '' : owed ? ' (a card: not cash)' : ' (not counted as spendable cash)', '.');
        if (q.accountId) b.headline = line;
        else b.lines.push(line);
      }
      for (const a of other) {
        const bal = accountBalance(a, ctx.data.transactions, today);
        const line: Line = [{ name: a.name }, ': ', b.fact(a.name, isCard(a) ? -bal : bal, 'recorded', 'engine.accountBalance', { currency: a.currency }), isCard(a) ? ' owed' : '', ` (in ${a.currency}).`];
        if (q.accountId) b.headline = line;
        else b.lines.push(line);
        b.caveats.push(ASK.otherCurrency(a.currency));
      }
      if (q.accountId && !lines.length && !other.length) b.headline = ['That account isn’t listed: it is archived with nothing owed.'];
      b.caveats.push(ASK.balanceIncludesPending);
      b.actions.push({ kind: 'open_explain', label: 'How today’s balance is reached', target: { day: today, scope: q.accountId ? { kind: 'account', accountId: q.accountId } : { kind: 'cash' } } });
      return b.done(q, ctx);
    }

    case 'balance_on': {
      if (q.date < today) {
        const h = balanceHistoryOn(ctx.data, q.date, q.scope, today);
        const cur = q.scope.kind === 'account' ? (ctx.data.accounts.find((a) => a.id === (q.scope as { accountId: ID }).accountId)?.currency ?? base) : base;
        const b = new Builder(cur);
        const day = formatWeekdayDate(q.date);
        for (const l of h.lines) {
          if (l.state === 'ok') b.lines.push([{ name: l.name }, l.type === 'credit_card' ? ': owed ' : ': ', b.fact(l.name, l.type === 'credit_card' ? -l.cents : l.cents, 'recorded', 'engine.accountBalance', { date: q.date, currency: l.currency }), '.']);
          else if (l.state === 'before_opening') b.lines.push([{ name: l.name }, `: not known. Its opening date in Clarity is ${formatShortDate(l.openingDate)}, after that day.`]);
          else b.lines.push([{ name: l.name }, `: not shown. Some transactions before then are kept as history in the balance you confirmed on ${formatShortDate(l.confirmedDate)}, so the recorded figure for that day would be wrong.`]);
        }
        if (h.scope.kind === 'cash') {
          b.headline = h.cashCents !== null
            ? ['Spendable cash at the end of ', day, ': ', b.fact('Spendable cash', h.cashCents, 'recorded', 'engine.cashHistory', { date: q.date }), '.']
            : [`The total for ${day} can’t be given: not every spendable account’s balance is known for that day.`];
        } else b.headline = b.lines[0] ?? ['That account isn’t in Clarity.'];
        b.caveats.push(ASK.historicalRule);
        b.actions.push({ kind: 'open_transactions', label: 'Transactions on that day', filter: { from: q.date, to: q.date, ...(q.scope.kind === 'account' ? { account: q.scope.accountId } : {}) } });
        return b.done(q, ctx);
      }
      if (q.date === today) return execute({ intent: 'balance_now', ...(q.scope.kind === 'account' ? { accountId: q.scope.accountId } : {}) }, ctx, opts);
      if (q.scope.kind === 'cash') {
        const b = new Builder(base);
        const p = balanceOnDate(eng.input, q.date);
        b.headline = ['Projected spendable cash at the end of ', formatWeekdayDate(q.date), ': ', b.fact('Projected balance', p.cents, 'projected', 'engine.balanceOnDate', { date: q.date }), '.'];
        b.caveats.push(ASK.projectedRule);
        b.evidence.push({ kind: 'explanation', target: { day: q.date, scope: { kind: 'cash' } } });
        b.actions.push({ kind: 'open_planning', label: 'See it in Planning', date: q.date });
        return b.done(q, ctx);
      }
      return dayAnswer(q, q.date, q.scope, ctx, eng, 'balance');
    }

    case 'month_end': {
      const b = new Builder(base);
      const me = eng.dashboard.monthEnd;
      b.headline = ['Projected spendable cash at the end of the month (', formatShortDate(me.date), '): ', b.fact('Month-end balance', me.cents, 'projected', 'engine.buildDashboard.monthEnd', { date: me.date }), '.'];
      const items = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater].filter((u) => u.date <= me.date && u.affectsCash);
      b.evidence.push({ kind: 'explanation', target: 'month_end' }, ...items.map(evidenceOfUpcoming));
      b.caveats.push(ASK.projectedRule);
      b.actions.push({ kind: 'open_explain', label: 'Why this number?', target: 'month_end' });
      return b.done(q, ctx);
    }

    case 'lowest_point': {
      const scope = q.scope;
      const account = scope.kind === 'account' ? ctx.data.accounts.find((a) => a.id === scope.accountId) : undefined;
      const b = new Builder(account?.currency ?? base);
      const ledger = buildDailyLedger(eng.input, scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scope.accountId });
      const v = buildLowPointExplanation(ledger, account?.name ?? 'All spendable cash');
      if (v.state === 'card') b.headline = ['A card shows what is owed, not money you have, so it has no lowest balance.'];
      else if (v.state === 'nothing_scheduled' || v.state === 'no_drop') b.headline = ['Nothing scheduled through ', v.throughText, ' takes the balance below today’s ', b.fact('Today', v.startCents, 'recorded', 'insights.buildLowPointExplanation'), '.'];
      else {
        const low = v.low!;
        b.headline = low.shortfall
          ? ['Projected to be ', b.fact('Below zero by', -low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), ' below zero on ', low.dateText, '.']
          : ['Lowest projected balance: ', b.fact('Lowest projected balance', low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), ' on ', low.dateText, '.'];
        const entries = ledger.days.filter((d) => d.date <= low.date).flatMap((d) => d.entries);
        for (const c of v.contributors.slice(0, LIST_LIMIT)) {
          const e = entries.find((x) => x.eventId === c.key);
          b.lines.push([c.dateText, ': ', { name: c.label }, ' ', b.fact(c.label, c.deltaCents, e ? LEDGER_BASIS_TO[e.basis] : c.estimated ? 'estimated' : 'scheduled', 'engine.buildDailyLedger', { date: c.date }), c.estimated ? ' (estimated)' : '']);
        }
        b.evidence.push(...entries.map(evidenceOfLedgerEntry), { kind: 'explanation', target: { day: low.date, scope } });
        b.caveats.push(...v.notes);
        b.actions.push({ kind: 'open_explain', label: 'Day details', target: { day: low.date, scope } });
      }
      const ni = eng.nextIncomeAny;
      if (ni && scope.kind === 'cash') b.lines.push(['Next income: ', { name: ni.name }, ' ', b.fact(ni.name, ni.amountCents, ni.status === 'estimated' ? 'estimated' : 'scheduled', 'engine.nextIncome', { date: ni.date }), ' on ', formatWeekdayDate(ni.date), ni.status === 'estimated' ? ' (estimated)' : '', '.']);
      b.caveats.push('From Planning’s forecast, which counts estimated income (marked Estimated).');
      return b.done(q, ctx);
    }

    case 'next_income': {
      const b = new Builder(base);
      const ni = eng.nextIncomeAny;
      if (!ni) b.headline = [`No income is scheduled in the next ${INCOME_LOOKAHEAD_DAYS} days.`];
      else {
        b.headline = ['Next income: ', { name: ni.name }, ' ', b.fact(ni.name, ni.amountCents, ni.status === 'estimated' ? 'estimated' : 'scheduled', 'engine.nextIncome', { date: ni.date }), ' on ', formatWeekdayDate(ni.date), ni.status === 'estimated' ? ' (estimated)' : '', '.'];
        const u = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater].find((x) => x.isIncome && x.date === ni.date && x.label === ni.name);
        if (u) b.evidence.push(evidenceOfUpcoming(u));
        if (ni.status === 'estimated') b.caveats.push('Estimated income isn’t counted in Safe to Spend.');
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
        ? [`${all.length} ${q.direction === 'in' ? 'income item' : q.direction === 'out' ? 'payment' : 'item'}${all.length === 1 ? '' : 's'} scheduled for ${q.period.label}.`]
        : [`Nothing ${q.direction === 'in' ? 'coming in' : q.direction === 'out' ? 'to pay' : ''} is scheduled for ${q.period.label}.`.replace('  ', ' ')];
      for (const u of all.slice(0, LIST_LIMIT)) {
        const cur = u.currency ?? base;
        const line: Line = [formatShortDate(u.date), ': ', { name: u.label }];
        const unknown = u.status === 'unknown' || (u.cents === 0 && u.occurrence?.amountBasis === 'unknown');
        if (unknown) line.push(', amount not known (not counted)');
        else line.push(' ', b.fact(u.label, u.cents, upcomingBasis(u), 'engine.buildDashboard.upcoming', { date: u.date, currency: cur }), upcomingBasis(u) === 'estimated' ? ' (estimated)' : '');
        if (u.status === 'overdue') line.push(', past due');
        if (!u.affectsCash && !unknown) line.push(', charged to a card');
        b.lines.push(line);
        b.evidence.push(evidenceOfUpcoming(u));
      }
      if (all.length > LIST_LIMIT) b.lines.push([`And ${all.length - LIST_LIMIT} more.`]);
      if (q.period.to > until) b.caveats.push(`Scheduled items are listed through ${formatShortDate(until)}, the end of the Safe to Spend period.`);
      if (all.some((u) => upcomingBasis(u) === 'estimated')) b.caveats.push(ASK.estimates);
      if (all.some((u) => u.currency && u.currency !== base)) b.caveats.push(ASK.otherCurrency(all.find((u) => u.currency && u.currency !== base)!.currency!));
      b.actions.push({ kind: 'open_planning', label: 'Open Planning' });
      return b.done(q, ctx);
    }

    case 'explain_day':
      return dayAnswer(q, q.date, q.scope, ctx, eng, 'explain');

    case 'afford': {
      const b = new Builder(base);
      const r = canIAfford(eng.input, { amountCents: q.amountCents, accountId: q.accountId, date: q.date, label: 'This purchase' });
      const H = formatShortDate(r.before.horizonEnd);
      const amount = b.fact('This purchase', q.amountCents, 'hypothetical', 'ask.query');
      const before = b.fact('Safe to Spend now', r.before.cents, 'projected', 'engine.canIAfford');
      const after = b.fact('Safe to Spend with this purchase', r.after.cents, 'hypothetical', 'engine.canIAfford');
      const acct = { name: accountName(ctx, q.accountId) };
      switch (r.verdict) {
        case 'yes': b.headline = ['Yes, through ', H, ': a purchase of ', amount, ' from ', acct, ' on ', formatShortDate(q.date), ' leaves Safe to Spend at ', after, '.']; break;
        case 'tight': b.headline = ['Tight: a purchase of ', amount, ' on ', formatShortDate(q.date), ' dips into your minimum reserve before ', H, '. Safe to Spend would be ', after, '.']; break;
        case 'no': b.headline = ['Not without coming up short: you would be short by ', b.fact('Short by', r.shortfallCents, 'hypothetical', 'engine.canIAfford'), ' before ', H, '.']; break;
        case 'move_first': b.headline = ['Only if you move ', b.fact('Move first', r.requiredMove!.cents, 'hypothetical', 'engine.canIAfford'), ' into ', { name: accountName(ctx, r.requiredMove!.accountId) }, ' by ', formatShortDate(r.requiredMove!.by), '.']; break;
        case 'unverified': b.headline = ['Clarity can’t check this: ', formatShortDate(q.date), ` is after the forecast ends (${H}).`]; break;
      }
      b.lines.push(['The purchase: ', amount, ' from ', acct, ' on ', formatShortDate(q.date), '.']);
      b.lines.push(['Safe to Spend now: ', before, '; with this purchase: ', after, '.']);
      b.caveats.push(r.before.caption, 'Nothing was saved: this only checks the purchase against your forecast.');
      if (r.before.unknownAmounts.length) b.caveats.push('Scheduled items without an amount aren’t counted.');
      if (r.before.unreliableCards.length) b.caveats.push('Some card balances can’t be included reliably; see Can I afford this? for details.');
      b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' });
      b.actions.push({ kind: 'open_afford', label: 'Open Can I afford this?', prefill: { amountCents: q.amountCents, accountId: q.accountId, date: q.date } });
      return b.done(q, ctx);
    }

    case 'spending': {
      const b = new Builder(q.currency);
      const r = spendingFor(ctx.data, q.period, q.filters, q.currency, today);
      const what = describeFilters(q.filters, ctx);
      const spanText = r.countedTo < q.period.to ? `${q.period.label} (through today)` : q.period.label;
      const showSpend = q.measure !== 'income';
      const showIncome = q.measure !== 'spending' || (!!r.incomeCents && !q.filters.categoryId && !q.filters.payeeKey);
      if (showSpend) {
        const spend = b.fact('Spending', r.spendingCents, 'recorded', q.filters.categoryId ? 'engine.spendingByCategory' : 'engine.periodTotals', { date: r.countedTo });
        b.reconcile(spend, q.filters.categoryId ? { category: q.filters.categoryId } : 'spending', r.spendingComponents);
        b.headline = ['Spending', ...what, ' in ', spanText, ': ', spend, '.'];
      }
      if (showIncome) {
        const income = b.fact('Income', r.incomeCents, 'recorded', 'engine.periodTotals', { date: r.countedTo });
        b.reconcile(income, 'income', r.incomeComponents);
        if (showSpend) b.lines.push(['Income in the same period: ', income, '.']);
        else b.headline = ['Income', ...what, ' in ', spanText, ': ', income, '.'];
      }
      const n = (showSpend ? r.spendingComponents.length : 0) + (showIncome ? r.incomeComponents.length : 0);
      b.lines.push([`${n} transaction${n === 1 ? '' : 's'} counted.`]);
      spendingCaveats(b, r.pendingCount, r.plannedAfterToday, !!q.filters.categoryId || !!q.filters.payeeKey);
      b.actions.push({ kind: 'open_transactions', label: 'See these transactions', filter: txFilter(q.filters, q.period, ctx) });
      return b.done(q, ctx);
    }

    case 'spending_by': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const scoped = scopedTransactions(ctx.data, {}, q.currency).filter((t) => t.date >= q.period.from && t.date <= countedTo);
      const total = periodTotals(scoped, q.period.from, countedTo);
      b.headline = ['Spending in ', q.period.label, ': ', b.fact('Spending', total.spendingCents, 'recorded', 'engine.periodTotals', { date: countedTo }), ', by ', q.by, '.'];
      const rows: { name: string; cents: Cents; rule: ComponentRule; comps: Component[] }[] = [];
      if (q.by === 'category') {
        const m = spendingByCategory(scoped, q.period.from, countedTo);
        for (const [id, cents] of m) {
          const r = spendingFor(ctx.data, q.period, { categoryId: id ?? undefined }, q.currency, today);
          const comps = id === null ? scoped.filter((t) => (t.kind === 'expense' || t.kind === 'refund') && !t.splits?.length && t.categoryId === null).map((t) => ({ transactionId: t.id, cents: -t.amountCents })) : r.spendingComponents;
          rows.push({ name: id === null ? 'No category' : ctx.data.categories.find((c) => c.id === id)?.name ?? 'Category', cents, rule: { category: id }, comps });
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
          rows.push({ name: name || 'No payee', cents: periodTotals(mine, q.period.from, countedTo).spendingCents, rule: 'spending', comps: mine.map((t) => ({ transactionId: t.id, cents: -t.amountCents })) });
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
        if (!top || top.cents <= 0) b.headline = ['No spending by category was recorded in ', q.period.label, '.'];
        else {
          const tied = rows.filter((r) => r.cents === top.cents).length;
          b.headline = tied > 1
            ? [`${tied} categories are tied for the most spending in `, q.period.label, ', each ', refs[0]!, '.']
            : ['Your biggest spending category in ', q.period.label, ' is ', { name: top.name }, ': ', refs[0]!, '.'];
          b.lines.unshift(['Ranked by spending (', ...totalLine.slice(3, 4), ' in all):']);
        }
      }
      if (rows.length > LIST_LIMIT) b.lines.push([`And ${rows.length - LIST_LIMIT} more.`]);
      spendingCaveats(b, 0, 0, true);
      b.actions.push({ kind: 'open_transactions', label: 'See these transactions', filter: { from: q.period.from, to: countedTo } });
      return b.done(q, ctx);
    }

    case 'monthly_history': {
      const b = new Builder(q.currency);
      const months = monthsEnding(today, q.months);
      const scoped = scopedTransactions(ctx.data, {}, q.currency);
      const series = monthlySeries(scoped, months, today);
      b.headline = [`Spending and income for the last ${q.months} month${q.months === 1 ? '' : 's'} (this month through today).`];
      for (const p of series) {
        const label = monthPeriod(Number(p.month.slice(0, 4)), Number(p.month.slice(5, 7))).label;
        const from = `${p.month}-01`;
        const to = minISO(endOfMonth(from), today);
        const r = spendingFor(ctx.data, { from, to, label }, {}, q.currency, today);
        const s = b.fact(`Spending ${label}`, p.spendingCents, 'recorded', 'engine.monthlySeries');
        const i = b.fact(`Income ${label}`, p.incomeCents, 'recorded', 'engine.monthlySeries');
        b.reconcile(s, 'spending', r.spendingComponents);
        b.reconcile(i, 'income', r.incomeComponents);
        b.lines.push([label, ': spending ', s, ', income ', i, '.']);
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
      const d = b.fact('Difference', Math.abs(diff), 'recorded', 'ask.comparePeriods', diff >= 0 ? { derivedFrom: { op: 'difference', minuend: fa.fact, subtrahend: fb.fact } } : { derivedFrom: { op: 'difference', minuend: fb.fact, subtrahend: fa.fact } });
      const what = describeFilters(q.filters, ctx);
      const noun = q.measure === 'income' ? 'Income' : 'Spending';
      b.headline = diff === 0 ? [noun, ...what, ' was the same in ', q.a.label, ' and ', q.b.label, ': ', fa, '.']
        : [noun, ...what, ' in ', q.a.label, ': ', fa, '; in ', q.b.label, ': ', fb, '. That is ', d, diff > 0 ? ' more' : ' less', ' in ', q.a.label, '.'];
      if (ra.countedTo < q.a.to || rb.countedTo < q.b.to) b.caveats.push('A period that hasn’t ended yet is counted through today, so the comparison isn’t of equal lengths.');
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
        const f = b.fact(cat ? `${ctx.data.categories.find((c) => c.id === cat)?.name ?? 'Category'} planned` : 'Planned in budgeted categories', cents, 'scheduled', 'engine.spendingByCategory');
        if (cat) b.reconcile(f, { category: cat }, budgetComponents(txs, split.plannedFrom, to, cat));
        b.lines.push(['Also planned later in ', label, ': ', f, ', dated after today and not spent yet.']);
      };
      if (q.categoryId) {
        const row = s.rows.find((r) => r.categoryId === q.categoryId);
        const name = ctx.data.categories.find((c) => c.id === q.categoryId)?.name ?? 'That category';
        if (!row || row.budgetCents === null) {
          const spent = b.fact(`${name} spent`, row?.spentCents ?? 0, 'recorded', 'engine.budgetSummary');
          b.reconcile(spent, { category: q.categoryId }, budgetComponents(txs, from, spentTo, q.categoryId));
          b.headline = [{ name }, ' has no budget for ', label, '. Spent so far: ', spent, '.'];
          plannedLine(split.plannedByCategory.get(q.categoryId) ?? 0, q.categoryId);
        } else {
          const budget = b.fact(`${name} budget`, row.budgetCents, 'set_by_you', 'category.budgetCents');
          const spent = b.fact(`${name} spent`, row.spentCents, 'recorded', 'engine.budgetSummary');
          b.reconcile(spent, { category: q.categoryId }, budgetComponents(txs, from, spentTo, q.categoryId));
          const rem = b.fact(row.over ? 'Over by' : 'Left', Math.abs(row.remainingCents!), 'recorded', 'engine.budgetSummary', row.over ? { derivedFrom: { op: 'difference', minuend: spent.fact, subtrahend: budget.fact } } : { derivedFrom: { op: 'difference', minuend: budget.fact, subtrahend: spent.fact } });
          b.headline = row.over ? [{ name }, ' in ', label, ': over budget by ', rem, ' (spent ', spent, ' of ', budget, ').'] : [{ name }, ' in ', label, ': ', rem, ' left (spent ', spent, ' of ', budget, ').'];
          plannedLine(split.plannedByCategory.get(q.categoryId) ?? 0, q.categoryId);
        }
      } else {
        const budgeted = b.fact('Budgeted', s.budgetedCents, 'set_by_you', 'engine.budgetSummary');
        const spentB = b.fact('Spent in budgeted categories', s.spentBudgetedCents, 'recorded', 'engine.budgetSummary');
        if (s.budgetedCents === 0) b.headline = ['No category has a budget for ', label, '.'];
        else {
          const rem = b.fact(s.remainingCents < 0 ? 'Over by' : 'Left', Math.abs(s.remainingCents), 'recorded', 'engine.budgetSummary', s.remainingCents < 0 ? { derivedFrom: { op: 'difference', minuend: spentB.fact, subtrahend: budgeted.fact } } : { derivedFrom: { op: 'difference', minuend: budgeted.fact, subtrahend: spentB.fact } });
          b.headline = s.remainingCents < 0 ? ['Budgets for ', label, ': over by ', rem, ' (spent ', spentB, ' of ', budgeted, ').'] : ['Budgets for ', label, ': ', rem, ' left (spent ', spentB, ' of ', budgeted, ').'];
        }
        if (s.overCount) b.lines.push([`${s.overCount} categor${s.overCount === 1 ? 'y is' : 'ies are'} over budget.`]);
        for (const r of s.rows.filter((x) => x.budgetCents !== null).slice(0, LIST_LIMIT)) {
          const sp = b.fact(`${r.name} spent`, r.spentCents, 'recorded', 'engine.budgetSummary');
          b.reconcile(sp, { category: r.categoryId }, budgetComponents(txs, from, spentTo, r.categoryId));
          b.lines.push([{ name: r.name }, ': spent ', sp, ' of ', b.fact(`${r.name} budget`, r.budgetCents!, 'set_by_you', 'category.budgetCents'), r.over ? ' (over)' : '', '.']);
        }
        if (s.spentUnbudgetedCents) b.lines.push(['Spending without a budget: ', b.fact('Not budgeted', s.spentUnbudgetedCents, 'recorded', 'engine.budgetSummary'), '.']);
        plannedLine(split.plannedBudgetedCents, null);
      }
      if (ctx.data.accounts.some((a) => a.currency !== base)) b.caveats.push(ASK.budgetScope(base));
      if (to > today) b.caveats.push(ASK.budgetSpentRule);
      b.caveats.push(ASK.splitRule, ASK.transfersExcluded);
      b.actions.push({ kind: 'open_transactions', label: 'See these transactions', filter: { from, to, ...(q.categoryId ? { category: q.categoryId } : {}) } });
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
      b.headline = [`${rows.length} transaction${rows.length === 1 ? '' : 's'}`, ...what, q.text ? ` matching “${q.text}”` : '', q.period ? ` in ${q.period.label}` : '', rows.length > LIST_LIMIT ? `; the ${LIST_LIMIT} newest are listed.` : '.'];
      for (const t of rows.slice(0, LIST_LIMIT)) {
        b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || t.kind }, ' ', b.txFact(t, today, curOf(t), 'data.queryTransactions'), t.status === 'pending' ? ' (pending)' : '', t.date > today ? ' (planned)' : '', ` · ${accountName(ctx, t.accountId)}`]);
      }
      if (curs.length > 1) b.caveats.push('These transactions are in more than one currency; each is shown in its account’s currency and nothing is added up.');
      b.actions.push({ kind: 'open_transactions', label: 'Open in Transactions', filter: txFilter(q.filters, q.period, ctx, q.text) });
      return b.done(q, ctx);
    }

    case 'largest': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const rows = scopedTransactions(ctx.data, q.filters, q.currency)
        .filter((t) => t.date >= q.period.from && t.date <= countedTo && t.kind === 'expense' && !t.transferGroupId && t.amountCents < 0 && (!q.filters.categoryId || t.categoryId === q.filters.categoryId || !!t.splits?.some((s) => s.categoryId === q.filters.categoryId)))
        .sort((a, c) => a.amountCents - c.amountCents || (a.date < c.date ? 1 : a.date > c.date ? -1 : a.id < c.id ? -1 : 1))
        .slice(0, q.limit);
      b.headline = rows.length ? [`The ${rows.length} largest purchase${rows.length === 1 ? '' : 's'}`, ...describeFilters(q.filters, ctx), ` in ${q.period.label}:`] : ['No purchases', ...describeFilters(q.filters, ctx), ` in ${q.period.label}.`];
      for (const t of rows) b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || 'No description' }, ' ', b.txFact(t, today, q.currency, 'ask.largest'), t.status === 'pending' ? ' (pending)' : '']);
      b.caveats.push('Purchases only: refunds, income and transfers aren’t listed. Amounts are as recorded, before any refunds.');
      return b.done(q, ctx);
    }

    case 'count_average': {
      const b = new Builder(q.currency);
      const countedTo = minISO(q.period.to, today);
      const rows = scopedTransactions(ctx.data, q.filters, q.currency)
        .filter((t) => t.date >= q.period.from && t.date <= countedTo && t.kind === 'expense' && t.amountCents < 0 && (!q.filters.categoryId || t.categoryId === q.filters.categoryId || !!t.splits?.some((s) => s.categoryId === q.filters.categoryId)));
      const what = describeFilters(q.filters, ctx);
      if (!rows.length) b.headline = ['No purchases', ...what, ` in ${q.period.label}.`];
      else {
        const total = b.fact('Total of these purchases', rows.reduce((a, t) => a - t.amountCents, 0), 'recorded', 'ask.count_average');
        b.reconcile(total, 'spending', rows.map((t) => ({ transactionId: t.id, cents: -t.amountCents })));
        const avg = b.fact('Average purchase', averageCents(b.facts.find((f) => f.id === total.fact)!.cents, rows.length), 'recorded', 'ask.count_average', { derivedFrom: { op: 'average', total: total.fact, count: rows.length } });
        b.headline = [`${rows.length} purchase${rows.length === 1 ? '' : 's'}`, ...what, ` in ${q.period.label}, averaging `, avg, '.'];
        b.lines.push(['Together: ', total, ' (before any refunds).']);
      }
      b.caveats.push('Purchases only: refunds, income and transfers aren’t counted.');
      b.actions.push({ kind: 'open_transactions', label: 'See these transactions', filter: txFilter(q.filters, q.period, ctx) });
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
        a.kind === 'fixed' ? ['Amount: ', b.fact(it.name, a.forecastCents, 'scheduled', 'data.recurringAmountView'), ' (fixed).']
          : a.kind === 'estimate' ? ['Amount varies. The forecast uses ', b.fact(`${it.name} estimate`, a.forecastCents, 'estimated', 'data.recurringAmountView'), a.basis === 'history_average' ? ' (the average of the last recorded payments); your usual amount is ' : ' (your usual amount; no payments recorded yet)', ...(a.basis === 'history_average' ? [b.fact(`${it.name} usual`, a.typicalCents, 'set_by_you', 'recurring.amount'), '.'] as Line : ['.'])]
            : a.kind === 'unknown' ? ['Amount not known: it isn’t counted in Safe to Spend or the forecast.']
              : ['Amount: the card’s full balance on the day, calculated by the forecast.'];
      b.headline = it.paused ? [{ name: it.name }, ' is paused.'] : info.next.length ? [{ name: it.name }, info.next[0]!.status === 'overdue' ? ' is past due since ' : ' is next due on ', formatWeekdayDate(info.next[0]!.date), '.'] : [{ name: it.name }, ' has no upcoming due date.'];
      b.lines.push(amountLine);
      for (const o of info.next.slice(1)) b.lines.push(['Then ', formatWeekdayDate(o.date), o.status === 'skipped' ? ' (skipped)' : '', '.']);
      for (const o of info.next) b.evidence.push({ kind: 'occurrence', recurringId: o.recurringId, originalDate: o.originalDate });
      for (const r of info.recent) b.lines.push(['Recorded on ', formatShortDate(r.transaction.date), ': ', b.txFact(r.transaction, today, acc?.currency ?? base, 'data.findScheduled'), '.']);
      if (a.kind === 'estimate' || a.kind === 'card_full_balance') b.caveats.push(ASK.estimates);
      b.actions.push({ kind: 'open_planning', label: 'Open Planning' });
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
      b.headline = r.due ? ['A backup is due. ', r.reason ?? ''] : ['No backup is due right now.'];
      if (ctx.data.settings.lastBackupAt !== null) b.lines.push([`Last backup: ${formatShortDate(new Date(ctx.data.settings.lastBackupAt).toISOString().slice(0, 10))}.`]);
      b.caveats.push('Your data is only on this device; an encrypted backup is the only copy elsewhere.');
      b.actions.push({ kind: 'open_backup', label: 'Open Backup' });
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
  if (f.payeeKey) out.push(' at ', { name: payeeName(f.payeeKey, ctx) });
  if (f.categoryId) out.push(' on ', { name: ctx.data.categories.find((c) => c.id === f.categoryId)?.name ?? 'that category' });
  if (f.accountId) out.push(' from ', { name: accountName(ctx, f.accountId) });
  return out;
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
    b.headline = [`${formatWeekdayDate(date)} is outside Planning’s forecast, which runs from today through ${formatShortDate(windowEnd)}.`];
    return b.done(q, ctx);
  }
  const k = ledger.isCard ? -1 : 1;
  const name: Line = [{ name: account?.name ?? 'All spendable cash' }];
  const end = b.fact(ledger.isCard ? 'Owed at end of day' : 'End of day', k * day.endCents, 'projected', 'engine.buildDailyLedger', { date });
  b.headline = mode === 'balance'
    ? [...name, ledger.isCard ? ': projected to owe ' : ': projected ', end, ' at the end of ', formatWeekdayDate(date), '.']
    : [...name, ' on ', formatWeekdayDate(date), ': starts at ', b.fact('Start of day', k * day.startCents, 'projected', 'engine.buildDailyLedger', { date }), ', ends at ', end, '.'];
  if (!ledger.isCard && day.lowCents < Math.min(day.startCents, day.endCents)) b.lines.push(['Lowest during the day: ', b.fact('Lowest during the day', day.lowCents, 'projected', 'engine.buildDailyLedger', { date }), '.']);
  for (const e of day.entries.slice(0, LIST_LIMIT)) {
    const basis = LEDGER_BASIS_TO[e.basis];
    b.lines.push([{ name: e.label }, ' ', b.fact(e.label, k * e.deltaCents, basis, 'engine.buildDailyLedger', { date }), basis === 'estimated' ? ' (estimated)' : '', ` · ${BASIS_LABEL[basis]}`]);
    b.evidence.push(evidenceOfLedgerEntry(e));
  }
  if (!day.entries.length) b.lines.push(['Nothing is scheduled that day.']);
  for (const e of day.notCounted) b.lines.push([{ name: e.label }, ': listed but not counted.']);
  if (date === ctx.today) b.caveats.push('Today’s start includes every transaction you’ve recorded through today, pending ones too.');
  if (day.entries.some((e) => e.basis === 'estimated')) b.caveats.push(ASK.estimates);
  b.caveats.push(ASK.projectedRule);
  // the existing explanation for this day must exist (the same one Day details shows)
  if (ledgerDayExplanation(eng.input, ledger, date)) b.evidence.push({ kind: 'explanation', target: { day: date, scope } });
  b.actions.push({ kind: 'open_explain', label: 'Day details', target: { day: date, scope } });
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
  b.actions.push({ kind: 'open_insights', label: 'Open Insights' });
  if (q.kind === 'recurring') {
    const v = buildInsightsView(input, states);
    const cards = [...v.likely, ...v.possible];
    b.headline = v.state === 'insufficient_history' ? ['There isn’t enough history yet to find repeated payments.'] : cards.length ? [`${cards.length} repeated payment${cards.length === 1 ? '' : 's'} found that aren’t in your schedule.`] : ['No repeated payments found that aren’t already in your schedule.'];
    for (const c of cards.slice(0, LIST_LIMIT)) {
      const last = c.evidence.find((e) => e.date === c.lastPaidDate) ?? c.evidence[c.evidence.length - 1];
      const t = last ? byId.get(last.transactionId) : undefined;
      const line: Line = [{ name: c.payee }, `: ${c.confidenceLabel}, ${c.frequency}, ${c.count} payments`];
      if (t) line.push('; latest ', b.txFact(t, ctx.today, curOf(t), 'insights.buildInsightsView'), ' on ', formatShortDate(t.date));
      line.push(c.reviewed ? ' (reviewed).' : '.');
      b.lines.push(line);
      b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
    }
    if (v.dismissedCount) b.lines.push([`${v.dismissedCount} dismissed finding${v.dismissedCount === 1 ? ' is' : 's are'} hidden.`]);
    return b.done(q, ctx);
  }
  if (q.kind === 'spending') {
    const v = spendingViewCached(input, states); // Phase 9B: reuses the Insights screen's result for the same records
    b.headline = v.state === 'insufficient_history' ? ['There isn’t enough history yet to compare spending.'] : v.cards.length ? [`${v.cards.length} change${v.cards.length === 1 ? '' : 's'} in spending found.`] : ['No meaningful changes in spending found.'];
    for (const c of v.cards.slice(0, LIST_LIMIT)) {
      b.lines.push([{ name: c.title }, `, ${c.periodText}: `, c.direction === 'up' ? 'up ' : 'down ', b.fact(`${c.title} change`, Math.abs(c.changeCents), 'detected', 'insights.buildSpendingView', { currency: c.currency }), ' compared with the typical month', c.pct !== null ? ` (${c.pct}%)` : '', c.reviewed ? ' (reviewed).' : '.']);
      b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
    }
    if (v.dismissedCount) b.lines.push([`${v.dismissedCount} dismissed finding${v.dismissedCount === 1 ? ' is' : 's are'} hidden.`]);
    return b.done(q, ctx);
  }
  const v = buildUnusualView(input, states);
  const cards = v.cards.filter((c) => (q.kind === 'duplicates' ? c.kind === 'duplicate' : true));
  b.headline = v.state === 'insufficient_history' ? ['There isn’t enough history yet to find unusual activity.']
    : cards.length ? [`${cards.length} ${q.kind === 'duplicates' ? 'possible duplicate' : 'unusual finding'}${cards.length === 1 ? '' : 's'}.`]
      : [q.kind === 'duplicates' ? 'No possible duplicates found.' : 'Nothing unusual found.'];
  for (const c of cards.slice(0, LIST_LIMIT)) {
    const line: Line = [`${c.kindLabel}: `, { name: c.title }, `, ${c.dateText}`];
    const ids = c.kind === 'duplicate' ? c.fingerprint.split('+') : c.transactionId ? [c.transactionId] : []; // a duplicate's fingerprint is its records' ids (Phase 6F)
    for (const id of ids) { const t = byId.get(id); if (t) line.push(' ', b.txFact(t, ctx.today, curOf(t), 'insights.buildUnusualView')); }
    line.push(c.reviewed ? ' (reviewed).' : '.');
    b.lines.push(line);
    b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
  }
  if (q.kind === 'duplicates') b.caveats.push('A possible duplicate is two records that look alike; it may be two real purchases. Nothing is deleted.');
  return b.done(q, ctx);
}

function whatIfAnswer(q: Extract<Query, { intent: 'what_if' }>, ctx: AskContext): AnswerResponse {
  const base = ctx.data.settings.baseCurrency;
  const b = new Builder(base);
  const r = simulate(ctx.data, ctx.today, ctx.now, q.edits);
  b.caveats.push(ASK.nothingSaved);
  const seed = q.edits[0] as ScenarioEdit;
  b.actions.push({ kind: 'open_what_if', label: 'Open in What-if', seed });
  for (const e of q.edits) if (e.kind === 'skip' || e.kind === 'move' || e.kind === 'setAmount') b.evidence.push({ kind: 'occurrence', recurringId: e.recurringId, originalDate: e.originalDate });
  if (!r.ok) {
    b.headline = ['This What-if can’t be calculated as asked. Nothing was saved.'];
    for (const i of r.issues) b.lines.push([i.message]);
    return b.done(q, ctx);
  }
  const d = r.diff;
  const stsB = b.fact('Safe to Spend now', d.safeToSpend.cents.before, 'projected', 'data.simulate');
  const stsA = b.fact('Safe to Spend in this What-if', d.safeToSpend.cents.after, 'hypothetical', 'data.simulate');
  b.headline = ['What-if: Safe to Spend would be ', stsA, ' instead of ', stsB, '. Nothing was saved.'];
  b.lines.push(['Month-end: ', b.fact('Month-end now', d.monthEnd.before, 'projected', 'data.simulate'), ' now, ', b.fact('Month-end in this What-if', d.monthEnd.after, 'hypothetical', 'data.simulate'), ' in this What-if.']);
  b.lines.push(['Lowest point through month-end: ', b.fact('Lowest now', d.lowestThroughMonthEnd.before.cents, 'projected', 'data.simulate', { date: d.lowestThroughMonthEnd.before.date }), ` (${formatShortDate(d.lowestThroughMonthEnd.before.date)}) now, `, b.fact('Lowest in this What-if', d.lowestThroughMonthEnd.after.cents, 'hypothetical', 'data.simulate', { date: d.lowestThroughMonthEnd.after.date }), ` (${formatShortDate(d.lowestThroughMonthEnd.after.date)}) in this What-if.`]);
  if (d.warnings.added.length) b.lines.push([`${d.warnings.added.length} new warning${d.warnings.added.length === 1 ? '' : 's'} in this What-if.`]);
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
  b.headline = [subs.length ? `${n(subs.length, 'subscription is', 'subscriptions are')} scheduled in Planning` : 'No subscriptions are scheduled in Planning',
    v.state === 'insufficient_history' ? '; there isn’t enough history yet to find repeated payments.' : found.length ? `; ${n(found.length, 'more repeated payment was', 'more repeated payments were')} found in your records that ${found.length === 1 ? 'isn’t' : 'aren’t'} scheduled.` : '; no other repeated payments were found in your records.'];
  if (subs.length) b.lines.push(['Scheduled in Planning (future payments you set up):']);
  for (const r of subs.slice(0, LIST_LIMIT)) {
    const info = findScheduled(d, r.id, today)!;
    const cur = curOfAcct(r.accountId);
    const a = info.amount;
    const line: Line = [{ name: r.name }, ': '];
    if (a.kind === 'fixed') line.push(b.fact(r.name, -a.forecastCents, 'scheduled', 'data.recurringAmountView', { currency: cur }));
    else if (a.kind === 'estimate') line.push('about ', b.fact(`${r.name} estimate`, -a.forecastCents, 'estimated', 'data.recurringAmountView', { currency: cur }), ' (varies)');
    else line.push('amount not known');
    line.push(`, ${describeSchedule(r.schedule).toLowerCase()}`);
    if (r.paused) line.push(' (paused)');
    else if (info.next[0]) line.push(info.next[0].status === 'overdue' ? `, past due since ${formatShortDate(info.next[0].date)}` : `, next ${formatShortDate(info.next[0].date)}`);
    line.push(' · ', { name: accountName(ctx, r.accountId) });
    const last = info.recent[0];
    if (last) line.push('; last recorded payment ', b.txFact(last.transaction, today, cur, 'data.findScheduled'), ` on ${formatShortDate(last.transaction.date)}`);
    line.push('.');
    b.lines.push(line);
    b.evidence.push({ kind: 'scheduled_item', recurringId: r.id }, ...info.next.map((o) => ({ kind: 'occurrence' as const, recurringId: o.recurringId, originalDate: o.originalDate })));
  }
  if (found.length) b.lines.push(['Found in your records, not scheduled (a pattern of past payments):']);
  const byId = new Map(d.transactions.map((t) => [t.id, t]));
  for (const c of found.slice(0, LIST_LIMIT)) {
    const lastEv = c.evidence.find((e) => e.date === c.lastPaidDate) ?? c.evidence[c.evidence.length - 1];
    const t = lastEv ? byId.get(lastEv.transactionId) : undefined;
    const line: Line = [{ name: c.payee }, `: ${c.confidenceLabel}, ${c.frequency}, ${c.count} payments`];
    if (t) line.push('; latest ', b.txFact(t, today, curOfAcct(t.accountId), 'insights.buildInsightsView'), ` on ${formatShortDate(t.date)}`);
    line.push(c.reviewed ? ' (reviewed).' : '.');
    b.lines.push(line);
    b.evidence.push({ kind: 'insight', key: c.key }, ...c.evidence.map((e) => ({ kind: 'transaction' as const, id: e.transactionId })));
  }
  if (v.alreadyScheduledCount) b.lines.push([`${n(v.alreadyScheduledCount, 'payee in your records is', 'payees in your records are')} already linked to, or named like, a scheduled item, so ${v.alreadyScheduledCount === 1 ? 'it isn’t' : 'they aren’t'} listed again.`]);
  if (v.dismissedCount) b.lines.push([`${n(v.dismissedCount, 'dismissed finding is', 'dismissed findings are')} hidden.`]);
  if (otherBills) b.lines.push([`${n(otherBills, 'other scheduled bill', 'other scheduled bills')} (rent, utilities and the like) ${otherBills === 1 ? 'isn’t' : 'aren’t'} listed: ${otherBills === 1 ? 'it isn’t' : 'they aren’t'} marked as subscriptions.`]);
  b.caveats.push(SUBSCRIPTIONS.meaning, SUBSCRIPTIONS.noTotal);
  if (found.length) b.caveats.push(ASK.detected);
  if (subs.some((r) => curOfAcct(r.accountId) !== base)) b.caveats.push(ASK.otherCurrency(curOfAcct(subs.find((r) => curOfAcct(r.accountId) !== base)!.accountId)));
  b.actions.push({ kind: 'open_planning', label: 'Open Planning' }, { kind: 'open_insights', label: 'Open Insights' });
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
  const name = account?.name ?? 'your spendable cash';
  if (ledger.isCard) {
    b.headline = ['A card shows what is owed, not money you have, so it can’t run out. Ask “How much do I owe on ', { name }, '?” instead.'];
    return b.done(q, ctx);
  }
  const v = buildLowPointExplanation(ledger, account?.name ?? 'All spendable cash');
  // recorded: overdrawn now
  const overdrawn = eng.dashboard.balances.lines.filter((l) => l.type !== 'credit_card' && l.balanceCents < 0 && (scope.kind === 'cash' ? l.countsAsCash : l.accountId === scope.accountId));
  for (const l of overdrawn) b.lines.push([{ name: l.name }, ' is overdrawn now: its recorded balance is ', b.fact(`${l.name} now`, l.balanceCents, 'recorded', 'engine.balanceSummary', { date: today }), '.']);
  // forecast: the first day below zero and the lowest point
  const firstBelow = ledger.days.find((x) => x.lowCents < 0);
  const low = v.low;
  if (firstBelow && low) {
    b.headline = ['Yes, the forecast shows a shortfall: ', { name }, ' is projected to go below zero on ', formatWeekdayDate(firstBelow.date), ', reaching ', b.fact('Lowest projected balance', low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }), ' on ', low.dateText, '.'];
    const entries = ledger.days.filter((x) => x.date <= low.date).flatMap((x) => x.entries);
    b.lines.push(['What leads there:']);
    for (const c of v.contributors.slice(0, LIST_LIMIT)) {
      const e = entries.find((x) => x.eventId === c.key);
      b.lines.push([c.dateText, ': ', { name: c.label }, ' ', b.fact(c.label, c.deltaCents, e ? LEDGER_BASIS_TO[e.basis] : c.estimated ? 'estimated' : 'scheduled', 'engine.buildDailyLedger', { date: c.date }), c.estimated ? ' (estimated)' : '']);
    }
    b.evidence.push(...entries.map(evidenceOfLedgerEntry), { kind: 'explanation', target: { day: low.date, scope } });
    b.caveats.push(RUN_OUT.projection);
    b.actions.push({ kind: 'open_explain', label: 'Day details', target: { day: firstBelow.date, scope } });
  } else {
    const lowRef = low ? b.fact('Lowest projected balance', low.cents, 'projected', 'insights.buildLowPointExplanation', { date: low.date }) : b.fact('Today', v.startCents, 'recorded', 'insights.buildLowPointExplanation');
    b.headline = ['The forecast doesn’t show ', { name }, ' going below zero through ', v.throughText, '. Lowest projected: ', lowRef, low ? ` on ${low.dateText}.` : ' (today’s balance; nothing scheduled takes it lower).'];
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
      b.lines.push(['On its own, ', { name: a.name }, ' is projected to go below zero on ', formatShortDate(below.date), ' (lowest ', b.fact(`${a.name} lowest`, lowDay.lowCents, 'projected', 'engine.buildDailyLedger', { date: lowDay.date }), ` on ${formatShortDate(lowDay.date)}), even if your other accounts cover it.`]);
      b.evidence.push({ kind: 'explanation', target: { day: below.date, scope: { kind: 'account', accountId: a.id } } });
    }
  }
  const sts = computeSafeToSpend(eng.input);
  if (scope.kind === 'cash' && sts.shortfallCents > 0) b.lines.push(['Safe to Spend shows you short by ', b.fact('Safe to Spend short by', sts.shortfallCents, 'projected', 'engine.computeSafeToSpend'), ` through ${formatShortDate(sts.horizonEnd)} (it also keeps your minimum reserve and what is owed on cards).`]);
  if (firstBelow) b.lines.push([`The forecast runs from today through ${v.throughText}.`]);
  if (scope.kind === 'cash') b.caveats.push(RUN_OUT.combined);
  b.caveats.push(...v.notes, ASK.projectedRule);
  if (overdrawn.length) b.caveats.push('“Overdrawn now” is your recorded balance today, pending transactions included; the rest is a projection.');
  b.actions.push({ kind: 'open_planning', label: 'Open Planning' });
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
    b.headline = [name, ' isn’t a credit card.'];
    return b.done(q, ctx);
  }
  const bal = accountBalance(a, d.transactions, today); // a card is negative when money is owed
  const posted = postedBalance(a, d.transactions, today);
  const pend = pendingItems(a, d.transactions, today);
  if (bal < 0) b.headline = ['You owe ', b.fact(`${a.name} owed`, -bal, 'recorded', 'engine.accountBalance', { date: today }), ' on ', name, '.'];
  else if (bal > 0) b.headline = [name, ' is in credit by ', b.fact(`${a.name} in credit`, bal, 'recorded', 'engine.accountBalance', { date: today }), ': nothing is owed.'];
  else b.headline = ['Nothing is owed on ', name, '.'];
  if (pend.length) {
    b.lines.push(['Posted, as your card company shows it: ', posted <= 0 ? 'owed ' : 'in credit ', b.fact(`${a.name} posted`, Math.abs(posted), 'recorded', 'engine.postedBalance', { date: today }), '.']);
    b.lines.push([`Pending (included above, not posted yet):`]);
    for (const t of pend.slice(0, LIST_LIMIT)) {
      const kind = t.kind === 'transfer' ? (t.amountCents > 0 ? 'payment' : 'transfer out') : t.kind === 'refund' ? 'refund' : t.amountCents < 0 ? 'purchase' : 'credit';
      b.lines.push([formatShortDate(t.date), ': ', { name: t.merchant || kind }, ` (pending ${kind}) `, b.txFact(t, today, a.currency, 'engine.pendingItems')]);
    }
  }
  const payments = [...eng.dashboard.upcoming, ...eng.dashboard.upcomingLater]
    .filter((u) => u.occurrence && d.recurring.find((r) => r.id === u.occurrence!.recurringId)?.toAccountId === a.id && (u.currency ?? d.settings.baseCurrency) === a.currency)
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
  const next = payments[0];
  if (next) {
    const basis = upcomingBasis(next);
    b.lines.push(['Next scheduled payment to it: ', { name: next.label }, ' ', b.fact(`${next.label} (scheduled payment)`, Math.abs(next.cents), basis, 'engine.buildDashboard.upcoming', { date: next.date }), basis === 'estimated' ? ' (estimated)' : '', ` on ${formatShortDate(next.date)}.`]);
    b.evidence.push(evidenceOfUpcoming(next));
  }
  b.caveats.push(CARD.notCash, CARD.recorded);
  if (a.currency !== d.settings.baseCurrency) b.caveats.push(ASK.otherCurrency(a.currency));
  if (next && upcomingBasis(next) === 'estimated') b.caveats.push(ASK.estimates);
  b.evidence.push({ kind: 'explanation', target: { day: today, scope: { kind: 'account', accountId: a.id } } });
  b.actions.push({ kind: 'open_explain', label: 'How this balance is reached', target: { day: today, scope: { kind: 'account', accountId: a.id } } });
  return b.done(q, ctx);
}

/** "Wed, Nov 18 at 9:14 AM" (the device's local time). */
export function savedAtText(day: ISODate, takenAt: number): string {
  const d = new Date(takenAt);
  const h = d.getHours();
  return `${formatWeekdayDate(day)} at ${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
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
  if (c.state !== 'ok') { b.headline = ['There is no earlier figure to compare with.']; return b.done(q, ctx); }
  const when = savedAtText(c.before.day, c.before.takenAt);
  const diff = c.differenceCents;
  const now = b.fact('Safe to Spend now', c.now.cents, 'projected', 'engine.computeSafeToSpend', { date: ctx.today });
  if (diff === 0) b.headline = ['Safe to Spend is the same as on ', when, ': ', now, '.'];
  else {
    const then = b.fact('Safe to Spend then', c.before.cents, 'projected', 'data.stsSnapshot', { date: c.before.day });
    const delta = b.fact('Difference', Math.abs(diff), 'projected', 'ask.compareSnapshots', diff > 0 ? { derivedFrom: { op: 'difference', minuend: now.fact, subtrahend: then.fact } } : { derivedFrom: { op: 'difference', minuend: then.fact, subtrahend: now.fact } });
    b.headline = ['Safe to Spend is ', delta, diff < 0 ? ' lower' : ' higher', ' than on ', when, ': ', now, ' now, ', then, ' then.'];
  }

  const acctName = (id: ID) => d.accounts.find((a) => a.id === id)?.name ?? 'An account no longer in Clarity';
  // recorded balances
  const cd = c.cash.differenceCents;
  if (cd !== 0 || c.cash.traced.length) {
    b.lines.push(['Recorded balances (actual, pending included): ', cd === 0 ? 'no overall change' : cd < 0 ? 'down ' : 'up ', ...(cd === 0 ? [] : [b.fact('Change in recorded balances', Math.abs(cd), 'recorded', 'engine.balanceSummary')]), '.']);
    for (const a of c.cash.accounts) {
      if (a.before === null && a.now !== null) b.lines.push([{ name: acctName(a.accountId) }, ' is now counted as spendable cash: ', b.fact(`${acctName(a.accountId)} now counted`, a.now, 'recorded', 'engine.balanceSummary'), '.']);
      else if (a.now === null && a.before !== null) b.lines.push([{ name: acctName(a.accountId) }, ' is no longer counted as spendable cash (it held ', b.fact(`${acctName(a.accountId)} no longer counted`, a.before, 'recorded', 'data.stsSnapshot'), ').']);
    }
    for (const t of c.cash.traced.slice(0, LIST_LIMIT)) b.lines.push(tracedLine(b, t, ctx, acctName));
    if (c.cash.traced.length > LIST_LIMIT) b.lines.push([`And ${c.cash.traced.length - LIST_LIMIT} more recorded changes.`]);
    if (c.cash.untracedCents !== 0) b.lines.push(['Not traced to a specific record: ', b.fact('Not traced to a record', c.cash.untracedCents, 'recorded', 'ask.compareSnapshots'), ' (a change to a record older than 62 days, or to how a balance is counted).']);
  }
  // forecast items up to the lowest point
  const counted = c.events.filter((e) => e.lowEffectCents !== 0);
  if (counted.length) b.lines.push(['Forecast items up to the lowest point (scheduled or planned, not yet happened):']);
  for (const e of counted.slice(0, LIST_LIMIT)) b.lines.push(eventLine(b, e, ctx));
  const later = c.events.length - counted.length;
  if (later) b.lines.push([`${later} other forecast change${later === 1 ? '' : 's'} came after the lowest point, so ${later === 1 ? 'it doesn’t' : 'they don’t'} change Safe to Spend.`]);
  if (c.cardSetAside.before !== c.cardSetAside.now) b.lines.push(['Set aside for what you owe on cards: ', b.fact('Card set-aside then', c.cardSetAside.before, 'projected', 'data.stsSnapshot'), ' then, ', b.fact('Card set-aside now', c.cardSetAside.now, 'projected', 'engine.computeSafeToSpend'), ' now.']);
  if (c.reserve.before !== c.reserve.now) b.lines.push(['Your minimum reserve: ', b.fact('Reserve then', c.reserve.before, 'set_by_you', 'data.stsSnapshot'), ' then, ', b.fact('Reserve now', c.reserve.now, 'set_by_you', 'settings.minReserveCents'), ' now.']);
  if (c.before.horizonEnd !== c.now.horizonEnd) b.lines.push([`The period now runs through ${formatShortDate(c.now.horizonEnd)} (it ran through ${formatShortDate(c.before.horizonEnd)}).`]);
  if (c.before.lowDate !== c.now.lowDate) b.lines.push([`The lowest point is now on ${formatShortDate(c.now.lowDate)} (it was on ${formatShortDate(c.before.lowDate)}).`]);
  if (diff !== 0) {
    if (c.exact) b.lines.push(['These changes add up to the difference.']);
    else b.lines.push(['Part of the difference, ', b.fact('Not attributed', c.unexplainedCents, 'projected', 'ask.compareSnapshots'), ', can’t be tied reliably to a single change: it comes from how the lowest point and the amounts set aside are worked out.']);
  }
  b.caveats.push(STS_CHANGE.saved, STS_CHANGE.kinds);
  if (counted.some((e) => (e.after ?? e.before)?.basis === 'estimated')) b.caveats.push(ASK.estimates);
  b.evidence.push({ kind: 'explanation', target: 'safe_to_spend' });
  b.actions.push({ kind: 'open_explain', label: 'Why this number?', target: 'safe_to_spend' });
  return b.done(q, ctx);
}

function tracedLine(b: Builder, t: TracedTx, ctx: AskContext, acctName: (id: ID) => string): Line {
  const tx = ctx.data.transactions.find((x) => x.id === t.id);
  const what = t.change === 'added' ? 'recorded' : t.change === 'edited' ? 'changed' : t.change === 'deleted' ? 'deleted' : 'planned before, now recorded';
  const basis: Basis = t.pending ? 'pending' : 'recorded';
  if (tx) b.evidence.push({ kind: 'transaction', id: tx.id });
  return [formatShortDate(t.date), ': ', { name: tx ? tx.merchant || tx.kind : 'A deleted transaction' }, ` (${what}${t.pending ? ', pending' : ''}) `, b.fact(`${tx?.merchant || 'Transaction'} ${what}`, t.cents, basis, 'ask.compareSnapshots', { date: t.date }), ' · ', { name: acctName(t.accountId) }];
}

function eventLine(b: Builder, e: EventChange, ctx: AskContext): Line {
  const d = ctx.data;
  const cur = e.after ?? e.before!;
  const [kind, id, orig] = e.key.split(':') as [string, string, string | undefined];
  let name = 'A forecast item';
  if (kind === 'occ') {
    const item = d.recurring.find((r) => r.id === id);
    if (item) { name = item.name; b.evidence.push({ kind: 'scheduled_item', recurringId: id }); if (orig && scheduleDates(item.schedule, orig, orig).includes(orig)) b.evidence.push({ kind: 'occurrence', recurringId: id, originalDate: orig }); }
    else name = 'A scheduled item that was deleted';
  } else if (kind === 'tx') {
    const tx = d.transactions.find((x) => x.id === id);
    if (tx) { name = tx.merchant || 'Planned transaction'; b.evidence.push({ kind: 'transaction', id }); } else name = 'A planned transaction that was deleted';
  }
  const what = e.change === 'added' ? `added, ${formatShortDate(cur.date)}`
    : e.change === 'removed' ? `no longer counted (paid, skipped, deleted or now outside the period), was ${formatShortDate(cur.date)}`
      : e.change === 'moved' ? `moved from ${formatShortDate(e.before!.date)} to ${formatShortDate(e.after!.date)}`
        : `amount changed, ${formatShortDate(cur.date)}`;
  const basis: Basis = cur.basis === 'estimated' ? 'estimated' : 'scheduled';
  return [{ name }, ` (${what}${cur.basis === 'estimated' ? ', estimated' : ''}): `, b.fact(`${name} effect`, e.lowEffectCents, basis, 'ask.compareSnapshots', { date: cur.date })];
}
