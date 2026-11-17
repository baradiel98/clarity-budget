import type { ForecastEvent, LedgerEntry, Occurrence, UpcomingItem } from '@clarity/engine';
import type { LowPointContributor } from '@clarity/insights';
import type { Evidence } from './types';

/**
 * Phase 7A: evidence mapping. `ExplainLine` (the "Why this number?" lines) carries no record ids, so Ask takes the
 * references from the structures the explanations are built from, which do: forecast events, daily-ledger entries,
 * Upcoming items, the 6C low-point contributors and Insights evidence. No engine type is changed.
 */
const fromOccurrence = (o: Occurrence): Evidence => ({ kind: 'occurrence', recurringId: o.recurringId, originalDate: o.originalDate });

export function evidenceOfEvent(e: Pick<ForecastEvent, 'txId' | 'occurrence'>): Evidence | null {
  if (e.txId) return { kind: 'transaction', id: e.txId };
  if (e.occurrence) return fromOccurrence(e.occurrence);
  return null;
}
export const evidenceOfLedgerEntry = (e: LedgerEntry): Evidence | null => evidenceOfEvent(e);
export const evidenceOfUpcoming = (u: UpcomingItem): Evidence | null => evidenceOfEvent(u);
export function evidenceOfContributor(c: LowPointContributor): Evidence | null {
  if (c.source.kind === 'transaction') return { kind: 'transaction', id: c.source.transactionId };
  if (c.source.kind === 'scheduled') return null; // the contributor names the item and due date, but not the original date; mapped from the ledger entry instead
  return null;
}

const keyOf = (e: Evidence) =>
  e.kind === 'transaction' ? `t:${e.id}` : e.kind === 'occurrence' ? `o:${e.recurringId}|${e.originalDate}` : e.kind === 'scheduled_item' ? `s:${e.recurringId}` : e.kind === 'insight' ? `i:${e.key}` : `x:${JSON.stringify(e.target)}`;

/** Unique, in first-seen order. */
export function uniqueEvidence(list: readonly (Evidence | null | undefined)[]): Evidence[] {
  const seen = new Set<string>();
  const out: Evidence[] = [];
  for (const e of list) {
    if (!e) continue;
    const k = keyOf(e);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(e);
  }
  return out;
}
