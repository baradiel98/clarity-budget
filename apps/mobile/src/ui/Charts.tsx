import { useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { REPORTS_UI, type SpendingShare, type WeekSpending } from '@clarity/data';
import type { UpcomingItem } from '@clarity/engine';
import { formatCents, formatShortDate, formatWeekdayDate, tr } from '@clarity/shared';
import { CatCircle } from './CatCircle';
import { Money } from './Money';
import { T } from './Text';
import { rgba, useTheme } from './theme';
import { AnimatedCircle, MOTION, useDrawIn, useReveal } from './motion';

/**
 * Phase 10L: the web's charts on the phone (apps/web/src/ui/Runway.tsx, WeekBars.tsx, SpendingRing.tsx). Each draws
 * only figures the shared view models already give (no new arithmetic) and is described in words for screen readers.
 */

function daysBetween(a: string, b: string): number {
  const t = (s: string) => Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10)));
  return Math.round((t(b) - t(a)) / 86_400_000);
}

/** Safe to Spend's period as a line: paydays above, cash bills and transfers below, the lowest point as a ring. */
export function Runway({ today, end, items, low, currency }: { today: string; end: string; items: readonly UpcomingItem[]; low: { date: string; cents: number }; currency: string }) {
  const { c } = useTheme();
  const span = Math.max(1, daysBetween(today, end));
  const pct = (date: string) => (Math.min(span, Math.max(0, daysBetween(today, date))) / span) * 100;
  const inRange = items.filter((u) => u.affectsCash && u.status !== 'skipped' && u.date >= today && u.date <= end);
  const ins = inRange.filter((u) => u.isIncome);
  const outs = inRange.filter((u) => !u.isIncome);
  const summary = tr(`From today to ${formatShortDate(end)}: ${ins.length} payday${ins.length === 1 ? '' : 's'} and ${outs.length} bill${outs.length === 1 ? '' : 's'} or transfer${outs.length === 1 ? '' : 's'}; lowest ${formatCents(low.cents, currency)} on ${formatShortDate(low.date)}.`,
    `De hoy al ${formatShortDate(end)}: ${ins.length} ${ins.length === 1 ? 'día de pago' : 'días de pago'} y ${outs.length} ${outs.length === 1 ? 'factura o transferencia' : 'facturas o transferencias'}; mínimo de ${formatCents(low.cents, currency)} el ${formatShortDate(low.date)}.`);
  const at = (p: number, w: number) => ({ left: `${p}%` as const, marginLeft: -w / 2 });
  return (
    <View testID="runway" style={{ marginTop: 14, marginBottom: 4 }}>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} testID="runway-pic" style={{ height: 96 }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 44, height: 8, borderRadius: 4, overflow: 'hidden' }}>
          <Svg width="100%" height="8">
            <Defs><LinearGradient id="rw" x1="0" y1="0" x2="1" y2="0"><Stop offset="0" stopColor={c.accent} /><Stop offset="1" stopColor={c.accent} stopOpacity={0.3} /></LinearGradient></Defs>
            <Rect x="0" y="0" width="100%" height="8" fill="url(#rw)" />
          </Svg>
        </View>
        {ins.map((u) => (
          <View key={u.id} testID="runway-in" style={{ position: 'absolute', top: 18, height: 24, width: 8, alignItems: 'center', ...at(pct(u.date), 8) }}>
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.positive }} />
            <View style={{ width: 2, flex: 1, backgroundColor: c.positive }} />
          </View>
        ))}
        {outs.map((u) => <View key={u.id} testID="runway-out" style={{ position: 'absolute', top: 54, height: 16, width: 2, borderRadius: 1, backgroundColor: c.textTertiary, opacity: 0.55, ...at(pct(u.date), 2) }} />)}
        <View testID="runway-low" style={{ position: 'absolute', top: 38, width: 20, height: 20, borderRadius: 10, borderWidth: 3, borderColor: low.cents < 0 ? c.negative : c.textTertiary, backgroundColor: c.surface, ...at(pct(low.date), 20) }} />
        <T variant="caption" color="textTertiary" style={{ position: 'absolute', left: 0, bottom: 0 }}>{tr('Today', 'Hoy')}</T>
        <T variant="caption" color="textTertiary" style={{ position: 'absolute', right: 0, bottom: 0 }}>{formatShortDate(end)}</T>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Legend color={c.positive}>{tr('Paydays', 'Días de pago')}</Legend>
        <Legend color={rgba(c.textTertiary, 0.55)}>{tr('Bills and transfers', 'Facturas y transferencias')}</Legend>
      </View>
    </View>
  );
}

