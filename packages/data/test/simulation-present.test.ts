import { describe, expect, it } from 'vitest';
import { buildDailyLedger, buildForecast, ledgerDayExplanation, planningWindowEnd } from '@clarity/engine';
import { WHATIF_INVOLVES, type WorkspaceData } from '@clarity/shared';
import {
  applyOps, applyScenario, changedDays, rowExplanation, createRecurring, describeEdit, editBadge, editStatus, engineInput, isWhatIfEntry, issuesByField, normalizeEdit,
  occurrenceChoices, pendingMoneyIn, proposeEdits, resultAnnouncement, simulate, statusChoiceAllowed, summaryRows, todayStart, transferStatusOf,
  userLabelOf, validateScenario, warningChanges, whatIfDayExplanation, whatIfLedgerChoices, whatIfRecordLabel, type ScenarioEdit, type SimulationResult,
} from '../src';
import { Book } from './fixtures/settlement-harness';

/**
 * Phase 5B.2: the What-if screen's shared presentation helpers, the read-only API extension (D4: each version's engine
 * input and forecast, for Day details) and date formatting in validation messages (D6).
 *
 * Workspace (worked by hand): today Mon, Nov 16, 2026; reserve $0; Checking $1,000.00; Phone $65.00 monthly on the
 * 20th from Checking; no income, so the Safe to Spend horizon and the Planning window are Dec 31.
 * Baseline Safe to Spend = $1,000.00 − $65.00 (Nov 20) − $65.00 (Dec 20) = $870.00.
 */
const TODAY = '2026-11-16';
const NOW = Date.UTC(2026, 10, 16, 12);
function setup(extraAccount = false) {
  const b = new Book(); b.at('2026-11-01');
  const C = b.acct('Checking', 'checking', 100000);
  const S = extraAccount ? b.acct('Savings', 'savings', 50000) : '';
  const r = createRecurring(b.ctx(), { name: 'Phone', kind: 'bill', accountId: C, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 20, anchor: '2026-01-01' } as never, amount: { type: 'fixed', cents: 6500 } } as never);
  b.data = applyOps(b.data, r.ops);
  b.at(TODAY);
  return { data: b.data, C, S, phone: r.item.id };
}
const ok = (data: WorkspaceData, edits: ScenarioEdit[]) => {
  const r = simulate(data, TODAY, NOW, edits);
  if (!r.ok) throw new Error(JSON.stringify(r.issues));
  return r as Extract<SimulationResult, { ok: true }>;
};
const purchase = (C: string, date: string, cents: number, label: string, status?: 'pending' | 'confirmed'): ScenarioEdit =>
  ({ id: `p_${label}`, kind: 'purchase', accountId: C, date, amountCents: cents, label: whatIfRecordLabel(label, 'purchase'), ...(status ? { status } : {}) });

