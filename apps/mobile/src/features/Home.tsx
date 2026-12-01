import { AlertTriangle, CircleAlert, CircleHelp, Info, Lightbulb } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { balanceRows, buildBudgetView, buildHomeView, buildWeekSpending, catchUp, currentUpcoming, recentRow, recentRowCurrency, upcomingLaterPreview, warningsBesideCatchUp } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { formatCents, formatMonthYear, formatShortDate, FULL_BALANCE_COVERED, formatWeekdayDate, INCOME_STATUS_LABEL, LOWEST_MONTH_SUB, LOWEST_THROUGH, OCCURRENCE_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, STATUS_HELP, TERMS, UPCOMING_LATER_TITLE, UPCOMING_NOTE, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { AddPrefill } from '../state/nav';
import { Button, LinkButton } from '../ui/Button';
import { Card } from '../ui/Card';
import { ForecastChart } from '../ui/ForecastChart';
import { CatCircle, useCategoryColors } from '../ui/CatCircle';
import { Runway, WeekBars } from '../ui/Charts';
import { ListRow } from '../ui/ListRow';
import { Meter } from '../ui/Meter';
import { Money } from '../ui/Money';
import { StatusBadge } from '../ui/status';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';

export interface HomeActions {
  explain: (ex: Explanation) => void;
  open: (path: '/capture' | '/afford' | '/manage/backup' | '/transactions' | '/planning' | '/insights' | '/ask' | '/budget' | '/manage/accounts' | '/balance') => void;
  /** Open Add: record an upcoming occurrence, or edit a recorded transaction. */
  add: (prefill: AddPrefill) => void;
}

/**
 * Mobile Home. Same information as the web dashboard, from the same shared view model (`buildHomeView`):
 * every amount is the engine's. Details sit behind "Why this number?" and the status help toggle.
 */
export function HomeView({ data, today, backup, actions, insightCount = 0 }: { data: WorkspaceData; today: ISODate; backup: { due: boolean; reason: string | null }; actions: HomeActions; /** Phase 6B: insights listed now (one quiet line when > 0). */ insightCount?: number }) {
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  const view = useMemo(() => buildHomeView(data, today), [data, today]);
  const d = view.dashboard;
  const sts = d.safeToSpend;
  const [chartW, setChartW] = useState(0);
  const [showHelp, setShowHelp] = useState(false);
  const cats = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const lb = d.lowestBeforeNextIncome;
  const delta = view.monthEndDeltaCents;
  const later = upcomingLaterPreview(d);
  // Phase 4B.4: past-due items are summarized in one line and reviewed in Planning's catch-up
  const pastDue = useMemo(() => catchUp(d), [d]);
  const upcoming = useMemo(() => currentUpcoming(d), [d]);
  const warnings = useMemo(() => warningsBesideCatchUp(d.warnings), [d]);
  const pastDueText = pastDue.count === 0 ? '' : pastDue.count === 1 ? PAST_DUE_SUMMARY(1, formatWeekdayDate(pastDue.oldest!), pastDue.groups[0]!.name) : PAST_DUE_SUMMARY(pastDue.count, formatShortDate(pastDue.oldest!));
  const statuses = [...new Map(upcoming.map((u) => [`${u.status}:${u.isIncome}`, u])).values()];
  // Phase 10L: the web's Home (10I/10J): accounts, this month's budget, the last 7 days and category colours
  const accounts = useMemo(() => balanceRows(d.balances), [d.balances]);
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);
  const week = useMemo(() => buildWeekSpending(data, today), [data, today]);
  const colors = useCategoryColors(data.categories);
  const catNames = useMemo(() => new Map(data.categories.map((x) => [x.id, x.name])), [data.categories]);

  return (
    <>
      {/* Phase 10L: Ask Clarity and Clarity Capture are the glass buttons at the top right of every tab page */}
      {backup.due && (
        <Pressable onPress={() => actions.open('/manage/backup')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 14, borderWidth: 1, borderColor: c.border }}>
          <Info size={18} color={c.textTertiary} />
          <T variant="callout" style={{ flex: 1 }}>{backup.reason} Tap to back up.</T>
        </Pressable>
      )}

      <View style={{ gap: 16 }}>

        {/* V2 hierarchy (same as web): 1. Safe to Spend, the headline; 2. what you have (recorded balance); 3. where you are
            heading (month-end and the forecast, below). The full arithmetic is behind "Why this number?". */}
        <Card testID="sts-card">
          <T variant="callout" color="textTertiary" accessibilityRole="header" style={{ fontFamily: 'Inter_500Medium' }}>{TERMS.safeToSpend}</T>
          <View testID="safe-to-spend">
            {sts.cents < 0 ? (
              <View><T variant="footnote" color="negative">{TERMS.shortBy}</T><Money cents={sts.shortfallCents} currency={cur} variant="hero" color="negative" numberOfLines={1} adjustsFontSizeToFit /></View>
            ) : (
              <Money cents={sts.cents} currency={cur} variant="hero" splitCents numberOfLines={1} adjustsFontSizeToFit />
            )}
          </View>
          <T variant="footnote" color={sts.cents >= 0 && !sts.dependableIncome ? 'warning' : 'textSecondary'} testID="sts-caption">
            {/* one line of context; the low point's date is on the row below, not repeated here */}
            {sts.cents < 0 ? `What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.` : sts.caption}
          </T>
          <Runway today={today} end={sts.horizonEnd} items={[...d.upcoming, ...d.upcomingLater]} low={sts.lowPoint} currency={cur} />
          {view.show.stsLow && (
            <View testID="sts-low" accessible accessibilityLabel={`${LOWEST_THROUGH(formatShortDate(sts.horizonEnd))} · ${formatShortDate(sts.lowPoint.date)}, ${formatCents(sts.lowPoint.cents, cur)}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, borderWidth: 2.5, borderColor: sts.lowPoint.cents < 0 ? c.negative : c.textTertiary, marginTop: 5 }} />
              {/* the date on its own line under the label (as the web on phones); the words are unchanged */}
              <View style={{ flex: 1 }}>
                <T>{LOWEST_THROUGH(formatShortDate(sts.horizonEnd))}</T>
                <T variant="footnote" color="textTertiary" testID="sts-low-date">{formatShortDate(sts.lowPoint.date)}</T>
              </View>
              <Money cents={sts.lowPoint.cents} currency={cur} color={sts.lowPoint.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} />
            </View>
          )}
          {sts.nextAfterNote && <T variant="footnote" color="textSecondary" testID="sts-next" style={{ marginTop: 6 }}>{sts.nextAfterNote}</T>}
          {sts.excludedIncome.length > 0 && (
            <T variant="footnote" color="textTertiary" testID="sts-excluded" style={{ marginTop: 6 }}>{sts.excludedIncome.length} income item{sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.</T>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 12 }}>
            <Button title={TERMS.canIAfford} kind="secondary" small onPress={() => actions.open('/afford')} style={{ minHeight: 44, borderRadius: 999 }} />
            <LinkButton title={TERMS.whyThisNumber} onPress={() => actions.explain(view.stsExplanation)} />
          </View>
        </Card>

      </View>

      {/* 2. Upcoming (Phase 10L: a calendar tile; the full date stays in the spoken label): names shown in full (they wrap), estimated amounts marked ≈, statuses explained on request */}
      <Card title={`${TERMS.upcoming} · through ${formatShortDate(d.upcomingUntil)}`}>
        {pastDue.count > 0 && (
          <Pressable testID="past-due" accessibilityRole="button" accessibilityLabel={`${PAST_DUE_TITLE}. ${pastDueText}. Review in Planning.`}
            onPress={() => actions.open('/planning')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, marginBottom: 8, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceMuted, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: 'Inter_600SemiBold' }}>{PAST_DUE_TITLE}</T>
              <T variant="footnote" color="textSecondary" testID="past-due-summary">{pastDueText}</T>
            </View>
            <T color="accent" style={{ fontFamily: 'Inter_500Medium' }}>Review</T>
          </Pressable>
        )}
        {upcoming.length === 0 && d.upcomingLater.length === 0 ? (
          pastDue.count > 0 ? null : <T color="textSecondary" testID="upcoming-empty">No bills, paychecks or planned expenses through {formatShortDate(d.upcomingLaterUntil)}.</T>
        ) : (
          <View testID="upcoming">
            <T variant="footnote" color="textTertiary" style={{ marginBottom: 4 }}>{UPCOMING_NOTE}</T>
            {upcoming.length === 0 && <T color="textSecondary" testID="upcoming-none">Nothing scheduled through {formatShortDate(d.upcomingUntil)}.</T>}
            {upcoming.map((u, i) => (
              <ListRow
                key={u.id}
                testID="upcoming-row"
                last={i === upcoming.length - 1}
                titleLines={0}
                icon={<DateTile date={u.date} />}
                title={u.label}
                subtitle={
                  <View style={{ gap: 3 }}>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><StatusBadge u={u} /></View>
                    {!u.affectsCash && <T variant="caption" color="textTertiary">Charged to a card, not from cash</T>}
                    {u.coveredByEarlierPayment && <T variant="caption" color="textTertiary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T>}
                  </View>
                }
                right={<View style={{ alignItems: 'flex-end', gap: 2 }}><UpcomingAmount u={u} cur={cur} />{u.occurrence && u.status !== 'skipped' && <T variant="footnote" color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{u.isIncome ? 'Record' : 'Mark paid'}</T>}</View>}
                accessibilityLabel={upcomingSpoken(u, cur)}
                {...(u.occurrence && u.status !== 'skipped'
                  ? { onPress: () => actions.add({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, ...(u.occurrence!.amountCents ? { amountCents: u.occurrence!.amountCents } : {}) }) }
                  : {})}
              />
            ))}
            {later.shown.length > 0 && (
              <View testID="upcoming-later" style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border, gap: 6 }}>
                <T variant="overline" color="textSecondary" accessibilityRole="header">{UPCOMING_LATER_TITLE}</T>
                {later.shown.map((u) => (
                  <View key={u.id} testID="upcoming-later-row" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessible accessibilityLabel={upcomingSpoken(u, cur).replace(/ Tap to .*$/, '')}>
                    <T variant="footnote" color="textTertiary" style={{ width: 52 }}>{formatShortDate(u.date)}</T>
                    <T variant="callout" style={{ flex: 1 }}>{u.label}{!u.affectsCash ? ' · card' : ''}</T>
                    <UpcomingAmount u={u} cur={cur} />
                  </View>
                ))}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                  <T variant="footnote" color="textTertiary">{later.more > 0 ? `${later.more} more through ${formatShortDate(later.until)}.` : `Safe to Spend looks through ${formatShortDate(later.until)}.`}</T>
                  <LinkButton title="See all in Planning" onPress={() => actions.open('/planning')} />
                </View>
              </View>
            )}
            <LinkButton title={showHelp ? 'Hide what the labels mean' : 'What do these labels mean?'} onPress={() => setShowHelp((v) => !v)} />
            {showHelp && (
              <View testID="status-help" style={{ gap: 8, marginTop: 4 }}>
                {statuses.map((u) => (
                  <View key={`${u.status}:${u.isIncome}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                    <StatusBadge u={u} />
                    <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{STATUS_HELP[u.status](u.isIncome)}</T>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}
      </Card>

      {/* 3. Accounts (Phase 10L, as the web): each account, then the recorded balance they add up to */}
      <Card title="Accounts" right={<LinkButton title="See by day" onPress={() => actions.open('/balance')} />} testID="accounts-card">
        {accounts.rows.map((r, i) => (
          <View key={r.accountId} testID="account-row" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: 'Inter_600SemiBold' }}>{r.name}{r.archived ? ' · archived' : ''}</T>
              {r.pendingCents !== 0 && <T variant="footnote" color="textTertiary">includes <Money cents={r.pendingCents} currency={cur} sign="always" variant="footnote" color="textTertiary" /> pending</T>}
            </View>
            {r.kind === 'card'
              ? <T><Money cents={Math.abs(r.cents)} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} /><T color="textTertiary"> {r.cents >= 0 ? 'owed' : 'in credit'}</T></T>
              : <Money cents={r.cents} currency={cur} color={r.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
          </View>
        ))}
        {accounts.more > 0 && <LinkButton title={`${accounts.more} more account${accounts.more === 1 ? '' : 's'} in Settings`} onPress={() => actions.open('/manage/accounts')} />}
        <View style={{ marginTop: accounts.rows.length ? 10 : 0, paddingTop: accounts.rows.length ? 12 : 0, borderTopWidth: accounts.rows.length ? 1 : 0, borderTopColor: c.border }}>
          <T variant="footnote" color="textTertiary" style={{ fontFamily: 'Inter_600SemiBold' }}>{TERMS.recordedBalance}</T>
          <Money cents={d.balances.availableCashCents} currency={cur} variant="title2" color={d.balances.availableCashCents < 0 ? 'negative' : 'text'} testID="recorded-balance" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Inter_700Bold' }} />
          <T variant="footnote" color="textSecondary" testID="recorded-balance-sub">
            {d.balances.cardOwedCents > 0 ? `Across spendable accounts · ${formatCents(d.balances.cardOwedCents, cur)} ${TERMS.cardOwed.toLowerCase()}` : 'Across spendable accounts'}
          </T>
          <LinkButton title={TERMS.whyThisNumber} onPress={() => actions.explain(d.recordedBalanceExplanation)} />
        </View>
      </Card>

      {/* 4. This month's budget (the Budget screen's own figures; only when a budget is set) */}
      {budget.anyBudget && (
        <Card title={`Budget · ${formatMonthYear(today)}`} right={<LinkButton title="Open Budget" onPress={() => actions.open('/budget')} />} testID="home-budget">
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <T>{budget.summary.remainingCents < 0 ? 'Over budget' : 'Left to spend'}</T>
            <Money cents={Math.abs(budget.summary.remainingCents)} currency={cur} variant="headline" testID="home-budget-left" color={budget.summary.remainingCents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} />
          </View>
          <View style={{ marginVertical: 10 }}>
            <Meter large pct={budget.totalPct} over={budget.summary.remainingCents < 0} mark={budget.monthPct} label={`${budget.totalPct}% of the budget spent, ${budget.monthPct}% of the month gone`} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <T variant="footnote" color="textTertiary"><Money cents={budget.summary.spentBudgetedCents} currency={cur} variant="footnote" color="textTertiary" /> spent of <Money cents={budget.summary.budgetedCents} currency={cur} variant="footnote" color="textTertiary" /></T>
            <T variant="footnote" color="textTertiary">Today</T>
          </View>
        </Card>
      )}
      {/* 5. What happens next (Phase 10L: after the budget, as the web): month-end, any low point not already shown, and the chart. Tap a figure for "Why this number?". */}
      <Card title={TERMS.projectedMonthEnd}>
        <Money cents={d.monthEnd.cents} currency={cur} variant="title1" color={d.monthEnd.cents < 0 ? 'negative' : 'text'} testID="month-end" numberOfLines={1} adjustsFontSizeToFit />
        <T variant="footnote" color="textSecondary" testID="month-end-delta">
          <Money cents={Math.abs(delta)} currency={cur} variant="footnote" color="textSecondary" /> {delta >= 0 ? 'more' : 'less'} than you have today, by {formatShortDate(d.monthEnd.date)}.
        </T>
        <LinkButton title={TERMS.whyThisNumber} onPress={() => actions.explain(d.monthEnd.explanation)} />
        {(view.show.monthLow || view.show.lowBeforeIncome || view.show.endOfDay || !lb) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, marginTop: 12, paddingTop: 12, borderTopWidth: 1, borderTopColor: c.border }} testID="key-balances">
            {view.show.monthLow && (
              <Stat testID="lowest" label={TERMS.lowestBalance} cents={d.lowestThroughMonthEnd.cents} cur={cur}
                sub={LOWEST_MONTH_SUB(formatShortDate(d.lowestThroughMonthEnd.date), formatShortDate(d.monthEnd.date))} onWhy={() => actions.explain(d.lowestThroughMonthEnd.explanation)} />
            )}
            {lb ? (view.show.lowBeforeIncome && (
              <Stat testID="lowest-before-income" label={TERMS.lowestBeforeIncome} cents={lb.cents} cur={cur}
                sub={`${formatShortDate(lb.date)} · next income ${formatShortDate(lb.nextIncome.date)}`} onWhy={() => actions.explain(lb.explanation)} />
            )) : (
              // mobile Home has no "Next income" card, so say it here
              <Stat testID="lowest-before-income" label={TERMS.lowestBeforeIncome} cents={null} cur={cur} sub="No income with a known amount is scheduled" />
            )}
            {view.show.endOfDay && (
              <Stat testID="end-of-day" label={TERMS.endOfDay} cents={d.endOfDay.cents} cur={cur} sub="After what is scheduled today" onWhy={() => actions.explain(d.endOfDay.explanation)} />
            )}
          </View>
        )}
        <View onLayout={(e) => setChartW(e.nativeEvent.layout.width)} style={{ marginTop: 12 }}>
          <ForecastChart forecast={d.forecast} currency={cur} low={d.lowestThroughMonthEnd} reserve={data.settings.minReserveCents} width={chartW} />
        </View>
      </Card>
      {warnings.length > 0 && (
        <Card title="Needs attention">
          {warnings.slice(0, 5).map((w) => (
            <View key={w.id} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8 }}>
              {w.severity === 'critical' ? <CircleAlert size={18} color={c.negative} /> : w.severity === 'warning' ? <AlertTriangle size={18} color={c.warning} /> : <Info size={18} color={c.textTertiary} />}
              <View style={{ flex: 1 }}>
                <T style={{ fontFamily: 'Inter_600SemiBold' }}>{w.title}</T>
                <T variant="footnote" color="textSecondary">{w.detail}</T>
              </View>
            </View>
          ))}
          {warnings.length > 5 && <LinkButton title={`${warnings.length - 5} more in Planning`} onPress={() => actions.open('/planning')} />}
        </Card>
      )}
      {/* Phase 6B / 8F: one concise entry, only when Insights lists something (no empty card, no count of nothing) */}
      {insightCount > 0 && (
        <View testID="home-insights" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, backgroundColor: c.surface, borderRadius: 16, borderWidth: 1, borderColor: c.border, paddingHorizontal: 14, paddingVertical: 12 }}>
          <Lightbulb size={17} color={c.accent} />
          <T variant="callout" style={{ flex: 1, minWidth: 140 }}>{INSIGHTS_HOME_LINE(insightCount)}.</T>
          <Button kind="secondary" small title="View Insights" onPress={() => actions.open('/insights')} style={{ minHeight: 44 }} />
        </View>
      )}
      {/* 6. This week (Phase 10L): what was spent in the last 7 days, by category */}
      <Card title="This week">
        <WeekBars week={week} colors={colors} names={catNames} currency={cur} />
      </Card>
      {/* 5. Recent transactions */}
      <Card title="Recent transactions" right={view.recent.length > 0 ? <LinkButton title="View all" onPress={() => actions.open('/transactions')} /> : undefined}>
        {view.recent.length === 0 ? (
          <T color="textSecondary" testID="recent-empty">Nothing recorded yet. Add a purchase or import a statement.</T>
        ) : (
          <View testID="recent">
            {view.recent.map((t, i) => {
              const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
              const r = recentRow(t, cat?.name);
                  const rowCur = recentRowCurrency(t, data.accounts, cur); // Phase 9P: the account's own currency, never converted
              return (
                <ListRow
                  key={t.id}
                  testID="recent-row"
                  last={i === view.recent.length - 1}
                  icon={<CatCircle icon={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} inflow={r.inflow} color={!r.inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined} />}
                  title={r.title}
                  subtitle={`${formatShortDate(t.date)} · ${r.meta}`}
                  right={<Money cents={r.cents} currency={rowCur} sign={r.sign} color={r.inflow ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
                  onPress={() => actions.add({ editId: t.id })}
                  accessibilityLabel={`Edit ${r.title}`}
                />
              );
            })}
          </View>
        )}
      </Card>


    </>
  );
}

