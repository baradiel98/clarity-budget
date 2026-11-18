import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Pressable } from 'react-native';
import { Screen } from './Screen';
import { T } from './Text';
import { useTheme } from './theme';

export function SubScreen({ title, children, backLabel = 'Settings' }: { title: string; children: ReactNode; /** Phase 7C: where Back returns to (most sub-screens open from Settings). */ backLabel?: string }) {
  const { c } = useTheme();
  return (
    <Screen tabBar={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Back to ${backLabel}`} onPress={() => router.back()} hitSlop={12} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -6 }}>
        <ChevronLeft size={24} color={c.accent} />
        <T color="accent">{backLabel}</T>
      </Pressable>
      <T variant="title1" accessibilityRole="header">{title}</T>
      {children}
    </Screen>
  );
}
