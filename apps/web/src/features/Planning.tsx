import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, CalendarDays, CalendarPlus, ChevronDown, ChevronRight, FlaskConical, MoreHorizontal, Pause, Pencil, Play, Plus, Trash2 } from 'lucide-react';
import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { BALANCE_ON_DATE_MEANS, FULL_BALANCE_MEANS, PROJECTED_CASH_MEANS,
  catchUp, clearOccurrenceException, createRecurring, withRecordedActivity, deleteRecurring, engineInput, estimateNote, paidThisMonth, warningsBesideCatchUp, recurringAmountView, setOccurrenceException, setRecurringPaused, updateRecurring,
  type RecurringAmountView,
  type RecurringInput,
  nextPaydays, PLAN_DAYS_FIRST, PLAN_FOLD, PLAN_PAYDAYS_FIRST, planTotals, cardPaymentNotes, previewScheduleDates, itemWhen, scheduleProblem, CommandError } from '@clarity/data';
import {
  balanceOnDate, buildDailyLedger, buildDashboard, ledgerAccounts, ledgerDayExplanation, buildForecast, computeSafeToSpend, describeSchedule, nextScheduleDate, planningWindowEnd, type Occurrence,
  MOVED_FROM,
} from '@clarity/engine';
import {
  addDays, CATCHUP_ACTION_LABEL, INCOME_STATUS_LABEL, OCCURRENCE_STATUS_LABEL, STATUS_HELP, CATCHUP_COUNT, CATCHUP_DONE, CATCHUP_HINT, CATCHUP_TITLE, amountProblem, centsToDecimalString, LEDGER_ALL_CASH, LEDGER_COVER_BADGE, LEDGER_SHORTFALL_HINT, LEDGER_CARD_NOTE, LEDGER_DAY_HINT, LEDGER_DAY_LABEL, LEDGER_LOWEST, LEDGER_LOWEST_SHORT, LEDGER_OWED_START_SHORT, LEDGER_PENDING_IN_LATER, LEDGER_SHOW, LEDGER_START_INCLUDES_RECORDED, LEDGER_START_OF_DAY, LEDGER_START_SHORT, LEDGER_VIEW_TRANSACTIONS, endOfMonth, formatCents, formatShortDate, formatWeekdayDate, monthNameLong, PAID_DUE, PAID_EMPTY, PAID_HINT, PAID_TITLE, parseAmountInput, parseISO, TERMS, type RecurringAmount,
  type RecurringItem, type RecurringKind, type Schedule, type WeekendRule,
  WHATIF_ENTRY_HINT, WHATIF_TITLE,
  FULL_BALANCE_COVERED, relativeDay, tr, type Cents } from '@clarity/shared';
