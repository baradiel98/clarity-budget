import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { buildDemoWorkspace } from '@clarity/data';
import * as theme from '../src/ui/theme';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);

import { HomeView } from '../src/features/Home';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

describe('color helpers', () => {
  it('mixes colors like CSS color-mix', () => {
    expect(theme.mixHex('#000000', '#FFFFFF', 0.5)).toBe('#808080');
    expect(theme.rgba('#2559DB', 0.2)).toBe('rgba(37, 89, 219, 0.2)');
  });
});

/** V1 design foundation: the Home headline cards are plain surfaces, with no glow, tint, gradient or ambient light. */
describe('Home headline cards (V1)', () => {
  it('no glow helpers remain', () => {
    expect((theme as Record<string, unknown>).glowStyle).toBeUndefined();
    expect((theme as Record<string, unknown>).ambientGlow).toBeUndefined();
  });
  it('nothing on Home has a background image; the only shadow is the glass panels’ own (Phase 27), never a coloured glow', async () => {
    const ui = await render(<HomeView data={buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW)} today={SAMPLE_TODAY} backup={{ due: false, reason: null }} actions={{ explain: jest.fn(), open: jest.fn(), add: jest.fn() }} />);
    type Node = { props?: { style?: unknown }; children?: (Node | string)[] | null };
    const PANEL = 'inset 0px 1px 0px 0px rgba(255, 255, 255, 0.95), 0px 14px 34px -18px rgba(28, 25, 48, 0.3)';
    const styled: Record<string, unknown>[] = [];
    const walk = (n: Node | Node[] | string | null) => {
      if (!n || typeof n === 'string') return;
      if (Array.isArray(n)) { n.forEach(walk); return; }
      if (n.props?.style) styled.push(StyleSheet.flatten(n.props.style as never) as Record<string, unknown>);
      (n.children ?? []).forEach(walk);
    };
    walk(ui.toJSON() as Node | Node[]);
    expect(styled.length).toBeGreaterThan(10);
    expect(styled.filter((st) => st.backgroundImage !== undefined || (st.boxShadow !== undefined && st.boxShadow !== PANEL))).toEqual([]);
  });
});
