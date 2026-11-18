import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { answer, ask, NOT_VERIFIED, SUPPORTED_EXAMPLES, type AskContext, type Query, type Response } from '@clarity/ask';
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
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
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
