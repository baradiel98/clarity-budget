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
import { TopActions } from '../src/ui/Screen';
import { ToastProvider, useToast } from '../src/ui/Toast';
import { Pressable, StyleSheet, Text } from 'react-native';
import { lookScheme } from '@clarity/design-system';
import { ThemeProvider, rgba } from '../src/ui/theme';

/** Phase 27: Daybreak, the default colour. */
const light = lookScheme('daybreak', 'light');

/**
 * Phase 19d on mobile (component tests in Node; not a simulator or a device, so Apple's Liquid Glass itself is not seen
 * here: the test renderer takes Glass.tsx's iOS 26 path, so only the requested glass style is checked). What is checked: the arrangement each style gives, and that
 * the setting in Preferences switches it.
 */
const labels = (ui: Awaited<ReturnType<typeof render>>) => ui.getAllByRole('button').map((b) => b.props.accessibilityLabel);

beforeEach(() => { mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13, 12)); });

describe('bar style', () => {
  it('Phase 25b: no setting stored means Clear (the clear glass, no solid bar)', async () => {
    expect(mockData.settings.barStyle).toBeUndefined();
    const top = await render(<TopActions title="Budget" />);
    expect(top.getByTestId('top-pill').props.glassEffectStyle).toBe('clear');
    expect(top.queryByTestId('top-name')).toBeNull();
    await top.unmount();
    const bar = await render(<TabsLayout />);
    expect(bar.getByTestId('tab-clear', { includeHiddenElements: true }).props.glassEffectStyle).toBe('clear');
    expect(bar.queryByTestId('tab-classic', { includeHiddenElements: true })).toBeNull();
    await bar.unmount();
  });

  it('Liquid (chosen): More on the left in its own glass, Ask and Capture together in one pill; the tabs float in the capsule', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'liquid' } };
    const top = await render(<TopActions />);
    expect(labels(top)).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
    expect(within(top.getByTestId('top-pill')).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Ask Clarity', 'Clarity Capture']);
    expect(top.getByTestId('top-pill').props.glassEffectStyle).toBe('regular'); // Phase 19f: Liquid keeps the regular glass
    expect(top.queryByTestId('top-name')).toBeNull();
    await top.unmount();
    const bar = await render(<TabsLayout />);
    expect(bar.queryByTestId('tab-classic')).toBeNull();
    expect(bar.getAllByRole('tab')).toHaveLength(5);
    await bar.unmount();
  });

  it('Classic: the screen’s title, then Ask, More and Add (Capture is under More); the tabs sit in a solid bar across the bottom edge (home indicator inside it)', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'classic' } };
    const top = await render(<TopActions title="Friday, Nov 13" />);
    expect(top.getByTestId('top-name').props.children).toBe('Friday, Nov 13');
    expect(labels(top)).toEqual(['Ask Clarity', 'More', 'Add Transaction']);
    expect(top.queryByTestId('top-pill')).toBeNull();
    await top.unmount();
    const bar = await render(<TabsLayout />);
    const solid = bar.getByTestId('tab-classic', { includeHiddenElements: true });
    expect(solid.props.style).toMatchObject({ height: 64 + 34, paddingBottom: 34, borderTopWidth: 1 });
    expect(bar.getAllByRole('tab')).toHaveLength(5);
    await bar.unmount();
  });

  it('Phase 19f, Clear: the Liquid arrangement; the capsule and the top glass ask for the clear glass', async () => {
    mockData = { ...mockData, settings: { ...mockData.settings, barStyle: 'clear' } };
    const top = await render(<TopActions />);
    expect(labels(top)).toEqual(['More', 'Ask Clarity', 'Clarity Capture', 'Add Transaction']);
    const pill = top.getByTestId('top-pill');
    expect(within(pill).getAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual(['Ask Clarity', 'Clarity Capture']);
    expect(pill.props.glassEffectStyle).toBe('clear'); // the test renderer takes the iOS 26 path: Apple's clear glass
    await top.unmount();
    const bar = await render(<TabsLayout />);
    expect(bar.queryByTestId('tab-classic')).toBeNull();
    expect(bar.getByTestId('tab-clear', { includeHiddenElements: true }).props.glassEffectStyle).toBe('clear');
    expect(bar.getAllByRole('tab')).toHaveLength(5);
    await bar.unmount();
  });

  it('Phase 19j: in Clear the chosen tab is a visible pill: 14 % accent in light, 72 % black in dark (Liquid keeps its light lens)', async () => {
    const lensOf = async (preference: 'light' | 'dark', barStyle: 'clear' | 'liquid') => {
      mockData = { ...mockData, settings: { ...mockData.settings, barStyle } };
      const ui = await render(<ThemeProvider preference={preference}><TabsLayout /></ThemeProvider>);
      const tabs = ui.getAllByRole('tab');
      await act(async () => { tabs.forEach((t, i) => { fireEvent(t, 'layout', { nativeEvent: { layout: { x: 6 + i * 60, y: 6, width: 60, height: 52 } } }); }); });
      const st = StyleSheet.flatten(ui.getByTestId('tab-lens', { includeHiddenElements: true }).props.style) as Record<string, unknown>;
      await ui.unmount();
      return st;
    };
    expect(rgba(light.accent, 0.14)).toBe('rgba(63, 42, 134, 0.14)'); // #3F2A86
    expect(await lensOf('light', 'clear')).toMatchObject({ backgroundColor: 'rgba(63, 42, 134, 0.14)', borderColor: 'rgba(63, 42, 134, 0.18)', shadowOpacity: 0 });
    expect(await lensOf('dark', 'clear')).toMatchObject({ backgroundColor: 'rgba(0,0,0,0.72)', borderColor: 'rgba(255,255,255,0.14)', shadowOpacity: 0 });
    expect(await lensOf('light', 'liquid')).toMatchObject({ borderColor: 'rgba(255,255,255,0.8)', shadowOpacity: 0.25 });
  });

  it('Preferences → Bar style switches between Clear, Liquid and Classic', async () => {
    const ui = await render(<Preferences />);
    const group = ui.getByLabelText('Bar style');
    const chosen = () => within(ui.getByLabelText('Bar style')).getAllByRole('radio').map((r) => r.props.accessibilityState.selected);
    expect(chosen()).toEqual([true, false, false]); // Phase 25b: Clear, first and chosen by default
    await act(async () => { fireEvent.press(within(group).getByText('Liquid')); });
    expect(mockData.settings.barStyle).toBe('liquid');
    expect(chosen()).toEqual([false, true, false]);
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Bar style')).getByText('Clear')); });
    expect(mockData.settings.barStyle).toBe('clear');
    expect(chosen()).toEqual([true, false, false]);
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Bar style')).getByText('Classic')); });
    expect(mockData.settings.barStyle).toBe('classic');
    expect(chosen()).toEqual([false, false, true]);
    await act(async () => { fireEvent.press(within(ui.getByLabelText('Bar style')).getByText('Liquid')); });
    expect(mockData.settings.barStyle).toBe('liquid');
    await ui.unmount();
  });

  it('Phase 19h: the toast is glass in the same style as the bars (clear glass in Clear, regular glass otherwise)', async () => {
    const Show = () => { const toast = useToast(); return <Pressable accessibilityRole="button" accessibilityLabel="show" onPress={() => toast({ message: 'Saved' })}><Text>show</Text></Pressable>; };
    for (const [style, id, glass] of [[undefined, 'toast-clear', 'clear'], ['classic', 'toast-glass', 'regular'], ['clear', 'toast-clear', 'clear'], ['liquid', 'toast-glass', 'regular']] as const) {
      mockData = { ...mockData, settings: { ...mockData.settings, barStyle: style } };
      const ui = await render(<ToastProvider><Show /></ToastProvider>);
      await act(async () => { fireEvent.press(ui.getByLabelText('show')); });
      expect(ui.getByTestId(id).props.glassEffectStyle).toBe(glass);
      expect(ui.getByText('Saved')).toBeTruthy();
      await ui.unmount();
    }
  });
});
