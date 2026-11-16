import { describe, expect, it } from 'vitest';
import type { Transaction, WorkspaceData } from '@clarity/shared';
import { addDays } from '@clarity/shared';
import { applyOps, createRecurring, evaluate, simulate, type ScenarioEdit } from '../src';
import { Book } from './fixtures/settlement-harness';

/**
 * Phase 5B.1 performance: a 12-change scenario on a small workspace, on 20,000 transactions, and on 20,000 transactions
 * plus 2,000 card payments the card issuer hasn't posted (the card-return checks scan transactions: the unmeasured worst
 * case in the design review). Limits are generous (shared CI machines); the measured times are in the implementation report.
 */
const TODAY = '2026-11-16';
const NOW = Date.UTC(2026, 10, 16, 12);
function workspace(posted: number, pendingCardPayments: number): WorkspaceData {
  const b = new Book(); b.at('2026-11-01');
  const C = b.acct('Checking', 'checking', 500000); const S = b.acct('Savings', 'savings', 200000); const V = b.acct('Visa', 'credit_card', 80000);
  for (const [name, kind, amount, day, extra] of [['Paycheck', 'income', 250000, 20, {}], ['Rent', 'bill', 140000, 1, {}], ['Phone', 'bill', 6500, 22, {}], ['Visa payment', 'transfer', 30000, 25, { toAccountId: V }]] as const) {
    const r = createRecurring(b.ctx(), { name, kind, accountId: C, categoryId: null, schedule: { freq: 'monthly', interval: 1, day, anchor: '2026-01-01' } as never, amount: { type: 'fixed', cents: amount }, ...extra } as never);
    b.data = applyOps(b.data, r.ops);
  }
  const base = { kind: 'expense', status: 'confirmed', merchant: 'x', categoryId: null, notes: '', provenance: { source: 'manual' }, createdAt: NOW - 1e9, updatedAt: NOW - 1e9 } as const;
  const extra: Transaction[] = [];
  for (let i = 0; i < posted; i++) extra.push({ ...base, id: `p_${i}`, accountId: i % 3 === 0 ? V : C, date: addDays(TODAY, -1 - (i % 1000)), amountCents: -(100 + (i * 37) % 9000), merchant: `M${i % 300}` } as Transaction);
  for (let i = 0; i < pendingCardPayments; i++) {
    const g = `g_${i}`; const date = addDays(TODAY, -1 - (i % 20));
    extra.push({ ...base, kind: 'transfer', id: `cpo_${i}`, accountId: C, date, amountCents: -1000, transferGroupId: g } as Transaction);
    extra.push({ ...base, kind: 'transfer', id: `cpi_${i}`, accountId: V, date, amountCents: 1000, status: 'pending', transferGroupId: g } as Transaction);
  }
  const accounts = b.data.accounts.map((a) => ({ ...a, openingDate: '2023-01-01' }));
  void S;
  return { ...b.data, accounts, transactions: [...b.data.transactions, ...extra] };
}
function twelve(data: WorkspaceData): ScenarioEdit[] {
  const [C, S, V] = data.accounts.map((a) => a.id) as [string, string, string];
  const r = (n: string) => data.recurring.find((x) => x.name === n)!.id;
  return [
    ...[0, 1, 2, 3, 4, 5].map((k) => ({ id: `p${k}`, kind: 'purchase', accountId: k % 2 ? V : C, date: addDays(TODAY, k * 5), amountCents: 2500 + k, label: `Buy ${k}` })),
    { id: 't1', kind: 'transfer', fromAccountId: C, toAccountId: S, date: '2026-11-21', amountCents: 10000, label: 'Save' },
    { id: 't2', kind: 'transfer', fromAccountId: S, toAccountId: C, date: '2026-12-03', amountCents: 5000, label: 'Back' },
    { id: 't3', kind: 'transfer', fromAccountId: C, toAccountId: V, date: '2026-11-28', amountCents: 20000, label: 'Extra card payment' },
    { id: 'o1', kind: 'move', recurringId: r('Paycheck'), originalDate: '2026-11-20', newDate: '2026-11-24' },
    { id: 'o2', kind: 'skip', recurringId: r('Phone'), originalDate: '2026-12-22' },
    { id: 'o3', kind: 'setAmount', recurringId: r('Rent'), originalDate: '2026-12-01', amountCents: 150000 },
  ] as ScenarioEdit[];
}
const ms = (f: () => unknown) => { const s = performance.now(); f(); return performance.now() - s; };

describe('5B.1 performance (12 changes)', () => {
  /**
   * The simulation must cost about one engine evaluation (the scenario version; the baseline is reused): it adds no
   * growth of its own. Realistic sizes must also finish under 5 s. The engine itself grows with (unposted card payments
   * × transactions): with 20,000 transactions and 2,000 unposted card payments one evaluation takes several seconds in
   * the existing engine (the live dashboard too); recorded as a limitation, not changed in 5B.1 (engine unchanged).
   */
  for (const [label, posted, pending, realistic] of [
    ['small workspace', 0, 0, true], ['20,000 transactions', 20000, 0, true], ['20,000 transactions + 20 unposted card payments', 20000, 20, true],
    ['20,000 transactions + 2,000 unposted card payments (stress)', 20000, 2000, false],
  ] as const) {
    it(label, () => {
      const data = workspace(posted, pending);
      const baseline = evaluate(data, TODAY);
      const engineMs = ms(() => evaluate(data, TODAY));
      let r: ReturnType<typeof simulate> | undefined;
      const simMs = ms(() => { r = simulate(data, TODAY, NOW, twelve(data), { baseline }); });
      expect(r?.ok).toBe(true);
      expect(simMs).toBeLessThan(engineMs * 1.5 + 500);
      if (realistic) expect(simMs).toBeLessThan(5000);
    });
  }
});
