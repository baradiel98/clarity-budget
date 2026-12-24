import type { ReactNode } from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg';
import { SunTheme, useTheme } from './theme';

/** A pane in the sun's colours: the chosen chip and the step you are on (the website's 165° gradient). */
export function SunFill({ stops = ['#FFE0A6', '#FFBE7A', '#FF9A78'] }: { stops?: readonly [string, string, string] }) {
  const id = `sun${stops.join('').replace(/#/g, '')}`;
  return (
    <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">
      <Defs><LinearGradient id={id} x1="34%" y1="-9%" x2="66%" y2="109%"><Stop offset="0" stopColor={stops[0]} /><Stop offset="0.52" stopColor={stops[1]} /><Stop offset="1" stopColor={stops[2]} /></LinearGradient></Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </Svg>
  );
}

/** The pictures (apps/mobile/assets): the website's sun with its rays and its moon, drawn by code for Clarity. The disc is 42.7 % of the sun's picture. */
const SUN = 1 / 0.427;
const STARS = [[7, 14, 1], [15, 46, 0.7], [22, 22, 1.3], [11, 78, 1], [27, 70, 0.7], [33, 10, 1.3], [31, 40, 1], [45, 7, 0.7], [61, 9, 1.3], [68, 30, 1], [74, 12, 0.7], [82, 52, 1.3], [79, 82, 1], [90, 20, 0.7], [94, 64, 1.3], [97, 38, 1], [3, 55, 0.7], [70, 66, 1.3]] as const;

/** Stars only around the moon: behind words they look like accents and full stops, and make them harder to read. */
export function NightStars() {
  const { scheme, solid } = useTheme();
  if (scheme !== 'dark' || solid) return null;
  return <Svg testID="moon-stars" width="100%" height="100%" style={StyleSheet.absoluteFill} pointerEvents="none">{STARS.map(([x, y, r]) => <Circle key={x} cx={`${x}%`} cy={`${y}%`} r={r} fill="#FFFFFF" fillOpacity={0.8} />)}</Svg>;
}

/**
 * Phase 51 (the website's Phase 49, ui/Orb.tsx): the setup pages' sun with its rays, and in dark a real moon, paler where
 * the words are, with what the page is about inside it. The rays fade out under the words above it (in the picture itself).
 */
export function Orb({ size, children, style, inside }: { size: number; children?: ReactNode; style?: ViewStyle; inside?: ViewStyle }) {
  const { scheme } = useTheme();
  const dark = scheme === 'dark', wide = size * SUN, out = (size - wide) / 2;
  return (
    <View testID="orb" style={[{ width: size, height: size }, style]}>
      {dark
        ? <View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, boxShadow: '0px 0px 80px 0px rgba(255, 243, 214, 0.27)' }]}><Picture testID="orb-moon" source={require('../../assets/moon-setup.png')} size={size} at={0} /></View>
        : (
          <>
            <Picture testID="orb-sun" source={require('../../assets/sun-setup.png')} size={wide} at={out} />
            <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill} pointerEvents="none">
              <Defs>
                <RadialGradient id="orbDisc" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#FFF8DA" /><Stop offset="0.38" stopColor="#FFEDB4" /><Stop offset="0.74" stopColor="#FFD676" /><Stop offset="1" stopColor="#FFC25A" /></RadialGradient>
                <RadialGradient id="orbEdge" cx="50%" cy="50%" r="50%"><Stop offset="0.7" stopColor="#FFA03A" stopOpacity={0} /><Stop offset="1" stopColor="#FFA03A" stopOpacity={0.3} /></RadialGradient>
              </Defs>
              <Circle cx={50} cy={50} r={50} fill="url(#orbDisc)" /><Circle cx={50} cy={50} r={50} fill="url(#orbEdge)" />
            </Svg>
          </>
        )}
      {children !== undefined && <View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: size * 0.09 }, inside]}><SunTheme>{children}</SunTheme></View>}
    </View>
  );
}

/** Decoration: never read out, and never inverted by the phone's own colour inversion. */
export function Picture({ source, size, at, testID }: { source: ImageSourcePropType; size: number; /** Left and top, from its parent's corner. */ at: number; testID?: string }) {
  return <Image testID={testID} source={source} resizeMode="contain" fadeDuration={0} accessible={false} accessibilityIgnoresInvertColors accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: at, top: at, width: size, height: size }} />;
}
