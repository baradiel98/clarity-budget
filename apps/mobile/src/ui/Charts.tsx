import { useState, type ReactNode } from 'react';
import { Animated, Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { REPORTS_UI, type SpendingShare, type WeekSpending } from '@clarity/data';
import { formatCents, formatShortDate, formatWeekdayDate, tr } from '@clarity/shared';
import { CatCircle } from './CatCircle';
import { Money } from './Money';
import { T } from './Text';
import { rgba, useTheme } from './theme';
import { AnimatedCircle, MOTION, useDrawIn, useReveal } from './motion';

/**
 * Phase 10L: the web's charts on the phone (apps/web/src/ui/WeekBars.tsx, SpendingRing.tsx). Each draws
 * only figures the shared view models already give (no new arithmetic) and is described in words for screen readers.
 */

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
