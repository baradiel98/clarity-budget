import { AlertTriangle, Check, ChevronRight, CircleAlert, Info, Lightbulb, ListChecks } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { INSIGHTS_HOME_LINE } from '@clarity/insights';
import { BANK_TODAY_UI, buildBalanceDay, buildBudgetView, buildHomeTimeline, buildHomeView, buildMonthChecklist, buildSkyDays, cardRows, catchUp, HOME_UI, NEXT_UP_PHONE, nextUp, safeToSpendPerDay, TO_REVIEW_UI, toReviewCount, upcomingLaterPreview, warningsBesideCatchUp } from '@clarity/data';
import type { Explanation, UpcomingItem } from '@clarity/engine';
import { formatCents, formatShortDate, FULL_BALANCE_COVERED, formatWeekdayDate, INCOME_STATUS_LABEL, LOWEST_MONTH_SUB, OCCURRENCE_STATUS_LABEL, PAST_DUE_SUMMARY, PAST_DUE_TITLE, STATUS_HELP, TERMS, tr, UPCOMING_LATER_TITLE, UPCOMING_NOTE, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { AddPrefill } from '../state/nav';
import { Button, LinkButton } from '../ui/Button';
import { useCategoryColors } from '../ui/CatCircle';
import { Group, GroupRow } from '../ui/Group';
import { DayBlock } from '../ui/DayBlock';
import { PaceLine } from './PaceLine';
import { BudgetRing } from '../ui/BudgetRing';
import { Money, Settle } from '../ui/Money';
import { StatusBadge } from '../ui/status';
import { Press } from '../ui/Press';
import { T } from '../ui/Text';
import { SunArc } from '../ui/SunArc';
import { HEADLINE, useTheme } from '../ui/theme';
import { FoldArrow, LeavingRows, Unfold } from '../ui/Unfold';

export interface HomeActions {
  explain: (ex: Explanation) => void;
  open: (path: '/capture' | '/afford' | '/manage/backup' | '/transactions' | '/planning' | '/insights' | '/ask' | '/budget' | '/manage/accounts' | '/balance' | '/to-review') => void;
  /** Open Add: record an upcoming occurrence, or edit a recorded transaction. */
  add: (prefill: AddPrefill) => void;
}

const WARNINGS_ON_HOME = 2;

/**
 * Mobile Home, Phase 23 (direction A, "Timeline"; the same order and figures as the web): 1. Safe to Spend with the days
 * ahead drawn as a line, 2. needs attention and To review (only when there is something), 3. Next up (what is still to
 * come this month and the projected cash each leaves; tap to Mark paid / Record), 4. what is left in each budget,
 * 5. Your bank should show (posted balances, card debt, and the other balances under Balance details), 6. Insights.
 * Every amount is the engine's (shared view models).
 */
export function HomeView({ data, today, backup, actions, insightCount = 0 }: { data: WorkspaceData; today: ISODate; backup: { due: boolean; reason: string | null }; actions: HomeActions; /** Phase 6B: insights listed now (one quiet line when > 0). */ insightCount?: number }) {
  const { c, cta, ctaText } = useTheme();
  const cur = data.settings.baseCurrency;
  const view = useMemo(() => buildHomeView(data, today), [data, today]);
  const d = view.dashboard;
  const sts = d.safeToSpend;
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
  const cards = useMemo(() => cardRows(d.balances), [d.balances]);
  const rows = useMemo(() => nextUp(d, toCome), [d, checklist]); // eslint-disable-line react-hooks/exhaustive-deps
  const line = useMemo(() => buildHomeTimeline(d, today, cur), [d, today, cur]);
  const days = useMemo(() => buildSkyDays(data, d, today), [data, d, today]); // Phase 27: the days the sun travels through
  const currencyNotice = d.warnings.find((w) => w.id === 'currency');
  // Phase 19c: Balance by day for today (owner: "how much money I am supposed to have the day I login")
  const bank = useMemo(() => buildBalanceDay(data, today, today), [data, today]);
  const budget = useMemo(() => buildBudgetView(data, today, today.slice(0, 7)), [data, today]);
  const budgeted = useMemo(() => budget.groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null), [budget]);
  const colors = useCategoryColors(data.categories);
  const [open, setOpen] = useState({ rows: false, details: false, done: false, later: false, help: false });
  const toggle = (k: keyof typeof open) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const short = sts.cents < 0;
  const perDay = safeToSpendPerDay(sts, today);

  const upcomingRow = ({ item: u, leavesCents }: (typeof rows)[number], i: number) => {
    const can = !!u.occurrence && u.status !== 'skipped';
    return (
      <Pressable testID="upcoming-row" accessibilityRole={can ? 'button' : undefined} accessibilityLabel={`${upcomingSpoken(u, cur)}${leavesCents === null ? '' : ` ${HOME_UI.leaves} ${formatCents(leavesCents, cur)}.`}`} disabled={!can}
        onPress={() => actions.add({ occurrenceRef: { recurringId: u.occurrence!.recurringId, originalDate: u.occurrence!.originalDate }, occurrenceName: u.label, ...(u.occurrence!.amountCents ? { amountCents: u.occurrence!.amountCents } : {}) })}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 62, paddingVertical: 8, borderTopWidth: i === 0 && pastDue.count === 0 ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
        <DayBlock date={u.date} />
        <View style={{ flex: 1 }}>
          <T style={{ fontFamily: 'Inter_600SemiBold' }}>{u.label}</T>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <UpcomingAmount u={u} cur={cur} small />
            {u.status !== 'expected' && <StatusBadge u={u} plain />}
          </View>
          {!u.affectsCash && <T variant="caption" color="textSecondary">{tr('Charged to a card, not from cash', 'Se carga a una tarjeta, no sale del efectivo')}</T>}
          {u.coveredByEarlierPayment && <T variant="caption" color="textSecondary" testID="covered-earlier">{FULL_BALANCE_COVERED}</T>}
        </View>
        {leavesCents !== null && <Money cents={leavesCents} currency={cur} testID="next-up-leaves" color={leavesCents < 0 ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />}
      </Pressable>
    );
  };

  return (
    <>
      {backup.due && (
        <Pressable onPress={() => actions.open('/manage/backup')} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.surface, borderRadius: 22, padding: 14 }}>
          <Info size={18} color={c.iconMuted} />
          <T variant="callout" style={{ flex: 1 }}>{backup.reason} {tr('Tap to back up.', 'Toca para hacer una copia de seguridad.')}</T>
        </Pressable>
      )}

      {/* 1. Safe to Spend on the sky itself (Phase 27, no card); the figure is red when Short by */}
      <View testID="sts-card" style={{ paddingHorizontal: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <T accessibilityRole="header" style={{ fontFamily: 'Inter_600SemiBold', flexShrink: 1 }}>{TERMS.safeToSpend}</T>
          <Pressable testID="why-sts" onPress={() => actions.explain(view.stsExplanation)} accessibilityRole="button" accessibilityLabel={`${TERMS.whyThisNumber} ${TERMS.safeToSpend}`}
            style={({ pressed }) => ({ minHeight: 44, minWidth: 48, marginVertical: -10, alignItems: 'flex-end', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
            <T variant="callout" color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{tr('Why?', '¿Por qué?')}</T>
          </Pressable>
        </View>
        <View testID="safe-to-spend">
          {sts.cents < 0
            ? <View><T variant="footnote" color="negative" style={{ fontFamily: 'Inter_600SemiBold' }}>{TERMS.shortBy}</T><Money cents={sts.shortfallCents} currency={cur} variant="hero" color="negative" splitCents numberOfLines={1} adjustsFontSizeToFit style={HEADLINE} /></View>
            : <Settle on={sts.cents}><Money cents={sts.cents} currency={cur} variant="hero" splitCents numberOfLines={1} adjustsFontSizeToFit style={HEADLINE} /></Settle>}
        </View>
        <T variant="callout" color="textSecondary">
          {!short && perDay && <T variant="callout" num testID="sts-per-day" style={{ fontFamily: 'Inter_700Bold' }}>{formatCents(perDay.cents, cur)} {tr('a day', 'al día')}</T>}
          {!short && perDay ? (sts.dependableIncome ? ' ' : '. ') : ''}
          <T variant="callout" testID="sts-caption" color={!short && !sts.dependableIncome ? 'warning' : 'textSecondary'}>
            {short ? tr(`What is scheduled is more than your cash and reserve cover through ${formatShortDate(sts.horizonEnd)}.`, `Lo programado supera lo que cubren tu efectivo y tu reserva hasta el ${formatShortDate(sts.horizonEnd)}.`) : perDay && sts.dependableIncome ? HOME_UI.perDayThrough(sts.horizonEnd) : sts.caption}
          </T>
        </T>
        <SunArc line={line} days={days} end={sts.horizonEnd} currency={cur} showLow={view.show.stsLow} />
        {sts.nextAfterNote && <T variant="footnote" testID="sts-next" color="textSecondary" style={{ marginTop: 4 }}>{sts.nextAfterNote}</T>}
        {sts.excludedIncome.length > 0 && (
          <T variant="footnote" testID="sts-excluded" color="textSecondary" style={{ marginTop: 4 }}>{tr(`${sts.excludedIncome.length} income item${sts.excludedIncome.length > 1 ? 's are' : ' is'} not counted because the amount is estimated, unknown or not yet recorded.`, `${sts.excludedIncome.length} ${sts.excludedIncome.length > 1 ? 'ingresos no se cuentan' : 'ingreso no se cuenta'} porque el monto es estimado, desconocido o aún no registrado.`)}</T>
        )}
        <Press to={0.98} testID="home-afford" onPress={() => actions.open('/afford')} accessibilityRole="button" accessibilityLabel={TERMS.canIAfford}
          style={{ marginTop: 14, minHeight: 54, borderRadius: 27, backgroundColor: cta, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          <T style={{ fontFamily: 'Inter_700Bold', fontSize: 17, color: ctaText }}>{TERMS.canIAfford}</T>
        </Press>
      </View>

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

      {/* 3. Next up: what is still to come this month, and what each leaves */}
      <Group testID="next-up" title={HOME_UI.nextUp} right={rows.some((r) => r.leavesCents !== null) ? <T variant="footnote" color="textSecondary" accessibilityElementsHidden importantForAccessibility="no">{HOME_UI.leaves}</T> : undefined}>
        {pastDue.count > 0 && (
          <Pressable testID="past-due" accessibilityRole="button" accessibilityLabel={`${PAST_DUE_TITLE}. ${pastDueText}. ${tr('Review in Planning.', 'Revisar en Planificación.')}`} onPress={() => actions.open('/planning')}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, opacity: pressed ? 0.6 : 1 })}>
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
              <LeavingRows rows={rows.slice(0, NEXT_UP_PHONE).map((x, i) => ({ key: x.item.id, node: upcomingRow(x, i) }))} />
              <Unfold open={open.rows}>{() => <LeavingRows rows={rows.slice(NEXT_UP_PHONE).map((x, i) => ({ key: x.item.id, node: upcomingRow(x, i + NEXT_UP_PHONE) }))} />}</Unfold>
            </View>
            {rows.length > NEXT_UP_PHONE && <GroupRow><LinkButton title={open.rows ? HOME_UI.fewer : HOME_UI.more(rows.length - NEXT_UP_PHONE)} onPress={() => toggle('rows')} testID="next-up-more" /></GroupRow>}
            {checklist.done.length > 0 && (
              <>
                <FoldRow title={tr('Done', 'Listos')} count={checklist.done.length} open={open.done} onPress={() => toggle('done')} testID="checklist-done-toggle" />
                <Unfold open={open.done}>{() => (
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
                )}</Unfold>
              </>
            )}
            {later.shown.length > 0 && (
              <>
                <FoldRow title={UPCOMING_LATER_TITLE} sub={`${tr('through', 'hasta el')} ${formatShortDate(later.until)}`} open={open.later} onPress={() => toggle('later')} testID="upcoming-later-toggle" />
                <Unfold open={open.later}>{() => (
                  <View testID="upcoming-later" style={{ paddingBottom: 12, gap: 8, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 10 }}>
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
                )}</Unfold>
              </>
            )}
            {toCome.length > 0 && (
              <View style={{ paddingVertical: 10, borderTopWidth: 1, borderTopColor: c.border }}>
                <T variant="footnote" color="textSecondary" testID="upcoming-note">{UPCOMING_NOTE}</T>
              </View>
            )}
            {statuses.length > 0 && (
              <>
                <FoldRow title={tr('What do these labels mean?', '¿Qué significan estas etiquetas?')} open={open.help} onPress={() => toggle('help')} accent />
                <Unfold open={open.help}>{() => (
                  <View testID="status-help" style={{ gap: 8, paddingBottom: 12 }}>
                    {statuses.map((u) => (
                      <View key={`${u.status}:${u.isIncome}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                        <StatusBadge u={u} />
                        <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{STATUS_HELP[u.status](u.isIncome)}</T>
                      </View>
                    ))}
                  </View>
                )}</Unfold>
              </>
            )}
          </>
        )}
      </Group>

      {/* 4. Budgets: what is left of each. The pace chart and categories without a budget are on Budget */}
      <Group testID="home-budget" title={!budget.anyBudget ? tr('Budgets', 'Presupuestos') : budget.summary.remainingCents < 0 ? HOME_UI.overInBudgets(formatCents(-budget.summary.remainingCents, cur)) : HOME_UI.leftInBudgets(formatCents(budget.summary.remainingCents, cur))}
        right={budget.anyBudget ? <T variant="footnote" color="textSecondary" num>{HOME_UI.ofTotal(formatCents(budget.summary.budgetedCents, cur))}</T> : <LinkButton title={tr('Set budgets', 'Definir presupuestos')} onPress={() => actions.open('/budget')} />}>
        <PaceLine data={data} today={today} sts={sts} onOpen={(editId) => actions.add({ editId })} />
        {budget.anyBudget ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, paddingVertical: 18, marginHorizontal: -8 }}>{budgeted.map((r) => {
          const pct = r.over ? 100 : r.budgetCents ? Math.min(100, Math.max(0, (r.spentCents / r.budgetCents) * 100)) : 0;
          const left = Math.abs(r.remainingCents ?? 0);
          return (
            <Pressable key={r.categoryId} testID="home-budget-row" onPress={() => actions.open('/budget')} accessibilityRole="button"
              accessibilityLabel={tr(`${r.name}: ${formatCents(left, cur)} ${r.over ? 'over' : 'left'}, ${formatCents(r.spentCents, cur)} of ${formatCents(r.budgetCents ?? 0, cur)} spent`, `${r.name}: ${formatCents(left, cur)} ${r.over ? 'de más' : 'restantes'}, ${formatCents(r.spentCents, cur)} gastados de ${formatCents(r.budgetCents ?? 0, cur)}`)}
              style={({ pressed }) => ({ width: '33.33%', alignItems: 'center', paddingHorizontal: 3, gap: 2, opacity: pressed ? 0.6 : 1 })}>
              <BudgetRing pct={pct} over={r.over} icon={r.icon} color={colors.get(r.categoryId)} />
              <T style={{ marginTop: 6, textAlign: 'center' }}><Money cents={left} currency={cur} variant="callout" color={r.over ? 'negative' : 'text'} style={{ fontFamily: 'Inter_600SemiBold', fontSize: 15 }} />{r.over && <T variant="caption" color="negative"> {tr('over', 'de más')}</T>}</T>
              <T variant="caption" color="textSecondary" style={{ textAlign: 'center' }}>{r.name}</T>
            </Pressable>
          );
        })}</View> : <GroupRow first><T color="textSecondary">{tr('No budgets set yet.', 'Todavía no hay presupuestos.')}</T></GroupRow>}
      </Group>

      {/* 5. Your bank should show: each account's posted balance (what a bank app shows), cards with what is owed */}
      <Group testID="bank-today" title={BANK_TODAY_UI.title} right={bank.accounts.length > 0 ? <LinkButton title={BANK_TODAY_UI.checkShort} accessibilityLabel={BANK_TODAY_UI.check} onPress={() => actions.open('/balance')} testID="bank-today-check" /> : undefined}>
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
        {cards.map((r, i) => (
          <GroupRow key={r.accountId} first={i === 0 && bank.accounts.length === 0} testID={`bank-card-${r.accountId}`}>
            <View style={{ flex: 1 }}>
              <T>{r.name}{r.archived ? tr(' · archived', ' · archivada') : ''}</T>
              {r.pendingCents !== 0 && <T variant="footnote" color="textSecondary">{tr('includes', 'incluye')} <Money cents={r.pendingCents} currency={cur} sign="always" variant="footnote" color="textSecondary" /> {tr('pending', 'pendiente')}</T>}
            </View>
            <T style={{ fontFamily: 'Inter_600SemiBold' }}><Money cents={Math.abs(r.cents)} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} /> {r.cents >= 0 ? tr('owed', 'adeudado') : tr('in credit', 'a favor')}</T>
          </GroupRow>
        ))}
        {/* The other balances and their explanations: one tap away, on Home only */}
        <FoldRow title={HOME_UI.details} line={HOME_UI.detailsSub} open={open.details} onPress={() => toggle('details')} testID="balance-details-toggle" />
        <Unfold open={open.details}>{() => (
        <View testID="accounts-card">
        <FigRow label={TERMS.recordedBalance} onWhy={() => actions.explain(d.recordedBalanceExplanation)}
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
        {currencyNotice && <T variant="footnote" color="textSecondary" testID="home-currency-note" style={{ paddingVertical: 8 }}>{currencyNotice.title}. {currencyNotice.detail}</T>}
        <T variant="footnote" color="textSecondary" style={{ paddingTop: 8 }}>{BANK_TODAY_UI.note}</T>
        <View style={{ alignItems: 'flex-start' }}><LinkButton title={tr('Edit accounts', 'Editar cuentas')} onPress={() => actions.open('/manage/accounts')} /></View>
        </View>
        )}</Unfold>
      </Group>

      {/* 6. Insights */}
      {insightCount > 0 && (
        <Group testID="home-insights">
          <LinkRow first icon={<Lightbulb size={18} color={c.accent} />} title={INSIGHTS_HOME_LINE(insightCount)} onPress={() => actions.open('/insights')} label={tr(`${INSIGHTS_HOME_LINE(insightCount)}. View Insights`, `${INSIGHTS_HOME_LINE(insightCount)}. Ver Análisis`)} />
        </Group>
      )}

      {/* Nothing recorded yet: how to start */}
      {view.recent.length === 0 && (
        <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 16 }}>
          <T color="textSecondary" testID="recent-empty">{tr('Nothing recorded yet. Add a purchase or import a statement.', 'Todavía no hay nada registrado. Agrega una compra o importa un estado de cuenta.')}</T>
          <Button small title={TERMS.addTransaction} onPress={() => actions.add({})} style={{ alignSelf: 'flex-start', minHeight: 44 }} />
        </View>
      )}
    </>
  );
}

/** A row that opens something: an optional icon, the name in accent blue, a chevron. */
function LinkRow({ icon, title, onPress, testID, first, label }: { icon?: ReactNode; title: string; onPress: () => void; testID?: string; first?: boolean; label?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? title}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, borderTopWidth: first ? 0 : 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
      {icon}
      <T color="accent" style={{ flex: 1, fontFamily: 'Inter_600SemiBold' }}>{title}</T>
      <ChevronRight size={18} color={c.iconMuted} />
    </Pressable>
  );
}

/** A folded section's row ("Done · 3"): opens and closes the rows under it. */
function FoldRow({ title, line, count, sub, right, open, onPress, testID, accent }: { title: string; /** A quieter second line. */ line?: string; count?: number; sub?: string; right?: ReactNode; open: boolean; onPress: () => void; testID?: string; accent?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
      <T color={accent ? 'accent' : 'text'} style={{ flex: 1 }}>{title}{count !== undefined && <T color="textSecondary"> · {count}</T>}{sub ? <T variant="footnote" color="textSecondary">{` · ${sub}`}</T> : null}{line ? <T variant="footnote" color="textSecondary">{`\n${line}`}</T> : null}</T>
      {right}
      <FoldArrow open={open} color={c.iconMuted} />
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


function UpcomingAmount({ u, cur, small }: { u: UpcomingItem; cur: string; small?: boolean }) {
  const variant = small ? 'footnote' : 'body';
  if (u.status === 'unknown') return <T variant={variant} color="textSecondary">{tr('Not set', 'Sin definir')}</T>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', paddingTop: 1 }}>
      {u.status === 'estimated' && <T variant={variant} color="warning" accessibilityLabel={tr('about', 'aproximadamente')} style={{ fontFamily: 'Inter_600SemiBold' }}>≈</T>}
      <Money cents={u.cents} currency={u.currency ?? cur} sign="always" variant={variant} color={u.cents > 0 ? 'positive' : small ? 'textSecondary' : 'text'} style={{ fontFamily: small && u.cents <= 0 ? 'Inter_500Medium' : 'Inter_600SemiBold' }} />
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
