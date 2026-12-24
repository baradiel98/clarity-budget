import { act, fireEvent, render } from '@testing-library/react-native';
import { AccessibilityInfo, BackHandler, Dimensions, Platform, View } from 'react-native';
import { MemoryAdapter, WorkspaceStore } from '@clarity/data';
import { setLocale, type WorkspaceData } from '@clarity/shared';

/** Phase 52: what the design reviews of the phone app's setup, unlock and transaction pages found. Node, not a device. */
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
let mockData: WorkspaceData;
const mockSession = { today: '2026-11-13', pendingRecoveryKey: null, biometric: { available: false, enabled: false, label: 'Face ID' }, createVault: jest.fn(async () => undefined), startDemo: jest.fn(), finishIntro: jest.fn(), unlock: jest.fn(async () => undefined) };
jest.mock('../src/state/session', () => ({ useSession: () => mockSession, useData: () => mockData, useRun: () => async () => ({ ok: true }) }));

import { useSide } from '../src/features/EntryStep';
import { LockScreen } from '../src/features/Lock';
import { keySize, Onboarding } from '../src/features/Onboarding';
import { Welcome } from '../src/features/Welcome';
import { provider } from '../src/platform/crypto';
import { ToastProvider, useToast } from '../src/ui/Toast';

type UI = Awaited<ReturnType<typeof render>>;
const press = (ui: UI, text: string) => act(async () => { fireEvent.press(ui.getByText(text)); });
const step = (ui: UI) => ui.getByTestId('entry-step').props.accessibilityLabel;
const wait = (ms: number) => act(async () => { await new Promise((q) => setTimeout(q, ms)); });
let backs: Parameters<typeof BackHandler.addEventListener>[1][] = [];
/** Android's Back: the last screen that listens answers; false means that the phone leaves the app. */
const back = async () => { let took = false; await act(async () => { for (const f of [...backs].reverse()) if (f({} as never)) { took = true; break; } }); return took; };
const said = () => jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([m]) => m);

beforeEach(async () => {
  setLocale('en');
  backs = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_e, f) => { backs.push(f); return { remove: () => { backs = backs.filter((x) => x !== f); } }; });
  mockData = (await WorkspaceStore.create(new MemoryAdapter(), provider, 'correct horse battery', { withRecoveryKey: false, now: Date.UTC(2026, 10, 13, 15) })).store.data;
});
afterEach(() => { jest.restoreAllMocks(); jest.clearAllMocks(); });

describe('Android’s Back goes one step back, as the page’s own Back', () => {
  it('in setup; on a page without a Back it is left to the phone', async () => {
    const ui = await render(<Onboarding />);
    expect(await back()).toBe(false);
    await press(ui, 'Continue');
    await press(ui, 'Continue');
    expect(step(ui)).toBe('Step 5 of 6');
    expect(await back()).toBe(true);
    expect(step(ui)).toBe('Step 4 of 6');
    expect(await back()).toBe(true);
    expect(step(ui)).toBe('Step 3 of 6');
    expect(await back()).toBe(false);
  });

  it('from the first setup page and from Restore to the starter page', async () => {
    const ui = await render(<Welcome />);
    await press(ui, 'Get started');
    expect(await back()).toBe(true);
    expect(ui.getByText('Get started')).toBeTruthy();
    await press(ui, 'Restore a backup');
    expect(ui.queryByText('Get started')).toBeNull();
    expect(await back()).toBe(true);
    expect(ui.getByText('Get started')).toBeTruthy();
    expect(await back()).toBe(false);
  });

  it('on the unlock page from the recovery key to the passphrase', async () => {
    const ui = await render(<LockScreen />);
    expect(await back()).toBe(false);
    await press(ui, 'Use recovery key instead');
    expect(await back()).toBe(true);
    expect(ui.getByLabelText('Passphrase')).toBeTruthy();
    expect(await back()).toBe(false);
  });
});

