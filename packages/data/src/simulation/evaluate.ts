import { buildDailyLedger, buildDashboard, buildForecast, computeSafeToSpend, planningWindowEnd, type DailyLedger } from '@clarity/engine';
import type { ID, ISODate, WorkspaceData } from '@clarity/shared';
import { engineInput } from '../selectors';
import type { Outcome } from './types';

/**
 * Phase 5B.1: one version of the workspace, calculated entirely by the existing engine (no calculation here): Safe to
 * Spend, the dashboard (lows, month-end, warnings), the Planning window end, and the daily ledger for all spendable cash
 * and for every account, from the same inclusive forecast Planning shows.
 */
export function evaluate(data: WorkspaceData, today: ISODate): Outcome {
  const input = engineInput(data, today);
  const windowEnd = planningWindowEnd(input);
  const forecast = buildForecast({ today, horizonEnd: windowEnd, accounts: input.accounts, transactions: input.transactions, recurring: input.recurring, exceptions: input.exceptions, baseCurrency: input.baseCurrency, includeEstimatedIncome: true });
  const accounts: Record<ID, DailyLedger> = {};
  for (const a of data.accounts) accounts[a.id] = buildDailyLedger(input, { kind: 'account', accountId: a.id }, { forecast });
  return {
    today,
    safeToSpend: computeSafeToSpend(input),
    dashboard: buildDashboard(input),
    windowEnd,
    cash: buildDailyLedger(input, { kind: 'cash' }, { forecast }),
    accounts,
    input,
    forecast,
  };
}
