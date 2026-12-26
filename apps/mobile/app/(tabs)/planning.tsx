import { router } from 'expo-router';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronRight, FlaskConical, MoreHorizontal, Plus } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { BALANCE_ON_DATE_MEANS, FULL_BALANCE_MEANS, withRecordedActivity, catchUp, nextPaydays, PLAN_DAYS_FIRST, PLAN_FOLD, PLAN_PAYDAYS_FIRST, planTotals, cardPaymentNotes, clearOccurrenceException, deleteRecurring, engineInput, estimateNote, itemWhen, paidThisMonth, warningsBesideCatchUp, recurringAmountView, setOccurrenceException, setRecurringPaused } from '@clarity/data';
import { balanceOnDate, buildDailyLedger, buildDashboard, buildForecast, ledgerAccounts, ledgerDayExplanation, computeSafeToSpend, describeSchedule, planningWindowEnd, type Occurrence, MOVED_FROM } from '@clarity/engine';
import { addDays, CATCHUP_ACTION_LABEL, INCOME_STATUS_LABEL, OCCURRENCE_STATUS_LABEL, CATCHUP_COUNT, CATCHUP_DONE, CATCHUP_HINT, CATCHUP_TITLE, endOfMonth, formatCents, FULL_BALANCE_COVERED, formatShortDate, relativeDay, formatWeekdayDate, LEDGER_ALL_CASH, LEDGER_CARD_NOTE, LEDGER_COVER_BADGE, LEDGER_SHORTFALL_HINT, LEDGER_DAY_HINT, LEDGER_DAY_LABEL, LEDGER_LOWEST, LEDGER_LOWEST_SHORT, LEDGER_OWED_START_SHORT, LEDGER_PENDING_IN_LATER, LEDGER_SHOW, LEDGER_START_INCLUDES_RECORDED, LEDGER_START_OF_DAY, LEDGER_START_SHORT, LEDGER_VIEW_TRANSACTIONS, STATUS_HELP, monthNameLong, PAID_DUE, PAID_EMPTY, PAID_HINT, PAID_TITLE, parseISO, TERMS, type RecurringItem, WHATIF_ENTRY_HINT, WHATIF_TITLE, tr } from '@clarity/shared';
import { LowPointPanel } from '../../src/features/LowPoint';
import { ForecastChart } from '../../src/ui/ForecastChart';
import { openTx, setAddPrefill, setExplain } from '../../src/state/nav';
import { useSave, useUndo } from '../../src/state/changes';
import { useData, useSession } from '../../src/state/session';
import { Button, LinkButton } from '../../src/ui/Button';
import { Badge, Card, SectionTitle } from '../../src/ui/Card';
import { DateField } from '../../src/ui/DateField';
import { IconBubble, ListRow } from '../../src/ui/ListRow';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { Money } from '../../src/ui/Money';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { useTheme } from '../../src/ui/theme';
import { FoldArrow, Unfold } from '../../src/ui/Unfold';
import { useToast } from '../../src/ui/Toast';
import { WarningList } from '../../src/ui/WarningList';
import { setRecurringEdit } from '../recurring';

/** Small cross-platform action sheet. */
function choose(title: string, options: { label: string; destructive?: boolean; run: () => void }[]) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options.map((o) => o.label), tr('Cancel', 'Cancelar')], cancelButtonIndex: options.length, destructiveButtonIndex: options.findIndex((o) => o.destructive) },
      (i) => options[i]?.run(),
    );
  } else {
    Alert.alert(title, undefined, [...options.map((o) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : ('default' as const), onPress: o.run })), { text: tr('Cancel', 'Cancelar'), style: 'cancel' }]);
  }
}

/** The last row of a shortened list. */
function More({ open, label, onPress, testID }: { open: boolean; label: string; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', borderTopWidth: 1, borderTopColor: c.border, marginBottom: -8, opacity: pressed ? 0.6 : 1 })}>
      <T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{open ? PLAN_FOLD.fewer() : label}</T>
    </Pressable>
  );
}

