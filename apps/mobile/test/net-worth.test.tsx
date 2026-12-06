import { act, fireEvent, render } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { applyOps as apply, createAccount, createHolding, defaultSettings, emptyWorkspace, netWorthView, setHoldingValue, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockParams: { id?: string } = {};
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null }, useLocalSearchParams: () => mockParams }));
// A small in-memory store: commands are the real shared ones, applied with `applyOps`.
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
let mockN = 0;
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply, CommandError: MockCommandError } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockData),
    useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' }, lock: jest.fn(), wipe: jest.fn() }),
    useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => Op[] | { ops: Op[] }) => {
      try {
        const r = fn({ data: mockData, now: Date.UTC(2026, 10, 13, 12), today: '2026-11-13', newId: (p: string) => `${p}_t${++mockN}` });
        mockData = mockApply(mockData, Array.isArray(r) ? r : r.ops);
        mockListeners.forEach((l) => l());
        return { ok: true };
      } catch (e) {
        return { ok: false, errors: e instanceof MockCommandError ? (e as { issues: unknown }).issues : [{ field: 'form', message: String(e) }] };
      }
    },
  };
});

import { router } from 'expo-router';
import MoreTab from '../app/(tabs)/settings';
import HoldingScreen from '../app/holding';
import NetWorthScreen from '../app/net-worth';
import { ThemeProvider } from '../src/ui/theme';
import { ToastProvider } from '../src/ui/Toast';

/**
 * Phase 19a on mobile (component tests in Node; not a simulator or a device). The same hand-worked setup as
 * packages/data/test/phase19a-net-worth.test.ts: Checking $5,000.00 and Visa owing $1,000.00 (opened Sep 1), a house
 * worth $300,000.00 and a mortgage of $250,000.00 (values dated Oct 15). Today Nov 13, 2026.
 *   own 5,000 + 300,000 = $305,000.00; owe 1,000 + 250,000 = $251,000.00; net $54,000.00; cash minus cards $4,000.00.
 */
const NOW = Date.UTC(2026, 10, 13, 12);
let ids: { houseId: string; mortgageId: string };
function setup(): WorkspaceData {
  let n = 0;
  const ctx = (data: WorkspaceData, today = '2026-11-13'): Ctx => ({ data, now: NOW, today, newId: (p) => `${p}_s${++n}` });
  let d = emptyWorkspace(defaultSettings(NOW));
  d = apply(d, createAccount(ctx(d, '2026-09-01'), { name: 'Checking', type: 'checking', currentBalanceCents: 500000 }).ops);
  d = apply(d, createAccount(ctx(d, '2026-09-01'), { name: 'Visa', type: 'credit_card', currentBalanceCents: 100000 }).ops);
  const house = createHolding(ctx(d), { name: 'House', kind: 'home', valueCents: 30000000, date: '2026-10-15' });
  d = apply(d, house.ops);
  const mortgage = createHolding(ctx(d), { name: 'Mortgage', kind: 'mortgage', valueCents: 25000000, date: '2026-10-15' });
  d = apply(d, mortgage.ops);
  ids = { houseId: house.holding.id, mortgageId: mortgage.holding.id };
  return d;
}

const text = (n: unknown): string => (n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : text((n as { children?: unknown }).children));
const press = async (el: Parameters<typeof fireEvent.press>[0]) => { await act(async () => { fireEvent.press(el); }); };
const wrap = (el: React.ReactElement) => <ThemeProvider preference="light"><ToastProvider>{el}</ToastProvider></ThemeProvider>;

beforeEach(() => { mockData = setup(); mockParams = {}; (router.push as jest.Mock).mockClear(); (router.back as jest.Mock).mockClear(); });

describe('Net worth screen', () => {
  it('shows the hand-worked totals', async () => {
    const ui = await render(wrap(<NetWorthScreen />));
    expect(text(ui.getByTestId('nw-total'))).toBe('$54,000.00');
    expect(text(ui.getByTestId('nw-assets'))).toBe('$305,000.00');
    expect(text(ui.getByTestId('nw-debts'))).toBe('$251,000.00');
    expect(text(ui.getByTestId('nw-liquid'))).toBe('$4,000.00');
    // the trend starts Oct 15 (the latest first-known date) at the same $54,000.00
    expect(text(ui.getByTestId('nw-change'))).toBe('No change since Oct 15');
    expect(ui.getByTestId('nw-group-home')).toBeTruthy();
    expect(ui.getByTestId('nw-group-mortgage')).toBeTruthy();
    expect(ui.getByTestId('nw-note')).toBeTruthy();
  });

  // Phase 19e: the change as a chip with an arrow. Up: the house 300,000 → 310,000 on Nov 1, so 54,000 → 64,000.
  // Its green is #157F3F mixed 10 % toward black: (21, 127, 63) × 0.9 = (19, 114, 57) = #137239.
  it('the change is a chip: grey when flat, green when up, red when down; the words are unchanged', async () => {
    const chipColor = (ui: Awaited<ReturnType<typeof render>>) => ui.getByTestId('nw-change').props.style.color;
    let ui = await render(wrap(<NetWorthScreen />));
    expect(ui.getByTestId('nw-change-chip')).toBeTruthy();
    expect(chipColor(ui)).toBe('#4A5363'); // light secondary text
    await ui.unmount();
    const ctx = (): Ctx => ({ data: mockData, now: NOW, today: '2026-11-13', newId: (p) => `${p}_c${++mockN}` });
    const base = mockData;
    mockData = apply(base, setHoldingValue(ctx(), ids.houseId, 31000000, '2026-11-01'));
    ui = await render(wrap(<NetWorthScreen />));
    expect(text(ui.getByTestId('nw-total'))).toBe('$64,000.00');
    expect(text(ui.getByTestId('nw-change'))).toBe('Up $10,000.00 since Oct 15');
    expect(chipColor(ui)).toBe('#137239');
    await ui.unmount();
    mockData = apply(base, setHoldingValue({ ...ctx(), data: base }, ids.houseId, 29000000, '2026-11-01'));
    ui = await render(wrap(<NetWorthScreen />));
    expect(text(ui.getByTestId('nw-change'))).toBe('Down $10,000.00 since Oct 15');
    expect(chipColor(ui)).toBe('#C0261B');
    await ui.unmount();
  });

  it('is reached from More, first in the list', async () => {
    const ui = await render(wrap(<MoreTab />));
    const json = JSON.stringify(ui.toJSON());
    expect(json.indexOf('"testID":"more-net-worth"')).toBeGreaterThan(-1);
    expect(json.indexOf('"testID":"more-net-worth"')).toBeLessThan(json.indexOf('"testID":"more-ask"'));
    await press(ui.getByTestId('more-net-worth'));
    expect(router.push).toHaveBeenCalledWith('/net-worth');
  });

  it('a holding row opens its update screen; an account row does not', async () => {
    const ui = await render(wrap(<NetWorthScreen />));
    await press(ui.getByTestId(`nw-item-${ids.houseId}`));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/holding', params: { id: ids.houseId } });
    const checkingId = mockData.accounts.find((a) => a.name === 'Checking')!.id;
    expect(ui.getByTestId(`nw-item-${checkingId}`).props.accessibilityRole).toBeUndefined();
  });

  it('shows the empty state with no accounts or holdings', async () => {
    mockData = emptyWorkspace(defaultSettings(NOW));
    const ui = await render(wrap(<NetWorthScreen />));
    expect(ui.getByTestId('nw-empty')).toBeTruthy();
    expect(text(ui.getByTestId('nw-total'))).toBe('$0.00');
  });
});