describe('5B.2 posted, pending and planned (D3)', () => {
  it('only a change dated today offers posted/pending; a later one is planned and loses any status', () => {
    const { C } = setup();
    expect(statusChoiceAllowed(TODAY, TODAY)).toBe(true);
    expect(statusChoiceAllowed('2026-11-17', TODAY)).toBe(false);
    const later = normalizeEdit(purchase(C, '2026-11-25', 100, 'x', 'pending'), TODAY);
    expect('status' in later).toBe(false);
    expect(editStatus(later, TODAY)).toEqual({ kind: 'planned', label: 'Planned Nov 25' });
    expect(editStatus(purchase(C, TODAY, 100, 'x'), TODAY)).toEqual({ kind: 'posted', label: 'Posted today' });
    expect(editStatus(purchase(C, TODAY, 100, 'x', 'pending'), TODAY).kind).toBe('pending');
    expect(editBadge(purchase(C, TODAY, 100, 'x'), TODAY)).toBe('What-if · Posted today');
    const tr: ScenarioEdit = { id: 't', kind: 'transfer', fromAccountId: C, toAccountId: 'x', date: '2026-12-01', amountCents: 5, label: 'y', status: 'pending', toStatus: 'pending' };
    const n = normalizeEdit(tr, TODAY);
    expect('status' in n || 'toStatus' in n).toBe(false);
    expect(transferStatusOf('sent')).toEqual({ status: 'confirmed', toStatus: 'pending' });
  });

  it('a purchase posted today lowers today\'s starting balance ($1,000 → $900) and Safe to Spend ($870 → $770)', () => {
    const { data, C } = setup();
    const edits = [purchase(C, TODAY, 10000, 'Shoes')];
    const r = ok(data, edits);
    expect(todayStart(r, 'cash', edits, TODAY)).toEqual({ before: 100000, after: 90000, whatIfToday: 1 });
    const sts = summaryRows(r).find((x) => x.key === 'sts')!;
    expect([sts.before?.cents, sts.after?.cents, sts.deltaCents]).toEqual([87000, 77000, -10000]);
    expect(resultAnnouncement(r, 'USD')).toBe('With these changes, Safe to Spend would be $770.00, down $100.00.');
  });

  it('pending income today is not spendable: Safe to Spend unchanged ($870), flagged as pending money in', () => {
    const { data, C } = setup();
    const inc: ScenarioEdit = { id: 'i', kind: 'income', accountId: C, date: TODAY, amountCents: 50000, label: whatIfRecordLabel('Bonus', 'income'), status: 'pending' };
    expect(pendingMoneyIn(inc, TODAY)).toBe(true);
    expect(pendingMoneyIn({ ...inc, date: '2026-11-20' }, TODAY)).toBe(false);
    const r = ok(data, [inc]);
    expect(r.diff.safeToSpend.cents).toEqual({ before: 87000, after: 87000 });
    expect(summaryRows(r).find((x) => x.key === 'sts')!.changed).toBe(false);
  });

  it('a planned purchase (Nov 25, $100) leaves today alone and changes the days from Nov 25 on', () => {
    const { data, C } = setup();
    const edits = [purchase(C, '2026-11-25', 10000, 'Desk')];
    const r = ok(data, edits);
    expect(todayStart(r, 'cash', edits, TODAY)).toEqual({ before: 100000, after: 100000, whatIfToday: 0 });
    const days = changedDays(r, 'cash');
    expect(days[0]).toEqual({ date: '2026-11-25', before: 93500, after: 83500 }); // $1,000 − $65 (Nov 20), then − $100
    expect(days.every((d) => d.date >= '2026-11-25')).toBe(true);
    // the engine sees the hypothetical record under a what-if label, and the ledger entry is marked as one
    const entry = r.scenario.cash.days.find((d) => d.date === '2026-11-25')!.entries[0]!;
    expect(entry.label).toBe('What-if: Desk');
    expect(isWhatIfEntry(entry, r.marks)).toBe(true);
    const phone = r.scenario.cash.days.find((d) => d.date === '2026-11-20')!.entries[0]!;
    expect(isWhatIfEntry(phone, r.marks)).toBe(false);
  });
});

describe('5B.2 scheduled items', () => {
  it('the picker lists unpaid occurrences from today to the window end, minus ones already changed', () => {
    const { data, phone } = setup();
    const all = occurrenceChoices(data, TODAY, []);
    expect(all.map((o) => [o.name, o.date])).toEqual([['Phone', '2026-11-20'], ['Phone', '2026-12-20']]);
    const skip: ScenarioEdit = { id: 's', kind: 'skip', recurringId: phone, originalDate: '2026-11-20' };
    expect(occurrenceChoices(data, TODAY, [skip]).map((o) => o.date)).toEqual(['2026-12-20']);
    expect(occurrenceChoices(data, TODAY, [skip], 's').map((o) => o.date)).toEqual(['2026-11-20', '2026-12-20']); // editing it
  });
  it('skipping Phone on Nov 20 raises Safe to Spend to $935; the edited occurrence is marked in the ledger', () => {
    const { data, phone } = setup();
    const r = ok(data, [{ id: 's', kind: 'skip', recurringId: phone, originalDate: '2026-11-20' }]);
    expect(r.diff.safeToSpend.cents.after).toBe(93500);
    // the scenario's own forecast has the occurrence skipped, and it is the one marked as a what-if change
    const occ = r.scenario.forecast.occurrences.find((o) => o.recurringId === phone && o.originalDate === '2026-11-20')!;
    expect(occ.status).toBe('skipped');
    expect(isWhatIfEntry({ occurrence: occ }, r.marks)).toBe(true);
    expect(r.baseline.forecast.occurrences.find((o) => o.key === occ.key)!.status).not.toBe('skipped');
    expect(r.scenario.cash.days.find((d) => d.date === '2026-11-20')?.entries.some((e) => e.occurrence?.key === occ.key) ?? false).toBe(false);
    expect(describeEdit({ id: 's', kind: 'skip', recurringId: phone, originalDate: '2026-11-20' }, data)).toEqual({ title: 'Skip Phone', detail: 'Scheduled Nov 20' });
  });
  it('move and change amount describe themselves', () => {
    const { data, phone } = setup();
    expect(describeEdit({ id: 'm', kind: 'move', recurringId: phone, originalDate: '2026-11-20', newDate: '2026-11-27' }, data).detail).toBe('Scheduled Nov 20 → Nov 27');
    expect(describeEdit({ id: 'a', kind: 'setAmount', recurringId: phone, originalDate: '2026-11-20', amountCents: 9000 }, data).detail).toBe('$90.00 on Nov 20');
  });
});

