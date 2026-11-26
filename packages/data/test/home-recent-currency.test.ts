import { describe, expect, it } from 'vitest';
import { formatCents, type WorkspaceData } from '@clarity/shared';
import { buildHomeView, recentRow, recentRowCurrency } from '../src';
import { buildMixedCurrencyWorkspace } from './fixtures/mixed-currency';

/**
 * Phase 9P (audit L1): Home's recent transactions are shown in each transaction's own account currency (both apps use
 * `recentRowCurrency`), never converted. Mixed workspace: USD (base) and EUR accounts; today Thu, Nov 19, 2026
 * (packages/data/test/fixtures/mixed-currency.ts). Expected strings are hand-written from the fixture's amounts.
 */
const TODAY = '2026-11-19';
const shown = (data: WorkspaceData) => {
  const v = buildHomeView(data, TODAY);
  return v.recent.map((t) => {
    const r = recentRow(t, undefined);
    return [t.date, r.title, formatCents(r.cents, recentRowCurrency(t, data.accounts, data.settings.baseCurrency), { sign: r.sign })];
  });
};

describe('Home recent transactions: the account currency', () => {
  it('a mixed list: each row in its own account currency; transfers once from the sending side; refunds signed; amounts unchanged', () => {
    const data = buildMixedCurrencyWorkspace();
    expect(data.settings.baseCurrency).toBe('USD');
    expect(shown(data)).toEqual([
      ['2026-11-15', 'Café', '−€25.00'], // EUR checking, pending expense
      ['2026-11-14', 'Bistro', '−$45.00'], // USD checking, pending expense
      ['2026-11-13', 'Transfer', '€400.00'], // EUR checking → EUR savings, shown once, unsigned
      ['2026-11-12', 'Transfer', '$500.00'], // USD checking → USD savings
      ['2026-11-11', 'Markt', '+€50.00'], // EUR refund
      ['2026-11-10', 'Market', '+$20.00'], // USD refund
    ]);
    // the integer cents are the stored ones: only the currency label differs
    const v = buildHomeView(data, TODAY);
    expect(v.recent.map((t) => recentRow(t, undefined).cents)).toEqual([-2500, -4500, 40000, 50000, 5000, 2000]);
  });

  it('a base-currency-only list is unchanged (every row in the base currency)', () => {
    const data = buildMixedCurrencyWorkspace();
    const usdOnly = { ...data, transactions: data.transactions.filter((t) => data.accounts.find((a) => a.id === t.accountId)?.currency === 'USD') };
    for (const [, , text] of shown(usdOnly)) expect(text).toMatch(/\$/);
  });

  it('an archived account keeps its currency; a missing account record falls back to the base currency (as Transactions does)', () => {
    const data = buildMixedCurrencyWorkspace();
    const eur = data.accounts.find((a) => a.currency === 'EUR')!;
    const archived = data.accounts.map((a) => (a.id === eur.id ? { ...a, archived: true } : a));
    expect(recentRowCurrency({ accountId: eur.id }, archived, 'USD')).toBe('EUR');
    expect(recentRowCurrency({ accountId: 'no_such_account' }, data.accounts, 'USD')).toBe('USD');
    expect(recentRowCurrency({ accountId: eur.id }, [], 'GBP')).toBe('GBP');
  });
});
