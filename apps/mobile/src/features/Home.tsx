import { AlertTriangle, Check, ChevronDown, ChevronRight, CircleAlert, Info, Lightbulb, Scale } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { balanceRows, BUDGET_UI, buildBudgetView, buildHomeView, buildMonthChecklist, catchUp, recentRow, recentRowCurrency, upcomingLaterPreview, warningsBesideCatchUp } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { formatCents, formatMonthYear, formatShortDate, FULL_BALANCE_COVERED, formatWeekdayDate, INCOME_STATUS_LABEL, LOWEST_MONTH_SUB, LOWEST_THROUGH, OCCURRENCE_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, STATUS_HELP, TERMS, UPCOMING_LATER_TITLE, UPCOMING_NOTE, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { AddPrefill } from '../state/nav';
import { LinkButton } from '../ui/Button';
import { CatCircle, useCategoryColors } from '../ui/CatCircle';
import { Group, GroupRow } from '../ui/Group';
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

const WARNINGS_ON_HOME = 2;

/**
 * Mobile Home, Phase 11B (Budget First, the owner-approved spec; the same order and figures as the web):
 * 1. Safe to Spend (Why this number? and Can I afford this?), 2. Needs attention (only when there is something),
 * 3. Budgets (what is left of each, against how far through the month it is), 4. Bills and income this month (a
 * checklist: to come, tap to Mark paid / Record, then Done), 5. Accounts (balances, the recorded balance, the projected
 * month-end balance, Balance by day), 6. Insights (when there are any), 7. Recent (3, then View all). The runway and
 * the cash chart moved to Planning, This week to Reports. Every amount is the engine's (shared view models).
 */
export function HomeView({ data, today, backup, actions, insightCount = 0 }: { data: WorkspaceData; today: ISODate; backup: { due: boolean; reason: string | null }; actions: HomeActions; /** Phase 6B: insights listed now (one quiet line when > 0). */ insightCount?: number }) {
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  const view = useMemo(() => buildHomeView(data, today), [data, today]);
  const d = view.dashboard;
  const sts = d.safeToSpend;
  const cats = useMemo(() => new Map(data.categories.map((x) => [x.id, x])), [data.categories]);
  const lb = d.lowestBeforeNextIncome;
  const delta = view.monthEndDeltaCents;
  const later = upcomingLaterPreview(d);
  const pastDue = useMemo(() => catchUp(d), [d]);
  const warnings = useMemo(() => warningsBesideCatchUp(d.warnings), [d]);
  const checklist = useMemo(() => buildMonthChecklist(data, today, d), [data, today, d]);
  const toCome = checklist.toCome.filter((u) => u.status !== 'overdue'); // past-due items: one line here, reviewed in Planning
  const pastDueText = pastDue.count === 0 ? '' : pastDue.count === 1 ? PAST_DUE_SUMMARY(1, formatWeekdayDate(pastDue.oldest!), pastDue.groups[0]!.name) : PAST_DUE_SUMMARY(pastDue.count, formatShortDate(pastDue.oldest!));
  const statuses = [...new Map(toCome.map((u) => [`${u.status}:${u.isIncome}`, u])).values()];
  const accounts = useMemo(() => balanceRows(d.balances), [d.balances]);
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);
  const budgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null), [budget]);
  const notBudgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents === null && r.spentCents !== 0), [budget]);
  const colors = useCategoryColors(data.categories);
  const [open, setOpen] = useState({ other: false, done: false, later: false, help: false });
  const toggle = (k: keyof typeof open) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const month = formatMonthYear(today).split(' ')[0]!;

  return (
    <>
      {backup.due && (
        <Pressable onPress={() => actions.open('/manage/backup')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 14 }}>
          <Info size={18} color={c.iconMuted} />
          <T variant="callout" style={{ flex: 1 }}>{backup.reason} Tap to back up.</T>
        </Pressable>
      )}

      {/* 1. Safe to Spend */}
      <Group testID="sts-card">
        <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 14 }}>
          <Pressable onPress={() => actions.explain(view.stsExplanation)} accessibilityRole="button" accessibilityLabel={`${TERMS.whyThisNumber} ${TERMS.safeToSpend}`} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', minHeight: 28 }}>
            <T variant="callout" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Inter_600SemiBold' }}>{TERMS.safeToSpend}</T>
            <Info size={16} color={c.iconMuted} />
          </Pressable>
          <View testID="safe-to-spend">
            {sts.cents < 0
              ? <View><T variant="footnote" color="negative" style={{ fontFamily: 'Inter_600SemiBold' }}>{TERMS.shortBy}</T><Money cents={sts.shortfallCents} currency={cur} variant="hero" color="negative" splitCents numberOfLines={1} adjustsFontSizeToFit /></View>
              : <Money cents={sts.cents} currency={cur} variant="hero" splitCents numberOfLines={1} adjustsFontSizeToFit />}
          </View>
          <T variant="footnote" color={sts.cents >= 0 && !sts.dependableIncome ? 'warning' : 'textSecondary'} testID="sts-caption">
            {sts.cents < 0 ? `What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.` : sts.caption}
          </T>
          {view.show.stsLow && (
            <View testID="sts-low" accessible accessibilityLabel={`${LOWEST_THROUGH(formatShortDate(sts.horizonEnd))} · ${formatShortDate(sts.lowPoint.date)}, ${formatCents(sts.lowPoint.cents, cur)}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: c.border }}>
              <View style={{ flex: 1 }}>
                <T variant="footnote" color="textSecondary">{LOWEST_THROUGH(formatShortDate(sts.horizonEnd))}</T>
                <T variant="footnote" color="textSecondary" testID="sts-low-date">{formatShortDate(sts.lowPoint.date)}</T>
              </View>
              <Money cents={sts.lowPoint.cents} currency={cur} color={sts.lowPoint.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
            </View>
          )}
          {sts.nextAfterNote && <T variant="footnote" color="textSecondary" testID="sts-next" style={{ marginTop: 6 }}>{sts.nextAfterNote}</T>}
          {sts.excludedIncome.length > 0 && (
            <T variant="footnote" color="textSecondary" testID="sts-excluded" style={{ marginTop: 6 }}>{sts.excludedIncome.length} income item{sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.</T>
          )}
        </View>
        <LinkRow icon={<Scale size={18} color={c.accent} />} title={TERMS.canIAfford} onPress={() => actions.open('/afford')} testID="home-afford" />
      </Group>

      {/* 2. Needs attention */}
      {warnings.length > 0 && (
        <View style={{ gap: 8 }} testID="warnings">
          {warnings.slice(0, WARNINGS_ON_HOME).map((w) => (
            <View key={w.id} style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, backgroundColor: w.severity === 'critical' ? c.negativeSoft : c.warningSoft }}>
              {w.severity === 'critical' ? <CircleAlert size={20} color={c.negative} /> : w.severity === 'warning' ? <AlertTriangle size={20} color={c.warning} /> : <Info size={20} color={c.iconMuted} />}
              <View style={{ flex: 1 }}>
                <T style={{ fontFamily: 'Inter_600SemiBold' }}>{w.title}</T>
                <T variant="footnote" color="textSecondary">{w.detail}</T>
              </View>
            </View>
          ))}
          {warnings.length > WARNINGS_ON_HOME && <LinkButton title={`${warnings.length - WARNINGS_ON_HOME} more in Planning`} onPress={() => actions.open('/planning')} />}
        </View>
      )}

      {/* 3. Budgets */}
      <Group title="Budgets" right={<LinkButton title={budget.anyBudget ? 'Edit' : 'Set budgets'} onPress={() => actions.open('/budget')} />} testID="home-budget">
        {budget.anyBudget ? (
          <>
            <View style={{ padding: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                <Money cents={Math.abs(budget.summary.remainingCents)} currency={cur} variant="title1" testID="home-budget-left" color={budget.summary.remainingCents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} />
                <T variant="footnote" color="textSecondary">{budget.summary.remainingCents < 0 ? 'over' : 'left'} of <Money cents={budget.summary.budgetedCents} currency={cur} variant="footnote" color="textSecondary" /></T>
              </View>
              <PaceBar pct={budget.totalPct} mark={budget.monthPct} over={budget.summary.remainingCents < 0} label={`${budget.totalPct}% of the budget spent, ${budget.monthPct}% of the month gone`} big testID="home-budget-pace" />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <T variant="caption" color="textSecondary">{budget.totalPct}% spent</T>
                <T variant="caption" color="textSecondary">{budget.monthPct}% of {month} gone</T>
              </View>
            </View>
            {budgeted.map((r) => {
              const over = r.over;
              const pct = r.budgetCents ? Math.min(100, Math.max(0, (r.spentCents / r.budgetCents) * 100)) : 0;
              const left = Math.abs(r.remainingCents ?? 0);
              return (
                <Pressable key={r.categoryId} testID="home-budget-row" onPress={() => actions.open('/budget')} accessibilityRole="button"
                  accessibilityLabel={`${r.name}: ${formatCents(left, cur)} ${over ? 'over' : 'left'}, ${formatCents(r.spentCents, cur)} of ${formatCents(r.budgetCents ?? 0, cur)} spent`}
                  style={({ pressed }) => ({ flexDirection: 'row', gap: 12, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                  <CatCircle icon={r.icon} color={colors.get(r.categoryId)} />
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                      <T numberOfLines={1} style={{ flexShrink: 1, fontFamily: 'Inter_500Medium' }}>{r.name}</T>
                      <T><Money cents={left} currency={cur} variant="headline" color={over ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} /><T variant="caption" color={over ? 'negative' : 'textSecondary'}> {over ? 'over' : 'left'}</T></T>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <View style={{ flex: 1 }}><PaceBar pct={pct} mark={budget.monthPct} over={over} color={colors.get(r.categoryId)} /></View>
                      <T variant="caption" color="textSecondary"><Money cents={r.spentCents} currency={cur} variant="caption" color="textSecondary" /> of <Money cents={r.budgetCents ?? 0} currency={cur} variant="caption" color="textSecondary" /></T>
                    </View>
                  </View>
                </Pressable>
              );
            })}
            {notBudgeted.length > 0 && (
              <>
                <FoldRow title={BUDGET_UI.notBudgeted} count={notBudgeted.length} right={<Money cents={notBudgeted.reduce((a, r) => a + r.spentCents, 0)} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} />} open={open.other} onPress={() => toggle('other')} testID="home-not-budgeted" />
                {open.other && notBudgeted.map((r) => (
                  <View key={r.categoryId} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, marginLeft: 62, marginRight: 16, borderTopWidth: 1, borderTopColor: c.border }}>
                    <T color="textSecondary">{r.name}</T><Money cents={r.spentCents} currency={cur} color="textSecondary" />
                  </View>
                ))}
              </>
            )}
          </>
        ) : (
          <GroupRow first><T color="textSecondary">No budgets set yet.</T></GroupRow>
        )}
      </Group>

      {/* 4. Bills and income this month: a checklist */}
      <Group title={`Bills and income · ${month}`} right={<T variant="footnote" color="textSecondary" testID="checklist-count">{checklist.done.length} of {checklist.total} done</T>}>
        {pastDue.count > 0 && (
          <Pressable testID="past-due" accessibilityRole="button" accessibilityLabel={`${PAST_DUE_TITLE}. ${pastDueText}. Review in Planning.`} onPress={() => actions.open('/planning')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
            <CircleAlert size={20} color={c.negative} />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: 'Inter_600SemiBold' }}>{PAST_DUE_TITLE}</T>
              <T variant="footnote" color="textSecondary" testID="past-due-summary">{pastDueText}</T>
            </View>
            <T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>Review</T>
          </Pressable>
        )}
        {checklist.total === 0 && d.upcomingLater.length === 0 && pastDue.count === 0 ? (
          <GroupRow first><T color="textSecondary" testID="upcoming-empty">No bills, paychecks or planned expenses through {formatShortDate(d.upcomingLaterUntil)}.</T></GroupRow>
        ) : (
          <>
            {toCome.length === 0 && <GroupRow first={pastDue.count === 0}><T color="textSecondary" testID="upcoming-none">Nothing scheduled through {formatShortDate(checklist.to)}.</T></GroupRow>}
            <View testID="upcoming">
              {toCome.map((u, i) => {
                const can = !!u.occurrence && u.status !== 'skipped';
                return (
                  <Pressable key={u.id} testID="upcoming-row" accessibilityRole={can ? 'button' : undefined} accessibilityLabel={upcomingSpoken(u, cur)} disabled={!can}
                    onPress={() => actions.add({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, ...(u.occurrence!.amountCents ? { amountCents: u.occurrence!.amountCents } : {}) })}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: i === 0 && pastDue.count === 0 ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                    <View testID="checklist-tick" style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: c.iconMuted, opacity: can ? 1 : 0.4 }} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T style={{ fontFamily: 'Inter_500Medium' }}>{u.label}</T>
                      <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <T variant="footnote" color="textSecondary">{formatWeekdayDate(u.date)}</T><StatusBadge u={u} />
                      </View>
                      {!u.affectsCash && <T variant="caption" color="textSecondary">Charged to a card, not from cash</T>}
                      {u.coveredByEarlierPayment && <T variant="caption" color="textSecondary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T>}
                    </View>
                    <UpcomingAmount u={u} cur={cur} />
                  </Pressable>
                );
              })}
            </View>
            {checklist.done.length > 0 && (
              <>
                <FoldRow title="Done" count={checklist.done.length} open={open.done} onPress={() => toggle('done')} testID="checklist-done-toggle" />
                {open.done && (
                  <View testID="checklist-done">
                    {checklist.done.map((x) => (
                      <GroupRow key={x.key}>
                        <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: x.status === 'confirmed' ? c.positive : 'transparent', borderWidth: x.status === 'confirmed' ? 0 : 2, borderStyle: 'dashed', borderColor: c.iconMuted }}>
                          {x.status === 'confirmed' && <Check size={15} color={c.surface} strokeWidth={2.6} />}
                        </View>
                        <View style={{ flex: 1 }}>
                          <T color="textSecondary">{x.label}</T>
                          <T variant="footnote" color="textSecondary">{formatWeekdayDate(x.date)} · <T variant="footnote" color={x.status === 'confirmed' ? 'positive' : 'textSecondary'}>{x.status === 'skipped' ? (x.isIncome ? INCOME_STATUS_LABEL.skipped : OCCURRENCE_STATUS_LABEL.skipped) : x.isIncome ? INCOME_STATUS_LABEL.confirmed : OCCURRENCE_STATUS_LABEL.confirmed}</T></T>
                        </View>
                        <Money cents={x.cents} currency={cur} sign="always" color="textSecondary" />
                      </GroupRow>
                    ))}
                  </View>
                )}
              </>
            )}
            {later.shown.length > 0 && (
              <>
                <FoldRow title={UPCOMING_LATER_TITLE} sub={`through ${formatShortDate(later.until)}`} open={open.later} onPress={() => toggle('later')} testID="upcoming-later-toggle" />
                {open.later && (
                  <View testID="upcoming-later" style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}>
                    {later.shown.map((u) => (
                      <View key={u.id} testID="upcoming-later-row" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessible accessibilityLabel={upcomingSpoken(u, cur).replace(/ Tap to .*$/, '')}>
                        <T variant="footnote" color="textSecondary" style={{ width: 52 }}>{formatShortDate(u.date)}</T>
                        <T variant="callout" style={{ flex: 1 }}>{u.label}{!u.affectsCash ? ' · card' : ''}</T>
                        <UpcomingAmount u={u} cur={cur} />
                      </View>
                    ))}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                      <T variant="footnote" color="textSecondary">{later.more > 0 ? `${later.more} more through ${formatShortDate(later.until)}.` : `Safe to Spend looks through ${formatShortDate(later.until)}.`}</T>
                      <LinkButton title="See all in Planning" onPress={() => actions.open('/planning')} />
                    </View>
                  </View>
                )}
              </>
            )}
            {toCome.length > 0 && (
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border }}>
                <T variant="footnote" color="textSecondary" testID="upcoming-note">{UPCOMING_NOTE}</T>
              </View>
            )}
            {statuses.length > 0 && (
              <>
                <FoldRow title="What do these labels mean?" open={open.help} onPress={() => toggle('help')} accent />
                {open.help && (
                  <View testID="status-help" style={{ gap: 8, paddingHorizontal: 16, paddingBottom: 12 }}>
                    {statuses.map((u) => (
                      <View key={`${u.status}:${u.isIncome}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                        <StatusBadge u={u} />
                        <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{STATUS_HELP[u.status](u.isIncome)}</T>
                      </View>
                    ))}
                  </View>
                )}
              </>
            )}
          </>
        )}
      </Group>

      {/* 5. Accounts */}
      <Group title="Accounts" right={<LinkButton title="Edit" onPress={() => actions.open('/manage/accounts')} />} testID="accounts-card">
        {accounts.rows.map((r, i) => (
          <GroupRow key={r.accountId} first={i === 0} testID="account-row">
            <View style={{ flex: 1 }}>
              <T>{r.name}{r.archived ? ' · archived' : ''}</T>
              {r.pendingCents !== 0 && <T variant="footnote" color="textSecondary">includes <Money cents={r.pendingCents} currency={cur} sign="always" variant="footnote" color="textSecondary" /> pending</T>}
            </View>
            {r.kind === 'card'
              ? <T><Money cents={Math.abs(r.cents)} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} /><T color="textSecondary"> {r.cents >= 0 ? 'owed' : 'in credit'}</T></T>
              : <Money cents={r.cents} currency={cur} color={r.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
          </GroupRow>
        ))}
        {accounts.more > 0 && <GroupRow><LinkButton title={`${accounts.more} more account${accounts.more === 1 ? '' : 's'} in Settings`} onPress={() => actions.open('/manage/accounts')} /></GroupRow>}
        <FigRow first={accounts.rows.length === 0} label={TERMS.recordedBalance} onWhy={() => actions.explain(d.recordedBalanceExplanation)}
          sub={<T variant="footnote" color="textSecondary" testID="recorded-balance-sub">{d.balances.cardOwedCents > 0 ? `Across spendable accounts · ${formatCents(d.balances.cardOwedCents, cur)} ${TERMS.cardOwed.toLowerCase()}` : 'Across spendable accounts'}</T>}
          value={<Money cents={d.balances.availableCashCents} currency={cur} variant="headline" color={d.balances.availableCashCents < 0 ? 'negative' : 'text'} testID="recorded-balance" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Inter_700Bold', maxWidth: '60%' }} />} />
        <FigRow label={TERMS.projectedMonthEnd} onWhy={() => actions.explain(d.monthEnd.explanation)}
          sub={<T variant="footnote" color="textSecondary" testID="month-end-delta"><Money cents={Math.abs(delta)} currency={cur} variant="footnote" color="textSecondary" /> {delta >= 0 ? 'more' : 'less'} than you have today, by {formatShortDate(d.monthEnd.date)}.</T>}
          value={<Money cents={d.monthEnd.cents} currency={cur} variant="headline" color={d.monthEnd.cents < 0 ? 'negative' : 'text'} testID="month-end" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Inter_700Bold', maxWidth: '60%' }} />} />
        {(view.show.monthLow || view.show.lowBeforeIncome || view.show.endOfDay || !lb) && (
          <View testID="key-balances">
            {view.show.monthLow && (
              <FigRow testID="lowest" label={TERMS.lowestBalance} onWhy={() => actions.explain(d.lowestThroughMonthEnd.explanation)}
                sub={<T variant="footnote" color="textSecondary">{LOWEST_MONTH_SUB(formatShortDate(d.lowestThroughMonthEnd.date), formatShortDate(d.monthEnd.date))}</T>}
                value={<Money cents={d.lowestThroughMonthEnd.cents} currency={cur} color={d.lowestThroughMonthEnd.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />} />
            )}
            {lb ? (view.show.lowBeforeIncome && (
              <FigRow testID="lowest-before-income" label={TERMS.lowestBeforeIncome} onWhy={() => actions.explain(lb.explanation)}
                sub={<T variant="footnote" color="textSecondary">{`${formatShortDate(lb.date)} · next income ${formatShortDate(lb.nextIncome.date)}`}</T>}
                value={<Money cents={lb.cents} currency={cur} color={lb.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />} />
            )) : (
              <FigRow testID="lowest-before-income" label={TERMS.lowestBeforeIncome} sub={<T variant="footnote" color="textSecondary">No income with a known amount is scheduled</T>} value={<T color="textSecondary">Not available</T>} />
            )}
            {view.show.endOfDay && (
              <FigRow testID="end-of-day" label={TERMS.endOfDay} onWhy={() => actions.explain(d.endOfDay.explanation)} sub={<T variant="footnote" color="textSecondary">After what is scheduled today</T>}
                value={<Money cents={d.endOfDay.cents} currency={cur} color={d.endOfDay.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />} />
            )}
          </View>
        )}
        <LinkRow title="Balance by day" onPress={() => actions.open('/balance')} testID="home-by-day" />
      </Group>

      {/* 6. Insights */}
      {insightCount > 0 && (
        <Group testID="home-insights">
          <LinkRow first icon={<Lightbulb size={18} color={c.accent} />} title={INSIGHTS_HOME_LINE(insightCount)} onPress={() => actions.open('/insights')} label={`${INSIGHTS_HOME_LINE(insightCount)}. View Insights`} />
        </Group>
      )}

      {/* 7. Recent */}
      <Group title="Recent" right={view.recent.length > 0 ? <LinkButton title="View all" onPress={() => actions.open('/transactions')} /> : undefined}>
        {view.recent.length === 0 ? (
          <GroupRow first><T color="textSecondary" testID="recent-empty">Nothing recorded yet. Add a purchase or import a statement.</T></GroupRow>
        ) : (
          <View testID="recent">
            {view.recent.map((t, i) => {
              const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
              const r = recentRow(t, cat?.name);
              const rowCur = recentRowCurrency(t, data.accounts, cur);
              return (
                <Pressable key={t.id} testID="recent-row" accessibilityRole="button" accessibilityLabel={`Edit ${r.title}`} onPress={() => actions.add({ editId: t.id })}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                  <CatCircle icon={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} inflow={r.inflow} color={!r.inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1} style={{ fontFamily: 'Inter_500Medium' }}>{r.title}</T>
                    <T variant="footnote" color="textSecondary" numberOfLines={1}>{`${formatShortDate(t.date)} · ${r.meta}`}</T>
                  </View>
                  <Money cents={r.cents} currency={rowCur} sign={r.sign} color={r.inflow ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
                </Pressable>
              );
            })}
          </View>
        )}
      </Group>
    </>
  );
}

/** A row that opens something: an optional icon, the name in accent blue, a chevron. */
function LinkRow({ icon, title, onPress, testID, first, label }: { icon?: ReactNode; title: string; onPress: () => void; testID?: string; first?: boolean; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
      {icon}
      <T color="accent" style={{ flex: 1, fontFamily: 'Inter_600SemiBold' }}>{title}</T>
      <ChevronRight size={18} color={c.iconMuted} />
    </Pressable>
  );
}

/** A folded section's row ("Done · 3"): opens and closes the rows under it. */
function FoldRow({ title, count, sub, right, open, onPress, testID, accent }: { title: string; count?: number; sub?: string; right?: ReactNode; open: boolean; onPress: () => void; testID?: string; accent?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 16, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
      <T color={accent ? 'accent' : 'text'} style={{ flex: 1 }}>{title}{count !== undefined && <T color="textSecondary"> · {count}</T>}{sub ? <T variant="footnote" color="textSecondary">{` · ${sub}`}</T> : null}</T>
      {right}
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}><ChevronDown size={18} color={c.iconMuted} /></View>
    </Pressable>
  );
}

/** A figure row: its name (tap for Why this number?), a short line under it, the amount on the right. */
function FigRow({ label, sub, value, onWhy, testID, first }: { label: string; sub: ReactNode; value: ReactNode; onWhy?: () => void; testID?: string; first?: boolean }) {
  const { c } = useTheme();
  return (
    <GroupRow first={first} testID={testID}>
      <View style={{ flex: 1 }}>
        <Pressable onPress={onWhy} disabled={!onWhy} accessibilityRole={onWhy ? 'button' : undefined} accessibilityLabel={onWhy ? `${TERMS.whyThisNumber} ${label}` : undefined} hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <T style={{ flexShrink: 1, fontFamily: 'Inter_500Medium' }}>{label}</T>
          {onWhy && <Info size={14} color={c.iconMuted} />}
        </Pressable>
        {sub}
      </View>
      {value}
    </GroupRow>
  );
}

/** Spending against the month: the fill is what's spent, the mark is today's place in the month. */
function PaceBar({ pct, mark, over, color, label, big, testID }: { pct: number; mark: number; over?: boolean; color?: string; label?: string; big?: boolean; testID?: string }) {
  const { c } = useTheme();
  const h = big ? 10 : 6;
  return (
    <View testID={testID} accessible={!!label} accessibilityRole={label ? 'image' : undefined} accessibilityLabel={label} importantForAccessibility={label ? 'yes' : 'no-hide-descendants'}
      style={{ height: h, borderRadius: h / 2, backgroundColor: c.surfaceMuted, marginVertical: big ? 12 : 0 }}>
      <View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.min(100, Math.max(0, pct))}%`, borderRadius: h / 2, backgroundColor: over ? c.negative : (color ?? c.text) }} />
      <View style={{ position: 'absolute', top: big ? -5 : -3, bottom: big ? -5 : -3, left: `${mark}%`, width: big ? 2 : 1.5, marginLeft: -1, borderRadius: 1, backgroundColor: big ? c.accent : c.iconMuted }} />
    </View>
  );
}

function UpcomingAmount({ u, cur }: { u: UpcomingItem; cur: string }) {
  if (u.status === 'unknown') return <T color="textSecondary">Not set</T>;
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
