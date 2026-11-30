import type { CSSProperties } from 'react';

/**
 * Headline figures shrink to fit their panel when the amount is long (e.g. −$1,234,567.89 on a 320 px phone), never
 * clip or scroll sideways. The CSS divides the panel width by this character count (see `--chars` in base.css).
 */
export function fitChars(text: string): CSSProperties {
  return { ['--chars' as string]: String(Math.max(text.length, 8)) };
}
