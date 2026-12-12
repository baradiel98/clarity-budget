import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { TERMS, tr } from '@clarity/shared';
import { Pressable } from 'react-native';
import { Screen } from './Screen';
import { T } from './Text';
import { useTheme } from './theme';

/**
 * Phase 8F: Back is labelled with where it returns to. Most sub-screens open from the More tab (default). A screen
 * reached from several places (Ask Clarity, Insights) passes `backLabel={null}`: the button then just says "Back".
 */
export function SubScreen({ title, children, backLabel = TERMS.tabs.more }: { title: string; children: ReactNode; backLabel?: string | null }) {
  const { c } = useTheme();
  return (
    <Screen tabBar={false}>
      <Pressable accessibilityRole="button" accessibilityLabel={backLabel ? tr(`Back to ${backLabel}`, `Volver a ${backLabel}`) : tr('Back', 'Atrás')} onPress={() => router.back()} hitSlop={12} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: -6 }}>
        <ChevronLeft size={24} color={c.accent} />
        <T color="accent">{backLabel ?? tr('Back', 'Atrás')}</T>
      </Pressable>
      <T variant="title1" accessibilityRole="header">{title}</T>
      {children}
    </Screen>
  );
}
