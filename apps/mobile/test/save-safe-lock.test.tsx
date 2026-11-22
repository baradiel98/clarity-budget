import { act, render } from '@testing-library/react-native';
import { AppState, Text, View } from 'react-native';
import { updateSettings, type MemoryAdapter, type WorkspaceStore } from '@clarity/data';
import { captureStore } from '../src/state/capture';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('../src/platform/sqliteAdapter', () => {
  const { MemoryAdapter } = require('@clarity/data');
  class SQLiteAdapter extends MemoryAdapter {
    constructor() {
      super('test-device');
      (globalThis as any).__adapter = this;
    }
  }
  return { SQLiteAdapter };
});
jest.mock('../src/platform/biometrics', () => ({
  biometricSupport: async () => ({ available: true, label: 'Face ID' }),
  isBiometricEnabled: async () => false,
  enableBiometric: async () => undefined,
  disableBiometric: async () => undefined,
  readBiometricKey: async () => ({ ok: false, reason: 'unavailable' }),
}));

import { SessionProvider, useSession } from '../src/state/session';

/**
 * Phase 9F: every mobile lock path (manual, idle, return from the background) goes through the one save-safe session
 * lock. Real SessionProvider and encrypted store, Jest's controlled clock, and storage writes held open with controlled
 * promises. Node component tests, not a device.
 */
jest.setTimeout(120_000);
const MIN = 60_000;
let recoveryKey = '';
let lifecycle: ((s: string) => void)[] = [];
jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => {
  lifecycle.push(h);
  return { remove: () => { lifecycle = lifecycle.filter((x) => x !== h); } };
}) as any);

type S = ReturnType<typeof useSession>;
const probe: { s: S | null; phases: string[]; uncovered: number } = { s: null, phases: [], uncovered: 0 };
function Probe() {
  const s = useSession();
  probe.s = s;
  if (probe.phases[probe.phases.length - 1] !== s.phase.kind) probe.phases.push(s.phase.kind);
  return <View><Text>{s.phase.kind}</Text></View>;
}
const flush = () => act(async () => { await jest.advanceTimersByTimeAsync(0); });
const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const phase = () => probe.s!.phase.kind;
const store = (): WorkspaceStore => { const p = probe.s!.phase; if (p.kind !== 'ready') throw new Error('not ready'); return p.store; };
const adapter = () => (globalThis as any).__adapter as MemoryAdapter;
const lifecycleTo = (s: string) => act(async () => { for (const h of lifecycle) h(s); await jest.advanceTimersByTimeAsync(0); });
/** Covered = the lock screen, the app-switcher cover or the wait-for-save cover is showing (layout: !appActive || locking). */
const covered = () => phase() !== 'ready' || !probe.s!.appActive || probe.s!.locking;

/** Holds the next storage write open until released; `started` resolves once the write is under way. */
function holdWrites(opts: { fail?: boolean } = {}) {
  const a = adapter();
  const write = a.writeRowsIfRevision.bind(a);
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  let started!: () => void;
  const startedP = new Promise<void>((r) => { started = r; });
  a.writeRowsIfRevision = async (...args: Parameters<typeof write>) => {
    started();
    await held;
    if (opts.fail) throw new Error('disk full');
    return write(...args);
  };
  return { started: startedP, release: () => { release(); a.writeRowsIfRevision = write; } };
}

async function unlocked(minutes = 15) {
  probe.phases = [];
  const ui = await render(<SessionProvider><Probe /></SessionProvider>);
  await flush();
  await act(async () => { await probe.s!.unlock({ recoveryKey }); });
  await flush();
  expect(phase()).toBe('ready');
  await act(async () => { await store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { autoLockMinutes: minutes, minReserveCents: 0 })); });
  return ui;
}
/** Starts a save whose write is held open; resolves once it is being written. */
async function saveHeld(cents: number, opts: { fail?: boolean } = {}) {
  const h = holdWrites(opts);
  let saved!: Promise<void>;
  await act(async () => {
    saved = store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { minReserveCents: cents }));
    saved.catch(() => undefined);
    await h.started;
  });
  return { ...h, saved };
}
async function reopen() {
  await act(async () => { await probe.s!.unlock({ recoveryKey }); });
  await flush();
  return store().data.settings;
}

beforeAll(async () => {
  const ui = await render(<SessionProvider><Probe /></SessionProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  if (phase() === 'welcome') {
    await act(async () => { await probe.s!.createVault('correct horse battery', true); });
    recoveryKey = probe.s!.pendingRecoveryKey!;
    await act(async () => { probe.s!.lock(); });
  }
  await ui.unmount();
});
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  jest.setSystemTime(1_790_000_000_000);
});
afterEach(() => jest.useRealTimers());

