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

export const INSIGHT_REVIEWED = 'Reviewed';
export const INSIGHT_ACKNOWLEDGE = 'Mark as reviewed';
export const INSIGHT_CHANGED = (was: 'dismissed' | 'acknowledged') =>
  was === 'dismissed' ? 'Shown again: its evidence changed since you dismissed it.' : 'No longer marked Reviewed: its evidence changed since you reviewed it.';
export const INSIGHT_REVIEWED_NOTE = 'Reviewed findings stay listed but aren’t counted on Home. If their evidence changes, they show as new again.';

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
export const INSIGHT_DISMISS_NOTE_SAVED = 'Dismissing hides a finding until its evidence changes; marking it as reviewed keeps it listed. Neither deletes a transaction or changes any figure.';
export const INSIGHT_TOAST = (title: string, action: 'dismissed' | 'acknowledged', saved: boolean) =>
  action === 'acknowledged'
    ? `${title} marked as reviewed${saved ? '' : ' for this session'}. Nothing was deleted or changed.`
    : `${title} dismissed ${saved ? 'until its evidence changes' : 'for this session'}. Nothing was deleted or changed.`;
