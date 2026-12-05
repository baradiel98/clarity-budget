import { act, fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { buildDemoWorkspace, updateSettings } from '@clarity/data';
import { dark, light, oled } from '@clarity/design-system';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
const mockRuns: unknown[] = [];
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => async (fn: (ctx: unknown) => unknown) => { mockRuns.push(fn({ data: mockData, now: Date.UTC(2026, 10, 13), today: '2026-11-13', newId: (p: string) => `${p}_1` })); return { ok: true }; },
}));

import Preferences from '../app/manage/preferences';
import { Card } from '../src/ui/Card';
import { Wash } from '../src/ui/Screen';
import { ThemeProvider, useTheme } from '../src/ui/theme';

/**
 * Phase 11A on mobile (component tests in Node; not a simulator or a device): the Budget First foundations.
 * Light, Dim (the default dark) and OLED come from the shared tokens; OLED applies only while the app is dark; groups
 * (Phase 18) have a soft shadow in Light and a hairline in dark; the page has no blue wash; Preferences › Dark style saves the choice.
 */
const style = (el: { props: { style?: unknown } }) => Object.assign({}, ...[el.props.style].flat(3).filter((s) => s && typeof s === 'object')) as Record<string, unknown>;
function Probe() { const t = useTheme(); return <Text testID="probe">{JSON.stringify({ bg: t.c.bg, surface: t.c.surface, scheme: t.scheme, oled: t.oled })}</Text>; }
const probe = async (preference: 'system' | 'light' | 'dark', darkStyle?: 'dim' | 'oled') => {
  const ui = await render(<ThemeProvider preference={preference} darkStyle={darkStyle}><Probe /></ThemeProvider>);
  const v = JSON.parse(String(ui.getByTestId('probe').props.children));
  await ui.unmount();
  return v;
};

describe('Light, Dim and OLED', () => {
  it('dark is Dim unless OLED is chosen; OLED never applies in Light', async () => {
    expect(await probe('dark')).toEqual({ bg: dark.bg, surface: dark.surface, scheme: 'dark', oled: false });
    expect(await probe('dark', 'dim')).toEqual({ bg: '#0C0F15', surface: '#141922', scheme: 'dark', oled: false }); // Phase 18: the web's Phase 17 Dim
    expect(await probe('dark', 'oled')).toEqual({ bg: '#000000', surface: oled.surface, scheme: 'dark', oled: true });
    expect(await probe('light', 'oled')).toEqual({ bg: light.bg, surface: '#FFFFFF', scheme: 'light', oled: false });
  });

  it('groups (Phase 18, the web\'s Phase 17 panels): Light one soft shadow and no outline; Dim and OLED a hairline in the border colour and no shadow; 14 pt corners', async () => {
    for (const [pref, ds, hair, border] of [['light', undefined, false, undefined], ['dark', 'dim', true, dark.border], ['dark', 'oled', true, oled.border]] as const) {
      const ui = await render(<ThemeProvider preference={pref} darkStyle={ds}><Card testID="g"><Text>x</Text></Card></ThemeProvider>);
      const st = style(ui.getByTestId('g'));
      expect(st.shadowOpacity).toBe(hair ? undefined : 0.07);
      expect(st.borderRadius).toBe(14);
      expect(st.borderWidth === 1).toBe(hair);
      expect(st.borderColor).toBe(border);
      await ui.unmount();
    }
  });

  it('the page has no blue wash any more (system grey ground)', async () => {
    const ui = await render(<ThemeProvider preference="light"><Wash /></ThemeProvider>);
    expect(ui.toJSON()).toBeNull();
  });
});

describe('Preferences › Dark style', () => {
  beforeEach(() => { mockData = buildDemoWorkspace('2026-11-13', Date.UTC(2026, 10, 13)); mockRuns.length = 0; });

  it('shows Dim and OLED (Dim selected when unset); choosing OLED saves darkStyle: oled and nothing else', async () => {
    const ui = await render(<Preferences />);
    const dim = ui.getByRole('radio', { name: 'Dim' });
    const ol = ui.getByRole('radio', { name: 'OLED' });
    expect([dim.props.accessibilityState?.selected ?? dim.props.accessibilityState?.checked, ol.props.accessibilityState?.selected ?? ol.props.accessibilityState?.checked]).toEqual([true, false]);
    await act(async () => { fireEvent.press(ol); });
    const ctx = { data: mockData, now: Date.UTC(2026, 10, 13), today: '2026-11-13', newId: (p: string) => `${p}_1` };
    expect(mockRuns).toEqual([updateSettings(ctx, { darkStyle: 'oled' })]);
    expect((mockRuns[0] as { value: { darkStyle: string; theme: string } }[])[0]!.value).toMatchObject({ darkStyle: 'oled', theme: mockData.settings.theme });
  });
});
