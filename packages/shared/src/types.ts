/**
 * Domain types shared by every platform.
 *
 * Conventions (see docs/calculation-rules.md):
 * - Money is always an integer number of minor units ("cents"). Never a float.
 * - Dates are local calendar dates as ISO strings 'YYYY-MM-DD'. No time zones.
 * - A transaction amount is its effect on THAT account's balance.
 *   Asset accounts: positive balance = money you have.
 *   Credit cards: negative balance = money you owe.
 */

export type Cents = number;
export type ISODate = string;
export type CurrencyCode = string;
export type ID = string;

export type AccountType = 'checking' | 'savings' | 'cash' | 'credit_card';

export interface Account {
  id: ID;
  name: string;
  type: AccountType;
  currency: CurrencyCode;
  /** Balance at the moment the account was added (on openingDate). Card owed = negative. */
  openingBalanceCents: Cents;
  /** Transactions dated before this are history only and do not change the balance. */
  openingDate: ISODate;
  /** Counts toward "available cash" / Safe to Spend. Never true for credit cards. */
  spendable: boolean;
  archived: boolean;
  /**
   * Phase 4A.5.8: the latest date the user confirmed this account's posted balance with "Update balance",
   * including a confirmation that matched exactly (no adjustment needed). The opening date counts as confirmed too.
   */
  balanceConfirmedDate?: ISODate;
  /**
   * Phase 5A: the posted balance the user entered at that latest "Update balance" (signed like the account: a card
   * owed is negative), and when it was entered. Lets the daily ledger start from the figure the user confirmed and
   * tell which transactions were recorded afterwards. Optional: absent on accounts confirmed before Phase 5A.
   * Never used in any calculation; balances still come from the opening balance plus transactions and adjustments.
   */
  balanceConfirmation?: { date: ISODate; postedCents: Cents; at: number };
  /** Phase 19b: the household member it belongs to (`Person.id`). Absent = shared. Only net worth reads it. */
  ownerId?: ID;
  createdAt: number;
  updatedAt: number;
}

/**
 * Phase 19b (owner: "household owners"): a person in the household, so accounts and assets can be marked as theirs or
 * shared and net worth can be seen per person. A label only: no login, no permissions, nothing is split or divided.
 */
export interface Person {
  id: ID;
  name: string;
  createdAt: number;
  updatedAt: number;
}

/**
 * Phase 19a (owner: "Start with net worth"): things you own or owe that are not bank accounts or cards: a home, a car,
 * investment and retirement accounts, a mortgage or a loan. Kept apart from `Account` on purpose: they never take
 * transactions and never count toward Safe to Spend, forecasts, budgets or imports. Their only use is net worth.
 * Values are entered by hand (no market data, no bank connection) and kept as a dated history.
 */
export type HoldingKind = 'home' | 'vehicle' | 'investment' | 'retirement' | 'other_asset' | 'mortgage' | 'loan' | 'other_debt';

export interface HoldingValue {
  /** The day this value applies to (the user may enter an earlier date to record history). */
  date: ISODate;
  /** Never negative. An asset's value, or for a debt the amount still owed. */
  cents: Cents;
  /** When it was entered. */
  at: number;
}

export interface Holding {
  id: ID;
  name: string;
  kind: HoldingKind;
  currency: CurrencyCode;
  /** At least one value, sorted by date, one per date. */
  values: HoldingValue[];
  /** "Sold or paid off": hidden from the list; its history still counts in the net worth trend. */
  archived: boolean;
  /** Phase 19b: the household member it belongs to (`Person.id`). Absent = shared. */
  ownerId?: ID;
  createdAt: number;
  updatedAt: number;
}

export type TxKind = 'expense' | 'income' | 'transfer' | 'refund' | 'adjustment';
export type TxStatus = 'pending' | 'confirmed';

export interface Split {
  categoryId: ID;
  amountCents: Cents;
}

/** Phase 22: where an unconfirmed category came from: the payee's last category, a keyword rule, or nowhere (none set). */
export type CategoryReview = 'memory' | 'rule' | 'none';

export interface Provenance {
  source: 'manual' | 'import' | 'onboarding' | 'recurring' | 'capture';
  importBatchId?: ID;
  rowNumber?: number;
  externalId?: string;
  /** Original statement description (import) or the user's own words (capture), preserved exactly. */
  rawDescription?: string;
  /**
   * Phase 4A.5.10/12: an imported row the user confirmed is a DIFFERENT transaction from every existing transaction it
   * could have been (the candidates they reviewed). Kept for the record; all are counted.
   */
  separateFrom?: ID[];
  /**
   * Phase 4A.5.14: the statement row's own date and amount for an imported transaction, so re-importing the statement
   * still recognises it after the user edits the transaction's date or amount (no duplicate is added).
   */
  rowDate?: ISODate;
  rowAmountCents?: Cents;
  /**
   * Phase 22 ("To review"): this imported transaction's category still waits for the user, and where the category came
   * from. Removed once confirmed; missing on everything else, including imports made before Phase 22.
   */
  categoryReview?: CategoryReview;
}

