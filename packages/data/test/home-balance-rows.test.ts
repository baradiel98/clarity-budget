import { describe, expect, it } from 'vitest';
import { applyOps, balanceRows, buildHomeView, createAccount, updateAccount } from '../src';
import { Book } from './fixtures/settlement-harness';

/**
 * Phase 8F: the accounts listed on Home's balance card. Rows are the engine's own balance lines (nothing is added up
 * here); the expected values are worked out by hand from the balances entered below.
 */
const rows = (b: Book) => balanceRows(buildHomeView(b.data, b.today).dashboard.balances);

describe('balance card rows (Phase 8F)', () => {
  it('spendable accounts then cards; savings (not spendable) and another currency left out; the cash rows add up to the recorded balance', () => {
    const b = new Book(); b.at('2026-11-15');
    b.acct('Checking', 'checking', 120000);
    b.acct('Savings', 'savings', 500000); // not spendable by default: not in the recorded balance, not listed
    b.acct('Wallet', 'cash', 4550);
    b.acct('Visa', 'credit_card', 32000); // owes $320.00 (a card's balance is entered as the amount owed)
    const eur = createAccount(b.ctx(), { name: 'Euro account', type: 'checking', currentBalanceCents: 90000 }).account;
    b.data = applyOps(b.data, [{ t: 'put', table: 'accounts', value: { ...eur, currency: 'EUR' } }]);
    const r = rows(b);
    expect(r.rows.map((x) => [x.name, x.kind, x.cents])).toEqual([['Checking', 'cash', 120000], ['Wallet', 'cash', 4550], ['Visa', 'card', 32000]]);
    expect(r.more).toBe(0);
    expect(r.rows.map((x) => x.pendingCents)).toEqual([0, 0, 0]); // nothing pending yet
    const v = buildHomeView(b.data, b.today).dashboard.balances;
    expect(v.availableCashCents).toBe(124550); // 1,200.00 + 45.50
    expect(v.cardOwedCents).toBe(32000);
  });

  it('one account alone is not listed (it would repeat the figure above it)', () => {
    const b = new Book(); b.at('2026-11-15');
    b.acct('Checking', 'checking', 120000);
    b.acct('Savings', 'savings', 500000);
    expect(rows(b)).toEqual({ rows: [], more: 0 });
  });

  it('at most five rows; the rest are counted; a card in credit shows a negative amount owed', () => {
    const b = new Book(); b.at('2026-11-15');
    for (let i = 1; i <= 5; i++) b.acct(`Account ${i}`, 'checking', i * 1000);
    b.acct('Card A', 'credit_card', -2500); // in credit by $25.00
    b.acct('Card B', 'credit_card', 1000); // owes $10.00
    const r = rows(b);
    expect(r.rows.map((x) => x.name)).toEqual(['Account 1', 'Account 2', 'Account 3', 'Account 4', 'Account 5']);
    expect(r.more).toBe(2);
    expect(balanceRows(buildHomeView(b.data, b.today).dashboard.balances, 10).rows.slice(5).map((x) => [x.name, x.cents])).toEqual([['Card A', -2500], ['Card B', 1000]]);
  });

  it('an archived account is not listed unless it is a card that still owes money (as in the total)', () => {
    const b = new Book(); b.at('2026-11-15');
    b.acct('Checking', 'checking', 120000);
    const old = b.acct('Old checking', 'checking', 3000);
    const card = b.acct('Old card', 'credit_card', 5000); // still owes $50.00
    b.data = applyOps(b.data, [...updateAccount(b.ctx(), old, { archived: true }), ...updateAccount(b.ctx(), card, { archived: true })]);
    expect(rows(b).rows.map((x) => [x.name, x.kind, x.cents, x.archived])).toEqual([['Checking', 'cash', 120000, false], ['Old card', 'card', 5000, true]]);
  });

  it('pending activity already in an account is carried on its row: −$40.00 on checking; a $20.00 pending card charge adds to what is owed', () => {
    const b = new Book(); b.at('2026-11-15');
    const chk = b.acct('Checking', 'checking', 120000);
    const visa = b.acct('Visa', 'credit_card', 32000);
    b.add({ kind: 'expense', accountId: chk, date: '2026-11-15', amountCents: 4000, merchant: 'Garage', categoryId: null, status: 'pending' });
    b.add({ kind: 'expense', accountId: visa, date: '2026-11-15', amountCents: 2000, merchant: 'Cafe', categoryId: null, status: 'pending' });
    expect(rows(b).rows.map((x) => [x.name, x.cents, x.pendingCents])).toEqual([['Checking', 116000, -4000], ['Visa', 34000, 2000]]); // 1,200 − 40; 320 + 20 owed
  });
});
