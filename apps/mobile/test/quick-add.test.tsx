import { act, fireEvent, render, within } from '@testing-library/react-native';
import { buildDemoWorkspace, type Ctx, type Op } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

/** Phase 30: Quick add and the pace line on the phone. Component tests in Node, not a simulator or a device. */
jest.mock('expo-haptics', () => ({ impactAsync: jest.fn(), notificationAsync: jest.fn(), selectionAsync: jest.fn(), ImpactFeedbackStyle: {}, NotificationFeedbackType: {} }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }), SafeAreaView: ({ children }: any) => children }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() }, usePreventRemove: jest.fn() }));
const TODAY = '2026-11-13';
let mockData: WorkspaceData;
let mockRefuse = false;
let mockN = 0;
const mockListeners = new Set<() => void>();
jest.mock('../src/state/session', () => {
  const React = require('react');
  const { applyOps: mockApply } = require('@clarity/data');
  const sub = (cb: () => void) => { mockListeners.add(cb); return () => mockListeners.delete(cb); };
  const store = { get data() { return mockData; }, undo: jest.fn(), onWorkspaceEvent: () => () => undefined, revision: () => 1 };
  return {
    useData: () => React.useSyncExternalStore(sub, () => mockData),
    useSession: () => ({ today: '2026-11-13', phase: { kind: 'ready', demo: false, store } }),
    useStore: () => ({ store, demo: false }),
    useRun: () => async (fn: (ctx: Ctx) => { ops: Op[] }) => {
      if (mockRefuse) return { ok: false, errors: [{ message: 'The latest data is now shown.' }] };
      mockData = mockApply(mockData, fn({ data: mockData, now: Date.UTC(2026, 10, 13, 12), today: '2026-11-13', newId: (p: string) => `${p}_q${++mockN}` }).ops);
      mockListeners.forEach((l) => l());
      return { ok: true };
    },
  };
});
import { router } from 'expo-router';
import AddScreen from '../app/add';
import { HomeView } from '../src/features/Home';
import { setAddPrefill } from '../src/state/nav';
import { ToastProvider } from '../src/ui/Toast';

type Ui = Awaited<ReturnType<typeof render>>;
const tap = (el: Parameters<typeof fireEvent.press>[0]) => act(async () => { await fireEvent.press(el); });
const keys = async (ui: Ui, s: string) => { for (const k of s) await tap(ui.getByLabelText(k === '.' ? 'Decimal point' : k)); };
const open = () => render(<ToastProvider><AddScreen /></ToastProvider>);
const save = (ui: Ui, name = 'Save') => tap(ui.getByRole('button', { name }));
beforeEach(() => { mockData = buildDemoWorkspace(TODAY, Date.UTC(2026, 10, 13, 12)); mockRefuse = false; setAddPrefill(null); (router.back as jest.Mock).mockClear(); });

it('amount, category, Save: one confirmed expense today; what is missing is asked for first', async () => {
  const ui = await open();
  const n = mockData.transactions.length;
  await save(ui);
  expect(ui.getByRole('alert')).toHaveTextContent('Enter an amount greater than zero.');
  await keys(ui, '12.40');
  await save(ui);
  expect(ui.getByRole('alert')).toHaveTextContent('Choose a category, or type where you spent it.');
  await tap(ui.getByTestId('qa-cat-cat_groceries'));
  expect(ui.getByTestId('qa-cat-cat_groceries').props.accessibilityState).toEqual({ selected: true });
  await save(ui);
  expect(mockData.transactions).toHaveLength(n + 1);
  expect(mockData.transactions.at(-1)).toMatchObject({ kind: 'expense', amountCents: -1240, categoryId: 'cat_groceries', merchant: 'Groceries', date: TODAY, status: 'confirmed' });
  expect(router.back).toHaveBeenCalledTimes(1);
});

it('the same expense again is asked about before it is saved', async () => {
  let ui = await open();
  await keys(ui, '12.40'); await tap(ui.getByTestId('qa-cat-cat_groceries')); await save(ui);
  await ui.unmount();
  const n = mockData.transactions.length;
  ui = await open();
  await keys(ui, '12.40'); await tap(ui.getByTestId('qa-cat-cat_groceries')); await save(ui);
  expect(mockData.transactions).toHaveLength(n);
  expect(ui.getByRole('alert')).toHaveTextContent('A very similar transaction is already recorded. Save it anyway?');
  await save(ui, 'Save anyway');
  expect(mockData.transactions).toHaveLength(n + 1);
});