import { LowPointPanel } from './LowPoint';
import { CashOutlook } from './CashOutlook';
import { buildLowPointExplanation, LOW_SOURCE } from '@clarity/insights';
import { PageHero } from '../ui/PageHero';
import { checkScheduleProposal, nameRecognized, SCHEDULE_PROPOSAL_UI, type ScheduleProposal } from '@clarity/insights';
import { Link, useRouter } from '../lib/router';
import { useSave, useUndo } from '../state/changes';
import { useFieldErrors } from '../lib/fieldErrors';
import { useData, useRun, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { FormChanges } from '../ui/FormChanges';
import { useFormSync } from '../state/formSync';
import { Money } from '../ui/Money';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../ui/Toast';
import { AccountSelect, CategorySelect } from './AddTransaction';
import { STATUS_TONE } from './Home';

/** Visual V3: an item's basis (scheduled, estimated, planned, …) as quiet text under its name, with the same help text as the badges elsewhere. */
function statusText(u: { status: Occurrence['status'] | 'scheduled_tx'; isIncome: boolean }) {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const help = STATUS_HELP[u.status]?.(u.isIncome) ?? '';
  return <span className={`tl-status ${STATUS_TONE(u)}`} title={help} data-testid="tl-status">{label}<span className="sr-only">: {help}</span></span>;
}
import { WarningList } from '../ui/WarningList';
import { fitChars } from '../ui/fit';
import { LabelHelp, statusItems } from '../ui/LabelHelp';
import { useMedia } from '../lib/media';
import { SAME_BADGES } from '../lib/sameBadges';
import { MovingRow, Rows, Unfold } from '../ui/Unfold';

/** Phones: long lists show their first rows and the recurring lists start closed; wider screens show everything. */
const PHONE = '(max-width: 760px)';

type Group = 'income' | 'bills' | 'transfers';
const GROUP_KINDS: Record<Group, RecurringKind[]> = { income: ['income'], bills: ['bill', 'subscription'], transfers: ['transfer', 'savings'] };

export function Planning() {
  const data = useData();
  const { navigate } = useRouter(); // Phase 10M: Balance by day
  const { today } = useSession();
  const ui = useUi();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  // Phase 14 (owner-approved combined design): each scheduled item shows its category's coloured icon tile
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const recurringById = useMemo(() => new Map(data.recurring.map((r) => [r.id, r])), [data.recurring]);
  const catById = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const [target, setTarget] = useState(endOfMonth(today));
  const [edit, setEdit] = useState<{ item?: RecurringItem; kind: RecurringKind; once?: boolean } | null>(null);
  const [occAction, setOccAction] = useState<{ occ: Occurrence; action: 'move' | 'override' } | null>(null);
  const [menu, setMenu] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<RecurringItem | null>(null); // Phase 64 (review L14): asked first
  const [paidOpen, setPaidOpen] = useState(false);
  const phone = useMedia(PHONE);
  const [allDays, setAllDays] = useState(false);
  const [allPaydays, setAllPaydays] = useState(false);
  const [openGroups, setOpenGroups] = useState<Group[]>([]);
  // Actions menu (menu button pattern): focus moves into it, arrows move between items, Escape closes
  // and returns focus to the ··· button, Tab or a click outside closes it.
  const menuTrigger = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [about, setAbout] = useState(false);
  const closeMenu = (refocus = true) => { setMenu(null); if (refocus) menuTrigger.current?.focus(); };
  useEffect(() => {
    if (!menu) return;
    menuRef.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !menuTrigger.current?.contains(t)) setMenu(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [menu]);
  const onMenuKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitem]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const go = (k: number) => { e.preventDefault(); items[(k + items.length) % items.length]?.focus(); };
    if (e.key === 'ArrowDown') go(i + 1);
    else if (e.key === 'ArrowUp') go(i - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    else if (e.key === 'Tab') closeMenu(false);
  };

  const horizon = useMemo(() => planningWindowEnd(engineInput(data, today)), [data, today]);
  const stsScope = useMemo(() => computeSafeToSpend(engineInput(data, today)), [data, today]);
  // The complete warning list (Phase 4A.4.2): Home shows the first five and links here.
  const dash = useMemo(() => buildDashboard(engineInput(data, today)), [data, today]);
  // Phase 4B.4: per-item past-due warnings are listed (with their actions) in the catch-up review instead
  const allWarnings = useMemo(() => warningsBesideCatchUp(dash.warnings), [dash]);
  const pastDue = useMemo(() => catchUp(dash), [dash]);
  // show "All caught up" only after past-due items were resolved here (an empty review is simply not shown)
  const hadPastDue = useRef(pastDue.count > 0);
  if (pastDue.count > 0) hadPastDue.current = true;
  const catchUpRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#catch-up') catchUpRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  const warningsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === '#warnings') warningsRef.current?.scrollIntoView({ block: 'start' });
  }, []);
  const forecast = useMemo(
    () => buildForecast({ today, horizonEnd: horizon, accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, baseCurrency: cur, includeEstimatedIncome: true }),
    [data, today, horizon, cur],
  );
  const onDate = useMemo(() => balanceOnDate(engineInput(data, today), target), [data, today, target]);
  // Phase 5A: the schedule for all spendable cash (default) or one account, from the same forecast
  const [scope, setScope] = useState<string>('cash');
  const ledgerChoices = useMemo(() => ledgerAccounts(data.accounts, forecast), [data.accounts, forecast]);
  // Phase 5A.3 (F2): with only one account there is nothing to choose: show that account's own view (for a single
  // spendable account the figures are the same as all spendable cash), so its trail from the confirmed balance is there
  const scopeId = ledgerChoices.length === 1 ? ledgerChoices[0]!.id : scope !== 'cash' && ledgerChoices.some((a) => a.id === scope) ? scope : 'cash';
  const scopeAcct = data.accounts.find((a) => a.id === scopeId);
  const ledger = useMemo(() => buildDailyLedger(engineInput(data, today), scopeId === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scopeId }, { forecast }), [data, today, scopeId, forecast]);
  const scopeName = scopeAcct?.name ?? LEDGER_ALL_CASH;
  // Phase 10E: the low point leads the screen (the statement); the panel below explains it. Same view, built once.
  const low = useMemo(() => buildLowPointExplanation(ledger, scopeName), [ledger, scopeName]);
  const scopeCur = ledger.currency;
  const isCard = ledger.isCard;
  // Visual V3: each listed day's start and lowest point, straight from the ledger (the same figures Day details shows)
  const ledgerDay = useMemo(() => new Map(ledger.days.map((d) => [d.date, d])), [ledger]);
  // Visual V5: the combined view has no list of recorded transactions; its today Day details says they are in the balance and links to Transactions
  const dayDetails = (date: string) => { const ex = ledgerDayExplanation(engineInput(data, today), ledger, date, { forecast }); if (ex) ui.explain(scopeId === 'cash' ? withRecordedActivity(ex) : ex); };

  const timeline = useMemo(() => {
    if (scopeId !== 'cash') {
      // one account: the ledger's own entries (the effect on this account), plus what isn't counted and skipped items
      const skippedHere = forecast.occurrences.filter((o) => o.status === 'skipped' && (o.accountId === scopeId || o.toAccountId === scopeId));
      return ledger.days.map((d) => {
        const items: { key: string; label: string; cents: number; currency?: string; occ?: Occurrence; status: Occurrence['status'] | 'scheduled_tx' | 'excluded'; isIncome: boolean; covered?: number; overdrawn?: boolean; infoOnly?: boolean; earlier?: boolean }[] = d.entries.map((e) => ({
          key: e.eventId, label: e.label, cents: e.deltaCents, currency: scopeCur, ...(e.occurrence ? { occ: e.occurrence } : {}),
          ...(e.coveredCents ? { covered: e.coveredCents, overdrawn: e.basis === 'overdrawn' } : {}),
          // a full-balance payment an earlier one covers is counted, at $0 (with its note); other $0 entries are information only
          ...(e.coveredByEarlierPayment ? { earlier: true } : e.deltaCents === 0 ? { infoOnly: true } : {}),
          status: (e.basis === 'planned' ? 'scheduled_tx' : e.occurrence?.status ?? 'expected') as Occurrence['status'] | 'scheduled_tx',
          isIncome: e.deltaCents > 0,
        }));
        for (const e of d.notCounted) if (e.occurrence) items.push({ key: e.id, label: e.label, cents: 0, occ: e.occurrence, status: e.excluded === 'unknown_amount' ? 'unknown' : 'excluded', isIncome: true });
        for (const o of skippedHere) if (o.date === d.date) items.push({ key: `s:${o.key}`, label: o.name, cents: 0, occ: o, status: 'skipped', isIncome: o.kind === 'income' });
        return { date: d.date, end: d.endCents, items };
      }).filter((d) => d.items.length || d.date === today); // today always: its details show how the day starts
    }
    // An amount that isn't a cash effect is in the currency of the account it belongs to (Phase 4A.4.4).
    const ccy = (id?: string) => data.accounts.find((a) => a.id === id)?.currency ?? cur;
    const days: { date: string; end: number; items: { key: string; label: string; cents: number; currency?: string; occ?: Occurrence; status: Occurrence['status'] | 'scheduled_tx' | 'excluded'; isIncome: boolean; covered?: number; overdrawn?: boolean; infoOnly?: boolean; earlier?: boolean }[] }[] = [];
    const occByDate = new Map<string, Occurrence[]>();
    for (const o of forecast.occurrences) if (o.status === 'skipped' || o.status === 'overdue') occByDate.set(o.status === 'overdue' ? today : o.date, [...(occByDate.get(o.status === 'overdue' ? today : o.date) ?? []), o]);
    for (const d of forecast.days) {
      const items: (typeof days)[number]['items'] = d.events.map((e) => ({
        key: e.id,
        label: e.label,
        cents: e.coveredByEarlierPayment ? 0 : e.cashDeltaCents || (e.legs.find((l) => l.accountId === e.occurrence?.accountId)?.deltaCents ?? 0),
        currency: e.cashDeltaCents || e.coveredByEarlierPayment ? cur : ccy(e.occurrence?.accountId ?? e.legs[0]?.accountId),
        ...(e.coveredByEarlierPayment ? { earlier: true } : {}),
        ...(e.occurrence ? { occ: e.occurrence } : {}),
        status: (e.source === 'scheduled_tx' ? 'scheduled_tx' : e.source === 'hypothetical' ? 'expected' : e.occurrence?.status ?? 'expected') as Occurrence['status'] | 'scheduled_tx' | 'excluded',
        isIncome: e.occurrence?.kind === 'income' || (e.source === 'scheduled_tx' && e.legs[0]!.deltaCents > 0),
      }));
      for (const e of forecast.excludedEvents) if (e.date === d.date && e.occurrence) items.push({ key: e.id, label: e.label, cents: 0, occ: e.occurrence, status: e.excluded === 'unknown_amount' ? 'unknown' : 'excluded', isIncome: true });
      for (const o of occByDate.get(d.date) ?? []) if (o.status === 'skipped') items.push({ key: `s:${o.key}`, label: o.name, cents: 0, occ: o, status: 'skipped', isIncome: o.kind === 'income' });
      if (items.length || d.date === today) days.push({ date: d.date, end: d.endCashCents, items });
    }
    return days;
  }, [forecast, today, data.accounts, cur, scopeId, ledger, scopeCur]);

  const items = (g: Group) => data.recurring.filter((r) => GROUP_KINDS[g].includes(r.kind));
  const paydays = useMemo(() => nextPaydays(data, today), [data, today]); // Phase 10M: across every paycheck
  const totals = (g: Group) => planTotals(items(g), data.transactions, today);
  const cardNotes = useMemo(() => cardPaymentNotes(data, forecast), [data, forecast]);

  const occAct = async (o: Occurrence, act: 'skip' | 'unskip') => {
    const r = await saveNow((ctx) => (act === 'skip' ? setOccurrenceException(ctx, o, 'skip') : clearOccurrenceException(ctx, o)), { undoLabel: act === 'skip' ? tr(`Skipped ${o.name}`, `Se omitió ${o.name}`) : tr(`Restored ${o.name}`, `Se restauró ${o.name}`) });
    if (r.ok) toast({ message: act === 'skip' ? tr(`${o.name} on ${formatShortDate(o.date)} skipped`, `${o.name} del ${formatShortDate(o.date)} omitido`) : tr(`${o.name} restored`, `${o.name} restaurado`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    setMenu(null);
  };

  const remove = async (r: RecurringItem) => {
    const res = await saveNow((ctx) => deleteRecurring(ctx, r.id), { undoLabel: tr(`Deleted ${r.name}`, `Se eliminó ${r.name}`) });
    if (res.ok) toast({ message: tr(`${r.name} deleted. Past transactions are kept.`, `${r.name} eliminado. Los movimientos anteriores se conservan.`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
  };

  const paydayRow = (p: (typeof paydays)[number]) => (
    <div className="tr" key={`${p.recurringId}|${p.date}`}>
      <span className="n">{formatWeekdayDate(p.date)}<small>{p.name} · <span data-testid="payday-when">{relativeDay(p.date, today)}</span></small></span>
      <span className="c num pos">{p.basis === 'unknown' ? <span className="q">{tr('Not set', 'Sin definir')}</span> : <>{p.basis !== 'fixed' ? '≈' : ''}<Money cents={p.cents} currency={cur} sign="always" /></>}</span>
    </div>
  );
  const paydaysCard = paydays.length > 0 && (
    <section className="card tcard" aria-labelledby="h-paydays" data-testid="next-paydays">
      <div className="thead"><h2 className="t" id="h-paydays">{tr('Next paydays', 'Próximos días de pago')}</h2><span className="c">{tr('Amount', 'Monto')}</span></div>
      {(phone ? paydays.slice(0, PLAN_PAYDAYS_FIRST) : paydays).map(paydayRow)}
      {phone && <Unfold open={allPaydays}>{() => paydays.slice(PLAN_PAYDAYS_FIRST).map(paydayRow)}</Unfold>}
      {phone && paydays.length > PLAN_PAYDAYS_FIRST && (
        <button type="button" className="plan-more" aria-expanded={allPaydays} onClick={() => setAllPaydays((v) => !v)} data-testid="paydays-more">{allPaydays ? PLAN_FOLD.fewer() : PLAN_FOLD.paydays(paydays.length - PLAN_PAYDAYS_FIRST)}</button>
      )}
    </section>
  );

  // The QA review (D5): many estimates are said once above the list; each keeps its ≈
  const shownDays = phone && !allDays ? timeline.slice(0, PLAN_DAYS_FIRST) : timeline;
  const estimates = shownDays.reduce((n, d) => n + d.items.filter((it) => it.status === 'estimated').length, 0);
  const toldEst = estimates >= SAME_BADGES;
  // Phase 64 (review L13): the labels that are in view there, explained once under the list
  const told = shownDays.flatMap((d) => d.items).flatMap((it) => (it.status === 'excluded' || (toldEst && it.status === 'estimated') || (!it.occ && it.status === 'expected') ? [] : [{ status: it.status, isIncome: it.isIncome }]));

  const dayRow = (d: (typeof timeline)[number]) => {
    const ld = ledgerDay.get(d.date);
    // the lowest point is shown only where Day details shows it: below both the start and the end (not for cards)
    const low = ld && !isCard && ld.entries.length > 0 && ld.lowCents < Math.min(ld.startCents, ld.endCents) ? ld.lowCents : null;
    return (
    <div key={d.date} className="tl-day" data-testid="tl-day">
      <div className="tl-head">
        <h3 className="tl-date-h">
          <button type="button" className="tl-date" data-testid="day-details" aria-label={LEDGER_DAY_LABEL(formatWeekdayDate(d.date), scopeName)} onClick={() => dayDetails(d.date)}>
            {formatWeekdayDate(d.date)}<ChevronRight size={14} aria-hidden className="tl-chev" />
          </button>
          <span className="h14-rel" data-testid="tl-day-when">{relativeDay(d.date, today)}</span>
        </h3>
        <span className={`tl-end num ${!isCard && d.end < 0 ? 'neg' : ''}`} data-testid="tl-day-end"><span className="sr-only">{isCard ? tr('Owed at end of day: ', 'Adeudado al final del día: ') : tr('Projected balance at end of day: ', 'Saldo proyectado al final del día: ')}</span>{isCard && <span className="tl-end-k" aria-hidden>{tr('Owed', 'Adeudado')} </span>}<Money cents={isCard ? -d.end : d.end} currency={scopeCur} /></span>
      </div>
      {ld && (
        <div className="tl-range" data-testid="tl-day-range">
          <span data-testid="tl-day-start"><span aria-hidden>{isCard ? LEDGER_OWED_START_SHORT : LEDGER_START_SHORT} </span><span className="sr-only">{isCard ? tr(`${LEDGER_START_OF_DAY}, owed: `, `${LEDGER_START_OF_DAY}, adeudado: `) : `${LEDGER_START_OF_DAY}: `}</span><Money cents={isCard ? -ld.startCents : ld.startCents} currency={scopeCur} /></span>
          {low !== null && <span className={low < 0 ? 'neg' : ''} data-testid="tl-day-low"><span aria-hidden> · {LEDGER_LOWEST_SHORT} </span><span className="sr-only">, {LEDGER_LOWEST}: </span><Money cents={low} currency={scopeCur} /></span>}
        </div>
      )}
      {scopeId === 'cash' && d.date === today && (
        <p className="tl-recorded" data-testid="tl-recorded-note">
          {LEDGER_START_INCLUDES_RECORDED}{forecast.pendingCredits.length > 0 ? ` ${LEDGER_PENDING_IN_LATER}` : ''} <Link to="/transactions" data-testid="tl-recorded-link">{LEDGER_VIEW_TRANSACTIONS}</Link>
        </p>
      )}
      {d.items.map((it) => (
        <div key={it.key} className="tl-item" data-testid="tl-item">
          <Tile r={it.occ ? recurringById.get(it.occ.recurringId) : undefined} isIncome={it.isIncome} small />
          <span className="tl-label">
            <span style={{ textDecoration: it.status === 'skipped' ? 'line-through' : undefined }} className={`tl-name ${it.status === 'skipped' ? 'faint' : ''}`}>{it.label}</span>
            <span className="tl-meta">
              {it.status === 'excluded' ? <span className="tl-status warn">{tr('Estimated, not in Safe to Spend', 'Estimado, no incluido en Disponible para gastar')}</span> : toldEst && it.status === 'estimated' ? <span className="sr-only">{OCCURRENCE_STATUS_LABEL.estimated}: {STATUS_HELP.estimated(it.isIncome)}</span> : it.occ || it.status !== 'expected' ? statusText({ status: it.status as Occurrence['status'], isIncome: it.isIncome }) : null /* no schedule behind it (e.g. an overdrawn balance): no status, as before */}
              {it.occ?.movedFrom ? <span data-testid="tl-moved">{MOVED_FROM(it.occ.movedFrom)}</span> : null}
              {it.earlier ? <span className="faint t-footnote" data-testid="covered-earlier">{FULL_BALANCE_COVERED}</span> : null}
              {cardNotes.has(it.key) && !isCard ? <span className="tl-card-note" data-testid="tl-card-note">{cardNotes.get(it.key)}</span> : null}
              {it.covered ? <span className="badge warn wrap" data-testid="covered-badge">{LEDGER_COVER_BADGE(formatCents(it.covered, it.currency ?? cur), it.overdrawn)}</span> : null}
            </span>
          </span>
          <span className={`tl-amt num ${it.cents > 0 ? 'pos' : ''}`}>{it.status === 'unknown' || it.status === 'skipped' || it.infoOnly ? <span className="faint">{it.status === 'unknown' ? tr('Not set', 'Sin definir') : tr('Not counted', 'No se cuenta')}</span> : <>{it.status === 'estimated' && <span className="approx" aria-label={tr('about', 'aprox.')}>≈</span>}<Money cents={it.cents} currency={it.currency ?? cur} sign="always" /></>}</span>
          {it.occ ? (
            <span className="tl-act-cell">
              <button className="icon-btn tl-act" id={`act-${it.key}`} aria-label={tr(`Actions for ${it.label}`, `Acciones para ${it.label}`)} aria-haspopup="menu" aria-expanded={menu === it.key} onClick={(e) => { menuTrigger.current = e.currentTarget; setMenu(menu === it.key ? null : it.key); }}><MoreHorizontal size={16} /></button>
            {menu === it.key && (
              <div className="suggest" role="menu" aria-labelledby={`act-${it.key}`} ref={menuRef} onKeyDown={onMenuKey}>
                {it.status === 'skipped' ? (
                  <button role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); void occAct(it.occ!, 'unskip'); }}>{tr('Restore', 'Restaurar')}</button>
                ) : (
                  <>
                    <button role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); ui.openAdd({ occurrenceRef: { recurringId: it.occ!.recurringId, originalDate: it.occ!.originalDate }, occurrenceName: it.label, amountCents: it.occ!.amountCents || undefined }); }}>{it.isIncome ? tr('Record as received', 'Registrar como recibido') : tr('Mark paid', 'Marcar como pagado')}</button>
                    <button role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); void occAct(it.occ!, 'skip'); }}>{tr('Skip this one', 'Omitir esta vez')}</button>
                    <button role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); setOccAction({ occ: it.occ!, action: 'move' }); }}>{tr('Move date', 'Cambiar fecha')}</button>
                    <button role="menuitem" tabIndex={-1} onClick={() => { closeMenu(); setOccAction({ occ: it.occ!, action: 'override' }); }}>{tr('Change amount', 'Cambiar monto')}</button>
                  </>
                )}
              </div>
            )}
            </span>
          ) : <span className="tl-act" aria-hidden />}
        </div>
      ))}
    </div>
    );
  };

  return (
    <div>
      <PageHero
        title={TERMS.tabs.planning}
        label={tr('Forecast summary', 'Resumen del pronóstico')}
        actions={
          <div className="plan-actions">
            <button className="btn btn-secondary" onClick={() => setEdit({ kind: 'bill', once: true })}><CalendarPlus size={15} /> {tr('Planned expense', 'Gasto planeado')}</button>
            <button className="btn btn-primary" onClick={() => setEdit({ kind: 'bill' })}><Plus size={15} /> {tr('Add bill', 'Agregar factura')}</button>
          </div>
        }
      >
        {/* Phase 10E: the forecast's one headline figure for the scope shown below; the daily ledger's own figures */}
        {low.state === 'card' ? null : (
          <div className="plan-statement" data-testid="plan-statement">
            <div className="hero-figure">
              <div className="k">{low.state !== 'ready' ? tr(`Balance today · ${scopeName}`, `Saldo de hoy · ${scopeName}`) : low.low!.shortfall ? tr(`Projected below zero · ${scopeName}`, `Saldo proyectado bajo cero · ${scopeName}`) : tr(`Lowest projected balance · ${scopeName}`, `Saldo proyectado más bajo · ${scopeName}`)}</div>
              <div className={`v money ${low.state === 'ready' && low.low!.cents < 0 ? 'short' : ''}`} data-testid="plan-low" style={fitChars(formatCents(low.state === 'ready' ? low.low!.cents : low.startCents, low.currency))}>
                <Money cents={low.state === 'ready' ? low.low!.cents : low.startCents} currency={low.currency} splitCents />
              </div>
              {low.state === 'ready' && <div className="hero-sub" data-testid="plan-low-date">{low.low!.dateText}</div>}
            </div>
            <div className="hero-figures">
              {low.state === 'ready' && <div><div className="k">{tr('Today', 'Hoy')}</div><div className="v num" data-testid="plan-today"><Money cents={low.startCents} currency={low.currency} /></div></div>}
              <div><div className="k">{tr('Through', 'Hasta')}</div><div className="v">{formatShortDate(horizon)}</div></div>
            </div>
          </div>
        )}
        {/* Phase 10M: the balance the bank should show on any day (kept out of the header's two actions) */}
        <button className="btn-link by-day-link" onClick={() => navigate('/balance')} data-testid="plan-by-day"><CalendarDays size={15} aria-hidden /> {tr('Balance by day', 'Saldo por día')}</button>
      </PageHero>

      {/* Phase 11B: the runway, next income and cash chart, moved here from Home (owner-approved spec) */}
      <div style={{ marginBottom: 16 }}><CashOutlook data={data} today={today} d={dash} /></div>

      {(pastDue.count > 0 || hadPastDue.current) && (
        <section className="card catchup" id="catch-up" ref={catchUpRef} aria-labelledby="h-catch" data-testid="catch-up" style={{ marginBottom: 16 }}>
          <div className="card-head">
            <h2 className="card-title" id="h-catch">{CATCHUP_TITLE}{pastDue.count > 0 && <span className="faint" style={{ fontWeight: 500 }}> · {CATCHUP_COUNT(pastDue.count)}</span>}</h2>
          </div>
          {pastDue.count === 0 ? (
            <p className="t-callout muted" data-testid="catch-up-done" role="status" style={{ margin: 0 }}>{CATCHUP_DONE}</p>
          ) : (
            <>
              <p className="hint" style={{ marginTop: 0 }}>{CATCHUP_HINT}</p>
              <div className="catchup-groups">
                {pastDue.groups.map((g) => (
                  <div key={g.recurringId} className="catchup-group" role="group" aria-labelledby={`cu-${g.recurringId}`} data-testid="catch-up-group">
                    <h3 className="catchup-name" id={`cu-${g.recurringId}`}>{g.name}{g.items.length > 1 && <span className="faint">{tr(` · ${g.items.length} past due`, ` · ${g.items.length} vencido${g.items.length === 1 ? '' : 's'}`)}</span>}</h3>
                    <ul className="catchup-list">
                      {g.items.map((u) => {
                        const o = u.occurrence!;
                        const due = formatShortDate(u.date);
                        const verb = u.isIncome ? tr('Record', 'Registrar') : tr('Mark paid', 'Marcar como pagado');
                        return (
                          <li key={u.id} className="catchup-row" data-testid="catch-up-row">
                            <span className="catchup-date">{formatWeekdayDate(u.date)}</span>
                            <span className="catchup-status"><span className="badge" title={STATUS_HELP.overdue(u.isIncome)}>{(u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL).overdue}<span className="sr-only">: {STATUS_HELP.overdue(u.isIncome)}</span></span>{!u.affectsCash && <span className="faint t-footnote"> {tr('Charged to a card', 'Cargado a una tarjeta')}</span>}{u.coveredByEarlierPayment && <span className="faint t-footnote" data-testid="covered-earlier"> {FULL_BALANCE_COVERED}</span>}</span>
                            <span className={`catchup-amt num ${u.cents > 0 ? 'pos' : ''}`}>{o.amountBasis === 'unknown' ? <span className="faint">{tr('Not set', 'Sin definir')}</span> : <>{!u.coveredByEarlierPayment && o.amountBasis !== 'fixed' && o.amountBasis !== 'override' && o.amountBasis !== 'actual' && <span className="approx" aria-label={tr('about', 'aprox.')}>≈</span>}<Money cents={u.cents} currency={u.currency ?? cur} sign="always" /></>}</span>
                            <span className="catchup-acts">
                              <button className="btn btn-secondary btn-sm" aria-label={CATCHUP_ACTION_LABEL(verb, g.name, due)}
                                onClick={() => ui.openAdd({ occurrenceRef: { recurringId: o.recurringId, originalDate: o.originalDate }, occurrenceName: u.label, amountCents: o.amountCents || undefined })}>{verb}</button>
                              <button className="btn btn-ghost btn-sm" aria-label={CATCHUP_ACTION_LABEL(tr('Skip', 'Omitir'), g.name, due)} onClick={() => void occAct(o, 'skip')}>{tr('Skip', 'Omitir')}</button>
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
      {allWarnings.length > 0 && (
        <section className="card" id="warnings" ref={warningsRef} aria-labelledby="h-allwarn" data-testid="all-warnings" style={{ marginBottom: 16 }}>
          <div className="card-head"><h2 className="card-title" id="h-allwarn">{tr(`Needs attention · ${allWarnings.length}`, `Requiere atención · ${allWarnings.length}`)}</h2><span className="hint">{tr('Every warning from your forecast', 'Todas las alertas de tu pronóstico')}</span></div>
          <WarningList warnings={allWarnings} currency={cur} />
        </section>
      )}
      <div className="grid plan-grid">
        <section className="card" aria-labelledby="tl">
          <div className="card-head tl-card-head">
            <h2 className="card-title" id="tl">{tr(`Through ${formatShortDate(horizon)}`, `Hasta el ${formatShortDate(horizon)}`)}</h2>
            {/* Visual V3: the what-if entry sits on the forecast it changes */}
            <Link to="/what-if" className="btn btn-secondary btn-sm" data-testid="whatif-entry" title={WHATIF_ENTRY_HINT} aria-label={`${WHATIF_TITLE} ${WHATIF_ENTRY_HINT}`}><FlaskConical size={14} aria-hidden /> {WHATIF_TITLE}</Link>
          </div>
          {ledgerChoices.length > 1 && (
            <label className="row ledger-scope" style={{ gap: 8, marginBottom: 8 }}>
              <span className="t-footnote muted">{LEDGER_SHOW}</span>
              <select className="input" style={{ width: 'auto', minWidth: 0, maxWidth: '100%' }} value={scopeId} onChange={(e) => setScope(e.target.value)} data-testid="ledger-scope" aria-label={tr(`${LEDGER_SHOW}: account`, `${LEDGER_SHOW}: cuenta`)}>
                <option value="cash">{LEDGER_ALL_CASH}</option>
                {ledgerChoices.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived ? tr(' (archived)', ' (archivada)') : ''}</option>)}
              </select>
            </label>
          )}
          {isCard && <p className="hint" data-testid="ledger-card-note" style={{ marginTop: 0 }}>{LEDGER_CARD_NOTE}</p>}
          {scopeAcct && ledger.days.some((d) => d.entries.some((e) => e.coveredCents && e.basis !== 'overdrawn')) && <p className="hint" data-testid="ledger-shortfall-hint" style={{ marginTop: 0 }}>{LEDGER_SHORTFALL_HINT(scopeAcct.name)}</p>}
          <p className="hint" data-testid="timeline-scope" style={{ marginTop: 0 }}>
            {horizon === stsScope.horizonEnd
              ? tr(`Shows what's scheduled through ${formatShortDate(horizon)}, the end of the Safe to Spend forecast. Recurring items continue after that; see the lists.`, `Muestra lo programado hasta el ${formatShortDate(horizon)}, el final del pronóstico de Disponible para gastar. Los pagos recurrentes siguen después; consulta las listas.`)
              : tr(`Safe to Spend counts items through ${formatShortDate(stsScope.horizonEnd)}; items after that are shown here but not counted.`, `Disponible para gastar cuenta lo programado hasta el ${formatShortDate(stsScope.horizonEnd)}; lo posterior se muestra aquí pero no se cuenta.`)}
            {stsScope.nextAfterNote && horizon === stsScope.horizonEnd ? ` ${stsScope.nextAfterNote}` : ''}
          </p>
          <div className="inline-more forecast-about" data-testid="forecast-about">
            <button type="button" className="inline-more-toggle" data-testid="forecast-about-toggle" aria-expanded={about} onClick={() => setAbout((v) => !v)}><ChevronRight size={14} className="chev" aria-hidden /> {tr('About this forecast', 'Acerca de este pronóstico')}</button>
            <Unfold open={about}>{() => <>
            <p className="hint tl-what" data-testid="tl-what">{scopeId === 'cash' ? PROJECTED_CASH_MEANS() : isCard ? tr(`Amount owed on ${scopeName} at the end of each day.`, `Monto adeudado en ${scopeName} al final de cada día.`) : tr(`Projected balance of ${scopeName} at the end of each day.`, `Saldo proyectado de ${scopeName} al final de cada día.`)} {LEDGER_DAY_HINT('Select')}</p>
            <p className="hint">{LOW_SOURCE}</p>
            </>}</Unfold>
          </div>
          {/* Phase 6C: what leads to the lowest point, for the scope chosen above (the ledger's own figures) */}
          <LowPointPanel v={low} scopeName={scopeName} onDayDetails={dayDetails} fold={phone} />
          {!timeline.some((d) => d.items.length) && <div className="empty"><div>{tr('Nothing scheduled yet.', 'Aún no hay nada programado.')}</div></div>}
          {timeline.length > 0 && (
            <div className="list" data-testid="timeline">
              {toldEst && <p className="tl-est-note" data-testid="tl-est-note">{tr(`≈ marks ${estimates} estimates. They count in these balances; record the real amount when it happens.`, `≈ marca ${estimates} estimados. Cuentan en estos saldos; registra el monto real cuando ocurra.`)}</p>}
              {(phone ? timeline.slice(0, PLAN_DAYS_FIRST) : timeline).map(dayRow)}
              {phone && <Unfold open={allDays}>{() => timeline.slice(PLAN_DAYS_FIRST).map(dayRow)}</Unfold>}
              <LabelHelp testId="tl-label-help" items={statusItems(told, statusText)} />
            </div>
          )}
          {phone && timeline.length > PLAN_DAYS_FIRST && (
            <button type="button" className="plan-more" aria-expanded={allDays} onClick={() => setAllDays((v) => !v)} data-testid="tl-more">{allDays ? PLAN_FOLD.fewer() : PLAN_FOLD.days(timeline.length - PLAN_DAYS_FIRST, formatShortDate(horizon))}</button>
          )}
        </section>

        <div className="stack" style={{ alignContent: 'start' }}>
          <section className="card" aria-labelledby="bod">
            <h2 className="card-title" id="bod">{tr('Balance on a date', 'Saldo en una fecha')}</h2>
            <input className="input" type="date" min={today} value={target} onChange={(e) => setTarget(e.target.value || today)} aria-label={tr('Date', 'Fecha')} />
            <div className="metric money" data-testid="balance-on-date"><Money cents={onDate.cents} currency={cur} /></div>
            <div className="t-footnote muted">{BALANCE_ON_DATE_MEANS(formatShortDate(onDate.date))}</div>
            <button className="btn-link" style={{ marginTop: 8 }} onClick={() => ui.explain(onDate.explanation)}>{TERMS.whyThisNumber}</button>
          </section>
          {phone && paydaysCard}
          {paidSection()}
          {(['income', 'bills', 'transfers'] as Group[]).map((g) => {
            // an empty list stays open: its text says what the forecast assumes
            const foldable = phone && items(g).length > 0;
            const open = !foldable || openGroups.includes(g);
            const name = g === 'income' ? tr('Income', 'Ingresos') : g === 'bills' ? tr('Bills & subscriptions', 'Facturas y suscripciones') : tr('Transfers & savings', 'Transferencias y ahorro');
            const addKind = g === 'income' ? 'income' : g === 'bills' ? 'bill' : 'savings';
            return (
            <Fragment key={g}>
            <section className="card" aria-labelledby={`g-${g}`}>
              {foldable ? (
                <h2 className="card-title paid-head" id={`g-${g}`}>
                  <button type="button" className="paid-toggle plan-fold" aria-expanded={open} aria-controls={`gl-${g}`} onClick={() => setOpenGroups((v) => (v.includes(g) ? v.filter((x) => x !== g) : [...v, g]))} data-testid={`plan-fold-${g}`}>
                    <span>{name}<small>{PLAN_FOLD.items(items(g).length)}{totals(g).monthlyCents > 0 ? ` · ${PLAN_FOLD.monthly(formatCents(totals(g).monthlyCents, cur))}${totals(g).without ? `, ${totals(g).without}` : ''}` : ''}</small></span>
                    <ChevronDown size={16} className={`chev ${open ? 'open' : ''}`} aria-hidden />
                  </button>
                </h2>
              ) : (
                <div className="card-head">
                  <h2 className="card-title" id={`g-${g}`}>{name}</h2>
                  <button className="btn btn-ghost btn-sm" onClick={() => setEdit({ kind: addKind })}><Plus size={14} /> {tr('Add', 'Agregar')}</button>
                </div>
              )}
              <Unfold open={open}>{() => items(g).length === 0 ? (
                <div className="t-callout muted">{g === 'income' ? tr('No income added. Your forecast assumes no money coming in.', 'No hay ingresos. Tu pronóstico supone que no entra dinero.') : g === 'bills' ? tr('No bills yet.', 'Aún no hay facturas.') : tr('No scheduled transfers. Add a savings transfer or a card payment.', 'No hay transferencias programadas. Agrega una transferencia a ahorro o un pago de tarjeta.')}</div>
              ) : (
                <div id={`gl-${g}`}>
                  <div className="list">
                    <Rows>{items(g).map((r) => <MovingRow key={r.id}><ItemRow r={r} /></MovingRow>)}</Rows>
                  </div>
                  {g === 'income' && <button type="button" className="tadd" onClick={() => setEdit({ kind: 'income' })} data-testid="add-paycheck"><Plus size={16} /> {tr('Add paycheck', 'Agregar sueldo')}</button>}
                  {foldable && g !== 'income' && <button type="button" className="tadd" onClick={() => setEdit({ kind: addKind })} data-testid={`plan-add-${g}`}><Plus size={16} /> {tr('Add', 'Agregar')}</button>}
                  {totals(g).monthlyCents > 0 && (!foldable || g === 'bills' || totals(g).notes.length > 0) && (
                    <div className="plan-total" data-testid={`plan-total-${g}`}>
                      <div className="row between">
                        <span>{tr('About', 'Aprox.')} <Money cents={totals(g).monthlyCents} currency={cur} /> {tr('a month', 'al mes')}</span>
                        {g === 'bills' && <span><Money cents={totals(g).annualCents} currency={cur} /> {tr('a year', 'al año')}</span>}
                      </div>
                      {totals(g).notes.map((n) => <p key={n}>{n}</p>)}
                    </div>
                  )}
                </div>
              )}</Unfold>
            </section>
            {g === 'income' && !phone && paydaysCard}
            </Fragment>
            );
          })}
        </div>
      </div>

      {edit && <RecurringDialog item={edit.item} kind={edit.kind} once={edit.once ?? false} onClose={() => setEdit(null)} />}
      {deleting && (
        <Dialog nothingToLose title={tr(`Delete ${deleting.name}?`, `¿Eliminar ${deleting.name}?`)} onClose={() => setDeleting(null)}
          footer={<><button className="btn btn-ghost" onClick={() => setDeleting(null)}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-danger" data-testid="delete-item-confirm" onClick={() => { const r = deleting; setDeleting(null); void remove(r); }}>{tr('Delete', 'Eliminar')}</button></>}>
          <p className="t-callout" style={{ margin: 0 }}>{tr('It leaves your plan and stops counting in your balances ahead and in Safe to Spend. Past transactions are kept.', 'Sale de tu plan y deja de contarse en tus próximos saldos y en Disponible para gastar. Los movimientos anteriores se conservan.')}</p>
        </Dialog>
      )}
      {occAction && <OccurrenceDialog occ={occAction.occ} action={occAction.action} onClose={() => setOccAction(null)} />}
    </div>
  );

  /**
   * Phase 4B.3: scheduled items a linked transaction settled this month (shared `paidThisMonth`: the engine's own
   * "confirmed" occurrences, once each). Collapsed by default so it never crowds the schedule; each row opens its
   * transaction in the normal Edit form.
   */
  function paidSection() { // a plain function: a component declared in here would be rebuilt at every render, never opened
    const paid = paidThisMonth(data, today);
    const month = monthNameLong(parseISO(today).m);
    return (
      <section className="card paid" aria-labelledby="h-paid" data-testid="paid-history">
        <h2 className="card-title paid-head" id="h-paid">
          <button type="button" className="paid-toggle" aria-expanded={paidOpen} aria-controls="paid-list" onClick={() => setPaidOpen((v) => !v)} data-testid="paid-toggle">
            <span>{PAID_TITLE}</span>
            <span className="muted t-footnote" data-testid="paid-count">{paid.entries.length === 0 ? tr('None yet', 'Ninguno aún') : tr(`${paid.entries.length} item${paid.entries.length === 1 ? '' : 's'}`, `${paid.entries.length} elemento${paid.entries.length === 1 ? '' : 's'}`)}</span>
            <ChevronDown size={16} className={`chev ${paidOpen ? 'open' : ''}`} aria-hidden />
          </button>
        </h2>
        <Unfold open={paidOpen}>{() => (
          <div id="paid-list">
            {paid.entries.length === 0 ? (
              <p className="t-callout muted" data-testid="paid-empty" style={{ margin: '10px 0 0' }}>{PAID_EMPTY(month)}</p>
            ) : (
              <>
                <p className="hint" style={{ margin: '8px 0 4px' }}>{PAID_HINT(month, 'Select')}</p>
                <ul className="paid-list" aria-label={PAID_TITLE}>
                  {paid.entries.map((e) => {
                    const verb = e.kind === 'income' ? tr('Received', 'Recibido') : tr('Paid', 'Pagado');
                    const where = e.toAccountName ? `${e.accountName} → ${e.toAccountName}` : e.accountName;
                    const due = e.dueDate !== e.paidDate ? PAID_DUE(formatShortDate(e.dueDate)) : null;
                    const amount = formatCents(e.amountCents, e.currency, { sign: 'always' });
                    return (
                      <li key={e.key}>
                        <button type="button" className="paid-row" data-testid="paid-row" onClick={(ev) => ui.openTx(e.tx.id, ev.currentTarget)}
                          aria-label={tr(`${e.name}. ${verb} ${formatShortDate(e.paidDate)}${due ? `, ${due}` : ''}. ${amount}, ${where}. ${e.statusLabel}. Open the transaction.`, `${e.name}. ${verb} ${formatShortDate(e.paidDate)}${due ? `, ${due}` : ''}. ${amount}, ${where}. ${e.statusLabel}. Abrir el movimiento.`)}>
                          <span className={`cat-icon paid-icon ${e.kind === 'income' ? 'inflow' : ''}`} aria-hidden>{e.kind === 'income' ? <ArrowDownLeft size={14} /> : e.toAccountName ? <ArrowLeftRight size={14} /> : <ArrowUpRight size={14} />}</span>
                          <span className="paid-main">
                            <span className="title">{e.name}</span>
                            <span className="meta">{verb} {formatShortDate(e.paidDate)}{due ? ` · ${due}` : ''} · {where}</span>
                            <span className={`badge ${e.pending ? 'warn' : ''}`} data-testid="paid-status">{e.statusLabel}</span>
                          </span>
                          <span className={`paid-amt num ${e.amountCents > 0 ? 'pos' : ''}`}>{amount}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}</Unfold>
      </section>
    );
  }

  /** Phase 14: a scheduled item's tile: income green, a category's icon in its colour, else a transfer or outflow arrow. */
  function Tile({ r, isIncome, small }: { r: RecurringItem | undefined; isIncome: boolean; small?: boolean }) {
    const cat = r?.categoryId ? catById.get(r.categoryId) : undefined;
    const color = !isIncome && cat ? colors.get(cat.id) : undefined;
    const size = small ? 14 : 16;
    return (
      <span className={`cat-icon ${small ? 'tl-icon' : ''} ${isIncome ? 'inflow' : ''} ${color ? (small ? 'tl-cc' : 'cc') : ''}`} style={color ? ({ '--cc': color } as CSSProperties) : undefined} aria-hidden data-testid="plan-tile">
        {isIncome ? <ArrowDownLeft size={size} /> : cat ? <CategoryIcon name={cat.icon} size={size} /> : r && (r.kind === 'transfer' || r.kind === 'savings') ? <ArrowLeftRight size={size} /> : <ArrowUpRight size={size} />}
      </span>
    );
  }

  function ItemRow({ r }: { r: RecurringItem }) {
    const when = itemWhen(r, data, today); // Phase 63: one that isn't counted says so
    const isIncome = r.kind === 'income';
    const view = recurringAmountView(r, data.transactions);
    return (
      <div className="item-row">
        <Tile r={r} isIncome={isIncome} />
        <div>
          <div className="title" style={{ fontWeight: 500 }}>{r.name} {r.paused && <span className="badge">{tr('Paused', 'En pausa')}</span>}</div>
          <div className="hint">{describeSchedule(r.schedule)}{when && <> · <span className={when.counted ? 'nowrap' : 'warn'} data-testid="item-when">{when.text}</span>{when.relative && <> <span className="h14-rel nowrap" data-testid="item-next-when">· {when.relative}</span></>}</>}</div>
          {view.kind === 'estimate' && <div className="hint" data-testid="estimate-note">{estimateNote(view, (c) => formatCents(c, cur))}</div>}
          {view.kind === 'card_full_balance' && <div className="hint" data-testid="full-balance-note">{FULL_BALANCE_MEANS()}</div>}
        </div>
        <div>
          <div className="amt num">{amountLabel(view)}</div>
          <div className="actions">
            <button className="icon-btn" aria-label={tr(`Edit ${r.name}`, `Editar ${r.name}`)} title={tr('Edit', 'Editar')} onClick={() => setEdit({ item: r, kind: r.kind })}><Pencil size={16} /></button>
            <button className="icon-btn" aria-label={r.paused ? tr(`Resume ${r.name}`, `Reanudar ${r.name}`) : tr(`Pause ${r.name}`, `Pausar ${r.name}`)} title={r.paused ? tr('Resume', 'Reanudar') : tr('Pause', 'Pausar')} onClick={() => void saveNow((ctx) => setRecurringPaused(ctx, r.id, !r.paused))}>{r.paused ? <Play size={16} /> : <Pause size={16} />}</button>
            <button className="icon-btn apart" aria-label={tr(`Delete ${r.name}`, `Eliminar ${r.name}`)} title={tr('Delete', 'Eliminar')} onClick={() => setDeleting(r)}><Trash2 size={16} /></button>
          </div>
        </div>
      </div>
    );
  }

  /** Same estimate treatment as Upcoming: ≈ before the amount the forecast actually uses. */
  function amountLabel(v: RecurringAmountView) {
    if (v.kind === 'unknown') return <span className="faint">{tr('Amount unknown', 'Monto desconocido')}</span>;
    if (v.kind === 'card_full_balance') return <span className="muted">{tr('Full balance', 'Saldo total')}</span>;
    return <>{v.kind === 'estimate' && <span className="approx" aria-label={tr('about', 'aprox.')}>≈</span>}<Money cents={v.forecastCents} currency={cur} /></>;
  }
}

type FreqUI = 'once' | 'weekly' | 'biweekly' | 'twice' | 'monthly' | 'quarterly' | 'yearly';

function scheduleToUi(s: Schedule | undefined, fallbackDate: string): { freq: FreqUI; date: string; lastDay: boolean; d1: string; d2: string } {
  const base = { date: fallbackDate, lastDay: false, d1: '1', d2: '15' };
  if (!s) return { ...base, freq: 'monthly' };
  switch (s.freq) {
    case 'once': return { ...base, freq: 'once', date: s.date };
    case 'every_n_days': return { ...base, freq: 'weekly', date: s.anchor };
    case 'weekly': return { ...base, freq: s.interval === 2 ? 'biweekly' : 'weekly', date: nextScheduleDate(s, fallbackDate) ?? s.anchor };
    case 'twice_monthly': return { ...base, freq: 'twice', d1: String(s.day1), d2: String(s.day2) };
    case 'monthly': return { ...base, freq: s.interval === 3 ? 'quarterly' : s.interval === 12 ? 'yearly' : 'monthly', date: nextScheduleDate(s, fallbackDate) ?? s.anchor, lastDay: s.day === 'last' };
  }
}

/** Phase 56: what a budget PDF says about something that isn't in Planning yet; `input` is what was already written here for it. */
export interface RecurringDraft { kind: RecurringKind; name: string; amountCents: Cents; categoryId: string | null; every: 'week' | 'two-weeks' | 'half-month' | 'month' | 'quarter' | 'year'; dueDay?: number; toAccountId?: string; notes: string[]; input?: RecurringInput }
const DRAFT_FREQ: Record<RecurringDraft['every'], FreqUI> = { week: 'weekly', 'two-weeks': 'biweekly', 'half-month': 'twice', month: 'monthly', quarter: 'quarterly', year: 'yearly' };
/** The form's fields for it. A date is filled in only when the PDF names the day; otherwise it stays empty for the person. */
function draftToUi(d: RecurringDraft, today: string) {
  if (d.input) return scheduleToUi(d.input.schedule, today);
  const date = d.dueDay && d.every === 'month' ? nextScheduleDate({ freq: 'monthly', interval: 1, day: d.dueDay, anchor: today }, today) ?? '' : '';
  return { freq: DRAFT_FREQ[d.every], date, lastDay: false, d1: '1', d2: '15' };
}

/**
 * The scheduled-item form (Planning). Phase 8D: with `proposal` it opens prefilled from a repeated payment found in the
 * records (Insights › Add to Planning); every field stays editable, nothing is saved until Save, and the proposal is
 * checked again against the current records first (`checkScheduleProposal`).
 * Phase 56: with `draft` it is filled from a budget PDF and hands back what was written (`onDraft`); the PDF page saves it with everything else.
 */
export function RecurringDialog({ item, kind: initialKind, once, onClose, proposal, onSaved, draft: from, onDraft }: { draft?: RecurringDraft; onDraft?: (input: RecurringInput) => void; item?: RecurringItem; kind: RecurringKind; once: boolean; onClose: () => void; proposal?: ScheduleProposal; onSaved?: (name: string) => void }) {
  const data = useData();
  const { store } = useStore();
  const { today } = useSession();
  const cur = proposal?.currency ?? data.settings.baseCurrency;
  const ui0 = proposal ? { freq: proposal.freq as FreqUI, date: proposal.nextDate, lastDay: proposal.lastDay, d1: '1', d2: '15' } : from ? draftToUi(from, today) : scheduleToUi(item?.schedule, addDays(today, 7));
  const old = from?.input;
  const [kind, setKind] = useState<RecurringKind>(item?.kind ?? old?.kind ?? proposal?.kind ?? initialKind);
  const [name, setName] = useState(item?.name ?? old?.name ?? from?.name ?? proposal?.name ?? '');
  const [accountId, setAccountId] = useState(item?.accountId ?? old?.accountId ?? (proposal ? proposal.accountId ?? '' : data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable)?.id ?? ''));
  const [toAccountId, setToAccountId] = useState(item?.toAccountId ?? old?.toAccountId ?? from?.toAccountId ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? (old ? old.categoryId : from ? from.categoryId : proposal ? proposal.categoryId : initialKind === 'income' ? 'cat_paycheck' : null));
  const [amountType, setAmountType] = useState<RecurringAmount['type']>(item?.amount.type ?? old?.amount.type ?? proposal?.amount.type ?? 'fixed');
  const [amount, setAmount] = useState(item && 'cents' in item.amount ? centsToDecimalString(item.amount.cents) : old ? ('cents' in old.amount ? centsToDecimalString(old.amount.cents) : '') : from ? centsToDecimalString(from.amountCents) : proposal ? centsToDecimalString(proposal.amount.cents) : '');
  const [freq, setFreq] = useState<FreqUI>(once ? 'once' : ui0.freq);
  // Phase 62 (review M10): a one-time expense has no day until one is chosen; a made-up one looked like a rule
  const [date, setDate] = useState(once && !item && !old ? '' : ui0.date);
  const [lastDay, setLastDay] = useState(ui0.lastDay);
  const [confirmNeeded, setConfirmNeeded] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [planned, setPlanned] = useState(false);
  const { navigate } = useRouter();
  const [d1, setD1] = useState(ui0.d1);
  const [d2, setD2] = useState(ui0.d2);
  const [weekendRule, setWeekendRule] = useState<WeekendRule>(item?.weekendRule ?? old?.weekendRule ?? 'none');
  const [endDate, setEndDate] = useState(item?.endDate ?? old?.endDate ?? '');
  // Phase 62 (review M6, M8): what is wrong now; Save shows it, and it goes once it is put right
  const wrong: Record<string, string | null> = {
    amount: amountType === 'fixed' || amountType === 'variable' ? amountProblem(amount, cur) : null,
    date: !date && freq !== 'twice' ? tr('Choose a date.', 'Elige una fecha.') : null,
  };
  // Phase 10M: the schedule being edited, used to save and to preview the next dates
  const draftSchedule = (): Schedule | null => {
    if (!date && freq !== 'twice') return null;
    return freq === 'once' ? { freq: 'once', date }
      : freq === 'weekly' ? { freq: 'weekly', interval: 1, anchor: date }
      : freq === 'biweekly' ? { freq: 'weekly', interval: 2, anchor: date }
      : freq === 'twice' ? { freq: 'twice_monthly', day1: d1 === 'last' ? 'last' : Number(d1), day2: d2 === 'last' ? 'last' : Number(d2) }
      : { freq: 'monthly', interval: freq === 'quarterly' ? 3 : freq === 'yearly' ? 12 : 1, day: lastDay ? 'last' : parseISO(date).d, anchor: date };
  };
  const draft = draftSchedule();
  // Phase 63: a day nothing would ever be counted on. An item already there may keep its own day, and may be ended.
  const never = draft && !(item && (freq !== 'once' || (item.schedule.freq === 'once' && item.schedule.date === date))) ? scheduleProblem(draft, weekendRule, today, endDate || undefined) : null;
  if (never) wrong[never.field] = never.message;
  const [errors, setErrors] = useFieldErrors(wrong, { name, accountId, toAccountId, amount: `${amountType}|${amount}`, date: `${freq}|${date}`, endDate: `${freq}|${date}|${d1}|${d2}|${lastDay}|${weekendRule}|${endDate}` });

  // Phase 13A: another tab may change this item while it is open here
  const saved = (r: RecurringItem) => {
    const ui = scheduleToUi(r.schedule, addDays(today, 7));
    return { kind: r.kind, name: r.name, accountId: r.accountId, toAccountId: r.toAccountId ?? '', categoryId: r.categoryId, amountType: r.amount.type, amount: 'cents' in r.amount ? centsToDecimalString(r.amount.cents) : '', ...ui, weekendRule: r.weekendRule, endDate: r.endDate ?? '' };
  };
  const sync = useFormSync<ReturnType<typeof saved>>(item ? (d) => { const r = d.recurring.find((x) => x.id === item.id); return r ? saved(r) : null; } : null,
    { kind, name, accountId, toAccountId, categoryId, amountType, amount, freq, date, lastDay, d1, d2, weekendRule, endDate },
    (p) => {
      if (p.kind !== undefined) setKind(p.kind);
      if (p.name !== undefined) setName(p.name);
      if (p.accountId !== undefined) setAccountId(p.accountId);
      if (p.toAccountId !== undefined) setToAccountId(p.toAccountId);
      if (p.categoryId !== undefined) setCategoryId(p.categoryId);
      if (p.amountType !== undefined) setAmountType(p.amountType);
      if (p.amount !== undefined) setAmount(p.amount);
      if (p.freq !== undefined) setFreq(p.freq);
      if (p.date !== undefined) setDate(p.date);
      if (p.lastDay !== undefined) setLastDay(p.lastDay);
      if (p.d1 !== undefined) setD1(p.d1);
      if (p.d2 !== undefined) setD2(p.d2);
      if (p.weekendRule !== undefined) setWeekendRule(p.weekendRule);
      if (p.endDate !== undefined) setEndDate(p.endDate);
    });

  const isTransfer = kind === 'transfer' || kind === 'savings';
  const toAccount = data.accounts.find((a) => a.id === toAccountId);
  const dayOptions = [...Array.from({ length: 31 }, (_, i) => String(i + 1)), 'last'];

  const preview = draft && freq !== 'once' ? previewScheduleDates(draft, weekendRule, today, 3, endDate || undefined) : [];
  const save = async () => {
    const e = Object.fromEntries(Object.entries(wrong).filter((x): x is [string, string] => !!x[1]));
    const cents = parseAmountInput(amount, cur);
    setErrors(e);
    if (Object.keys(e).length) return;
    const schedule: Schedule = draftSchedule()!;
    const amt: RecurringAmount = amountType === 'fixed' || amountType === 'variable' ? { type: amountType, cents: cents! } : { type: amountType };
    const input: RecurringInput = {
      name: name.trim() || (kind === 'income' ? tr('Income', 'Ingreso') : tr('Bill', 'Factura')),
      kind, accountId, ...(isTransfer && toAccountId ? { toAccountId } : {}), categoryId: isTransfer ? null : categoryId, schedule, amount: amt, weekendRule,
      ...(endDate ? { endDate } : {}),
    };
    if (proposal) {
      // Phase 8D: checked against the records as they are now; an equivalent item stops it, a similar one needs a tick
      const c = checkScheduleProposal(proposal, { name: input.name, kind, accountId }, { transactions: store.data.transactions, accounts: store.data.accounts, recurring: store.data.recurring, today });
      if (!c.ok) { setPlanned(c.reason === 'already_planned'); setErrors(c.reason === 'account' ? { accountId: c.message } : { form: c.message }); return; }
      if (c.needsConfirmation && !confirmed) { setConfirmNeeded(c.needsConfirmation.message); return; }
    }
    if (onDraft) { // checked by the same rules as saving, and handed back: the PDF page saves it
      try { createRecurring(store.ctx(Date.now(), today), input); } catch (x) {
        if (!(x instanceof CommandError)) throw x;
        setErrors(Object.fromEntries(x.issues.map((i) => [i.field, i.message])));
        return;
      }
      onDraft(input);
      return;
    }
    const r = await sync.save((ctx) => (item ? updateRecurring(ctx, item.id, input) : createRecurring(ctx, input)));
    if (!r.ok) setErrors(Object.fromEntries(r.errors.map((x) => [x.field, x.message])));
    else if (onSaved) onSaved(input.name);
    else onClose();
  };

  const title = from ? tr(`Add ${from.name} to Planning`, `Agregar ${from.name} a Planificación`) : proposal ? SCHEDULE_PROPOSAL_UI.title : item ? tr(`Edit ${item.name}`, `Editar ${item.name}`) : once ? tr('Planned expense', 'Gasto planeado') : kind === 'income' ? tr('Add income', 'Agregar ingreso') : isTransfer ? tr('Add transfer or savings', 'Agregar transferencia o ahorro') : tr('Add bill or subscription', 'Agregar factura o suscripción');
  return (
    <Dialog title={title} onClose={onClose} wide footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()} data-testid="recurring-save">{onDraft ? tr('Done', 'Listo') : tr('Save', 'Guardar')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {proposal && (
          <div className="callout" data-testid="proposal-intro">
            <p style={{ margin: 0 }}>{SCHEDULE_PROPOSAL_UI.intro}</p>
            <ul className="proposal-notes" data-testid="proposal-notes">{proposal.notes.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
        )}
        {from && <div className="callout" data-testid="draft-intro">{from.notes.map((x) => <p key={x} style={{ margin: 0 }}>{x}</p>)}</div>}
        {!item && !once && kind !== 'income' && (
          <Segmented label={tr('Kind', 'Tipo')} value={kind} block onChange={(k) => { setKind(k); if (k !== 'transfer' && k !== 'savings' && amountType === 'card_full_balance') setAmountType('fixed'); }}
            options={isTransfer ? [{ value: 'savings', label: tr('Savings', 'Ahorro') }, { value: 'transfer', label: tr('Transfer / card payment', 'Transferencia / pago de tarjeta') }] : [{ value: 'bill', label: tr('Bill', 'Factura') }, { value: 'subscription', label: tr('Subscription', 'Suscripción') }]} />
        )}
        <div className="form-grid">
          <Field label={tr('Name', 'Nombre')} className="full" error={errors.name}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'income' ? tr('e.g. Paycheck, Acme', 'p. ej. Sueldo, Acme') : isTransfer ? tr('e.g. Savings, Card payment', 'p. ej. Ahorro, Pago de tarjeta') : tr('e.g. Rent, Phone', 'p. ej. Renta, Teléfono')} autoFocus />}</Field>
          <Field label={kind === 'income' ? tr('Paid into', 'Se deposita en') : isTransfer ? tr('From account', 'Desde la cuenta') : tr('Paid from', 'Se paga desde')} error={errors.accountId}>{(id) => <AccountSelect id={id} value={accountId} onChange={setAccountId} />}</Field>
          {isTransfer ? (
            <Field label={tr('To account', 'A la cuenta')} error={errors.toAccountId}>
              {(id) => (
                <select id={id} className="select" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                  <option value="">{tr('Choose…', 'Elegir…')}</option>
                  {data.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              )}
            </Field>
          ) : (
            <Field label={tr('Category', 'Categoría')}>{(id) => <CategorySelect id={id} value={categoryId} onChange={setCategoryId} kind={kind === 'income' ? 'income' : 'expense'} />}</Field>
          )}
          <Field label={tr('Amount', 'Monto')} className="full" error={errors.amount}>
            {() => (
              <div className="stack" style={{ gap: 10 }}>
                <Segmented label={tr('Amount type', 'Tipo de monto')} value={amountType} onChange={setAmountType} options={[
                  // Phase 62 (review M10): something that happens once is exact or an estimate; "every time" would promise a repeat
                  { value: 'fixed', label: freq === 'once' ? tr('Exact amount', 'Monto exacto') : tr('Same every time', 'Siempre igual') },
                  { value: 'variable', label: freq === 'once' ? tr('Estimate', 'Estimado') : tr('Varies (estimate)', 'Varía (estimado)') },
                  ...(kind === 'income' ? [{ value: 'unknown' as const, label: tr('Don\'t know', 'No lo sé') }] : []),
                  ...(isTransfer && toAccount?.type === 'credit_card' ? [{ value: 'card_full_balance' as const, label: tr('Full card balance', 'Saldo total de la tarjeta') }] : []),
                ]} />
                {(amountType === 'fixed' || amountType === 'variable') && <AmountInput value={amount} onChange={setAmount} currency={cur} aria-label={tr('Amount', 'Monto')} aria-invalid={!!errors.amount} explained={!!errors.amount} />}
                <div className="hint">
                  {amountType === 'variable' && (freq === 'once' ? tr('Counted as you enter it, and shown as an estimate.', 'Se cuenta tal como lo escribes y se muestra como estimado.') : tr('Uses your estimate until there is history, then the average of the last 3 payments. Shown as estimated.', 'Usa tu estimado hasta que haya historial; luego, el promedio de los últimos 3 pagos. Se muestra como estimado.'))}
                  {amountType === 'unknown' && tr('Counts as $0 and is flagged until you add an amount. Clarity never invents income.', 'Cuenta como $0 y queda marcado hasta que agregues un monto. Clarity nunca inventa ingresos.')}
                  {amountType === 'card_full_balance' && tr('Pays whatever the card owes on that day, based on your recorded card balance.', 'Paga lo que deba la tarjeta ese día, según el saldo registrado de la tarjeta.')}
                </div>
              </div>
            )}
          </Field>
          {!once && (
            <Field label={tr('How often', 'Frecuencia')} className="full">
              {(id) => (
                <select id={id} className="select" value={freq} onChange={(e) => setFreq(e.target.value as FreqUI)}>
                  <option value="once">{tr('One time', 'Una vez')}</option>
                  <option value="weekly">{tr('Weekly', 'Semanal')}</option>
                  <option value="biweekly">{tr('Every 2 weeks', 'Cada 2 semanas')}</option>
                  <option value="twice">{tr('Twice a month', 'Dos veces al mes')}</option>
                  <option value="monthly">{tr('Monthly', 'Mensual')}</option>
                  <option value="quarterly">{tr('Quarterly', 'Trimestral')}</option>
                  <option value="yearly">{tr('Yearly', 'Anual')}</option>
                </select>
              )}
            </Field>
          )}
          {freq === 'twice' ? (
            <>
              <Field label={tr('First day', 'Primer día')}>{(id) => <select id={id} className="select" value={d1} onChange={(e) => setD1(e.target.value)}>{dayOptions.map((d) => <option key={d} value={d}>{d === 'last' ? tr('Last day', 'Último día') : d}</option>)}</select>}</Field>
              <Field label={tr('Second day', 'Segundo día')}>{(id) => <select id={id} className="select" value={d2} onChange={(e) => setD2(e.target.value)}>{dayOptions.map((d) => <option key={d} value={d}>{d === 'last' ? tr('Last day', 'Último día') : d}</option>)}</select>}</Field>
            </>
          ) : (
            <Field label={freq === 'once' ? tr('Date', 'Fecha') : tr('Next date', 'Próxima fecha')} error={errors.date} {...(once ? { hint: tr('The day you expect to pay. It happens once and does not repeat.', 'El día en que esperas pagar. Sucede una sola vez y no se repite.') } : {})}>{(id) => <input id={id} className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          )}
          {freq !== 'once' && (
            <Field label={tr('If it falls on a weekend', 'Si cae en fin de semana')}>
              {(id) => (
                <select id={id} className="select" value={weekendRule} onChange={(e) => setWeekendRule(e.target.value as WeekendRule)}>
                  <option value="none">{tr('Keep the date', 'Mantener la fecha')}</option>
                  <option value="before">{tr('Move to Friday before', 'Mover al viernes anterior')}</option>
                  <option value="after">{tr('Move to Monday after', 'Mover al lunes siguiente')}</option>
                </select>
              )}
            </Field>
          )}
          {(freq === 'monthly' || freq === 'quarterly' || freq === 'yearly') && (
            <label className="check full"><input type="checkbox" checked={lastDay} onChange={(e) => setLastDay(e.target.checked)} /> {tr('Always on the last day of the month', 'Siempre el último día del mes')}</label>
          )}
          {freq !== 'once' && <Field label={tr('Ends (optional)', 'Termina (opcional)')} error={errors.endDate}>{(id) => <input id={id} className="input" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>}
        </div>
        {preview.length > 0 && <div className="hint" data-testid="schedule-preview">{kind === 'income' ? tr('Next paydays', 'Próximos días de pago') : tr('Next dates', 'Próximas fechas')}: {preview.map((d) => formatWeekdayDate(d)).join(' · ')}</div>}
        {freq !== 'twice' && freq !== 'once' && date && !lastDay && parseISO(date).d > 28 && (freq === 'monthly' || freq === 'quarterly' || freq === 'yearly') && (
          <div className="hint">{tr(`In months without a day ${parseISO(date).d}, it falls on the last day of the month.`, `En los meses sin día ${parseISO(date).d}, cae el último día del mes.`)}</div>
        )}
        {proposal && !nameRecognized(name, proposal) && <div className="hint" data-testid="proposal-renamed">{SCHEDULE_PROPOSAL_UI.renamed(proposal.payee)}</div>}
        {confirmNeeded && (
          <div className="callout warn" role="alert" data-testid="proposal-confirm">
            <p style={{ margin: '0 0 8px' }}>{confirmNeeded}</p>
            <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /> {SCHEDULE_PROPOSAL_UI.confirm}</label>
          </div>
        )}
        <FormChanges sync={sync} />
        {(errors.form ?? errors.stale) && <div className="error-text" role="alert" data-testid="recurring-form-error">{errors.form ?? errors.stale}</div>}
        {planned && <button type="button" className="btn btn-secondary btn-sm" style={{ justifySelf: 'start' }} onClick={() => { onClose(); navigate('/planning'); }} data-testid="proposal-open-planning">{tr('Open Planning', 'Abrir Planificación')}</button>}
      </form>
    </Dialog>
  );
}

function OccurrenceDialog({ occ, action, onClose }: { occ: Occurrence; action: 'move' | 'override'; onClose: () => void }) {
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [date, setDate] = useState(occ.date);
  const [amount, setAmount] = useState(occ.amountCents ? centsToDecimalString(occ.amountCents) : '');
  const [{ error = null }, setErrors] = useFieldErrors({ error: action === 'move' ? null : amountProblem(amount, cur) }, { error: `${amount}|${date}` });
  const setError = (error: string) => setErrors({ error });
  const save = async () => {
    if (action !== 'move' && amountProblem(amount, cur)) return setError(amountProblem(amount, cur)!);
    const r = await run((ctx) => (action === 'move' ? setOccurrenceException(ctx, occ, 'move', { newDate: date }) : setOccurrenceException(ctx, occ, 'override', { amountCents: parseAmountInput(amount, cur) ?? 0 })));
    if (!r.ok) setError(r.errors.map((e) => e.message).join(' '));
    else onClose();
  };
  return (
    <Dialog title={tr(`${action === 'move' ? 'Move' : 'Change amount for'} ${occ.name} on ${formatShortDate(occ.date)}`, `${action === 'move' ? 'Mover' : 'Cambiar el monto de'} ${occ.name} del ${formatShortDate(occ.date)}`)} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()}>{tr('Save', 'Guardar')}</button></>}>
      <p className="t-callout muted" style={{ marginTop: 0 }}>{tr('Only this occurrence changes. The schedule stays the same.', 'Solo cambia esta vez. La programación sigue igual.')}</p>
      {action === 'move' ? (
        <Field label={tr('New date', 'Nueva fecha')} error={error}>{(id) => <input id={id} className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} autoFocus />}</Field>
      ) : (
        <Field label={tr('Amount this time', 'Monto esta vez')} error={error}>{(id) => <AmountInput id={id} value={amount} onChange={setAmount} currency={cur} autoFocus explained={!!error} />}</Field>
      )}
    </Dialog>
  );
}
