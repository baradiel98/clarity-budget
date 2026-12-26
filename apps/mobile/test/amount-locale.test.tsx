import { act, fireEvent, render, within } from '@testing-library/react-native';
import { applyOps, buildDemoWorkspace, type Ctx } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
const mockRun = jest.fn();
jest.mock('../src/state/session', () => {
  const React = require('react');
  return {
    useData: () => { const [, force] = React.useReducer((x: number) => x + 1, 0); React.useEffect(() => { mockRerender.add(force); return () => mockRerender.delete(force); }, []); return mockData; },
    useSession: () => ({ today: '2026-11-13', pendingRecoveryKey: null, biometric: { enabled: false, label: '' } }),
    useRun: () => mockRun,
    useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  };
});
const mockRerender = new Set<() => void>();

import Accounts, { UpdateBalancePanel } from '../app/manage/accounts';
import Preferences from '../app/manage/preferences';
import BudgetScreen from '../app/(tabs)/budget';
import { CaptureView } from '../src/features/Capture';
import { captureStore } from '../src/state/capture';
import { AmountNote } from '../src/ui/AmountNote';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 9D (audit H3) on mobile (component tests in Node; not a device, so the system keyboard isn't exercised: these
 * tests type what a comma-decimal keyboard produces). Every amount field reads "12,50" as $12.50, says so, and refuses
 * "1,250" (unclear) with a message, saving nothing. Sample data, Fri Nov 13, 2026.
 */
let seq = 0;
const ctx = (): Ctx => ({ data: mockData, now: SAMPLE_NOW, today: SAMPLE_TODAY, newId: (p) => `${p}_${++seq}` });
const UNCLEAR = (t: string, mark: string, digits: string, money: string) => `“${t}” is unclear: the ${mark} could separate thousands or decimals. Type ${digits} for ${money}, or use at most 2 decimal places (like 12.50 or 12,50).`;
beforeEach(() => {
  mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
  mockRun.mockReset();
  mockRun.mockImplementation(async (fn: (c: Ctx) => unknown) => {
    try {
      const r = fn(ctx()) as { ops?: unknown[] } | unknown[];
      mockData = applyOps(mockData, (Array.isArray(r) ? r : r.ops) as never);
      mockRerender.forEach((f) => f());
      return { ok: true };
    } catch (e: any) { return { ok: false, errors: e.issues ?? [{ field: 'form', message: String(e) }] }; }
  });
});
const type = async (el: Parameters<typeof fireEvent.changeText>[0], t: string) => { await act(async () => { fireEvent.changeText(el, t); }); };
const press = async (el: Parameters<typeof fireEvent.press>[0]) => { await act(async () => { fireEvent.press(el); }); };
const note = (ui: { queryByTestId: (id: string) => { props: Record<string, any> } | null }) => (ui.queryByTestId('amount-note')?.props.children as unknown) ?? null;

describe('the note', () => {
  it('“Read as” only when a separator was read; the reason when unclear or malformed; nothing for plain input', async () => {
    for (const [t, want] of [['12,50', 'Read as $12.50'], ['1.860,00', 'Read as $1,860.00'], ['1,860.00', 'Read as $1,860.00'], ['12.50', null], ['1860', null], ['', null], ['12 50', 'Enter an amount like 12.50 or 12,50.']] as const) {
      const ui = await render(<AmountNote text={t} currency="USD" />);
      expect([t, note(ui)]).toEqual([t, want]);
      await ui.unmount();
    }
    const ui = await render(<AmountNote text="1,250" currency="USD" />);
    expect(note(ui)).toBe(UNCLEAR('1,250', 'comma', '1250', '$1,250.00'));
  });
});