describe('5B.2 editing a scenario', () => {
  it('a draft replaces its edit in place or is appended', () => {
    const { C } = setup();
    const a = purchase(C, TODAY, 100, 'a'), b = purchase(C, TODAY, 200, 'b');
    expect(proposeEdits([a], b, TODAY).map((e) => e.id)).toEqual(['p_a', 'p_b']);
    expect(proposeEdits([a, b], { ...a, amountCents: 999 } as ScenarioEdit, TODAY).map((e) => [e.id, (e as { amountCents: number }).amountCents])).toEqual([['p_a', 999], ['p_b', 200]]);
    expect(userLabelOf(whatIfRecordLabel('Shoes', 'purchase'))).toBe('Shoes');
    expect(userLabelOf(whatIfRecordLabel('  ', 'income'))).toBe('Income');
  });
  it('validation messages name dates the way the app does (D6), and issues map to fields', () => {
    const { data, C } = setup();
    const issues = validateScenario(data, TODAY, [purchase(C, '2027-02-01', 100, 'far')]);
    expect(issues[0]!.message).toBe('Choose a date on or before Dec 31, the end of the forecast.');
    expect(issuesByField(issues, 'p_far')).toEqual({ date: 'Choose a date on or before Dec 31, the end of the forecast.' });
  });
});

describe('5B.2 results come only from the engine', () => {
  it('summary rows are the diff\'s own values (no delta computed in the UI)', () => {
    const { data, C, phone } = setup(true);
    const r = ok(data, [purchase(C, '2026-11-30', 30000, 'TV'), { id: 'm', kind: 'move', recurringId: phone, originalDate: '2026-12-20', newDate: '2026-12-02' }]);
    const rows = Object.fromEntries(summaryRows(r).map((x) => [x.key, x]));
    expect(rows.sts!.deltaCents).toBe(r.diff.safeToSpend.deltaCents);
    expect(rows.sts!.after!.cents).toBe(r.scenario.safeToSpend.cents);
    expect(rows.monthEnd!.deltaCents).toBe(r.diff.monthEnd.deltaCents);
    expect(rows.low!.after).toEqual({ cents: r.scenario.safeToSpend.lowPoint.cents, date: r.scenario.safeToSpend.lowPoint.date });
    expect('deltaCents' in rows.low!).toBe(false); // no difference the engine didn't give
    expect(rows.shortfall!.after!.cents).toBe(r.scenario.safeToSpend.shortfallCents);
  });
  it('warnings keep the engine\'s attribution, worded "Involves a what-if change" by the screens', () => {
    const { data, C } = setup();
    const r = ok(data, [purchase(C, '2026-11-25', 200000, 'Car')]);
    const w = warningChanges(r);
    expect(w.added.length).toBeGreaterThan(0);
    expect(w.added.map((x) => x.involvesWhatIf)).toEqual(r.diff.warnings.added.map((x) => x.scenarioGenerated));
    expect(WHATIF_INVOLVES).toBe('Involves a what-if change');
  });
  it('the Show chooser offers the accounts Planning would; one-account workspaces have one', () => {
    const one = setup();
    expect(whatIfLedgerChoices(ok(one.data, [purchase(one.C, TODAY, 100, 'x')])).map((a) => a.name)).toEqual(['Checking']);
    const two = setup(true);
    expect(whatIfLedgerChoices(ok(two.data, [purchase(two.C, TODAY, 100, 'x')])).map((a) => a.name)).toEqual(['Checking', 'Savings']);
  });
});

