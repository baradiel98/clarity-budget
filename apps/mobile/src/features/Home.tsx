import { AlertTriangle, Check, ChevronDown, ChevronRight, CircleAlert, Info, Lightbulb, ListChecks, Scale } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { BANK_TODAY_UI, balanceRows, BUDGET_UI, buildBalanceDay, budgetPace, buildBudgetView, buildHomeView, buildMonthChecklist, catchUp, paceWords, recentRow, recentRowCurrency, safeToSpendPerDay, TO_REVIEW_UI, toReviewCount, upcomingLaterPreview, warningsBesideCatchUp } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { formatCents, formatMonthYear, formatShortDate, FULL_BALANCE_COVERED, formatWeekdayDate, INCOME_STATUS_LABEL, LOWEST_MONTH_SUB, LOWEST_THROUGH, monthNameLong, OCCURRENCE_STATUS_LABEL, relativeDay, PAST_DUE_SUMMARY, PAST_DUE_TITLE, STATUS_HELP, TERMS, tr, UPCOMING_LATER_TITLE, UPCOMING_NOTE, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { AddPrefill } from '../state/nav';
import { LinkButton } from '../ui/Button';
import { CatCircle, useCategoryColors } from '../ui/CatCircle';
import { Group, GroupRow } from '../ui/Group';
import { Money } from '../ui/Money';
import { PaceChart } from '../ui/PaceChart';
import { CatPill } from '../ui/CatPill';
import { CategoryIcon } from '../ui/icons';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { AnimatedCircle, MOTION, useDrawIn, useReveal } from '../ui/motion';
import { StatusBadge } from '../ui/status';
import { T } from '../ui/Text';
import { rgba, useTheme } from '../ui/theme';

export interface HomeActions {
  explain: (ex: Explanation) => void;
  open: (path: '/capture' | '/afford' | '/manage/backup' | '/transactions' | '/planning' | '/insights' | '/ask' | '/budget' | '/manage/accounts' | '/balance' | '/to-review') => void;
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
  const waiting = useMemo(() => toReviewCount(data), [data]);
  const delta = view.monthEndDeltaCents;
  const later = upcomingLaterPreview(d);
  const pastDue = useMemo(() => catchUp(d), [d]);
  const warnings = useMemo(() => warningsBesideCatchUp(d.warnings), [d]);
  const checklist = useMemo(() => buildMonthChecklist(data, today, d), [data, today, d]);
  const toCome = checklist.toCome.filter((u) => u.status !== 'overdue'); // past-due items: one line here, reviewed in Planning
  const pastDueText = pastDue.count === 0 ? '' : pastDue.count === 1 ? PAST_DUE_SUMMARY(1, formatWeekdayDate(pastDue.oldest!), pastDue.groups[0]!.name) : PAST_DUE_SUMMARY(pastDue.count, formatShortDate(pastDue.oldest!));
  const statuses = [...new Map(toCome.map((u) => [`${u.status}:${u.isIncome}`, u])).values()];
  const accounts = useMemo(() => balanceRows(d.balances), [d.balances]);
  // Phase 19c: Balance by day for today (owner: "how much money I am supposed to have the day I login")
  const bank = useMemo(() => buildBalanceDay(data, today, today), [data, today]);
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);
  const budgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null), [budget]);
  const notBudgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents === null && r.spentCents !== 0), [budget]);
  const colors = useCategoryColors(data.categories);
  const [open, setOpen] = useState({ other: false, done: false, later: false, help: false });
  const toggle = (k: keyof typeof open) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const month = formatMonthYear(today).split(' ')[0]!;
  // Phase 12C (owner-approved combined design)
  // Phase 18 (the web's Phase 17 "Statement" hero): the shared hero blue as a diagonal gradient; red stays for Short by
  const { scheme } = useTheme();
  const short = sts.cents < 0;
  const hero = { bg: c.hero, end: c.heroEnd, short: scheme === 'dark' ? '#A8231B' : '#C0261B', ink: c.heroEnd };
  const chip = { backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: 999 } as const;
  const perDay = safeToSpendPerDay(sts, today);
  const pace = useMemo(() => budgetPace(data, today), [data, today]);
  const words = pace ? paceWords(pace, cur) : null;

  return (
    <>
      {backup.due && (
        <Pressable onPress={() => actions.open('/manage/backup')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 14, padding: 14 }}>
          <Info size={18} color={c.iconMuted} />
          <T variant="callout" style={{ flex: 1 }}>{backup.reason} {tr('Tap to back up.', 'Toca para hacer una copia de seguridad.')}</T>
        </Pressable>
      )}

      {/* 1. Safe to Spend (Phase 12C: the blue card; red when Short by). White text at ≥ 5:1 on both blues and reds. */}
      <View testID="sts-card" style={{ backgroundColor: short ? hero.short : hero.bg, borderRadius: 22, padding: 18, gap: 4, overflow: 'hidden',
        shadowColor: short ? hero.short : hero.bg, shadowOpacity: scheme === 'dark' ? 0 : 0.28, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: scheme === 'dark' ? 0 : 4 }}>
        {!short && (
          <Svg testID="sts-gradient" pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} width="100%" height="100%">
            <Defs>
              {/* 155° as on the web: from the top left toward the bottom right */}
              <LinearGradient id="stsHero" x1="0.29" y1="0" x2="0.71" y2="1">
                <Stop offset="0" stopColor={hero.bg} />
                <Stop offset="1" stopColor={hero.end} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill="url(#stsHero)" />
          </Svg>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <T variant="callout" accessibilityRole="header" style={{ color: '#FFFFFF', fontFamily: 'Inter_700Bold', flexShrink: 1 }}>{TERMS.safeToSpend}</T>
          <View style={{ flex: 1 }} />
          {perDay && (
            <View testID="sts-per-day" style={{ ...chip, paddingHorizontal: 10, paddingVertical: 3 }}>
              <T variant="footnote" num style={{ color: '#FFFFFF', fontFamily: 'Inter_700Bold' }}>{formatCents(perDay.cents, cur)} {tr('a day', 'al día')}</T>
            </View>
          )}
          <Pressable testID="why-sts" onPress={() => actions.explain(view.stsExplanation)} accessibilityRole="button" accessibilityLabel={`${TERMS.whyThisNumber} ${TERMS.safeToSpend}`} hitSlop={4}
            style={({ pressed }) => ({ ...chip, minHeight: 40, minWidth: 56, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <T variant="footnote" style={{ color: '#FFFFFF', fontFamily: 'Inter_700Bold' }}>{tr('Why?', '¿Por qué?')}</T>
          </Pressable>
        </View>
        <View testID="safe-to-spend">
          {sts.cents < 0
            ? <View><T variant="footnote" style={{ color: '#FFFFFF', fontFamily: 'Inter_600SemiBold' }}>{TERMS.shortBy}</T><Money cents={sts.shortfallCents} currency={cur} variant="hero" splitCents numberOfLines={1} adjustsFontSizeToFit style={{ color: '#FFFFFF' }} /></View>
            : <Money cents={sts.cents} currency={cur} variant="hero" splitCents numberOfLines={1} adjustsFontSizeToFit style={{ color: '#FFFFFF' }} />}
        </View>
        <T variant="footnote" testID="sts-caption" style={{ color: sts.cents >= 0 && !sts.dependableIncome ? '#FFE2A8' : '#FFFFFF' }}>
          {sts.cents < 0 ? tr(`What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.`, `Lo programado supera lo que cubren tu efectivo y tu reserva hasta el ${formatShortDate(sts.horizonEnd)}.`) : sts.caption}
        </T>
        {view.show.stsLow && (
          <View testID="sts-low" accessible accessibilityLabel={`${LOWEST_THROUGH(formatShortDate(sts.horizonEnd))} · ${formatShortDate(sts.lowPoint.date)}, ${formatCents(sts.lowPoint.cents, cur)}`} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.22)' }}>
            <View style={{ flex: 1 }}>
              <T variant="footnote" style={{ color: '#FFFFFF' }}>{LOWEST_THROUGH(formatShortDate(sts.horizonEnd))}</T>
              <T variant="footnote" testID="sts-low-date" style={{ color: '#FFFFFF' }}>{formatShortDate(sts.lowPoint.date)}</T>
            </View>
            <Money cents={sts.lowPoint.cents} currency={cur} style={{ fontFamily: 'Inter_600SemiBold', color: sts.lowPoint.cents < 0 ? '#FFE0DC' : '#FFFFFF' }} />
          </View>
        )}
        {sts.nextAfterNote && <T variant="footnote" testID="sts-next" style={{ marginTop: 4, color: '#FFFFFF' }}>{sts.nextAfterNote}</T>}
        {sts.excludedIncome.length > 0 && (
          <T variant="footnote" testID="sts-excluded" style={{ marginTop: 4, color: '#FFFFFF' }}>{tr(`${sts.excludedIncome.length} income item${sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.`, `${sts.excludedIncome.length} ${sts.excludedIncome.length > 1 ? 'ingresos no se cuentan' : 'ingreso no se cuenta'} porque el monto es estimado, desconocido o aún no registrado.`)}</T>
        )}
        <Pressable testID="home-afford" onPress={() => actions.open('/afford')} accessibilityRole="button" accessibilityLabel={TERMS.canIAfford}
          style={({ pressed }) => ({ marginTop: 12, minHeight: 48, borderRadius: 14, backgroundColor: '#FFFFFF', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, transform: [{ scale: pressed ? 0.98 : 1 }] })}>
          <Scale size={18} color={hero.ink} />
          <T style={{ color: hero.ink, fontFamily: 'Inter_700Bold' }}>{TERMS.canIAfford}</T>
        </Pressable>
      </View>

      {/* 1b. Your bank should show today: each account's posted balance, pending noted; cards are not listed */}
      {bank.accounts.length > 0 && (
        <Group testID="bank-today" title={BANK_TODAY_UI.title} right={<LinkButton title={BANK_TODAY_UI.check} onPress={() => actions.open('/balance')} testID="bank-today-check" />}>
          {bank.accounts.map((a, i) => {
            const pend = BANK_TODAY_UI.pending(a.pendingCents, a.currency);
            return (
              <GroupRow key={a.accountId} first={i === 0} testID={`bank-today-${a.accountId}`}>
                <View style={{ flex: 1 }}>
                  <T>{a.name}</T>
                  {pend !== '' && <T variant="footnote" color="textSecondary" testID="bank-today-pending">{pend}</T>}
                </View>
                {a.postedCents === null ? <T color="textSecondary">—</T> : <Money cents={a.postedCents} currency={a.currency} color={a.postedCents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
              </GroupRow>
            );
          })}
          <GroupRow><T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{BANK_TODAY_UI.note}</T></GroupRow>
        </Group>
      )}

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
          {warnings.length > WARNINGS_ON_HOME && <LinkButton title={tr(`${warnings.length - WARNINGS_ON_HOME} more in Planning`, `${warnings.length - WARNINGS_ON_HOME} más en Planificación`)} onPress={() => actions.open('/planning')} />}
        </View>
      )}

      {/* 2b. Phase 22: imported categories to confirm, right before the budgets that depend on them */}
      {waiting > 0 && (
        <Group testID="home-to-review">
          <LinkRow first icon={<ListChecks size={18} color={c.accent} />} title={TO_REVIEW_UI.line(waiting)} onPress={() => actions.open('/to-review')} />
        </Group>
      )}

      {/* 3. Budgets */}
      <Group title={tr('Budgets', 'Presupuestos')} right={<LinkButton title={budget.anyBudget ? tr('Edit', 'Editar') : tr('Set budgets', 'Definir presupuestos')} onPress={() => actions.open('/budget')} />} testID="home-budget">
        {budget.anyBudget ? (
          <>
            <View style={{ padding: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 }}>
                <Money cents={Math.abs(budget.summary.remainingCents)} currency={cur} variant="title1" testID="home-budget-left" color={budget.summary.remainingCents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} />
                <T variant="footnote" color="textSecondary">{budget.summary.remainingCents < 0 ? tr('over of', 'de más sobre') : tr('left of', 'quedan de')} <Money cents={budget.summary.budgetedCents} currency={cur} variant="footnote" color="textSecondary" /></T>
              </View>
              {pace && words && (
                <>
                  <PaceChart pace={pace} flag={words.flag} under={words.under} testID="home-budget-pace"
                    label={tr(`${budget.totalPct}% of the budget spent, ${budget.monthPct}% of the month gone. ${words.line}`, `${budget.totalPct}% del presupuesto gastado, ${budget.monthPct}% del mes transcurrido. ${words.line}`)} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 4 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                    <Legend color={c.positive} label={month} />
                    <Legend color={c.borderStrong} label={monthNameLong(pace.lastMonthLabel.m)} />
                    <Legend color={c.textTertiary} label={tr('Even pace', 'Ritmo parejo')} dotted />
                  </View>
                  <View style={{ marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: words.under ? c.positiveSoft : c.negativeSoft }}>
                    <T variant="footnote" testID="home-pace-line" style={{ fontFamily: 'Inter_500Medium' }}>{words.line}</T>
                  </View>
                </>
              )}
            </View>
            {/* Phase 12C: one ring per budget, what is left under it (tap for Budget) */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 8, paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border }}>
              {budgeted.map((r, ri) => {
                const over = r.over;
                const pct = r.budgetCents ? Math.min(100, Math.max(0, (r.spentCents / r.budgetCents) * 100)) : 0;
                const left = Math.abs(r.remainingCents ?? 0);
                const col = over ? c.negative : (colors.get(r.categoryId) ?? c.accent);
                return (
                  <Pressable key={r.categoryId} testID="home-budget-row" onPress={() => actions.open('/budget')} accessibilityRole="button"
                    accessibilityLabel={tr(`${r.name}: ${formatCents(left, cur)} ${over ? 'over' : 'left'}, ${formatCents(r.spentCents, cur)} of ${formatCents(r.budgetCents ?? 0, cur)} spent`, `${r.name}: ${formatCents(left, cur)} ${over ? 'de más' : 'restantes'}, ${formatCents(r.spentCents, cur)} gastados de ${formatCents(r.budgetCents ?? 0, cur)}`)}
                    style={({ pressed }) => ({ width: '20%', minWidth: 64, alignItems: 'center', gap: 2, paddingVertical: 6, borderRadius: 14, backgroundColor: pressed ? c.surfacePressed : 'transparent' })}>
                    <Ring index={ri} pct={over ? 100 : pct} color={col} track={c.surfaceMuted} icon={<CatIcon name={r.icon} color={colors.get(r.categoryId) ?? c.accent} />} />
                    <Money cents={left} currency={cur} variant="footnote" color={over ? 'negative' : 'text'} style={{ fontFamily: 'Inter_700Bold' }} />
                    <T variant="caption" color="textSecondary">{over ? tr('over', 'de más') : tr('left', 'quedan')}</T>
                  </Pressable>
                );
              })}
            </View>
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
          <GroupRow first><T color="textSecondary">{tr('No budgets set yet.', 'Todavía no hay presupuestos.')}</T></GroupRow>
        )}
      </Group>

      {/* 4. Bills and income this month: a checklist */}
      <Group title={`${tr('Bills and income', 'Pagos e ingresos')} · ${month}`} right={<T variant="footnote" color="textSecondary" testID="checklist-count">{tr(`${checklist.done.length} of ${checklist.total} done`, `${checklist.done.length} de ${checklist.total} listos`)}</T>}>
        {pastDue.count > 0 && (
          <Pressable testID="past-due" accessibilityRole="button" accessibilityLabel={`${PAST_DUE_TITLE}. ${pastDueText}. ${tr('Review in Planning.', 'Revisar en Planificación.')}`} onPress={() => actions.open('/planning')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
            <CircleAlert size={20} color={c.negative} />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: 'Inter_600SemiBold' }}>{PAST_DUE_TITLE}</T>
              <T variant="footnote" color="textSecondary" testID="past-due-summary">{pastDueText}</T>
            </View>
            <T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{tr('Review', 'Revisar')}</T>
          </Pressable>
        )}
        {checklist.total === 0 && d.upcomingLater.length === 0 && pastDue.count === 0 ? (
          <GroupRow first><T color="textSecondary" testID="upcoming-empty">{tr(`No bills, paychecks or planned expenses through ${formatShortDate(d.upcomingLaterUntil)}.`, `No hay pagos, sueldos ni gastos planificados hasta el ${formatShortDate(d.upcomingLaterUntil)}.`)}</T></GroupRow>
        ) : (
          <>
            {toCome.length === 0 && <GroupRow first={pastDue.count === 0}><T color="textSecondary" testID="upcoming-none">{tr(`Nothing scheduled through ${formatShortDate(checklist.to)}.`, `Nada programado hasta el ${formatShortDate(checklist.to)}.`)}</T></GroupRow>}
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
                        <T variant="footnote" color="textSecondary" testID="checklist-when"><T variant="footnote" color="textSecondary" style={{ fontFamily: 'Inter_600SemiBold' }}>{relativeDay(u.date, today)}</T>{` · ${formatWeekdayDate(u.date)}`}</T><StatusBadge u={u} />
                      </View>
                      {!u.affectsCash && <T variant="caption" color="textSecondary">{tr('Charged to a card, not from cash', 'Se carga a una tarjeta, no sale del efectivo')}</T>}
                      {u.coveredByEarlierPayment && <T variant="caption" color="textSecondary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T>}
                    </View>
                    <UpcomingAmount u={u} cur={cur} />
                  </Pressable>
                );
              })}
            </View>
            {checklist.done.length > 0 && (
              <>
                <FoldRow title={tr('Done', 'Listos')} count={checklist.done.length} open={open.done} onPress={() => toggle('done')} testID="checklist-done-toggle" />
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
                <FoldRow title={UPCOMING_LATER_TITLE} sub={`${tr('through', 'hasta el')} ${formatShortDate(later.until)}`} open={open.later} onPress={() => toggle('later')} testID="upcoming-later-toggle" />
                {open.later && (
                  <View testID="upcoming-later" style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}>
                    {later.shown.map((u) => (
                      <View key={u.id} testID="upcoming-later-row" style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }} accessible accessibilityLabel={upcomingSpoken(u, cur).replace(/ (Tap to|Toca para) .*$/, '')}>
                        <T variant="footnote" color="textSecondary" style={{ width: 52 }}>{formatShortDate(u.date)}</T>
                        <T variant="callout" style={{ flex: 1 }}>{u.label}{!u.affectsCash ? tr(' · card', ' · tarjeta') : ''}</T>
                        <UpcomingAmount u={u} cur={cur} />
                      </View>
                    ))}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                      <T variant="footnote" color="textSecondary">{later.more > 0 ? tr(`${later.more} more through ${formatShortDate(later.until)}.`, `${later.more} más hasta el ${formatShortDate(later.until)}.`) : tr(`Safe to Spend looks through ${formatShortDate(later.until)}.`, `Disponible para gastar mira hasta el ${formatShortDate(later.until)}.`)}</T>
                      <LinkButton title={tr('See all in Planning', 'Ver todo en Planificación')} onPress={() => actions.open('/planning')} />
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
                <FoldRow title={tr('What do these labels mean?', '¿Qué significan estas etiquetas?')} open={open.help} onPress={() => toggle('help')} accent />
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
      <Group title={tr('Accounts', 'Cuentas')} right={<LinkButton title={tr('Edit', 'Editar')} onPress={() => actions.open('/manage/accounts')} />} testID="accounts-card">
        {accounts.rows.map((r, i) => (
          <GroupRow key={r.accountId} first={i === 0} testID="account-row">
            <View style={{ flex: 1 }}>
              <T>{r.name}{r.archived ? tr(' · archived', ' · archivada') : ''}</T>
              {r.pendingCents !== 0 && <T variant="footnote" color="textSecondary">{tr('includes', 'incluye')} <Money cents={r.pendingCents} currency={cur} sign="always" variant="footnote" color="textSecondary" /> {tr('pending', 'pendiente')}</T>}
            </View>
            {r.kind === 'card'
              ? <T><Money cents={Math.abs(r.cents)} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} /><T color="textSecondary"> {r.cents >= 0 ? tr('owed', 'adeudado') : tr('in credit', 'a favor')}</T></T>
              : <Money cents={r.cents} currency={cur} color={r.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
          </GroupRow>
        ))}
        {accounts.more > 0 && <GroupRow><LinkButton title={tr(`${accounts.more} more account${accounts.more === 1 ? '' : 's'} in Settings`, `${accounts.more} ${accounts.more === 1 ? 'cuenta más' : 'cuentas más'} en Ajustes`)} onPress={() => actions.open('/manage/accounts')} /></GroupRow>}
        <FigRow first={accounts.rows.length === 0} label={TERMS.recordedBalance} onWhy={() => actions.explain(d.recordedBalanceExplanation)}
          sub={<T variant="footnote" color="textSecondary" testID="recorded-balance-sub">{d.balances.cardOwedCents > 0 ? `${tr('Across spendable accounts', 'En tus cuentas para gastar')} · ${formatCents(d.balances.cardOwedCents, cur)} ${TERMS.cardOwed.toLowerCase()}` : tr('Across spendable accounts', 'En tus cuentas para gastar')}</T>}
          value={<Money cents={d.balances.availableCashCents} currency={cur} variant="headline" color={d.balances.availableCashCents < 0 ? 'negative' : 'text'} testID="recorded-balance" numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Inter_700Bold', maxWidth: '60%' }} />} />
        <FigRow label={TERMS.projectedMonthEnd} onWhy={() => actions.explain(d.monthEnd.explanation)}
          sub={<T variant="footnote" color="textSecondary" testID="month-end-delta"><Money cents={Math.abs(delta)} currency={cur} variant="footnote" color="textSecondary" /> {tr(`${delta >= 0 ? 'more' : 'less'} than you have today, by ${formatShortDate(d.monthEnd.date)}.`, `${delta >= 0 ? 'más' : 'menos'} de lo que tienes hoy, al ${formatShortDate(d.monthEnd.date)}.`)}</T>}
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
                sub={<T variant="footnote" color="textSecondary">{`${formatShortDate(lb.date)} · ${tr('next income', 'próximo ingreso')} ${formatShortDate(lb.nextIncome.date)}`}</T>}
                value={<Money cents={lb.cents} currency={cur} color={lb.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />} />
            )) : (
              <FigRow testID="lowest-before-income" label={TERMS.lowestBeforeIncome} sub={<T variant="footnote" color="textSecondary">{tr('No income with a known amount is scheduled', 'No hay ingresos programados con monto conocido')}</T>} value={<T color="textSecondary">{tr('Not available', 'No disponible')}</T>} />
            )}
            {view.show.endOfDay && (
              <FigRow testID="end-of-day" label={TERMS.endOfDay} onWhy={() => actions.explain(d.endOfDay.explanation)} sub={<T variant="footnote" color="textSecondary">{tr('After what is scheduled today', 'Después de lo programado para hoy')}</T>}
                value={<Money cents={d.endOfDay.cents} currency={cur} color={d.endOfDay.cents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />} />
            )}
          </View>
        )}
        <LinkRow title={tr('Balance by day', 'Saldo por día')} onPress={() => actions.open('/balance')} testID="home-by-day" />
      </Group>

      {/* 6. Insights */}
      {insightCount > 0 && (
        <Group testID="home-insights">
          <LinkRow first icon={<Lightbulb size={18} color={c.accent} />} title={INSIGHTS_HOME_LINE(insightCount)} onPress={() => actions.open('/insights')} label={tr(`${INSIGHTS_HOME_LINE(insightCount)}. View Insights`, `${INSIGHTS_HOME_LINE(insightCount)}. Ver Análisis`)} />
        </Group>
      )}

      {/* 7. Recent */}
      <Group title={tr('Recent', 'Recientes')} right={view.recent.length > 0 ? <LinkButton title={tr('View all', 'Ver todo')} onPress={() => actions.open('/transactions')} /> : undefined}>
        {view.recent.length === 0 ? (
          <GroupRow first><T color="textSecondary" testID="recent-empty">{tr('Nothing recorded yet. Add a purchase or import a statement.', 'Todavía no hay nada registrado. Agrega una compra o importa un estado de cuenta.')}</T></GroupRow>
        ) : (
          <View testID="recent">
            {view.recent.map((t, i) => {
              const cat = t.categoryId ? cats.get(t.categoryId) : undefined;
              const r = recentRow(t, cat?.name);
              const rowCur = recentRowCurrency(t, data.accounts, cur);
              return (
                <Pressable key={t.id} testID="recent-row" accessibilityRole="button" accessibilityLabel={tr(`Edit ${r.title}`, `Editar ${r.title}`)} onPress={() => actions.add({ editId: t.id })}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
                  <CatCircle icon={t.kind === 'transfer' || t.kind === 'adjustment' ? t.kind : cat?.icon} inflow={r.inflow} color={!r.inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1} style={{ fontFamily: 'Inter_500Medium' }}>{r.title}</T>
                    <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                      <T variant="footnote" color="textSecondary">{`${formatShortDate(t.date)} · `}</T>
                      <CatPill label={r.meta} color={!r.inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined} />
                    </View>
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


function UpcomingAmount({ u, cur }: { u: UpcomingItem; cur: string }) {
  if (u.status === 'unknown') return <T color="textSecondary">{tr('Not set', 'Sin definir')}</T>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', paddingTop: 1 }}>
      {u.status === 'estimated' && <T color="warning" accessibilityLabel={tr('about', 'aproximadamente')} style={{ fontFamily: 'Inter_600SemiBold' }}>≈</T>}
      <Money cents={u.cents} currency={u.currency ?? cur} sign="always" color={u.cents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
    </View>
  );
}

/** One spoken line per row: name, date, status and what it means, amount, and what tapping does. */
function upcomingSpoken(u: UpcomingItem, cur: string): string {
  const label = (u.isIncome ? INCOME_STATUS_LABEL : OCCURRENCE_STATUS_LABEL)[u.status];
  const amount = u.status === 'unknown' ? tr('amount unknown', 'monto desconocido') : `${u.status === 'estimated' ? tr('about ', 'aproximadamente ') : ''}${formatCents(u.cents, u.currency ?? cur, { sign: 'always' })}`;
  const tap = u.occurrence && u.status !== 'skipped' ? tr(` Tap to ${u.isIncome ? 'record as received' : 'mark paid'}.`, ` Toca para ${u.isIncome ? 'registrarlo como recibido' : 'marcarlo como pagado'}.`) : '';
  return `${u.label}, ${formatWeekdayDate(u.date)}. ${label}: ${STATUS_HELP[u.status](u.isIncome)} ${amount}.${u.coveredByEarlierPayment ? ` ${FULL_BALANCE_COVERED}.` : ''}${tap}`;
}

/** Phase 12C: a category's icon in its colour, for the budget rings. */
function CatIcon({ name, color }: { name: string | undefined; color: string }) {
  return <CategoryIcon name={name} color={color} size={20} />;
}

/** Phase 12C: a budget ring (share spent), the category icon inside. Decorative: the button's label says it. */
function Ring({ index, pct, color, track, icon }: { index: number; pct: number; color: string; track: string; icon: ReactNode }) {
  const C = 2 * Math.PI * 25;
  const len = (pct / 100) * C;
  // Phase 21b (web .h12-ring-pic .fill): sweeps in, each ring 60 ms after the one before (at most 240 ms)
  const rv = useReveal(); // Phase 21c: once the ring scrolls into view
  const draw = useDrawIn({ delay: Math.min(index, 4) * 60, duration: MOTION.sweep, native: false, start: rv.seen });
  return (
    <View ref={rv.ref} onLayout={rv.onLayout} style={{ width: 60, height: 60, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={60} height={60} style={{ position: 'absolute' }}>
        <Circle cx={30} cy={30} r={25} stroke={track} strokeWidth={5} fill="none" />
        {pct > 0 && <AnimatedCircle testID="home-ring-fill" cx={30} cy={30} r={25} stroke={color} strokeWidth={5} fill="none" strokeLinecap="round" strokeDasharray={`${len} ${C}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })} transform="rotate(-90 30 30)" />}
      </Svg>
      {icon}
    </View>
  );
}

/** Phase 12C: a chart legend key (solid or dotted line). */
function Legend({ color, label, dotted }: { color: string; label: string; dotted?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 16, height: 0, borderTopWidth: dotted ? 2 : 3, borderStyle: dotted ? 'dotted' : 'solid', borderColor: color }} />
      <T variant="caption" color="textSecondary">{label}</T>
    </View>
  );
}

