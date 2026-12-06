import type { BarStyle, Settings } from '@clarity/shared';

/**
 * Phase 19d (owner: "in mobile I want the bottom bar and the top bar to look like this, very liquid, maybe we can give
 * the customer a way to choose"): phones choose how the top and bottom bars look. Liquid is the default; Classic keeps
 * solid bars docked to the screen edges. Only the look changes: the same tabs, buttons and order in both.
 */
export const barStyleOf = (settings: Pick<Settings, 'barStyle'>): BarStyle => settings.barStyle ?? 'liquid';

export const BAR_STYLE_UI = {
  label: 'Bar style',
  hint: 'How the top and bottom bars look on a phone.',
  options: [{ value: 'liquid', label: 'Liquid' }, { value: 'classic', label: 'Classic' }] as { value: BarStyle; label: string }[],
} as const;
