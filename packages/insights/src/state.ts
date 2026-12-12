import { tr, onLocale } from '@clarity/shared';
import type { ID } from '@clarity/shared';

/**
 * Phase 6F: what the user did with a finding, and how a view applies it. A saved dismissal or acknowledgement applies
 * only while the finding's fingerprint is the one saved; a different fingerprint means its evidence changed, so the
 * finding is shown again, unacknowledged, and labelled as changed. Nothing here is a financial figure.
 */
export interface InsightStateLike {
  insightKey: string;
  status: 'dismissed' | 'acknowledged';
  /** '*' matches any fingerprint (session-only dismissals made without one). */
  fingerprint: string;
}

/** A session set of dismissed keys (Phase 6B behaviour), or saved / session records with fingerprints. */
export type InsightStates = ReadonlySet<string> | readonly InsightStateLike[];

/** What a card carries so it can be dismissed or acknowledged, and how it is shown now. */
export interface InsightMark {
  /** Stable key (the card's id). */
  key: string;
  fingerprint: string;
  /** Transactions the finding rests on (for pruning saved state); may be empty. */
  evidenceTxIds: ID[];
  /** 'YYYY-MM' for a finding about one calendar month. */
  period?: string;
  /** Acknowledged and unchanged: shown with "Reviewed". */
  reviewed: boolean;
  /** Its evidence changed since the user dismissed or acknowledged it. */
  changedFrom?: 'dismissed' | 'acknowledged';
}

const INSIGHT_REVIEWED__ = () => (tr('Reviewed', 'Revisado'));
export let INSIGHT_REVIEWED = INSIGHT_REVIEWED__();
const INSIGHT_ACKNOWLEDGE__ = () => (tr('Mark as reviewed', 'Marcar como revisado'));
export let INSIGHT_ACKNOWLEDGE = INSIGHT_ACKNOWLEDGE__();
export const INSIGHT_CHANGED = (was: 'dismissed' | 'acknowledged') =>
  was === 'dismissed' ? tr('Shown again: its evidence changed since you dismissed it.', 'Se muestra de nuevo: su evidencia cambió desde que lo descartaste.') : tr('No longer marked Reviewed: its evidence changed since you reviewed it.', 'Ya no está marcado como Revisado: su evidencia cambió desde que lo revisaste.');
const INSIGHT_REVIEWED_NOTE__ = () => (tr('Reviewed findings stay listed but aren’t counted on Home. If their evidence changes, they show as new again.', 'Los hallazgos revisados siguen en la lista pero no se cuentan en Inicio. Si su evidencia cambia, vuelven a aparecer como nuevos.'));
export let INSIGHT_REVIEWED_NOTE = INSIGHT_REVIEWED_NOTE__();

export interface Resolved { hidden: boolean; reviewed: boolean; changedFrom?: 'dismissed' | 'acknowledged' }

/** Returns a function telling how a finding with this key and fingerprint is shown. */
export function insightResolver(states: InsightStates): (key: string, fingerprint: string) => Resolved {
  if (states instanceof Set) return (key) => ({ hidden: states.has(key), reviewed: false });
  const byKey = new Map((states as readonly InsightStateLike[]).map((s) => [s.insightKey, s] as const));
  return (key, fingerprint) => {
    const s = byKey.get(key);
    if (!s) return { hidden: false, reviewed: false };
    if (s.fingerprint !== '*' && s.fingerprint !== fingerprint) return { hidden: false, reviewed: false, changedFrom: s.status };
    return s.status === 'dismissed' ? { hidden: true, reviewed: false } : { hidden: false, reviewed: true };
  };
}

/** The card fields for a finding, from its key, fingerprint and evidence. */
export function markOf(resolve: (key: string, fp: string) => Resolved, key: string, fingerprint: string, evidenceTxIds: readonly ID[], period?: string): InsightMark & { hidden: boolean } {
  const r = resolve(key, fingerprint);
  return { key, fingerprint, evidenceTxIds: [...new Set(evidenceTxIds)].sort(), ...(period ? { period } : {}), reviewed: r.reviewed, ...(r.changedFrom ? { changedFrom: r.changedFrom } : {}), hidden: r.hidden };
}

/**
 * Month-so-far spending band: 25-percentage-point steps of the absolute change from the median (25–49% → 1, 50–74% → 2,
 * 75–99% → 3, 100–124% → 4, …), in integers: floor(|change| × 4 / median). A $0 median (new spending) is 'new'.
 */
export function mtdBand(changeCents: number, medianCents: number): number | 'new' {
  if (medianCents <= 0) return 'new';
  return Math.floor((Math.abs(changeCents) * 4) / medianCents);
}

/** Saved-mode wording (demo mode keeps the session wording, INSIGHTS_DISMISS_NOTE). */
const INSIGHT_DISMISS_NOTE_SAVED__ = () => (tr('Dismissing hides a finding until its evidence changes; marking it as reviewed keeps it listed. Neither deletes a transaction or changes any figure.', 'Descartar oculta un hallazgo hasta que cambie su evidencia; marcarlo como revisado lo mantiene en la lista. Ninguna de las dos opciones elimina un movimiento ni cambia una cifra.'));
export let INSIGHT_DISMISS_NOTE_SAVED = INSIGHT_DISMISS_NOTE_SAVED__();
export const INSIGHT_TOAST = (title: string, action: 'dismissed' | 'acknowledged', saved: boolean) =>
  action === 'acknowledged'
    ? tr(`${title} marked as reviewed${saved ? '' : ' for this session'}. Nothing was deleted or changed.`, `${title} marcado como revisado${saved ? '' : ' para esta sesión'}. No se eliminó ni cambió nada.`)
    : tr(`${title} dismissed ${saved ? 'until its evidence changes' : 'for this session'}. Nothing was deleted or changed.`, `${title} descartado ${saved ? 'hasta que cambie su evidencia' : 'para esta sesión'}. No se eliminó ni cambió nada.`);

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  INSIGHT_REVIEWED = INSIGHT_REVIEWED__();
  INSIGHT_ACKNOWLEDGE = INSIGHT_ACKNOWLEDGE__();
  INSIGHT_REVIEWED_NOTE = INSIGHT_REVIEWED_NOTE__();
  INSIGHT_DISMISS_NOTE_SAVED = INSIGHT_DISMISS_NOTE_SAVED__();
});
