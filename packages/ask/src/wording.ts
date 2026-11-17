import { formatCents } from '@clarity/shared';
import type { Basis, Fact, Line, Segment } from './types';

/**
 * Phase 7A: fixed wording. Template text never contains an amount: money is always a `{ fact }` reference, rendered from
 * the Fact's integer cents and currency with the app's own formatter. Names from the user's records are `{ name }`.
 */
export const ASK = {
  nothingSaved: 'Nothing was saved: this What-if was calculated on a temporary copy of your data.',
  detected: 'Found by Clarity’s Insights in your records: a pattern, not a confirmed fact about the payee, and not fraud detection.',
  recordedOnly: 'Counts recorded transactions only; planned transactions dated after today aren’t spending yet.',
  transfersExcluded: 'Transfers between your accounts (card payments included) and balance adjustments are never counted as spending or income.',
  pendingIncluded: (n: number) => `Includes ${n} pending transaction${n === 1 ? '' : 's'}.`,
  plannedLeftOut: (n: number) => `${n} planned transaction${n === 1 ? '' : 's'} dated after today ${n === 1 ? 'is' : 'are'} not counted.`,
  estimates: 'Estimated amounts are Clarity’s estimates, not recorded transactions; what you actually pay or receive can differ.',
  balanceIncludesPending: 'Recorded balances include pending transactions.',
  historicalRule: 'Recorded balance at the end of that day: the opening balance plus every transaction recorded on or before it, pending ones too. Accounts are the ones in Clarity now.',
  projectedRule: 'A projection: today’s recorded balances plus everything scheduled or planned until then. It doesn’t predict spending you haven’t scheduled.',
  otherCurrency: (code: string) => `Accounts in ${code} are shown in ${code} and never added to the totals.`,
  budgetScope: (code: string) => `Budgets count spending on your ${code} accounts only.`,
  demo: 'This is sample data (demo mode).',
  splitRule: 'A split purchase counts in each of its categories; refunds reduce the category or payee they refund.',
};

export const EXAMPLES_HINT = 'Here are some questions Clarity can answer:';
export const UNSUPPORTED = 'Clarity can’t answer that yet. Ask Clarity answers a fixed set of questions about your recorded transactions, balances, schedule and forecast, using the same calculations as the rest of the app.';
export const ADVICE = 'Ask Clarity doesn’t give financial advice. It can tell you what your records and forecast show.';
export const CAPTURE = 'That sounds like something to record. Ask Clarity only answers questions; Clarity Capture can turn it into a draft for you to review and save.';

export function money(f: Fact, opts: { sign?: 'auto' | 'always' | 'never' } = {}): string {
  return formatCents(f.cents, f.currency, opts);
}

export const BASIS_NOTE: Partial<Record<Basis, string>> = { estimated: ' (estimated)', pending: ' (pending)' };

/** Plain text of a line (UI renders facts with its own money component). */
export function renderLine(line: Line, facts: readonly Fact[]): string {
  return line.map((s: Segment) => (typeof s === 'string' ? s : 'fact' in s ? (() => { const f = facts.find((x) => x.id === s.fact); return f ? money(f) : '[missing amount]'; })() : s.name)).join('');
}
