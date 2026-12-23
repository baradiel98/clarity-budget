import * as Haptics from 'expo-haptics';
import { useState, type ComponentProps, type ReactNode } from 'react';
import { Animated, Pressable, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { REPORTS_UI, RING_SHOWN, RING_UI, ringHit, ringNumbers, ringParts, ringPick, type SpendingShare, type WeekSpending } from '@clarity/data';
import { formatCents, formatShortDate, formatWeekdayDate, tr } from '@clarity/shared';
import { Money } from './Money';
import { T } from './Text';
import { rgba, useTheme } from './theme';
import { FoldArrow, Unfold } from './Unfold';
import { VIZ } from './viz';
import { AnimatedCircle, MOTION, useDrawIn, useFollow, useReveal } from './motion';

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

const R = 80;
const RW = 26;
const RC = 2 * Math.PI * R;
/** The drawing's size on the screen. */
const RING = 232;

/** One piece of the ring; it steps back while another is chosen (the web's `data-dim`). */
function Seg({ dim, ...circle }: { dim: boolean } & ComponentProps<typeof AnimatedCircle>) {
  const strokeOpacity = useFollow(dim ? 0.28 : 1, { duration: 160, native: false });
  return <AnimatedCircle testID="ring-seg" {...circle} strokeOpacity={strokeOpacity} />;
}

/**
 * "Where it went": the month's purchases by category as a ring, spending in the centre, the list in words below. Phase 29
 * (the web's ui/SpendingRing.tsx): even segments with equal gaps, the five largest in a small set of colours, the rest as
 * one grey part, one line per category. `base` is the Spent tab's categories: each keeps its colour on every tab.
 * Phase 35: a tap on a colour or a row puts that category in the centre; the same again, or the centre, brings the total back.
 */
export function SpendingRing({ share, base, currency, monthName, centre, pctOf = tr('of purchases', 'de las compras'), note }: { share: SpendingShare; base: readonly (string | null)[]; currency: string; monthName: string; /** Phase 10M: reused by the Planned and Left tabs */ centre?: string; pctOf?: string; note?: string }) {
  const { c, scheme, well } = useTheme();
  const v = VIZ[scheme];
  const [more, setMore] = useState(false);
  const [kept, setKept] = useState<string | null>(null);
  const rv = useReveal();
  const draw = useDrawIn({ duration: MOTION.sweep, native: false, start: rv.seen }); // Phase 21b/c: the segments sweep in (web ring-sweep) once in view
  const { parts, rest } = ringParts(share.slices, share.purchasesCents);
  const pick = ringPick(share.slices, share.purchasesCents, kept);
  const choose = (key: string) => { const next = key === 'centre' || key === kept ? null : key; if (next !== kept) { void Haptics.selectionAsync(); setKept(next); } };
  const numbers = ringNumbers(share.slices.map((s) => s.id), base);
  const color = (id: string | null) => v.ring[numbers.get(id)! - 1]!;
  const gap = parts.length > 1 ? 3 : 0;
  const mid = Math.min(22, 250 / formatCents(share.spendingCents, currency).length);
  let offset = 0;
  const line = (name: ReactNode, pct: number, cents: number, mark: string, small = false) => (
    <>
      <View style={{ width: 12, alignItems: 'center' }}><View testID="ring-mark" style={{ width: small ? 8 : 12, height: small ? 8 : 12, borderRadius: 4, backgroundColor: mark }} /></View>
      <View style={{ flex: 1, minWidth: 0 }}>{name}</View>
      <T variant="callout" num color="textSecondary">{pct > 0 ? pct : '<1'}%</T>
      <Money cents={cents} currency={currency} style={{ fontFamily: 'Inter_600SemiBold', fontSize: 15, lineHeight: 20, minWidth: tight ? 72 : 78, textAlign: 'right' }} />
    </>
  );
  const tight = useWindowDimensions().width < 360; // the smallest phones: keep words whole
  const box = { flexDirection: 'row', alignItems: 'center', gap: tight ? 7 : 12, minHeight: 44, paddingVertical: 6, marginHorizontal: -10, paddingHorizontal: 10, borderRadius: 14 } as const;
  const said = (name: string, pct: number, cents: number) => `${name}, ${pct > 0 ? pct : '<1'}% ${pctOf}, ${formatCents(cents, currency)}`;
  const row = (s: SpendingShare['slices'][number], mark: string, small = false) => (
    <Pressable key={s.id ?? 'none'} testID={`ring-${s.id ?? 'none'}`} accessibilityRole="button" accessibilityState={{ selected: kept === (s.id ?? 'none') }} accessibilityLabel={said(s.name, s.pct, s.cents)} onPress={() => choose(s.id ?? 'none')} style={[box, small && { marginLeft: 14 }, pick?.key === (s.id ?? 'none') && { backgroundColor: well }]}>{line(<T style={{ fontSize: 15, lineHeight: 20 }}>{s.name}</T>, s.pct, s.cents, mark, small)}</Pressable>
  );
  const moreName = rest ? RING_UI.more(rest.count) : '';
  return (
    <View testID="spending-ring">
      <View ref={rv.ref} onLayout={rv.onLayout} style={{ alignItems: 'center', justifyContent: 'center', marginTop: 16, marginBottom: 14 }}>
        {/* only the drawing is hidden from screen readers; the total in its centre is read */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Svg width={RING} height={RING} viewBox="0 0 200 200">
          {parts.map((s) => {
            const len = (s.cents / share.purchasesCents) * RC, dash = Math.max(0.8, len - gap);
            // each segment's path starts at its own angle, so its dash can grow from there (offset dash → 0)
            const el = <Seg key={s.key} dim={pick !== null && pick.part !== s.key} cx={100} cy={100} r={R} fill="none" stroke={s.rest ? v.rest : color(s.id)} strokeWidth={RW} strokeLinecap="butt" strokeDasharray={`${dash} ${RC}`} strokeDashoffset={draw.interpolate({ inputRange: [0, 1], outputRange: [dash, 0] })} transform={`rotate(${-90 + ((offset + gap / 2) / RC) * 360} 100 100)`} />;
            offset += len;
            return el;
          })}
        </Svg>
        </View>
        <View style={{ position: 'absolute', alignItems: 'center' }} accessible testID="ring-centre">
          {pick && <T variant="footnote" testID="ring-pick" numberOfLines={2} maxFontSizeMultiplier={1.1} style={{ maxWidth: 140, textAlign: 'center', fontFamily: 'Inter_600SemiBold' }}>{pick.name}</T>}
          <Money cents={pick ? pick.cents : share.spendingCents} currency={currency} variant="title2" testID="ring-total" maxFontSizeMultiplier={1.1} style={{ fontFamily: 'Inter_700Bold', fontSize: mid, lineHeight: 28 }} />
          <T variant="footnote" maxFontSizeMultiplier={1.1} color="textSecondary">{pick ? `${pick.pct > 0 ? pick.pct : '<1'}% ${pctOf}` : centre ?? tr(`spent in ${monthName}`, `gastado en ${monthName}`)}</T>
        </View>
        {/* one surface over the drawing takes the taps; screen readers have the rows, which do the same */}
        <Pressable testID="ring-touch" accessible={false} importantForAccessibility="no" style={{ position: 'absolute', width: RING, height: RING }}
          onPress={(e) => {
            // where in the drawing; a browser calls it offsetX and offsetY
            const n = e.nativeEvent as typeof e.nativeEvent & { offsetX: number; offsetY: number };
            const k = ringHit(parts, share.purchasesCents, (n.locationX ?? n.offsetX) / (RING / 2) - 1, (n.locationY ?? n.offsetY) / (RING / 2) - 1);
            if (k) choose(k);
          }} />
      </View>
      {share.slices.slice(0, parts.length - (rest ? 1 : 0)).map((s) => row(s, color(s.id)))}
      {rest && (
        <>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: more }} accessibilityLabel={said(moreName, rest.pct, rest.cents)} onPress={() => setMore((x) => !x)} testID="ring-more" style={[box, pick?.key === 'rest' && { backgroundColor: well }]}>
            {line(<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T style={{ flexShrink: 1, fontSize: 15, lineHeight: 20 }}>{moreName}</T><FoldArrow open={more} color={c.textSecondary} /></View>, rest.pct, rest.cents, v.rest)}
          </Pressable>
          <Unfold open={more}>{() => share.slices.slice(RING_SHOWN).map((s) => row(s, v.rest, true))}</Unfold>
        </>
      )}
      <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>{RING_UI.hint}</T>
      <T variant="footnote" color="textSecondary" style={{ marginTop: 4 }}>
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
