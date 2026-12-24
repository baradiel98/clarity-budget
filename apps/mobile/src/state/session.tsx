import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AppState, View, type AppStateStatus } from 'react-native';
import * as ExpoCrypto from 'expo-crypto';
import { buildDemoWorkspace, CommandError, localizeWorkspace, markFreshOps, MemoryAdapter, StaleDataError, storedWipeExpectation, WorkspaceChangedError, WorkspaceStore, type Ctx, type Op, type WipeExpectation } from '@clarity/data';
import { localISODate, TABLES, type ISODate, type WorkspaceData, tr } from '@clarity/shared';
import { biometricSupport, disableBiometric, enableBiometric, isBiometricEnabled, readBiometricKey, type BiometricSupport } from '../platform/biometrics';
import { provider } from '../platform/crypto';
import { removeAllCopies, removeSharedFiles } from '../platform/sharedFiles';
import { SQLiteAdapter } from '../platform/sqliteAdapter';
import { userActivity, idleExpired, idleRemainingMs } from './activity';
import { captureStore } from './capture';

/** Phase 9K: `locked` remembers which workspace the lock screen shows, so its erase only ever deletes that one. */
type Phase = { kind: 'loading' } | { kind: 'welcome' } | { kind: 'locked'; workspace: WipeExpectation } | { kind: 'ready'; store: WorkspaceStore; demo: boolean };

export interface Session {
  phase: Phase;
  today: ISODate;
  appActive: boolean;
  /** Phase 9F: a lock is waiting for a save in progress; the workspace stays covered until it finishes. */
  locking: boolean;
  pendingRecoveryKey: string | null;
  clearPendingRecoveryKey(): void;
  introActive: boolean;
  finishIntro(): void;
  biometric: BiometricSupport & { enabled: boolean };
  /** Phase 13A: false when turning off did not work: the phone kept the key, so it is still on. */
  setBiometric(on: boolean): Promise<boolean>;
  createVault(passphrase: string, withRecoveryKey: boolean): Promise<void>;
  unlock(how: { passphrase: string } | { recoveryKey: string }): Promise<void>;
  unlockWithBiometric(): Promise<'ok' | 'cancelled' | 'unavailable'>;
  /** Throws only when nothing was restored. Phase 13A: false = restored, but the phone kept the old biometric key. */
  restore(fileText: string, secret: { passphrase: string } | { recoveryKey: string }): Promise<boolean>;
  startDemo(): Promise<void>;
  exitDemo(): void;
  lock(): void;
  /** Phase 9K: 'changed' = refused, nothing erased: the data on this device was changed elsewhere (screen refreshed). */
  /**
   * 'incomplete': the data and its keys are gone, but a temporary copy or the emptied database file could not be removed.
   * 'key_left' (Phase 13A): the data is gone, but the phone did not remove the key saved for biometric unlock.
   * 'failed': nothing was deleted.
   */
  wipe(): Promise<'deleted' | 'changed' | 'incomplete' | 'key_left' | 'failed'>;
}

const SessionCtx = createContext<Session | null>(null);

/** Max time in the background before locking, regardless of the auto-lock setting. */
export const MAX_BACKGROUND_MS = 5 * 60_000;

/** Pure lock decision so it can be unit-tested. */
export function shouldLockOnResume(backgroundedAt: number | null, now: number, autoLockMinutes: number): boolean {
  if (backgroundedAt === null) return false;
  return now - backgroundedAt >= Math.min(autoLockMinutes * 60_000, MAX_BACKGROUND_MS);
}
const adapter = new SQLiteAdapter();
/** Phase 51: the sample data can be opened from the unlock page, so real data may lie behind it: nothing in it may touch that. */
const NOT_IN_SAMPLE = () => tr('Not available in the sample data. Exit the demo first.', 'No disponible en los datos de ejemplo. Primero sal del ejemplo.');
const onInput = () => !userActivity.mark();

