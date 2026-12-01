import { Pressable } from 'react-native';
import { T } from './Text';
import { FONT, radius, useTheme } from './theme';

export function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!on }} onPress={onPress} style={{ paddingHorizontal: 12, minHeight: 36, borderRadius: radius.control, justifyContent: 'center', backgroundColor: on ? c.accentSoft : c.surface, borderWidth: 1, borderColor: on ? c.accent : c.border }}>
      <T variant="footnote" color={on ? 'accent' : 'text'} style={{ fontFamily: FONT.medium }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}
