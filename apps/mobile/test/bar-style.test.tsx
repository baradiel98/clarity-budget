import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => {
  const ROUTES = ['index', 'transactions', 'budget', 'planning', 'reports', 'settings'].map((name) => ({ key: `${name}-k`, name }));
  const Tabs = ({ tabBar }: { tabBar: (p: unknown) => unknown }) => tabBar({ state: { index: 0, routes: ROUTES }, navigateToTab: jest.fn() });
  Tabs.Screen = () => null;
  return { router: { back: jest.fn(), push: jest.fn() }, Tabs, Stack: { Screen: () => null } };
});
let mockData: WorkspaceData;
const mockListeners = new Set<() => void>();
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockData),
    useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' }, lock: jest.fn(), wipe: jest.fn() }),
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
import { TopActions } from '../src/ui/Screen';

/**
 * Phase 19d on mobile (component tests in Node; not a simulator or a device, so Apple's Liquid Glass itself is not seen
 * here: in Node, Glass.tsx renders its non-iOS fallback). What is checked: the arrangement each style gives, and that
 * the setting in Preferences switches it.
 */
const labels = (ui: Awaited<ReturnType<typeof render>>) => ui.getAllByRole('button').map((b) => b.props.accessibilityLabel);

beforeEach(() => { mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12)); });

describe('bar style', () => {
  it('Liquid (no setting stored): More on the left in its own glass, Ask and Capture together in one pill; the tabs float in the capsule', async () => {
    expect(mockData.settings.barStyle).toBeUndefined();
    const top = await render(<TopActions />);
    expect(labels(top)).toEqual(['More', 'Ask Clarity', 'Clarity Capture']);
    expect(within(top.getByTestId('top-pill')).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Ask Clarity', 'Clarity Capture']);
    expect(top.queryByTestId('top-name')).toBeNull();
    await top.unmount();
    const bar = await render(<TabsLayout />);
    expect(bar.queryByTestId('tab-classic')).toBeNull();
    expect(bar.getAllByRole('tab')).toHaveLength(5);
    await bar.unmount();
  });

  it('Classic: the app name, then Ask, Capture and More; the tabs sit in a solid bar across the bottom edge (home indicator inside it)', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'classic' } };
    const top = await render(<TopActions />);
    expect(top.getByTestId('top-name').props.children).toBe('Clarity');
    expect(labels(top)).toEqual(['Ask Clarity', 'Clarity Capture', 'More']);
    expect(top.queryByTestId('top-pill')).toBeNull();
    await top.unmount();
    const bar = await render(<TabsLayout />);
    const solid = bar.getByTestId('tab-classic', { includeHiddenElements: true });
    expect(solid.props.style).toMatchObject({ height: 64 + 34, paddingBottom: 34, borderTopWidth: 1 });
    expect(bar.getAllByRole('tab')).toHaveLength(5);
    await bar.unmount();
  });

  it('Preferences → Bar style switches between Liquid and Classic', async () => {
    const ui = await render(<Preferences />);
    const group = ui.getByLabelText('Bar style');
    expect(within(group).getAllByRole('radio').map((r) => r.props.accessibilityState.selected)).toEqual([true, false]); // Liquid chosen by default
    await act(async () => { fireEvent.press(within(group).getByText('Classic')); });
    expect(mockData.settings.barStyle).toBe('classic');
    expect(within(ui.getByLabelText('Bar style')).getAllByRole('radio').map((r) => r.props.accessibilityState.selected)).toEqual([false, true]);
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Bar style')).getByText('Liquid')); });
    expect(mockData.settings.barStyle).toBe('liquid');
    await ui.unmount();
  });
});
