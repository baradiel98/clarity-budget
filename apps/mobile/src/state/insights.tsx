import { tr } from '@clarity/shared';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { clearInsightStates, setInsightState } from '@clarity/data';
import {
  buildInsightsView, spendingViewCached, buildUnusualView, createSessionDismissals, detectRecurringPayments, insightResolver, recurringFingerprint,
  type InsightMark, type InsightsInput, type InsightStateLike, type InsightsView, type RecurringDetection, type SessionDismissals, type SpendingView, type UnusualView,
} from '@clarity/insights';
import { useSave, useUndo } from './changes';
import { useData, useSession, useStore } from './session';

/**
 * Insight dismissals and acknowledgements.
 *  - Phase 6F (a saved workspace): stored in the encrypted workspace (`insightStates`) through the normal store
 *    operations, with undo, so they survive reload, lock and backup/restore. Stale records are pruned in the same
 *    write as the next dismiss or acknowledge; opening Insights never writes anything.
 *  - Demo mode (nothing is saved): kept in memory for the session only, as in Phase 6B; gone when the demo ends.
 */
const Ctx = createContext<SessionDismissals | null>(null);

export function InsightsProvider({ children }: { children: ReactNode }) {
  const [d] = useState(createSessionDismissals);
  return <Ctx.Provider value={d}>{children}</Ctx.Provider>;
}

function useSessionStates(): SessionDismissals {
  const d = useContext(Ctx);
  if (!d) throw new Error('InsightsProvider missing');
  return d;
}

export interface InsightStateApi {
  /** Saved (or, in demo mode, session) records the views apply. */
  records: readonly InsightStateLike[];
  /** True when the state is saved in the workspace (false in demo mode). */
  saved: boolean;
  dismiss(c: InsightMark): Promise<{ ok: boolean; undo: () => void }>;
  acknowledge(c: InsightMark): Promise<{ ok: boolean; undo: () => void }>;
  /** Removes the state of these findings ("Show dismissed"). */
  restore(keys: readonly string[]): Promise<void>;
}

export function useInsightStates(): InsightStateApi {
  const session = useSessionStates();
  const sessionRecords = useSyncExternalStore(session.subscribe, session.records);
  const { demo } = useStore();
  const data = useData();
  const saveNow = useSave();
  const undoLast = useUndo();
  const saved = !demo;
  const records = saved ? data.insightStates : sessionRecords;
  const act = useCallback(async (c: InsightMark, status: 'dismissed' | 'acknowledged') => {
    const input = { insightKey: c.key, fingerprint: c.fingerprint, evidenceTxIds: c.evidenceTxIds, ...(c.period ? { period: c.period } : {}) };
    if (!saved) {
      const before = session.records().find((r) => r.insightKey === c.key);
      if (status === 'dismissed') session.dismiss(c.key, c.fingerprint);
      else session.acknowledge(c.key, c.fingerprint);
      return {
        ok: true,
        undo: () => {
          session.clear([c.key]);
          if (before?.status === 'dismissed') session.dismiss(before.insightKey, before.fingerprint);
          else if (before) session.acknowledge(before.insightKey, before.fingerprint);
        },
      };
    }
    const r = await saveNow((ctx) => setInsightState(ctx, input, status), { undoLabel: status === 'dismissed' ? tr('Dismiss insight', 'Descartar hallazgo') : tr('Mark insight as reviewed', 'Marcar hallazgo como revisado') });
    return { ok: r.ok, undo: undoLast() };
  }, [saved, session, saveNow, undoLast]);
  const dismiss = useCallback((c: InsightMark) => act(c, 'dismissed'), [act]);
  const acknowledge = useCallback((c: InsightMark) => act(c, 'acknowledged'), [act]);
  const restore = useCallback(async (keys: readonly string[]) => {
    if (!saved) { session.clear(keys); return; }
    await saveNow((ctx) => clearInsightStates(ctx, keys), { undoLabel: tr('Show dismissed insights', 'Mostrar hallazgos descartados') });
  }, [saved, session, saveNow]);
  return useMemo(() => ({ records, saved, dismiss, acknowledge, restore }), [records, saved, dismiss, acknowledge, restore]);
}

function useInput(): InsightsInput {
  const data = useData();
  const { today } = useSession();
  return useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, recurring: data.recurring, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.recurring, today, data.settings.baseCurrency]);
}

/**
 * The Insights screen's content. Detection runs just after the screen first paints (`null` until then: the loading
 * state), and again only when the records change; dismissing or acknowledging applies to the same result.
 */
export function useInsightsView(): InsightsView | null {
  const input = useInput();
  const { records } = useInsightStates();
  const [detection, setDetection] = useState<{ input: InsightsInput; d: RecurringDetection } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDetection({ input, d: detectRecurringPayments(input) }), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (detection ? buildInsightsView(detection.input, records, detection.d) : null), [detection, records]);
}

/** Home's one quiet line: repeated payments listed now that aren't marked Reviewed (dismissed and reviewed don't count). */
export function useInsightCount(): number {
  const input = useInput();
  const { records } = useInsightStates();
  const d = useMemo(() => detectRecurringPayments(input), [input]);
  return useMemo(() => {
    const resolve = insightResolver(records);
    return d.patterns.filter((p) => { const r = resolve(p.id, recurringFingerprint(p)); return !r.hidden && !r.reviewed; }).length;
  }, [d, records]);
}

/**
 * Phase 6D: changes in recorded spending (packages/insights `buildSpendingView`). Like the repeated payments, it runs
 * just after the screen first paints (`null` until then) and again only when the records change.
 */
export function useSpendingView(): SpendingView | null {
  const data = useData();
  const { today } = useSession();
  const { records } = useInsightStates();
  const input = useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, categories: data.categories, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.categories, today, data.settings.baseCurrency]);
  const [ready, setReady] = useState<typeof input | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setReady(input), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (ready ? spendingViewCached(ready, records) : null), [ready, records]); // Phase 9B: shared with Ask
}

/** Phase 6E: unusual activity (packages/insights `buildUnusualView`); same loading and state pattern as above. */
export function useUnusualView(): UnusualView | null {
  const data = useData();
  const { today } = useSession();
  const { records } = useInsightStates();
  const input = useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, categories: data.categories, recurring: data.recurring, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.categories, data.recurring, today, data.settings.baseCurrency]);
  const [ready, setReady] = useState<typeof input | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setReady(input), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (ready ? buildUnusualView(ready, records) : null), [ready, records]);
}
