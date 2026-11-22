import { it } from 'vitest';
import { merchantKey } from '@clarity/engine';
import { buildSpendingView, spendingAccountRecords, type SpendingInput } from '../src';
import { buildSpendingView as referenceView, spendingAccountRecords as referenceRecords } from '../test/fixtures/spending-reference';
import { largeAccounts, largeCategories, largeHistory } from '../test/fixtures/large-history';

/**
 * Phase 9B (audit H2): timings of buildSpendingView before (the frozen Phase 6D–9A implementation) and after, on the
 * generated history at 2,100 / 10,000 / 20,100 transactions. Prints a table; asserts nothing about time (machines
 * differ). Correctness is covered by test/spending-equivalence.test.ts.
 */
const TODAY = '2026-11-13';
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;
const time = (f: () => unknown, runs: number) => { f(); const out: number[] = []; for (let i = 0; i < runs; i++) { const t = performance.now(); f(); out.push(performance.now() - t); } return median(out); };
const name = (id: string) => largeAccounts.find((a) => a.id === id)?.name ?? 'Account';

it('buildSpendingView before and after', () => {
  const rows: string[] = ['size     | before (ms) | after (ms) | speed-up | records before / after (ms) | payee keys, one pass (ms) | payee groups, old pattern (ms)'];
  let prev: number | null = null;
  for (const n of [2100, 10000, 20100]) {
    const input: SpendingInput = { transactions: largeHistory(n, TODAY), accounts: largeAccounts, categories: largeCategories, today: TODAY, baseCurrency: 'USD' };
    const after = time(() => buildSpendingView(input), 7);
    const before = time(() => referenceView(input), n > 5000 ? 1 : 3);
    const usd = input.transactions.filter((t) => t.accountId !== 'eur');
    const recBefore = time(() => referenceRecords(usd, name), n > 5000 ? 1 : 3);
    const recAfter = time(() => spendingAccountRecords(usd, name), 7);
    const spend = usd.filter((t) => t.kind === 'expense' || t.kind === 'refund');
    const keysOnce = time(() => { const m = new Map(); for (const t of spend) m.set(t, merchantKey(t.merchant)); return m; }, 7);
    const payees = [...new Set(spend.map((t) => merchantKey(t.merchant)))];
    const oldGroups = time(() => payees.map((k) => spend.filter((t) => merchantKey(t.merchant) === k)), 1);
    rows.push(`${String(n).padEnd(8)} | ${before.toFixed(0).padStart(11)} | ${after.toFixed(1).padStart(10)} | ${(before / after).toFixed(0).padStart(7)}x | ${recBefore.toFixed(1)} / ${recAfter.toFixed(2)} | ${keysOnce.toFixed(1)} | ${oldGroups.toFixed(0)}`);
    if (prev !== null) rows.push(`         scaling after vs previous size: ×${(after / prev).toFixed(1)} time`);
    prev = after;
  }
  process.stdout.write(`\n${rows.join('\n')}\n`);
});
