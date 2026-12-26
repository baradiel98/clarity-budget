import { motion } from 'motion/react';
import { AlertTriangle, CalendarClock, Check, ChevronDown, ChevronRight, CircleAlert, Info, Lightbulb, ListChecks, MessageSquareText, Sparkles } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { backupDue, BANK_TODAY_UI, buildBalanceDay, buildBudgetView, buildHomeTimeline, buildHomeView, buildMonthChecklist, buildSkyDays, cardRows, catchUp, HOME_UI, nextUp, NEXT_UP_PHONE, NEXT_UP_WIDE, safeToSpendPerDay, TO_REVIEW_UI, toReviewCount, upcomingLaterPreview, warningsBesideCatchUp, type NextUpRow } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { DESTINATIONS, formatCents, formatLongWeekdayDate, FULL_BALANCE_COVERED, formatShortDate, formatWeekdayDate, INCOME_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, LOWEST_MONTH_SUB, OCCURRENCE_STATUS_LABEL, relativeDay, STATUS_HELP, TERMS, tr, UPCOMING_LATER_TITLE, UPCOMING_NOTE, weekdayShort } from '@clarity/shared';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { useInsightCount } from '../state/insights';
import { useMedia } from '../lib/media';
import { useRouter } from '../lib/router';
import { useData, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { PaceLine } from './PaceLine';
import { BudgetRing } from '../ui/BudgetRing';
import { Money } from '../ui/Money';
import { categoryColors } from '../ui/categoryColor';
import { LabelHelp, statusItems } from '../ui/LabelHelp';
import { SunArc } from '../ui/SunArc';
import { MovingRow, Rows, Unfold } from '../ui/Unfold';
import { Rolling, RollIn } from '../ui/Rolling';
import { POP } from '../lib/springs';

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
 * Home, Phase 23 (direction A, "Timeline", the owner's choice): 1. Safe to Spend with the days ahead drawn as a line
 * (paydays above, bills below, the lowest point); 2. what needs attention, only when there is something; 3. Next up
 * (what is still to come this month and the projected cash each leaves; selecting one opens Mark paid / Record);
 * 4. what is left in each budget; 5. Your bank should show (posted balances, card debt, and the other balances under
 * Balance details); 6. Insights. Recent transactions and the pace chart are on their own screens. Every figure is the
 * engine's own.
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
  const cards = useMemo(() => cardRows(d.balances), [d.balances]);
  const currencyNotice = useMemo(() => d.warnings.find((w) => w.id === 'currency'), [d.warnings]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  // Owner: "tell me how much money I am supposed to have the day I login": Balance by day for today, on Home
  const bank = useMemo(() => buildBalanceDay(data, today, today), [data, today]);
  const perDay = safeToSpendPerDay(sts, today);
  const budgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null), [budget]);
  const phone = useMedia('(max-width: 599px)');
  const afford = <button className={`h12-afford ${phone ? 'below' : ''}`} data-testid="home-afford" onClick={() => ui.openAfford()}>{TERMS.canIAfford}</button>;
  const [allRows, setAllRows] = useState(false);
  const [openDone, setOpenDone] = useState(false);
  const [openLater, setOpenLater] = useState(false);
  const doneCount = checklist.done.length;
  const limit = useMedia('(max-width: 1099px)') ? NEXT_UP_PHONE : NEXT_UP_WIDE;
  const rows = useMemo(() => nextUp(d, checklist.toCome.filter((u) => u.status !== 'overdue')), [d, checklist]); // past-due items are summarized in one line and reviewed in Planning
  const line = useMemo(() => buildHomeTimeline(d, today, cur), [d, today, cur]);
  const days = useMemo(() => buildSkyDays(data, d, today), [data, d, today]);
  const catStyle = (id: string | null | undefined): CSSProperties | undefined => (id && colors.get(id) ? ({ '--cc': colors.get(id) } as CSSProperties) : undefined);

  return (
    <div className="home11">
      <div className="page-head">
        <h1>{formatLongWeekdayDate(today)}</h1>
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

      {/* 1. Safe to Spend: the one blue card. The figure, a day's share with its qualification, and the days ahead as a line */}
      <section className={`g11 h11-sts h12-hero ${sts.cents < 0 ? 'short' : ''}`} aria-labelledby="h-sts" data-testid="sts-group">
        <div className="tl-head">
          <div className="tl-lead">
            <h2 id="h-sts">{TERMS.safeToSpend}</h2>
            <div className={`h11-hero money fit ${sts.cents < 0 ? 'short' : ''}`} style={fitChars((sts.cents < 0 ? `${TERMS.shortBy} ` : '') + formatCents(sts.cents < 0 ? sts.shortfallCents : sts.cents, cur))} data-testid="safe-to-spend">
              {sts.cents < 0 ? <>{TERMS.shortBy} <Money cents={sts.shortfallCents} currency={cur} splitCents /></> : <Money cents={sts.cents} currency={cur} splitCents />}
            </div>
            {/* Phase 64 (owner): a figure that changed says why, right under it */}
            {view.stsExplanation.notice && <p className="h11-means sts-notice" role="note" data-testid="sts-notice">{view.stsExplanation.notice}</p>}
            {sts.cents >= 0 && <p className="h11-means" data-testid="sts-means">{sts.reserveCents > 0 ? tr(`What you can spend after the bills ahead, keeping ${formatCents(sts.reserveCents, cur)} in reserve.`, `Lo que puedes gastar después de los pagos que vienen, dejando ${formatCents(sts.reserveCents, cur)} en reserva.`) : tr('What you can spend after the bills ahead.', 'Lo que puedes gastar después de los pagos que vienen.')}</p>}
            <p className="h11-cap">
              {sts.cents < 0 ? <span data-testid="sts-caption">{tr(`What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.`, `Lo programado supera lo que cubren tu efectivo y tu reserva hasta el ${formatShortDate(sts.horizonEnd)}.`)}</span> : (
                <>
                  {perDay && <><b className="num" data-testid="sts-per-day"><Money cents={perDay.cents} currency={cur} /> {tr('a day', 'al día')}</b>{sts.dependableIncome ? ' ' : '. '}</>}
                  <span className={sts.dependableIncome ? undefined : 'warn'} data-testid="sts-caption">{perDay && sts.dependableIncome ? HOME_UI.perDayThrough(sts.horizonEnd) : sts.caption}</span>
                </>
              )}
            </p>
          </div>
          <Why onExplain={ui.explain} ex={view.stsExplanation} label={TERMS.safeToSpend} testId="why-sts" pill />
        </div>
        <SunArc line={line} days={days} end={sts.horizonEnd} today={today} currency={cur} showLow={show.stsLow} />
          {sts.nextAfterNote && <p className="h11-note" data-testid="sts-next">{sts.nextAfterNote}</p>}
          {sts.excludedIncome.length > 0 && <p className="h11-note" data-testid="sts-excluded">{tr(`${sts.excludedIncome.length} income item${sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.`, sts.excludedIncome.length > 1 ? `${sts.excludedIncome.length} ingresos no se cuentan porque su monto es estimado, desconocido o aún no está registrado.` : '1 ingreso no se cuenta porque su monto es estimado, desconocido o aún no está registrado.')}</p>}
        {!phone && afford}
      </section>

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

      {/* Phase 22: imported categories to confirm */}
      {waiting > 0 && (
        <section className="g11" aria-label={TO_REVIEW_UI.title} data-testid="home-to-review">
          <button className="g11-row g11-link" onClick={() => navigate('/transactions/review')}><ListChecks size={18} aria-hidden /><span className="grow">{TO_REVIEW_UI.line(waiting)}</span><ChevronRight size={18} className="chev" aria-hidden /></button>
        </section>
      )}

      <div className="tl-cols stagger">
        {/* 3. Next up: what is still to come this month, and what each leaves. The whole row opens Mark paid / Record */}
        <section aria-labelledby="h-up" className="upcoming-card">
          <div className="g11-title"><h2 id="h-up">{HOME_UI.nextUp}</h2>{rows.some((r) => r.leavesCents !== null) && <span className="faint" aria-hidden>{HOME_UI.leaves}</span>}</div>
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
                {rows.length === 0 && <p className="g11-pad t-callout muted" data-testid="upcoming-none">{tr(`Nothing scheduled through ${formatShortDate(checklist.to)}.`, `Nada programado hasta el ${formatShortDate(checklist.to)}.`)}</p>}
                <div data-testid="upcoming"><Rows>{(allRows ? rows : rows.slice(0, limit)).map((r) => <MovingRow key={r.item.id}>{nextRow(r)}</MovingRow>)}</Rows></div>
                {rows.length > limit && <button className="g11-row g11-link" data-testid="next-up-more" aria-expanded={allRows} onClick={() => setAllRows((v) => !v)}>{allRows ? HOME_UI.fewer : HOME_UI.more(rows.length - limit)}</button>}
                <LabelHelp testId="status-help" items={statusItems((allRows ? rows : rows.slice(0, limit)).map((r) => r.item).filter((u) => u.status !== 'expected'), statusBadge)} />
                {doneCount > 0 && (
                  <>
                    <button className="g11-row g11-fold" data-testid="checklist-done-toggle" aria-expanded={openDone} onClick={() => setOpenDone((v) => !v)}>
                      <span className="grow">{tr('Done', 'Listos')} <span className="faint">· <Rolling text={String(doneCount)} /></span></span><ChevronDown size={18} className="chev" aria-hidden />
                    </button>
                    <Unfold open={openDone}>{() => (
                      <div data-testid="checklist-done">
                        <Rows>{checklist.done.map((x) => (
                          <MovingRow key={x.key} className="g11-row h11-check done">
                            <motion.span className={`h11-tick ${x.status === 'confirmed' ? 'on' : 'skip'}`} aria-hidden initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ ...POP, delay: 0.12 }}>{x.status === 'confirmed' && <Check size={15} strokeWidth={2.6} />}</motion.span>
                            <div className="grow"><div className="title">{x.label}</div><div className="meta">{formatWeekdayDate(x.date)} · <span className={x.status === 'confirmed' ? 'pos' : 'faint'}>{x.status === 'skipped' ? (x.isIncome ? INCOME_STATUS_LABEL.skipped : OCCURRENCE_STATUS_LABEL.skipped) : x.isIncome ? INCOME_STATUS_LABEL.confirmed : OCCURRENCE_STATUS_LABEL.confirmed}</span></div></div>
                            <span className="num faint"><Money cents={x.cents} currency={cur} sign="always" /></span>
                          </MovingRow>
                        ))}</Rows>
                      </div>
                    )}</Unfold>
                  </>
                )}
                {later.shown.length > 0 && (
                  <>
                    <button className="g11-row g11-fold" data-testid="upcoming-later-toggle" aria-expanded={openLater} onClick={() => setOpenLater((v) => !v)}>
                      <span className="grow">{UPCOMING_LATER_TITLE} <span className="faint">· {tr('through', 'hasta el')} {formatShortDate(later.until)}</span></span><ChevronDown size={18} className="chev" aria-hidden />
                    </button>
                    <Unfold open={openLater}>{() => (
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
                    )}</Unfold>
                  </>
                )}
              </>
            )}
          </div>
          {rows.length > 0 && <p className="hint h11-foot upcoming-note">{UPCOMING_NOTE}</p>}
          {/* the QA review (D4): on a phone what comes next is on the first screen, so this button is under it */}
          {phone && afford}
        </section>

        {/* 4. Budgets: what is left of each. The pace chart and categories without a budget are on Budget */}
        <section aria-labelledby="h-budget" data-testid="home-budget">
          {budget.anyBudget ? (
            <>
              <div className="g11-title">
                <h2 id="h-budget"><span data-testid="home-budget-left"><RollIn amount={formatCents(Math.abs(budget.summary.remainingCents), cur)} text={(budget.summary.remainingCents < 0 ? HOME_UI.overInBudgets : HOME_UI.leftInBudgets)(formatCents(Math.abs(budget.summary.remainingCents), cur))} /></span></h2>
                <span className="faint num"><RollIn amount={formatCents(budget.summary.budgetedCents, cur)} text={HOME_UI.ofTotal(formatCents(budget.summary.budgetedCents, cur))} /></span>
              </div>
              <PaceLine sts={sts} />
              <div className="g11 bud-rings">
                {budgeted.map((r) => {
                  const pct = r.over ? 100 : r.budgetCents ? Math.min(100, Math.max(0, (r.spentCents / r.budgetCents) * 100)) : 0;
                  return (
                    <button key={r.categoryId} className={`tl-bud ${r.over ? 'over' : ''}`} data-testid="home-budget-row" onClick={() => navigate('/budget')} aria-label={tr(`${r.name}: ${formatCents(Math.abs(r.remainingCents ?? 0), cur)} ${r.over ? 'over' : 'left'}, ${formatCents(r.spentCents, cur)} of ${formatCents(r.budgetCents ?? 0, cur)} spent`, `${r.name}: ${formatCents(Math.abs(r.remainingCents ?? 0), cur)} ${r.over ? 'de más' : 'restantes'}, ${formatCents(r.spentCents, cur)} gastados de ${formatCents(r.budgetCents ?? 0, cur)}`)} style={catStyle(r.categoryId)}>
                      <BudgetRing pct={pct} icon={r.icon} />
                      <span className="n">{r.name}</span>
                      <b className="num"><Money cents={Math.abs(r.remainingCents ?? 0)} currency={cur} />{r.over && <small> {tr('over', 'de más')}</small>}</b>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <div className="g11-title"><h2 id="h-budget">{tr('Budgets', 'Presupuestos')}</h2></div>
              <div className="g11"><div className="g11-pad h11-empty"><span>{tr('No budgets set yet.', 'Todavía no hay presupuestos.')}</span> <button className="btn-link" onClick={() => navigate('/budget')}>{tr('Set budgets', 'Definir presupuestos')}</button></div></div>
            </>
          )}
        </section>

        {/* 5. Your bank should show: each account's posted balance (what a bank app shows), cards with what is owed */}
        <section aria-labelledby="h-bank" className="h11-accounts" data-testid="bank-today">
          <div className="g11-title"><h2 id="h-bank">{BANK_TODAY_UI.title}</h2>{bank.accounts.length > 0 && <button className="btn-link" onClick={() => navigate('/balance')} data-testid="bank-today-check" aria-label={BANK_TODAY_UI.check}>{BANK_TODAY_UI.checkShort}</button>}</div>
          <div className="g11">
            <ul className="h11-list" aria-label={BANK_TODAY_UI.title}>
              {bank.accounts.map((a) => (
                <li key={a.accountId} className="g11-row h11-acct" data-testid={`bank-today-${a.accountId}`}>
                  <span className="grow h11-an">{a.name}{BANK_TODAY_UI.pending(a.pendingCents, a.currency) && <span className="h11-pend">{BANK_TODAY_UI.pending(a.pendingCents, a.currency)}</span>}</span>
                  <span className={`num ${(a.postedCents ?? 0) < 0 ? 'neg' : ''}`}>{a.postedCents === null ? '—' : <Money cents={a.postedCents} currency={a.currency} />}</span>
                </li>
              ))}
              {cards.map((r) => (
                <li key={r.accountId} className="g11-row h11-acct" data-testid={`bank-card-${r.accountId}`}>
                  <span className="grow h11-an">
                    {r.name}{r.archived && <span className="h11-pend">{tr('archived', 'archivada')}</span>}
                    {r.pendingCents !== 0 && <span className="h11-pend">{tr('includes', 'incluye')} <Money cents={r.pendingCents} currency={cur} sign="always" /> {tr('pending', 'pendiente')}</span>}
                  </span>
                  <span className="num"><Money cents={Math.abs(r.cents)} currency={cur} /> {r.cents >= 0 ? tr('owed', 'adeudado') : tr('in credit', 'a favor')}</span>
                </li>
              ))}
            </ul>
            {/* The other balances and their explanations: one tap away, on Home only */}
            <details className="bal-details" data-testid="balance-details">
              <summary className="g11-row"><span className="grow">{HOME_UI.details}<span className="h11-pend">{HOME_UI.detailsSub}</span></span><ChevronDown size={18} className="chev" aria-hidden /></summary>
              <div className="g11-row h11-fig" data-testid="recorded-balance">
                <div className="grow"><div className="h11-fk">{TERMS.recordedBalance} <Why onExplain={ui.explain} ex={d.recordedBalanceExplanation} label={TERMS.recordedBalance} /></div>
                  <div className="h11-fs">{d.balances.cardOwedCents > 0 ? <>{tr('Across spendable accounts', 'En tus cuentas para gastar')} · <Money cents={d.balances.cardOwedCents} currency={cur} /> {TERMS.cardOwed.toLowerCase()}</> : tr('Across spendable accounts', 'En tus cuentas para gastar')}</div></div>
                <b className={`num ${d.balances.availableCashCents < 0 ? 'neg' : ''}`} data-testid="available-cash"><Money cents={d.balances.availableCashCents} currency={cur} /></b>
              </div>
              <div className="g11-row h11-fig">
                <div className="grow"><div className="h11-fk">{TERMS.projectedMonthEnd} <Why onExplain={ui.explain} ex={d.monthEnd.explanation} label={TERMS.projectedMonthEnd} /></div>
                  <div className="h11-fs" data-testid="month-end-delta"><Money cents={Math.abs(delta)} currency={cur} /> {tr(`${delta >= 0 ? 'more' : 'less'} than you have today, by ${formatShortDate(d.monthEnd.date)}.`, `${delta >= 0 ? 'más' : 'menos'} de lo que tienes hoy, al ${formatShortDate(d.monthEnd.date)}.`)}</div></div>
                <b className={`num ${d.monthEnd.cents < 0 ? 'neg' : ''}`} data-testid="month-end"><Money cents={d.monthEnd.cents} currency={cur} /></b>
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
              <p className="g11-pad hint">{BANK_TODAY_UI.note} <button className="btn-link" onClick={() => navigate('/settings#accounts')}>{tr('Edit accounts', 'Editar cuentas')}</button></p>
            </details>
          </div>
        </section>
      </div>

      {/* 6. Insights: one line, only when there is something */}
      {insightCount > 0 && (
        <section className="g11 home-insights" aria-label={DESTINATIONS.insights.title} data-testid="home-insights">
          <button className="g11-row g11-link" onClick={() => navigate('/insights')}><Lightbulb size={18} aria-hidden /><span className="grow">{INSIGHTS_HOME_LINE(insightCount)}</span><span className="sr-only">{tr('View Insights', 'Ver Análisis')}</span><ChevronRight size={18} className="chev" aria-hidden /></button>
        </section>
      )}

      {/* Nothing recorded yet: how to start */}
      {!recent.length && (
        <section className="tl-start" aria-label={tr('Getting started', 'Para empezar')}>
          <p className="t-callout">{tr('Nothing recorded yet. Add a purchase or import a statement.', 'Todavía no hay nada registrado. Agrega una compra o importa un estado de cuenta.')}</p>
          <div className="row wrap">
            <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}>{TERMS.addTransaction}</button>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
          </div>
        </section>
      )}
    </div>
  );

  /** One item still to come: the day, the name, the amount, and what it leaves. Items with an occurrence open the dialog. */
  function nextRow({ item: u, leavesCents }: NextUpRow) {
    const canAct = !!u.occurrence && u.status !== 'skipped';
    const verb = u.isIncome ? tr('Record', 'Registrar') : tr('Mark paid', 'Marcar como pagado');
    const inner = (
      <>
        <span className="nx-day" aria-hidden><small>{weekdayShort(u.date)}</small><b>{Number(u.date.slice(8))}</b></span>
        <span className="nx-main" id={`nx-${u.id}`}>
          <span className="title">{u.label}</span>
          <span className="meta">
            <span className="sr-only"><span className="h12-rel" data-testid="checklist-when">{relativeDay(u.date, today)} ·</span> <span className="h11-wd">{formatWeekdayDate(u.date)}</span> </span>
            <span className={`up-amount num ${u.cents > 0 ? 'pos' : ''}`}>
              {u.status === 'unknown' ? tr('Not set', 'Sin definir') : <>{u.status === 'estimated' && <span className="approx" aria-label={tr('about', 'aproximadamente')}>≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}
            </span>
            {' '}{u.status === 'expected' ? <span className="sr-only">{statusBadge(u)}</span> : statusBadge(u)}
            {!u.affectsCash && <span> {tr('Charged to a card, not from cash', 'Se carga a una tarjeta, no sale del efectivo')}</span>}
            {u.coveredByEarlierPayment && <span data-testid="covered-earlier"> {FULL_BALANCE_COVERED}</span>}
          </span>
        </span>
        <span className={`nx-left num ${leavesCents !== null && leavesCents < 0 ? 'neg' : ''}`} id={`nxl-${u.id}`}>{leavesCents !== null && <><span className="sr-only">{HOME_UI.leaves} </span><Money cents={leavesCents} currency={cur} /></>}</span>
      </>
    );
    return canAct ? (
      <button className="g11-row up-row h11-check nx-row" aria-label={`${verb}: ${u.label}`} aria-describedby={`nx-${u.id} nxl-${u.id}`} title={verb}
        onClick={() => ui.openAdd({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, amountCents: u.occurrence!.amountCents || undefined })}>{inner}</button>
    ) : <div className="g11-row up-row h11-check nx-row">{inner}</div>;
  }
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
