import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { addTransaction, applyOps, createAccount, createRecurring, defaultSettings, emptyWorkspace, simulate, whatIfRecordLabel, type Ctx, type ScenarioEdit } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn(), replace: jest.fn() }, Stack: { Screen: () => null } }));
const mockRun = jest.fn();
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-16', pendingRecoveryKey: null }),
  useRun: () => mockRun,
  useStore: () => ({ store: { undo: jest.fn() } }),
}));

import WhatIfScreen from '../app/what-if';
import { setWhatIfSeed, takeExplain } from '../src/state/nav';

/**
 * Phase 5B.2 on mobile (component tests in Node; not a simulator or a device). Worked by hand: today Mon, Nov 16, 2026;
 * Checking $1,000.00 and Savings $500.00; Phone $65.00 on the 20th from Checking; no income, so the forecast runs to
 * Dec 31. Baseline Safe to Spend = $1,000.00 − $65.00 − $65.00 = $870.00.
 */
const TODAY = '2026-11-16';
const NOW = Date.UTC(2026, 10, 16, 10);
let seq = 0;
const ctx = (): Ctx => ({ data: mockData, now: NOW + ++seq, today: TODAY, newId: (p) => `${p}_${++seq}` });
let C = '', S = '', phone = '';
function setup() {
  mockData = emptyWorkspace(defaultSettings(NOW));
  const a = createAccount(ctx(), { name: 'Checking', type: 'checking', currentBalanceCents: 100000 }); mockData = applyOps(mockData, a.ops); C = a.account.id;
  const b = createAccount(ctx(), { name: 'Savings', type: 'savings', currentBalanceCents: 50000 }); mockData = applyOps(mockData, b.ops); S = b.account.id;
  const r = createRecurring(ctx(), { name: 'Phone', kind: 'bill', accountId: C, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 20, anchor: '2026-01-01' } as never, amount: { type: 'fixed', cents: 6500 } } as never);
  mockData = applyOps(mockData, r.ops); phone = r.item.id;
}
const text = (el: { props: { children?: unknown } } | undefined): string => {
  const walk = (n: unknown): string => (n === null || n === undefined || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(walk).join('') : typeof n === 'object' && 'props' in (n as object) ? walk((n as { props: { children?: unknown } }).props.children) : '');
  return walk(el?.props.children);
};
async function open() {
  const ui = await render(<WhatIfScreen />);
  await waitFor(() => expect(ui.getByTestId('whatif-baseline')).toBeTruthy());
  return ui;
}
async function add(ui: Awaited<ReturnType<typeof open>>, kind: string, fill: () => void | Promise<void>) {
  await act(async () => { fireEvent.press(ui.getByTestId('whatif-add')); });
  await act(async () => { fireEvent.press(ui.getByTestId(`whatif-kind-${kind}`)); });
  await act(async () => { await fill(); });
  await act(async () => { fireEvent.press(ui.getByTestId('whatif-save')); });
}
const allText = (ui: Awaited<ReturnType<typeof open>>) => JSON.stringify(ui.toJSON());

