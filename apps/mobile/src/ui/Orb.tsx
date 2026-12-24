import type { ReactNode } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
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

const CRATERS = [[22.5, 23.5, 8.5], [80, 24, 4], [80, 78, 6], [23, 79, 3]] as const;

/** Phase 45 (the website's ui/Orb.tsx): the setup pages' sun, the moon in dark, with what the page is about inside it. */
export function Orb({ size, children, style, inside }: { size: number; children?: ReactNode; style?: ViewStyle; inside?: ViewStyle }) {
  const { scheme } = useTheme();
  const dark = scheme === 'dark';
  return (
    <View testID="orb" style={[{ width: size, height: size, borderRadius: size / 2, boxShadow: `0px 0px 70px 0px ${dark ? 'rgba(255, 243, 214, 0.22)' : 'rgba(255, 201, 138, 0.6)'}` }, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill} pointerEvents="none">
        <Defs>
          {dark
            ? <RadialGradient id="orbMoon" cx="36%" cy="26%" r="98%"><Stop offset="0" stopColor="#FFFDF6" /><Stop offset="0.46" stopColor="#F3EBDB" /><Stop offset="1" stopColor="#D5C9B6" /></RadialGradient>
            : <LinearGradient id="orbSun" x1="34%" y1="-9%" x2="66%" y2="109%"><Stop offset="0" stopColor="#FFE9B8" /><Stop offset="0.52" stopColor="#FFBE7A" /><Stop offset="1" stopColor="#FF8E6E" /></LinearGradient>}
        </Defs>
        <Circle cx={50} cy={50} r={50} fill={dark ? 'url(#orbMoon)' : 'url(#orbSun)'} />
        {dark && CRATERS.map(([x, y, r]) => <Circle key={x + y} cx={x} cy={y} r={r} fill="#BFB29D" fillOpacity={0.24} />)}
      </Svg>
      {children !== undefined && <View style={[{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: size * 0.09 }, inside]}><SunTheme>{children}</SunTheme></View>}
    </View>
  );
}
