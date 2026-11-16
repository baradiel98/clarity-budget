import type { Dashboard, DailyLedger, EngineInput, Forecast, SafeToSpend, Warning } from '@clarity/engine';
import type { Cents, ID, ISODate, TxStatus } from '@clarity/shared';

/**
 * Phase 5B.1: what-if simulations. A scenario is a list of temporary edits. Each edit is turned into the SAME command the
 * app uses to record that change for real (addTransaction / setOccurrenceException), applied to an in-memory copy of the
 * workspace, and the unchanged engine calculates both versions. Nothing is ever saved: no store, no adapter, no backup.
 */
export type ScenarioEdit =
  /** Spending or income. Dated today = as if recorded now (posted unless `status: 'pending'`); later = planned. */
  | { id: string; kind: 'purchase' | 'income'; accountId: ID; date: ISODate; amountCents: Cents; label: string; status?: TxStatus }
  /** Money moved between two accounts. An extra card payment is a transfer into a credit card. */
  | { id: string; kind: 'transfer'; fromAccountId: ID; toAccountId: ID; date: ISODate; amountCents: Cents; label: string; status?: TxStatus; toStatus?: TxStatus }
  /** One scheduled occurrence (by its item and original date). "Delay" is a move to a later date. */
  | { id: string; kind: 'skip'; recurringId: ID; originalDate: ISODate }
  | { id: string; kind: 'move'; recurringId: ID; originalDate: ISODate; newDate: ISODate }
  | { id: string; kind: 'setAmount'; recurringId: ID; originalDate: ISODate; amountCents: Cents };

export interface ScenarioIssue {
  /** The edit the problem is about ('' for the scenario as a whole). */
  editId: string;
  field: string;
  message: string;
}

/** Everything the engine says about one version of the workspace (baseline or scenario). */
export interface Outcome {
  today: ISODate;
  safeToSpend: SafeToSpend;
  dashboard: Dashboard;
  /** End of the Planning forecast window (at least 45 days, never shorter than the Safe to Spend horizon). */
  windowEnd: ISODate;
  /** All spendable cash, day by day (the same inclusive forecast Planning shows). */
  cash: DailyLedger;
  /** Each account's own view, day by day. */
  accounts: Record<ID, DailyLedger>;
  /**
   * Phase 5B.2 (read-only, for explanations): the engine input this version was calculated from and the inclusive
   * forecast behind `cash` and `accounts`, so the engine's own `ledgerDayExplanation` can explain a day of this
   * version. For a scenario this is the temporary copy: display only, never to be saved or passed to a command.
   */
  input: EngineInput;
  forecast: Forecast;
}

export interface Change<T> {
  before: T;
  after: T;
}

/** A day whose end-of-day figure differs; null = that day is outside that version's forecast window. */
export interface DayChange {
  date: ISODate;
  before: Cents | null;
  after: Cents | null;
}

export interface WarningChange {
  warning: Warning;
  /** The warning names a record or occurrence the scenario created or edited (a what-if record). */
  scenarioGenerated: boolean;
}

export interface ScenarioDiff {
  safeToSpend: {
    cents: Change<Cents>;
    deltaCents: Cents;
    shortfallCents: Change<Cents>;
    horizonEnd: Change<ISODate>;
    horizonReason: Change<SafeToSpend['horizonReason']>;
    lowPoint: Change<{ cents: Cents; date: ISODate }>;
  };
  monthEnd: Change<Cents> & { deltaCents: Cents };
  lowestThroughMonthEnd: Change<{ cents: Cents; date: ISODate }>;
  lowestBeforeNextIncome: Change<{ cents: Cents; date: ISODate; incomeDate: ISODate } | null>;
  windowEnd: Change<ISODate>;
  /** Only days whose end-of-day figure differs. */
  cashDays: DayChange[];
  accountDays: Record<ID, DayChange[]>;
  warnings: {
    added: WarningChange[];
    removed: Warning[];
    changed: (Change<Warning> & { scenarioGenerated: boolean })[];
  };
}

/** What the scenario touched in its temporary copy: new record ids (never real) and the occurrences it edited. */
export interface ScenarioMarks {
  createdIds: ReadonlyMap<string, readonly ID[]>;
  /** `${recurringId}|${originalDate}` of every edited occurrence. */
  editedOccurrences: ReadonlySet<string>;
}

export type SimulationResult =
  | { ok: false; issues: ScenarioIssue[] }
  | { ok: true; baseline: Outcome; scenario: Outcome; diff: ScenarioDiff; marks: ScenarioMarks };