describe('each form: what is saved', () => {
  it('Add account: "1.234,56" opens with $1,234.56; "1,250" is refused with the reason and nothing is added', async () => {
    const ui = await render(<Accounts />);
    await press(ui.getAllByText('Add account').at(-1)!);
    await type(within(ui.getByText('Name').parent!.parent!).getAllByDisplayValue('')[0]!, 'Travel');
    await type(ui.getByTestId('new-account-balance'), '1,250');
    expect(note(ui)).toBe(UNCLEAR('1,250', 'comma', '1250', '$1,250.00'));
    const before = mockData.accounts.length;
    await press(ui.getAllByText('Add account').at(-1)!);
    expect(mockData.accounts.length).toBe(before);
    await type(ui.getByTestId('new-account-balance'), '1.234,56');
    expect(note(ui)).toBe('Read as $1,234.56');
    await press(ui.getAllByText('Add account').at(-1)!);
    expect(mockData.accounts.find((a) => a.name === 'Travel')!.openingBalanceCents).toBe(123456);
  });

  it('Update balance: "2.871,23" is the same balance as 2871.23 (it matches); "2,871" is unclear and nothing is offered', async () => {
    const chk = mockData.accounts.find((a) => a.name === 'Everyday Checking')!;
    const ui = await render(<UpdateBalancePanel account={chk} onDone={jest.fn()} />);
    await type(ui.getByTestId('update-balance-input'), '2.871,23');
    expect(note(ui)).toBe('Read as $2,871.23');
    expect(ui.getByTestId('balance-matches')).toBeTruthy();
    await type(ui.getByTestId('update-balance-input'), '2,871');
    expect(note(ui)).toBe(UNCLEAR('2,871', 'comma', '2871', '$2,871.00'));
    expect(ui.queryByTestId('balance-matches')).toBeNull();
  });

  it('Reserve: "150,00" is saved as $150.00; "1,500" is refused (the $200.00 stays)', async () => {
    const ui = await render(<Preferences />);
    const input = ui.getByText('Safe to Spend keeps this much aside.').parent!.parent!;
    const field = within(input).getAllByDisplayValue(/.*/)[0]!;
    await type(field, '1,500');
    await act(async () => { fireEvent(field, 'endEditing'); });
    expect(note(ui)).toBe(UNCLEAR('1,500', 'comma', '1500', '$1,500.00'));
    expect(mockData.settings.minReserveCents).toBe(20000); // the sample data's $200.00, unchanged
    await type(field, '150,00');
    await act(async () => { fireEvent(field, 'endEditing'); });
    expect(mockData.settings.minReserveCents).toBe(15000);
  });

  it('Budget: "12,50" saves $12.50; "1,250" shows the reason and saves nothing', async () => {
    const ui = await render(<BudgetScreen />);
    await press(ui.getByTestId('budget-cat_entertainment')); // Phase 10K: the sample has no Coffee; Entertainment's budget is $50.00
    await type(ui.getByTestId('budget-input'), '12,50');
    expect(note(ui)).toBe('Read as $12.50');
    await type(ui.getByTestId('budget-input'), '1,250');
    await press(ui.getByTestId('budget-save'));
    expect(ui.getByTestId('budget-error').props.children).toBe(UNCLEAR('1,250', 'comma', '1250', '$1,250.00'));
    expect(mockData.categories.find((c) => c.id === 'cat_entertainment')!.budgetCents).toBe(5000);
    await type(ui.getByTestId('budget-input'), '12,50');
    await press(ui.getByTestId('budget-save'));
    expect(mockData.categories.find((c) => c.id === 'cat_entertainment')!.budgetCents).toBe(1250);
  });

  it('Capture: a draft amount typed as "12,50" is approved as $12.50 (not $1,250.00)', async () => {
    captureStore.clear();
    const approve = jest.fn(async () => null);
    const ui = await render(<CaptureView data={mockData} today={SAMPLE_TODAY} approve={approve} onAddManually={jest.fn()} />);
    await act(async () => { fireEvent.changeText(ui.getByTestId('capture-text'), 'Lunch at Corner Bistro $12 today'); });
    await act(async () => { fireEvent.press(ui.getByTestId('capture-read')); });
    await ui.findAllByTestId('draft');
    await type(ui.getByLabelText('Amount'), '12,50');
    expect(note(ui)).toBe('Read as $12.50');
    await press(ui.getByTestId('approve-all'));
    expect((approve.mock.calls[0] as unknown as [{ input: { amountCents: number } }[]])[0][0]!.input.amountCents).toBe(1250);
  });
});
