import { useSyncExternalStore } from 'react';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { engineInput, MemoryAdapter, onboard, saveCaptured, WorkspaceStore, type CapturedBatch, type CaptureItem } from '@clarity/data';
import { computeSafeToSpend } from '@clarity/engine';
import { OCCURRENCE_WEAK_HINT } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));

import { provider } from '../src/platform/crypto';
import { CaptureView, type CaptureViewProps } from '../src/features/Capture';
import { captureStore } from '../src/state/capture';

/**
 * Phase 9A (audit H1) on mobile (component test in Node with a real encrypted store; not a device): Capture offers the
 * scheduled payment a draft records, as the web and the Add form do. The audit case: Checking $3,000, Rent $1,450 due
 * monthly on the 15th, today Nov 15 → Safe to Spend $100; "Rent $1,450 today" linked → still $100 (counted once);
 * unticked → −$1,350 (counted twice, the old behaviour, now only when the user says it isn't the rent).
 */
jest.setTimeout(120_000);
const TODAY = '2026-11-15';
const NOW = Date.UTC(2026, 10, 15, 15);

/** The records as they are now, as in the app. */
function Live({ store, approve }: { store: WorkspaceStore; approve: CaptureViewProps['approve'] }) {
  const data = useSyncExternalStore((cb) => store.subscribe(cb), () => store.data);
  return <CaptureView data={data} today={TODAY} approve={approve} onAddManually={jest.fn()} />;
}

async function setUp() {
  captureStore.clear();
  const { store } = await WorkspaceStore.create(new MemoryAdapter(), provider, 'correct horse battery', { withRecoveryKey: false, now: NOW });
  await store.apply(onboard(store.ctx(NOW, '2026-11-01'), { checkingBalanceCents: 300000, bill: { name: 'Rent', amountCents: 145000, date: '2026-11-15', monthly: true } }));
  const approve = jest.fn(async (inputs: CaptureItem[], batch: CapturedBatch<unknown>) => { const saved = saveCaptured(store.ctx(NOW, TODAY), inputs); batch.ids = saved.ids; await store.apply(saved.ops); return null; });
  const ui = await render(<Live store={store} approve={approve} />);
  const prepare = async (text: string) => {
    await fireEvent.changeText(ui.getByTestId('capture-text'), text);
    await fireEvent.press(ui.getByTestId('capture-read'));
  };
  return { store, ui, prepare, approve };
}
const sts = (s: WorkspaceStore) => computeSafeToSpend(engineInput(s.data, TODAY)).cents;
const checkbox = (ui: Awaited<ReturnType<typeof setUp>>['ui']) => within(ui.getByTestId('capture-occurrence')).getByRole('checkbox');

describe('Capture links a scheduled payment (mobile)', () => {
  it('strong: "Rent $1,450" is offered ticked; saved linked; Safe to Spend counts the rent once ($100)', async () => {
    const { store, ui, prepare } = await setUp();
    expect(sts(store)).toBe(10000);
    await prepare('Rent $1,450 today');
    await ui.findAllByTestId('draft');
    expect(within(ui.getByTestId('capture-occurrence')).getByText('This pays Rent due Nov 15, so it won’t be counted again in your forecast.')).toBeTruthy();
    expect(checkbox(ui).props.accessibilityState).toMatchObject({ checked: true });
    expect(within(ui.getByTestId('capture-occurrence')).queryByText(OCCURRENCE_WEAK_HINT)).toBeNull();
    await act(async () => { fireEvent.press(ui.getByTestId('approve-all')); });
    const tx = store.data.transactions.find((t) => t.provenance.source === 'capture')!;
    expect(tx.occurrenceRef?.originalDate).toBe('2026-11-15');
    expect(sts(store)).toBe(10000);
  });

  it('the user unticks it: saved without a link (counted twice: −$1,350), exactly what they chose', async () => {
    const { store, ui, prepare } = await setUp();
    await prepare('Rent $1,450 today');
    await ui.findAllByTestId('draft');
    await act(async () => { fireEvent.press(checkbox(ui)); });
    expect(checkbox(ui).props.accessibilityState).toMatchObject({ checked: false });
    await act(async () => { fireEvent.press(ui.getByTestId('approve-all')); });
    expect(store.data.transactions.find((t) => t.provenance.source === 'capture')!.occurrenceRef).toBeUndefined();
    expect(sts(store)).toBe(-135000);
  });

  it('weak (amount and date only): offered unticked with the weak hint; ticking it links', async () => {
    const { store, ui, prepare } = await setUp();
    await prepare('Paid $1,450 to Landlord today');
    await ui.findAllByTestId('draft');
    expect(checkbox(ui).props.accessibilityState).toMatchObject({ checked: false });
    expect(within(ui.getByTestId('capture-occurrence')).getByText(OCCURRENCE_WEAK_HINT)).toBeTruthy();
    await act(async () => { fireEvent.press(checkbox(ui)); });
    await act(async () => { fireEvent.press(ui.getByTestId('approve-all')); });
    expect(store.data.transactions.find((t) => t.provenance.source === 'capture')!.occurrenceRef?.originalDate).toBe('2026-11-15');
    expect(sts(store)).toBe(10000);
  });

  it('no match: nothing offered', async () => {
    const { ui, prepare } = await setUp();
    await prepare('Coffee $5 today');
    await ui.findAllByTestId('draft');
    expect(ui.queryByTestId('capture-occurrence')).toBeNull();
  });
});
