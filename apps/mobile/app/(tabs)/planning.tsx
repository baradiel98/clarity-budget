import { router } from 'expo-router';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronDown, ChevronRight, ChevronUp, FlaskConical, MoreHorizontal, Plus } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { ActionSheetIOS, Alert, Platform, Pressable, View } from 'react-native';
import { withRecordedActivity, catchUp, nextPaydays, clearOccurrenceException, deleteRecurring, engineInput, estimateNote, paidThisMonth, warningsBesideCatchUp, recurringAmountView, setOccurrenceException, setRecurringPaused } from '@clarity/data';
import { annualEquivalentCents, applyWeekendRule, balanceOnDate, buildDailyLedger, buildDashboard, buildForecast, ledgerAccounts, ledgerDayExplanation, computeSafeToSpend, describeSchedule, monthlyEquivalentCents, nextScheduleDate, planningWindowEnd, type Occurrence } from '@clarity/engine';
import { addDays, CATCHUP_ACTION_LABEL, INCOME_STATUS_LABEL, OCCURRENCE_STATUS_LABEL, CATCHUP_COUNT, CATCHUP_DONE, CATCHUP_HINT, CATCHUP_TITLE, endOfMonth, formatCents, FULL_BALANCE_COVERED, formatShortDate, relativeDay, formatWeekdayDate, LEDGER_ALL_CASH, LEDGER_CARD_NOTE, LEDGER_COVER_BADGE, LEDGER_SHORTFALL_HINT, LEDGER_DAY_HINT, LEDGER_DAY_LABEL, LEDGER_LOWEST, LEDGER_LOWEST_SHORT, LEDGER_OWED_START_SHORT, LEDGER_PENDING_IN_LATER, LEDGER_SHOW, LEDGER_START_INCLUDES_RECORDED, LEDGER_START_OF_DAY, LEDGER_START_SHORT, LEDGER_VIEW_TRANSACTIONS, STATUS_HELP, monthNameLong, PAID_DUE, PAID_EMPTY, PAID_HINT, PAID_TITLE, parseISO, TERMS, type RecurringItem, WHATIF_ENTRY_HINT, WHATIF_TITLE } from '@clarity/shared';
import { LowPointPanel } from '../../src/features/LowPoint';
import { Runway } from '../../src/ui/Charts';
import { ForecastChart } from '../../src/ui/ForecastChart';
import { setAddPrefill, setExplain } from '../../src/state/nav';
import { useData, useRun, useSession, useStore } from '../../src/state/session';
import { Button, LinkButton } from '../../src/ui/Button';
import { Badge, Card } from '../../src/ui/Card';
import { DateField } from '../../src/ui/DateField';
import { IconBubble, ListRow } from '../../src/ui/ListRow';
import { CatCircle, useCategoryColors } from '../../src/ui/CatCircle';
import { Money } from '../../src/ui/Money';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { useTheme } from '../../src/ui/theme';
import { useToast } from '../../src/ui/Toast';
import { WarningList } from '../../src/ui/WarningList';
import { setRecurringEdit } from '../recurring';

/** Small cross-platform action sheet. */
function choose(title: string, options: { label: string; destructive?: boolean; run: () => void }[]) {
  if (Platform.OS === 'ios') {
    ActionSheetIOS.showActionSheetWithOptions(
      { title, options: [...options.map((o) => o.label), 'Cancel'], cancelButtonIndex: options.length, destructiveButtonIndex: options.findIndex((o) => o.destructive) },
      (i) => options[i]?.run(),
    );
  } else {
    Alert.alert(title, undefined, [...options.map((o) => ({ text: o.label, style: o.destructive ? ('destructive' as const) : ('default' as const), onPress: o.run })), { text: 'Cancel', style: 'cancel' }]);
  }
}

