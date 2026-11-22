import { act, fireEvent, render } from '@testing-library/react-native';
import { Pressable, Text, View, AppState } from 'react-native';
import { onboard, updateSettings, type WorkspaceStore } from '@clarity/data';
import { idleExpired, idleRemainingMs, idleTimeoutMs, userActivity } from '../src/state/activity';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
// The real session runs on an in-memory adapter (the SQLite file is a device feature) and a stand-in for the Keychain item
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
  isBiometricEnabled: async () => (globalThis as any).__bio != null,
  enableBiometric: async (k: Uint8Array) => { (globalThis as any).__bio = Uint8Array.from(k); },
  disableBiometric: async () => { (globalThis as any).__bio = null; },
  readBiometricKey: async () => ((globalThis as any).__bio ? { ok: true, masterKey: Uint8Array.from((globalThis as any).__bio) } : { ok: false, reason: 'unavailable' }),
}));

import { SessionProvider, useData, useSession } from '../src/state/session';
import { Input } from '../src/ui/Field';

/**
 * Phase 9E (audit M4): the foreground idle lock, tested on the real SessionProvider and encrypted WorkspaceStore with
 * Jest's controlled clock (no real waiting). Node component tests, not a device: see the device notes in docs/security.md.
 */
jest.setTimeout(120_000);
const MIN = 60_000;
const PASS = 'correct horse battery';
let recoveryKey = '';
let lifecycle: ((s: string) => void)[] = [];
jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, h: (s: string) => void) => {
  lifecycle.push(h);
  return { remove: () => { lifecycle = lifecycle.filter((x) => x !== h); } };
}) as any);

type S = ReturnType<typeof useSession>;
const probe: { s: S | null; phases: string[]; saved: string[]; shownAt: number[] } = { s: null, phases: [], saved: [], shownAt: [] };

function Probe() {
  const s = useSession();
  probe.s = s;
  if (probe.phases[probe.phases.length - 1] !== s.phase.kind) probe.phases.push(s.phase.kind);
  if (s.phase.kind === 'ready' && s.appActive) probe.shownAt.push(Date.now()); // a render with the workspace uncovered
  return <View><Text testID="phase">{s.phase.kind}</Text>{s.phase.kind === 'ready' && <Workspace />}</View>;
}
/** Stands in for any screen with a form: a button and a text field. */
function Workspace() {
  const data = useData();
  return (
    <View>
      <Text testID="theme">{data.settings.theme}</Text>
      <Pressable testID="button" onPress={() => undefined}><Text>Button</Text></Pressable>
      <Input testID="field" accessibilityLabel="Note" onChangeText={(t) => probe.saved.push(t)} />
    </View>
  );
}

const flush = () => act(async () => { await jest.advanceTimersByTimeAsync(0); });
const advance = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const phase = () => probe.s!.phase.kind;
const store = (): WorkspaceStore => { const p = probe.s!.phase; if (p.kind !== 'ready') throw new Error('not ready'); return p.store; };
const adapter = () => (globalThis as any).__adapter as import('@clarity/data').MemoryAdapter;
/** A touch starting anywhere in the app, as the responder system delivers it (capture phase, from the root down). */
const touch = (ui: { getByTestId(id: string): { props: Record<string, any> } }, kind: 'Start' | 'Move' = 'Start'): boolean => {
  // what the responder system does for every touch: ask the outermost view first (capture phase)
  // (only a timestamp is written here; any resulting lock happens on the next awaited flush)
  return ui.getByTestId('activity-root').props[`on${kind}ShouldSetResponderCapture`]() as boolean;
};
const lifecycleTo = (s: string) => act(async () => { for (const h of lifecycle) h(s); await jest.advanceTimersByTimeAsync(0); });
const rows = async () => JSON.stringify([...(await adapter().loadRows())].sort((a, b) => `${a.table}/${a.id}`.localeCompare(`${b.table}/${b.id}`)));

async function mount() {
  probe.phases = [];
  probe.saved = [];
  probe.shownAt = [];
  const ui = await render(<SessionProvider><Probe /></SessionProvider>);
  await flush();
  return ui;
}
async function unlocked(minutes?: number) {
  const ui = await mount();
  expect(phase()).toBe('locked');
  await act(async () => { await probe.s!.unlock({ recoveryKey }); });
  await flush();
  expect(phase()).toBe('ready');
  if (minutes !== undefined) {
    await act(async () => { await store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { autoLockMinutes: minutes })); });
    userActivity.reset(); // timing below starts here
  }
  return ui;
}

beforeAll(async () => {
  // One real vault (real KDF, real timers); every test then unlocks it with the recovery key
  const ui = await render(<SessionProvider><Probe /></SessionProvider>);
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  expect(phase()).toBe('welcome');
  await act(async () => { await probe.s!.createVault(PASS, true); });
  recoveryKey = probe.s!.pendingRecoveryKey!;
  expect(recoveryKey).toBeTruthy();
  await act(async () => { probe.s!.lock(); });
  await ui.unmount();
});
beforeEach(() => {
  jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
  jest.setSystemTime(1_790_000_000_000);
});
afterEach(() => jest.useRealTimers());