function Legend({ color, children }: { color: string; children: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <T variant="caption" color="textTertiary">{children}</T>
    </View>
  );
}

/** "Spent in the last 7 days": spending in words, one bar per day stacked by category (bars are purchases). */
export function WeekBars({ week, colors, names, currency }: { week: WeekSpending; colors: ReadonlyMap<string, string>; names: ReadonlyMap<string, string>; currency: string }) {
  const { c } = useTheme();
  const fmt = (x: number) => formatCents(x, currency);
  const top = week.topDay;
  const rv = useReveal(); // Phase 21c: the columns rise when the chart scrolls into view
  return (
    <View testID="week-spending">
      <T variant="callout" color="textTertiary" style={{ fontFamily: 'Inter_500Medium' }}>{tr('Spent in the last 7 days', 'Gastado en los últimos 7 días')}</T>
      <Money cents={week.spendingCents} currency={currency} variant="title1" testID="week-total" style={{ fontFamily: 'Inter_700Bold' }} />
      <View accessible accessibilityRole="image" accessibilityLabel={tr(`Purchases by day. ${week.days.map((d) => `${formatWeekdayDate(d.date)}: ${fmt(d.purchasesCents)}`).join('; ')}.`, `Compras por día. ${week.days.map((d) => `${formatWeekdayDate(d.date)}: ${fmt(d.purchasesCents)}`).join('; ')}.`)} testID="week-pic" ref={rv.ref} onLayout={rv.onLayout}>
        <View style={{ flexDirection: 'row', gap: 10, height: 110, alignItems: 'flex-end', marginTop: 12, borderBottomWidth: 1, borderBottomColor: c.border }}>
          {week.days.map((d, di) => (
            <GrowUp key={d.date} index={di} start={rv.seen} testID="week-col" style={{ flex: 1, height: '100%', justifyContent: 'flex-end', gap: 2 }}>
              {d.parts.length === 0 ? <View style={{ height: 3, borderRadius: 2, backgroundColor: c.surfacePressed }} /> : [...d.parts].reverse().map((p, i) => (
                <View key={p.categoryId ?? 'none'} testID="week-part" style={{ height: `${(p.cents * 100) / week.max}%`, minHeight: 3, backgroundColor: (p.categoryId && colors.get(p.categoryId)) || c.textTertiary, borderTopLeftRadius: i === 0 ? 7 : 3, borderTopRightRadius: i === 0 ? 7 : 3, borderBottomLeftRadius: 3, borderBottomRightRadius: 3 }} />
              ))}
            </GrowUp>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          {week.days.map((d) => {
            const today = d.date === week.to;
            return (
              <View key={d.date} style={{ flex: 1, alignItems: 'center' }}>
                <T variant="caption" color={today ? 'accent' : 'textTertiary'}>{formatWeekdayDate(d.date).slice(0, 1)}</T>
                <T variant="footnote" color={today ? 'accent' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }}>{Number(d.date.slice(8))}</T>
              </View>
            );
          })}
        </View>
      </View>
      <T variant="footnote" color="textTertiary" style={{ marginTop: 10 }} testID="week-note">
        {tr(`${top ? `Most on ${formatWeekdayDate(top.date)}: ${fmt(top.cents)}${top.categoryId && names.get(top.categoryId) ? `, mostly ${names.get(top.categoryId)}` : ''}. ` : 'Nothing bought in these days. '}Recorded spending only${week.refundsCents > 0 ? `; bars show purchases, ${fmt(week.refundsCents)} came back as refunds` : ''}.`,
          `${top ? `El día con más gasto fue el ${formatWeekdayDate(top.date)}: ${fmt(top.cents)}${top.categoryId && names.get(top.categoryId) ? `, sobre todo en ${names.get(top.categoryId)}` : ''}. ` : 'No hubo compras en estos días. '}Solo gastos registrados${week.refundsCents > 0 ? `; las barras muestran compras, ${fmt(week.refundsCents)} regresaron como reembolsos` : ''}.`)}
      </T>
    </View>
  );
}

const R = 78;
const RW = 18; // Phase 21: a lighter ring (as the web)
const RC = 2 * Math.PI * R;
const SHOWN = 5;

/** "Where it went": the month's purchases by category as a ring, spending in the centre, the list in words below. */
export function SpendingRing({ share, colors, icons, currency, monthName, centre, pctOf = tr('of purchases', 'de las compras'), note }: { share: SpendingShare; colors: ReadonlyMap<string, string>; icons: ReadonlyMap<string, string>; currency: string; monthName: string; /** Phase 10M: reused by the Planned and Left tabs */ centre?: string; pctOf?: string; note?: string }) {
  const { c } = useTheme();
  const [more, setMore] = useState(false);
  const rv = useReveal();
  const draw = useDrawIn({ duration: MOTION.sweep, native: false, start: rv.seen }); // Phase 21b/c: the segments sweep in (web ring-sweep) once in view
  let offset = 0;
  // Phase 21 (as the web): rounded segment ends with clear gaps; a sliver too short for round ends keeps square ends
  const gap = share.slices.length > 1 ? 3 : 0;
  const seg = (len: number) => (share.slices.length > 1 && len > RW + gap + 1 ? { dash: len - RW - gap, cap: 'round' as const, start: (RW + gap) / 2 } : { dash: Math.max(0.6, len - gap), cap: 'butt' as const, start: gap / 2 });
  const color = (id: string | null) => (id && colors.get(id)) || c.textTertiary;
  const row = (s: SpendingShare['slices'][number], i: number) => (
    <View key={s.id ?? 'none'} testID={`ring-${s.id ?? 'none'}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
      <CatCircle icon={s.id ? icons.get(s.id) : 'tag'} color={color(s.id)} />
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: 'Inter_500Medium' }}>{s.name}</T>
        <T variant="footnote" color="textTertiary">{s.pct}% {pctOf}</T>
      </View>
      <Money cents={s.cents} currency={currency} style={{ fontFamily: 'Inter_600SemiBold' }} />
    </View>
  );
  return (
    <View testID="spending-ring">
      <View ref={rv.ref} onLayout={rv.onLayout} style={{ alignItems: 'center', justifyContent: 'center', marginVertical: 6 }}>
        {/* only the drawing is hidden from screen readers; the total in its centre is read */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={200} height={200} viewBox="0 0 200 200">
          <Circle cx={100} cy={100} r={R} fill="none" stroke={c.surfacePressed} strokeWidth={RW} />
          {share.slices.map((s) => {
            const len = (s.cents / share.purchasesCents) * RC;
            const g = seg(len);
            // each segment's path starts at its own angle, so its dash can grow from there (offset dash → 0)
            const el = <AnimatedCircle key={s.id ?? 'none'} testID="ring-seg" cx={100} cy={100} r={R} fill="none" stroke={color(s.id)} strokeWidth={RW} strokeLinecap={g.cap} strokeDasharray={`${g.dash} ${RC}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [g.dash, 0] })} transform={`rotate(${-90 + ((offset + g.start) / RC) * 360} 100 100)`} />;
            offset += len;
            return el;
          })}
        </Svg>
        </View>
        <View style={{ position: 'absolute', alignItems: 'center' }} accessible testID="ring-centre">
          <Money cents={share.spendingCents} currency={currency} variant="title2" testID="ring-total" style={{ fontFamily: 'Inter_700Bold' }} />
          <T variant="footnote" color="textTertiary">{centre ?? tr(`spent in ${monthName}`, `gastado en ${monthName}`)}</T>
        </View>
      </View>
      {share.slices.slice(0, SHOWN).map(row)}
      {share.slices.length > SHOWN && (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} onPress={() => setMore((v) => !v)} testID="ring-more" style={{ minHeight: 44, justifyContent: 'center' }}>
            <T color="accent" style={{ fontFamily: 'Inter_600SemiBold' }}>{more ? tr('Show fewer', 'Mostrar menos') : tr(`${share.slices.length - SHOWN} more categor${share.slices.length - SHOWN === 1 ? 'y' : 'ies'}`, `${share.slices.length - SHOWN} ${share.slices.length - SHOWN === 1 ? 'categoría más' : 'categorías más'}`)}</T>
          </Pressable>
          {more && share.slices.slice(SHOWN).map((s, i) => row(s, i + 1))}
        </>
      )}
      <T variant="footnote" color="textTertiary" style={{ marginTop: 6 }}>
        {note ?? `${share.refundsCents > 0 ? `${REPORTS_UI.reconcile(formatCents(share.purchasesCents, currency), formatCents(share.refundsCents, currency), formatCents(share.spendingCents, currency))}. ` : ''}${tr('Recorded spending only, budgeted or not. Shares are of purchases.', 'Solo gastos registrados, con o sin presupuesto. Los porcentajes son de las compras.')}`}
      </T>
    </View>
  );
}

