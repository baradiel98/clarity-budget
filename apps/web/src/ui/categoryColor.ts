import type { Category } from '@clarity/shared';
import { categoryColorIndex } from '@clarity/data';

/** Stable muted hue per category (by position, shared with mobile), from the design tokens. Always shown next to the category name. */
export function categoryColors(categories: readonly Category[]): Map<string, string> {
  return new Map([...categoryColorIndex(categories)].map(([id, i]) => [id, `var(--cat-${i + 1})`]));
}