/**
 * Phase 4A.5.10: a statement row the user confirmed is this (previously pending) transaction clearing. No second
 * transaction was created; this transaction was marked posted. Undoing the import restores `previousStatus`.
 */
export interface StatementMatch {
  importBatchId: ID;
  rowNumber: number;
  /** The date and description on the statement (the bank's posting date may differ from this transaction's). */
  date: ISODate;
  rawDescription: string;
  externalId?: string;
  previousStatus: TxStatus;
  /**
   * Phase 4A.5.14: the statement row's amount, so the row is still recognised as this transaction's after the user
   * edits the amount, date or description (re-importing the statement never adds it again). Missing on older links:
   * the transaction's own amount is used instead.
   */
  amountCents?: Cents;
  /** Phase 4A.5.14: true when this import changed the status (pending → posted); undo restores only that. */
  setStatus?: boolean;
  /** Phase 4A.5.14: the posting date before this import (undo restores it). */
  previousPostedDate?: ISODate;
  /** Phase 4A.5.14: a transfer fee confirmed with this row (see Transaction.transferFeeOf); undo removes it. */
  fee?: { feeTxId: ID; /** the transfer amount (both sides, unsigned) before the fee was confirmed */ previousPrincipalCents: Cents | null };
  /** Phase 4A.5.14: an existing fee on this transfer leg that this import marked posted together with the leg. */
  postedFeeTxId?: ID;
}

export interface OccurrenceRef {
  recurringId: ID;
  /** The scheduled (pre-exception) date of the occurrence this transaction settles. */
  originalDate: ISODate;
}

export interface Transaction {
  id: ID;
  accountId: ID;
  date: ISODate;
  /** Signed effect on this account's balance. */
  amountCents: Cents;
  kind: TxKind;
  status: TxStatus;
  merchant: string;
  categoryId: ID | null;
  notes: string;
  splits?: Split[];
  /** Both legs of a transfer share this id. */
  transferGroupId?: ID;
  refundOfId?: ID;
  occurrenceRef?: OccurrenceRef;
  /** Reason text for adjustments (reconciliation trail). */
  adjustmentReason?: string;
  /**
   * Phase 4A.5.6: the user said this is already included in the balance they entered (opening balance or
   * "Update balance"). Kept as history (reports, search), never added to the account balance again.
   */
  includedInBalance?: boolean;
  /** Phase 4A.5.8: the confirmed balance date this transaction is already included in ("as of Nov 20"). */
  includedAsOf?: ISODate;
  /** Phase 4A.5.10: the statement row this transaction was matched to (see StatementMatch). */
  statementMatch?: StatementMatch;
  /**
   * Phase 4A.5.14: the date this transaction posted at the bank (the statement row's date, or the day it was marked
   * posted), when that is later than `date`. Each transfer leg has its own. A posted balance "as of" an earlier
   * date leaves it out, like the bank's balance on that day.
   */
  postedDate?: ISODate;
  /**
   * Phase 4A.5.14: this expense is a fee the bank charged for the transfer with this transferGroupId (confirmed by
   * the user when the amounts on the two statements differed). It is spending, never part of the transfer.
   */
  transferFeeOf?: ID;
  /**
   * Phase 4A.5.17: this transfer (both legs) is the RETURN of the card payment with this transferGroupId (rejected,
   * returned or reversed), confirmed by the user from a statement row. The money goes back to the paying account; the
   * payment no longer counts as paying the card. Undoing the import that recorded it removes it.
   */
  returnOf?: ID;
  provenance: Provenance;
  createdAt: number;
  updatedAt: number;
}

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday
export type DayOfMonth = number | 'last';

export type Schedule =
  | { freq: 'once'; date: ISODate }
  | { freq: 'every_n_days'; interval: number; anchor: ISODate }
  /** interval 1 = weekly, 2 = every two weeks. anchor = a real occurrence date. */
  | { freq: 'weekly'; interval: number; anchor: ISODate }
  | { freq: 'twice_monthly'; day1: DayOfMonth; day2: DayOfMonth }
  /** interval 1 = monthly, 3 = quarterly, 12 = annually; anchor gives the starting month. */
  | { freq: 'monthly'; interval: number; day: DayOfMonth; anchor: ISODate };

export type RecurringAmount =
  | { type: 'fixed'; cents: Cents }
  /** Varies; cents is the user's estimate used until history exists. */
  | { type: 'variable'; cents: Cents }
  /** Unknown ("It varies" income with no estimate). Counts as $0 and is flagged. */
  | { type: 'unknown' }
  /** Credit card payment of the full owed balance at that date. */
  | { type: 'card_full_balance' };