export function SessionProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [today, setToday] = useState(() => localISODate(new Date()));
  const [appActive, setAppActive] = useState(true);
  const [locking, setLocking] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(null);
  const [introActive, setIntroActive] = useState(false);
  const [bio, setBio] = useState<BiometricSupport & { enabled: boolean }>({ available: false, label: 'biometrics', enabled: false });
  const backgroundedAt = useRef<number | null>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  /** Phase 9I: the store whose save-safe lock is already being waited for (one lock per store). */
  const pendingLock = useRef<WorkspaceStore | null>(null);

  useEffect(() => {
    void (async () => {
      let unread = false; // the database could not be read: that is not "no data here"
      const [workspace, support, enabled] = await Promise.all([
        storedWipeExpectation(adapter).catch(() => { unread = true; return null; }),
        biometricSupport().catch(() => ({ available: false, label: 'biometrics' })),
        isBiometricEnabled().catch(() => false),
      ]);
      setBio({ ...support, enabled: enabled && support.available });
      // Phase 12B: no data here (deleted, or never made): no copy of it may stay either, whatever its age
      if (!workspace) removeAllCopies();
      // Phase 13A: nor may the key saved for biometric unlock (a removal the phone refused is tried again)
      if (!workspace && !unread) void disableBiometric({ discard: true });
      setPhase(workspace ? { kind: 'locked', workspace } : { kind: 'welcome' });
    })();
  }, []);

  // Leaving the sample data: the unlock page if there is data on this phone, otherwise the starter page.
  const exitDemo = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'ready' || !p.demo) return;
    captureStore.clear();
    void p.store.lockWhenSettled(); // sample data in memory only; never cleared mid-write
    setPhase({ kind: 'loading' });
    void storedWipeExpectation(adapter).catch(() => null).then((w) => setPhase(w ? { kind: 'locked', workspace: w } : { kind: 'welcome' }));
  }, []);

  // Phase 9F: the one lock used by the manual lock, the idle lock and the return-from-background lock. Nothing being
  // saved: locks at once, in the same update as before. A save running: no new change can start from this moment, the
  // workspace is covered, and the key is cleared (and the lock screen shown) as soon as that save finishes or fails.
  const lock = useCallback(() => {
    const p = phaseRef.current;
    if (p.kind !== 'ready') return;
    if (p.demo) return exitDemo();
    captureStore.clear(); // drafts may describe spending: never keep them past a lock
    const store = p.store;
    const { vaultId, generation } = store.workspaceRef; // the workspace the lock screen will stand for
    const show = () => setPhase((cur) => (cur.kind === 'ready' && cur.store === store ? { kind: 'locked', workspace: { vaultId, generation } } : cur));
    if (pendingLock.current === store) return; // already waiting: one lock per save
    pendingLock.current = store;
    const settled = store.lockWhenSettled();
    if (store.isLocked) {
      pendingLock.current = null;
      return show();
    }
    setLocking(true);
    void settled.then(() => {
      pendingLock.current = null;
      setLocking(false);
      show();
    });
  }, [exitDemo]);

  // Phase 9I: a store that finds its storage changed underneath it (a refused write) locks itself save-safely; show it.
  // (One app process on a phone, so this is not expected to happen; it keeps the screen in step if it ever does.)
  useEffect(() => {
    if (phase.kind !== 'ready' || phase.demo) return;
    return phase.store.onWorkspaceEvent((e) => {
      if (e.type === 'invalidated') lock();
    });
  }, [phase, lock]);

  // Lock after leaving the app for longer than the grace period; hide content in the app switcher.
  // Phase 11D: at start, on return and each minute, locked or not, also remove shared copies older than an hour.
  useEffect(() => {
    removeSharedFiles();
    const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      setAppActive(s === 'active');
      const p = phaseRef.current;
      if (s === 'background') backgroundedAt.current = Date.now();
      if (s === 'active') {
        removeSharedFiles();
        setToday(localISODate(new Date()));
        const now = Date.now();
        const minutes = p.kind === 'ready' ? p.store.data.settings.autoLockMinutes : 0;
        // Phase 9E: returning is not input; time away counts as idle, so the foreground timeout is checked here too
        // (in the same update that removes the app-switcher cover, so nothing is shown before the lock)
        if (p.kind === 'ready' && !p.demo && (shouldLockOnResume(backgroundedAt.current, now, minutes) || idleExpired(userActivity.lastAt, now, minutes))) lock();
        backgroundedAt.current = null;
      }
    });
    const tick = setInterval(() => {
      setToday(localISODate(new Date()));
      removeSharedFiles();
    }, 60_000);
    return () => {
      sub.remove();
      clearInterval(tick);
    };
  }, [lock]);

  // Phase 9E (audit M4): lock after the Auto-lock time with no touch or typing while the app stays open. Off in the
  // demo (sample data, like the web and the background lock). One timer per unlocked session and foreground spell.
  const idleStore = phase.kind === 'ready' && !phase.demo ? phase.store : null;
  useEffect(() => {
    if (idleStore) userActivity.reset(); // the unlock itself starts the idle period; earlier input never counts
  }, [idleStore]);
  useEffect(() => {
    if (!idleStore || !appActive) return; // background: the resume check above decides
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const minutes = () => idleStore.data.settings.autoLockMinutes;
    const expire = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      lock(); // save-safe (Phase 9F): waits for a save already under way
    };
    const arm = () => {
      clearTimeout(timer);
      if (done) return;
      const left = idleRemainingMs(userActivity.lastAt, Date.now(), minutes());
      if (left <= 0) return expire();
      timer = setTimeout(arm, left); // on firing, re-checks: input since then pushes it back
    };
    // input after the timeout (e.g. timers held back while the phone slept) locks instead of keeping the app open
    userActivity.setGuard((now) => {
      if (!done && idleRemainingMs(userActivity.lastAt, now, minutes()) <= 0) expire();
      return done;
    });
    let armedFor = minutes();
    const unsubscribe = idleStore.subscribe(() => {
      if (idleStore.isLocked || minutes() === armedFor) return;
      armedFor = minutes(); // the Auto-lock time changed while open: re-time from the last input
      arm();
    });
    arm();
    return () => {
      done = true;
      clearTimeout(timer);
      unsubscribe();
      userActivity.setGuard(null);
    };
  }, [idleStore, appActive, lock]);

  const ready = (store: WorkspaceStore) => setPhase({ kind: 'ready', store, demo: false });

  const session = useMemo<Session>(
    () => ({
      phase,
      today,
      appActive,
      locking,
      pendingRecoveryKey,
      clearPendingRecoveryKey: () => setPendingRecoveryKey(null),
      introActive,
      finishIntro: () => setIntroActive(false),
      biometric: bio,
      async setBiometric(on) {
        if (phase.kind === 'ready' && phase.demo) throw new Error(NOT_IN_SAMPLE()); // its key would replace the real one
        if (on) {
          if (phase.kind !== 'ready') return false;
          await enableBiometric(phase.store.exportMasterKey());
        } else if ((await disableBiometric()) === false) return false;
        setBio((b) => ({ ...b, enabled: on }));
        return true;
      },
      async createVault(passphrase, withRecoveryKey) {
        const { store, recoveryKey } = await WorkspaceStore.create(adapter, provider, passphrase, { withRecoveryKey, now: Date.now() });
        setPendingRecoveryKey(recoveryKey);
        setIntroActive(true);
        ready(store);
      },
      async unlock(how) {
        ready(await WorkspaceStore.unlock(adapter, provider, how));
      },
      async unlockWithBiometric() {
        const r = await readBiometricKey();
        if (!r.ok) {
          if (r.reason === 'unavailable') setBio((b) => ({ ...b, enabled: false }));
          return r.reason;
        }
        try {
          ready(await WorkspaceStore.unlock(adapter, provider, { masterKey: r.masterKey }));
          return 'ok';
        } catch {
          // Stored key no longer matches this data (e.g. after a restore): fall back to the passphrase.
          await disableBiometric({ discard: true });
          setBio((b) => ({ ...b, enabled: false }));
          return 'unavailable';
        }
      },
      async restore(text, secret) {
        if (phaseRef.current.kind === 'ready' && phaseRef.current.demo) throw new Error(NOT_IN_SAMPLE());
        const store = await WorkspaceStore.restoreBackup(adapter, provider, text, secret);
        // Phase 12B: copies exported from the data that was replaced go at once; any that can't is tried again at each check
        removeAllCopies();
        // The restored data has a different key; any stored biometric key is now stale.
        const keyGone = (await disableBiometric({ discard: true })) !== false;
        setBio((b) => ({ ...b, enabled: false }));
        ready(store);
        return keyGone;
      },
      async startDemo() {
        const now = Date.now();
        const mem = new MemoryAdapter('demo');
        const pass = Array.from(ExpoCrypto.getRandomBytes(16), (b) => b.toString(16)).join('');
        // Demo data stays in memory; a fast KDF is fine because nothing is stored.
        const { store } = await WorkspaceStore.create(mem, provider, pass, { withRecoveryKey: false, now });
        const demo = buildDemoWorkspace(localISODate(new Date()), now);
        const ops: Op[] = [];
        for (const t of TABLES) {
          if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: demo.settings });
          else for (const v of demo[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
        }
        await store.apply(ops);
        setPhase({ kind: 'ready', store, demo: true });
      },
      exitDemo,
      lock,
      async wipe() {
        if (phaseRef.current.kind === 'ready' && phaseRef.current.demo) throw new Error(NOT_IN_SAMPLE());
        let fileLeft = false;
        // Phase 9K: only the workspace this session holds, or the one its lock screen shows; never "whatever is there"
        try {
          if (phase.kind === 'ready') await phase.store.wipe();
          else if (phase.kind === 'locked') await adapter.wipeIf(phase.workspace);
          else return 'changed';
        } catch (e) {
          if (!(e instanceof WorkspaceChangedError)) {
            // Phase 12B: the keys and rows go first, in one step; only removing the emptied file can fail after that
            const left = await storedWipeExpectation(adapter).then((w) => !!w, () => true);
            if (left) return 'failed';
            if (phase.kind === 'ready') void phase.store.lockWhenSettled(); // clears the key, as a complete deletion does
            fileLeft = true;
          } else {
            const w = await storedWipeExpectation(adapter).catch(() => null); // show what is on the device now
            setPhase(w ? { kind: 'locked', workspace: w } : { kind: 'welcome' });
            return 'changed';
          }
        }
        const copiesGone = removeAllCopies(); // exported copies are the person's data too
        const keyGone = (await disableBiometric({ discard: true })) !== false;
        setBio((b) => ({ ...b, enabled: false }));
        setPhase({ kind: 'welcome' });
        return !keyGone ? 'key_left' : copiesGone && !fileLeft ? 'deleted' : 'incomplete';
      },
    }),
    [phase, today, appActive, locking, pendingRecoveryKey, introActive, bio, lock, exitDemo],
  );
  return (
    <SessionCtx.Provider value={session}>
      {/* Phase 9E: every touch passes through here first (capture phase) and counts as input; this never takes the
          touch, unless the session has already timed out, when the touch is held back and the app locks */}
      <View style={{ flex: 1 }} testID="activity-root" onStartShouldSetResponderCapture={onInput} onMoveShouldSetResponderCapture={onInput}>
        {children}
      </View>
    </SessionCtx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('No session');
  return s;
}