export default function Planning() {
  const data = useData();
  const { today } = useSession();
  const { store } = useStore();
  const run = useRun();
  const toast = useToast();
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  // Phase 14 (owner-approved combined design): scheduled items show their category's coloured circle
  const colors = useCategoryColors(data.categories);
  const catById = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const [target, setTarget] = useState(endOfMonth(today));
  const [paidOpen, setPaidOpen] = useState(false);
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
  const skip = async (o: Occurrence) => { const r = await run((ctx) => setOccurrenceException(ctx, o, 'skip'), { undoLabel: 'Skip' }); if (r.ok) toast({ message: `${o.name} skipped`, action: { label: 'Undo', run: () => void store.undo() } }); };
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
  const chooseScope = () => choose(LEDGER_SHOW, [{ label: LEDGER_ALL_CASH, run: () => setScope('cash') }, ...ledgerChoices.map((a) => ({ label: `${a.name}${a.archived ? ' (archived)' : ''}`, run: () => setScope(a.id) }))]);

  const occActions = (o: Occurrence, isIncome: boolean) =>
    choose(`${o.name} · ${formatShortDate(o.date)}`, o.status === 'skipped'
      ? [{ label: 'Restore', run: () => void run((ctx) => clearOccurrenceException(ctx, o)) }]
      : [
          { label: isIncome ? 'Record as received' : 'Mark paid', run: () => { setAddPrefill({ occurrenceRef: { recurringId: o.recurringId, originalDate: o.originalDate }, occurrenceName: o.name, ...(o.amountCents ? { amountCents: o.amountCents } : {}) }); router.push('/add'); } },
          { label: 'Skip this one', run: async () => { const r = await run((ctx) => setOccurrenceException(ctx, o, 'skip'), { undoLabel: 'Skip' }); if (r.ok) toast({ message: `${o.name} skipped`, action: { label: 'Undo', run: () => void store.undo() } }); } },
        ]);

  const itemActions = (r: RecurringItem) =>
    choose(r.name, [
      { label: 'Edit', run: () => { setRecurringEdit({ item: r, kind: r.kind }); router.push('/recurring'); } },
      { label: r.paused ? 'Resume' : 'Pause', run: () => void run((ctx) => setRecurringPaused(ctx, r.id, !r.paused)) },
      { label: 'Delete', destructive: true, run: async () => { const res = await run((ctx) => deleteRecurring(ctx, r.id), { undoLabel: 'Delete' }); if (res.ok) toast({ message: `${r.name} deleted`, action: { label: 'Undo', run: () => void store.undo() } }); } },
    ]);

  const group = (kinds: RecurringItem['kind'][]) => data.recurring.filter((r) => kinds.includes(r.kind));
  const paydays = useMemo(() => nextPaydays(data, today), [data, today]); // Phase 10M
  const monthly = (items: RecurringItem[]) => items.reduce((s, r) => s + (r.paused || r.amount.type === 'unknown' || r.amount.type === 'card_full_balance' ? 0 : monthlyEquivalentCents(r.schedule, r.amount.cents)), 0);
  const yearly = (items: RecurringItem[]) => items.reduce((s, r) => s + (r.paused || r.amount.type === 'unknown' || r.amount.type === 'card_full_balance' ? 0 : annualEquivalentCents(r.schedule, r.amount.cents)), 0);

  const Section = ({ title, kinds, addKind }: { title: string; kinds: RecurringItem['kind'][]; addKind: RecurringItem['kind'] }) => {
    const items = group(kinds);
    return (
      <Card title={title} right={<Pressable accessibilityRole="button" accessibilityLabel={`Add to ${title}`} hitSlop={10} onPress={() => { setRecurringEdit({ kind: addKind }); router.push('/recurring'); }}><Plus size={20} color={c.accent} /></Pressable>}>
        {items.length === 0 ? <T color="textSecondary">{addKind === 'income' ? 'No income added. Your forecast assumes no money coming in.' : 'Nothing yet.'}</T> : items.map((r, i) => {
          const next = nextScheduleDate(r.schedule, today);
          const v = recurringAmountView(r, data.transactions);
          const amt = v.kind === 'unknown' ? 'Unknown' : v.kind === 'card_full_balance' ? 'Full balance' : null;
          const nextEff = next ? applyWeekendRule(next, r.weekendRule) : null;
          const sched = `${describeSchedule(r.schedule)}${nextEff && !r.paused ? ` · next ${formatShortDate(nextEff)} · ${relativeDay(nextEff, today)}` : ''}${r.paused ? ' · Paused' : ''}`;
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
              ) : sched}
              right={amt ? <T color="textTertiary">{amt}</T> : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }} testID={`plan-amount-${r.name}`}>
                  {v.kind === 'estimate' && <T color="warning" accessibilityLabel="about" style={{ fontFamily: 'Inter_600SemiBold' }}>≈</T>}
                  <Money cents={v.kind === 'fixed' || v.kind === 'estimate' ? v.forecastCents : 0} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} />
                </View>
              )}
            />
          );
        })}
        {addKind === 'income' && (
          <Pressable accessibilityRole="button" testID="add-paycheck" onPress={() => { setRecurringEdit({ kind: 'income' }); router.push('/recurring'); }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, borderTopWidth: items.length ? 1 : 0, borderTopColor: c.border, marginTop: items.length ? 4 : 8, opacity: pressed ? 0.6 : 1 })}>
            <Plus size={17} color={c.accent} /><T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>Add paycheck</T>
          </Pressable>
        )}
        {monthly(items) > 0 && <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>About {''}<Money cents={monthly(items)} currency={cur} variant="footnote" color="textSecondary" /> a month{addKind === 'bill' ? ' · ' : ''}{addKind === 'bill' ? <Money cents={yearly(items)} currency={cur} variant="footnote" color="textSecondary" /> : null}{addKind === 'bill' ? ' a year' : ''}</T>}
      </Card>
    );
  };

  return (
    <Screen title={TERMS.tabs.planning} subtitle="Income, bills and transfers that shape your forecast.">
      <Button kind="secondary" small title="Balance by day" testID="plan-by-day" onPress={() => router.push('/balance')} style={{ alignSelf: 'flex-start', minHeight: 44, borderRadius: 999 }} />
      {/* Phase 11B (Budget First): the runway and the cash chart moved here from Home, unchanged */}
      <Card title="Cash over time" testID="cash-outlook">
        <Runway today={today} end={dash.safeToSpend.horizonEnd} items={[...dash.upcoming, ...dash.upcomingLater]} low={dash.safeToSpend.lowPoint} currency={cur} />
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
                  <T style={{ fontFamily: 'Inter_600SemiBold' }} accessibilityRole="header">{g.name}{g.items.length > 1 ? ` · ${g.items.length} past due` : ''}</T>
                  {g.items.map((u) => {
                    const o = u.occurrence!;
                    const due = formatShortDate(u.date);
                    const verb = u.isIncome ? 'Record' : 'Mark paid';
                    const approx = !u.coveredByEarlierPayment && o.amountBasis !== 'fixed' && o.amountBasis !== 'override' && o.amountBasis !== 'actual' && o.amountBasis !== 'unknown';
                    return (
                      <View key={u.id} testID="catch-up-row" style={{ borderTopWidth: 1, borderTopColor: c.border, paddingVertical: 8, gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{formatWeekdayDate(u.date)}{!u.affectsCash ? ' · charged to a card' : ''}{u.coveredByEarlierPayment ? ` · ${FULL_BALANCE_COVERED}` : ''}</T>
                          <Badge label={(u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL).overdue} />
                          {o.amountBasis === 'unknown' ? <T color="textTertiary">Not set</T> : <T style={{ fontFamily: 'Inter_600SemiBold' }}>{approx ? '≈' : ''}{formatCents(u.cents, u.currency ?? cur, { sign: 'always' })}</T>}
                        </View>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Button small kind="secondary" title={verb} accessibilityLabel={CATCHUP_ACTION_LABEL(verb, g.name, due)}
                            onPress={() => { setAddPrefill({ occurrenceRef: { recurringId: o.recurringId, originalDate: o.originalDate }, occurrenceName: u.label, ...(o.amountCents ? { amountCents: o.amountCents } : {}) }); router.push('/add'); }} />
                          <Button small kind="ghost" title="Skip" accessibilityLabel={CATCHUP_ACTION_LABEL('Skip', g.name, due)} onPress={() => void skip(o)} />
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
        <Card title={`Needs attention · ${allWarnings.length}`}>
          <View testID="all-warnings"><WarningList warnings={allWarnings} currency={cur} /></View>
        </Card>
      )}
      <Card title="Balance on a date">
        <DateField label="Date" value={target} minimum={today} onChange={setTarget} />
        <Money cents={onDate.cents} currency={cur} variant="title1" style={{ marginTop: 10 }} />
        <T variant="footnote" color="textSecondary">Projected available cash at the end of {formatShortDate(onDate.date)}.</T>
        <LinkButton title={TERMS.whyThisNumber} onPress={() => { setExplain(onDate.explanation); router.push('/explain'); }} />
      </Card>

      {/* Visual V3: the what-if entry sits on the forecast it changes */}
      <Card title={`Through ${formatShortDate(windowEnd)}`} right={<Button small kind="secondary" title={WHATIF_TITLE} icon={<FlaskConical size={15} color={c.text} />} accessibilityLabel={`${WHATIF_TITLE} ${WHATIF_ENTRY_HINT}`} onPress={() => router.push('/what-if')} testID="whatif-entry" />}>
        <T variant="footnote" color="textTertiary" testID="tl-what" style={{ marginBottom: 6 }}>{LEDGER_DAY_HINT('Tap')}</T>
        <T variant="footnote" color="textTertiary" testID="timeline-scope" style={{ marginBottom: 6 }}>
          {windowEnd === stsScope.horizonEnd
            ? `Shows what's scheduled through ${formatShortDate(windowEnd)}, the end of the Safe to Spend forecast. Recurring items continue after that; see the lists.`
            : `Safe to Spend counts items through ${formatShortDate(stsScope.horizonEnd)}; items after that are shown here but not counted.`}
          {stsScope.nextAfterNote && windowEnd === stsScope.horizonEnd ? ` ${stsScope.nextAfterNote}` : ''}
        </T>
        {ledgerChoices.length > 1 && (
          <Pressable testID="ledger-scope" accessibilityRole="button" accessibilityLabel={`${LEDGER_SHOW}: ${scopeName}. Change`} onPress={chooseScope} hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: c.border, marginBottom: 6 }}>
            <T variant="footnote" color="textSecondary">{LEDGER_SHOW}</T>
            <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{scopeName}</T>
            <ChevronDown size={16} color={c.textTertiary} />
          </Pressable>
        )}
        {ledger.isCard && <T variant="footnote" color="textTertiary" testID="ledger-card-note" style={{ marginBottom: 6 }}>{LEDGER_CARD_NOTE}</T>}
        {scopeId !== 'cash' && ledger.days.some((d) => d.entries.some((x) => x.coveredCents && x.basis !== 'overdrawn')) && <T variant="footnote" color="textTertiary" testID="ledger-shortfall-hint" style={{ marginBottom: 6 }}>{LEDGER_SHORTFALL_HINT(scopeName)}</T>}
        {/* Phase 6C: what leads to the lowest point, for the scope chosen above (the ledger's own figures) */}
        <LowPointPanel ledger={ledger} scopeName={scopeName} onDayDetails={dayDetails} />
        {!scheduleDays.some((d) => d.rows.length) && <T color="textSecondary">Nothing scheduled yet.</T>}
        {scheduleDays.map((d) => (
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
                <T variant="headline" num testID="tl-day-end" accessibilityLabel={`Owed at end of day: ${formatCents(-d.end, ledger.currency)}`}><T variant="footnote" color="textSecondary">Owed </T>{formatCents(-d.end, ledger.currency)}</T>
              ) : (
                <View testID="tl-day-end" accessibilityLabel={`Projected balance at end of day: ${formatCents(d.end, ledger.currency)}`} accessible><Money cents={d.end} currency={ledger.currency} variant="headline" color={d.end < 0 ? 'negative' : 'text'} /></View>
              )}
            </View>
            <T variant="caption" color="textTertiary" num testID="tl-day-range" style={{ marginTop: -6, marginBottom: 2 }}
              accessibilityLabel={`${ledger.isCard ? `${LEDGER_START_OF_DAY}, owed` : LEDGER_START_OF_DAY}: ${formatCents(ledger.isCard ? -d.start : d.start, ledger.currency)}${d.low !== null ? `, ${LEDGER_LOWEST}: ${formatCents(d.low, ledger.currency)}` : ''}`}>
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
                <Pressable key={e.key} disabled={!e.occ} onPress={() => e.occ && occActions(e.occ, e.isIncome)} accessibilityRole={e.occ ? 'button' : undefined} accessibilityHint={e.occ ? 'Opens actions for this item' : undefined} testID="tl-item"
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6, minHeight: 44, opacity: pressed ? 0.6 : 1 })}>
                  <View style={{ flex: 1, gap: 1 }}>
                    <T numberOfLines={2}>{e.label}</T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      {e.excluded ? <T variant="caption" color="warning">{e.excluded === 'unknown_amount' ? 'Amount unknown' : 'Not counted'}</T>
                        : status ? <T variant="caption" color={tone} testID="tl-status" accessibilityLabel={`${status}: ${STATUS_HELP[statusKey](e.isIncome)}`}>{status}</T> : null}
                      {e.earlier ? <T variant="caption" color="textTertiary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T> : null}
                      {e.covered ? <View testID="covered-badge"><Badge label={LEDGER_COVER_BADGE(formatCents(e.covered, e.currency), e.overdrawn)} tone="warn" /></View> : null}
                    </View>
                  </View>
                  {e.excluded || e.infoOnly ? <T color="textTertiary">Not counted</T> : <Money cents={e.cents} currency={e.currency} sign="always" color={e.cents > 0 ? 'positive' : 'textSecondary'} />}
                  {e.occ ? <MoreHorizontal size={18} color={c.textTertiary} /> : <View style={{ width: 18 }} />}
                </Pressable>
              );
            })}
          </View>
        ))}
      </Card>

      {/* Phase 4B.3: scheduled items a linked transaction settled this month (shared paidThisMonth); collapsed by default */}
      <Card>
        <Pressable testID="paid-toggle" accessibilityRole="button" accessibilityState={{ expanded: paidOpen }} accessibilityLabel={`${PAID_TITLE}, ${paid.entries.length === 0 ? 'none yet' : `${paid.entries.length} item${paid.entries.length === 1 ? '' : 's'}`}`}
          onPress={() => setPaidOpen((v) => !v)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
          <T variant="headline" accessibilityRole="header" style={{ flex: 1 }}>{PAID_TITLE}</T>
          <T variant="footnote" color="textSecondary" testID="paid-count">{paid.entries.length === 0 ? 'None yet' : `${paid.entries.length} item${paid.entries.length === 1 ? '' : 's'}`}</T>
          {paidOpen ? <ChevronUp size={18} color={c.textTertiary} /> : <ChevronDown size={18} color={c.textTertiary} />}
        </Pressable>
        {paidOpen && (paid.entries.length === 0 ? (
          <T color="textSecondary" testID="paid-empty" style={{ marginTop: 8 }}>{PAID_EMPTY(paidMonth)}</T>
        ) : (
          <View testID="paid-history" style={{ marginTop: 4 }}>
            <T variant="footnote" color="textTertiary" style={{ marginBottom: 2 }}>{PAID_HINT(paidMonth, 'Tap')}</T>
            {paid.entries.map((e, i) => {
              const verb = e.kind === 'income' ? 'Received' : 'Paid';
              const where = e.toAccountName ? `${e.accountName} → ${e.toAccountName}` : e.accountName;
              const due = e.dueDate !== e.paidDate ? PAID_DUE(formatShortDate(e.dueDate)) : null;
              const amount = formatCents(e.amountCents, e.currency, { sign: 'always' });
              return (
                <ListRow key={e.key} testID="paid-row" last={i === paid.entries.length - 1} titleLines={0}
                  onPress={() => { setAddPrefill({ editId: e.tx.id }); router.push('/add'); }}
                  accessibilityLabel={`${e.name}. ${verb} ${formatShortDate(e.paidDate)}${due ? `, ${due}` : ''}. ${amount}, ${where}. ${e.statusLabel}. Opens the transaction.`}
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
        ))}
      </Card>
      <Section title="Income" kinds={['income']} addKind="income" />
      {/* Phase 10M: the next paydays across every paycheck, worked out from each schedule */}
      {paydays.length > 0 && (
        <Card title="Next paydays" right={<T variant="footnote" color="textTertiary">Amount</T>} testID="next-paydays">
          {paydays.map((p, i) => (
            <View key={`${p.recurringId}|${p.date}`} testID="payday-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
              <View style={{ flex: 1 }}><T>{formatWeekdayDate(p.date)}</T><T variant="footnote" color="textTertiary">{p.name} · <T variant="footnote" color="textTertiary" testID="payday-when">{relativeDay(p.date, today)}</T></T></View>
              {p.basis === 'unknown' ? <T color="textTertiary">Not set</T> : <T color="positive" style={{ fontFamily: 'Inter_600SemiBold' }}>{p.basis !== 'fixed' ? '≈' : ''}<Money cents={p.cents} currency={cur} sign="always" color="positive" style={{ fontFamily: 'Inter_600SemiBold' }} /></T>}
            </View>
          ))}
        </Card>
      )}
      <Section title="Bills & subscriptions" kinds={['bill', 'subscription']} addKind="bill" />
      <Section title="Transfers & savings" kinds={['transfer', 'savings']} addKind="savings" />
    </Screen>
  );
}
