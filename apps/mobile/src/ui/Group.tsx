import type { ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { SectionTitle } from './Card';
import { useTheme } from './theme';

/** Phase 23 (direction A): a heading (and one link or note) over hairline rows (`GroupRow`) on the plain ground. */
export function Group({ title, right, children, testID, style }: { title?: string; right?: ReactNode; children: ReactNode; testID?: string; style?: ViewStyle }) {
  return (
    <View testID={testID} style={style}>
      {(title || right) && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingBottom: 4, minHeight: 32 }}>
          {title ? <SectionTitle>{title}</SectionTitle> : <View />}
          {right}
        </View>
      )}
      {children}
    </View>
  );
}

/** A row inside a Group: a hairline above every row but the first. */
export function GroupRow({ children, first, style, testID }: { children: ReactNode; first?: boolean; style?: ViewStyle; testID?: string }) {
  const { c } = useTheme();
  return <View testID={testID} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 50, paddingVertical: 10, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }, style]}>{children}</View>;
}
