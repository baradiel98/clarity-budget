import type { Category } from '@clarity/shared';
import { categoryColorIndex } from '@clarity/data';
import { categorical, categoryColorFor } from '@clarity/design-system';

/**
 * One colour per category (by position, shared with mobile), from the design tokens; Phase 10J: never shared. The first
 * 24 are the `--cat-N` tokens (light and dark); past those a generated pair follows the theme. Always shown next to the
 * category name.
 */
export function categoryColors(categories: readonly Category[]): Map<string, string> {
  return new Map([...categoryColorIndex(categories)].map(([id, i]) => [
    id,
    i < categorical.light.length ? `var(--cat-${i + 1})` : `light-dark(${categoryColorFor(i, 'light')}, ${categoryColorFor(i, 'dark')})`,
  ]));
}
