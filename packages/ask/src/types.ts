import { tr, onLocale } from '@clarity/shared';
import type { ScenarioEdit } from '@clarity/data';
import type { AffordQuery } from '@clarity/engine';
import type { Cents, CurrencyCode, ID, ISODate, WorkspaceData } from '@clarity/shared';

/**
 * Phase 7A: Ask Clarity's structured model. Ask is a local, deterministic assistant with a fixed set of question types:
 *
 *   interpret (text → AskRequest) → parseQuery (untrusted → AskRequest) → resolve (→ Query or a clarification)
 *   → execute (existing engine, reports, insights and simulation functions → Response) → validateResponse
 *
 * Every amount shown is a structured Fact (integer cents, currency, basis, source). Text is assembled from fixed templates:
 * money only ever appears as a reference to a Fact, never inside template text.
 */

/** Where a figure comes from, shown with every amount. */
export type Basis =
  /** A transaction you recorded (posted), dated today or earlier. */
  | 'recorded'
  /** A transaction you recorded as pending. */
  | 'pending'
  /** A scheduled item or planned transaction with a fixed amount. */
  | 'scheduled'
  /** An estimate: a variable bill, a card balance, a history average, or income Clarity marks Estimated. */
  | 'estimated'
  /** A forecast figure (Safe to Spend, a projected balance, a lowest point): recorded balances plus what's scheduled. */
  | 'projected'
  /** A What-if result: calculated on a temporary copy, never saved. */
  | 'hypothetical'
  /** A pattern Clarity's Insights detected in your records (not a confirmed fact about the payee). */
  | 'detected'
  /** An amount you set yourself (a category budget, your minimum reserve). */
  | 'set_by_you';

const BASIS_LABEL__ = (): Record<Basis, string> => ({
  recorded: tr('Recorded', 'Registrado'),
  pending: tr('Pending', 'Pendiente'),
  scheduled: tr('Scheduled', 'Programado'),
  estimated: tr('Estimated', 'Estimado'),
  projected: tr('Projection', 'Proyección'),
  hypothetical: tr('What-if', 'Simulación'),
  detected: tr('Detected pattern', 'Patrón detectado'),
  set_by_you: tr('Set by you', 'Definido por ti'),
});
export let BASIS_LABEL: Record<Basis, string> = BASIS_LABEL__();

/** A resolved calendar range (inclusive). Never left open ("last month" is always turned into dates). */
export interface Period {
  from: ISODate;
  to: ISODate;
  /** e.g. "October 2026", "Nov 9–15, 2026". */
  label: string;
}

export type Scope = { kind: 'cash' } | { kind: 'account'; accountId: ID };

/** Filters for spending and transaction questions (all resolved against the user's own records). */
export interface TxFilters {
  /** `merchantKey` of a payee found in the records. */
  payeeKey?: string;
  categoryId?: ID;
  accountId?: ID;
}

export type InsightKind = 'recurring' | 'spending' | 'unusual' | 'duplicates';

export type Query =
  | { intent: 'safe_to_spend' }
  | { intent: 'balance_now'; accountId?: ID }
  | { intent: 'balance_on'; date: ISODate; scope: Scope }
  | { intent: 'month_end' }
  | { intent: 'lowest_point'; scope: Scope }
  | { intent: 'next_income' }
  | { intent: 'upcoming'; period: Period; direction: 'all' | 'out' | 'in' }
  | { intent: 'explain_day'; date: ISODate; scope: Scope }
  | { intent: 'afford'; amountCents: Cents; date: ISODate; accountId: ID }
  | { intent: 'spending'; period: Period; filters: TxFilters; currency: CurrencyCode; measure: 'spending' | 'income' | 'both' }
  /** Phase 8C: `top` = "my biggest category": the same ranked breakdown, led by the largest. */
  | { intent: 'spending_by'; period: Period; by: 'category' | 'payee' | 'account'; currency: CurrencyCode; top?: true }
  | { intent: 'monthly_history'; months: number; currency: CurrencyCode }
  | { intent: 'compare'; a: Period; b: Period; filters: TxFilters; currency: CurrencyCode; measure: 'spending' | 'income' }
  | { intent: 'budget'; month: string; categoryId?: ID }
  | { intent: 'find_transactions'; period?: Period; filters: TxFilters; text?: string; type: 'all' | 'expense' | 'income' | 'transfer' }
  | { intent: 'largest'; period: Period; filters: TxFilters; currency: CurrencyCode; limit: number }
  | { intent: 'count_average'; period: Period; filters: TxFilters; currency: CurrencyCode }
  | { intent: 'scheduled'; recurringId: ID }
  | { intent: 'insights'; kind: InsightKind }
  | { intent: 'what_if'; edits: ScenarioEdit[] }
  /** Phase 8C: scheduled subscriptions (Planning) and repeated payments found in the records, kept apart. */
  | { intent: 'subscriptions' }
  /** Phase 8C: does Planning's forecast go below zero (now overdrawn, projected shortfall, account-level shortfalls)? */
  | { intent: 'run_out'; scope: Scope }
  /** Phase 8C: what is owed on one credit card. */
  | { intent: 'card_owed'; accountId: ID }
  /** Phase 8E: today's Safe to Spend compared with one Clarity saved earlier (the day before, or a week or more ago). */
  | { intent: 'sts_change'; since: 'previous_day' | 'week' }
  | { intent: 'backup' };

