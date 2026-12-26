import { router } from 'expo-router';
import { ArrowDownLeft, ArrowUpRight, BarChart3, Scale } from 'lucide-react-native';
import Svg, { Line as SvgLine } from 'react-native-svg';
import { useMemo, useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import { buildReportsView, buildWeekSpending, categoryColorIndex, pctText, REPORTS_UI, weeklySpending, weeklyWords } from '@clarity/data';
import { categoryColorFor } from '@clarity/design-system';
import { formatCents, formatMonthYear, formatShortDate, monthNameShort, TERMS, tr } from '@clarity/shared';
import { openTx, setAddPrefill } from '../../src/state/nav';
import { useData, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { useCategoryColors } from '../../src/ui/CatCircle';
import { Gauge, GrowUp, WeekBars } from '../../src/ui/Charts';
import { MOTION, useFollow, useReveal } from '../../src/ui/motion';
import { WeekCard } from '../../src/features/WeekCard';
import { WeeklyBars } from '../../src/ui/WeeklyBars';
import { Money } from '../../src/ui/Money';
import { Note } from '../../src/ui/Note';
import { Segmented } from '../../src/ui/Segmented';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { FONT, useTheme } from '../../src/ui/theme';

/**
 * Phase 8G: Reports on mobile. Every figure comes from the shared `buildReportsView` (packages/data), the same one the
 * web Reports page uses: the engine's `monthlySeries` and `spendingByCategory` over the base currency's accounts only
 * (Phase 8A; other currencies are named, never added or converted). Recorded transactions only; nothing estimated.
 */
export default function ReportsScreen() {
  const data = useData();
  const { today } = useSession();
  const { c, scheme } = useTheme();
  const cur = data.settings.baseCurrency;
  const [span, setSpan] = useState<'6' | '12'>('6');
  const [picked, setPicked] = useState<string | null>(null);
  const v = useMemo(() => buildReportsView(data, today, Number(span), picked), [data, today, span, picked]);
  // Phase 11B (Budget First): "This week" moved here from Home, unchanged
  const week = useMemo(() => buildWeekSpending(data, today), [data, today]);
  // Phase 12D (owner-approved): this month by week, against last month by the same day
  const weekly = useMemo(() => weeklySpending(data, today), [data, today]);
  const weeklyLine = weeklyWords(weekly, cur);
  const weekColors = useCategoryColors(data.categories);
  const catNames = useMemo(() => new Map(data.categories.map((x) => [x.id, x.name])), [data.categories]);
  const colorIdx = useMemo(() => categoryColorIndex(data.categories), [data.categories]);
  const thisMonth = today.slice(0, 7);
  const so = (m: string) => (m === thisMonth ? tr(' so far', ' hasta ahora') : '');
  // 12 months on a phone: every third month is labelled (counting back from this month), each label centred on its
  // column with room to spare, so no label is clipped; the chosen month is named in full in the card below
  const showLabel = (i: number) => span === '6' || (v.months.length - 1 - i) % 3 === 0;
  const [axisW, setAxisW] = useState(0);
  const [barsH, setBarsH] = useState(0); // Phase 21: places the dashed guide
  const barsReveal = useReveal(); // Phase 21c: the month bars rise when they scroll into view
  // the year goes on its own line under the first labelled month and wherever the year changes (as the web marks the
  // first month and Januaries), so a narrow column never clips it
  const labelled = v.months.filter((_, i) => span === '6' || (v.months.length - 1 - i) % 3 === 0);
  const year = (m: string) => { const k = labelled.indexOf(m); return k === 0 || (k > 0 && labelled[k - 1]!.slice(0, 4) !== m.slice(0, 4)) ? `’${m.slice(2, 4)}` : ''; };

  return (
    <Screen title={REPORTS_UI.title}>
      <T variant="callout" color="textSecondary">{REPORTS_UI.intro}</T>
      <Segmented label={tr('Period', 'Periodo')} value={span} onChange={setSpan} options={[{ value: '6', label: tr('6 months', '6 meses') }, { value: '12', label: tr('12 months', '12 meses') }]} />
      <T variant="footnote" color="textTertiary" testID="report-currency">{tr(`Amounts in ${cur}`, `Montos en ${cur}`)}</T>
      {v.currencyNote && <Note testID="currency-note">{v.currencyNote}</Note>}

      {!v.hasAny ? (
        <Card>
          <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }} testID="report-empty">
            <BarChart3 size={24} color={c.textTertiary} />
            <T variant="headline" style={{ textAlign: 'center' }}>{v.currencyNote ? REPORTS_UI.emptyCurrency(cur) : REPORTS_UI.empty}</T>
            <T variant="callout" color="textSecondary" style={{ textAlign: 'center' }}>{REPORTS_UI.emptyHint}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 6 }}>
              <Button small title={TERMS.addTransaction} onPress={() => { setAddPrefill(null); router.push('/add'); }} style={{ minHeight: 44 }} />
              <Button small kind="secondary" title={TERMS.importStatement} onPress={() => router.push('/import')} style={{ minHeight: 44 }} />
            </View>
          </View>
        </Card>
      ) : (
        <>
          <Card title={tr(`${formatMonthYear(today)} so far`, `${formatMonthYear(today)} hasta ahora`)} testID="report-by-week">
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <Money cents={weekly.soFarCents} currency={cur} variant="title1" testID="report-by-week-spent" style={{ fontFamily: 'Inter_700Bold' }} />
              <T color="textSecondary">{tr(`spent through ${formatShortDate(today)}`, `gastado hasta el ${formatShortDate(today)}`)}</T>
            </View>
            {weeklyLine && <T variant="footnote" color="textSecondary" testID="report-by-week-line" style={{ marginBottom: 14 }}>{weeklyLine}</T>}
            <WeeklyBars w={weekly} currency={cur} today={today} detail={(week) => <WeekCard data={data} today={today} week={week} onOpen={openTx} />} />
          </Card>
          <Card title={tr('This week', 'Esta semana')} testID="report-week">
            <WeekBars week={week} colors={weekColors} names={catNames} currency={cur} />
          </Card>
          <Card title={tr('Income and spending', 'Ingresos y gastos')} right={<Legend />}>
            <View style={{ height: 170, paddingTop: 22 }}>
              {/* Phase 21 (as the web): the chosen month lit, the others faded, a dashed guide at its spending */}
              <View style={{ flex: 1, flexDirection: 'row', gap: 4 }} ref={barsReveal.ref} onLayout={(e) => { setBarsH(e.nativeEvent.layout.height); barsReveal.onLayout(); }} accessibilityLabel={tr('Months. Choose one to see its categories.', 'Meses. Elige uno para ver sus categorías.')} testID="report-bars">
                {v.series.map((p, pi) => {
                  const on = p.month === v.selected;
                  return (
                    <Pressable key={p.month} testID={`bar-${p.month}`} accessibilityRole="button" accessibilityState={{ selected: on }}
                      accessibilityLabel={tr(`${formatMonthYear(`${p.month}-01`)}: income ${formatCents(p.incomeCents, cur)}, spending ${formatCents(p.spendingCents, cur)}`, `${formatMonthYear(`${p.month}-01`)}: ingresos ${formatCents(p.incomeCents, cur)}, gastos ${formatCents(p.spendingCents, cur)}`)}
                      onPress={() => setPicked(p.month)}
                      style={{ flex: 1, minWidth: 0 }}>
                      <MonthBars index={pi} start={barsReveal.seen} on={on} incomePct={(p.incomeCents * 100) / v.max} spendingPct={(Math.max(0, p.spendingCents) * 100) / v.max} income={c.chartPositive} spending={c.chartLine} />
                    </Pressable>
                  );
                })}
              </View>
              {barsH > 0 && v.selectedPoint.spendingCents > 0 && (
                <Guide at={(Math.max(0, v.selectedPoint.spendingCents) / v.max) * barsH}>
                  <Svg height={2} width="100%" style={{ position: 'absolute', bottom: -1 }}><SvgLine x1={0} y1={1} x2="100%" y2={1} stroke={c.chartLine} strokeOpacity={0.55} strokeWidth={1.5} strokeDasharray="4 4" /></Svg>
                  <View style={{ position: 'absolute', left: 0, bottom: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
                    <T variant="caption" color="accent" style={{ fontFamily: FONT.bold }}>{formatCents(v.selectedPoint.spendingCents, cur)}</T>
                  </View>
                </Guide>
              )}
            </View>
            <View style={{ height: 34, marginTop: 6 }} onLayout={(e) => setAxisW(e.nativeEvent.layout.width)} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden testID="report-axis">
              {axisW > 0 && v.series.map((p, i) => showLabel(i) && (
                <View key={p.month} style={{ position: 'absolute', top: 0, width: 44, left: Math.max(0, Math.min(axisW - 44, ((i + 0.5) * axisW) / v.series.length - 22)), alignItems: 'center' }}>
                  <T variant="caption" color={p.month === v.selected ? 'text' : 'textTertiary'} numberOfLines={1} style={{ fontFamily: p.month === v.selected ? FONT.semibold : undefined }}>{monthNameShort(Number(p.month.slice(5, 7)))}</T>
                  <T variant="caption" color="textTertiary" numberOfLines={1}>{year(p.month)}</T>
                </View>
              ))}
            </View>
          </Card>

          <Card title={`${formatMonthYear(v.from)}${so(v.selected)}`}>
            {/* Phase 21 (as the web): three ring gauges on one scale (the larger of income and spending); the words are the figures */}
            <View style={{ flexDirection: 'row', gap: 8 }} testID="report-month">
              <Gauge kind="in" label={tr('Income', 'Ingresos')} cents={v.selectedPoint.incomeCents} base={Math.max(v.selectedPoint.incomeCents, v.selectedPoint.spendingCents)} currency={cur} icon={<ArrowDownLeft size={16} color={c.chartPositive} />} />
              <Gauge kind="out" label={tr('Spending', 'Gastos')} cents={v.selectedPoint.spendingCents} base={Math.max(v.selectedPoint.incomeCents, v.selectedPoint.spendingCents)} currency={cur} icon={<ArrowUpRight size={16} color={c.chartLine} />} />
              <Gauge kind={v.selectedPoint.netCents < 0 ? 'neg' : 'net'} label={tr('Net', 'Neto')} cents={v.selectedPoint.netCents} base={Math.max(v.selectedPoint.incomeCents, v.selectedPoint.spendingCents)} currency={cur} icon={<Scale size={16} color={v.selectedPoint.netCents < 0 ? c.negative : c.positive} />} testID="report-net" />
            </View>
          </Card>

          <Card title={tr(`Spending by category · ${formatMonthYear(v.from)}`, `Gastos por categoría · ${formatMonthYear(v.from)}`)}>
            {v.categories.length === 0 ? (
              <T variant="callout" color="textSecondary">{REPORTS_UI.noSpending}</T>
            ) : (
              <View style={{ gap: 14 }} testID="report-categories">
                <T variant="footnote" color="textSecondary">{REPORTS_UI.categoryNote}</T>
                {v.categories.map((r) => {
                  const color = r.id && colorIdx.has(r.id) ? categoryColorFor(colorIdx.get(r.id)!, scheme) : c.chartNeutral; // Phase 10J: one colour per category
                  return (
                    <View key={r.id ?? 'none'} accessible accessibilityLabel={`${r.name}: ${formatCents(r.cents, cur)}${r.refundsCents ? tr(` (purchases ${formatCents(r.purchasesCents, cur)}, refunds ${formatCents(r.refundsCents, cur)})`, ` (compras ${formatCents(r.purchasesCents, cur)}, reembolsos ${formatCents(r.refundsCents, cur)})`) : ''}${r.pct !== null ? `, ${REPORTS_UI.pctOfPurchases(pctText(r.pct, r.purchasesCents))}` : ''}.`} style={{ gap: 6 }} testID="report-category">
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
                        <T style={{ flex: 1 }} numberOfLines={2}>{r.name}</T>
                        <Money cents={r.cents} currency={cur} style={{ fontFamily: FONT.semibold }} />
                        <T variant="footnote" color="textTertiary" num style={{ width: 38, textAlign: 'right' }}>{r.pct !== null ? pctText(r.pct, r.purchasesCents) : ''}</T>
                      </View>
                      <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceMuted }}>
                        <View style={{ width: `${r.barPct}%`, height: 6, borderRadius: 3, backgroundColor: color }} />
                      </View>
                      {r.refundsCents > 0 && <T variant="footnote" color="textSecondary">{REPORTS_UI.rowRefunds(formatCents(r.purchasesCents, cur), formatCents(r.refundsCents, cur))}</T>}
                    </View>
                  );
                })}
                {v.categoryTotals.refundsCents > 0 && <T variant="footnote" color="textSecondary" testID="report-reconcile">{REPORTS_UI.reconcile(formatCents(v.categoryTotals.purchasesCents, cur), formatCents(v.categoryTotals.refundsCents, cur), formatCents(v.categoryTotals.netCents, cur))}</T>}
              </View>
            )}
          </Card>

          <Card title={tr('Month by month', 'Mes a mes')}>
            <View testID="report-table">
              {[...v.series].reverse().map((p, i) => {
                const on = p.month === v.selected;
                return (
                  <Pressable key={p.month} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => setPicked(p.month)} testID={`report-row-${p.month}`}
                    accessibilityLabel={p.count ? tr(`${formatMonthYear(`${p.month}-01`)}${so(p.month)}: income ${formatCents(p.incomeCents, cur)}, spending ${formatCents(p.spendingCents, cur)}, net ${formatCents(p.netCents, cur, { sign: 'always' })}`, `${formatMonthYear(`${p.month}-01`)}${so(p.month)}: ingresos ${formatCents(p.incomeCents, cur)}, gastos ${formatCents(p.spendingCents, cur)}, neto ${formatCents(p.netCents, cur, { sign: 'always' })}`) : tr(`${formatMonthYear(`${p.month}-01`)}: nothing recorded`, `${formatMonthYear(`${p.month}-01`)}: nada registrado`)}
                    style={({ pressed }) => ({ minHeight: 52, justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 8, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: c.border, backgroundColor: on ? c.surfaceMuted : pressed ? c.surfaceMuted : 'transparent' })}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <T style={{ fontFamily: on ? FONT.semibold : FONT.medium, flexShrink: 1 }}>{formatMonthYear(`${p.month}-01`)}<T color="textTertiary">{so(p.month)}</T></T>
                      {p.count ? <Money cents={p.netCents} currency={cur} sign="always" color={p.netCents < 0 ? 'negative' : 'text'} style={{ fontFamily: FONT.semibold }} /> : <T color="textTertiary">{tr('None', 'Ninguno')}</T>}
                    </View>
                    {p.count > 0 && (
                      <T variant="footnote" color="textSecondary">{tr('Income', 'Ingresos')} <Money cents={p.incomeCents} currency={cur} variant="footnote" color="textSecondary" /> {tr('· Spending', '· Gastos')} <Money cents={p.spendingCents} currency={cur} variant="footnote" color="textSecondary" /></T>
                    )}
                  </Pressable>
                );
              })}
              <View style={{ borderTopWidth: 1, borderTopColor: c.borderStrong, paddingTop: 10, marginTop: 2 }} testID="report-total">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <T style={{ fontFamily: FONT.semibold }}>{tr(`Total, ${span} months`, `Total, ${span} meses`)}</T>
                  <Money cents={v.totals.netCents} currency={cur} sign="always" style={{ fontFamily: FONT.semibold }} />
                </View>
                <T variant="footnote" color="textSecondary">{tr('Income', 'Ingresos')} <Money cents={v.totals.incomeCents} currency={cur} variant="footnote" color="textSecondary" /> {tr('· Spending', '· Gastos')} <Money cents={v.totals.spendingCents} currency={cur} variant="footnote" color="textSecondary" /></T>
              </View>
            </View>
          </Card>
        </>
      )}
    </Screen>
  );

  function Legend() {
    return (
      <View style={{ flexDirection: 'row', gap: 10 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Key color={c.chartPositive} label={tr('Income', 'Ingresos')} />
        <Key color={c.chartLine} label={tr('Spending', 'Gastos')} />
      </View>
    );
  }
}

function Key({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: color }} />
      <T variant="caption" color="textSecondary">{label}</T>
    </View>
  );
}

