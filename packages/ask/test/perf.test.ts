import { describe, expect, it } from 'vitest';
import { addDays, type Transaction, type WorkspaceData } from '@clarity/shared';
import { answer, ask, validateResponse, type Query } from '../src';
import { askWorkspace, ctxOf, TODAY } from './fixture';

/**
 * Phase 7A: the query types that scan the records, on a workspace with 20,000 more transactions (two years, 300 payees,
 * both USD accounts and the card, splits, refunds and transfers). Each answer must also pass validation (the validator
 * re-derives every component). Ceilings are generous for slow machines; the measured medians are printed.
 */
function big(): WorkspaceData {
  const d = askWorkspace();
  const extra: Transaction[] = [];
  const cats = ['groc', 'dining', 'house', 'coffee', 'util'];
  for (let i = 0; i < 20000; i++) {
    const date = addDays(TODAY, -1 - (i % 730));
    const account = i % 3 === 0 ? 'card' : i % 3 === 1 ? 'chk' : 'joint';
    const kind: Transaction['kind'] = i % 50 === 0 ? 'refund' : i % 40 === 0 ? 'income' : 'expense';
    const cents = 100 + ((i * 37) % 9000);
    extra.push({
      id: `p${String(i).padStart(5, '0')}`, accountId: account, date, amountCents: kind === 'expense' ? -cents : cents, kind, status: i % 97 === 0 ? 'pending' : 'confirmed',
      merchant: `Store ${i % 300}`, categoryId: i % 11 === 0 ? null : cats[i % cats.length]!, notes: '', provenance: { source: 'import', rawDescription: `POS STORE ${i % 300}` }, createdAt: 1000 + i, updatedAt: 0,
      ...(i % 13 === 0 && kind === 'expense' ? { categoryId: null, splits: [{ categoryId: 'groc', amountCents: -Math.floor(cents / 2) }, { categoryId: 'house', amountCents: -(cents - Math.floor(cents / 2)) }] } : {}),
    } as Transaction);
  }
  return { ...d, transactions: [...d.transactions, ...extra] };
}

const data = big();
const ctx = ctxOf(data);
const year = { from: '2025-11-18', to: TODAY, label: 'the last 12 months' };
const CASES: [string, string | Query, number][] = [
  ['spending, one category, a year', { intent: 'spending', period: year, filters: { categoryId: 'groc' }, currency: 'USD', measure: 'spending' }, 3000],
  ['spending, one payee, a year (by question)', 'How much did I spend at Store 7 since Nov 18, 2025 in dollars?', 3000],
  ['spending by payee, a year', { intent: 'spending_by', period: year, by: 'payee', currency: 'USD' }, 8000],
  ['spending by category, a year', { intent: 'spending_by', period: year, by: 'category', currency: 'USD' }, 5000],
  ['monthly history, 12 months', { intent: 'monthly_history', months: 12, currency: 'USD' }, 5000],
  ['compare two months', { intent: 'compare', a: { from: '2026-10-01', to: '2026-10-31', label: 'October 2026' }, b: { from: '2026-09-01', to: '2026-09-30', label: 'September 2026' }, filters: {}, currency: 'USD', measure: 'spending' }, 3000],
  ['find transactions by text', { intent: 'find_transactions', filters: {}, text: 'store 42', type: 'all' }, 3000],
  ['largest purchases, a year', { intent: 'largest', period: year, filters: {}, currency: 'USD', limit: 10 }, 3000],
  ['count and average, a year', { intent: 'count_average', period: year, filters: { payeeKey: 'store 7' }, currency: 'USD' }, 3000],
  ['budget for this month', { intent: 'budget', month: '2026-11' }, 3000],
  ['historical balance', { intent: 'balance_on', date: '2026-01-15', scope: { kind: 'cash' } }, 3000],
  ['Safe to Spend', { intent: 'safe_to_spend' }, 5000],
  ['What-if purchase', { intent: 'what_if', edits: [{ id: 'w', kind: 'purchase', accountId: 'chk', date: TODAY, amountCents: 5000, label: 'Purchase' }] }, 10000],
];

describe('20,000 transactions', () => {
  it('each query type answers within its ceiling and passes validation', () => {
    const report: string[] = [];
    for (const [label, q, ceiling] of CASES) {
      const run = () => (typeof q === 'string' ? ask(q, ctx) : answer(q, ctx));
      const first = run();
      expect([label, first.type]).toEqual([label, 'answer']);
      expect([label, validateResponse(first, data).issues]).toEqual([label, []]);
      const times: number[] = [];
      for (let i = 0; i < 3; i++) { const t0 = performance.now(); run(); times.push(performance.now() - t0); }
      const median = times.sort((a, b) => a - b)[1]!;
      report.push(`${label}: ${median.toFixed(0)} ms`);
      expect([label, median < ceiling]).toEqual([label, true]);
    }
    process.stdout.write(`\nAsk Clarity, 20,000 extra transactions (median of 3):\n  ${report.join('\n  ')}\n`);
  }, 300_000);
});