export type Intent = Query['intent'];

/** What an answer points back to. Every id must exist in the workspace (checked by validateResponse). */
export type Evidence =
  | { kind: 'transaction'; id: ID }
  | { kind: 'occurrence'; recurringId: ID; originalDate: ISODate }
  | { kind: 'scheduled_item'; recurringId: ID }
  | { kind: 'insight'; key: string }
  | { kind: 'explanation'; target: 'safe_to_spend' | 'month_end' | { day: ISODate; scope: Scope } };

/** One amount. `cents` is always an integer; nothing is ever combined across currencies. */
export interface Fact {
  id: string;
  label: string;
  cents: Cents;
  currency: CurrencyCode;
  basis: Basis;
  /** The function the figure comes from, e.g. "engine.computeSafeToSpend". */
  source: string;
  date?: ISODate;
  /** An account shown in its own currency, outside the answer's main currency (never added to anything). */
  separateCurrency?: true;
  /** A figure Ask derived from other facts of this answer (checked by validateResponse). */
  derivedFrom?: { op: 'difference'; minuend: string; subtrahend: string } | { op: 'average'; total: string; count: number };
}

/**
 * A total whose COMPLETE list of components is known: validateResponse re-derives each component from the transaction
 * itself (with `rule`) and checks that they add up to the fact. Only used when the evidence is every component; a
 * balance or forecast (opening balance + everything before it) is never presented as reconciling to a partial list.
 */
export interface Reconciliation {
  factId: string;
  rule: ComponentRule;
  components: { transactionId: ID; cents: Cents }[];
}
/** spending: expenses minus refunds (a split counts in full); income: income; category: the part in that category; amount: the record's own amount. */
export type ComponentRule = 'spending' | 'income' | { category: ID | null } | 'amount';

/** Text built from fixed templates: plain template text, a reference to a Fact, or a name from the user's own records. */
export type Segment = string | { fact: string } | { name: string };
export type Line = Segment[];

/** Navigation or pre-filling only. The destination screen validates, asks for confirmation and saves; Ask never does. */
export type SuggestedAction =
  | { kind: 'open_what_if'; label: string; seed: ScenarioEdit }
  | { kind: 'open_afford'; label: string; prefill: AffordQuery }
  | { kind: 'open_capture'; label: string; text: string }
  | { kind: 'open_transactions'; label: string; filter: { q?: string; from?: ISODate; to?: ISODate; category?: ID; account?: ID } }
  | { kind: 'open_explain'; label: string; target: Extract<Evidence, { kind: 'explanation' }>['target'] }
  | { kind: 'open_planning'; label: string; date?: ISODate }
  | { kind: 'open_insights'; label: string }
  | { kind: 'open_backup'; label: string };

export interface AsOf {
  /** The calculation date (the user's local today). */
  today: ISODate;
  /** The workspace revision the answer was calculated from (`null` for a workspace that was never saved, e.g. demo). */
  revision: string | null;
}

export interface ClarifyOption {
  label: string;
  query: Query;
}

export type ClarifyReason =
  | 'ambiguous_account' | 'ambiguous_category' | 'ambiguous_payee' | 'ambiguous_name'
  | 'ambiguous_date' | 'missing_account' | 'missing_currency' | 'missing_amount' | 'missing_date'
  | 'unresolved_period' | 'past_date' | 'no_match';

export type Response =
  | {
      type: 'answer';
      intent: Intent;
      query: Query;
      asOf: AsOf;
      demo: boolean;
      /** The answer's currency (every fact is in it unless marked `separateCurrency`); null when the answer has no amounts. */
      currency: CurrencyCode | null;
      headline: Line;
      lines: Line[];
      facts: Fact[];
      evidence: Evidence[];
      reconciliations: Reconciliation[];
      /** Fixed-wording notes: what is and isn't counted, estimates, scope. */
      caveats: string[];
      actions: SuggestedAction[];
    }
  | { type: 'clarify'; asOf: AsOf; reason: ClarifyReason; question: string; options: ClarifyOption[] }
  | { type: 'unsupported'; asOf: AsOf; message: string; examples: string[] }
  /** "I spent $45 at Walmart": a record to add, not a question. Ask offers Capture; it never records anything itself. */
  | { type: 'capture_handoff'; asOf: AsOf; message: string; actions: SuggestedAction[] };

export type AnswerResponse = Extract<Response, { type: 'answer' }>;

export interface AskContext {
  data: WorkspaceData;
  today: ISODate;
  /** Clock time, used only by `backupDue` and the What-if temporary copy. */
  now: number;
  revision: string | null;
  demo?: boolean;
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  BASIS_LABEL = BASIS_LABEL__();
});
