import { addressToStart } from '../lib/router';
import { setSaving } from '../lib/unsaved';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { buildDemoWorkspace, CommandError, localizeWorkspace, MemoryAdapter, StaleDataError, storedWipeExpectation, WorkspaceChangedError, WorkspaceStore, type Ctx, type Op, type WipeExpectation, type WorkspaceRef } from '@clarity/data';
import { localISODate, TABLES, type ISODate, type WorkspaceData, tr } from '@clarity/shared';
import { hasRecoveryKey, WrongSecretError } from '@clarity/security';
import type { DexieAdapter } from '../platform/dexieAdapter';
import { provider } from '../platform/crypto';
import { requestPersistence } from '../platform/persistence';
import { captureStore } from './capture';
import { markFreshOps } from './fresh';
import { forgetDevice, rememberDevice, suspendTrust, trustInfo, unlockWithDevice, type TrustDays, type TrustInfo } from '../platform/deviceTrust';
import { forgetPasskey, passkeyInfo, setUpPasskey, unlockWithPasskey, type PasskeyInfo } from '../platform/passkey';

type Phase =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'welcome' }
  /** Phase 9K: `workspace` is the one this lock screen stands for; its erase deletes only that workspace. */
  | { kind: 'locked'; reason?: LockReason; workspace: WipeExpectation }
  | { kind: 'ready'; store: WorkspaceStore; demo: boolean };

/** Why the lock screen is showing (shapes its message). */
export type LockReason = 'manual' | 'idle' | 'expired' | 'suspended' | 'forgotten' | 'elsewhere' | 'erase-refused';

/** Test mode: dev server and the separate test site only (compiled out of production). */
export const TEST_MODE: boolean = __CLARITY_TEST_MODE__;
const TEST_DB = 'clarity-test';
/** Phase 48: Settings turns these off in the sample data; refused here too, because real data may lie behind it. */
const NOT_IN_SAMPLE = () => tr('Not available in the sample data. Exit the demo first.', 'No disponible en los datos de ejemplo. Primero sal del ejemplo.');
/** Protects only the sample data in the separate test database; never used for real data. */
export const TEST_PASSPHRASE = 'clarity sample data';

interface Session {
  phase: Phase;
  /** Phase 9G: a lock is waiting for a save or key operation in progress; the workspace is not shown meanwhile. */
  locking: boolean;
  /** Phase 11B: another tab saved something this tab is not showing yet, because a form here is still open. */
  behind: boolean;
  /** Phase 11B: show it now. Bumps `shown`, which closes every form filled in from the older data. */
  showLatest(): Promise<void>;
  shown: number;
  /** Phase 9I: shown on the welcome screen after the workspace was deleted or replaced in another tab. */
  notice: string | null;
  /** "Remember this device" status for this browser (no key material). */
  trust: TrustInfo | null;
  /** Phase 13A: false when the browser refused, so it is still remembered. */
  forgetDevice(): Promise<boolean>;
  /** Passkey unlock for the data on this device (no key material). */
  passkey: PasskeyInfo | null;
  /** While unlocked: create a passkey and use it to protect a copy of the key. Throws PasskeyError. */
  setUpPasskey(): Promise<void>;
  /** From the lock screen: unlock with the passkey. Throws PasskeyError. */
  unlockWithPasskey(): Promise<void>;
  /** Phase 13A: false when the browser refused, so it is still on. */
  turnOffPasskey(): Promise<boolean>;
  /** Test mode only: delete the sample data and start again. */
  resetTestData(): Promise<void>;
  today: ISODate;
  /** Recovery key created during setup, shown once by onboarding, then cleared from memory. */
  pendingRecoveryKey: string | null;
  clearPendingRecoveryKey(): void;
  /** True from vault creation until the user leaves the first overview. */
  introActive: boolean;
  finishIntro(): void;
  createVault(passphrase: string, withRecoveryKey: boolean): Promise<string | null>;
  /** `remember`: keep this browser unlocked for that many days (null = don't remember, and forget any earlier choice). */
  unlock(how: { passphrase: string } | { recoveryKey: string }, remember?: TrustDays | null): Promise<void>;
  /** Whether a recovery key was set up for the data on this device. Reads only which key slots exist (no secrets). */
  recoveryKeyAvailable(): Promise<boolean>;
  /** Throws only when nothing was restored. Phase 13A: false = restored, but an old saved unlock may be left (UNLOCK_LEFT_AFTER_RESTORE). */
  restore(fileText: string, secret: { passphrase: string } | { recoveryKey: string }): Promise<boolean>;
  startDemo(): Promise<void>;
  exitDemo(): void;
  /** Phase 62: the sample was opened again by a reload, so what was changed in it is gone. */
  sampleAgain: boolean;
  lock(reason?: 'manual' | 'idle' | 'elsewhere'): void;
  /** Phase 9K: 'changed' = refused, nothing erased: the data on this device was changed in another tab (screen refreshed). */
  /** Phase 13A: 'incomplete' = the data is gone, but a saved unlock may be left (the welcome screen says so). */
  wipe(): Promise<'deleted' | 'incomplete' | 'changed'>;
}