describe('idle timing (pure)', () => {
  it('uses the Auto-lock minutes exactly; an invalid value falls back to the shortest time', () => {
    expect(idleTimeoutMs(1)).toBe(MIN);
    expect(idleTimeoutMs(15)).toBe(15 * MIN);
    expect(idleTimeoutMs(240)).toBe(240 * MIN);
    expect(idleTimeoutMs(NaN)).toBe(MIN);
    expect(idleTimeoutMs(0)).toBe(MIN);
    expect(idleTimeoutMs(10_000)).toBe(240 * MIN);
    expect(idleRemainingMs(0, 14 * MIN, 15)).toBe(MIN);
    expect(idleExpired(0, 15 * MIN - 1, 15)).toBe(false);
    expect(idleExpired(0, 15 * MIN, 15)).toBe(true);
  });
});

describe('foreground idle lock', () => {
  it('locks at exactly the configured time when the open app is left alone', async () => {
    await unlocked(); // default Auto-lock: 15 minutes
    expect(store().data.settings.autoLockMinutes).toBe(15);
    await advance(15 * MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked');
    expect(probe.phases).toEqual(['loading', 'locked', 'ready', 'locked']);
  });

  it('a touch or typing shortly before the timeout starts the period again; screen changes are touches too', async () => {
    const ui = await unlocked(5);
    await advance(4 * MIN + 59_000);
    expect(touch(ui)).toBe(false); // counted, and the touch goes on to the button as usual
    await advance(4 * MIN + 59_000);
    await act(async () => { await fireEvent.changeText(ui.getByTestId('field'), 'lunch'); });
    expect(probe.saved).toEqual(['lunch']); // the field still gets the text
    await advance(5 * MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked');
  });

  it('data changes, refreshes and the daily clock tick are not input', async () => {
    await unlocked(5);
    await advance(2 * MIN);
    // an automatic save (like the daily snapshot) and a settings change made by code, not the person
    await act(async () => { await store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { theme: 'dark' })); });
    await advance(3 * MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked');
  });

  it('a new Auto-lock time applies at once, timed from the last input', async () => {
    const ui = await unlocked(15);
    await advance(3 * MIN);
    touch(ui); // the person taps the "1 min" chip
    await act(async () => { await store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { autoLockMinutes: 1 })); });
    await advance(MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked');
  });

  it('one timer only, however much input; cleared when the app locks or unmounts', async () => {
    const ui = await unlocked(5);
    const base = jest.getTimerCount(); // the idle timer plus the once-a-minute date tick
    expect(base).toBe(2);
    for (let i = 0; i < 50; i++) { touch(ui); touch(ui, 'Move'); }
    await advance(MIN);
    expect(jest.getTimerCount()).toBe(base);
    await advance(5 * MIN);
    expect(phase()).toBe('locked');
    expect(jest.getTimerCount()).toBe(1); // only the date tick
    await ui.unmount();
    expect(jest.getTimerCount()).toBe(0);
  });

  it('input after the timeout (timers held while the phone slept) locks instead of reopening, and the touch is held back', async () => {
    const ui = await unlocked(5);
    jest.setSystemTime(Date.now() + 20 * MIN); // wall clock moves, timers did not run
    expect(phase()).toBe('ready');
    let swallowed = false;
    swallowed = touch(ui);
    await flush();
    expect(swallowed).toBe(true); // the root takes the touch: it never reaches the button underneath
    expect(phase()).toBe('locked');
  });

  it('activity before an unlock never counts for the new session', async () => {
    const ui = await unlocked(5);
    await advance(5 * MIN);
    expect(phase()).toBe('locked');
    await advance(30 * MIN); // locked for a long time: the last input is now 35 minutes old
    await act(async () => { await probe.s!.unlock({ recoveryKey }); });
    await flush();
    expect(phase()).toBe('ready'); // the unlock starts a fresh period
    await advance(5 * MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked');
    await ui.unmount();
  });
});

describe('background and return', () => {
  it('background before the timeout: no lock while away a short time; the open-app timeout still counts from the last input', async () => {
    await unlocked(15);
    await advance(5 * MIN);
    await lifecycleTo('background');
    expect(jest.getTimerCount()).toBe(1); // idle timer stopped while away (the resume check decides)
    await advance(2 * MIN);
    await lifecycleTo('active');
    expect(phase()).toBe('ready');
    expect(jest.getTimerCount()).toBe(2);
    await advance(8 * MIN - 1);
    expect(phase()).toBe('ready');
    await advance(1);
    expect(phase()).toBe('locked'); // 15 minutes after the last input, not after returning
  });

  it('existing rule kept: away 5 minutes or more locks on return, whatever the setting', async () => {
    await unlocked(15);
    await lifecycleTo('background');
    await advance(5 * MIN);
    await lifecycleTo('active');
    expect(phase()).toBe('locked');
  });

  it('existing rule kept: away at least the Auto-lock time locks on return', async () => {
    await unlocked(1);
    await lifecycleTo('background');
    await advance(MIN);
    await lifecycleTo('active');
    expect(phase()).toBe('locked');
  });

  it('idle in the app, then away a short time: returning after the timeout has passed locks at once', async () => {
    await unlocked(5);
    await advance(4 * MIN);
    await lifecycleTo('background');
    await advance(MIN + 1); // away only a minute, but 5 minutes since the last input
    const back = Date.now();
    await lifecycleTo('active');
    expect(phase()).toBe('locked');
    // locked in the same update that removes the app-switcher cover: the workspace is never drawn uncovered on return
    expect(probe.shownAt.filter((t) => t >= back)).toEqual([]);
  });

  it('returning before the timeout keeps the app open; iOS "inactive" (Control Centre) pauses and re-checks', async () => {
    const ui = await unlocked(5);
    await advance(MIN);
    touch(ui);
    await lifecycleTo('inactive');
    await advance(2 * MIN);
    await lifecycleTo('active');
    expect(phase()).toBe('ready');
    await lifecycleTo('inactive');
    await advance(3 * MIN);
    await lifecycleTo('active');
    expect(phase()).toBe('locked');
  });

  it('sleep and wake (background, wall clock jumps, active) locks once; repeated lifecycle events never lock twice', async () => {
    await unlocked(15);
    await lifecycleTo('inactive');
    await lifecycleTo('background');
    jest.setSystemTime(Date.now() + 60 * MIN);
    await lifecycleTo('active');
    await lifecycleTo('active');
    await lifecycleTo('inactive');
    await lifecycleTo('active');
    await advance(60 * MIN);
    expect(phase()).toBe('locked');
    expect(probe.phases).toEqual(['loading', 'locked', 'ready', 'locked']);
  });
});

describe('security and data', () => {
  it('the lock clears the key and the decrypted data, and saved data is untouched; the recovery key opens it again', async () => {
    const ui = await unlocked(5);
    await act(async () => { await store().apply(updateSettings(store().ctx(Date.now(), '2026-11-22'), { theme: 'dark' })); });
    const s = store();
    const before = await rows();
    await act(async () => { await fireEvent.changeText(ui.getByTestId('field'), 'half-typed'); }); // a form left open
    await advance(5 * MIN);
    expect(phase()).toBe('locked');
    expect(s.isLocked).toBe(true);
    expect(() => s.exportMasterKey()).toThrow('Locked');
    expect(s.data.transactions).toEqual([]);
    expect(ui.queryByTestId('field')).toBeNull(); // nothing from the workspace is on screen
    expect(ui.queryByTestId('theme')).toBeNull();
    expect(await rows()).toBe(before); // nothing written or erased by the lock
    await act(async () => { await probe.s!.unlock({ recoveryKey }); });
    await flush();
    expect(store().data.settings.theme).toBe('dark');
  });

  it('a save already under way finishes and stays readable; the lock waits for it and then clears everything', async () => {
    await unlocked(1);
    const s = store();
    const a = adapter();
    const write = a.writeRowsIfRevision.bind(a);
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    a.writeRowsIfRevision = async (...args: Parameters<typeof write>) => { await held; return write(...args); }; // a slow disk
    await advance(MIN - 1);
    let saved!: Promise<void>;
    await act(async () => {
      saved = s.apply(onboard(s.ctx(Date.now(), '2026-11-22'), { checkingBalanceCents: 123_456 }));
      await jest.advanceTimersByTimeAsync(5); // the timeout passes while the save is being written
    });
    expect(phase()).toBe('ready'); // not locked mid-write
    expect(s.isLocked).toBe(false);
    await act(async () => { release(); await saved; await jest.advanceTimersByTimeAsync(0); });
    a.writeRowsIfRevision = write;
    expect(phase()).toBe('locked'); // and locked straight after
    expect(s.isLocked).toBe(true);
    expect(s.data.accounts).toEqual([]); // no decrypted data left in memory after the lock
    await act(async () => { await probe.s!.unlock({ recoveryKey }); });
    await flush();
    expect(store().data.accounts.some((x) => x.openingBalanceCents === 123_456)).toBe(true); // saved with the real key
  });

  it('after an idle lock the passphrase and biometric unlocks still work', async () => {
    jest.useRealTimers(); // the passphrase KDF yields to real timers
    const ui = await mount();
    await act(async () => { await probe.s!.unlock({ passphrase: PASS }); });
    expect(phase()).toBe('ready');
    await act(async () => { await probe.s!.setBiometric(true); });
    await ui.unmount();
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    await unlocked(1);
    await advance(MIN);
    expect(phase()).toBe('locked');
    let r = '';
    await act(async () => { r = await probe.s!.unlockWithBiometric(); });
    await flush();
    expect(r).toBe('ok');
    expect(phase()).toBe('ready');
    await act(async () => { await probe.s!.setBiometric(false); });
  });

  it('the sample-data demo keeps its behaviour: no idle lock', async () => {
    const ui = await mount();
    await act(async () => { await probe.s!.startDemo(); });
    await flush();
    expect(phase()).toBe('ready');
    await advance(60 * MIN);
    expect(phase()).toBe('ready');
    expect(jest.getTimerCount()).toBe(1); // no idle timer, only the date tick
    await ui.unmount();
  });
});