const BR = 21;
const BC = 2 * Math.PI * BR;

/** A budget's progress ring around its category circle: spent of budget (red when over), a dot for today. */
export function BudgetRing({ pct, over, monthPct, color, icon }: { pct: number; over: boolean; monthPct: number | null; color: string | undefined; icon: string | undefined }) {
  const { c } = useTheme();
  const a = ((monthPct ?? 0) / 100) * 2 * Math.PI;
  return (
    <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }} testID="budget-ring">
      <Svg width={48} height={48} viewBox="0 0 48 48" style={{ position: 'absolute' }}>
        <Circle cx={24} cy={24} r={BR} fill="none" stroke={c.surfacePressed} strokeWidth={4} />
        <Circle testID="budget-ring-fill" cx={24} cy={24} r={BR} fill="none" stroke={over ? c.negative : color ?? c.accent} strokeWidth={4} strokeLinecap="round" strokeDasharray={`${Math.max(0.01, (pct / 100) * BC)} ${BC}`} transform="rotate(-90 24 24)" />
        {monthPct !== null && <Circle testID="budget-ring-today" cx={24 + BR * Math.sin(a)} cy={24 - BR * Math.cos(a)} r={2.2} fill={c.text} />}
      </Svg>
      <CatCircle icon={icon} color={color} size={34} />
    </View>
  );
}

