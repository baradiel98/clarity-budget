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
  /** Phase 9A: the Budget screen's rule (BUDGET_UI.plannedRule). */
  budgetSpentRule: 'Like the Budget screen, Spent counts recorded transactions dated today or earlier; planned ones dated later this month are shown separately, not as spent.',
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

/**
 * Phase 8C: Clarity keeps no earlier Safe to Spend, forecast or month-end figures (each is calculated from the records as
 * they are now, and records edited or deleted since don't keep their earlier values), so a change over time can't be
 * explained reliably. Said plainly; the current calculation is offered as a separate question.
 */
/** Phase 8E: no saved figure to compare with (yet, or from far enough back). */
export const HISTORY_NONE = 'Clarity has no earlier Safe to Spend figure to compare with yet. It saves one each day you open Clarity (not in sample data), so from tomorrow it can show what changed. I can explain how your current Safe to Spend is calculated.';
export const HISTORY_NONE_WEEK = (earliest: string) => `Clarity has no Safe to Spend figure saved a week ago or earlier; the earliest it has is from ${earliest}. Ask “What changed since yesterday?” to compare with the most recent one.`;
export const HISTORY_NOT_COMPARABLE = 'The earlier Safe to Spend figure was in another currency, so it can’t be compared with today’s. I can explain how your current Safe to Spend is calculated.';
export const STS_CHANGE = {
  saved: 'Clarity kept the earlier figure on that day, together with the inputs it came from; nothing is rebuilt from today’s records.',
  kinds: 'Recorded balances come from recorded transactions (pending ones included). Forecast items are scheduled or planned, and some are estimates.',
};
export const HISTORY_CHANGE_EXAMPLES = ['How is my Safe to Spend calculated?', 'What is my lowest projected balance?', 'Show transactions from yesterday'];
export const NO_CARD = 'There are no credit card accounts in Clarity, so nothing is owed on a card.';

export const RUN_OUT = {
  notGuaranteed: 'This isn’t a guarantee: the forecast counts only what is recorded and scheduled. Spending you haven’t entered or scheduled isn’t included, and estimated amounts can differ.',
  projection: 'A projection from Planning’s forecast, not a confirmed outcome.',
  combined: 'All spendable cash: your spendable accounts added together, as in Safe to Spend.',
};
export const CARD = {
  notCash: 'What you owe on a card isn’t spending cash: it isn’t part of Available cash. Purchases on the card add to what you owe; payments to it reduce it.',
  recorded: 'Clarity’s recorded balance for the card (pending items included). Interest, fees and statement balances aren’t modelled; check your card statement for the amount due.',
};
export const SUBSCRIPTIONS = {
  meaning: 'Only items scheduled in Planning as subscriptions are called subscriptions. Repeated payments found in your records are patterns, not confirmed subscriptions.',
  noTotal: 'Nothing is added up here, so nothing is counted twice: a payment linked to, or named like, a scheduled item is listed only once, under Planning.',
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
