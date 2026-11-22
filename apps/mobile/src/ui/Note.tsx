import type { ReactNode } from 'react';
import { View } from 'react-native';
import { T } from './Text';
import { useTheme } from './theme';

/** Phase 8G: a quiet explanatory note on a muted surface (e.g. other currencies left out of a total). */
export function Note({ children, testID }: { children: ReactNode; testID?: string }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="text" testID={testID} style={{ backgroundColor: c.surfaceMuted, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 }}>
      <T variant="footnote" color="textSecondary">{children}</T>
    </View>
  );
}
