import { describe, expect, it } from 'vitest';
import { buildDailyLedger, buildForecast, ledgerDayExplanation, planningWindowEnd } from '@clarity/engine';
import { LEDGER_RECORDED_ACTIVITY_NOTE } from '@clarity/shared';
import { buildDemoWorkspace, engineInput, withRecordedActivity } from '../src';
import { SAMPLE_NOW, SAMPLE_TODAY } from './fixtures/home-sample-nov13';

/**
 * Visual V5: combined Day details for today says the current recorded balance already includes recorded activity and
 * points to Transactions; the engine's lines and amounts are unchanged. Sample: $2,871.23 recorded today (hand-worked
 * in phase5a.spec.ts: Everyday Checking opened Oct 14 with $1,000.00 plus 11 transactions).
 */
describe('withRecordedActivity (combined Day details)', () => {
  const data = buildDemoWorkspace(SAMPLE_TODAY, SAMPLE_NOW);
  const input = engineInput(data, SAMPLE_TODAY);
  const forecast = buildForecast({ today: SAMPLE_TODAY, horizonEnd: planningWindowEnd(input), accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, baseCurrency: data.settings.baseCurrency, includeEstimatedIncome: true });
  const ledger = buildDailyLedger(input, { kind: 'cash' }, { forecast });

  it('notes the recorded balance line and adds a link; every amount and every other line is the same', () => {
    const ex = ledgerDayExplanation(input, ledger, SAMPLE_TODAY, { forecast })!;
    const v = withRecordedActivity(ex);
    expect(v.link).toEqual({ label: 'View transactions', to: 'transactions' });
    expect(v.lines.map((l) => [l.kind, l.label, l.cents, l.balanceAfterCents])).toEqual(ex.lines.map((l) => [l.kind, l.label, l.cents, l.balanceAfterCents]));
    expect(v.lines[0]).toMatchObject({ kind: 'start', label: 'Current recorded balance', cents: 287123, note: LEDGER_RECORDED_ACTIVITY_NOTE });
    expect(v.lines.slice(1)).toEqual(ex.lines.slice(1));
    expect([v.title, v.summary, v.resultCents, v.assumptions]).toEqual([ex.title, ex.summary, ex.resultCents, ex.assumptions]);
  });

  it('leaves other days and one account\'s view untouched (no recorded-balance line)', () => {
    const later = ledgerDayExplanation(input, ledger, '2026-11-18', { forecast })!;
    expect(withRecordedActivity(later)).toBe(later);
    const acct = data.accounts.find((a) => a.name === 'Everyday Checking')!;
    const acctLedger = buildDailyLedger(input, { kind: 'account', accountId: acct.id }, { forecast });
    const today = ledgerDayExplanation(input, acctLedger, SAMPLE_TODAY, { forecast })!;
    expect(withRecordedActivity(today)).toBe(today);
  });
});
