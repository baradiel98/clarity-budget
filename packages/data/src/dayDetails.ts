import type { Explanation } from '@clarity/engine';
import { LEDGER_RECORDED_ACTIVITY_NOTE, LEDGER_VIEW_TRANSACTIONS, TERMS } from '@clarity/shared';

/**
 * Visual V5: an explanation as the apps show it. `link` is presentation only: a way to the screen that lists the records
 * behind a figure. The engine's lines and amounts are never changed.
 */
export interface ExplanationView extends Explanation {
  link?: { label: string; to: 'transactions' };
  /** Phase 64: why the figure differs from what earlier versions showed; said before the lines, and by the figure on Home. */
  notice?: string;
}

/**
 * Day details for today in the combined "All spendable cash" view: the engine's explanation starts from the current
 * recorded balance, which already includes every recorded transaction. There is no combined transaction list, so the
 * line says so and points to Transactions. Only that line's note is added to; nothing else changes.
 */
export function withRecordedActivity(ex: Explanation): ExplanationView {
  const i = ex.lines.findIndex((l) => l.kind === 'start' && l.label === TERMS.recordedBalance);
  if (i < 0) return ex;
  const lines = ex.lines.map((l, k) => (k === i ? { ...l, note: l.note ? `${l.note} · ${LEDGER_RECORDED_ACTIVITY_NOTE}` : LEDGER_RECORDED_ACTIVITY_NOTE } : l));
  return { ...ex, lines, link: { label: LEDGER_VIEW_TRANSACTIONS, to: 'transactions' } };
}
