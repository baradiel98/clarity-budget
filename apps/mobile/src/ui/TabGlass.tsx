import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { memo, useMemo, type ReactNode } from 'react';
import { Animated, Platform, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import type { TabSlot } from '@clarity/data';
import type { NavIconName } from '@clarity/design-system';
import { nameRange, ROW, zoomRange } from '../state/tabGlass';
import { NavIcon } from './NavIcon';
import { T } from './Text';
import { useTheme } from './theme';

/**
 * Phase 59: the website's glass lens in the phone app's bottom bar (Bar style Clear). There it is drawn with WebGL, which the
 * phone app does not have; here it is made of the phone's own views, and everything that travels does so on the phone's
 * animation thread, so a page that is opening does not hold it up.
 *
 * - What the lens shows is a second copy of the icons and names, larger, cut off at its rim. The first copy is cut away where
 *   the lens is, so no name is seen twice.
 * - The glass: Apple's own on iOS 26, which bends what is behind it. Elsewhere it is drawn: a light fill and a rim with a
 *   breath of colour. Names are not bent or split at the rim, as they are on the website: that needs a drawing library.
 * - All of it shows only while a lens is up. At rest the bar is the plain row of tabs and its pill, as before.
 */

export interface Face { name: NavIconName; label: string }

/** One tab's icon and name. The bar's own tabs and the copies under the glass are the same thing, so they always match. */
export function TabFace({ face, on, icon, color, tight, testID, onNameLayout }: { face: Face; on: boolean; icon: string; color: string; tight: boolean; testID?: string; onNameLayout?: (e: LayoutChangeEvent) => void }) {
  return (
    <>
      <NavIcon name={face.name} color={icon} />
      {/* Phase 23 (the web's 18c): every tab shows its name, 12 pt; the tab's own label speaks it */}
      <T testID={testID} onLayout={onNameLayout} variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.9} maxFontSizeMultiplier={1.1} importantForAccessibility="no" accessibilityElementsHidden
        style={{ fontFamily: on ? 'Inter_700Bold' : 'Inter_500Medium', fontSize: 12, lineHeight: 15, letterSpacing: tight ? -0.4 : 0, color }}>{face.label}</T>
    </>
  );
}

/** The whole row of names around a point: the middle of the row's height, at its left end. */
const Names = memo(function Names({ faces, slots, colors, tight, shown }: { shown?: readonly (Animated.AnimatedNode | number)[]; faces: readonly Face[]; slots: readonly TabSlot[]; colors: readonly { on: boolean; icon: string; color: string }[]; tight: boolean }) {
  return (
    <>
      {faces.map((f, i) => slots[i] && (
        <Animated.View key={f.name} style={{ opacity: (shown?.[i] ?? 1) as number, position: 'absolute', left: slots[i]!.x, width: slots[i]!.w, top: -ROW / 2, height: ROW, alignItems: 'center', justifyContent: 'center', gap: 3 }}>
          <TabFace face={f} tight={tight} {...colors[i]!} />
        </Animated.View>
      ))}
    </>
  );
});

/** Wider than any screen: the two windows beside the lens reach past the ends of the bar. */
const WIDE = 1400;
const point = { position: 'absolute', top: ROW / 2, width: 0, height: 0 } as const;

type Shared = { faces: readonly Face[]; slots: readonly TabSlot[]; tight: boolean; mid: Animated.AnimatedNode; width: Animated.Value; up: boolean };

/** The names beside the lens: one window up to its left side and one from its right side. */
export function NamesBeside({ faces, slots, tight, mid, width, up, active }: Shared & { active: number }) {
  const { c, scheme } = useTheme();
  const dark = scheme === 'dark';
  const colors = useMemo(() => faces.map((_, i) => (i === active
    ? { on: true, icon: c.accent, color: dark ? '#FFFFFF' : c.accent }
    : { on: false, icon: dark ? '#EBEBEB' : c.textSecondary, color: dark ? '#EBEBEB' : c.textSecondary })), [faces, active, c, dark]);
  // a little under the rim, so that no gap shows at the round ends
  const { cut, start, end, back } = useMemo(() => {
    const cut = Animated.subtract(Animated.divide(width, 2), 3);
    return { cut, start: Animated.subtract(mid as Animated.Value, WIDE), end: mid as Animated.Value, back: Animated.multiply(mid as Animated.Value, -1) };
  }, [mid, width]);
  const names = <Animated.View style={{ width: 0, height: 0, transform: [{ translateX: back }] }}><Names faces={faces} slots={slots} colors={colors} tight={tight} /></Animated.View>;
  const window = { position: 'absolute', left: 0, top: 0, bottom: 0, width: WIDE } as const;
  return (
    <View testID="tab-beside" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { opacity: up ? 1 : 0, overflow: 'hidden' }]}>
      <Animated.View style={[window, { transform: [{ translateX: start }] }]}>
        <Animated.View style={{ position: 'absolute', left: 0, top: 0, bottom: 0, right: cut, overflow: 'hidden' }}><View style={[point, { left: WIDE }]}>{names}</View></Animated.View>
      </Animated.View>
      <Animated.View style={[window, { transform: [{ translateX: end }] }]}>
        <Animated.View style={{ position: 'absolute', right: 0, top: 0, bottom: 0, left: cut, overflow: 'hidden' }}><View style={[point, { right: WIDE }]}>{names}</View></Animated.View>
      </Animated.View>
    </View>
  );
}

