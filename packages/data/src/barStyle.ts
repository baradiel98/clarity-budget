import { tr } from '@clarity/shared';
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
 * Phase 23 (owner chose direction A, "Timeline", whose tab bar is solid): no setting stored now means Classic, the solid
 * bars. Liquid and Clear stay as options, and a stored choice is still kept.
 * Phase 25b (owner: "I want the Clear Liquid glass to be default"): no setting stored means Clear again, also after the
 * app's data was erased. A stored choice is still kept.
 */
export const barStyleOf = (settings: Pick<Settings, 'barStyle'>): BarStyle => settings.barStyle ?? 'clear';

export const BAR_STYLE_UI = {
  // Phase 20: getters, read in the current language
  get label() { return tr('Bar style', 'Estilo de barras'); },
  get hint() { return tr('How the top and bottom bars look on a phone.', 'Cómo se ven las barras superior e inferior en un teléfono.'); },
  get options() { return [{ value: 'clear', label: tr('Clear', 'Transparente') }, { value: 'liquid', label: tr('Liquid', 'Líquido') }, { value: 'classic', label: tr('Classic', 'Clásico') }] as { value: BarStyle; label: string }[]; },
} as const;
