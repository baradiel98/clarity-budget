import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type PressableProps, type ViewStyle } from 'react-native';
import { T } from './Text';
import { useTheme } from './theme';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ title, kind = 'primary', icon, busy, small, style, onPress, disabled, ...rest }: Omit<PressableProps, 'style'> & { title: string; kind?: Kind; icon?: ReactNode; busy?: boolean; small?: boolean; style?: ViewStyle }) {
  const { c } = useTheme();
  const bg = kind === 'primary' ? c.accent : kind === 'danger' ? c.negative : kind === 'secondary' ? c.surface : 'transparent';
  const fg = kind === 'primary' ? 'accentText' : kind === 'danger' ? 'accentText' : kind === 'ghost' ? 'textSecondary' : 'text';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy }}
      disabled={disabled || busy}
      onPress={(e) => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          minHeight: small ? 36 : 50,
          paddingHorizontal: small ? 14 : 20,
          // Phase 15 (owner-approved, BoardUI reference): 10 px corners (8 small) and a hairline shadow on the primary.
          // No gradient on iPhone: React Native draws one only with a new package (not approved).
          borderRadius: small ? 8 : 10,
          ...(kind === 'primary' && !disabled ? { shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 1, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : null),
          backgroundColor: bg,
          borderWidth: kind === 'secondary' ? 1 : 0,
          borderColor: c.borderStrong,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
        style,
      ]}
      {...rest}
    >
      {busy ? <ActivityIndicator color={kind === 'primary' ? c.accentText : c.text} /> : <>{icon ? <View>{icon}</View> : null}<T variant={small ? 'footnote' : 'headline'} color={fg} style={{ fontFamily: 'Inter_600SemiBold' }}>{title}</T></>}
    </Pressable>
  );
}

export function LinkButton({ title, onPress, color = 'accent', accessibilityLabel, testID }: { title: string; onPress: () => void; color?: 'accent' | 'textSecondary' | 'negative'; accessibilityLabel?: string; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} {...(accessibilityLabel ? { accessibilityLabel } : {})} {...(testID ? { testID } : {})} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}>
      <T variant="callout" color={color} style={{ fontFamily: 'Inter_500Medium' }}>{title}</T>
    </Pressable>
  );
}
