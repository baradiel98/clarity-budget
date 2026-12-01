import { AlertTriangle, ArrowDownLeft, CalendarClock, CircleAlert, CircleHelp, Info, Lightbulb, MessageSquareText, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { backupDue, balanceRows, buildBudgetView, buildHomeView, buildWeekSpending, recentRow, recentRowCurrency, upcomingLaterPreview, catchUp, currentUpcoming, warningsBesideCatchUp } from '@clarity/data';
import { buildForecast, cashHistory, type Explanation, type UpcomingItem } from '@clarity/engine';
import { addDays, DESTINATIONS, formatCents, formatMonthYear, FULL_BALANCE_COVERED, formatShortDate, formatWeekdayDate, INCOME_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, LOWEST_MONTH_SUB, LOWEST_THROUGH, OCCURRENCE_STATUS_LABEL, STATUS_HELP, TERMS, UPCOMING_LATER_TITLE, UPCOMING_NOTE } from '@clarity/shared';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { isFresh } from '../state/fresh';
import { useInsightCount } from '../state/insights';
import { useRouter } from '../lib/router';
import { useData, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { ForecastChart } from '../ui/ForecastChart';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { Runway } from '../ui/Runway';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { WeekBars } from '../ui/WeekBars';

export const STATUS_TONE = (u: Pick<UpcomingItem, 'status' | 'isIncome'>) =>
  u.status === 'overdue' ? (u.isIncome ? 'warn' : 'neg') : u.status === 'estimated' ? 'warn est' : u.status === 'unknown' ? 'warn' : u.status === 'confirmed' ? 'pos' : u.status === 'scheduled_tx' ? 'accent' : '';

export function statusBadge(u: Pick<UpcomingItem, 'status' | 'isIncome'>) {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const tone = STATUS_TONE(u);
  const help = STATUS_HELP[u.status]?.(u.isIncome) ?? '';
  return <span className={`badge ${tone}`} title={help}>{label}<span className="sr-only">: {help}</span></span>;
}

type Range = 'month' | '30' | '90';

export function Home() {
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const ui = useUi();
  const insightCount = useInsightCount();
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency;
  const view = useMemo(() => buildHomeView(data, today), [data, today]);
  const d = view.dashboard;
  const [range, setRange] = useState<Range>('month');
  const backup = demo ? { due: false, reason: null } : backupDue(data, Date.now());
  const sts = d.safeToSpend;
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);

  const forecast = useMemo(
    () =>
      range === 'month'
        ? d.forecast
        : buildForecast({ today, horizonEnd: addDays(today, Number(range)), accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, baseCurrency: cur, includeEstimatedIncome: true }),
    [range, d.forecast, data, today, cur],
  );
  const history = useMemo(() => cashHistory(data.accounts, data.transactions, addDays(today, -14), addDays(today, -1), cur), [data.accounts, data.transactions, today, cur]);

  const later = upcomingLaterPreview(d);
  // Phase 4B.4: past-due items are summarized in one line here and reviewed in Planning's catch-up
  const pastDue = useMemo(() => catchUp(d), [d]);
  const upcoming = useMemo(() => currentUpcoming(d), [d]);
  const warnings = useMemo(() => warningsBesideCatchUp(d.warnings), [d]);
  const { monthEndDeltaCents: delta, show, recent } = view;
  const accounts = useMemo(() => balanceRows(d.balances), [d.balances]);
  const currencyNotice = useMemo(() => d.warnings.find((w) => w.id === 'currency'), [d.warnings]);
  const cats = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]); // Phase 10J: the category's colour fills its icon circle
  const catNames = useMemo(() => new Map(data.categories.map((c) => [c.id, c.name])), [data.categories]);
  const week = useMemo(() => buildWeekSpending(data, today), [data, today]);
  const Why = ({ ex, label }: { ex: Explanation; label: string }) => (
    <button className="why" aria-label={`${TERMS.whyThisNumber} ${label}`} title={TERMS.whyThisNumber} onClick={() => ui.explain(ex)}>
      <CircleHelp size={15} />
    </button>
  );

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{formatMonthYear(today)}</h1>
          <div className="sub muted t-callout">{formatWeekdayDate(today)}</div>
        </div>
        {/* Phase 8F: Ask and Capture are clear actions here, beside the date, so Safe to Spend is the first thing on the page */}
        <div className="home-actions">
          {/* Phase 10F: round glass buttons on phones (the names stay in the button for assistive technology), labelled pills on wider screens */}
          <button className="btn btn-glass btn-sm" data-testid="home-ask" title={DESTINATIONS.ask.title} onClick={() => navigate('/ask')}><MessageSquareText size={18} aria-hidden /> <span className="lbl">{DESTINATIONS.ask.title}</span></button>
          <button className="btn btn-glass btn-sm" data-testid="capture-launch" title={DESTINATIONS.capture.title} onClick={() => navigate('/capture')}><Sparkles size={18} aria-hidden /> <span className="lbl">{DESTINATIONS.capture.title}</span></button>
        </div>
      </div>

      {backup.due && (
        <div className="banner" role="note">
          <Info size={18} className="faint" />
          <span className="grow">{backup.reason} Back up to keep a copy you can restore on another device.</span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/settings#backup')}>Back up now</button>
        </div>
      )}

      <div className="stack stagger">
        <div className="overview">
          {/* Phase 10B hierarchy: 1. what you can safely spend (Safe to Spend, the only headline), 2. what you have (the
              accounts and the recorded balance they add up to), 3. what happens next (month-end, the month's low, the next
              income, the chart; on wide screens the same panel as Safe to Spend), 4. what is coming.
              A supporting figure is shown only when it isn't the very same amount and date as one already on screen (view.show). */}
          <section className="card sts statement" aria-labelledby="h-sts">
            <h2 className="overline" id="h-sts">{TERMS.safeToSpend}</h2>
            <div className={`t-hero fit money ${sts.cents < 0 ? 'short' : ''}`} style={fitChars((sts.cents < 0 ? `${TERMS.shortBy} ` : '') + formatCents(sts.cents < 0 ? sts.shortfallCents : sts.cents, cur))} data-testid="safe-to-spend">
              {sts.cents < 0 ? <>{TERMS.shortBy} <Money cents={sts.shortfallCents} currency={cur} animate splitCents /></> : <Money cents={sts.cents} currency={cur} animate splitCents />}
            </div>
            {/* one line of context; the low point's date is on the row below (not repeated here), the arithmetic is behind "Why this number?" */}
            <p className="t-callout muted sts-context">
              {sts.cents < 0 ? `What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.` : <span className={sts.dependableIncome ? undefined : 'warn'} data-testid="sts-caption">{sts.caption}</span>}
            </p>
            {/* Phase 10I: the runway from today to the end of Safe to Spend's period */}
            <Runway today={today} end={sts.horizonEnd} items={[...d.upcoming, ...d.upcomingLater]} low={sts.lowPoint} currency={cur} />
            {show.stsLow && (
              <div className="sts-low" data-testid="sts-low">
                <span>{LOWEST_THROUGH(formatShortDate(sts.horizonEnd))} <span className="sub"><span className="sep">· </span>{formatShortDate(sts.lowPoint.date)}</span></span>
                <span className={`num ${sts.lowPoint.cents < 0 ? 'neg' : ''}`}><Money cents={sts.lowPoint.cents} currency={cur} /></span>
              </div>
            )}
            {sts.nextAfterNote && <p className="sts-note" data-testid="sts-next">{sts.nextAfterNote}</p>}
            {sts.excludedIncome.length > 0 && <p className="hint" data-testid="sts-excluded" style={{ marginBottom: 14 }}>{sts.excludedIncome.length} income item{sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.</p>}
            <div className="sts-actions">
              <button className="btn btn-secondary" onClick={() => ui.openAfford()}>{TERMS.canIAfford}</button>
              <button className="btn-link" data-testid="why-sts" onClick={() => ui.explain(view.stsExplanation)}>{TERMS.whyThisNumber}</button>
            </div>
          </section>

          {/* 3. What is coming */}
          <section className="group upcoming-card" aria-labelledby="h-up">
            <div className="group-head">
              <h2 className="group-title" id="h-up">{TERMS.upcoming} <span className="faint group-sub">· through {formatShortDate(d.upcomingUntil)}</span></h2>
              <button className="btn-link" onClick={() => navigate('/planning')}>Open Planning</button>
            </div>
            {pastDue.count > 0 && (
              <div className="tile past-due" data-testid="past-due">
                <div className="past-due-text">
                  <div className="title">{PAST_DUE_TITLE}</div>
                  <div className="meta" data-testid="past-due-summary">{pastDue.count === 1 ? PAST_DUE_SUMMARY(1, formatWeekdayDate(pastDue.oldest!), pastDue.groups[0]!.name) : PAST_DUE_SUMMARY(pastDue.count, formatShortDate(pastDue.oldest!))}</div>
                </div>
                <button className="btn btn-secondary btn-sm" data-testid="past-due-review" aria-label={`Review ${pastDue.count} past-due item${pastDue.count === 1 ? '' : 's'} in Planning`} onClick={() => navigate('/planning#catch-up')}>Review</button>
              </div>
            )}
            {upcoming.length === 0 && d.upcomingLater.length === 0 ? (
              pastDue.count > 0 ? null : (
              <div className="tile empty">
                <div className="ico"><CalendarClock size={24} /></div>
                <div className="t-headline">Nothing scheduled</div>
                <div className="t-callout">No bills, paychecks or planned expenses through {formatShortDate(d.upcomingLaterUntil)}.</div>
                <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} onClick={() => navigate('/planning')}>Add a bill or income</button>
              </div>
              )
            ) : (
              <>
              <p className="hint upcoming-note">{UPCOMING_NOTE}</p>
              {upcoming.length === 0 && <p className="t-callout muted" data-testid="upcoming-none">Nothing scheduled through {formatShortDate(d.upcomingUntil)}.</p>}
              {/* Phase 10F: the next items as a tucked stack of cards; the soonest is the front card (DOM order = reading order) */}
              <div className="list up-stack" data-testid="upcoming">
                {upcoming.map((u, i) => (
                  <div key={u.id} className={`list-row up-row up-card ${i === 0 ? 'front' : ''}`} style={{ zIndex: upcoming.length - i }}>
                    <div className="up-date" aria-hidden><b>{Number(u.date.slice(8, 10))}</b><span>{formatShortDate(u.date).split(' ')[0]}</span></div>
                    <div className="up-main">
                      <div className="title">{u.label}</div>
                      <div className="meta"><span className="up-wd">{formatWeekdayDate(u.date)}</span> {statusBadge(u)}{!u.affectsCash && <span>Charged to a card, not from cash</span>}{u.coveredByEarlierPayment && <span data-testid="covered-earlier">{FULL_BALANCE_COVERED}</span>}</div>
                    </div>
                    <span className={`up-amount num ${u.cents > 0 ? 'pos' : ''}`}>
                      {u.status === 'unknown' ? <span className="faint">Not set</span> : <>{u.status === 'estimated' && <span className="approx" aria-label="about">≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}
                    </span>
                    {u.occurrence && u.status !== 'skipped' && (
                      <button
                        className="btn btn-secondary btn-sm up-action"
                        aria-label={`${u.isIncome ? 'Record' : 'Mark paid'}: ${u.label}`}
                        onClick={() => ui.openAdd({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, amountCents: u.occurrence!.amountCents || undefined })}
                      >
                        {u.isIncome ? 'Record' : 'Mark paid'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              {later.shown.length > 0 && (
                <div className="tile up-later" data-testid="upcoming-later" aria-labelledby="h-later">
                  <h3 className="overline" id="h-later">{UPCOMING_LATER_TITLE}</h3>
                  <ul className="up-later-list">
                    {later.shown.map((u) => (
                      <li key={u.id}>
                        <span className="up-later-date">{formatShortDate(u.date)}</span>
                        <span className="up-later-name">{u.label}{u.status === 'estimated' && <span className="sr-only"> (estimated)</span>}{!u.affectsCash && <span className="faint"> · card</span>}</span>
                        <span className={`num ${u.cents > 0 ? 'pos' : ''}`}>{u.status === 'unknown' ? <span className="faint">Not set</span> : <>{u.status === 'estimated' && <span className="approx" aria-hidden>≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="hint up-later-more">
                    {later.more > 0 ? `${later.more} more through ${formatShortDate(later.until)}. ` : `Safe to Spend looks through ${formatShortDate(later.until)}. `}
                    <button className="btn-link" onClick={() => navigate('/planning')}>See all in Planning</button>
                  </p>
                </div>
              )}
              </>
            )}
          </section>
          {/* 4. What you have (Phase 10B): the accounts, then the recorded balance they add up to, as one compact statement */}
          <section className="group balance-card" aria-labelledby="h-accounts">
            <div className="group-head"><h2 className="group-title" id="h-accounts">Accounts</h2><button className="btn-link" data-testid="home-by-day" onClick={() => navigate('/balance')}>See by day</button></div>
            {/* Phase 8F: the accounts behind these figures (the engine's balance lines; only when there are two or more) */}
            {accounts.rows.length > 0 && (
              <ul className="bal-rows" data-testid="balance-rows" aria-label="Accounts">
                {accounts.rows.map((r) => (
                  <li key={r.accountId} className="acct-tile">
                    <span className="bal-name">
                      {r.name}{r.archived && <span className="faint"> · archived</span>}
                      {r.pendingCents !== 0 && <span className="bal-pending">includes <Money cents={r.pendingCents} currency={cur} sign="always" /> pending</span>}
                    </span>
                    <span className={`num ${r.kind === 'cash' && r.cents < 0 ? 'neg' : ''}`}>
                      {r.kind === 'card' ? (r.cents >= 0 ? <><Money cents={r.cents} currency={cur} /> <span className="faint">owed</span></> : <><Money cents={-r.cents} currency={cur} /> <span className="faint">in credit</span></>) : <Money cents={r.cents} currency={cur} />}
                    </span>
                  </li>
                ))}
                {accounts.more > 0 && <li className="bal-more"><button className="btn-link" onClick={() => navigate('/settings#accounts')}>{accounts.more} more account{accounts.more === 1 ? '' : 's'} in Settings</button></li>}
              </ul>
            )}
            <div className="tile fig bal-total">
              <div className="k"><h3 className="bal-k" id="h-bal">{TERMS.recordedBalance}</h3> <Why ex={d.recordedBalanceExplanation} label={TERMS.recordedBalance} /></div>
              <div className={`v money ${d.balances.availableCashCents < 0 ? 'neg' : ''}`} data-testid="available-cash"><Money cents={d.balances.availableCashCents} currency={cur} animate /></div>
              <div className="s">{d.balances.cardOwedCents > 0 ? <>Across spendable accounts · <Money cents={d.balances.cardOwedCents} currency={cur} /> {TERMS.cardOwed.toLowerCase()}</> : 'Across spendable accounts'}</div>
            </div>
            {/* the engine's own notice: accounts in another currency are never converted or added to these totals */}
            {currencyNotice && <p className="hint bal-currency" data-testid="home-currency-note">{currencyNotice.title}. {currencyNotice.detail}</p>}
          </section>

          {/* Phase 10H: this month's budget at a glance (the Budget screen's own figures, buildBudgetView); only when a budget is set */}
          {budget.anyBudget && (
            <section className="group budget-glance" aria-labelledby="h-budget" data-testid="home-budget">
              <div className="group-head">
                <h2 className="group-title" id="h-budget">Budget <span className="faint group-sub">· {formatMonthYear(today)}</span></h2>
                <button className="btn-link" onClick={() => navigate('/budget')}>Open Budget</button>
              </div>
              <div className="tile">
                <div className="bg-top"><span>{budget.summary.remainingCents < 0 ? 'Over budget' : 'Left to spend'}</span><b className="money" data-testid="home-budget-left"><Money cents={Math.abs(budget.summary.remainingCents)} currency={cur} /></b></div>
                <div className={`hero-meter bg-meter ${budget.summary.remainingCents < 0 ? 'over' : ''}`} role="img" aria-label={`${budget.totalPct}% of the budget spent, ${budget.monthPct}% of the month gone`}>
                  <span style={{ width: `${budget.totalPct}%` }} />
                  <i style={{ left: `${budget.monthPct}%` }} />
                </div>
                <div className="bg-bot"><span><Money cents={budget.summary.spentBudgetedCents} currency={cur} /> spent of <Money cents={budget.summary.budgetedCents} currency={cur} /></span><span>Today</span></div>
              </div>
            </section>
          )}
          {/* 5. What happens next (Phase 10I: after the budget; the runway now leads) (Phase 10B): month-end, the month's low, the next income and the chart, read as one story
              that continues Safe to Spend (on wide screens it is the same panel) */}
          <section className="group outlook" aria-labelledby="h-next">
            <div className="group-head outlook-head">
              <h2 className="group-title" id="h-next">What happens next</h2>
            </div>
            <p className="hint outlook-scope" data-testid="outlook-scope">
              {sts.horizonEnd === d.monthEnd.date
                ? `Through ${formatShortDate(d.monthEnd.date)}, the same period Safe to Spend looks through.`
                : `Through ${formatShortDate(d.monthEnd.date)}, the end of this month. Safe to Spend looks further, through ${formatShortDate(sts.horizonEnd)}.`}
            </p>
            <div className="outlook-figures metric-tiles" data-testid="outlook-figures">
              <div className="fig tile">
                <div className="k">{TERMS.projectedMonthEnd} <Why ex={d.monthEnd.explanation} label={TERMS.projectedMonthEnd} /></div>
                <div style={fitChars(formatCents(d.monthEnd.cents, cur))} className={`v money ${d.monthEnd.cents < 0 ? 'neg' : ''}`} data-testid="month-end"><Money cents={d.monthEnd.cents} currency={cur} animate splitCents /></div>
                <div className="s delta">
                  {delta >= 0 ? <TrendingUp size={14} className="pos" /> : <TrendingDown size={14} className="neg" />}
                  <span><Money cents={Math.abs(delta)} currency={cur} /> {delta >= 0 ? 'more' : 'less'} than you have today, by {formatShortDate(d.monthEnd.date)}.</span>
                </div>
              </div>
              {show.monthLow && (
                <div className="fig tile" data-testid="lowest-month">
                  <div className="k">{TERMS.lowestBalance} <Why ex={d.lowestThroughMonthEnd.explanation} label={TERMS.lowestBalance} /></div>
                  <div style={fitChars(formatCents(d.lowestThroughMonthEnd.cents, cur))} className={`v money ${d.lowestThroughMonthEnd.cents < 0 ? 'neg' : ''}`} data-testid="lowest"><Money cents={d.lowestThroughMonthEnd.cents} currency={cur} animate splitCents /></div>
                  <div className="s">{LOWEST_MONTH_SUB(formatShortDate(d.lowestThroughMonthEnd.date), formatShortDate(d.monthEnd.date))}</div>
                </div>
              )}
              {show.lowBeforeIncome && d.lowestBeforeNextIncome && (
                <div className="fig tile" data-testid="lowest-before-income">
                  <div className="k">{TERMS.lowestBeforeIncome} <Why ex={d.lowestBeforeNextIncome.explanation} label={TERMS.lowestBeforeIncome} /></div>
                  <div style={fitChars(formatCents(d.lowestBeforeNextIncome.cents, cur))} className={`v money ${d.lowestBeforeNextIncome.cents < 0 ? 'neg' : ''}`}><Money cents={d.lowestBeforeNextIncome.cents} currency={cur} animate /></div>
                  <div className="s">{formatShortDate(d.lowestBeforeNextIncome.date)} · next income {formatShortDate(d.lowestBeforeNextIncome.nextIncome.date)}</div>
                </div>
              )}
              {show.endOfDay && (
                <div className="fig tile" data-testid="end-of-day">
                  <div className="k">{TERMS.endOfDay} <Why ex={d.endOfDay.explanation} label={TERMS.endOfDay} /></div>
                  <div style={fitChars(formatCents(d.endOfDay.cents, cur))} className={`v money ${d.endOfDay.cents < 0 ? 'neg' : ''}`}><Money cents={d.endOfDay.cents} currency={cur} animate /></div>
                  <div className="s">After what is scheduled today</div>
                </div>
              )}
            </div>

            <div className="tile outlook-chart">
            <div className="next-income" role="group" aria-label="Next income" data-testid="next-income">
              <div className={`cat-icon ${d.nextIncome ? 'inflow' : ''}`}><ArrowDownLeft size={17} /></div>
              {d.nextIncome ? (
                <>
                  <div style={{ minWidth: 0 }}>
                    <div className="overline">Next income</div>
                    <div className="t-callout">{d.nextIncome.name} · {formatWeekdayDate(d.nextIncome.date)}</div>
                  </div>
                  <div className="num pos" style={{ fontWeight: 600 }}><Money cents={d.nextIncome.amountCents} currency={cur} sign="always" /></div>
                </>
              ) : (
                <div style={{ minWidth: 0 }}>
                  <div className="overline">Next income</div>
                  <div className="t-callout muted">None with a known amount is scheduled. <button className="btn-link" onClick={() => navigate('/planning')}>Add income</button></div>
                </div>
              )}
            </div>

            <div className="row between wrap chart-head">
              <span className="overline">Cash over time</span>
              <Segmented label="Chart range" value={range} onChange={setRange} options={[{ value: 'month', label: 'Month-end' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} />
            </div>
            <ForecastChart history={history} forecast={forecast} currency={cur} reserve={data.settings.minReserveCents} monthEnd={d.monthEnd.date} />
            </div>
          </section>

        </div>

        {/* Phase 6B / 8F: one concise entry, only when Insights lists something (no empty card, no count of nothing) */}
        {insightCount > 0 && (
          <section className="card home-insights" aria-label="Insights" data-testid="home-insights">
            <Lightbulb size={17} aria-hidden className="home-insights-ico" />
            <span className="grow">{INSIGHTS_HOME_LINE(insightCount)}.</span>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/insights')}>View Insights</button>
          </section>
        )}

        <div className="grid home-bottom">
          {/* 5. Things that need attention (only when there are any) */}
          {warnings.length > 0 && (
            <section className="group" aria-labelledby="h-warn" data-testid="warnings">
              <div className="group-head"><h2 className="group-title" id="h-warn">Needs attention</h2></div>
              <div className="tile">
              {warnings.slice(0, 5).map((w) => (
                <div key={w.id} className="warning-row">
                  {w.severity === 'critical' ? <span className="attention neg warn-ico"><CircleAlert size={18} className="neg" /></span> : w.severity === 'warning' ? <span className="attention warn-ico"><AlertTriangle size={18} className="warn" /></span> : <Info size={18} className="faint" />}
                  <div>
                    <div className="t">{w.title}</div>
                    <div className="d">{w.detail}</div>
                  </div>
                </div>
              ))}
              {warnings.length > 5 && <button className="btn-link" data-testid="more-warnings" onClick={() => navigate('/planning#warnings')}>{warnings.length - 5} more in Planning</button>}
              </div>
            </section>
          )}

          {/* Phase 10J: what was spent in the last 7 days, by category */}
          <section className="group" aria-labelledby="h-week">
            <div className="group-head"><h2 className="group-title" id="h-week">This week</h2></div>
            <div className="tile"><WeekBars week={week} colors={colors} names={catNames} currency={cur} /></div>
          </section>

          {/* 6. Recent activity */}
          <section className="group" aria-labelledby="h-recent">
            <div className="group-head">
              <h2 className="group-title" id="h-recent">Recent transactions</h2>
              <button className="btn-link" onClick={() => navigate('/transactions')}>View all</button>
            </div>
            <div className="tile">
            {recent.length === 0 ? (
              <div className="empty" style={{ padding: '20px 0' }}>
                <div className="t-callout">Nothing recorded yet. Add a purchase or import a statement.</div>
                <div className="row" style={{ marginTop: 8 }}>
                  <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}>{TERMS.addTransaction}</button>
                  <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
                </div>
              </div>
            ) : (
              <div className="list" data-testid="recent">
                {recent.map((t) => {
                  const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
                  const r = recentRow(t, cat?.name);
                  const rowCur = recentRowCurrency(t, data.accounts, cur); // Phase 9P: the account's own currency, never converted
                  return (
                    <button key={t.id} className={`list-row ${isFresh(t.id) ? 'fresh' : ''}`} onClick={() => ui.openAdd({ editId: t.id })} aria-label={`Edit ${t.merchant || t.kind}`}>
                      <span className={`cat-icon cc ${r.inflow ? 'inflow' : ''}`} aria-hidden style={!r.inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId && colors.get(t.categoryId) ? ({ '--cc': colors.get(t.categoryId) } as CSSProperties) : undefined}><CategoryIcon name={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} size={17} /></span>
                      <span style={{ minWidth: 0, flex: 1 }}>
                        <span className="title" style={{ display: 'block' }}>{r.title}</span>
                        <span className="meta">{formatShortDate(t.date)} · {r.meta}</span>
                      </span>
                      <span className={`num ${r.inflow ? 'pos' : ''}`} style={{ fontWeight: 600 }}><Money cents={r.cents} currency={rowCur} sign={r.sign} /></span>
                    </button>
                  );
                })}
              </div>
            )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/** Headline figures shrink to fit their card when the amount is long (e.g. −$1,227,867.89 on a 320px phone), never clip. */
function fitChars(text: string): CSSProperties {
  return { ['--chars' as string]: String(Math.max(text.length, 8)) };
}
