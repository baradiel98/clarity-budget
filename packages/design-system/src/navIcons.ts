/**
 * Phase 38: Clarity's own icons for the five tabs, drawn for the bottom bar of both apps (24 × 24). Lines, not filled in
 * (the owner's choice): the `soft` part is only a light tint of the same colour behind them.
 */
export interface NavShape { d: string; soft?: boolean }
export type NavIconName = 'home' | 'transactions' | 'budget' | 'planning' | 'reports';
export const NAV_ICON_SOFT = 0.34;
export const NAV_ICON_LINE = 1.9;
export const NAV_ICONS: Record<NavIconName, readonly NavShape[]> = {
  // a house whose doorway is the sun coming up
  home: [
    { soft: true, d: 'M6.8 20.5a5.2 5.2 0 0 1 10.4 0Z' },
    { d: 'M10 3.8a3.2 3.2 0 0 1 4 0l5.3 4.3a3.6 3.6 0 0 1 1.3 2.8v5.9a3.7 3.7 0 0 1-3.7 3.7H7.1a3.7 3.7 0 0 1-3.7-3.7v-5.9a3.6 3.6 0 0 1 1.3-2.8Z' },
    { d: 'M6.8 20.5a5.2 5.2 0 0 1 10.4 0' },
  ],
  // money going out, money coming in
  transactions: [
    { soft: true, d: 'M16.3 3.3l4.3 4.2-4.3 4.2ZM7.7 12.3l-4.3 4.2 4.3 4.2Z' },
    { d: 'M3.4 7.5h17.2M16.3 3.3l4.3 4.2-4.3 4.2' },
    { d: 'M20.6 16.5H3.4M7.7 12.3l-4.3 4.2 4.3 4.2' },
  ],
  // a budget tile with its liquid
  budget: [
    { soft: true, d: 'M3.4 12.8c2-1.7 4.1-2 6.2-.8 2.3 1.3 3.9 1.3 5.9.1 1.8-1.1 3.5-1.2 5.1-.4v3.7a5.2 5.2 0 0 1-5.2 5.2H8.6a5.2 5.2 0 0 1-5.2-5.2Z' },
    { d: 'M8.6 3.4h6.8a5.2 5.2 0 0 1 5.2 5.2v6.8a5.2 5.2 0 0 1-5.2 5.2H8.6a5.2 5.2 0 0 1-5.2-5.2V8.6a5.2 5.2 0 0 1 5.2-5.2Z' },
    { d: 'M3.4 12.8c2-1.7 4.1-2 6.2-.8 2.3 1.3 3.9 1.3 5.9.1 1.8-1.1 3.5-1.2 5.1-.4' },
  ],
  // the days ahead: the sun on the horizon, and its light
  planning: [
    { soft: true, d: 'M7.4 15.8a4.6 4.6 0 0 1 9.2 0Z' },
    { d: 'M3 15.8a9 9 0 0 1 18 0' },
    { d: 'M7.4 15.8a4.6 4.6 0 0 1 9.2 0' },
    { d: 'M3 19.9h18' },
  ],
  // three months, the middle one the highest
  reports: [
    { soft: true, d: 'M9.6 5.7a2.4 2.4 0 0 1 4.8 0v12.6a2.4 2.4 0 0 1-4.8 0Z' },
    { d: 'M9.6 5.7a2.4 2.4 0 0 1 4.8 0v12.6a2.4 2.4 0 0 1-4.8 0Z' },
    { d: 'M5 14v5.7M19 9.5v10.2' },
  ],
};