describe('What-if (mobile, Phase 5B.2)', () => {
  beforeEach(() => { setup(); mockRun.mockClear(); });

  it('opens with the banner and the real baseline; a purchase posted today matches simulate() and is labelled', async () => {
    const ui = await open();
    expect(allText(ui)).toContain('What-if: nothing here is saved.');
    expect(ui.getByTestId('whatif-empty')).toBeTruthy();
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '100'); fireEvent.changeText(ui.getByTestId('whatif-label'), 'Shoes'); });
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    const r = simulate(mockData, TODAY, NOW, [{ id: 'w1', kind: 'purchase', accountId: C, date: TODAY, amountCents: 10000, label: whatIfRecordLabel('Shoes', 'purchase'), status: 'confirmed' }]);
    if (!r.ok) throw new Error('scenario');
    expect([r.diff.safeToSpend.cents.before, r.diff.safeToSpend.cents.after]).toEqual([87000, 77000]); // hand-worked
    const row = ui.getByTestId('whatif-row-sts');
    expect(JSON.stringify(row)).toContain('$870.00');
    expect(JSON.stringify(row)).toContain('$770.00');
    expect(JSON.stringify(row)).toContain('−$100.00');
    expect(JSON.stringify(ui.getByTestId('whatif-row-low'))).toContain('Changed'); // no difference the engine didn't give
    expect(text(ui.getByTestId('whatif-badge').children[0] as never)).toBe('What-if · Posted today');
    expect(JSON.stringify(ui.getByTestId('whatif-today-start'))).toContain('Includes 1 what-if change recorded today.');
    // Day details for the what-if version is the engine's explanation, titled as a what-if
    await act(async () => { fireEvent.press(ui.getAllByTestId('whatif-day-details')[0]!); });
    expect(takeExplain()!.title.startsWith('What-if: ')).toBe(true);
    expect(mockRun).not.toHaveBeenCalled(); // nothing recorded
  });

  it('pending income today: labelled pending, not spendable (Safe to Spend unchanged)', async () => {
    const ui = await open();
    await add(ui, 'income', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '500'); fireEvent.press(ui.getByText('Pending')); });
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    expect(allText(ui)).toContain('What-if · Pending');
    expect(ui.getByTestId('whatif-pending-note')).toBeTruthy();
    expect(JSON.stringify(ui.getByTestId('whatif-row-sts'))).toContain('$0.00');
  });

  it('a planned change (from Can I afford this?, dated later) is Planned and offers no posted/pending choice', async () => {
    setWhatIfSeed({ id: 'afford', kind: 'purchase', accountId: C, date: '2026-11-25', amountCents: 2500, label: whatIfRecordLabel('', 'purchase') });
    const ui = await render(<WhatIfScreen />);
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    expect(allText(ui)).toContain('What-if · Planned Nov 25');
    expect(JSON.stringify(ui.getByTestId('whatif-card-title'))).toContain('Purchase');
    await act(async () => { fireEvent.press(ui.getByTestId('whatif-edit')); });
    expect(ui.queryByTestId('whatif-status')).toBeNull(); // D3
  });

  it('transfer, skip, change amount; a move to the same date is rejected without adding anything', async () => {
    const ui = await open();
    await add(ui, 'transfer', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '50'); });
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(1));
    await add(ui, 'skip', () => {});
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(2));
    expect(allText(ui)).toContain('Skip Phone');
    // move: the new date starts at the occurrence's own date, which the API rejects ("Choose a different date.")
    await add(ui, 'move', () => {});
    await waitFor(() => expect(ui.getByTestId('whatif-form')).toBeTruthy());
    await waitFor(() => expect(allText(ui)).toContain('Choose a different date.'));
    await act(async () => { fireEvent.press(ui.getByText('Cancel')); });
    expect(ui.getAllByTestId('whatif-card')).toHaveLength(2);
    await add(ui, 'setAmount', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '12.34'); });
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(3));
    expect(allText(ui)).toContain('$12.34 on Dec 20');
    expect(ui.getAllByText('What-if · Scheduled item')).toHaveLength(2);
  });

  it('edit replaces in place; remove', async () => {
    const ui = await open();
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '10'); });
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(1));
    await act(async () => { fireEvent.press(ui.getByTestId('whatif-edit')); });
    await act(async () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '20'); });
    await act(async () => { fireEvent.press(ui.getByTestId('whatif-save')); });
    await waitFor(() => expect(allText(ui)).toContain('$20.00 · Checking'));
    expect(ui.getAllByTestId('whatif-card')).toHaveLength(1);
    await act(async () => { fireEvent.press(ui.getByTestId('whatif-remove')); });
    await waitFor(() => expect(ui.getByTestId('whatif-empty')).toBeTruthy());
    expect(ui.queryByTestId('whatif-result')).toBeNull();
  });

  it('when the real data changes underneath (the skipped bill gets paid), results are removed and the change is flagged', async () => {
    const ui = await open();
    await add(ui, 'skip', () => {});
    await waitFor(() => expect(ui.getByTestId('whatif-result')).toBeTruthy());
    mockData = applyOps(mockData, addTransaction(ctx(), { kind: 'expense', accountId: C, date: TODAY, amountCents: 6500, merchant: 'Phone', categoryId: null, occurrenceRef: { recurringId: phone, originalDate: '2026-11-20' } }).ops);
    await act(async () => { ui.rerender(<WhatIfScreen />); });
    expect(ui.queryByTestId('whatif-result')).toBeNull(); // never the old result
    await waitFor(() => expect(ui.getByTestId('whatif-invalid')).toBeTruthy());
    expect(JSON.stringify(ui.getByTestId('whatif-card'))).toContain('already recorded as paid');
  });

  it('never saves: the real workspace is unchanged and holds no what-if record', async () => {
    const before = JSON.stringify(mockData);
    const ui = await open();
    await add(ui, 'purchase', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '30'); });
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(1));
    await add(ui, 'transfer', () => { fireEvent.changeText(ui.getByTestId('whatif-amount'), '5'); });
    await waitFor(() => expect(ui.getAllByTestId('whatif-card')).toHaveLength(2));
    expect(JSON.stringify(mockData)).toBe(before);
    expect(before).not.toContain('sim_');
    expect(mockRun).not.toHaveBeenCalled();
    void S;
  });
});