describe('5B.2 D4: explanations from each version\'s own engine input', () => {
  it('Day details for the scenario equals the engine\'s explanation built from the temporary copy; the baseline\'s from the real data', () => {
    const { data, C } = setup();
    const edits = [purchase(C, TODAY, 10000, 'Shoes'), purchase(C, '2026-11-25', 2500, 'Lunch')];
    const r = ok(data, edits);
    const applied = applyScenario(data, TODAY, NOW, edits);
    if (!applied.ok) throw new Error('apply');
    const input = engineInput(applied.data, TODAY);
    const forecast = buildForecast({ today: TODAY, horizonEnd: planningWindowEnd(input), accounts: input.accounts, transactions: input.transactions, recurring: input.recurring, exceptions: input.exceptions, baseCurrency: input.baseCurrency, includeEstimatedIncome: true });
    const ledger = buildDailyLedger(input, { kind: 'cash' }, { forecast });
    for (const date of [TODAY, '2026-11-25']) {
      expect(whatIfDayExplanation(r.scenario, 'cash', date)).toEqual(ledgerDayExplanation(input, ledger, date, { forecast }));
    }
    expect(JSON.stringify(whatIfDayExplanation(r.scenario, 'cash', '2026-11-25'))).toContain('What-if: Lunch');
    // the baseline explains the real data: no what-if record anywhere in it
    expect(r.baseline.input.transactions).toBe(data.transactions);
    expect(JSON.stringify(whatIfDayExplanation(r.baseline, 'cash', TODAY))).not.toContain('What-if');
    expect(JSON.stringify(whatIfDayExplanation(r.baseline, C, '2026-11-25'))).not.toContain('What-if');
    // and the real workspace never contains the temporary records
    expect(data.transactions.some((t) => t.id.startsWith('sim_'))).toBe(false);
  });
});

describe('5B.2 review corrections', () => {
  it('F1: the Lowest point row is explained by each version\'s own Safe to Spend explanation, even when the low is after month-end', () => {
    const { data, C } = setup();
    // hand-worked: low is Dec 20 ($1,000 − $65 − $65 = $870.00; with a $100 purchase on Nov 25: $770.00), after month-end Nov 30
    const r = ok(data, [purchase(C, '2026-11-25', 10000, 'Desk')]);
    const low = summaryRows(r).find((x) => x.key === 'low')!;
    expect(low.label).toBe('Lowest point through Dec 31');
    expect([low.before, low.after]).toEqual([{ cents: 87000, date: '2026-12-20' }, { cents: 77000, date: '2026-12-20' }]);
    for (const [o, v] of [[r.baseline, low.before!], [r.scenario, low.after!]] as const) {
      const ex = rowExplanation('low', o)!;
      expect(ex).toBe(o.safeToSpend.explanation);
      const line = ex.lines.find((l) => l.label.startsWith('Lowest point'))!;
      expect([line.label, line.cents]).toEqual([`Lowest point: Dec 20`, v.cents]); // the very amount and date shown
      expect(ex.resultCents).toBe(o.safeToSpend.cents); // and its result is the Safe to Spend figure shown above it (reserve $0)
    }
    // the month-end low is a different figure (Nov 20, $935.00): it must not explain this row
    expect([r.baseline.dashboard.lowestThroughMonthEnd.cents, r.baseline.dashboard.lowestThroughMonthEnd.date]).toEqual([93500, '2026-11-20']);
    expect(rowExplanation('low', r.baseline)).not.toBe(r.baseline.dashboard.lowestThroughMonthEnd.explanation);
    expect(rowExplanation('monthEnd', r.scenario)).toBe(r.scenario.dashboard.monthEnd.explanation);
  });

  it('F3: the start-of-today note counts only changes that touch the scope shown', () => {
    const b = new Book(); b.at('2026-11-01');
    const C = b.acct('Checking', 'checking', 100000), S = b.acct('Savings', 'savings', 50000), V = b.acct('Visa', 'credit_card', 20000);
    b.at(TODAY);
    const edits: ScenarioEdit[] = [
      purchase(C, TODAY, 1000, 'a'),
      purchase(V, TODAY, 2000, 'b'),
      { id: 't', kind: 'transfer', fromAccountId: S, toAccountId: C, date: TODAY, amountCents: 3000, label: whatIfRecordLabel('', 'transfer') },
      purchase(S, '2026-11-20', 4000, 'later'), // not today: never counted
    ];
    const r = ok(b.data, edits);
    // Checking is the only spendable account (savings and cards aren't): all cash = Checking's changes
    expect(todayStart(r, 'cash', edits, TODAY).whatIfToday).toBe(2);
    expect(todayStart(r, C, edits, TODAY).whatIfToday).toBe(2);
    expect(todayStart(r, S, edits, TODAY).whatIfToday).toBe(1);
    expect(todayStart(r, V, edits, TODAY).whatIfToday).toBe(1);
    // a card purchase posted today: the card's own start (owed is negative in the engine; screens show it as owed)
    const v = todayStart(r, V, edits, TODAY);
    expect([v.before, v.after]).toEqual([-20000, -22000]);
  });
});
