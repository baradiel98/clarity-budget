import { act, fireEvent, render, within } from '@testing-library/react-native';
import { Platform, Share } from 'react-native';
import { MemoryAdapter, WorkspaceStore } from '@clarity/data';
import { setLocale, type WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
let mockPick: ((iso: string) => void) | null = null;
jest.mock('@react-native-community/datetimepicker', () => (p: { minimumDate?: Date; onChange: (e: { type: string }, d: Date) => void }) => {
  mockPick = (iso) => p.onChange({ type: 'set' }, new Date(`${iso}T12:00:00`));
  return null;
});
let mockData: WorkspaceData;
let mockRun: (fn: (ctx: never) => unknown) => Promise<unknown>;
const mockSession = { today: '2026-11-13', pendingRecoveryKey: null, createVault: jest.fn(async () => undefined), startDemo: jest.fn(), finishIntro: jest.fn() };
jest.mock('../src/state/session', () => ({ useSession: () => mockSession, useData: () => mockData, useRun: () => mockRun }));

import { fitAmount } from '../src/features/EntryStep';
import { Onboarding, RecoveryKeyView } from '../src/features/Onboarding';
import { Welcome } from '../src/features/Welcome';
import { provider } from '../src/platform/crypto';

/** Phase 45 on the phone app: the six setup pages. Component tests in Node, not a simulator or a device. */
jest.setTimeout(60_000);
const NOW = Date.UTC(2026, 10, 13, 15), KEY = 'ABCD-EFGH-JKMN-PQRS-TVWX-YZ01-2345-6789';
type UI = Awaited<ReturnType<typeof render>>;
const press = (ui: UI, text: string) => act(async () => { fireEvent.press(ui.getByText(text)); });
const type = (ui: UI, label: string, text: string) => act(async () => { fireEvent.changeText(ui.getByLabelText(label), text); });
const step = (ui: UI) => ui.getByTestId('entry-step').props.accessibilityLabel;

async function fresh() {
  const { store } = await WorkspaceStore.create(new MemoryAdapter(), provider, 'correct horse battery', { withRecoveryKey: false, now: NOW });
  mockData = store.data;
  mockRun = async (fn) => { const r = fn(store.ctx(NOW, '2026-11-13') as never) as { ops: never[] } | never[]; await store.apply(Array.isArray(r) ? r : r.ops); mockData = store.data; return { ok: true }; };
  return store;
}
afterEach(() => { jest.clearAllMocks(); mockPick = null; });

describe('the passphrase', () => {
  const open = async () => { const ui = await render(<Welcome />); await press(ui, 'Get started'); return ui; };

  it('the first of six; the sun says how strong it is only once it is good enough; the button shows what was typed', async () => {
    const ui = await open();
    expect(step(ui)).toBe('Step 1 of 6');
    const orb = () => within(ui.getByTestId('orb'));
    await type(ui, 'Passphrase', 'short');
    expect(orb().queryByText(/characters/)).toBeNull();
    expect(ui.getByText('Use at least 10 characters.')).toBeTruthy();
    await type(ui, 'Passphrase', 'correct horse battery staple');
    expect(orb().getByText('Strong passphrase.')).toBeTruthy();
    expect(ui.getAllByText('Strong passphrase.')).toHaveLength(1); // said once, by the sun
    expect(ui.getByLabelText('Passphrase').props.secureTextEntry).toBe(true);
    await act(async () => { fireEvent.press(ui.getByLabelText('Show passphrase')); });
    expect([ui.getByLabelText('Passphrase').props.secureTextEntry, ui.getByLabelText('Confirm passphrase').props.secureTextEntry]).toEqual([false, false]);
    expect(ui.getByLabelText('Hide passphrase')).toBeTruthy();
  });

  it('a weak or different passphrase creates nothing, and without a recovery key the warning has to be accepted', async () => {
    const ui = await open();
    await type(ui, 'Passphrase', 'short');
    await type(ui, 'Confirm passphrase', 'short');
    await press(ui, 'Continue');
    await type(ui, 'Passphrase', 'correct horse battery staple');
    await press(ui, 'Continue');
    expect(ui.getByText('Passphrases do not match.')).toBeTruthy();
    await type(ui, 'Confirm passphrase', 'correct horse battery staple');
    await press(ui, 'Create a recovery key (recommended)');
    await press(ui, 'Continue');
    expect(mockSession.createVault).not.toHaveBeenCalled();
    await press(ui, 'I understand that if I forget my passphrase, my data cannot be recovered by anyone.');
    await press(ui, 'Continue');
    expect(mockSession.createVault).toHaveBeenCalledWith('correct horse battery staple', false);
  });
});

describe('the recovery key', () => {
  it('is one text with its dashes, is shared whole, and only its last group opens the way on', async () => {
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined }), done = jest.fn();
    const ui = await render(<RecoveryKeyView recoveryKey={KEY} onDone={done} />);
    expect(step(ui)).toBe('Step 2 of 6');
    const text = (n: unknown): string => (typeof n === 'string' ? n : ((n as { children?: unknown[] } | null)?.children ?? []).map(text).join(''));
    const key = ui.getByTestId('recovery-key');
    expect(key.props.selectable).toBe(true);
    expect(text(key).replace('\n', '')).toBe(KEY);
    await press(ui, 'Save to password manager or notes');
    expect(share).toHaveBeenCalledWith({ message: `Clarity recovery key: ${KEY}` });
    const label = 'To confirm, type the last group (4 characters)', go = () => ui.getByRole('button', { name: 'I\'ve saved it' });
    await type(ui, label, '678');
    expect(go().props.accessibilityState.disabled).toBe(true);
    await act(async () => { fireEvent.press(go()); });
    expect(done).not.toHaveBeenCalled();
    await type(ui, label, ' 6789 '); // pasted with spaces around it
    await act(async () => { fireEvent.press(go()); });
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe('balance, paycheck, bill, overview', () => {
  it('from start to finish: a day picked on the sun is the day that is saved, and Back keeps every answer', async () => {
    const os = Platform.OS;
    const store = await fresh();
    const ui = await render(<Onboarding />);
    expect(step(ui)).toBe('Step 3 of 6');
    expect(ui.queryByLabelText('Back')).toBeNull(); // the vault exists by now: nothing to go back to
    for (const k of ['2', '0', '0', '0']) await act(async () => { fireEvent.press(ui.getByLabelText(k)); });
    expect(within(ui.getByTestId('orb')).getByText('$2,000.00')).toBeTruthy();
    await press(ui, 'Continue');

    expect(step(ui)).toBe('Step 4 of 6');
    const sun = () => ui.getByTestId('day-sun');
    expect(sun().props.accessibilityLabel).toBe('Next payday: Fri, Nov 20');
    expect(within(sun()).getByText('20')).toBeTruthy();
    expect(within(sun()).getByText('Friday, November')).toBeTruthy();
    await act(async () => { fireEvent.press(sun()); });
    await act(async () => { mockPick!('2026-11-18'); });
    if (os === 'ios') { expect(ui.getByTestId('day-calendar')).toBeTruthy(); await press(ui, 'Done'); }
    expect(sun().props.accessibilityLabel).toBe('Next payday: Wed, Nov 18');
    expect(ui.getByTestId('pay-preview-0').props.accessibilityLabel).toBe('Next paydays: Wed, Nov 18 · Wed, Dec 2 · Wed, Dec 16');
    await type(ui, 'Amount of paycheck 1', '1500');
    // the balance is still there after Back
    await act(async () => { fireEvent.press(ui.getByLabelText('Back')); });
    expect(within(ui.getByTestId('orb')).getByText('$2,000.00')).toBeTruthy();
    await press(ui, 'Continue');
    expect(ui.getByLabelText('Amount of paycheck 1').props.value).toBe('1500');
    await press(ui, 'Continue');

    expect(step(ui)).toBe('Step 5 of 6');
    expect(sun().props.accessibilityLabel).toBe('Due date: Mon, Nov 23');
    await press(ui, 'See my overview');
    expect(ui.getByText('Enter the bill name and amount, or skip.')).toBeTruthy();
    await type(ui, 'Amount', '500');
    await act(async () => { fireEvent.press(sun()); });
    await act(async () => { mockPick!('2026-11-16'); });
    if (os === 'ios') await press(ui, 'Done');
    await press(ui, 'See my overview');

    // 2,000 − 500 on Nov 16 = 1,500, the lowest; + 1,500 on Nov 18 = 3,000 at the month's end
    expect(step(ui)).toBe('Step 6 of 6');
    expect(ui.getByText('Here\'s your November.')).toBeTruthy();
    expect(ui.getByTestId('overview-month-end')).toHaveTextContent('$3,000.00');
    // counted through the end of next month (docs/calculation-rules.md), so both rents
    expect(ui.getByTestId('overview-counted')).toHaveTextContent('Counted in Safe to Spend through Dec 31RentNov 16−$500.00RentDec 16−$500.00', { exact: true });
    expect(store.data.recurring.map((r) => [r.kind, r.name, r.schedule, r.amount])).toEqual(expect.arrayContaining([
      ['income', 'Paycheck', { freq: 'weekly', interval: 2, anchor: '2026-11-18' }, { type: 'fixed', cents: 150000 }],
    ]));
    await press(ui, 'Go to my dashboard');
    expect(mockSession.finishIntro).toHaveBeenCalledTimes(1);
  });

  it('twice a month: the day on the sun follows the two days chosen and is not asked for; Skip saves no income', async () => {
    const store = await fresh();
    const ui = await render(<Onboarding />);
    await press(ui, 'Continue');
    await press(ui, 'Twice a month');
    expect(ui.queryByTestId('day-sun')).toBeNull();
    expect(within(ui.getByTestId('orb')).getByText('15')).toBeTruthy();
    expect(within(ui.getByTestId('orb')).getByText('Sunday, November')).toBeTruthy();
    await press(ui, 'Skip');
    await press(ui, 'Skip');
    expect(step(ui)).toBe('Step 6 of 6');
    expect(store.data.recurring).toEqual([]);
  });

  it('every page in Spanish says which step it is', async () => {
    await act(async () => { setLocale('es'); });
    await fresh();
    const ui = await render(<Onboarding />);
    expect(step(ui)).toBe('Paso 3 de 6');
    await press(ui, 'Continuar');
    expect(ui.getByTestId('day-sun').props.accessibilityHint).toBe('Cambiar fecha');
    expect(ui.getByText('Cambiar fecha')).toBeTruthy();
    await press(ui, 'Dos veces al mes');
    expect(ui.getAllByText('5')).toHaveLength(2); // the day chips said "5th" in Spanish too
    expect(ui.queryByText(/^\d+(st|nd|rd|th)$/)).toBeNull();
    await act(async () => { setLocale('en'); });
  });
});

it('an amount is as large as the sun has room for: 62 at most, smaller for a long one', () => {
  expect(fitAmount('$10.00', 296)).toBe(62);
  // 10 digits and $ = 10 … −$9,999,999.99: 9 digits, $ and four marks: 10 + 4 × 0.55 = 12.2 → 296 / (12.2 × 0.61) = 39.7
  expect(fitAmount('−$9,999,999.99', 296)).toBe(39);
});
