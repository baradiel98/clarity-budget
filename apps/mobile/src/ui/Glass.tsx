import { BlurView } from 'expo-blur';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import type { ReactNode } from 'react';
import { Platform, View, type ViewStyle } from 'react-native';
import { glass } from '@clarity/design-system';
import { useTheme } from './theme';

/**
 * Floating chrome surface. iOS 26+: native Liquid Glass. Earlier iOS: system blur material.
 * Android: a translucent solid surface (real-time blur is expensive on many Android devices).
 * Phase 19f: `clear` (Bar style Clear) asks for Apple's clear glass on iOS 26, the thinnest system material on earlier
 * iOS, and a lighter translucent surface on Android (still 80 %: without a blur, less would let the page fight the names).
 */
export function Glass({ children, style, testID, clear = false }: { children: ReactNode; style?: ViewStyle; testID?: string; clear?: boolean }) {
  const { c, scheme } = useTheme();
  const border = { borderWidth: 1, borderColor: c.glassBorder, overflow: 'hidden' as const };
  if (Platform.OS === 'ios' && isLiquidGlassAvailable()) {
    return <GlassView testID={testID} glassEffectStyle={clear ? 'clear' : 'regular'} style={[border, style]}>{children}</GlassView>;
  }
  if (Platform.OS === 'ios') {
    return (
      <BlurView testID={testID} intensity={clear ? Math.round(glass.nativeIntensity / 2) : glass.nativeIntensity}
        tint={clear ? (scheme === 'dark' ? 'systemUltraThinMaterialDark' : 'systemUltraThinMaterialLight') : scheme === 'dark' ? 'systemChromeMaterialDark' : 'systemChromeMaterialLight'} style={[border, style]}>
        {children}
      </BlurView>
    );
  }
  return <View testID={testID} style={[border, { backgroundColor: scheme === 'dark' ? `rgba(30,31,36,${clear ? 0.8 : 0.96})` : `rgba(255,255,255,${clear ? 0.8 : 0.96})`, elevation: 6 }, style]}>{children}</View>;
}