/** A recurring list's heading on phones: its name, how many items and what they come to a month. */
function SectionFold({ title, summary, open, onPress, testID }: { title: string; summary: string; open: boolean; onPress: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${title}, ${summary}`} onPress={onPress} hitSlop={6}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
      <View style={{ flex: 1 }}><SectionTitle>{title}</SectionTitle><T variant="footnote" color="textSecondary">{summary}</T></View>
      <FoldArrow open={open} color={c.textTertiary} />
    </Pressable>
  );
}

export default function Planning() {
  const data = useData();
  const { today } = useSession();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  // Phase 14 (owner-approved combined design): scheduled items show their category's coloured circle
  const colors = useCategoryColors(data.categories);
  const catById = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const [target, setTarget] = useState(endOfMonth(today));
  const [paidOpen, setPaidOpen] = useState(false);
  // Phones: long lists show their first rows and the recurring lists start closed; wider screens show everything
  const phone = useWindowDimensions().width <= 760;
  const [allDays, setAllDays] = useState(false);
  const [allPaydays, setAllPaydays] = useState(false);
  const [openKinds, setOpenKinds] = useState<string[]>([]);
  const paid = useMemo(() => paidThisMonth(data, today), [data, today]);
  const paidMonth = monthNameLong(parseISO(today).m);
  const windowEnd = useMemo(() => planningWindowEnd(engineInput(data, today)), [data, today]);
  const stsScope = useMemo(() => computeSafeToSpend(engineInput(data, today)), [data, today]);
  // The complete warning list (Phase 4A.4.2): Home shows the first five and links here; it is first on the screen.
  const dash = useMemo(() => buildDashboard(engineInput(data, today)), [data, today]);
  // Phase 4B.4: per-item past-due warnings are listed (with their actions) in the catch-up review instead
  const allWarnings = useMemo(() => warningsBesideCatchUp(dash.warnings), [dash]);
  const pastDue = useMemo(() => catchUp(dash), [dash]);
  const [chartW, setChartW] = useState(0);
  const hadPastDue = useRef(pastDue.count > 0);
  if (pastDue.count > 0) hadPastDue.current = true;
  const skip = async (o: Occurrence) => { const r = await saveNow((ctx) => setOccurrenceException(ctx, o, 'skip'), { undoLabel: tr('Skip', 'Omitir') }); if (r.ok) toast({ message: tr(`${o.name} skipped`, `Se omitió ${o.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); };
  const forecast = useMemo(() => buildForecast({ today, horizonEnd: windowEnd, accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, baseCurrency: cur, includeEstimatedIncome: true }), [data, today, cur, windowEnd]);
  const onDate = useMemo(() => balanceOnDate(engineInput(data, today), target), [data, today, target]);
  // Phase 5A: the schedule for all spendable cash (default) or one account, from the same forecast
  const [scope, setScope] = useState<string>('cash');
  const ledgerChoices = useMemo(() => ledgerAccounts(data.accounts, forecast), [data.accounts, forecast]);
  // Phase 5A.3 (F2): with only one account there is nothing to choose: show that account's own view (for a single
  // spendable account the figures are the same as all spendable cash), so its trail from the confirmed balance is there
  const scopeId = ledgerChoices.length === 1 ? ledgerChoices[0]!.id : scope !== 'cash' && ledgerChoices.some((a) => a.id === scope) ? scope : 'cash';
  const scopeName = data.accounts.find((a) => a.id === scopeId)?.name ?? LEDGER_ALL_CASH;
  const ledger = useMemo(() => buildDailyLedger(engineInput(data, today), scopeId === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: scopeId }, { forecast }), [data, today, scopeId, forecast]);
  // Visual V5: the combined view has no list of recorded transactions; its today Day details says they are in the balance and links to Transactions
  const dayDetails = (date: string) => { const ex = ledgerDayExplanation(engineInput(data, today), ledger, date, { forecast }); if (ex) { setExplain(scopeId === 'cash' ? withRecordedActivity(ex) : ex); router.push('/explain'); } };
  type Row = { key: string; label: string; cents: number; currency: string; occ?: Occurrence; excluded?: string; isIncome: boolean; covered?: number; overdrawn?: boolean; infoOnly?: boolean; planned?: boolean; earlier?: boolean };
  const scheduleDays = useMemo(() => {
    const out: { date: string; end: number; start: number; low: number | null; rows: Row[] }[] = [];
    for (const d of ledger.days) {
      const rows: Row[] = [];
      if (scopeId === 'cash') {
        const fd = forecast.days.find((x) => x.date === d.date)!;
        for (const e of [...fd.events, ...forecast.excludedEvents.filter((x) => x.date === d.date)]) {
          const isIncome = e.occurrence?.kind === 'income' || (e.source === 'scheduled_tx' && (e.legs[0]?.deltaCents ?? 0) > 0);
          const cents = e.coveredByEarlierPayment ? 0 : e.cashDeltaCents || (e.legs[0]?.deltaCents ?? 0);
          // an amount that isn't a cash effect is in the currency of its account (Phase 4A.4.4)
          const currency = e.cashDeltaCents || e.coveredByEarlierPayment ? cur : data.accounts.find((a) => a.id === (e.occurrence?.accountId ?? e.legs[0]?.accountId))?.currency ?? cur;
          rows.push({ key: e.id, label: e.label, cents, currency, ...(e.occurrence ? { occ: e.occurrence } : {}), ...(e.excluded ? { excluded: e.excluded } : {}), ...(e.source === 'scheduled_tx' ? { planned: true } : {}), ...(e.coveredByEarlierPayment ? { earlier: true } : {}), isIncome });
        }
      } else {
        for (const e of d.entries) rows.push({ key: e.eventId, label: e.label, cents: e.deltaCents, currency: ledger.currency, ...(e.occurrence ? { occ: e.occurrence } : {}), isIncome: e.deltaCents > 0, ...(e.basis === 'planned' ? { planned: true } : {}), ...(e.coveredCents ? { covered: e.coveredCents, overdrawn: e.basis === 'overdrawn' } : {}), ...(e.coveredByEarlierPayment ? { earlier: true } : e.deltaCents === 0 ? { infoOnly: true } : {}) });
        for (const e of d.notCounted) rows.push({ key: e.id, label: e.label, cents: 0, currency: ledger.currency, ...(e.occurrence ? { occ: e.occurrence } : {}), excluded: e.excluded ?? 'unknown_amount', isIncome: true });
      }
      // today always: its details show how the day starts
      // Visual V3: the lowest point is shown only where Day details shows it: below both the start and the end (not for cards)
      const low = !ledger.isCard && d.entries.length > 0 && d.lowCents < Math.min(d.startCents, d.endCents) ? d.lowCents : null;
      if (rows.length || d.date === today) out.push({ date: d.date, end: d.endCents, start: d.startCents, low, rows });
    }
    return out;
  }, [ledger, forecast, scopeId, today, data.accounts, cur]);
  const chooseScope = () => choose(LEDGER_SHOW, [{ label: LEDGER_ALL_CASH, run: () => setScope('cash') }, ...ledgerChoices.map((a) => ({ label: `${a.name}${a.archived ? tr(' (archived)', ' (archivada)') : ''}`, run: () => setScope(a.id) }))]);

  const occActions = (o: Occurrence, isIncome: boolean) =>
    choose(`${o.name} · ${formatShortDate(o.date)}`, o.status === 'skipped'
      ? [{ label: tr('Restore', 'Restaurar'), run: () => void saveNow((ctx) => clearOccurrenceException(ctx, o)) }]
      : [
          { label: isIncome ? tr('Record as received', 'Registrar como recibido') : tr('Mark paid', 'Marcar como pagado'), run: () => { setAddPrefill({ occurrenceRef: { recurringId: o.recurringId, originalDate: o.originalDate }, occurrenceName: o.name, ...(o.amountCents ? { amountCents: o.amountCents } : {}) }); router.push('/add'); } },
          { label: tr('Skip this one', 'Omitir esta vez'), run: async () => { const r = await saveNow((ctx) => setOccurrenceException(ctx, o, 'skip'), { undoLabel: tr('Skip', 'Omitir') }); if (r.ok) toast({ message: tr(`${o.name} skipped`, `Se omitió ${o.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); } },
        ]);

  const itemActions = (r: RecurringItem) =>
    choose(r.name, [
      { label: tr('Edit', 'Editar'), run: () => { setRecurringEdit({ item: r, kind: r.kind }); router.push('/recurring'); } },
      { label: r.paused ? tr('Resume', 'Reanudar') : tr('Pause', 'Pausar'), run: () => void saveNow((ctx) => setRecurringPaused(ctx, r.id, !r.paused)) },
      { label: tr('Delete', 'Eliminar'), destructive: true, run: async () => { const res = await saveNow((ctx) => deleteRecurring(ctx, r.id), { undoLabel: tr('Delete', 'Eliminar') }); if (res.ok) toast({ message: tr(`${r.name} deleted`, `Se eliminó ${r.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); } },
    ]);

  const group = (kinds: RecurringItem['kind'][]) => data.recurring.filter((r) => kinds.includes(r.kind));
  const paydays = useMemo(() => nextPaydays(data, today), [data, today]); // Phase 10M
  const cardNotes = useMemo(() => cardPaymentNotes(data, forecast), [data, forecast]);

  // a plain function, not a component: a component defined here would be rebuilt on every tap and lose the screen reader's place
  const section = ({ title, kinds, addKind }: { title: string; kinds: RecurringItem['kind'][]; addKind: RecurringItem['kind'] }) => {
    const items = group(kinds);
    // an empty list stays open: its text says what the forecast assumes
    const fold = phone && items.length > 0;
    const open = !fold || openKinds.includes(addKind);
    const totals = planTotals(items, data.transactions, today), total = totals.monthlyCents;
    const summary = `${PLAN_FOLD.items(items.length)}${total > 0 ? ` · ${PLAN_FOLD.monthly(formatCents(total, cur))}${totals.without ? `, ${totals.without}` : ''}` : ''}`;
    const list = () => (
      <>
        {items.length === 0 ? <T color="textSecondary">{addKind === 'income' ? tr('No income added. Your forecast assumes no money coming in.', 'No hay ingresos. Tu pronóstico supone que no entra dinero.') : tr('Nothing yet.', 'Aún no hay nada.')}</T> : items.map((r, i) => {
          const when = itemWhen(r, data, today); // Phase 63: one that isn't counted says so
          const v = recurringAmountView(r, data.transactions);
          const amt = v.kind === 'unknown' ? tr('Unknown', 'Desconocido') : v.kind === 'card_full_balance' ? tr('Full balance', 'Saldo total') : null;
          const sched = `${describeSchedule(r.schedule)}${when ? ` · ${when.text}${when.relative ? ` · ${when.relative}` : ''}` : ''}${r.paused ? tr(' · Paused', ' · En pausa') : ''}`;
          const rc = r.categoryId ? catById.get(r.categoryId) : undefined;
          return (
            <ListRow
              key={r.id}
              last={i === items.length - 1}
              onPress={() => itemActions(r)}
              icon={r.kind !== 'income' && rc ? <CatCircle icon={rc.icon} color={colors.get(rc.id)} size={36} /> : <IconBubble tone={r.kind === 'income' ? 'inflow' : 'neutral'}>{r.kind === 'income' ? <ArrowDownLeft size={16} color={c.positive} /> : r.kind === 'transfer' || r.kind === 'savings' ? <ArrowLeftRight size={16} color={c.textSecondary} /> : <ArrowUpRight size={16} color={c.textSecondary} />}</IconBubble>}
              title={r.name}
              subtitle={v.kind === 'estimate' ? (
                <View style={{ gap: 2 }}>
                  <T variant="footnote" color="textTertiary">{sched}</T>
                  <T variant="footnote" color="textTertiary" testID={`estimate-note-${r.name}`}>{estimateNote(v, (x) => formatCents(x, cur))}</T>
                </View>
              ) : v.kind === 'card_full_balance' ? (
                <View style={{ gap: 2 }}>
                  <T variant="footnote" color="textTertiary">{sched}</T>
                  <T variant="footnote" color="textTertiary" testID="full-balance-note">{FULL_BALANCE_MEANS()}</T>
                </View>
              ) : sched}
              right={amt ? <T color="textTertiary">{amt}</T> : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }} testID={`plan-amount-${r.name}`}>
                  {v.kind === 'estimate' && <T color="warning" accessibilityLabel={tr('about', 'aproximadamente')} style={{ fontFamily: 'Inter_600SemiBold' }}>≈</T>}
                  <Money cents={v.kind === 'fixed' || v.kind === 'estimate' ? v.forecastCents : 0} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} />
                </View>
              )}
            />
          );
        })}
        {addKind === 'income' && (
          <Pressable accessibilityRole="button" testID="add-paycheck" onPress={() => { setRecurringEdit({ kind: 'income' }); router.push('/recurring'); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderTopWidth: items.length ? 1 : 0, borderTopColor: c.border, marginTop: items.length ? 4 : 8, opacity: pressed ? 0.6 : 1 })}>
            <Plus size={17} color={c.accent} /><T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{tr('Add paycheck', 'Agregar sueldo')}</T>
          </Pressable>
        )}
        {fold && addKind !== 'income' && (
          <Pressable accessibilityRole="button" accessibilityLabel={tr(`Add to ${title}`, `Agregar a ${title}`)} testID={`plan-add-${addKind}`} onPress={() => { setRecurringEdit({ kind: addKind }); router.push('/recurring'); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderTopWidth: 1, borderTopColor: c.border, marginTop: 4, opacity: pressed ? 0.6 : 1 })}>
            <Plus size={17} color={c.accent} /><T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{tr('Add', 'Agregar')}</T>
          </Pressable>
        )}
        {total > 0 && (!fold || addKind === 'bill' || totals.notes.length > 0) && <T testID={`plan-total-${addKind}`} variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>{tr('About', 'Aprox.')} {''}<Money cents={total} currency={cur} variant="footnote" color="textSecondary" /> {tr('a month', 'al mes')}{addKind === 'bill' ? ' · ' : ''}{addKind === 'bill' ? <Money cents={totals.annualCents} currency={cur} variant="footnote" color="textSecondary" /> : null}{addKind === 'bill' ? tr(' a year', ' al año') : ''}</T>}
        {total > 0 && totals.notes.map((n) => <T key={n} variant="footnote" color="textSecondary" style={{ marginTop: 2 }}>{n}</T>)}
      </>
    );
    return (
      <Card title={fold ? undefined : title} right={fold ? undefined : <Pressable accessibilityRole="button" accessibilityLabel={tr(`Add to ${title}`, `Agregar a ${title}`)} hitSlop={10} onPress={() => { setRecurringEdit({ kind: addKind }); router.push('/recurring'); }}><Plus size={20} color={c.accent} /></Pressable>}>
        {fold && <SectionFold title={title} summary={summary} open={open} onPress={() => setOpenKinds((v) => (open ? v.filter((x) => x !== addKind) : [...v, addKind]))} testID={`plan-fold-${addKind}`} />}
        {fold ? <Unfold open={open}>{list}</Unfold> : list()}
      </Card>
    );
  };

  const paydayRow = (p: (typeof paydays)[number], i: number) => (
      <View key={`${p.recurringId}|${p.date}`} testID="payday-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
        <View style={{ flex: 1 }}><T>{formatWeekdayDate(p.date)}</T><T variant="footnote" color="textTertiary">{p.name} · <T variant="footnote" color="textTertiary" testID="payday-when">{relativeDay(p.date, today)}</T></T></View>
        {p.basis === 'unknown' ? <T color="textTertiary">{tr('Not set', 'Sin definir')}</T> : <T color="positive" style={{ fontFamily: 'Inter_600SemiBold' }}>{p.basis !== 'fixed' ? '≈' : ''}<Money cents={p.cents} currency={cur} sign="always" color="positive" style={{ fontFamily: 'Inter_600SemiBold' }} /></T>}
      </View>
    );
  /* Phase 10M: the next paydays across every paycheck, worked out from each schedule */
  const paydaysCard = paydays.length > 0 && (
    <Card title={tr('Next paydays', 'Próximos días de pago')} right={<T variant="footnote" color="textTertiary">{tr('Amount', 'Monto')}</T>} testID="next-paydays">
      {(phone ? paydays.slice(0, PLAN_PAYDAYS_FIRST) : paydays).map(paydayRow)}
      {phone && <Unfold open={allPaydays}>{() => paydays.slice(PLAN_PAYDAYS_FIRST).map((x, i) => paydayRow(x, i + PLAN_PAYDAYS_FIRST))}</Unfold>}
      {phone && paydays.length > PLAN_PAYDAYS_FIRST && <More open={allPaydays} label={PLAN_FOLD.paydays(paydays.length - PLAN_PAYDAYS_FIRST)} onPress={() => setAllPaydays((v) => !v)} testID="paydays-more" />}
    </Card>
  );

  const dayRow = (d: (typeof scheduleDays)[number]) => (
    <View key={d.date} testID="tl-day" style={{ borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6, paddingBottom: 6 }}>
      {/* Visual V3: the date opens Day details; the end-of-day balance is the day's main figure */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={LEDGER_DAY_LABEL(formatWeekdayDate(d.date), scopeName)} testID="day-details" onPress={() => dayDetails(d.date)} hitSlop={4}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, flexShrink: 1, opacity: pressed ? 0.6 : 1 })}>
          <T style={{ fontFamily: 'Inter_600SemiBold' }} color="accent">{formatWeekdayDate(d.date)}</T>
          <ChevronRight size={16} color={c.accent} />
          <T variant="footnote" color="textSecondary" testID="tl-day-when" style={{ fontFamily: 'Inter_700Bold', marginLeft: 6 }}>{relativeDay(d.date, today)}</T>
        </Pressable>
        {ledger.isCard ? (
          <T variant="headline" num testID="tl-day-end" accessibilityLabel={tr(`Owed at end of day: ${formatCents(-d.end, ledger.currency)}`, `Adeudado al final del día: ${formatCents(-d.end, ledger.currency)}`)}><T variant="footnote" color="textSecondary">{tr('Owed', 'Adeudado')} </T>{formatCents(-d.end, ledger.currency)}</T>
        ) : (
          <View testID="tl-day-end" accessibilityLabel={tr(`Projected balance at end of day: ${formatCents(d.end, ledger.currency)}`, `Saldo proyectado al final del día: ${formatCents(d.end, ledger.currency)}`)} accessible><Money cents={d.end} currency={ledger.currency} variant="headline" color={d.end < 0 ? 'negative' : 'text'} /></View>
        )}
      </View>
      <T variant="caption" color="textTertiary" num testID="tl-day-range" style={{ marginTop: -6, marginBottom: 2 }}
        accessibilityLabel={`${ledger.isCard ? tr(`${LEDGER_START_OF_DAY}, owed`, `${LEDGER_START_OF_DAY}, adeudado`) : LEDGER_START_OF_DAY}: ${formatCents(ledger.isCard ? -d.start : d.start, ledger.currency)}${d.low !== null ? `, ${LEDGER_LOWEST}: ${formatCents(d.low, ledger.currency)}` : ''}`}>
        {ledger.isCard ? LEDGER_OWED_START_SHORT : LEDGER_START_SHORT} {formatCents(ledger.isCard ? -d.start : d.start, ledger.currency)}
        {d.low !== null ? <T variant="caption" color={d.low < 0 ? 'negative' : 'textTertiary'} testID="tl-day-low">{` · ${LEDGER_LOWEST_SHORT} ${formatCents(d.low, ledger.currency)}`}</T> : null}
      </T>
      {scopeId === 'cash' && d.date === today && (
        <View testID="tl-recorded-note" style={{ marginBottom: 4, gap: 2 }}>
          <T variant="caption" color="textSecondary">{LEDGER_START_INCLUDES_RECORDED}{forecast.pendingCredits.length > 0 ? ` ${LEDGER_PENDING_IN_LATER}` : ''}</T>
          <LinkButton title={LEDGER_VIEW_TRANSACTIONS} onPress={() => router.push('/transactions')} testID="tl-recorded-link" />
        </View>
      )}
      {d.rows.map((e) => {
        // a row with no schedule behind it (e.g. an overdrawn balance) has no status, as before
        const status = e.excluded ? null : e.planned ? OCCURRENCE_STATUS_LABEL.scheduled_tx : e.occ ? (e.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[e.occ.status] : null;
        const statusKey = e.planned || !e.occ ? 'scheduled_tx' : e.occ.status;
        const tone = e.excluded || statusKey === 'estimated' || statusKey === 'unknown' || (statusKey === 'overdue' && e.isIncome) ? 'warning' : statusKey === 'overdue' ? 'negative' : statusKey === 'scheduled_tx' ? 'accent' : 'textTertiary';
        return (
          <Pressable key={e.key} disabled={!e.occ} onPress={() => e.occ && occActions(e.occ, e.isIncome)} accessibilityRole={e.occ ? 'button' : undefined} accessibilityHint={e.occ ? tr('Opens actions for this item', 'Abre las acciones de este elemento') : undefined} testID="tl-item"
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flex: 1, gap: 1 }}>
              <T numberOfLines={2}>{e.label}</T>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                {e.excluded ? <T variant="caption" color="warning">{e.excluded === 'unknown_amount' ? tr('Amount unknown', 'Monto desconocido') : tr('Not counted', 'No se cuenta')}</T>
                  : status ? <T variant="caption" color={tone} testID="tl-status" accessibilityLabel={`${status}: ${STATUS_HELP[statusKey](e.isIncome)}`}>{status}</T> : null}
                {e.occ?.movedFrom ? <T variant="footnote" color="textSecondary" testID="tl-moved">{MOVED_FROM(e.occ.movedFrom)}</T> : null}
                {e.earlier ? <T variant="caption" color="textTertiary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T> : null}
                {cardNotes.has(e.key) && !ledger.isCard ? <T variant="footnote" color="textSecondary" testID="tl-card-note">{cardNotes.get(e.key)}</T> : null}
                {e.covered ? <View testID="covered-badge"><Badge label={LEDGER_COVER_BADGE(formatCents(e.covered, e.currency), e.overdrawn)} tone="warn" /></View> : null}
              </View>
            </View>
            {e.excluded || e.infoOnly ? <T color="textTertiary">{tr('Not counted', 'No se cuenta')}</T> : <Money cents={e.cents} currency={e.currency} sign="always" color={e.cents > 0 ? 'positive' : 'textSecondary'} />}
            {e.occ ? <MoreHorizontal size={18} color={c.textTertiary} /> : <View style={{ width: 18 }} />}
          </Pressable>
        );
      })}
    </View>
  );

  return (
    <Screen title={TERMS.tabs.planning} subtitle={tr('Income, bills and transfers that shape your forecast.', 'Ingresos, facturas y transferencias que dan forma a tu pronóstico.')}>
      <Button kind="secondary" small title={tr('Balance by day', 'Saldo por día')} testID="plan-by-day" onPress={() => router.push('/balance')} style={{ alignSelf: 'flex-start', minHeight: 44, backgroundColor: c.surface }} />
      {/* Phase 11B (Budget First): the cash chart moved here from Home; Phase 23: the line of paydays and bills is on Home again */}
      <Card title={tr('Cash over time', 'Efectivo en el tiempo')} testID="cash-outlook">
        <View onLayout={(e) => setChartW(e.nativeEvent.layout.width)} testID="cash-chart" style={{ marginTop: 12 }}>
          <ForecastChart forecast={dash.forecast} currency={cur} low={dash.lowestThroughMonthEnd} reserve={data.settings.minReserveCents} width={chartW} />
        </View>
      </Card>
      {(pastDue.count > 0 || hadPastDue.current) && (
        <Card title={pastDue.count > 0 ? `${CATCHUP_TITLE} · ${CATCHUP_COUNT(pastDue.count)}` : CATCHUP_TITLE}>
          {pastDue.count === 0 ? (
            <T color="textSecondary" testID="catch-up-done" accessibilityLiveRegion="polite">{CATCHUP_DONE}</T>
          ) : (
            <View testID="catch-up" style={{ gap: 12 }}>
              <T variant="footnote" color="textTertiary">{CATCHUP_HINT}</T>
              {pastDue.groups.map((g) => (
                <View key={g.recurringId} testID="catch-up-group" style={{ gap: 2 }}>
                  <T style={{ fontFamily: 'Inter_600SemiBold' }} accessibilityRole="header">{g.name}{g.items.length > 1 ? tr(` · ${g.items.length} past due`, ` · ${g.items.length} vencidos`) : ''}</T>
                  {g.items.map((u) => {
                    const o = u.occurrence!;
                    const due = formatShortDate(u.date);
                    const verb = u.isIncome ? tr('Record', 'Registrar') : tr('Mark paid', 'Marcar como pagado');
                    const approx = !u.coveredByEarlierPayment && o.amountBasis !== 'fixed' && o.amountBasis !== 'override' && o.amountBasis !== 'actual' && o.amountBasis !== 'unknown';
                    return (
                      <View key={u.id} testID="catch-up-row" style={{ borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 8, gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{formatWeekdayDate(u.date)}{!u.affectsCash ? tr(' · charged to a card', ' · cargado a una tarjeta') : ''}{u.coveredByEarlierPayment ? ` · ${FULL_BALANCE_COVERED}` : ''}</T>
                          <Badge label={(u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL).overdue} />
                          {o.amountBasis === 'unknown' ? <T color="textTertiary">{tr('Not set', 'Sin definir')}</T> : <T style={{ fontFamily: 'Inter_600SemiBold' }}>{approx ? '≈' : ''}{formatCents(u.cents, u.currency ?? cur, { sign: 'always' })}</T>}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Button small kind="secondary" title={verb} accessibilityLabel={CATCHUP_ACTION_LABEL(verb, g.name, due)}
                            onPress={() => { setAddPrefill({ occurrenceRef: { recurringId: o.recurringId, originalDate: o.originalDate }, occurrenceName: u.label, ...(o.amountCents ? { amountCents: o.amountCents } : {}) }); router.push('/add'); }} />
                          <Button small kind="ghost" title={tr('Skip', 'Omitir')} accessibilityLabel={CATCHUP_ACTION_LABEL(tr('Skip', 'Omitir'), g.name, due)} onPress={() => void skip(o)} />
                        </View>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>
          )}
        </Card>
      )}
      {allWarnings.length > 0 && (
        <Card title={tr(`Needs attention · ${allWarnings.length}`, `Requiere atención · ${allWarnings.length}`)}>
          <View testID="all-warnings"><WarningList warnings={allWarnings} currency={cur} /></View>
        </Card>
      )}
      <Card title={tr('Balance on a date', 'Saldo en una fecha')}>
        <DateField label={tr('Date', 'Fecha')} value={target} minimum={today} onChange={setTarget} />
        <Money cents={onDate.cents} currency={cur} variant="title1" style={{ marginTop: 10 }} />
        <T variant="footnote" color="textSecondary">{BALANCE_ON_DATE_MEANS(formatShortDate(onDate.date))}</T>
        <LinkButton title={TERMS.whyThisNumber} onPress={() => { setExplain(onDate.explanation); router.push('/explain'); }} />
      </Card>

      {/* Visual V3: the what-if entry sits on the forecast it changes */}
      <Card title={tr(`Through ${formatShortDate(windowEnd)}`, `Hasta el ${formatShortDate(windowEnd)}`)} right={<Button small kind="secondary" title={WHATIF_TITLE} icon={<FlaskConical size={15} color={c.text} />} accessibilityLabel={`${WHATIF_TITLE} ${WHATIF_ENTRY_HINT}`} onPress={() => router.push('/what-if')} testID="whatif-entry" />}>
        <T variant="footnote" color="textTertiary" testID="tl-what" style={{ marginBottom: 6 }}>{LEDGER_DAY_HINT('Tap')}</T>
        <T variant="footnote" color="textTertiary" testID="timeline-scope" style={{ marginBottom: 6 }}>
          {windowEnd === stsScope.horizonEnd
            ? tr(`Shows what's scheduled through ${formatShortDate(windowEnd)}, the end of the Safe to Spend forecast. Recurring items continue after that; see the lists.`, `Muestra lo programado hasta el ${formatShortDate(windowEnd)}, el final del pronóstico de Disponible para gastar. Los elementos recurrentes continúan después; consulta las listas.`)
            : tr(`Safe to Spend counts items through ${formatShortDate(stsScope.horizonEnd)}; items after that are shown here but not counted.`, `Disponible para gastar cuenta los elementos hasta el ${formatShortDate(stsScope.horizonEnd)}; los posteriores se muestran aquí pero no se cuentan.`)}
          {stsScope.nextAfterNote && windowEnd === stsScope.horizonEnd ? ` ${stsScope.nextAfterNote}` : ''}
        </T>
        {ledgerChoices.length > 1 && (
          <Pressable testID="ledger-scope" accessibilityRole="button" accessibilityLabel={tr(`${LEDGER_SHOW}: ${scopeName}. Change`, `${LEDGER_SHOW}: ${scopeName}. Cambiar`)} onPress={chooseScope} hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.border, marginBottom: 6 }}>
            <T variant="footnote" color="textSecondary">{LEDGER_SHOW}</T>
            <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{scopeName}</T>
            <ChevronDown size={16} color={c.textTertiary} />
          </Pressable>
        )}
        {ledger.isCard && <T variant="footnote" color="textTertiary" testID="ledger-card-note" style={{ marginBottom: 6 }}>{LEDGER_CARD_NOTE}</T>}
        {scopeId !== 'cash' && ledger.days.some((d) => d.entries.some((x) => x.coveredCents && x.basis !== 'overdrawn')) && <T variant="footnote" color="textTertiary" testID="ledger-shortfall-hint" style={{ marginBottom: 6 }}>{LEDGER_SHORTFALL_HINT(scopeName)}</T>}
        {/* Phase 6C: what leads to the lowest point, for the scope chosen above (the ledger's own figures) */}
        <LowPointPanel ledger={ledger} scopeName={scopeName} onDayDetails={dayDetails} fold={phone} />
        {!scheduleDays.some((d) => d.rows.length) && <T color="textSecondary">{tr('Nothing scheduled yet.', 'Aún no hay nada programado.')}</T>}
        {(phone ? scheduleDays.slice(0, PLAN_DAYS_FIRST) : scheduleDays).map(dayRow)}
        {phone && <Unfold open={allDays}>{() => scheduleDays.slice(PLAN_DAYS_FIRST).map(dayRow)}</Unfold>}
        {phone && scheduleDays.length > PLAN_DAYS_FIRST && <More open={allDays} label={PLAN_FOLD.days(scheduleDays.length - PLAN_DAYS_FIRST, formatShortDate(windowEnd))} onPress={() => setAllDays((v) => !v)} testID="tl-more" />}
      </Card>
      {phone && paydaysCard}

      {/* Phase 4B.3: scheduled items a linked transaction settled this month (shared paidThisMonth); collapsed by default */}
      <Card>
        <Pressable testID="paid-toggle" accessibilityRole="button" accessibilityState={{ expanded: paidOpen }} accessibilityLabel={`${PAID_TITLE}, ${paid.entries.length === 0 ? tr('none yet', 'ninguno aún') : tr(`${paid.entries.length} item${paid.entries.length === 1 ? '' : 's'}`, `${paid.entries.length} ${paid.entries.length === 1 ? 'elemento' : 'elementos'}`)}`}
          onPress={() => setPaidOpen((v) => !v)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
          <View style={{ flex: 1 }}><SectionTitle>{PAID_TITLE}</SectionTitle></View>
          <T variant="footnote" color="textSecondary" testID="paid-count">{paid.entries.length === 0 ? tr('None yet', 'Ninguno aún') : tr(`${paid.entries.length} item${paid.entries.length === 1 ? '' : 's'}`, `${paid.entries.length} ${paid.entries.length === 1 ? 'elemento' : 'elementos'}`)}</T>
          <FoldArrow open={paidOpen} color={c.textTertiary} />
        </Pressable>
        <Unfold open={paidOpen}>{() => (paid.entries.length === 0 ? (
          <T color="textSecondary" testID="paid-empty" style={{ marginTop: 8 }}>{PAID_EMPTY(paidMonth)}</T>
        ) : (
          <View testID="paid-history" style={{ marginTop: 4 }}>
            <T variant="footnote" color="textTertiary" style={{ marginBottom: 2 }}>{PAID_HINT(paidMonth, 'Tap')}</T>
            {paid.entries.map((e, i) => {
              const verb = e.kind === 'income' ? tr('Received', 'Recibido') : tr('Paid', 'Pagado');
              const where = e.toAccountName ? `${e.accountName} → ${e.toAccountName}` : e.accountName;
              const due = e.dueDate !== e.paidDate ? PAID_DUE(formatShortDate(e.dueDate)) : null;
              const amount = formatCents(e.amountCents, e.currency, { sign: 'always' });
              return (
                <ListRow key={e.key} testID="paid-row" last={i === paid.entries.length - 1} titleLines={0}
                  onPress={() => openTx(e.tx.id)}
                  accessibilityLabel={tr(`${e.name}. ${verb} ${formatShortDate(e.paidDate)}${due ? `, ${due}` : ''}. ${amount}, ${where}. ${e.statusLabel}. Opens the transaction.`, `${e.name}. ${verb} el ${formatShortDate(e.paidDate)}${due ? `, ${due}` : ''}. ${amount}, ${where}. ${e.statusLabel}. Abre el movimiento.`)}
                  icon={<IconBubble tone={e.kind === 'income' ? 'inflow' : 'neutral'}>{e.kind === 'income' ? <ArrowDownLeft size={16} color={c.positive} /> : e.toAccountName ? <ArrowLeftRight size={16} color={c.textSecondary} /> : <ArrowUpRight size={16} color={c.textSecondary} />}</IconBubble>}
                  title={e.name}
                  subtitle={`${verb} ${formatShortDate(e.paidDate)}${due ? ` · ${due}` : ''} · ${where}`}
                  right={
                    <View style={{ alignItems: 'flex-end', gap: 4, maxWidth: 170 }}>
                      <Money cents={e.amountCents} currency={e.currency} sign="always" color={e.amountCents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
                      <View testID="paid-status"><Badge label={e.statusLabel} tone={e.pending ? 'warn' : 'neutral'} /></View>
                    </View>
                  }
                />
              );
            })}
          </View>
        ))}</Unfold>
      </Card>
      {section({ title: tr('Income', 'Ingresos'), kinds: ['income'], addKind: 'income' })}
      {!phone && paydaysCard}
      {section({ title: tr('Bills & subscriptions', 'Facturas y suscripciones'), kinds: ['bill', 'subscription'], addKind: 'bill' })}
      {section({ title: tr('Transfers & savings', 'Transferencias y ahorro'), kinds: ['transfer', 'savings'], addKind: 'savings' })}
    </Screen>
  );
}