const SessionCtx = createContext<Session | null>(null);
let adapterInstance: DexieAdapter | null = null;
/** Created on first use (not at import time), so a storage failure is reported instead of stopping the app from loading. */
async function getAdapter(): Promise<DexieAdapter> {
  if (!adapterInstance) {
    const { DexieAdapter: Impl } = await import('../platform/dexieAdapter');
    adapterInstance = TEST_MODE ? new Impl(TEST_DB) : new Impl();
  }
  return adapterInstance;
}

/** Phase 9I: shown when this tab's workspace was deleted or replaced in another tab and none is left to unlock. */
export const DELETED_ELSEWHERE = () => tr('Clarity was deleted or replaced in another tab or window, so this tab was closed.', 'Clarity se eliminó o reemplazó en otra pestaña o ventana, así que esta pestaña se cerró.');
/** Phase 9K: an erase was refused because the data it was meant for had already been deleted in another tab. */
export const ERASE_ALREADY_DELETED = () => tr('Nothing was erased here: the data on this device had already been deleted in another tab or window.', 'No se borró nada aquí: los datos de este dispositivo ya se habían eliminado en otra pestaña o ventana.');

/** Phase 13A: the browser refused to remove "Remember this device" or the passkey's copy of the key. */
export const UNLOCK_LEFT_AFTER_DELETE = () => tr('Your data was deleted from this browser, but Clarity could not confirm that a saved unlock (Remember this device or passkey) was removed. There is no data here for it to open. Clarity will try to remove it again each time it opens.', 'Tus datos se eliminaron de este navegador, pero Clarity no pudo confirmar que se haya quitado un desbloqueo guardado (Recordar este dispositivo o llave de acceso). Aquí no hay datos que pueda abrir. Clarity intentará quitarlo de nuevo cada vez que se abra.');
export const UNLOCK_LEFT_AFTER_RESTORE = () => tr('Your backup was restored. Clarity could not confirm that an earlier saved unlock (Remember this device or passkey) was removed. Check Settings → Security.', 'Se restauró tu copia de seguridad. Clarity no pudo confirmar que se haya quitado un desbloqueo guardado anterior (Recordar este dispositivo o llave de acceso). Revisa Ajustes → Seguridad.');
export const UNLOCK_NOT_REMOVED = () => tr('This browser did not allow the change, so it is still on. Try again.', 'Este navegador no permitió el cambio, así que sigue activado. Inténtalo de nuevo.');

/**
 * Phase 9I: best-effort messages between tabs of this browser about key-slot changes, restore and Delete data. They only
 * name the workspace (vault id, generation, a non-secret fingerprint of the key slots); never keys, secrets or data.
 * The storage checks are what protect the data; a message only lets another tab leave the screen sooner.
 */
