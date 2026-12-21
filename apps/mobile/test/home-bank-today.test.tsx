import { fireEvent, render } from '@testing-library/react-native';
import { buildDemoWorkspace } from '@clarity/data';
import type { WorkspaceData } from '@clarity/shared';

jest.mock('expo-crypto', () => ({ getRandomBytes: (n: number) => new Uint8Array(require('node:crypto').randomBytes(n)) }));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('@react-native-community/datetimepicker', () => () => null);

import { HomeView, type HomeActions } from '../src/features/Home';
import { SAMPLE_NOW, SAMPLE_TODAY } from '../../../packages/data/test/fixtures/home-sample-nov13';

/**
 * Phase 19c on mobile (component tests in Node; not a simulator or a device). Sample data, Nov 13, 2026: Everyday
 * Checking $2,871.23 and Savings $5,200.00, nothing pending (the web e2e phase10m/phase19c checks the same figures).
 */
const noBackup = { due: false, reason: null };
const actions = (): HomeActions => ({ explain: jest.fn(), open: jest.fn(), add: jest.fn() });
const show = (data: WorkspaceData, a = actions()) => render(<HomeView data={data} today={SAMPLE_TODAY} backup={noBackup} actions={a} />);

describe('Your bank should show', () => {
  it('lists each bank account’s posted balance, then the card with what is owed, after the budgets (Phase 23); the link opens Balance by day', async () => {
    const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
    const a = actions();
    const ui = await show(data, a);
    const card = ui.getByTestId('bank-today');
    expect(card).toHaveTextContent('Your bank should show', { exact: false });
    const chk = data.accounts.find((x) => x.name === 'Everyday Checking')!;
    const sav = data.accounts.find((x) => x.name === 'Savings')!;
    expect(ui.getByTestId(`bank-today-${chk.id}`)).toHaveTextContent('Everyday Checking$2,871.23');
    expect(ui.getByTestId(`bank-today-${sav.id}`)).toHaveTextContent('Savings$5,200.00');
    const visa = data.accounts.find((x) => x.name === 'Visa Card')!;
    expect(ui.queryByTestId(`bank-today-${visa.id}`)).toBeNull(); // never as a bank balance
    expect(ui.getByTestId(`bank-card-${visa.id}`)).toHaveTextContent('Visa Card$253.41 owed', { exact: true });
    expect(ui.queryByTestId('bank-today-pending')).toBeNull();
    const json = JSON.stringify(ui.toJSON());
    const at = ['sts-card', 'home-budget', 'bank-today'].map((id) => json.indexOf(`"testID":"${id}"`));
    expect(at[0]).toBeGreaterThan(-1);
    expect(at[1]).toBeGreaterThan(at[0]!);
    expect(at[1]).toBeLessThan(at[2]!);
    await fireEvent.press(ui.getByTestId('bank-today-check'));
    expect(a.open).toHaveBeenCalledWith('/balance');
  });

  it('a pending $48.20 expense: posted 2,871.23 + 48.20 = $2,919.43, with "−$48.20 still pending" under the name', async () => {
    const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
    const chk = data.accounts.find((x) => x.name === 'Everyday Checking')!;
    const shell = data.transactions.find((t) => t.date === '2026-11-10' && t.merchant === 'Shell' && t.accountId === chk.id)!;
    expect(shell.amountCents).toBe(-4820);
    const withPending: WorkspaceData = { ...data, transactions: data.transactions.map((t) => (t.id === shell.id ? { ...t, status: 'pending' as const } : t)) };
    const ui = await show(withPending);
    expect(ui.getByTestId(`bank-today-${chk.id}`)).toHaveTextContent('Everyday Checking−$48.20 still pending$2,919.43');
  });
});