/** What is inside the lens: the glass, the enlarged names, and the rim over them. It fills the pill it is put in. */
export function LensInside({ faces, slots, halves, tight, mid, lift, narrow, up }: Omit<Shared, 'width'> & { halves: readonly number[]; lift: Animated.Value; narrow: Animated.AnimatedNode }) {
  const { c, scheme } = useTheme();
  const dark = scheme === 'dark';
  // by day in the accent, by night white (owner: "Keep names white")
  const colors = useMemo(() => faces.map(() => ({ on: true, icon: dark ? '#FFFFFF' : c.accent, color: dark ? '#FFFFFF' : c.accent })), [faces, c, dark]);
  const resting = useMemo(() => faces.map(() => ({ on: true, icon: c.accent, color: '#FFFFFF' })), [faces, c]);
  const { back, larger, shown } = useMemo(() => {
    const range = zoomRange(slots, halves);
    const shown = slots.map((_, i) => { const r = nameRange(slots, i); return r ? (mid as Animated.Value).interpolate({ ...r, extrapolate: 'clamp' }) : 1; });
    return { shown, back: Animated.multiply(mid as Animated.Value, -1), larger: Animated.add(1, range ? Animated.multiply(lift, (mid as Animated.Value).interpolate({ ...range, extrapolate: 'clamp' })) : 0) };
  }, [slots, halves, mid, lift]);
  const native = Platform.OS === 'ios' && isLiquidGlassAvailable();
  return (
    <View testID="tab-glass" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { opacity: up || native ? 1 : 0 }]}>
      {native
        // Apple's glass must not be faded with opacity (it stops drawing): it comes and goes by its own style
        ? <GlassView testID="tab-glass-native" glassEffectStyle={{ style: up ? 'clear' : 'none', animate: true, animationDuration: 0.2 }} colorScheme={dark ? 'dark' : 'light'} style={[StyleSheet.absoluteFill, { borderRadius: TALL_ROUND }]} />
        : <Animated.View style={[StyleSheet.absoluteFill, { opacity: lift, backgroundColor: dark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(255, 255, 255, 0.3)' }]} />}
      <View style={{ position: 'absolute', left: '50%', top: '50%', width: 0, height: 0, opacity: up ? 1 : 0 }}>
        <Animated.View style={{ width: 0, height: 0, transform: [{ scaleX: narrow as Animated.Value }, { scale: larger }, { translateX: back }] }}>
          {/* by night the icon goes over from the pill's accent to white as the lens rises, and back: it used to snap */}
          {dark && <Names faces={faces} slots={slots} colors={resting} tight={tight} shown={shown} />}
          <Animated.View style={{ position: 'absolute', width: 0, height: 0, opacity: dark ? lift : 1 }}><Names faces={faces} slots={slots} colors={colors} tight={tight} shown={shown} /></Animated.View>
        </Animated.View>
      </View>
      {!native && <Animated.View testID="tab-rim" style={[StyleSheet.absoluteFill, { opacity: lift, borderRadius: TALL_ROUND, boxShadow: dark ? RIM.night : RIM.day }]} />}
    </View>
  );
}

const TALL_ROUND = 60;
/** The drawn rim: a thin dark edge, a breath of red on one side and blue on the other, light from above. No white outline (owner). */
const RIM = {
  day: 'inset 0px 0px 1px 0.7px rgba(28, 25, 48, 0.24), inset 6px 0px 7px -4px rgba(255, 86, 120, 0.16), inset -6px 0px 7px -4px rgba(56, 128, 255, 0.24), inset 0px 6px 8px -5px rgba(255, 255, 255, 0.6), inset 0px -6px 8px -5px rgba(28, 25, 48, 0.16)',
  night: 'inset 0px 0px 1px 0.7px rgba(0, 0, 0, 0.5), inset 6px 0px 7px -4px rgba(255, 110, 140, 0.34), inset -6px 0px 7px -4px rgba(90, 160, 255, 0.42), inset 0px 6px 8px -5px rgba(255, 255, 255, 0.2), inset 0px -6px 8px -5px rgba(0, 0, 0, 0.4)',
} as const;

/** Clear's bar: the glass behind, and the row over it instead of in it, because the lens stands out above and below. */
export function GlassStage({ glass, children }: { glass: ReactNode; children: ReactNode }) {
  return (
    <View style={{ height: ROW + 2 }}>
      {/* a view of its own: on Android the glass has elevation, which would otherwise lift it over the row */}
      <View collapsable={false} style={StyleSheet.absoluteFill}>{glass}</View>
      <View style={{ position: 'absolute', left: 1, right: 1, top: 1, bottom: 1 }}>{children}</View>
    </View>
  );
}