type WorkspaceMessage = { v: 1; kind: 'key-slots' | 'replaced' | 'deleted' | 'saved' } & WorkspaceRef; // 'saved': Phase 11B, ignored by older versions
const CHANNEL = `clarity-workspace:${TEST_MODE ? TEST_DB : 'clarity'}`;
function openChannel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null;
  }
}
function isWorkspaceMessage(m: unknown): m is WorkspaceMessage {
  const x = m as Partial<WorkspaceMessage> | null;
  return !!x && x.v === 1 && (x.kind === 'key-slots' || x.kind === 'replaced' || x.kind === 'deleted' || x.kind === 'saved') && typeof x.vaultId === 'string' && typeof x.generation === 'string' && typeof x.slots === 'string';
}
/** Does a message describe the workspace (and, for key slots, the exact slots) this store holds? */
function messageMatches(m: WorkspaceMessage, ref: WorkspaceRef): boolean {
  return m.vaultId === ref.vaultId && m.generation === ref.generation && (m.kind !== 'key-slots' || m.slots === ref.slots);
}
/** The workspace stored right now (before a restore or delete), as a reference for the message to other tabs. */
async function storedRef(adapter: DexieAdapter): Promise<WorkspaceRef | null> {
  try {
    const meta = await adapter.loadVaultMeta();
    const generation = await adapter.loadGeneration();
    return meta && generation ? { vaultId: meta.vaultId, generation, slots: '' } : null;
  } catch {
    return null;
  }
}

/**
 * Phase 11B: is something on screen that was filled in from the data this tab holds? A dialog, a page that says so
 * (`data-draft`), or a field being typed in. Its save must be judged against that data, so the data stays until it is done.
 */
function workInProgress(): boolean {
  return !!document.querySelector('[role="dialog"], [data-draft]') || !!document.activeElement?.matches('input, textarea, select');
}
/** Phase 11B: how often a visible tab looks for another tab's changes itself (messages and focus are the fast paths). */
const RECHECK_MS = 15_000;
const RECHECK_BEHIND_MS = 500;

/** Tells the startup safety net (public/boot.js) that the app started. */
function markReady() {
  (window as unknown as { __clarityReady?: boolean }).__clarityReady = true;
}

function useToday(): ISODate {
  const [today, setToday] = useState(() => localISODate(new Date()));
  useEffect(() => {
    const tick = () => setToday(localISODate(new Date()));
    const id = setInterval(tick, 30_000);
    window.addEventListener('focus', tick);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', tick);
    };
  }, []);
  return today;
}

/**
 * Phase 62 (review M7): that the sample is open is kept for this tab only, so that a reload shows it again instead of the
 * start under another page's address. Nothing in it is kept: the sample is made new each time.
 */
