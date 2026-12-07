import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, type Ctx, type Op } from '@clarity/data';
import { setLocale, TERMS, type WorkspaceData } from '@clarity/shared';
import { Text } from 'react-native';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: async (k: string) => mockStore.get(k) ?? null,
  setItemAsync: async (k: string, v: string) => void mockStore.set(k, v),
  deleteItemAsync: async (k: string) => void mockStore.delete(k),
}));
jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
const mockNavigate = jest.fn();
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 0, routes: ROUTES }, navigateToTab: jest.fn() });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn(), navigate: (p: string) => mockNavigate(p) }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockData),
    useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false, store: { get data() { return mockData; } } }, biometric: { enabled: false, label: '' }, lock: jest.fn(), wipe: jest.fn() }),
    useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => Op[]) => {
      mockData = mockApply(mockData, fn({ data: mockData, now: Date.UTC(2026, 10, 13, 12), today: '2026-11-13', newId: (p: string) => `${p}_1` }));
      mockListeners.forEach((l) => l());
      return { ok: true };
    },
  };
});

import TabsLayout from '../app/(tabs)/_layout';
import Preferences from '../app/manage/preferences';
import { LanguageRoot } from '../src/state/language';

/**
 * Phase 20 on mobile (component tests in Node, not a device): Preferences → Language switches the app at once, keeps the
 * choice on the phone (SecureStore), returns to Preferences after the navigators are re-created, and the shared texts
 * imported by screens follow the language (the live bindings work through the app's Babel transform).
 */
beforeEach(() => {
  mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12));
  mockStore.clear();
  mockNavigate.mockClear();
});
afterEach(() => act(() => setLocale('en')));

const flush = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });

describe('language', () => {
  it('shared texts imported by the app follow the language (live bindings through Babel)', async () => {
    expect(TERMS.safeToSpend).toBe('Safe to Spend');
    await act(() => setLocale('es'));
    expect(TERMS.safeToSpend).toBe('Disponible para gastar');
    expect(TERMS.tabs.planning).toBe('Planificación');
  });

  it('Preferences → Español: the screen and tabs re-render in Spanish, the choice is saved, and it comes back to Preferences', async () => {
    const Probe = () => <Text testID="probe">{TERMS.safeToSpend}</Text>;
    const ui = await render(<LanguageRoot><Probe /><Preferences /><TabsLayout /></LanguageRoot>);
    await flush();
    expect(ui.getByTestId('probe').props.children).toBe('Safe to Spend');
    const chosen = (label: string) => within(ui.getByLabelText(label)).getAllByRole('radio').map((r) => r.props.accessibilityState.selected);
    expect(chosen('Language')).toEqual([true, false, false]); // System, English, Español
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Language')).getByText('Español')); });
    await flush();
    expect(ui.getByTestId('probe').props.children).toBe('Disponible para gastar');
    expect(chosen('Idioma')).toEqual([false, false, true]);
    expect(ui.getByLabelText('Tema')).toBeTruthy();
    expect(ui.getByText('Preferencias')).toBeTruthy();
    expect(ui.getAllByLabelText('Planificación', { includeHiddenElements: true }).length).toBeGreaterThan(0);
    expect(mockStore.get('clarity.language')).toBe('es');
    expect(mockNavigate).toHaveBeenCalledWith('/manage/preferences');
    // System removes the stored choice; Node's locale here is English, so the app is English again
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Idioma')).getByText('Sistema')); });
    await flush();
    expect(mockStore.has('clarity.language')).toBe(false);
    expect(ui.getByTestId('probe').props.children).toBe('Safe to Spend');
  });

  it('a stored choice applies at start, before anything is shown', async () => {
    mockStore.set('clarity.language', 'es');
    const seen: string[] = [];
    const Probe = () => { seen.push(TERMS.tabs.home); return <Text testID="probe">{TERMS.tabs.home}</Text>; };
    const ui = await render(<LanguageRoot><Probe /></LanguageRoot>);
    await flush();
    expect(ui.getByTestId('probe').props.children).toBe('Inicio');
    expect(seen).not.toContain('Home'); // nothing was shown in English first: it waits for the stored choice
  });
});
