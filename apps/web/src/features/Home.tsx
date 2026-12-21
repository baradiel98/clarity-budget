import * as Collapsible from '@animate-ui/react/primitives/radix-ui/collapsible';
import { AlertTriangle, CalendarClock, Check, ChevronDown, ChevronRight, CircleAlert, Info, Lightbulb, ListChecks, MessageSquareText, Scale, Sparkles } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { backupDue, BANK_TODAY_UI, balanceRows, buildBalanceDay, BUDGET_UI, budgetPace, buildBudgetView, buildHomeView, buildMonthChecklist, catchUp, paceWords, recentRow, recentRowCurrency, safeToSpendPerDay, TO_REVIEW_UI, toReviewCount, upcomingLaterPreview, warningsBesideCatchUp } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { DESTINATIONS, formatCents, formatMonthYear, FULL_BALANCE_COVERED, formatShortDate, formatWeekdayDate, INCOME_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, LOWEST_MONTH_SUB, LOWEST_THROUGH, monthNameLong, OCCURRENCE_STATUS_LABEL, relativeDay, STATUS_HELP, TERMS, tr, UPCOMING_LATER_TITLE, UPCOMING_NOTE } from '@clarity/shared';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { isFresh } from '../state/fresh';
import { useInsightCount } from '../state/insights';
import { useRouter } from '../lib/router';
import { useData, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { Money } from '../ui/Money';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { PaceChart } from '../ui/PaceChart';

export const STATUS_TONE = (u: Pick<UpcomingItem, 'status' | 'isIncome'>) =>
  u.status === 'overdue' ? (u.isIncome ? 'warn' : 'neg') : u.status === 'estimated' ? 'warn est' : u.status === 'unknown' ? 'warn' : u.status === 'confirmed' ? 'pos' : u.status === 'scheduled_tx' ? 'accent' : '';

export function statusBadge(u: Pick<UpcomingItem, 'status' | 'isIncome'>) {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const tone = STATUS_TONE(u);
  const help = STATUS_HELP[u.status]?.(u.isIncome) ?? '';
  return <span className={`badge ${tone}`} title={help}>{label}<span className="sr-only">: {help}</span></span>;
}

/** Phase 11B: Needs attention shows the first two on Home; the rest are in Planning. */
const WARNINGS_ON_HOME = 2;

/**
 * Home, Phase 11B (Budget First, the owner-approved spec): grouped lists on the system grey ground, in this order:
 * 1. Safe to Spend (Why this number? and Can I afford this?), 2. Needs attention (only when there is something),
 * 3. Budgets (what is left of each, against how far through the month it is), 4. Bills and income this month (a
 * checklist: to come, with Mark paid / Record, then Done), 5. Accounts (balances, the recorded balance, the projected
 * month-end balance, Balance by day), 6. Insights (when there are any), 7. Recent (3, then All). The runway and the
 * cash chart moved to Planning, This week to Reports (owner-approved). Every figure is the engine's own.
 */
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
  const sts = d.safeToSpend;
  const backup = demo ? { due: false, reason: null } : backupDue(data, Date.now());
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);
  const checklist = useMemo(() => buildMonthChecklist(data, today, d), [data, today, d]);
  const later = upcomingLaterPreview(d);
  const pastDue = useMemo(() => catchUp(d), [d]);
  const warnings = useMemo(() => warningsBesideCatchUp(d.warnings), [d]);
  const { monthEndDeltaCents: delta, show, recent } = view;
  const waiting = useMemo(() => toReviewCount(data), [data]);
  const accounts = useMemo(() => balanceRows(d.balances), [d.balances]);
  const currencyNotice = useMemo(() => d.warnings.find((w) => w.id === 'currency'), [d.warnings]);
  const cats = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  // Owner: "tell me how much money I am supposed to have the day I login": Balance by day for today, on Home
  const bank = useMemo(() => buildBalanceDay(data, today, today), [data, today]);
  // Phase 12C (owner-approved combined design): Safe to Spend a day, and the budget pace (chart, flag and sentence)
  const perDay = safeToSpendPerDay(sts, today);
  const pace = useMemo(() => budgetPace(data, today), [data, today]);
  const words = pace ? paceWords(pace, cur) : null;
  const budgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null), [budget]);
  const notBudgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents === null && r.spentCents !== 0), [budget]);
  const [openOther, setOpenOther] = useState(false);
  const [openDone, setOpenDone] = useState(false);
  const [openLater, setOpenLater] = useState(false);
  const toCome = checklist.toCome.filter((u) => u.status !== 'overdue'); // past-due items are summarized in one line and reviewed in Planning
  const doneCount = checklist.done.length;
  const catStyle = (id: string | null | undefined): CSSProperties | undefined => (id && colors.get(id) ? ({ '--cc': colors.get(id) } as CSSProperties) : undefined);

  return (
    <div className="home11">
      <div className="page-head">
        <div>
          <h1>{formatMonthYear(today)}</h1>
          <div className="sub muted t-callout">{formatWeekdayDate(today)}</div>
        </div>
        <div className="home-actions">
          <button className="btn btn-glass btn-sm" data-testid="home-ask" title={DESTINATIONS.ask.title} onClick={() => navigate('/ask')}><MessageSquareText size={18} aria-hidden /> <span className="lbl">{DESTINATIONS.ask.title}</span></button>
          <button className="btn btn-glass btn-sm" data-testid="capture-launch" title={DESTINATIONS.capture.title} onClick={() => navigate('/capture')}><Sparkles size={18} aria-hidden /> <span className="lbl">{DESTINATIONS.capture.title}</span></button>
        </div>
      </div>

      {backup.due && (
        <div className="banner" role="note">
          <Info size={18} className="faint" />
          <span className="grow">{backup.reason} {tr('Back up to keep a copy you can restore on another device.', 'Haz una copia de seguridad para tener una que puedas restaurar en otro dispositivo.')}</span>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/settings#backup')}>{tr('Back up now', 'Hacer copia ahora')}</button>
        </div>
      )}

      <div className="h11-cols">
        <div className="h11-col stagger">
          {/* 1. Safe to Spend: the first figure; its qualifications stay beside it */}
          <section className={`g11 h11-sts h12-hero ${sts.cents < 0 ? 'short' : ''}`} aria-labelledby="h-sts" data-testid="sts-group">
            <div className="g11-pad">
              <div className="h11-k">
                <h2 id="h-sts">{TERMS.safeToSpend}</h2>
                {perDay && <span className="h12-perday num" data-testid="sts-per-day"><Money cents={perDay.cents} currency={cur} /> {tr('a day', 'al día')}</span>}
                <Why onExplain={ui.explain} ex={view.stsExplanation} label={TERMS.safeToSpend} testId="why-sts" pill />
              </div>
              <div className={`h11-hero money fit ${sts.cents < 0 ? 'short' : ''}`} style={fitChars((sts.cents < 0 ? `${TERMS.shortBy} ` : '') + formatCents(sts.cents < 0 ? sts.shortfallCents : sts.cents, cur))} data-testid="safe-to-spend">
                {sts.cents < 0 ? <>{TERMS.shortBy} <Money roll cents={sts.shortfallCents} currency={cur} animate splitCents /></> : <Money roll cents={sts.cents} currency={cur} animate splitCents />}
              </div>
              <p className="h11-cap">
                {sts.cents < 0 ? <span data-testid="sts-caption">{tr(`What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.`, `Lo programado supera lo que cubren tu efectivo y tu reserva hasta el ${formatShortDate(sts.horizonEnd)}.`)}</span> : <span className={sts.dependableIncome ? undefined : 'warn'} data-testid="sts-caption">{sts.caption}</span>}
              </p>
              {show.stsLow && (
                <div className="h11-low" data-testid="sts-low">
                  <span>{LOWEST_THROUGH(formatShortDate(sts.horizonEnd))} <span className="sub"><span className="sep">· </span>{formatShortDate(sts.lowPoint.date)}</span></span>
                  <span className={`num ${sts.lowPoint.cents < 0 ? 'neg' : ''}`}><Money cents={sts.lowPoint.cents} currency={cur} /></span>
                </div>
              )}
              {sts.nextAfterNote && <p className="h11-note" data-testid="sts-next">{sts.nextAfterNote}</p>}
              {sts.excludedIncome.length > 0 && <p className="h11-note" data-testid="sts-excluded">{tr(`${sts.excludedIncome.length} income item${sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.`, sts.excludedIncome.length > 1 ? `${sts.excludedIncome.length} ingresos no se cuentan porque su monto es estimado, desconocido o aún no está registrado.` : '1 ingreso no se cuenta porque su monto es estimado, desconocido o aún no está registrado.')}</p>}
            </div>
            <div className="h12-actions"><button className="h12-afford" data-testid="home-afford" onClick={() => ui.openAfford()}><Scale size={18} aria-hidden />{TERMS.canIAfford}</button></div>
          </section>

          {/* 1b. Your bank should show today: each account's posted balance (what a bank app shows), pending apart */}
          {bank.accounts.length > 0 && (
            <section aria-labelledby="h-bank" data-testid="bank-today">
              <div className="g11-title"><h2 id="h-bank">{BANK_TODAY_UI.title}</h2><button className="btn-link" onClick={() => navigate('/balance')} data-testid="bank-today-check">{BANK_TODAY_UI.check}</button></div>
              <div className="g11">
                <ul className="h11-list" aria-label={BANK_TODAY_UI.title}>
                  {bank.accounts.map((a) => (
                    <li key={a.accountId} className="g11-row h11-acct" data-testid={`bank-today-${a.accountId}`}>
                      <span className="grow h11-an">{a.name}{BANK_TODAY_UI.pending(a.pendingCents, a.currency) && <span className="h11-pend">{BANK_TODAY_UI.pending(a.pendingCents, a.currency)}</span>}</span>
                      <span className={`num ${(a.postedCents ?? 0) < 0 ? 'neg' : ''}`}>{a.postedCents === null ? '—' : <Money cents={a.postedCents} currency={a.currency} />}</span>
                    </li>
                  ))}
                </ul>
                <p className="g11-pad hint" style={{ margin: 0 }}>{BANK_TODAY_UI.note}</p>
              </div>
            </section>
          )}

          {/* 2. Needs attention (only when there is something) */}
          {warnings.length > 0 && (
            <section className="h11-attn" aria-labelledby="h-warn" data-testid="warnings">
              <h2 className="sr-only" id="h-warn">{tr('Needs attention', 'Requiere atención')}</h2>
              {warnings.slice(0, WARNINGS_ON_HOME).map((w) => (
                <div key={w.id} className={`warning-row ${w.severity}`}>
                  {w.severity === 'critical' ? <CircleAlert size={20} className="neg" aria-hidden /> : w.severity === 'warning' ? <AlertTriangle size={20} className="warn" aria-hidden /> : <Info size={20} className="faint" aria-hidden />}
                  <div><div className="t">{w.title}</div><div className="d">{w.detail}</div></div>
                </div>
              ))}
              {warnings.length > WARNINGS_ON_HOME && <button className="btn-link" data-testid="more-warnings" onClick={() => navigate('/planning#warnings')}>{tr(`${warnings.length - WARNINGS_ON_HOME} more in Planning`, `${warnings.length - WARNINGS_ON_HOME} más en Planificación`)}</button>}
            </section>
          )}

          {/* 2b. Phase 22: imported categories to confirm, right before the budgets that depend on them */}
          {waiting > 0 && (
            <section className="g11" aria-label={TO_REVIEW_UI.title} data-testid="home-to-review">
              <button className="g11-row g11-link" onClick={() => navigate('/transactions/review')}><ListChecks size={18} aria-hidden /><span className="grow">{TO_REVIEW_UI.line(waiting)}</span><ChevronRight size={18} className="chev" aria-hidden /></button>
            </section>
          )}

          {/* 3. Budgets: what is left first, against how far through the month it is */}
          <section aria-labelledby="h-budget" data-testid="home-budget">
            <div className="g11-title"><h2 id="h-budget">{tr('Budgets', 'Presupuestos')}</h2><button className="btn-link" onClick={() => navigate('/budget')}>{budget.anyBudget ? tr('Edit', 'Editar') : tr('Set budgets', 'Definir presupuestos')}</button></div>
            <div className="g11">
              {budget.anyBudget ? (
                <>
                  <div className="g11-pad h11-bhead">
                    <div className="h11-bt"><b className="money" data-testid="home-budget-left"><Money cents={Math.abs(budget.summary.remainingCents)} currency={cur} /></b><span>{budget.summary.remainingCents < 0 ? tr('over of', 'de más sobre') : tr('left of', 'quedan de')} <Money cents={budget.summary.budgetedCents} currency={cur} /></span></div>
                    {pace && words ? (
                      <>
                        <PaceChart pace={pace} flag={words.flag} under={words.under} testId="home-budget-pace"
                          label={tr(`${budget.totalPct}% of the budget spent, ${budget.monthPct}% of the month gone. ${words.line}`, `${budget.totalPct}% del presupuesto gastado, ${budget.monthPct}% del mes transcurrido. ${words.line}`)} />
                        <div className="h12-legend" aria-hidden><span><i className="k-now" />{formatMonthYear(today).split(' ')[0]}</span><span><i className="k-last" />{monthNameLong(pace.lastMonthLabel.m)}</span><span><i className="k-even" />{tr('Even pace', 'Ritmo parejo')}</span></div>
                        <p className={`h12-paceline ${words.under ? 'under' : 'over'}`} data-testid="home-pace-line">{words.line}</p>
                      </>
                    ) : null}
                  </div>
                  {/* Phase 12C: one ring per budget, what is left under it (tap for Budget) */}
                  <div className="h12-rings">
                    {budgeted.map((r) => {
                      const over = r.over;
                      const pct = r.budgetCents ? Math.min(100, Math.max(0, (r.spentCents / r.budgetCents) * 100)) : 0;
                      const C = 2 * Math.PI * 25;
                      return (
                        <button key={r.categoryId} className={`h12-ring ${over ? 'over' : ''}`} data-testid="home-budget-row" onClick={() => navigate('/budget')} aria-label={tr(`${r.name}: ${formatCents(Math.abs(r.remainingCents ?? 0), cur)} ${over ? 'over' : 'left'}, ${formatCents(r.spentCents, cur)} of ${formatCents(r.budgetCents ?? 0, cur)} spent`, `${r.name}: ${formatCents(Math.abs(r.remainingCents ?? 0), cur)} ${over ? 'de más' : 'restantes'}, ${formatCents(r.spentCents, cur)} gastados de ${formatCents(r.budgetCents ?? 0, cur)}`)} style={catStyle(r.categoryId)}>
                          <span className="h12-ring-pic" aria-hidden>
                            <svg className="ring" width="60" height="60" viewBox="0 0 60 60"><circle cx="30" cy="30" r="25" className="track" />{(over || pct > 0) && <circle cx="30" cy="30" r="25" className="fill" strokeDasharray={`${((over ? 100 : pct) / 100) * C} ${C}`} transform="rotate(-90 30 30)" />}</svg>
                            <CategoryIcon name={r.icon} size={20} />
                          </span>
                          <span className="h12-ring-amt num"><Money cents={Math.abs(r.remainingCents ?? 0)} currency={cur} /></span>
                          <span className="h12-ring-word">{over ? tr('over', 'de más') : tr('left', 'quedan')}</span>
                        </button>
                      );
                    })}
                  </div>
                  {notBudgeted.length > 0 && (
                    <>
                      <button className="g11-row g11-fold" aria-expanded={openOther} data-testid="home-not-budgeted" onClick={() => setOpenOther((v) => !v)}>
                        <span className="grow">{BUDGET_UI.notBudgeted} <span className="faint">· {notBudgeted.length}</span></span>
                        <b className="num"><Money cents={notBudgeted.reduce((a, r) => a + r.spentCents, 0)} currency={cur} /></b><ChevronDown size={18} className="chev" aria-hidden />
                      </button>
                      {openOther && <ul className="g11-sub">{notBudgeted.map((r) => <li key={r.categoryId}><span>{r.name}</span><span className="num"><Money cents={r.spentCents} currency={cur} /></span></li>)}</ul>}
                    </>
                  )}
                </>
              ) : (
                <div className="g11-pad h11-empty"><span>{tr('No budgets set yet.', 'Todavía no hay presupuestos.')}</span> <button className="btn-link" onClick={() => navigate('/budget')}>{tr('Set budgets', 'Definir presupuestos')}</button></div>
              )}
            </div>
          </section>
        </div>

        <div className="h11-col stagger">
          {/* 4. Bills and income this month: a checklist */}
          <section aria-labelledby="h-up" className="upcoming-card">
            <div className="g11-title"><h2 id="h-up">{tr('Bills and income', 'Pagos e ingresos')} <span className="faint">· {formatMonthYear(today).split(' ')[0]}</span></h2><span className="faint" data-testid="checklist-count">{tr(`${doneCount} of ${checklist.total} done`, `${doneCount} de ${checklist.total} listos`)}</span></div>
            <div className="g11">
              {pastDue.count > 0 && (
                <div className="g11-row past-due" data-testid="past-due">
                  <CircleAlert size={20} className="neg" aria-hidden />
                  <div className="grow"><div className="title">{PAST_DUE_TITLE}</div><div className="meta" data-testid="past-due-summary">{pastDue.count === 1 ? PAST_DUE_SUMMARY(1, formatWeekdayDate(pastDue.oldest!), pastDue.groups[0]!.name) : PAST_DUE_SUMMARY(pastDue.count, formatShortDate(pastDue.oldest!))}</div></div>
                  <button className="btn btn-secondary btn-sm" data-testid="past-due-review" aria-label={tr(`Review ${pastDue.count} past-due item${pastDue.count === 1 ? '' : 's'} in Planning`, `Revisar ${pastDue.count} ${pastDue.count === 1 ? 'elemento vencido' : 'elementos vencidos'} en Planificación`)} onClick={() => navigate('/planning#catch-up')}>{tr('Review', 'Revisar')}</button>
                </div>
              )}
              {checklist.total === 0 && d.upcomingLater.length === 0 && pastDue.count === 0 ? (
                <div className="g11-pad h11-empty-big">
                  <CalendarClock size={22} aria-hidden />
                  <div className="t-headline">{tr('Nothing scheduled', 'Nada programado')}</div>
                  <div className="t-callout muted">{tr(`No bills, paychecks or planned expenses through ${formatShortDate(d.upcomingLaterUntil)}.`, `No hay pagos, sueldos ni gastos planificados hasta el ${formatShortDate(d.upcomingLaterUntil)}.`)}</div>
                  <button className="btn btn-secondary btn-sm" onClick={() => navigate('/planning')}>{tr('Add a bill or income', 'Agregar un pago o ingreso')}</button>
                </div>
              ) : (
                <>
                  {toCome.length === 0 && <p className="g11-pad t-callout muted" data-testid="upcoming-none">{tr(`Nothing scheduled through ${formatShortDate(checklist.to)}.`, `Nada programado hasta el ${formatShortDate(checklist.to)}.`)}</p>}
                  <div data-testid="upcoming">
                    {toCome.map((u) => (
                      <div key={u.id} className="g11-row up-row h11-check">
                        {u.occurrence && u.status !== 'skipped' ? (
                          <button className="h11-tick" aria-label={`${u.isIncome ? tr('Record', 'Registrar') : tr('Mark paid', 'Marcar como pagado')}: ${u.label}`} title={u.isIncome ? tr('Record', 'Registrar') : tr('Mark paid', 'Marcar como pagado')}
                            onClick={() => ui.openAdd({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, amountCents: u.occurrence!.amountCents || undefined })} />
                        ) : <span className="h11-tick off" aria-hidden />}
                        <div className="grow up-main">
                          <div className="title">{u.label}</div>
                          <div className="meta"><span className="h12-rel" data-testid="checklist-when">{relativeDay(u.date, today)} ·</span> <span className="h11-wd">{formatWeekdayDate(u.date)}</span> {statusBadge(u)}{!u.affectsCash && <span> {tr('Charged to a card, not from cash', 'Se carga a una tarjeta, no sale del efectivo')}</span>}{u.coveredByEarlierPayment && <span data-testid="covered-earlier"> {FULL_BALANCE_COVERED}</span>}</div>
                        </div>
                        <span className={`up-amount num ${u.cents > 0 ? 'pos' : ''}`}>
                          {u.status === 'unknown' ? <span className="faint">{tr('Not set', 'Sin definir')}</span> : <>{u.status === 'estimated' && <span className="approx" aria-label={tr('about', 'aproximadamente')}>≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}
                        </span>
                      </div>
                    ))}
                  </div>
                  {doneCount > 0 && (
                    <>
                      {/* Phase 16 (owner-approved): Animate UI's Collapsible opens the fold with a height spring */}
                      <Collapsible.Root open={openDone} onOpenChange={setOpenDone}>
                      <Collapsible.Trigger asChild>
                      <button className="g11-row g11-fold" data-testid="checklist-done-toggle">
                        <span className="grow">{tr('Done', 'Listos')} <span className="faint">· {doneCount}</span></span><ChevronDown size={18} className="chev" aria-hidden />
                      </button>
                      </Collapsible.Trigger>
                      <Collapsible.Content>
                        <div data-testid="checklist-done">
                          {checklist.done.map((x) => (
                            <div key={x.key} className="g11-row h11-check done">
                              <span className={`h11-tick ${x.status === 'confirmed' ? 'on' : 'skip'}`} aria-hidden>{x.status === 'confirmed' && <Check size={15} strokeWidth={2.6} />}</span>
                              <div className="grow"><div className="title">{x.label}</div><div className="meta">{formatWeekdayDate(x.date)} · <span className={x.status === 'confirmed' ? 'pos' : 'faint'}>{x.status === 'skipped' ? (x.isIncome ? INCOME_STATUS_LABEL.skipped : OCCURRENCE_STATUS_LABEL.skipped) : x.isIncome ? INCOME_STATUS_LABEL.confirmed : OCCURRENCE_STATUS_LABEL.confirmed}</span></div></div>
                              <span className="num faint"><Money cents={x.cents} currency={cur} sign="always" /></span>
                            </div>
                          ))}
                        </div>
                      </Collapsible.Content>
                      </Collapsible.Root>
                    </>
                  )}
                  {later.shown.length > 0 && (
                    <>
                      <Collapsible.Root open={openLater} onOpenChange={setOpenLater}>
                      <Collapsible.Trigger asChild>
                      <button className="g11-row g11-fold" data-testid="upcoming-later-toggle">
                        <span className="grow">{UPCOMING_LATER_TITLE} <span className="faint">· {tr('through', 'hasta el')} {formatShortDate(later.until)}</span></span><ChevronDown size={18} className="chev" aria-hidden />
                      </button>
                      </Collapsible.Trigger>
                      <Collapsible.Content>
                      <div className="up-later" data-testid="upcoming-later">
                        <ul className="up-later-list">
                          {later.shown.map((u) => (
                            <li key={u.id}>
                              <span className="up-later-date">{formatShortDate(u.date)}</span>
                              <span className="up-later-name">{u.label}{u.status === 'estimated' && <span className="sr-only"> {tr('(estimated)', '(estimado)')}</span>}{!u.affectsCash && <span className="faint"> · {tr('card', 'tarjeta')}</span>}</span>
                              <span className={`num ${u.cents > 0 ? 'pos' : ''}`}>{u.status === 'unknown' ? <span className="faint">{tr('Not set', 'Sin definir')}</span> : <>{u.status === 'estimated' && <span className="approx" aria-hidden>≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}</span>
                            </li>
                          ))}
                        </ul>
                        <p className="hint up-later-more">
                          {later.more > 0 ? tr(`${later.more} more through ${formatShortDate(later.until)}. `, `${later.more} más hasta el ${formatShortDate(later.until)}. `) : tr(`Safe to Spend looks through ${formatShortDate(later.until)}. `, `Disponible para gastar mira hasta el ${formatShortDate(later.until)}. `)}
                          <button className="btn-link" onClick={() => navigate('/planning')}>{tr('See all in Planning', 'Ver todo en Planificación')}</button>
                        </p>
                      </div>
                      </Collapsible.Content>
                      </Collapsible.Root>
                    </>
                  )}
                </>
              )}
            </div>
            {toCome.length > 0 && <p className="hint h11-foot upcoming-note">{UPCOMING_NOTE}</p>}
          </section>

          {/* 5. Accounts: balances, the recorded balance they add up to, the projected month-end balance, Balance by day */}
          <section aria-labelledby="h-accounts" className="h11-accounts">
            <div className="g11-title"><h2 id="h-accounts">{tr('Accounts', 'Cuentas')}</h2><button className="btn-link" onClick={() => navigate('/settings#accounts')}>{tr('Edit', 'Editar')}</button></div>
            <div className="g11">
              {accounts.rows.length > 0 && (
                <ul className="h11-list" data-testid="balance-rows" aria-label={tr('Accounts', 'Cuentas')}>
                  {accounts.rows.map((r) => (
                    <li key={r.accountId} className="g11-row h11-acct">
                      <span className="grow h11-an">
                        {r.name}{r.archived && <span className="faint"> · {tr('archived', 'archivada')}</span>}
                        {r.pendingCents !== 0 && <span className="h11-pend">{tr('includes', 'incluye')} <Money cents={r.pendingCents} currency={cur} sign="always" /> {tr('pending', 'pendiente')}</span>}
                      </span>
                      <span className={`num ${r.kind === 'cash' && r.cents < 0 ? 'neg' : ''}`}>
                        {r.kind === 'card' ? (r.cents >= 0 ? <><Money cents={r.cents} currency={cur} /> <span className="faint">{tr('owed', 'adeudado')}</span></> : <><Money cents={-r.cents} currency={cur} /> <span className="faint">{tr('in credit', 'a favor')}</span></>) : <Money cents={r.cents} currency={cur} />}
                      </span>
                    </li>
                  ))}
                  {accounts.more > 0 && <li className="g11-row"><button className="btn-link" onClick={() => navigate('/settings#accounts')}>{tr(`${accounts.more} more account${accounts.more === 1 ? '' : 's'} in Settings`, `${accounts.more} ${accounts.more === 1 ? 'cuenta más' : 'cuentas más'} en Ajustes`)}</button></li>}
                </ul>
              )}
              <div className="g11-row h11-fig" data-testid="recorded-balance">
                <div className="grow"><div className="h11-fk">{TERMS.recordedBalance} <Why onExplain={ui.explain} ex={d.recordedBalanceExplanation} label={TERMS.recordedBalance} /></div>
                  <div className="h11-fs">{d.balances.cardOwedCents > 0 ? <>{tr('Across spendable accounts', 'En tus cuentas para gastar')} · <Money cents={d.balances.cardOwedCents} currency={cur} /> {TERMS.cardOwed.toLowerCase()}</> : tr('Across spendable accounts', 'En tus cuentas para gastar')}</div></div>
                <b className={`num ${d.balances.availableCashCents < 0 ? 'neg' : ''}`} data-testid="available-cash"><Money cents={d.balances.availableCashCents} currency={cur} animate /></b>
              </div>
              <div className="g11-row h11-fig">
                <div className="grow"><div className="h11-fk">{TERMS.projectedMonthEnd} <Why onExplain={ui.explain} ex={d.monthEnd.explanation} label={TERMS.projectedMonthEnd} /></div>
                  <div className="h11-fs" data-testid="month-end-delta"><Money cents={Math.abs(delta)} currency={cur} /> {tr(`${delta >= 0 ? 'more' : 'less'} than you have today, by ${formatShortDate(d.monthEnd.date)}.`, `${delta >= 0 ? 'más' : 'menos'} de lo que tienes hoy, al ${formatShortDate(d.monthEnd.date)}.`)}</div></div>
                <b className={`num ${d.monthEnd.cents < 0 ? 'neg' : ''}`} data-testid="month-end"><Money cents={d.monthEnd.cents} currency={cur} animate /></b>
              </div>
              {show.monthLow && (
                <div className="g11-row h11-fig" data-testid="lowest-month">
                  <div className="grow"><div className="h11-fk">{TERMS.lowestBalance} <Why onExplain={ui.explain} ex={d.lowestThroughMonthEnd.explanation} label={TERMS.lowestBalance} /></div><div className="h11-fs">{LOWEST_MONTH_SUB(formatShortDate(d.lowestThroughMonthEnd.date), formatShortDate(d.monthEnd.date))}</div></div>
                  <b className={`num ${d.lowestThroughMonthEnd.cents < 0 ? 'neg' : ''}`} data-testid="lowest"><Money cents={d.lowestThroughMonthEnd.cents} currency={cur} /></b>
                </div>
              )}
              {show.lowBeforeIncome && d.lowestBeforeNextIncome && (
                <div className="g11-row h11-fig" data-testid="lowest-before-income">
                  <div className="grow"><div className="h11-fk">{TERMS.lowestBeforeIncome} <Why onExplain={ui.explain} ex={d.lowestBeforeNextIncome.explanation} label={TERMS.lowestBeforeIncome} /></div><div className="h11-fs">{formatShortDate(d.lowestBeforeNextIncome.date)} · {tr('next income', 'próximo ingreso')} {formatShortDate(d.lowestBeforeNextIncome.nextIncome.date)}</div></div>
                  <b className={`num ${d.lowestBeforeNextIncome.cents < 0 ? 'neg' : ''}`}><Money cents={d.lowestBeforeNextIncome.cents} currency={cur} /></b>
                </div>
              )}
              {show.endOfDay && (
                <div className="g11-row h11-fig" data-testid="end-of-day">
                  <div className="grow"><div className="h11-fk">{TERMS.endOfDay} <Why onExplain={ui.explain} ex={d.endOfDay.explanation} label={TERMS.endOfDay} /></div><div className="h11-fs">{tr('After what is scheduled today', 'Después de lo programado para hoy')}</div></div>
                  <b className={`num ${d.endOfDay.cents < 0 ? 'neg' : ''}`}><Money cents={d.endOfDay.cents} currency={cur} /></b>
                </div>
              )}
              <button className="g11-row g11-link" data-testid="home-by-day" onClick={() => navigate('/balance')}><span className="grow">{tr('Balance by day', 'Saldo por día')}</span><ChevronRight size={18} className="chev" aria-hidden /></button>
              {currencyNotice && <p className="g11-pad hint bal-currency" data-testid="home-currency-note">{currencyNotice.title}. {currencyNotice.detail}</p>}
            </div>
          </section>

          {/* 6. Insights: one line, only when there is something */}
          {insightCount > 0 && (
            <section className="g11 home-insights" aria-label={DESTINATIONS.insights.title} data-testid="home-insights">
              <button className="g11-row g11-link" onClick={() => navigate('/insights')}><Lightbulb size={18} aria-hidden /><span className="grow">{INSIGHTS_HOME_LINE(insightCount)}</span><span className="sr-only">{tr('View Insights', 'Ver Análisis')}</span><ChevronRight size={18} className="chev" aria-hidden /></button>
            </section>
          )}

          {/* 7. Recent: the 3 newest, then All */}
          <section aria-labelledby="h-recent">
            <div className="g11-title"><h2 id="h-recent">{tr('Recent', 'Recientes')}</h2><button className="btn-link" onClick={() => navigate('/transactions')}>{tr('View all', 'Ver todo')}</button></div>
            <div className="g11">
              {recent.length === 0 ? (
                <div className="g11-pad">
                  <div className="t-callout">{tr('Nothing recorded yet. Add a purchase or import a statement.', 'Todavía no hay nada registrado. Agrega una compra o importa un estado de cuenta.')}</div>
                  <div className="row wrap" style={{ marginTop: 8 }}>
                    <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}>{TERMS.addTransaction}</button>
                    <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
                  </div>
                </div>
              ) : (
                <div className="list" data-testid="recent">
                  {recent.map((t) => {
                    const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
                    const r = recentRow(t, cat?.name);
                    const rowCur = recentRowCurrency(t, data.accounts, cur);
                    return (
                      <button key={t.id} className={`g11-row list-row ${isFresh(t.id) ? 'fresh' : ''}`} onClick={() => ui.openAdd({ editId: t.id })} aria-label={tr(`Edit ${t.merchant || t.kind}`, `Editar ${t.merchant || t.kind}`)}>
                        <span className={`cat-icon cc ${r.inflow ? 'inflow' : ''}`} aria-hidden style={!r.inflow && t.kind !== 'transfer' && !t.splits?.length ? catStyle(t.categoryId) : undefined}><CategoryIcon name={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} size={17} /></span>
                        <span className="grow" style={{ minWidth: 0 }}>
                          <span className="title" style={{ display: 'block' }}>{r.title}</span>
                          <span className="meta">{formatShortDate(t.date)} · <span className={`h12-pill ${t.categoryId && !r.inflow && t.kind !== 'transfer' ? '' : 'plain'}`} style={!r.inflow && t.kind !== 'transfer' && !t.splits?.length ? catStyle(t.categoryId) : undefined}>{r.meta}</span></span>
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

/** Headline figures shrink to fit their box when the amount is long (e.g. −$1,227,867.89 on a 320px phone), never clip. */
function fitChars(text: string): CSSProperties {
  return { ['--chars' as string]: String(Math.max(text.length, 8)) };
}

/**
 * "Why this number?" as an ⓘ beside a figure's name. Module level (not defined inside Home) so it keeps its identity
 * across renders: the dialog returns focus to this same button when it closes.
 */
function Why({ ex, label, testId, onExplain, pill }: { ex: Explanation; label: string; testId?: string; onExplain: (ex: Explanation) => void; pill?: boolean }) {
  return (
    <button className={pill ? 'why why-pill' : 'why'} aria-label={`${TERMS.whyThisNumber} ${label}`} title={TERMS.whyThisNumber} data-testid={testId} onClick={() => onExplain(ex)}>
      {pill ? <span aria-hidden>{tr('Why?', '¿Por qué?')}</span> : <Info size={15} aria-hidden />}
    </button>
  );
}
