import { useMemo } from 'react';
import { View } from 'react-native';
import { categoryColorIndex } from '@clarity/data';
import { categoryColorFor } from '@clarity/design-system';
import type { Category } from '@clarity/shared';
import { CategoryIcon } from './icons';
import { useTheme } from './theme';

/** Phase 10L: one colour per category (same as the web: position among expense categories, `categoryColorFor`). */
export function useCategoryColors(categories: readonly Category[]): Map<string, string> {
  const { scheme } = useTheme();
  return useMemo(() => new Map([...categoryColorIndex(categories)].map(([id, i]) => [id, categoryColorFor(i, scheme)])), [categories, scheme]);
}

/**
 * The category's circle: its colour with a white glyph (the dark ground in dark mode); income green; transfers, splits
 * and uncategorized neutral. Decorative: the category name is always written in the row.
 */
export function CatCircle({ icon, color, inflow, size = 40 }: { icon: string | undefined; color?: string | undefined; inflow?: boolean; size?: number }) {
  const { c, scheme } = useTheme();
  const bg = inflow ? c.positive : color ?? c.surfacePressed;
  const fg = inflow || color ? (scheme === 'dark' ? c.bg : '#FFFFFF') : c.textTertiary;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID="cat-circle"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <CategoryIcon name={icon} color={fg} size={Math.round(size * 0.45)} />
    </View>
  );
}
