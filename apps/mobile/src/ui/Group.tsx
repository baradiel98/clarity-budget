import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { T } from './Text';
import { radius, useTheme } from './theme';

/**
 * Phase 11B (Budget First): an iOS grouped list. A small grey title (and one link) above a surface on the system grey
 * ground: white in Light, grey in Dim, near-black with a hairline in OLED; no shadow; 18 pt corners. Rows inside are
 * separated by hairlines (`GroupRow`).
 */
export function Group({ title, right, children, testID, style }: { title?: string; right?: ReactNode; children: ReactNode; testID?: string; style?: ViewStyle }) {
  const { c, oled } = useTheme();
  return (
    <View testID={testID} style={style}>
      {(title || right) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 4, paddingBottom: 6, minHeight: 28 }}>
          {title ? <T variant="footnote" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Inter_600SemiBold', fontSize: 13, flexShrink: 1 }}>{title}</T> : <View />}
          {right}
        </View>
      )}
      <View style={{ backgroundColor: c.surface, borderRadius: radius.card, overflow: 'hidden', ...(oled ? { borderWidth: 1, borderColor: c.border } : {}) }}>{children}</View>
    </View>
  );
}

/** A row inside a Group: 16 pt sides, a hairline above every row but the first. */
export function GroupRow({ children, first, style, testID }: { children: ReactNode; first?: boolean; style?: ViewStyle; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10, paddingHorizontal: 16, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }, style]}>{children}</View>;
}
