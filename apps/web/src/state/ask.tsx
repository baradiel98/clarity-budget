import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { answer, ask, NOT_VERIFIED, SUPPORTED_EXAMPLES, type AskContext, type Query, type Response } from '@clarity/ask';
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
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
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