export type RecurringKind = 'income' | 'bill' | 'subscription' | 'transfer' | 'savings';
export type WeekendRule = 'none' | 'before' | 'after';

export interface RecurringItem {
  id: ID;
  name: string;
  kind: RecurringKind;
  /** Income: account receiving. Bills: account paying. Transfers/savings: source account. */
  accountId: ID;
  /** Destination for transfer / savings kinds (e.g. a credit card or savings account). */
  toAccountId?: ID;
  categoryId: ID | null;
  schedule: Schedule;
  /** Always a positive magnitude; direction comes from `kind`. */
  amount: RecurringAmount;
  weekendRule: WeekendRule;
  startDate: ISODate;
  endDate?: ISODate;
  /** Occurrences before this date are never reported as overdue (usually the creation date). */
  trackFrom: ISODate;
  paused: boolean;
  pausedFrom?: ISODate;
  createdAt: number;
  updatedAt: number;
}

export interface OccurrenceException {
  id: ID;
  recurringId: ID;
  originalDate: ISODate;
  action: 'skip' | 'move' | 'override';
  newDate?: ISODate;
  amountCents?: Cents;
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: ID;
  name: string;
  group: string;
  /** lucide icon name */
  icon: string;
  kind: 'expense' | 'income';
  /** Optional monthly budget for an expense category. Absent or null = no budget set. */
  budgetCents?: Cents | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

/** Phase 19d: Liquid (floating glass, the default) or Classic (solid bars docked to the edges). */
export type BarStyle = 'liquid' | 'clear' | 'classic';

/** Phase 27: the app's colour. The palettes are in the design system (looks.ts). */
export type LookId = 'daybreak' | 'lagoon' | 'blurple' | 'clearsky' | 'citrus' | 'pearl';

export interface Settings {
  id: 'settings';
  baseCurrency: CurrencyCode;
  minReserveCents: Cents;
  defaultAccountId: ID | null;
  autoLockMinutes: number;
  theme: 'system' | 'light' | 'dark';
  /** Phase 11A: which dark palette applies when the app is dark. Missing means Dim (older workspaces, no migration). */
  darkStyle?: 'dim' | 'oled';
  /** Phase 19d: the look of the phone top and bottom bars. Missing means Liquid (older workspaces, no migration). */
  barStyle?: BarStyle;
  /** Phase 27: the app's colour. Missing means Daybreak (older workspaces, no migration). */
  look?: LookId;
  lastBackupAt: number | null;
  txSinceBackup: number;
  backupReminderDays: number;
  backupReminderTxCount: number;
  onboardingComplete: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ColumnMapping {
  date: number;
  description: number;
  /** Either a single signed amount column... */
  amount?: number;
  /** ...or separate debit / credit columns. */
  debit?: number;
  credit?: number;
  balance?: number;
  externalId?: number;
}

export type DateFormat =
  | 'YYYY-MM-DD'
  | 'YYYY/MM/DD'
  | 'MM/DD/YYYY'
  | 'DD/MM/YYYY'
  | 'MM/DD/YY'
  | 'DD/MM/YY'
  | 'DD.MM.YYYY'
  | 'DD-MM-YYYY'
  | 'MM-DD-YYYY'
  | 'D MMM YYYY'
  | 'MMM D YYYY';

export type SignConvention = 'as_is' | 'invert';
export type DecimalSeparator = '.' | ',';

export interface MappingProfile {
  id: ID;
  /** Normalized header row joined with '|'. */
  headerSignature: string;
  delimiter: string;
  hasHeader: boolean;
  columns: ColumnMapping;
  dateFormat: DateFormat;
  decimalSeparator: DecimalSeparator;
  signConvention: SignConvention;
  createdAt: number;
  updatedAt: number;
}

export interface ReconciliationResult {
  statementBalanceCents: Cents | null;
  statementBalanceDate: ISODate | null;
  appBalanceCents: Cents | null;
  differenceCents: Cents | null;
  runningBalanceConsistent: boolean | null;
  adjustmentTransactionId?: ID;
}

export interface ImportBatch {
  id: ID;
  fileName: string;
  fileHash: string;
  parserId: string;
  mappingProfileId: ID | null;
  accountId: ID;
  importedAt: number;
  counts: { rows: number; imported: number; excluded: number; duplicates: number; errors: number; /** Phase 4A.5.10: rows confirmed as a pending transaction clearing (linked, not added). */ matched?: number;
    /** Phase 4A.5.14: of the linked rows, how many changed an existing transaction from pending to posted. */ markedPosted?: number;
    /** Phase 4A.5.14: transfer fees confirmed with this import. */ fees?: number;
    /** Phase 4A.5.14: transfers touched by this import whose other side is still pending (awaiting the other bank). */ awaiting?: number;
    /** Phase 4A.5.17: card payments this import recorded as returned. */ returns?: number };
  reconciliation: ReconciliationResult | null;
  undoneAt: number | null;
  createdAt: number;
  updatedAt: number;
}

/**
 * Phase 6F: what the user did with one insight (a finding on the Insights screen). Stored encrypted like every other
 * row; the row `id` is random (it is stored in plain text by the storage index and in backups), and the insight's key,
 * which can contain a payee name, is only inside the encrypted value. Never read by the financial engine.
 */
export interface InsightState {
  id: ID;
  /** The finding's stable key (e.g. `spending:USD:month:2026-10:category:cat_dining`). */
  insightKey: string;
  /** Dismissed: hidden. Acknowledged: shown as Reviewed. Both only while `fingerprint` still matches the finding. */
  status: 'dismissed' | 'acknowledged';
  /** The finding's evidence summary when the user acted; a different one means its evidence changed. */
  fingerprint: string;
  /** Transactions the finding rested on (for pruning when all of them are gone). May be empty. */
  evidenceTxIds: ID[];
  /** 'YYYY-MM' for findings about one calendar month (kept for 13 calendar months). */
  period?: string;
  createdAt: number;
  updatedAt: number;
}

/** Everything that belongs to one workspace, decrypted, in memory. */
/**
 * Phase 8E: one saved Safe to Spend figure with the exact inputs it was worked out from, so a later figure can be
 * compared with it without rebuilding the past from records that may have changed since. At most one per day; ids,
 * dates and integer cents only (no payee, description or account name); encrypted like every other record. Never
 * read by the financial engine.
 */
export interface StsSnapshot {
  id: ID;
  v: 1;
  /** When it was saved (ms) and the calculation day. */
  takenAt: number;
  day: ISODate;
  currency: CurrencyCode;
  /** What the figure covers: always all spendable cash in the base currency (the Home figure). */
  scope: 'spendable_cash';
  /** The spendable accounts counted, sorted. */
  accountIds: ID[];
  cents: Cents;
  shortfallCents: Cents;
  horizonEnd: ISODate;
  lowDate: ISODate;
  lowCents: Cents;
  /** 'day': the lowest day's cash (outflows before inflows); 'horizon_end': the cash at the end of the period. */
  lowKind: 'day' | 'horizon_end';
  /** What the lowest point sets aside for cards (unpaid card debt, cash advances), from the engine's own figures. */
  cardSetAsideCents: Cents;
  availableCashCents: Cents;
  reserveCents: Cents;
  /** Recorded balance today of each counted account (pending included, as on Home). */
  accounts: { accountId: ID; cents: Cents }[];
  /**
   * Every forecast item counted from today through `horizonEnd`: `key` is `occ:<recurringId>:<originalDate>` for a
   * scheduled item or `tx:<id>` for a planned transaction; `cents` its effect on spendable cash.
   */
  events: { key: string; date: ISODate; cents: Cents; basis: 'scheduled' | 'estimated' | 'overdue' | 'planned' }[];
  /** Recorded transactions on the counted accounts dated in the 62 days up to `day` (to trace later edits and deletions). */
  txs: { id: ID; accountId: ID; date: ISODate; cents: Cents; pending: boolean }[];
  createdAt: number;
  updatedAt: number;
}

export interface WorkspaceData {
  accounts: Account[];
  transactions: Transaction[];
  recurring: RecurringItem[];
  exceptions: OccurrenceException[];
  categories: Category[];
  settings: Settings;
  importBatches: ImportBatch[];
  mappingProfiles: MappingProfile[];
  /** Phase 6F. Added without a schema version change: older apps skip this table and keep its rows. */
  insightStates: InsightState[];
  /** Phase 8E. Added like `insightStates`: no schema version change; older apps skip this table and keep its rows. */
  stsSnapshots: StsSnapshot[];
  /** Phase 19a. Added like `insightStates`: no schema version change; older apps skip this table and keep its rows. */
  holdings: Holding[];
  /** Phase 19b. Added like `holdings`: no schema version change; older apps skip this table and keep its rows. */
  people: Person[];
}

export type TableName =
  | 'accounts'
  | 'transactions'
  | 'recurring'
  | 'exceptions'
  | 'categories'
  | 'settings'
  | 'importBatches'
  | 'mappingProfiles'
  | 'insightStates'
  | 'stsSnapshots'
  | 'holdings'
  | 'people';

export const TABLES: readonly TableName[] = [
  'accounts',
  'transactions',
  'recurring',
  'exceptions',
  'categories',
  'settings',
  'importBatches',
  'mappingProfiles',
  'insightStates',
  'stsSnapshots',
  'holdings',
  'people',
] as const;