describe('screen readers', () => {
  it('each new setup page starts at its question', async () => {
    const focus = jest.mocked(AccessibilityInfo.sendAccessibilityEvent);
    const ui = await render(<Onboarding />);
    await wait(450);
    expect(focus).toHaveBeenCalledTimes(1);
    await press(ui, 'Continue');
    await wait(450);
    expect(focus).toHaveBeenCalledTimes(2);
    expect(focus.mock.calls[1]![1]).toBe('focus');
  });

  it('a missing bill amount is said and shown over the button, and goes away while it is typed', async () => {
    const ui = await render(<Onboarding />);
    await press(ui, 'Continue');
    await press(ui, 'Continue');
    await press(ui, 'See my overview');
    const why = 'Enter the bill name and amount, or skip.';
    expect(ui.getByText(why)).toBeTruthy();
    expect(said()).toEqual([why]);
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Amount'), '900'); });
    expect(ui.queryByText(why)).toBeNull();
  });

  it('a different passphrase is not said at every letter, only once Continue is pressed', async () => {
    const ui = await render(<Welcome />);
    await press(ui, 'Get started');
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Passphrase'), 'correct horse battery staple'); });
    await act(async () => { fireEvent.changeText(ui.getByLabelText('Confirm passphrase'), 'c'); });
    expect(ui.getByText('Passphrases do not match.')).toBeTruthy();
    expect(said()).toEqual([]);
    await press(ui, 'Continue');
    expect(said()).toEqual(['Passphrases do not match.']);
  });

  it('a message is said on an iPhone; Android reads it by itself', async () => {
    let toast!: ReturnType<typeof useToast>;
    const Inner = () => { toast = useToast(); return null; };
    const was = Platform.OS;
    await render(<ToastProvider><Inner /></ToastProvider>);
    for (const os of ['android', 'ios'] as const) { Platform.OS = os; await act(async () => { toast({ message: `Saved on ${os}` }); }); }
    Platform.OS = was;
    expect(jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mock.calls).toEqual([['Saved on ios', { queue: true }]]);
  });
});

describe('sizes', () => {
  it('four groups of the recovery key fit on a line at every width and text size, the widest letters too', () => {
    // widths of Inter Bold per em, a little over the font's own; 0.6 is the space after each character
    const em = (s: string) => [...s].reduce((n, ch) => n + (ch === 'W' ? 1.02 : ch === 'M' ? 0.92 : /[A-Z]/.test(ch) ? 0.77 : ch === '-' ? 0.48 : 0.69), 0);
    for (const key of ['ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789', 'WWWW-WWWW-WWWW-WWWW-1111-1111-1111-1111', '1111-1111-1111-1111-MWMW-MWMW-MWMW-MWMW']) {
      for (const [width, side] of [[320, 18], [375, 24], [390, 24], [440, 24]] as const) {
        for (const scale of [1, 1.15]) {
          const room = width - 2 * side - 38, size = keySize(key.split('-'), room, Math.min(21, width * 0.05), scale), g = key.split('-');
          for (const line of [`${g.slice(0, 4).join('-')}-`, g.slice(4).join('-')]) expect((em(line) * size + line.length * 0.6) * scale).toBeLessThanOrEqual(room + 0.01);
          expect(size).toBeGreaterThanOrEqual(11);
          expect(size).toBeLessThanOrEqual(21);
        }
      }
    }
  });

  it('on a tablet the setup pages are a column of 560 in the middle; a phone keeps its margins', async () => {
    let side = 0;
    const Probe = () => { side = useSide(); return <View />; };
    for (const [width, want] of [[320, 18], [390, 24], [440, 24], [820, 130], [1180, 310]] as const) {
      const spy = jest.spyOn(Dimensions, 'get').mockReturnValue({ width, height: 900, scale: 2, fontScale: 1 });
      const ui = await render(<Probe />);
      expect(side).toBe(want);
      await ui.unmount();
      spy.mockRestore();
    }
  });
});