export function useStore(): { store: WorkspaceStore; demo: boolean } {
  const { phase } = useSession();
  if (phase.kind !== 'ready') throw new Error('Workspace is locked');
  return { store: phase.store, demo: phase.demo };
}

/**
 * Phase 7C: the workspace revision only (an opaque string, or null), updated whenever the data changes. For Ask Clarity's
 * out-of-date check: it gives the caller no access to the store, its data-changing methods or any key material.
 */
export function useWorkspaceRevision(): string | null {
  const { store } = useStore();
  const subscribe = useCallback((cb: () => void) => store.subscribe(cb), [store]);
  return useSyncExternalStore(subscribe, () => store.currentRevision);
}

export function useData(): WorkspaceData {
  const { store } = useStore();
  return useSyncExternalStore((cb) => store.subscribe(cb), () => localizeWorkspace(store.data));
}

export type RunResult = { ok: true } | { ok: false; errors: { field: string; message: string }[] };

export function useRun() {
  const { store } = useStore();
  const { today } = useSession();
  return useCallback(
    async (fn: (ctx: Ctx) => Op[] | { ops: Op[] }, opts: { undoLabel?: string } = {}): Promise<RunResult> => {
      try {
        // Phase 12B: worked out when its turn to save comes, from the data as it is then (WorkspaceStore.apply)
        await store.apply(() => {
          const r = fn(store.ctx(Date.now(), today));
          const ops = Array.isArray(r) ? r : r.ops;
          markFreshOps(ops);
          return ops;
        }, opts);
        return { ok: true };
      } catch (e) {
        if (e instanceof CommandError) return { ok: false, errors: e.issues };
        // Phase 4A.5.14: another tab/window changed the data first; nothing was saved and the latest data is now shown
        if (e instanceof StaleDataError) return { ok: false, errors: [{ field: 'stale', message: e.message }] };
        return { ok: false, errors: [{ field: 'form', message: e instanceof Error ? e.message : tr('Something went wrong.', 'Algo salió mal.') }] };
      }
    },
    [store, today],
  );
}
