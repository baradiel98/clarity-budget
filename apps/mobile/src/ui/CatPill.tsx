import { View } from 'react-native';
import { T } from './Text';
import { useTheme } from './theme';

/** Phase 23: a category as a coloured dot and its name, no box (as the web since Phase 21); grey when it has no colour. */
export function CatPill({ label, color, small }: { label: string; color: string | undefined; small?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID="cat-pill" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: color ?? c.textTertiary }} />
      <T variant={small ? 'caption' : 'footnote'} color="textSecondary" style={{ fontFamily: 'Inter_500Medium' }}>{label}</T>
    </View>
  );
}
