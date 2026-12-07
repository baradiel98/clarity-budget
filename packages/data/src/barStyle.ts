import type { BarStyle, Settings } from '@clarity/shared';

/**
 * Phase 19d (owner: "in mobile I want the bottom bar and the top bar to look like this, very liquid, maybe we can give
 * the customer a way to choose"): phones choose how the top and bottom bars look. Liquid is the default; Classic keeps
 * solid bars docked to the screen edges. Only the look changes: the same tabs, buttons and order in all of them.
 *
 * Phase 19f (owner, with an iOS 26 screenshot: "is very glass, the one you have is matte, you can add it as an extra
 * option"): Clear is the see-through glass (barely tinted, little blur, the page clearly visible behind). Liquid stays the
 * frosted one.
 * Phase 19g (owner: "Make Clear the default"): no setting stored now means Clear. A stored choice is kept as it is.
 */
export const barStyleOf = (settings: Pick<Settings, 'barStyle'>): BarStyle => settings.barStyle ?? 'clear';

export const BAR_STYLE_UI = {
  label: 'Bar style',
  hint: 'How the top and bottom bars look on a phone.',
  options: [{ value: 'liquid', label: 'Liquid' }, { value: 'clear', label: 'Clear' }, { value: 'classic', label: 'Classic' }] as { value: BarStyle; label: string }[],
} as const;