it('a refused save keeps everything typed and stays open', async () => {
  const ui = await open();
  await keys(ui, '9'); await tap(ui.getByTestId('qa-cat-cat_groceries'));
  mockRefuse = true;
  await save(ui);
  expect(ui.getByRole('alert')).toHaveTextContent('The latest data is now shown.');
  expect(router.back).not.toHaveBeenCalled();
  mockRefuse = false;
  await save(ui);
  expect(mockData.transactions.at(-1)!.amountCents).toBe(-900);
});

it('More options and Income open the full form with what was typed', async () => {
  let ui = await open();
  await keys(ui, '8');
  await act(async () => { await fireEvent.changeText(ui.getByTestId('qa-where'), 'Corner Cafe'); });
  await tap(ui.getByTestId('qa-notes'));
  await act(async () => { await fireEvent.changeText(ui.getByLabelText('Notes'), 'with Sam'); });
  await tap(ui.getByTestId('qa-more'));
  expect(ui.queryByTestId('quick-add')).toBeNull();
  expect(ui.getByDisplayValue('Corner Cafe')).toBeTruthy();
  expect(ui.getByDisplayValue('with Sam')).toBeTruthy();
  expect(ui.getByText('$8.00')).toBeTruthy();
  await ui.unmount();
  ui = await open();
  await keys(ui, '40');
  await tap(ui.getByRole('radio', { name: 'Income' }));
  expect(ui.getByRole('radio', { name: 'Income' }).props.accessibilityState).toEqual({ selected: true });
  expect(ui.getByText('$40.00')).toBeTruthy();
});

it('anything prefilled opens the full form, and so does a workspace without accounts', async () => {
  setAddPrefill({ kind: 'expense', amountCents: 500 });
  let ui = await open();
  expect(ui.queryByTestId('quick-add')).toBeNull();
  await ui.unmount();
  mockData = { ...mockData, accounts: [], transactions: [], recurring: [] };
  ui = await open();
  expect(ui.queryByTestId('quick-add')).toBeNull();
});

it('Home: the pace line opens into weeks and closes; without budgets it is not there', async () => {
  const home = () => render(<HomeView data={mockData} today={TODAY} backup={{ due: false, reason: null }} actions={{ explain: jest.fn(), open: jest.fn(), add: jest.fn() }} />);
  let ui = await home();
  const head = ui.getByTestId('pace-head');
  expect(head.props.accessibilityLabel).toMatch(/^(Spending fast|On pace|Room to spare|Over your budgets|Budgets used up), /);
  expect(ui.queryByTestId('pace-body')).toBeNull();
  await tap(head);
  expect(ui.getByTestId('weekly-bars')).toBeTruthy();
  await tap(ui.getByTestId('pace-head'));
  expect(ui.queryByTestId('pace-body')).toBeNull();
  await ui.unmount();
  mockData = { ...mockData, categories: mockData.categories.map((x) => ({ ...x, budgetCents: null })) };
  ui = await home();
  expect(ui.queryByTestId('pace-line')).toBeNull();
});

it('Home: a week opens into what made it up; it adds up to the bar and a purchase opens in Edit', async () => {
  const actions = { explain: jest.fn(), open: jest.fn(), add: jest.fn() };
  const ui = await render(<HomeView data={mockData} today={TODAY} backup={{ due: false, reason: null }} actions={actions} />);
  await tap(ui.getByTestId('pace-head'));
  const weeks = () => ui.getAllByTestId('weekly-row').filter((w) => w.props.accessibilityState?.expanded !== undefined);
  expect(weeks()).toHaveLength(2); // only weeks with spending open
  expect(ui.queryByTestId('week-card')).toBeNull();
  const sum = () => [...ui.getAllByTestId('week-category'), ...ui.queryAllByTestId('week-rest')].reduce((n, row) => {
    const shown = within(row).getAllByText(/\$/).at(-1)!;
    return n + Math.round(Number(String([shown.props.children].flat().join('')).replace(/[^\d.]/g, '')) * 100);
  }, 0);
  await tap(weeks()[0]!);
  expect(weeks()[0]!.props.accessibilityState.expanded).toBe(true);
  expect(sum()).toBe(155157); // the web's e2e/week-card.spec.ts checks the same week and amount
  await tap(ui.getAllByTestId('week-purchase')[0]!);
  expect(actions.add).toHaveBeenCalledWith({ editId: expect.any(String) });
  await tap(weeks()[0]!);
  expect(ui.queryByTestId('week-card')).toBeNull();
});