describe('Add asset or debt', () => {
  it('adding a vehicle worth $12,000.00 raises net worth by exactly that', async () => {
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByText('Vehicle'));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-name'), 'Car'); fireEvent.changeText(ui.getByTestId('nw-value'), '12000'); });
    await press(ui.getByTestId('nw-save'));
    expect(router.back).toHaveBeenCalled();
    const car = mockData.holdings.find((h) => h.name === 'Car')!;
    expect(car).toMatchObject({ kind: 'vehicle', values: [{ date: '2026-11-13', cents: 1200000 }] });
    expect(netWorthView(mockData, '2026-11-13').netCents).toBe(5400000 + 1200000);
  });

  it('adding a $5,000.00 loan lowers net worth by exactly that', async () => {
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByText('Loan'));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-name'), 'Family'); fireEvent.changeText(ui.getByTestId('nw-value'), '5000'); });
    await press(ui.getByTestId('nw-save'));
    expect(netWorthView(mockData, '2026-11-13').netCents).toBe(5400000 - 500000);
  });

  it('a missing name is refused and nothing is added', async () => {
    const ui = await render(wrap(<HoldingScreen />));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-value'), '100'); });
    await press(ui.getByTestId('nw-save'));
    expect(ui.getByText('Give it a name.')).toBeTruthy();
    expect(mockData.holdings).toHaveLength(2);
    expect(router.back).not.toHaveBeenCalled();
  });
});

describe('Update', () => {
  it('a new value of $310,000.00 today raises net worth by $10,000.00 and keeps the history', async () => {
    mockParams = { id: ids.houseId };
    const ui = await render(wrap(<HoldingScreen />));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-update-value'), '310000'); });
    await press(ui.getByTestId('nw-value-save'));
    const house = mockData.holdings.find((h) => h.id === ids.houseId)!;
    expect(house.values).toEqual([expect.objectContaining({ date: '2026-10-15', cents: 30000000 }), expect.objectContaining({ date: '2026-11-13', cents: 31000000 })]);
    expect(netWorthView(mockData, '2026-11-13').netCents).toBe(5400000 + 1000000);
  });

  it('renames', async () => {
    mockParams = { id: ids.houseId };
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByTestId('nw-rename-open'));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-rename'), 'Our home'); });
    await press(ui.getByTestId('nw-rename-save'));
    expect(mockData.holdings.find((h) => h.id === ids.houseId)!.name).toBe('Our home');
  });

  it('Paid off counts the mortgage as $0 from today: net worth rises by $250,000.00', async () => {
    mockParams = { id: ids.mortgageId };
    const spy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { void buttons?.[1]?.onPress?.(); });
    const ui = await render(wrap(<HoldingScreen />));
    expect(ui.getByTestId('nw-close').props.accessibilityLabel ?? text(ui.getByTestId('nw-close'))).toContain('Paid off');
    await press(ui.getByTestId('nw-close'));
    expect(spy.mock.calls[0]![0]).toBe('Mark Mortgage as paid off? It will count as $0 from today. Its earlier amounts stay in your net worth history.');
    const v = netWorthView(mockData, '2026-11-13');
    expect(v.netCents).toBe(5400000 + 25000000);
    expect(v.closed.map((h) => h.name)).toEqual(['Mortgage']);
    spy.mockRestore();
  });

  it('Remove deletes it and all of its history', async () => {
    mockParams = { id: ids.houseId };
    const spy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { void buttons?.[1]?.onPress?.(); });
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByTestId('nw-remove'));
    expect(mockData.holdings.map((h) => h.name)).toEqual(['Mortgage']);
    // 54,000 − 300,000 = −246,000.00
    expect(netWorthView(mockData, '2026-11-13').netCents).toBe(5400000 - 30000000);
    spy.mockRestore();
  });
});
