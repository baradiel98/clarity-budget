import { View } from 'react-native';
import { T } from './Text';
import { rgba, useTheme } from './theme';

/** Phase 12C/13: a category as a pill (a coloured dot, body-colour text, a light tint); grey when it has no colour. */
export function CatPill({ label, color, small }: { label: string; color: string | undefined; small?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID="cat-pill" style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, borderRadius: 999, backgroundColor: color ? rgba(color, 0.15) : c.surfaceMuted, alignSelf: 'flex-start' }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color ?? c.textTertiary }} />
      <T variant={small ? 'caption' : 'footnote'} style={{ fontFamily: 'Inter_600SemiBold' }}>{label}</T>
    </View>
  );
}