/** Phase 10L: Upcoming's calendar tile ("18 NOV"); decorative, the full date is in the row's spoken label. */
function DateTile({ date }: { date: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="date-tile" style={{ width: 44, paddingVertical: 4, borderRadius: 10, backgroundColor: c.accentSoft, alignItems: 'center' }}>
      <T style={{ fontFamily: 'Inter_700Bold', fontSize: 17, lineHeight: 20 }}>{Number(date.slice(8))}</T>
      <T variant="caption" color="accent" style={{ fontFamily: 'Inter_700Bold', textTransform: 'uppercase', letterSpacing: 0.5 }}>{formatShortDate(date).split(' ')[0]}</T>
    </View>
  );
}

function Stat({ label, cents, cur, sub, onWhy, testID }: { label: string; cents: number | null; cur: string; sub: string; onWhy?: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ width: '50%', paddingRight: 10 }} testID={testID}>
      <Pressable onPress={onWhy} disabled={!onWhy} accessibilityRole={onWhy ? 'button' : undefined} accessibilityLabel={onWhy ? `${TERMS.whyThisNumber} ${label}` : undefined} hitSlop={6}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <T variant="caption" color="textTertiary" style={{ flexShrink: 1 }}>{label}</T>
        {onWhy && <CircleHelp size={13} color={c.textTertiary} />}
      </Pressable>
      {cents === null ? (
        <T variant="headline" color="textTertiary">Not available</T>
      ) : (
        <Money cents={cents} currency={cur} variant="headline" color={cents < 0 ? 'negative' : 'text'} numberOfLines={1} adjustsFontSizeToFit />
      )}
      <T variant="caption" color="textTertiary">{sub}</T>
    </View>
  );
}

function UpcomingAmount({ u, cur }: { u: UpcomingItem; cur: string }) {
  if (u.status === 'unknown') return <T color="textTertiary">Not set</T>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', paddingTop: 1 }}>
      {u.status === 'estimated' && <T color="warning" accessibilityLabel="about" style={{ fontFamily: 'Inter_600SemiBold' }}>≈</T>}
      <Money cents={u.cents} currency={u.currency ?? cur} sign="always" color={u.cents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
    </View>
  );
}

/** One spoken line per row: name, date, status and what it means, amount, and what tapping does. */
function upcomingSpoken(u: UpcomingItem, cur: string): string {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const amount = u.status === 'unknown' ? 'amount unknown' : `${u.status === 'estimated' ? 'about ' : ''}${formatCents(u.cents, u.currency ?? cur, { sign: 'always' })}`;
  const tap = u.occurrence && u.status !== 'skipped' ? ` Tap to ${u.isIncome ? 'record as received' : 'mark paid'}.` : '';
  return `${u.label}, ${formatWeekdayDate(u.date)}. ${label}: ${STATUS_HELP[u.status](u.isIncome)} ${amount}.${u.coveredByEarlierPayment ? ` ${FULL_BALANCE_COVERED}.` : ''}${tap}`;
}
