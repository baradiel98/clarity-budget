import { useMemo } from 'react';
import { View } from 'react-native';
import { categoryColorIndex } from '@clarity/data';
import { categoryColorFor } from '@clarity/design-system';
import type { Category } from '@clarity/shared';
import { CategoryIcon } from './icons';
import { mixHex, useTheme } from './theme';

/** Phase 10L: one colour per category (same as the web: position among expense categories, `categoryColorFor`). */
export function useCategoryColors(categories: readonly Category[]): Map<string, string> {
  const { scheme } = useTheme();
  return useMemo(() => new Map([...categoryColorIndex(categories)].map(([id, i]) => [id, categoryColorFor(i, scheme)])), [categories, scheme]);
}

/**
 * Phase 24: the category's icon in its own colour on a light tint of it, in a rounded square; income green; transfers,
 * splits and uncategorized neutral. Decorative: the category name is always written in the row.
 */
export function CatCircle({ icon, color, inflow, size = 40 }: { icon: string | undefined; color?: string | undefined; inflow?: boolean; size?: number }) {
  const { c, scheme } = useTheme();
  const own = inflow ? c.positive : color;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="cat-circle"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32), backgroundColor: own ? mixHex(own, c.surface, scheme === 'dark' ? 0.22 : 0.13) : c.surfaceMuted, alignItems: 'center', justifyContent: 'center' }}>
      <CategoryIcon name={icon} color={own ?? c.textSecondary} size={Math.round(size * 0.48)} />
    </View>
  );
}
