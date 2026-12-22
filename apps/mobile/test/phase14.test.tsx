import { act, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)), digestStringAsync: async () => 'hash', CryptoDigestAlgorithm: { SHA256: 'SHA256' } }));
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, Stack: { Screen: () => null } }));
let mockData: WorkspaceData;
jest.mock('../src/state/session', () => ({
  useData: () => mockData,
  useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false }, biometric: { enabled: false, label: '' } }),
  useStore: () => ({ store: { undo: jest.fn() }, demo: false }),
  useRun: () => jest.fn(async () => ({ ok: true })),
}));

import Planning from '../app/(tabs)/planning';
import { ToastProvider } from '../src/ui/Toast';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';
import { openPlanning } from './openPlanning';

/**
 * Phase 14 (owner-approved combined design): Planning on mobile. Hand-checked (sample, Fri, Nov 13, 2026):
 * Electricity next Nov 18 → "In 5 days"; Rent next Dec 1 → "In 18 days"; paydays Nov 19 → "In 6 days", Dec 3 → "In 20 days".
 */
beforeEach(() => { mockData = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW); });

describe('Planning › how far away, in words', () => {
  it('next dates, paydays and the timeline days say how far away they are', async () => {
    const ui = await render(<ToastProvider><Planning /></ToastProvider>);
    await openPlanning(ui);
    await act(async () => {});
    expect(ui.getAllByText(/next Nov 18 · In 5 days/).length).toBeGreaterThan(0);
    expect(ui.getAllByText(/next Dec 1 · In 18 days/).length).toBeGreaterThan(0);
    const paydays = ui.getAllByTestId('payday-when').map((n) => n.props.children);
    expect(paydays.slice(0, 2)).toEqual(['In 6 days', 'In 20 days']);
    const days = ui.getAllByTestId('tl-day-when').map((n) => n.props.children);
    expect(days).toContain('In 5 days'); // Electricity's day, Nov 18
  });
});
