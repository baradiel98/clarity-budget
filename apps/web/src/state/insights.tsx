import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { buildInsightsView, buildSpendingView, buildUnusualView, createSessionDismissals, detectRecurringPayments, type InsightsInput, type InsightsView, type RecurringDetection, type SessionDismissals, type SpendingView, type UnusualView } from '@clarity/insights';
import { useData, useSession } from './session';

/**
 * Phase 6B: Insights dismissed in this session. Held in memory by the unlocked app shell only: it is gone when Clarity
 * locks, reloads or is closed. Never stored, backed up or sent anywhere.
 */
const Ctx = createContext<SessionDismissals | null>(null);

export function InsightsProvider({ children }: { children: ReactNode }) {
  const [d] = useState(createSessionDismissals);
  return <Ctx.Provider value={d}>{children}</Ctx.Provider>;
}

export function useDismissals(): SessionDismissals {
  const d = useContext(Ctx);
  if (!d) throw new Error('InsightsProvider missing');
  return d;
}

function useInput(): InsightsInput {
  const data = useData();
  const { today } = useSession();
  return useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, recurring: data.recurring, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.recurring, today, data.settings.baseCurrency]);
}

/**
 * The Insights screen's content. Detection runs just after the screen first paints (`null` until then: the loading
 * state), and again only when the records change; dismissing filters the same result.
 */
export function useInsightsView(): InsightsView | null {
  const input = useInput();
  const dismissals = useDismissals();
  const ids = useSyncExternalStore(dismissals.subscribe, dismissals.ids);
  const [detection, setDetection] = useState<{ input: InsightsInput; d: RecurringDetection } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setDetection({ input, d: detectRecurringPayments(input) }), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (detection ? buildInsightsView(detection.input, ids, detection.d) : null), [detection, ids]);
}

/** Home's one quiet line: how many insights are listed (not dismissed) right now. */
export function useInsightCount(): number {
  const input = useInput();
  const dismissals = useDismissals();
  const ids = useSyncExternalStore(dismissals.subscribe, dismissals.ids);
  const d = useMemo(() => detectRecurringPayments(input), [input]);
  return d.patterns.filter((p) => !ids.has(p.id)).length;
}

/**
 * Phase 6D: changes in recorded spending (packages/insights `buildSpendingView`). Like the repeated payments, it runs
 * just after the screen first paints (`null` until then) and again only when the records change.
 */
export function useSpendingView(): SpendingView | null {
  const data = useData();
  const { today } = useSession();
  const dismissals = useDismissals();
  const ids = useSyncExternalStore(dismissals.subscribe, dismissals.ids);
  const input = useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, categories: data.categories, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.categories, today, data.settings.baseCurrency]);
  const [ready, setReady] = useState<typeof input | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setReady(input), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (ready ? buildSpendingView(ready, ids) : null), [ready, ids]);
}

/** Phase 6E: unusual activity (packages/insights `buildUnusualView`); same loading and dismissal pattern as above. */
export function useUnusualView(): UnusualView | null {
  const data = useData();
  const { today } = useSession();
  const dismissals = useDismissals();
  const ids = useSyncExternalStore(dismissals.subscribe, dismissals.ids);
  const input = useMemo(() => ({ transactions: data.transactions, accounts: data.accounts, categories: data.categories, recurring: data.recurring, today, baseCurrency: data.settings.baseCurrency }), [data.transactions, data.accounts, data.categories, data.recurring, today, data.settings.baseCurrency]);
  const [ready, setReady] = useState<typeof input | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setReady(input), 0);
    return () => clearTimeout(t);
  }, [input]);
  return useMemo(() => (ready ? buildUnusualView(ready, ids) : null), [ready, ids]);
}