describe('save-safe locking on mobile', () => {
  it('manual lock with nothing being saved locks at once, in the same update', async () => {
    await unlocked();
    const s = store();
    let lockedInCall = false;
    await act(async () => { probe.s!.lock(); lockedInCall = s.isLocked; }); // key cleared inside the call itself
    expect(lockedInCall).toBe(true);
    expect(phase()).toBe('locked'); // no timer or save to wait for
    expect(s.isLocked).toBe(true);
    expect(probe.s!.locking).toBe(false);
  });

  it('manual lock during a save: covered at once, key kept until the write finishes, then locked; the save is kept', async () => {
    await unlocked();
    const s = store();
    captureStore.set({ text: 'coffee 4.50' }); // a Capture draft describing spending
    const h = await saveHeld(4321);
    await act(async () => { probe.s!.lock(); });
    expect(covered()).toBe(true);
    expect(probe.s!.locking).toBe(true);
    expect(s.isLocked).toBe(false); // the write is still active: the key is not cleared
    await expect(s.apply(updateSettings(s.ctx(Date.now(), '2026-11-22'), { minReserveCents: 1 }))).rejects.toThrow('Locked'); // nothing new starts
    await act(async () => { h.release(); await h.saved; await jest.advanceTimersByTimeAsync(0); });
    expect(s.isLocked).toBe(true);
    expect(phase()).toBe('locked');
    expect(probe.s!.locking).toBe(false);
    expect(captureStore.get().text).toBe(''); // drafts cleared
    expect(s.data.accounts).toEqual([]); // decrypted data dropped
    expect((await reopen()).minReserveCents).toBe(4321);
  });

  it('return from the background during a save (5-minute rule): stays covered while the save finishes, then locks', async () => {
    await unlocked(15);
    await lifecycleTo('background');
    await advance(5 * MIN);
    const s = store();
    const h = await saveHeld(5555); // e.g. a save the OS suspended mid-write
    let uncoveredOnReturn = false;
    await act(async () => { for (const l of lifecycle) l('active'); uncoveredOnReturn = !covered(); });
    await flush();
    expect(uncoveredOnReturn).toBe(false);
    expect(probe.s!.appActive).toBe(true);
    expect(probe.s!.locking).toBe(true);
    expect(s.isLocked).toBe(false);
    await act(async () => { h.release(); await h.saved; await jest.advanceTimersByTimeAsync(0); });
    expect(phase()).toBe('locked');
    expect((await reopen()).minReserveCents).toBe(5555);
  });

  it('idle lock during a save: same wait, configured timeout unchanged', async () => {
    await unlocked(1);
    await advance(MIN - 1);
    const s = store();
    const h = await saveHeld(777);
    await advance(1);
    expect(probe.s!.locking).toBe(true);
    expect(covered()).toBe(true);
    expect(s.isLocked).toBe(false);
    await act(async () => { h.release(); await h.saved; await jest.advanceTimersByTimeAsync(0); });
    expect(phase()).toBe('locked');
    expect((await reopen()).minReserveCents).toBe(777);
  });

  it('several lock triggers during one save (manual, idle, return) lock once', async () => {
    await unlocked(1);
    const s = store();
    const spy = jest.spyOn(s, 'lock');
    const waits = jest.spyOn(s, 'lockWhenSettled');
    const h = await saveHeld(42);
    await act(async () => { probe.s!.lock(); probe.s!.lock(); });
    await advance(2 * MIN); // the idle timeout passes too
    await lifecycleTo('inactive');
    await lifecycleTo('active');
    await act(async () => { probe.s!.lock(); });
    await act(async () => { h.release(); await h.saved; await jest.advanceTimersByTimeAsync(0); });
    expect(phase()).toBe('locked');
    expect(waits).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(probe.phases.filter((p) => p === 'locked').length).toBe(2); // before the unlock, and this lock
  });

  it('a save that fails while the lock waits: the caller gets the error, nothing changed on disk, and the app locks', async () => {
    await unlocked();
    const before = JSON.stringify(await adapter().loadRows());
    const h = await saveHeld(8888, { fail: true });
    await act(async () => { probe.s!.lock(); });
    expect(probe.s!.locking).toBe(true);
    await act(async () => { h.release(); await expect(h.saved).rejects.toThrow('disk full'); await jest.advanceTimersByTimeAsync(0); });
    expect(phase()).toBe('locked');
    expect(probe.s!.locking).toBe(false);
    expect(JSON.stringify(await adapter().loadRows())).toBe(before);
    expect((await reopen()).minReserveCents).toBe(0);
  });

  it('the sample-data demo is unchanged: no idle lock; leaving it returns to the start', async () => {
    probe.phases = [];
    await render(<SessionProvider><Probe /></SessionProvider>);
    await flush();
    await act(async () => { await probe.s!.startDemo(); });
    await flush();
    const demo = store();
    await advance(60 * MIN);
    expect(phase()).toBe('ready');
    await act(async () => { probe.s!.exitDemo(); await jest.advanceTimersByTimeAsync(0); });
    expect(demo.isLocked).toBe(true);
    expect(phase()).toBe('locked'); // a vault exists on this device, so its lock screen follows
  });
});
