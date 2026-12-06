import { act, fireEvent, render, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { addPerson, applyOps as apply, createAccount, createHolding, defaultSettings, emptyWorkspace, netWorthView, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
let mockParams: { id?: string; owner?: string } = {};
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
import Household from '../app/manage/household';
import Accounts from '../app/manage/accounts';
import NetWorthScreen from '../app/net-worth';
import { ThemeProvider } from '../src/ui/theme';
import { ToastProvider } from '../src/ui/Toast';

/**
 * Phase 19b on mobile (component tests in Node; not a simulator or a device). Same setup as the web unit test
 * packages/data/test/phase19b-household.test.ts: Checking $5,000.00 (Alex), Visa owing $1,000.00 (Sam), a house worth
 * $300,000.00 and a mortgage of $250,000.00 (both shared). Today Nov 13, 2026.
 *   Alex $5,000.00 · Sam −$1,000.00 · Shared 300,000 − 250,000 = $50,000.00 · Everyone $54,000.00
 */
const NOW = Date.UTC(2026, 10, 13, 12);
let ids: { alex: string; sam: string };
function setup(withPeople = true): WorkspaceData {
  let n = 0;
  const ctx = (data: WorkspaceData, today = '2026-11-13', now = NOW): Ctx => ({ data, now, today, newId: (p) => `${p}_s${++n}` });
  let d = emptyWorkspace(defaultSettings(NOW));
  let alex: string | undefined, sam: string | undefined;
  if (withPeople) {
    const a = addPerson(ctx(d), 'Alex'); d = apply(d, a.ops); alex = a.person.id;
    const s = addPerson(ctx(d, '2026-11-13', NOW + 60_000), 'Sam'); d = apply(d, s.ops); sam = s.person.id;
    ids = { alex, sam };
  }
  d = apply(d, createAccount(ctx(d, '2026-09-01'), { name: 'Checking', type: 'checking', currentBalanceCents: 500000, ownerId: alex ?? null }).ops);
  d = apply(d, createAccount(ctx(d, '2026-09-01'), { name: 'Visa', type: 'credit_card', currentBalanceCents: 100000, ownerId: sam ?? null }).ops);
  d = apply(d, createHolding(ctx(d), { name: 'House', kind: 'home', valueCents: 30000000, date: '2026-10-15' }).ops);
  d = apply(d, createHolding(ctx(d), { name: 'Mortgage', kind: 'mortgage', valueCents: 25000000, date: '2026-10-15' }).ops);
  return d;
}

const text = (n: unknown): string => (n == null || typeof n === 'boolean' ? '' : typeof n === 'string' || typeof n === 'number' ? String(n) : Array.isArray(n) ? n.map(text).join('') : text((n as { children?: unknown }).children));
const press = async (el: Parameters<typeof fireEvent.press>[0]) => { await act(async () => { fireEvent.press(el); }); };
const wrap = (el: React.ReactElement) => <ThemeProvider preference="light"><ToastProvider>{el}</ToastProvider></ThemeProvider>;

beforeEach(() => { mockData = setup(); mockParams = {}; (router.push as jest.Mock).mockClear(); (router.back as jest.Mock).mockClear(); });

describe('Net worth by person', () => {
  it('Everyone, then each person and Shared, with the hand-worked totals', async () => {
    const ui = await render(wrap(<NetWorthScreen />));
    const filter = ui.getByTestId('nw-filter');
    expect(text(filter.children)).toContain('Everyone');
    expect(text(ui.getByTestId('nw-total'))).toBe('$54,000.00');
    await press(ui.getByText('Alex'));
    expect(text(ui.getByTestId('nw-total'))).toBe('$5,000.00');
    expect(text(ui.getByTestId('nw-whose'))).toBe('Net worth · Alex');
    expect(text(ui.getByTestId('nw-filter-note'))).toBe('Only accounts and assets that belong to Alex. Shared ones aren’t included or split.');
    await press(ui.getByText('Sam'));
    expect(text(ui.getByTestId('nw-total'))).toBe('−$1,000.00');
    await press(ui.getByText('Shared'));
    expect(text(ui.getByTestId('nw-total'))).toBe('$50,000.00');
  });

  it('without people: no filter and no owner words', async () => {
    mockData = setup(false);
    const ui = await render(wrap(<NetWorthScreen />));
    expect(ui.queryByTestId('nw-filter')).toBeNull();
    expect(JSON.stringify(ui.toJSON())).not.toContain('Shared');
  });

  it('Add while viewing Alex opens the form for Alex', async () => {
    const ui = await render(wrap(<NetWorthScreen />));
    await press(ui.getByText('Alex'));
    await press(ui.getByTestId('nw-add'));
    expect(router.push).toHaveBeenCalledWith({ pathname: '/holding', params: { owner: ids.alex } });
  });
});

describe('Owner on an asset', () => {
  it('a new vehicle for Alex worth $12,000.00: Alex 5,000 + 12,000 = $17,000.00', async () => {
    mockParams = { owner: ids.alex };
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByText('Vehicle'));
    await act(async () => { fireEvent.changeText(ui.getByTestId('nw-name'), 'Car'); fireEvent.changeText(ui.getByTestId('nw-value'), '12000'); });
    await press(ui.getByTestId('nw-save'));
    expect(mockData.holdings.find((h) => h.name === 'Car')!.ownerId).toBe(ids.alex);
    expect(netWorthView(mockData, '2026-11-13', ids.alex).netCents).toBe(1700000);
  });

  it('choosing Sam on the house moves $300,000.00 to Sam: −1,000 + 300,000 = $299,000.00', async () => {
    const house = mockData.holdings.find((h) => h.name === 'House')!;
    mockParams = { id: house.id };
    const ui = await render(wrap(<HoldingScreen />));
    await press(ui.getByText('Sam'));
    expect(mockData.holdings.find((h) => h.id === house.id)!.ownerId).toBe(ids.sam);
    expect(netWorthView(mockData, '2026-11-13', ids.sam).netCents).toBe(29900000);
  });
});

describe('Household screen', () => {
  it('is in More; adds a person; refuses a repeated name', async () => {
    const more = await render(wrap(<MoreTab />));
    await press(more.getByTestId('more-household'));
    expect(router.push).toHaveBeenCalledWith('/manage/household');
    const ui = await render(wrap(<Household />));
    expect(ui.getAllByTestId('household-person')).toHaveLength(2);
    await act(async () => { fireEvent.changeText(ui.getByTestId('household-name'), 'Jordan'); });
    await press(ui.getByTestId('household-add'));
    expect(mockData.people.map((p) => p.name)).toEqual(['Alex', 'Sam', 'Jordan']);
    await act(async () => { fireEvent.changeText(ui.getByTestId('household-name'), 'SAM'); });
    await press(ui.getByTestId('household-add'));
    expect(ui.getByText('Someone in your household already has that name.')).toBeTruthy();
    expect(mockData.people).toHaveLength(3);
  });

  it('removing Alex makes Checking shared: Shared 50,000 + 5,000 = $55,000.00', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { void buttons?.[1]?.onPress?.(); });
    const ui = await render(wrap(<Household />));
    await press(ui.getByLabelText('Remove Alex'));
    expect(spy.mock.calls[0]![0]).toBe('Remove Alex? Their accounts and assets become Shared. Nothing else changes.');
    expect(mockData.people.map((p) => p.name)).toEqual(['Sam']);
    expect(netWorthView(mockData, '2026-11-13', 'shared').netCents).toBe(5500000);
    spy.mockRestore();
  });
});

describe('Owner on an account', () => {
  it('the row says whose it is; "Belongs to…" then Sam moves Checking to Sam: −1,000 + 5,000 = $4,000.00', async () => {
    const chk = mockData.accounts.find((a) => a.name === 'Checking')!;
    const spy = jest.spyOn(Alert, 'alert').mockImplementation((_t, _m, buttons) => { void buttons?.find((b) => b.text === 'Belongs to…')?.onPress?.(); });
    const ui = await render(wrap(<Accounts />));
    expect(text(ui.getByTestId(`account-row-${chk.id}`))).toContain('· Alex');
    await press(ui.getByTestId(`account-row-${chk.id}`));
    await press(within(ui.getByTestId('account-owner')).getByText('Sam'));
    expect(mockData.accounts.find((a) => a.id === chk.id)!.ownerId).toBe(ids.sam);
    expect(netWorthView(mockData, '2026-11-13', ids.sam).netCents).toBe(400000);
    spy.mockRestore();
  });
});
