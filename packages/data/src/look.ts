import { tr, type LookId, type Settings } from '@clarity/shared';

/** Phase 27 (owner: "Daybreak as default, and add all six in Preferences"). No setting stored means Daybreak. */
export const LOOK_IDS: readonly LookId[] = ['daybreak', 'lagoon', 'blurple', 'clearsky', 'citrus', 'pearl'];
export const lookOf = (settings: Pick<Settings, 'look'>): LookId => settings.look ?? 'daybreak';

export const LOOK_UI = {
  // getters, read in the current language
  get label() { return tr('Color', 'Color'); },
  get hint() { return tr('The sky behind every screen, in light and dark.', 'El cielo detrás de cada pantalla, en claro y en oscuro.'); },
  get options() {
    return [
      { value: 'daybreak', label: tr('Daybreak', 'Amanecer') }, { value: 'lagoon', label: tr('Lagoon', 'Laguna') }, { value: 'blurple', label: tr('Blurple', 'Violeta') },
      { value: 'clearsky', label: tr('Clear sky', 'Cielo despejado') }, { value: 'citrus', label: tr('Citrus', 'Cítrico') }, { value: 'pearl', label: tr('Pearl', 'Perla') },
    ] as { value: LookId; label: string }[];
  },
} as const;
