import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { answer, ask, checkHandoff, NOT_VERIFIED, SUPPORTED_EXAMPLES, type AskContext, type Handoff, type HandoffCheck, type PendingHandoff, type Query, type Response } from '@clarity/ask';
import { useInsightStates } from './insights';
import { useData, useSession, useStore, useWorkspaceRevision } from './session';

/**
 * Phase 7C: Ask Clarity's session history on mobile (approved decision: session-only, as on the web).
 *  - Held in React state only: never written to AsyncStorage, SecureStore, SQLite, a file, a backup or a log.
 *  - `AskSession` sits inside the unlocked app and keys the history to the open workspace: locking (manually or after
 *    the app was in the background), exiting demo mode and restoring a backup (a new store) all start an empty history;
 *    restarting the app starts empty because nothing is stored.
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

function AskProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<AskEntry[]>([]);
  const next = useRef(1);
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const revision = useWorkspaceRevision();
  const { records } = useInsightStates();
  const submit = useCallback((source: AskSource, againOf?: number): AskEntry => {
    const ctx: AskContext = { data, today, now: Date.now(), revision, demo };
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
  }, [data, today, revision, demo, records]);
  const clear = useCallback(() => setEntries([]), []);
  const value = useMemo(() => ({ entries, submit, clear }), [entries, submit, clear]);

  // Phase 7D: at most one pending handoff, for one navigation, inside this workspace's AskSession (so a lock, demo exit,
  // restore or app restart drops it with the provider). Never in AsyncStorage, SecureStore, SQLite, a route param or a log.
  const pending = useRef<PendingHandoff | null>(null);
  const live = useRef({ data, today, revision });
  live.current = { data, today, revision };
  useEffect(() => { pending.current = null; }, [revision, today]); // a changed workspace or date invalidates it
  const handoffs = useMemo<HandoffApi>(() => ({
    start(p) {
      const check = checkHandoff(p, live.current);
      pending.current = check.ok ? p : null;
      return check;
    },
    peek(kind) {
      const p = pending.current;
      if (!p || p.handoff.kind !== kind) return null;
      const check = checkHandoff(p, live.current); // checked again when the destination opens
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

/** A stable key per open workspace (a different store — restore, demo — never inherits the previous one's history). */
const keys = new WeakMap<object, number>();
let lastKey = 0;
export function workspaceKey(store: object): string {
  let k = keys.get(store);
  if (k === undefined) { k = ++lastKey; keys.set(store, k); }
  return `ws${k}`;
}

/** Mounted inside the unlocked app only, so a lock unmounts it; keyed to the store, so a replaced workspace starts empty. */
export function AskSession({ children }: { children: ReactNode }) {
  const { store } = useStore();
  return <AskProvider key={workspaceKey(store)}>{children}</AskProvider>;
}

export function useAskHistory(): AskHistory {
  const v = useContext(Ctx);
  if (!v) throw new Error('AskSession missing');
  return v;
}
