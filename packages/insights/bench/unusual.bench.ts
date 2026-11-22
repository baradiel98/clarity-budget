import { it } from 'vitest';
import { findPossibleDuplicates, merchantKey, normalizeDescription } from '@clarity/engine';
import { buildInsightsView, buildSpendingView, buildUnusualView, detectRecurringPayments } from '../src';
import { buildUnusualView as referenceView } from '../test/fixtures/unusual-reference';
import { unusualLarge } from '../test/fixtures/unusual-large';

/**
 * Phase 9C: buildUnusualView before (frozen Phase 6E–9B implementation) and after, at 2,100 / 10,000 / 20,100
 * transactions, the parts of the old cost, and everything the Insights screen computes. Prints; asserts nothing about time.
 */
const TODAY = '2026-11-13';
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1]!;
const time = (f: () => unknown, runs: number) => { f(); const out: number[] = []; for (let i = 0; i < runs; i++) { const t = performance.now(); f(); out.push(performance.now() - t); } return median(out); };

it('buildUnusualView before and after; the whole Insights screen', () => {
  const rows = ['size     | before (ms) | after (ms) | speed-up | old duplicate scan (ms) | normalize once (ms) | recurring detection (ms) | whole Insights screen after (ms)'];
  for (const n of [2100, 10000, 20100]) {
    const input = unusualLarge(n, TODAY);
    const after = time(() => buildUnusualView(input), 5);
    const before = time(() => referenceView(input), 1);
    const usd = input.transactions.filter((t) => t.accountId !== 'eur' && t.date <= TODAY);
    const recent = usd.filter((t) => t.kind === 'expense' && t.date >= '2026-09-15');
    const oldDup = time(() => recent.map((t) => findPossibleDuplicates(t, usd, t.id)), 1);
    const normOnce = time(() => usd.map((t) => normalizeDescription(t.merchant)), 3);
    const rec = time(() => detectRecurringPayments(input), 3);
    const screen = time(() => { const d = detectRecurringPayments(input); buildInsightsView(input, new Set(), d); buildSpendingView(input); buildUnusualView(input); }, 3);
    rows.push(`${String(n).padEnd(8)} | ${before.toFixed(0).padStart(11)} | ${after.toFixed(1).padStart(10)} | ${(before / after).toFixed(0).padStart(7)}x | ${oldDup.toFixed(0)} | ${normOnce.toFixed(1)} | ${rec.toFixed(1)} | ${screen.toFixed(1)}`);
  }
  process.stdout.write(`\n${rows.join('\n')}\n(merchantKey: ${typeof merchantKey})\n`);
});
