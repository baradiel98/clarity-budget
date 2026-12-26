import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { T } from './Text';
import { useTheme } from './theme';
import { FoldArrow } from './Unfold';

/** A folded section's row ("Done · 3"): opens and closes the rows under it. */
export function FoldRow({ title, line, count, sub, right, open, onPress, testID, accent }: { title: string; /** A quieter second line. */ line?: string; count?: number; sub?: string; right?: ReactNode; open: boolean; onPress: () => void; testID?: string; accent?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, opacity: pressed ? 0.6 : 1 })}>
      <T color={accent ? 'accent' : 'text'} style={{ flex: 1 }}>{title}{count !== undefined && <T color="textSecondary"> · {count}</T>}{sub ? <T variant="footnote" color="textSecondary">{` · ${sub}`}</T> : null}{line ? <T variant="footnote" color="textSecondary">{`\n${line}`}</T> : null}</T>
      {right}
      <FoldArrow open={open} color={c.iconMuted} />
    </Pressable>
  );
}