const SAMPLE_OPEN = 'clarity-sample';
/** Not when the site's own address was opened afresh in the same tab: that asks for the start page. */
const openedAfresh = () => window.location.pathname === '/' && (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'navigate' && !(document as { wasDiscarded?: boolean }).wasDiscarded;
const sampleOpen = () => { try { return sessionStorage.getItem(SAMPLE_OPEN) === '1'; } catch { return false; } };
const markSample = (on: boolean) => { try { if (on) sessionStorage.setItem(SAMPLE_OPEN, '1'); else sessionStorage.removeItem(SAMPLE_OPEN); } catch { /* without it, a reload ends the sample */ } };
async function sampleStore(): Promise<WorkspaceStore> {
  const now = Date.now();
  const pass = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16)).join('');
  const { store } = await WorkspaceStore.create(new MemoryAdapter('demo'), provider, pass, { withRecoveryKey: false, now });
  await store.apply(sampleOps(now));
  return store;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState<string | null>(null);
  const [introActive, setIntroActive] = useState(false);
  const [trust, setTrust] = useState<TrustInfo | null>(null);
  const [passkey, setPasskey] = useState<PasskeyInfo | null>(null);
  /**
   * Phase 9M (audit M1): the store whose save-safe lock is being waited for. The waiting cover is shown only while that
   * store is still the current workspace, so a lock of a store that has since been replaced (e.g. by this tab's own
   * restore) can never cover the new workspace.
   */
  const [lockingFor, setLockingFor] = useState<WorkspaceStore | null>(null);
  const locking = phase.kind === 'ready' && lockingFor === phase.store;
  const [notice, setNotice] = useState<string | null>(null);
  const [sampleAgain, setSampleAgain] = useState(false);
  const [behind, setBehind] = useState(false);
  const [shown, setShown] = useState(0);
  const today = useToday();
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  /** Phase 9I: the store whose save-safe lock this session is already waiting for (one lock per store). */
  const pendingLock = useRef(new Set<WorkspaceStore>());
  const channel = useRef<BroadcastChannel | null>(null);
  const post = useCallback((kind: WorkspaceMessage['kind'], ref: WorkspaceRef | null) => {
    if (!ref) return;
    try {
      channel.current?.postMessage({ v: 1, kind, ...ref } satisfies WorkspaceMessage);
    } catch {
      /* best effort only */
    }
  }, []);

  useEffect(() => {
    // Opening browser storage can hang or fail (private browsing, in-app browsers, blocked site data).
    // Never leave a blank screen: report it after a few seconds.
    let done = false;
    const timer = setTimeout(() => {
      if (!done) setPhase({ kind: 'error', message: tr('This browser did not allow Clarity to open its storage. This happens in some private-browsing modes, in browsers inside other apps, or when site data is blocked.', 'Este navegador no permitió que Clarity abriera su almacenamiento. Esto pasa en algunos modos de navegación privada, en navegadores dentro de otras apps o cuando los datos de sitios están bloqueados.') });
    }, 8000);
    startup()
      .then((next) => {
        done = true;
        clearTimeout(timer);
        markReady();
        setPhase(next);
      })
      .catch((err: unknown) => {
        done = true;
        clearTimeout(timer);
        setPhase({ kind: 'error', message: tr(`Clarity could not open its storage in this browser (${err instanceof Error ? err.name : 'error'}). Try a normal (non-private) window in Chrome, Safari, Edge or Firefox.`, `Clarity no pudo abrir su almacenamiento en este navegador (${err instanceof Error ? err.name : 'error'}). Prueba una ventana normal (no privada) de Chrome, Safari, Edge o Firefox.`) });
      });
    return () => clearTimeout(timer);
  }, []);

  /**
   * Opening Clarity: remembered device → straight in; otherwise the lock screen (with the reason).
   * In test mode the sample-data vault opens with its known test passphrase.
   */
  const startup = useCallback(async (): Promise<Phase> => {
    // Phase 62 (review M7): a reload while looking at the sample opens the sample again, at the same page, and says so
    if (!TEST_MODE && sampleOpen() && openedAfresh()) markSample(false);
    if (!TEST_MODE && sampleOpen()) {
      setSampleAgain(true);
      return { kind: 'ready', store: await sampleStore(), demo: true };
    }
    const adapter = await getAdapter();
    const meta = await adapter.loadVaultMeta();
    if (!meta) {
      // Phase 13A: no data here, so no saved unlock may stay either (a removal that failed is tried again)
      void forgetDevice();
      void forgetPasskey();
    }
    if (!meta) return TEST_MODE ? { kind: 'ready', store: await seedSampleVault(adapter), demo: false } : { kind: 'welcome' };
    // Phase 9K: the workspace this lock screen stands for (a consistent vault id + generation pair)
    const workspace: WipeExpectation = (await storedWipeExpectation(adapter)) ?? { vaultId: meta.vaultId, generation: null };
    setPasskey(await passkeyInfo(meta.vaultId));
    const t = await unlockWithDevice(meta.vaultId);
    if (t.status === 'ok') {
      try {
        const store = await WorkspaceStore.unlock(adapter, provider, { masterKey: t.masterKey });
        setTrust(t.info);
        return { kind: 'ready', store, demo: false };
      } catch {
        t.masterKey.fill(0);
        await forgetDevice();
        return { kind: 'locked', reason: 'forgotten', workspace };
      }
    }
    if (TEST_MODE) {
      try {
        return { kind: 'ready', store: await WorkspaceStore.unlock(adapter, provider, { passphrase: TEST_PASSPHRASE }), demo: false };
      } catch {
        /* test data was replaced by a setup with your own passphrase */
      }
    }
    setTrust(t.status === 'suspended' ? t.info : null);
    return { kind: 'locked', workspace, ...(t.status === 'expired' ? { reason: 'expired' as const } : t.status === 'suspended' ? { reason: 'suspended' as const } : {}) };
  }, []);

  // Phase 9G: the one lock for the Lock button, the idle check (interval and tab visibility change) and leaving the demo.
  // Nothing being saved: locks at once, in the same update as before. A save or key operation running: nothing new can
  // start from this moment, the workspace is taken off the screen, and the key is cleared (and the lock screen shown) as
  // soon as that operation finishes or fails (`WorkspaceStore.lockWhenSettled`, Phase 9F).
  const lock = useCallback((reason: 'manual' | 'idle' | 'elsewhere' = 'manual') => {
    // Lock now; remembered access pauses until the passphrase is entered again.
    void suspendTrust().then(() => trustInfo()).then(setTrust);
    captureStore.clear(); // drafts may describe spending: never keep them past a lock
    const p = phaseRef.current;
    if (p.kind !== 'ready') return;
    const store = p.store;
    if (pendingLock.current.has(store)) return; // already waiting: one lock per operation
    const mine = (cur: Phase) => cur.kind === 'ready' && cur.store === store;
    // Phase 9M: this store is no longer the workspace on screen (replaced, e.g. by this tab's own restore): its lock
    // still completes (its key is cleared), but it must not cover, replace or explain anything about the current one
    const stillCurrent = () => mine(phaseRef.current);
    const done = () => setLockingFor((cur) => (cur === store ? null : cur));
    const { vaultId, generation } = store.workspaceRef; // Phase 9K: the workspace the lock screen will stand for
    const show = () => {
      if (!stillCurrent()) return done();
      // Phase 48: the sample data can be opened from the lock screen, so what follows it depends on what is on this device
      if (p.demo) {
        markSample(false);
        addressToStart();
        setPhase({ kind: 'loading' });
        return void startup().then(setPhase);
      }
      if (reason !== 'elsewhere') return setPhase((cur) => (mine(cur) ? { kind: 'locked', reason, workspace: { vaultId, generation } } : cur));
      // Phase 9I: changed elsewhere. If the other tab deleted the database, this tab's connection is closed for good:
      // start again with a new one, and show the lock screen only if a workspace is still there to unlock.
      if (adapterInstance?.closedByOtherTab) adapterInstance = null;
      void getAdapter()
        .then((a) => storedWipeExpectation(a))
        .catch(() => null)
        .then((now) => {
          if (!stillCurrent()) return done(); // replaced while checking: leave the current workspace alone
          if (!now) setNotice(DELETED_ELSEWHERE());
          setPhase((cur) => (mine(cur) ? (now ? { kind: 'locked', reason: 'elsewhere', workspace: now } : { kind: 'welcome' }) : cur));
        });
    };
    pendingLock.current.add(store);
    const settled = store.lockWhenSettled();
    if (store.isLocked) {
      pendingLock.current.delete(store);
      if (reason === 'elsewhere') setLockingFor(store); // off the screen until the next screen is chosen
      show();
      return;
    }
    setLockingFor(store);
    void settled.then(() => {
      pendingLock.current.delete(store);
      show();
    });
  }, [startup]);
  // the waiting screen ends when the next screen (lock screen or welcome) is set
  useEffect(() => {
    if (phase.kind !== 'ready') setLockingFor(null);
  }, [phase]);

  // Phase 9I: this tab's store found its workspace changed elsewhere (a refused write, a reload, a revalidation): lock and
  // explain. Its own key-slot changes are announced to other tabs.
  useEffect(() => {
    if (phase.kind !== 'ready' || phase.demo) return;
    return phase.store.onWorkspaceEvent((e) => {
      if (e.type === 'invalidated') lock('elsewhere');
      else if (e.type === 'saved') post('saved', phase.store.workspaceRef);
      else post('key-slots', e.before);
    });
  }, [phase, lock, post]);

  /**
   * Phase 11B: is this still the same workspace (Phase 9I: if not, the store locks itself), and is it the newest data? If
   * another tab saved, load it, or say so while a form is open. Storage decides; a message only makes the check sooner.
   */
  const recheck = useCallback(async (mayReplace: () => boolean = () => !workInProgress()) => {
    const p = phaseRef.current;
    if (p.kind !== 'ready' || p.demo || (await p.store.revalidate())) return;
    try {
      const r = await p.store.refreshIfChanged(mayReplace);
      if (phaseRef.current.kind === 'ready' && phaseRef.current.store === p.store) setBehind(r === 'held');
    } catch {
      /* locked meanwhile, or storage can't be read right now: checked again on the next message, focus or interval */
    }
  }, []);
  useEffect(() => {
    if (phase.kind !== 'ready' || phase.demo) return setBehind(false);
    const id = setInterval(() => { if (document.visibilityState !== 'hidden') void recheck(); }, behind ? RECHECK_BEHIND_MS : RECHECK_MS);
    return () => clearInterval(id);
  }, [phase, behind, recheck]);

  // Phase 9I: messages from other tabs (early warning only), and a fresh check whenever this tab is shown or resumed, so a
  // tab that was frozen or missed a message still finds out before showing anything for long.
  useEffect(() => {
    const ch = openChannel();
    channel.current = ch;
    if (ch) {
      ch.onmessage = (ev: MessageEvent) => {
        const p = phaseRef.current;
        if (!isWorkspaceMessage(ev.data) || p.kind !== 'ready' || p.demo) return;
        if (!messageMatches(ev.data, p.store.workspaceRef)) return;
        if (ev.data.kind === 'saved') void recheck();
        else lock('elsewhere');
      };
    }
    const onShown = () => { if (document.visibilityState !== 'hidden') void recheck(); };
    document.addEventListener('visibilitychange', onShown);
    document.addEventListener('resume', onShown);
    window.addEventListener('focus', onShown);
    window.addEventListener('pageshow', onShown);
    return () => {
      ch?.close();
      channel.current = null;
      document.removeEventListener('visibilitychange', onShown);
      document.removeEventListener('resume', onShown);
      window.removeEventListener('focus', onShown);
      window.removeEventListener('pageshow', onShown);
    };
  }, [lock, recheck]);

  // Auto-lock after inactivity, including while the tab is hidden.
  const lastActive = useRef(Date.now());
  useEffect(() => {
    if (phase.kind !== 'ready' || phase.demo) return;
    const mark = () => (lastActive.current = Date.now());
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    for (const e of events) window.addEventListener(e, mark, { passive: true });
    const check = () => {
      const minutes = phase.store.data.settings.autoLockMinutes;
      if (Date.now() - lastActive.current > minutes * 60_000) lock('idle');
    };
    const id = setInterval(check, 15_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      for (const e of events) window.removeEventListener(e, mark);
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [phase, lock]);

  // Phase 12B: a reload asks first while a change is still being written
  useEffect(() => {
    if (phase.kind !== 'ready' || phase.demo) return;
    const { store } = phase;
    setSaving(() => store.isSaving);
    return () => setSaving(() => false);
  }, [phase]);

  const session = useMemo<Session>(
    () => ({
      phase,
      locking,
      behind,
      shown,
      async showLatest() {
        setShown((n) => n + 1); // the open forms go first: none may be saved on top of data it was not filled in from
        await recheck(() => true);
      },
      notice,
      sampleAgain,
      trust,
      async forgetDevice() {
        const gone = await forgetDevice();
        setTrust(gone ? null : await trustInfo());
        return gone;
      },
      passkey,
      async setUpPasskey() {
        const p = phaseRef.current;
        if (p.kind !== 'ready' || p.demo) return;
        const mk = p.store.copyMasterKey();
        try {
          setPasskey(await setUpPasskey(mk, p.store.vaultId));
        } finally {
          mk.fill(0);
        }
      },
      async unlockWithPasskey() {
        const adapter = await getAdapter();
        const meta = await adapter.loadVaultMeta();
        if (!meta) throw new Error(tr('There is no data on this device to unlock.', 'No hay datos en este dispositivo para desbloquear.'));
        let mk: Uint8Array;
        try {
          mk = await unlockWithPasskey(meta.vaultId);
        } catch (e) {
          setPasskey(await passkeyInfo(meta.vaultId)); // a record removed as broken is shown as off
          throw e;
        }
        let store: WorkspaceStore;
        try {
          store = await WorkspaceStore.unlock(adapter, provider, { masterKey: mk });
        } catch {
          mk.fill(0);
          await forgetPasskey();
          setPasskey(null);
          throw new Error(tr('This passkey no longer opens Clarity on this browser, so it was turned off. Use your passphrase.', 'Esta llave de acceso ya no abre Clarity en este navegador, así que se desactivó. Usa tu frase de contraseña.'));
        }
        lastActive.current = Date.now();
        setNotice(null);
        void requestPersistence();
        setPhase({ kind: 'ready', store, demo: false });
      },
      async turnOffPasskey() {
        const gone = await forgetPasskey();
        if (gone) setPasskey(null);
        return gone;
      },
      async resetTestData() {
        if (!TEST_MODE) return;
        setPhase({ kind: 'loading' });
        const adapter = await getAdapter();
        // Phase 9G: waits for an operation in progress, then deletes and clears the key
        if (phase.kind === 'ready') await phase.store.wipe();
        else {
          const w = await storedWipeExpectation(adapter); // test mode only: reset whatever test data is there now
          if (w) await adapter.wipeIf(w);
        }
        await forgetDevice();
        setTrust(null);
        await forgetPasskey();
        setPasskey(null);
        setPhase({ kind: 'ready', store: await seedSampleVault(adapter), demo: false });
      },
      today,
      pendingRecoveryKey,
      clearPendingRecoveryKey: () => setPendingRecoveryKey(null),
      introActive,
      finishIntro: () => setIntroActive(false),
      async createVault(passphrase, withRecoveryKey) {
        const { store, recoveryKey } = await WorkspaceStore.create(await getAdapter(), provider, passphrase, { withRecoveryKey, now: Date.now() });
        setNotice(null);
        void requestPersistence();
        setPendingRecoveryKey(recoveryKey);
        setIntroActive(true);
        setPhase({ kind: 'ready', store, demo: false });
        return recoveryKey;
      },
      async unlock(how, remember = null) {
        const store = await WorkspaceStore.unlock(await getAdapter(), provider, how);
        if (remember) {
          const mk = store.copyMasterKey();
          try {
            setTrust(await rememberDevice(mk, store.vaultId, remember));
          } finally {
            mk.fill(0);
          }
        } else setTrust((await forgetDevice()) ? null : await trustInfo());
        lastActive.current = Date.now();
        setNotice(null);
        void requestPersistence();
        setPhase({ kind: 'ready', store, demo: false });
      },
      async recoveryKeyAvailable() {
        const meta = await (await getAdapter()).loadVaultMeta();
        return !!meta && hasRecoveryKey(meta);
      },
      async restore(text, secret) {
        if (phaseRef.current.kind === 'ready' && phaseRef.current.demo) throw new Error(NOT_IN_SAMPLE()); // Phase 48: never the data behind it
        const previous = phaseRef.current.kind === 'ready' ? phaseRef.current.store : null; // Settings › Restore while unlocked
        const adapter = await getAdapter();
        const replaced = await storedRef(adapter); // Phase 9I: other tabs holding this workspace are told after the restore
        const store = await WorkspaceStore.restoreBackup(adapter, provider, text, secret);
        post('replaced', replaced);
        setNotice(null);
        // Phase 9G: the replaced workspace's key is cleared once anything it was doing has settled (its late writes are
        // refused by the storage revision check, Phase 4A.5.14). A failed restore leaves it open, as before.
        if (previous) void previous.lockWhenSettled();
        // A restored backup is a different vault: remembered access and passkey unlock for the old one no longer apply.
        // Phase 13A: the data is restored whatever happens here; `false` says that an old saved unlock may be left
        const deviceGone = await forgetDevice();
        const passkeyGone = await forgetPasskey();
        const left = deviceGone ? null : await trustInfo();
        setTrust(left?.vaultId === store.vaultId ? left : null);
        setPasskey(passkeyGone ? null : await passkeyInfo(store.vaultId));
        void requestPersistence();
        setPhase({ kind: 'ready', store, demo: false });
        return deviceGone && passkeyGone;
      },
      async startDemo() {
        setNotice(null);
        const store = await sampleStore();
        setSampleAgain(false);
        markSample(true);
        addressToStart(); // the sample starts on Home, whatever page was asked for before
        setPhase({ kind: 'ready', store, demo: true });
      },
      exitDemo() {
        const p = phaseRef.current;
        markSample(false);
        addressToStart();
        captureStore.clear(); // Phase 48: drafts made from the sample data must not wait in the real data
        if (p.kind === 'ready') void p.store.lockWhenSettled(); // sample data in memory only; never cleared mid-write
        setPhase({ kind: 'loading' });
        void startup().then(setPhase);
      },
      lock,
      async wipe() {
        if (phaseRef.current.kind === 'ready' && phaseRef.current.demo) throw new Error(NOT_IN_SAMPLE()); // Phase 48: never the data behind it
        const adapter = await getAdapter();
        const deleted = await storedRef(adapter); // Phase 9I: told to other tabs once deleted
        // Phase 9K: delete only the workspace this tab holds, or the one its lock screen stands for, in one transaction
        try {
          if (phase.kind === 'ready') await phase.store.wipe();
          else if (phase.kind === 'locked') await adapter.wipeIf(phase.workspace);
          else return 'changed';
        } catch (e) {
          if (!(e instanceof WorkspaceChangedError)) throw e;
          if (phase.kind === 'ready') return 'changed'; // the store invalidated itself: the usual "changed elsewhere" lock follows
          // the lock screen was out of date: nothing was erased; show what is on this device now
          if (adapterInstance?.closedByOtherTab) adapterInstance = null;
          const now = await storedWipeExpectation(await getAdapter()).catch(() => null);
          if (now) setPhase({ kind: 'locked', reason: 'erase-refused', workspace: now });
          else {
            setNotice(ERASE_ALREADY_DELETED());
            setPhase({ kind: 'welcome' });
          }
          return 'changed';
        }
        post('deleted', deleted);
        const deviceGone = await forgetDevice();
        setTrust(null);
        const passkeyGone = await forgetPasskey();
        setPasskey(null);
        const gone = deviceGone && passkeyGone;
        setNotice(gone ? null : UNLOCK_LEFT_AFTER_DELETE()); // Phase 13A: startup tries again while there is no data here
        setPhase({ kind: 'welcome' });
        return gone ? 'deleted' : 'incomplete';
      },
    }),
    [phase, locking, behind, shown, recheck, notice, sampleAgain, trust, passkey, today, lock, startup, pendingRecoveryKey, introActive, post],
  );

  return (
    <SessionCtx.Provider value={session}>
      {/* Phase 9G: while a lock waits, the workspace is unmounted (no decrypted data in the page, nothing to click or type
          into, no shortcuts); the loading screen's look is reused */}
      {locking ? (
        <div className="boot" role="status" aria-busy="true" data-testid="locking">
          <img className="boot-logo" src="/favicon.svg" width={44} height={44} alt="" />
          <p className="boot-title">{tr('Locking Clarity…', 'Bloqueando Clarity…')}</p>
        </div>
      ) : (
        children
      )}
    </SessionCtx.Provider>
  );
}

export function useSession(): Session {
  const s = useContext(SessionCtx);
  if (!s) throw new Error('No session');
  return s;
}

/** The unlocked store. Only valid inside the unlocked app. */
export function useStore(): { store: WorkspaceStore; demo: boolean } {
  const { phase } = useSession();
  if (phase.kind !== 'ready') throw new Error('Workspace is locked');
  return { store: phase.store, demo: phase.demo };
}

/**
 * Phase 7B: the workspace revision only (an opaque string, or null), updated whenever the data changes. For Ask Clarity's
 * out-of-date check: it gives the caller no access to the store, its data-changing methods or any key material.
 */
export function useWorkspaceRevision(): string | null {
  const { store } = useStore();
  return useSyncExternalStore(useCallback((cb: () => void) => store.subscribe(cb), [store]), () => store.currentRevision);
}

export function useData(): WorkspaceData {
  const { store } = useStore();
  return useSyncExternalStore(
    (cb) => store.subscribe(cb),
    () => localizeWorkspace(store.data),
  );
}

export type RunResult = { ok: true } | { ok: false; errors: { field: string; message: string }[] };

/** Run a command, persist its ops, and report validation errors in a form-friendly shape. */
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
        // Phase 9I: the workspace changed in another tab; nothing was saved and this tab is locking
        if (e instanceof WorkspaceChangedError) return { ok: false, errors: [{ field: 'stale', message: e.message }] };
        return { ok: false, errors: [{ field: 'form', message: e instanceof Error ? e.message : tr('Something went wrong.', 'Algo salió mal.') }] };
      }
    },
    [store, today],
  );
}

export { WrongSecretError };

/** Test mode: a vault in the separate test database, filled with clearly fictional sample data. */
async function seedSampleVault(adapter: DexieAdapter): Promise<WorkspaceStore> {
  const now = Date.now();
  const { store } = await WorkspaceStore.create(adapter, provider, TEST_PASSPHRASE, { withRecoveryKey: false, now });
  await store.apply(sampleOps(now));
  return store;
}

function sampleOps(now: number): Op[] {
  const demo = buildDemoWorkspace(localISODate(new Date(now)), now);
  const ops: Op[] = [];
  for (const t of TABLES) {
    if (t === 'settings') ops.push({ t: 'put', table: 'settings', value: demo.settings });
    else for (const v of demo[t] as { id: string }[]) ops.push({ t: 'put', table: t, value: v } as Op);
  }
  return ops;
}