const G_R = 26;
const G_C = 2 * Math.PI * G_R;

/**
 * Phase 21 (owner references; as the web Reports gauges): a 270° ring gauge with an icon in the middle and the label and
 * amount under it. The ring is the amount's share of `base` (the larger of income and spending, so the three gauges share
 * one scale); it is decorative, the words under it are the figures.
 */
export function Gauge({ kind, label, cents, base, currency, icon, testID }: { kind: 'in' | 'out' | 'net' | 'neg'; label: string; cents: number; base: number; currency: string; icon: ReactNode; testID?: string }) {
  const { c } = useTheme();
  const arc = G_C * 0.75;
  const share = base > 0 ? Math.min(1, Math.abs(cents) / base) : 0;
  const len = Math.max(0.01, arc * share);
  const rv = useReveal();
  const draw = useDrawIn({ duration: MOTION.sweep, native: false, start: rv.seen }); // Phase 21b/c: sweeps in (web g-sweep) once in view
  const stroke = kind === 'in' ? c.chartPositive : kind === 'out' ? c.chartLine : kind === 'neg' ? c.negative : c.positive;
  return (
    <View ref={rv.ref} onLayout={rv.onLayout} style={{ flex: 1, alignItems: 'center', minWidth: 0 }}>
      <View style={{ width: 72, height: 72, alignItems: 'center', justifyContent: 'center', marginBottom: 4 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={72} height={72} viewBox="0 0 72 72" style={{ position: 'absolute' }}>
          <Circle cx={36} cy={36} r={G_R} fill="none" stroke={c.surfacePressed} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${arc} ${G_C}`} transform="rotate(135 36 36)" />
          {share > 0 && <AnimatedCircle testID="gauge-fill" cx={36} cy={36} r={G_R} fill="none" stroke={stroke} strokeWidth={7} strokeLinecap="round" strokeDasharray={`${len} ${G_C}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [len, 0] })} transform="rotate(135 36 36)" />}
        </Svg>
        <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: rgba(stroke, 0.14) }}>{icon}</View>
      </View>
      <T variant="footnote" color="textSecondary">{label}</T>
      <Money cents={cents} currency={currency} sign={kind === 'net' || kind === 'neg' ? 'always' : 'auto'} color={kind === 'neg' ? 'negative' : 'text'} numberOfLines={1} adjustsFontSizeToFit style={{ fontFamily: 'Inter_700Bold', fontSize: 17, lineHeight: 22 }} testID={testID} />
    </View>
  );
}

/** Phase 21b: a column that grows up from its foot when it first appears, 40 ms after the one before (web grow-y). */
export function GrowUp({ index, style, testID, children, start = true }: { index: number; style: object; testID?: string; children: ReactNode; /** Phase 21c: the parent chart is in view */ start?: boolean }) {
  const grow = useDrawIn({ delay: index * 40, native: true, start });
  return <Animated.View testID={testID} style={[style, { transformOrigin: 'bottom', transform: [{ scaleY: grow }] }]}>{children}</Animated.View>;
}
