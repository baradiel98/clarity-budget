import { tr, type Cents, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { Dashboard } from '@clarity/engine';
import { budgetRowPct, buildBudgetView, buildSpendingShare, shiftMonth, type SpendingShare } from './reportsView';
import { ringParts } from './ringParts';

/**
 * Phase 34 (owner: "I want animation like this", a recording of a dashboard that builds itself under a moving camera): the
 * starter page's tour. The page opens still; a tap on Play starts it. The camera draws back from the live Safe to Spend to
 * a board of four cards, three of them empty shapes, goes in on each one while it is filled, shows the whole board and
 * returns to the live card, whose sun then rises. The cards, their order and every time live here, so the website and the
 * phone app play the same one.
 */

/** Where each card is on the board: Safe to Spend is top left, and the camera goes round clockwise. */
export const FILM_CARDS = ['safe', 'next', 'ring', 'budgets'] as const;
export type FilmCard = (typeof FILM_CARDS)[number];
export const FILM_PLACE: Record<FilmCard, { col: 0 | 1; row: 0 | 1 }> = { safe: { col: 0, row: 0 }, next: { col: 1, row: 0 }, ring: { col: 1, row: 1 }, budgets: { col: 0, row: 1 } };

/** The camera: from `at` it takes `ms` to reach a card, or the whole board. The first is where it stands. */
export const FILM_SHOTS: readonly { at: number; ms: number; to: FilmCard | 'board' }[] = [
  { at: 0, ms: 0, to: 'safe' },
  { at: 0, ms: 900, to: 'board' },
  { at: 1400, ms: 800, to: 'next' },
  { at: 3400, ms: 800, to: 'ring' },
  { at: 5400, ms: 800, to: 'budgets' },
  { at: 7600, ms: 900, to: 'board' },
  { at: 9700, ms: 900, to: 'safe' },
];
export const FILM_MS = 10600;
/** When a card starts to fill: while the camera is on its way to it. */
export const FILM_FILL: Record<Exclude<FilmCard, 'safe'>, number> = { next: 1800, ring: 3800, budgets: 5800 };
/** When each piece of a card follows its title: the gaps shrink, so a card fills as one wave. */
export const FILM_BEATS = [0, 90, 170, 240, 300, 350] as const;
/** Every move of the camera: a soft start and stop. */
export const FILM_EASE = [0.77, 0, 0.175, 1] as const;
/** Stopped early: the way back to the live card, from wherever the camera is. */
export const FILM_BACK_MS = 420;
/** `still`: before and after; `back`: stopped, on its way; `done`: it played to the end, and the sun rises. */
export type FilmMode = 'still' | 'playing' | 'back' | 'done';

export interface FilmRow { id: string; name: string; date: ISODate; cents: Cents; estimated: boolean }
export interface FilmTile { id: string; name: string; leftCents: Cents; over: boolean; pct: number }
export interface StarterFilm { month: string; next: FilmRow[]; tiles: FilmTile[]; share: SpendingShare; parts: ReturnType<typeof ringParts>['parts'] }

/** The tour's figures: the same builders as Home, Budget and Reports. In a month's first days, with too little spent for a ring, the month before is shown and named. */
export function buildStarterFilm(data: WorkspaceData, d: Pick<Dashboard, 'upcoming' | 'upcomingLater'>, today: ISODate): StarterFilm | null {
  const month = today.slice(0, 7);
  const next = [...d.upcoming, ...d.upcomingLater].filter((u) => u.status !== 'overdue' && u.status !== 'unknown' && u.status !== 'skipped').slice(0, 3)
    .map((u) => ({ id: u.id, name: u.label, date: u.date, cents: u.cents, estimated: u.status === 'estimated' }));
  const tiles = buildBudgetView(data, today, month).groups.flatMap(([, rows]) => rows).filter((r) => r.budgetCents !== null).slice(0, 4)
    .map((r) => ({ id: r.categoryId, name: r.name, leftCents: r.remainingCents ?? 0, over: r.over, pct: budgetRowPct(r) }));
  const now = buildSpendingShare(data, today, month), enough = now.slices.length >= 3;
  const shown = enough ? month : shiftMonth(month, -1);
  const share = enough ? now : buildSpendingShare(data, today, shown);
  return next.length === 3 && tiles.length === 4 && share.slices.length >= 3 ? { month: shown, next, tiles, share, parts: ringParts(share.slices, share.purchasesCents).parts } : null;
}

export const FILM_UI = {
  // getters, read in the current language
  get play() { return tr('Play a short tour', 'Ver un recorrido corto'); },
  get stop() { return tr('Stop the tour', 'Detener el recorrido'); },
  get where() { return tr('Where it went', 'En qué se fue'); },
  get budgets() { return tr('Budgets', 'Presupuestos'); },
};
