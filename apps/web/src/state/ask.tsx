import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { answer, ask, checkHandoff, NOT_VERIFIED, SUPPORTED_EXAMPLES, type AskContext, type Handoff, type HandoffCheck, type PendingHandoff, type Query, type Response } from '@clarity/ask';
import { useInsightStates } from './insights';
import { useData, useSession, useStore, useWorkspaceRevision } from './session';

/**
 * Phase 7B: Ask Clarity's session history (approved decision: session-only).
 *  - Held in React state only: never written to browser storage, the URL, the encrypted workspace or a log.
 *  - The provider lives inside the unlocked app, keyed to the open workspace: locking (manually or after inactivity),
 *    leaving demo mode or restoring a backup unmounts it, so the history is gone; a reload starts empty.
 *  - Every question is answered on its own: nothing from earlier questions is passed to a later one.
 */
export type AskSource = { kind: 'text'; text: string } | { kind: 'choice'; query: Query; label: string; question: string };

export interface AskEntry {
  id: number;
  source: AskSource;
  response: Response;
  /** The entry this one asks again (an out-of-date answer is never changed; a new entry is added). */
  againOf?: number;
}

interface AskHistory {
  entries: AskEntry[];
  submit(source: AskSource, againOf?: number): AskEntry;
  clear(): void;
}

const Ctx = createContext<AskHistory | null>(null);

/** Read-only inputs for one question, taken fresh at the moment it is asked. */
function useAskContext(): () => AskContext {
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const revision = useWorkspaceRevision();
  return useCallback(() => ({ data, today, now: Date.now(), revision, demo }), [data, today, revision, demo]);
}

export function AskProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<AskEntry[]>([]);
  const next = useRef(1);
  const ctxNow = useAskContext();
  const { records } = useInsightStates();
  const submit = useCallback((source: AskSource, againOf?: number): AskEntry => {
    const ctx = ctxNow();
    let response: Response;
    try {
      response = source.kind === 'text' ? ask(source.text, ctx, { insightStates: records }) : answer(source.query, ctx, { insightStates: records });
    } catch {
      // a query chosen from an older clarification can name a record that has since been deleted
      response = { type: 'unsupported', asOf: { today: ctx.today, revision: ctx.revision }, message: NOT_VERIFIED, examples: SUPPORTED_EXAMPLES };
    }
    const entry: AskEntry = { id: next.current++, source, response, ...(againOf ? { againOf } : {}) };
    setEntries((xs) => [entry, ...xs]);
    return entry;
  }, [ctxNow, records]);
  const clear = useCallback(() => setEntries([]), []);
  const value = useMemo(() => ({ entries, submit, clear }), [entries, submit, clear]);

  // Phase 7D: at most one pending handoff, for one navigation, inside this workspace's provider (so a lock, demo exit,
  // restore or reload drops it with the provider). Never in browser storage, the URL or a log.
  const pending = useRef<PendingHandoff | null>(null);
  const live = useRef(ctxNow);
  live.current = ctxNow;
  const { revision, today } = ctxNow();
  useEffect(() => { pending.current = null; }, [revision, today]); // a changed workspace or date invalidates it
  const handoffs = useMemo<HandoffApi>(() => ({
    start(p) {
      const check = checkHandoff(p, live.current());
      pending.current = check.ok ? p : null;
      return check;
    },
    peek(kind) {
      const p = pending.current;
      if (!p || p.handoff.kind !== kind) return null;
      const check = checkHandoff(p, live.current()); // checked again when the destination opens
      if (!check.ok) { pending.current = null; return null; }
      return check.handoff;
    },
    consume() { pending.current = null; },
  }), []);
  return <HandoffCtx.Provider value={handoffs}><Ctx.Provider value={value}>{children}</Ctx.Provider></HandoffCtx.Provider>;
}

interface HandoffApi {
  /** Checks the handoff against the current workspace and date and, if valid, keeps it for the next screen to open. */
  start(p: PendingHandoff): HandoffCheck;
  /** The pending handoff of this kind, checked again now; null if there is none or it is no longer valid. */
  peek(kind: Handoff['kind']): Handoff | null;
  /** Drops the pending handoff (used once, cancelled, or navigation failed). */
  consume(): void;
}
const HandoffCtx = createContext<HandoffApi | null>(null);

/** For Ask: start a handoff and clear one left over (e.g. after a cancelled navigation). */
export function useHandoffs(): HandoffApi | null {
  return useContext(HandoffCtx);
}

/**
 * For a destination screen: the pending handoff of this kind, taken once when the screen opens (read during the first
 * render so the form starts with it, then dropped). Screens opened any other way get null and behave as before.
 */
export function useHandoffOnce<K extends Handoff['kind']>(kind: K): Extract<Handoff, { kind: K }> | null {
  const api = useContext(HandoffCtx);
  const [h] = useState(() => (api?.peek(kind) ?? null) as Extract<Handoff, { kind: K }> | null);
  useEffect(() => { if (h) api?.consume(); }, []); // once, when the screen opens
  return h;
}

export function useAskHistory(): AskHistory {
  const v = useContext(Ctx);
  if (!v) throw new Error('AskProvider missing');
  return v;
}

/** A stable key per open workspace (so a different store never inherits the previous one's history). */
const keys = new WeakMap<object, number>();
let lastKey = 0;
export function workspaceKey(store: object): string {
  let k = keys.get(store);
  if (k === undefined) { k = ++lastKey; keys.set(store, k); }
  return `ws${k}`;
}
