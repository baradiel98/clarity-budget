import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type PressableProps, type ViewStyle } from 'react-native';
import { T } from './Text';
import { useTheme } from './theme';

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

export function Button({ title, kind = 'primary', icon, busy, small, style, onPress, disabled, ...rest }: Omit<PressableProps, 'style'> & { title: string; kind?: Kind; icon?: ReactNode; busy?: boolean; small?: boolean; style?: ViewStyle }) {
  const { c, cta, ctaText, well } = useTheme(); // Phase 27: the main action in the colour's own ink
  const bg = kind === 'primary' ? cta : kind === 'danger' ? c.negative : kind === 'secondary' ? well : 'transparent';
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
          // Phase 27: round ends, flat fills; secondary is a quiet tint of the sky
          borderRadius: small ? 18 : 25,
          backgroundColor: bg,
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
      {busy ? <ActivityIndicator color={kind === 'primary' ? ctaText : c.text} /> : <>{icon ? <View>{icon}</View> : null}<T variant={small ? 'footnote' : 'headline'} color={fg} style={{ fontFamily: 'Inter_600SemiBold', textAlign: 'center', ...(kind === 'primary' ? { color: ctaText } : {}) }}>{title}</T></>}
    </Pressable>
  );
}

export function LinkButton({ title, onPress, color = 'accent', accessibilityLabel, testID, expanded }: { title: string; expanded?: boolean; onPress: () => void; color?: 'accent' | 'textSecondary' | 'negative'; accessibilityLabel?: string; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} {...(expanded === undefined ? {} : { accessibilityState: { expanded } })} {...(accessibilityLabel ? { accessibilityLabel } : {})} {...(testID ? { testID } : {})} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1, paddingVertical: 4 })}>
      <T variant="callout" color={color} style={{ fontFamily: 'Inter_600SemiBold', fontSize: 15 }}>{title}</T>
    </Pressable>
  );
}