/**
 * Phase 21b (web .bars.r21): a month's two pill bars. They grow up on first show (40 ms apart) and fade between lit and
 * dim when another month is chosen.
 */
function MonthBars({ index, start, on, incomePct, spendingPct, income, spending }: { index: number; start: boolean; on: boolean; incomePct: number; spendingPct: number; income: string; spending: string }) {
  const lit = useFollow(on ? 1 : 0.28, { duration: 250, native: true });
  const bar = { width: '40%', maxWidth: 16, minHeight: 6, borderRadius: 999, opacity: lit } as const;
  return (
    <GrowUp index={index} start={start} style={{ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 3, paddingHorizontal: 1 }}>
      <Animated.View testID="bar-income" style={[bar, { height: `${incomePct}%`, backgroundColor: income }]} />
      <Animated.View testID="bar-spending" style={[bar, { height: `${spendingPct}%`, backgroundColor: spending }]} />
    </GrowUp>
  );
}

/** Phase 21b (web .bar-guide transition): the dashed guide glides to the chosen month's spending. */
function Guide({ at, children }: { at: number; children: ReactNode }) {
  const y = useFollow(-at, { duration: MOTION.slow, native: true });
  return (
    <Animated.View testID="report-guide" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, transform: [{ translateY: y }] }}>
      {children}
    </Animated.View>
  );
}
