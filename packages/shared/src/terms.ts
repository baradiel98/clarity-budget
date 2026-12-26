import { onLocale, type Loc, tr } from './i18n';
import { TERMS_ES } from './terms.es';

/**
 * Exact product terminology. UI on every platform must use these strings for
 * these concepts so wording never drifts between mobile and desktop.
 */
export let TERMS = {
  appName: 'Clarity',
  projectedMonthEnd: 'Projected month-end balance',
  recordedBalance: 'Current recorded balance',
  availableCash: 'Available cash',
  safeToSpend: 'Safe to Spend',
  /** Only this calendar month (Dashboard.lowestThroughMonthEnd); Safe to Spend can look further. */
  lowestBalance: 'Lowest balance this month',
  lowestBeforeIncome: 'Lowest before next income',
  endOfDay: 'Projected end of today',
  canIAfford: 'Can I afford this?',
  whyThisNumber: 'Why this number?',
  upcoming: 'Upcoming',
  addTransaction: 'Add Transaction',
  importStatement: 'Import Statement',
  privacyCenter: 'Privacy Center',
  minReserve: 'Minimum cash reserve',
  cardOwed: 'Owed on cards',
  shortBy: 'Short by',
  tabs: { home: 'Home', transactions: 'Transactions', planning: 'Planning', settings: 'Settings', more: 'More' },
} as const;

/** Phase 9A (audit M1): mobile Transactions, like the web's scope line: planned rows are listed but not in the totals. */
export let TX_PLANNED_NOT_INCLUDED = (n: number) => `${n} planned transaction${n === 1 ? '' : 's'} dated after today ${n === 1 ? 'is' : 'are'} listed but not included in these totals.`;

/**
 * Phase 8F: the same names and one-line descriptions wherever these screens are listed (web sidebar and More dialog,
 * mobile More tab). Descriptions say what each screen does today; nothing more.
 */
export let DESTINATIONS = {
  ask: { title: 'Ask Clarity', subtitle: 'Questions about your records, schedule and forecast' },
  insights: { title: 'Insights', subtitle: 'Repeated payments, spending changes and unusual activity' },
  capture: { title: 'Clarity Capture', subtitle: 'Tell Clarity what you spent' },
  // Phase 8G: on mobile too (More tab)
  budget: { title: 'Budget', subtitle: 'Monthly amounts per category and what you’ve spent' },
  reports: { title: 'Reports', subtitle: 'Recorded income and spending by month and category' },
  // Phase 19a
  netWorth: { title: 'Net worth', subtitle: 'Everything you own minus everything you owe' },
} as const;

/** Phase 19a: names of the kinds of things you own or owe (not bank accounts or cards). */
export let HOLDING_KIND_LABEL = {
  home: 'Home or property',
  vehicle: 'Vehicle',
  investment: 'Investments',
  retirement: 'Retirement',
  other_asset: 'Other asset',
  mortgage: 'Mortgage',
  loan: 'Loan',
  other_debt: 'Other debt',
} as const;

export const HOLDING_ASSET_KINDS = ['home', 'vehicle', 'investment', 'retirement', 'other_asset'] as const;
export const HOLDING_DEBT_KINDS = ['mortgage', 'loan', 'other_debt'] as const;
export const isDebtKind = (k: string): boolean => (HOLDING_DEBT_KINDS as readonly string[]).includes(k);

export let OCCURRENCE_STATUS_LABEL = {
  confirmed: 'Paid',
  expected: 'Scheduled',
  estimated: 'Estimated',
  unknown: 'Amount unknown',
  skipped: 'Skipped',
  overdue: 'Overdue',
  scheduled_tx: 'Planned',
} as const;

export let INCOME_STATUS_LABEL = {
  confirmed: 'Received',
  expected: 'Expected',
  estimated: 'Estimated',
  unknown: 'Amount unknown',
  skipped: 'Skipped',
  overdue: 'Not recorded',
  scheduled_tx: 'Planned',
} as const;

export let NO_SYNC_NOTICE =
  'Your data lives only on this device. Changes made here do not appear on your other devices until you move them with an encrypted backup.';

/** Phase 64 (review L16): beside every control that is off in the sample. */
export const NOT_IN_SAMPLE = () => tr('Not available in sample data.', 'No disponible en los datos de ejemplo.');

/** Phase 65 (review L16, no exceptions): why a control is off, said beside it. Same words in both apps. */
export const WHY_OFF = {
  latestMonth: () => tr('This is the latest month you can open.', 'Este es el último mes que puedes abrir.'),
  prepare: () => tr('Type something first, or pick an example.', 'Primero escribe algo o elige un ejemplo.'),
  ask: () => tr('Type a question first, or pick one below.', 'Primero escribe una pregunta o elige una de abajo.'),
  noneReady: () => tr('No draft is ready yet. Each one says what it needs.', 'Todavía no hay ningún borrador listo. Cada uno dice lo que le falta.'),
  backupFile: () => tr('Choose the backup file first.', 'Primero elige el archivo de la copia de seguridad.'),
  backupPassphrase: () => tr('Enter the passphrase to restore.', 'Escribe la frase de contraseña para restaurar.'),
  backupKey: () => tr('Enter the recovery key to restore.', 'Escribe la clave de recuperación para restaurar.'),
  columns: () => tr('Choose which columns hold the date, the description and the amount.', 'Elige qué columnas tienen la fecha, la descripción y el monto.'),
  dateFormat: () => tr('Choose the date format above.', 'Elige arriba el formato de fecha.'),
  noRows: () => tr('Select at least one row to import.', 'Selecciona al menos una fila para importar.'),
  bankBalance: () => tr('Enter the balance your bank shows.', 'Escribe el saldo que muestra tu banco.'),
  pendingItems: () => tr('Mark the pending items above as posted, or check the box that says the difference isn’t related to them.', 'Marca como procesados los elementos pendientes de arriba, o marca la casilla que dice que la diferencia no tiene relación con ellos.'),
  affordAmount: () => tr('Enter an amount to see the answer.', 'Escribe un monto para ver la respuesta.'),
  lastGroup: () => tr('That doesn’t match the last group of the key above. Check it and type it again.', 'No coincide con el último grupo de la clave de arriba. Revísalo y escríbelo otra vez.'),
} as const;

/** What each Upcoming status means (web: tooltip + screen-reader text; mobile: status help). Same words on both apps. */
export let STATUS_HELP: Record<keyof typeof OCCURRENCE_STATUS_LABEL, (income: boolean) => string> = {
  expected: (i) => (i ? 'Fixed amount, not received yet. Counted in projections.' : 'Fixed amount, not paid yet. Counted in projections.'),
  estimated: () => 'The amount is an estimate. Counted in projections; record the real amount when it happens.',
  unknown: () => 'No amount yet, so it is not counted. Add the amount to include it.',
  overdue: (i) => (i ? 'Not recorded yet, so it is not counted.' : 'The date has passed and no payment is recorded. Counted as due today.'),
  scheduled_tx: () => 'A future-dated transaction you entered. It counts on its date.',
  confirmed: (i) => (i ? 'Recorded as received.' : 'Recorded as paid.'),
  skipped: () => 'Skipped. Not counted.',
};

/** Shown above the Upcoming list on both apps. */
export let UPCOMING_NOTE = 'Select an item to mark it paid or record it. Nothing here is recorded until you do. Estimated amounts (≈) may change.';

/** Heading for items after the Upcoming window that Safe to Spend still counts (both apps). */
export let UPCOMING_LATER_TITLE = 'Later · also counted in Safe to Spend';

/**
 * Phase 4A.5.6: what a balance you type in means (onboarding, new account, Update balance). Matches the engine:
 * the figure is the bank's posted balance; pending items are tracked separately; transactions recorded afterwards
 * are added unless marked "Already included".
 */
export let BALANCE_ENTRY_HINT =
  "Enter the posted (cleared) balance your bank shows right now, without pending items. If the account is overdrawn, type a minus sign (for example -50.00). Anything you record afterwards that's dated today or later is added to it; if something dated today is already in this balance, tick “Already included” when you record it.";
/**
 * Phase 4B.2: the two low points Home can show, named by their time span so they never look like two versions of one
 * figure: Safe to Spend's ("Lowest through Dec 31") and this month's (TERMS.lowestBalance, "through Nov 30").
 */
export let LOWEST_THROUGH = (date: string) => `Lowest through ${date}`;
export let LOWEST_MONTH_SUB = (date: string, monthEnd: string) => `${date} · through ${monthEnd}`;
/**
 * Phase 4B.4: catching up on past-due scheduled items. Calm wording: nothing is assumed paid or unpaid, and nothing
 * changes until the user chooses (Mark paid / Record, which can link an existing payment, or Skip).
 */
export let PAST_DUE_TITLE = 'Past due';
export let CATCHUP_TITLE = 'Catch up';
export let CATCHUP_COUNT = (n: number) => `${n} past due`;
export let PAST_DUE_SUMMARY = (n: number, oldest: string, onlyName?: string) => (n === 1 ? `${onlyName ?? '1 item'}, due ${oldest}, needs a decision` : `${n} items since ${oldest} need a decision`);
export let CATCHUP_HINT =
  "Nothing is recorded for these yet, so Clarity can't tell whether they were paid. For each one: if you already paid it, use Mark paid and choose that payment (nothing is added twice); if it no longer applies, skip it; otherwise leave it here. Unpaid bills stay counted as due today; income isn't counted until you record it.";
export let CATCHUP_DONE = 'All caught up. Nothing is past due.';
export let CATCHUP_ACTION_LABEL = (verb: string, name: string, due: string) => `${verb}: ${name}, due ${due}`;
/** Phase 4B.3: Planning's history of scheduled items a linked transaction settled this month (by the transaction's date). */
export let PAID_TITLE = 'Paid this month';
export let PAID_HINT = (month: string, open: 'Select' | 'Tap') => `Scheduled items recorded as paid or received in ${month}, by the date of the transaction. ${open} one to open it.`;
export let PAID_EMPTY = (month: string) => `Nothing scheduled has been recorded as paid in ${month} yet. When you use Mark paid (or link a payment), it appears here.`;
export let PAID_DUE = (date: string) => `due ${date}`;
/** Phase 4B.1: the onboarding balance question keeps only this line visible; the full BALANCE_ENTRY_HINT is one tap away. */
export let BALANCE_ENTRY_SHORT = 'The posted balance your bank shows right now.';
export let BALANCE_ENTRY_MORE = 'More about this balance';
/** Phase 4A.5.8: cards are entered as Owed or In credit, never with a sign. */
export let CARD_BALANCE_ENTRY_HINT =
  "Enter the posted (cleared) balance on your card statement right now, without pending items. Choose “In credit” if the card owes you money (for example after a refund).";
export let UPDATE_BALANCE_HINT =
  "Enter the posted (cleared) balance your bank shows right now, without pending items (type a minus sign if it's overdrawn). Clarity compares it with its own posted balance and records the difference as an adjustment with your reason; history isn't changed and pending items stay pending. Posted transactions you record later that are dated before today are treated as already in this balance.";
export let UPDATE_BALANCE_PENDING_NOTE =
  "These are still pending in Clarity. If any of them has cleared at your bank, mark it posted first, so it isn't counted twice.";
export let SIGNED_BALANCE_ERROR = 'Enter a balance like 1250.00, or -50.00 if the account is overdrawn.';
export let CARD_BALANCE_ERROR = 'Enter the amount without a sign, then choose Owed or In credit.';
export let ALREADY_INCLUDED_LABEL = (date: string, account?: string) => (account ? `Already included in ${account}'s balance as of ${date}` : `Already included in this account's balance as of ${date}`);
export let ALREADY_INCLUDED_HINT = "Kept in your history but not added to the account balance again.";
/** Phase 4A.5.8: labels for transactions kept in history but not added to the balance again. */
export let HISTORY_ONLY_BADGE = 'Already in balance';
export let HISTORY_ONLY_REASON = (date: string) => `Already included in balance as of ${date}. Kept in history, not added again.`;
export let BEFORE_OPENING_BADGE = 'Before account added';
export let BEFORE_OPENING_REASON = (date: string) => `Dated before this account was added on ${date} and posted by then, so it's already in the opening (posted) balance. Kept in history, not added again. (A transaction that was still pending then isn't in it, and counts.)`;
/** Phase 4A.5.8: Update balance safeguards. */
export let PENDING_MATCH_TITLE = 'This difference matches pending items';
export let PENDING_MATCH_NOTE =
  "If one of them has cleared at your bank, mark it posted and Clarity will recalculate. Recording the difference as an adjustment instead would count it twice once the item posts.";
/** Phase 4A.5.9: a pending item in the same direction could explain part of the difference. */
export let PENDING_PARTIAL_TITLE = 'Pending items could explain some or all of this difference';
export let PENDING_PARTIAL_NOTE = (difference: string) =>
  `If one or more of them has cleared at your bank (perhaps for a different amount), mark it posted and Clarity will recalculate. Clarity checks exact combinations of up to 3 items only, so several of these together could also make up the whole difference. If you record ${difference} now instead and they clear later, the overlapping part is counted twice.`;
/** Phase 4A.5.12: a statement row that could be an existing transaction needs an explicit choice. */
export let MATCH_CHOICE_TITLE = 'Is this row one of these transactions already in Clarity?';
export let MATCH_NONE_LABEL = (n: number) => (n === 1 ? 'Different transaction: not this one. Import it as new' : `Different transaction: none of these ${n}. Import it as new`);
export let MATCH_SKIP_LABEL = 'Leave it out';
export let MATCH_PENDING_NOTE = 'It will be marked posted and linked to this row. Nothing new is added.';
export let MATCH_POSTED_NOTE = 'Already posted in Clarity: this row will be linked to it. Nothing new is added.';
export let MATCH_AMOUNT_NOTE = (clarity: string, statement: string, difference: string) =>
  `Clarity has ${clarity}; the statement shows ${statement} (difference ${difference}). If they're the same event (a tip, a fee, a partial deposit), Clarity keeps the original amount; the balance check below shows the ${difference} so you can record it or edit the transaction.`;
export let MATCH_TAKEN = (row: number) => `already chosen for row ${row}`;
/** Phase 4A.5.14: pending items older than the normal window, listed separately (never chosen automatically). */
export let MATCH_STALE_TITLE = (days: number) => `Older pending transactions (outside the normal ${days}-day matching window)`;
/** Phase 4A.5.14: linking one transfer leg never posts the other account's side. */
export let MATCH_TRANSFER_NOTE = (other: string) => `Only this account's side of the transfer is linked. The ${other} side stays as it is until its own statement shows it (or you mark it posted).`;
/** Phase 4A.5.14: a transfer leg whose amount differs can be linked only with the difference explained as a fee. */
export let MATCH_FEE_LABEL = (fee: string, account: string) => `It's this one, and the bank charged a ${fee} transfer fee (recorded as spending in ${account})`;
export let MATCH_FEE_NOTE = (fee: string, principal: string, account: string) =>
  `Clarity records the transfer as ${principal} and the ${fee} fee as a separate expense in ${account}. Nothing else is changed. If you aren't sure the difference is a fee, leave the row out and check with your bank.`;
/** Phase 4A.5.17: a statement row that may be the return of a card payment recorded in Clarity. */
export let MATCH_RETURN_LABEL = "It's the return of this card payment";
export let MATCH_RETURN_NOTE = (paying: string, card: string) =>
  `Clarity records the money coming back to ${paying} and the payment as returned: it no longer counts as paying ${card}, so ${card}'s debt is counted in full again. It isn't counted as income. The payment itself is kept (with its history); undo removes the return.`;
/** Phase 4A.5.18: a partial return. */
export let MATCH_PARTIAL_RETURN_LABEL = "It's a partial return of this card payment";
export let MATCH_PARTIAL_RETURN_NOTE = (returned: string, payment: string, left: string, card: string) =>
  `Only ${returned} of the ${payment} payment came back; the other ${left} still counts as paying ${card}.`;
/** Phase 4A.5.18: a review row confirmed as a return (in place of its type and category). */
export let RETURN_ROW_BADGE = 'Returned card payment';
export let RETURN_ROW_TEXT = (amount: string, payment: string, date: string, card: string) =>
  `Linked as the return of ${amount} of the ${payment} payment to ${card} on ${date}, not imported as income.`;
/** Phase 4A.8: a row that may be the return of a card payment row in the same statement (neither in Clarity yet). */
export let STATEMENT_RETURN_LABEL = (row: number, date: string, description: string, amount: string) => `It's the return of the card payment in row ${row}: ${date} · ${description} · ${amount}`;
export let STATEMENT_RETURN_NOTE = (row: number) =>
  `Clarity imports row ${row} as a payment to your credit card and records this row as its return: the money coming back isn't counted as income, and the payment no longer counts as paying the card. Row ${row} must be imported as a transfer to the credit card it paid.`;
export let STATEMENT_RETURN_TITLE = 'Is this the return of a card payment in this statement?';
export let STATEMENT_RETURN_NONE_LABEL = "No, it's a separate transaction. Import it as new";
export let STATEMENT_RETURN_NEEDS_PAYMENT = (row: number) => `To record this return, import row ${row} as a transfer to your credit card (Type: Transfer, then the card).`;
export let STATEMENT_RETURN_ROW_TEXT = (amount: string, payment: string, row: number, date: string) =>
  `Linked as the return of ${amount} of the ${payment} card payment in row ${row} (${date}) of this statement, not imported as income.`;
export let FEE_BLOCKED_BY_RETURNS = (returned: string, statement: string) =>
  `Can't be linked: ${returned} of this payment was already returned, so it can't become ${statement} with a transfer fee (returns can't exceed the payment). Remove the return first, or leave the row out.`;
/** Phase 4A.10: Mark paid when an existing transaction may already be that payment. */
export let MARK_PAID_EXISTING_TITLE = 'Already recorded? If one of these transactions paid it, link it instead of adding a new one.';
export let MARK_PAID_NEW = 'No, record a new payment';
export let MARK_PAID_CHOOSE = 'Choose the transaction that paid it, or “No, record a new payment”.';
export let MARK_PAID_LINK_NOTE = 'Nothing new is added: the transaction keeps its amount, date and status, and this scheduled payment stops counting in your forecast.';
/** Phase 62 (review M10): a payment recorded before the day it is due says so, instead of quietly taking today's date. */
export const MARK_PAID_EARLY = (due: string, date: string, isToday: boolean) => tr(
  `This is due ${due}. You are recording it as paid early, ${isToday ? `today (${date})` : `on ${date}`}.`,
  `Esto vence el ${due}. Lo estás registrando como pagado antes, ${isToday ? `hoy (${date})` : `el ${date}`}.`);
export const MARK_PAID_USE_DUE = (due: string) => tr(`Not paid yet? Date it ${due} instead`, `¿Aún no lo pagas? Usa la fecha del ${due}`);
export const MARK_PAID_SAVE_EARLY = () => tr('Save as paid early', 'Guardar como pagado antes');
export let MARK_PAID_SCHEDULED = (name: string, date: string, amount: string, account: string) => `${name} · due ${date} · ${amount} · ${account}`;
/** Phase 4A.11: late payments of an overdue occurrence, and links whose occurrence is gone. */
export let MARK_PAID_SHOW_OLDER = 'Show older transactions';
export let MARK_PAID_OLDER_HINT = (days: number) => `This payment is overdue: transactions up to ${days} days after the due date are listed too. Nothing is selected for you.`;
export let MARK_PAID_NO_OLDER = (days: number) => `No older transaction fits (same account and type, up to ${days} days after the due date, an amount that fits or the item's name).`;
export let MARK_PAID_NOT_LISTED = (name: string) => `Not listed? If ${name} was already paid some other way, Skip this occurrence in Planning instead of recording it again. Record a new payment only if you are paying it now.`;
export let LINK_ITEM_MISSING = "Linked to a scheduled payment whose scheduled item was deleted. Unlink it to clear the link (it isn't moved to any other item).";
export let LINK_OCCURRENCE_MISSING = (name: string, date: string) => `Linked to ${name} due ${date}, which is no longer on the schedule (it was changed, paused or ended). Unlink it, then use Mark paid on the current date if this is that payment.`;
export let LINK_INVALID = (name: string, date: string) => `Linked to ${name} due ${date}, but it no longer fits it (its account or type changed). Unlink it.`;
export let LINKED_TO_OCCURRENCE = (name: string, date: string) => `Records the scheduled payment ${name} due ${date}.`;
/** Phase 4A.9: a scheduled-item suggestion based only on the amount and date (not selected; the user decides). */
export let OCCURRENCE_WEAK_HINT = "Only the amount and date are close; the description doesn't mention it. Tick only if this is that payment.";
export let OCCURRENCE_WEAK_ROW = (name: string, date: string) => `Could be ${name} (due ${date}): only the amount and date are close. Not linked unless you tick it.`;
export let OCCURRENCE_WEAK_BADGE = (name: string) => `${name}?`;
/** Phase 4A.5.18: the manual-entry decision (Add/Edit form). */
export let RETURN_CHECK_TITLE = 'Is this money a returned card payment?';
export let RETURN_SEPARATE_LABEL = "No, it's separate income";
export let RETURN_DECIDE_HINT = 'Not sure yet? Close without saving and decide later; nothing is recorded until you choose.';
export let RETURN_ASK_LINK = 'This is a returned card payment…';
export let RETURN_NEEDS_DECISION = 'Choose whether this is a returned card payment, or close to decide later.';
export let OPENING_POSTED_LABEL = (account: string) => `It had already posted when I added ${account}`;
export let OPENING_POSTED_HINT = (account: string, date: string) => `Pending items dated before ${account} was added (${date}) count, because the balance you entered was the posted balance. If this one had already posted by then, it's already in that balance: mark it so and it stops counting.`;
export let MATCH_NOT_FEE = (difference: string) =>
  `Can't be linked: the statement differs from this transfer by ${difference}, which can't be a transfer fee (more arrived, or less left, than was transferred). Leave the row out and check the transfer.`;
/** Phase 4A.5.12: the import button says what it will do (rows linked to existing transactions add nothing). */
export let IMPORT_BUTTON = (added: number, linked: number, returns = 0) =>
  [added || (!linked && !returns) ? `Import ${added} transaction${added === 1 ? '' : 's'}` : '', linked ? `${added ? 'link' : 'Link'} ${linked} to existing` : '', returns ? `${added || linked ? 'record' : 'Record'} ${returns} returned payment${returns === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1');
export let PENDING_MATCH_UNRELATED = "The difference isn't related to these pending items; record the adjustment and keep them pending";
export let RECONCILED_MESSAGE = (account: string, date: string) => `${account} matches your bank's posted balance as of ${date}. No adjustment needed.`;

/**
 * Phase 4A.5.14: a transfer's settlement, chosen per leg in the Add/Edit form (each leg posts on its own). The form
 * shows this control for every transfer, so no pending state is ever hidden.
 */
export type TransferSettlementChoice = 'both' | 'sent' | 'received' | 'none';
export let TRANSFER_STATUS_LABEL = 'Status';
export let TRANSFER_STATUS_OPTIONS: readonly { value: TransferSettlementChoice; label: string }[] = [
  { value: 'both', label: 'Posted by both banks' },
  { value: 'sent', label: 'Sent · awaiting deposit' },
  { value: 'received', label: 'Received · not yet posted by the sending bank' },
  { value: 'none', label: 'Not posted by either bank yet' },
];
/** Phase 4A.5.17: the same choices for a card payment (a card's issuer posts a payment; nothing is "deposited"). */
export let transferStatusOptions = (toCard: boolean): readonly { value: TransferSettlementChoice; label: string }[] =>
  toCard ? TRANSFER_STATUS_OPTIONS.map((o) => (o.value === 'sent' ? { ...o, label: 'Sent · awaiting posting by the card issuer' } : o.value === 'received' ? { ...o, label: 'Posted by the card issuer · not yet by the paying bank' } : o)) : TRANSFER_STATUS_OPTIONS;
export let TRANSFER_STATUS_HINT = "Each side of a transfer posts on its own. Money on its way in isn't counted as available until the receiving bank posts it; money going out counts at once.";
export const transferChoiceOf = (fromPending: boolean, toPending: boolean): TransferSettlementChoice =>
  fromPending ? (toPending ? 'none' : 'received') : toPending ? 'sent' : 'both';
export const legsPendingOf = (c: TransferSettlementChoice): { fromPending: boolean; toPending: boolean } =>
  ({ both: { fromPending: false, toPending: false }, sent: { fromPending: false, toPending: true }, received: { fromPending: true, toPending: false }, none: { fromPending: true, toPending: true } })[c];
/**
 * Phase 5A: the daily ledger (Planning's schedule by account, and each day's breakdown). Every row says what it is:
 * recorded (already happened), planned (a future-dated transaction you recorded), scheduled, estimated or past due.
 */
export let LEDGER_ALL_CASH = 'All spendable cash';
export let LEDGER_SHOW = 'Show';
export let LEDGER_DAY_DETAILS = 'Day details';
export let LEDGER_DAY_LABEL = (date: string, scope: string) => `Day details: ${date}, ${scope}`;
export let LEDGER_BASIS: Record<'recorded' | 'pending' | 'planned' | 'scheduled' | 'estimated' | 'overdue' | 'hypothetical' | 'overdrawn', string> = {
  recorded: 'Recorded',
  pending: 'Recorded · pending',
  planned: 'Planned',
  scheduled: 'Scheduled',
  estimated: 'Estimated',
  overdue: 'Past due, counted today',
  hypothetical: 'What if',
  overdrawn: 'Overdrawn balance, still owed',
};
export let LEDGER_START_OF_DAY = 'Start of day';
/** Visual V3: Planning's day heading opens Day details; the short labels beside each day's figures (full names for screen readers). */
export let LEDGER_DAY_HINT = (verb: 'Select' | 'Tap') => `${verb} a date to see Day details: how that day's balance is worked out.`;
export let LEDGER_START_SHORT = 'Start';
export let LEDGER_LOWEST_SHORT = 'Lowest';
export let LEDGER_OWED_START_SHORT = 'Owed at start';
/** Visual V5: the combined view's starting balance already includes recorded activity (there is no combined transaction list). */
export let LEDGER_START_INCLUDES_RECORDED = "Start already includes every transaction you've recorded through today.";
export let LEDGER_PENDING_IN_LATER = 'Pending money in counts once it clears.';
export let LEDGER_RECORDED_ACTIVITY_NOTE = "Includes every transaction you've recorded through today on your spendable accounts. To see them one by one, open Transactions.";
export let LEDGER_VIEW_TRANSACTIONS = 'View transactions';
export let LEDGER_END_OF_DAY = 'End of day';
export let LEDGER_LOWEST = 'Lowest during the day';
export let LEDGER_BALANCE_AFTER = 'Balance after';
export let LEDGER_OWED_AFTER = 'Owed after';
/** Phase 5A.1 (D3): the combined view arranges money going out largest first; that is a presentation order, not the forecast's. */
export let LEDGER_SUMMARY = "How the end-of-day balance is worked out: the balance at the start of the day, then the day's money going out (listed largest first), then the money coming in. The forecast counts all of a day's money going out before any money coming in, so the order of the outgoing items doesn't change the day's lowest point or its end. The same numbers Safe to Spend and Planning use.";
export let LEDGER_SUMMARY_ACCOUNT = "How this account's end-of-day balance is worked out: the balance at the start of the day, then each item in the order the forecast applies it to this account. The same forecast Safe to Spend and Planning use.";
/** Phase 5A.1 (D1/D2): a payment or overdrawn balance a non-spendable account can't cover itself. */
/**
 * Phase 5A.1/5A.2: a payment or overdrawn balance a non-spendable account can't cover itself. Three things are kept
 * apart: the account's projected balance if the whole payment is taken from it (a conservative assumption, not a
 * prediction), the shortfall Safe to Spend counts against the spendable accounts (no account chosen), and what the bank
 * would actually do, which Clarity can't know.
 */
export let LEDGER_COVER_PAYMENT = (account: string, canCover: string, total: string, rest: string, own: boolean) =>
  own
    ? `${account} can cover ${canCover} of this ${total} payment. The other ${rest} is a shortfall: Safe to Spend counts it against your spendable accounts, and Clarity hasn't chosen which one covers it. The balance shown here assumes the whole ${total} is taken from ${account} with nothing moved in first. What your bank would actually do (pay it and overdraw the account, decline it, or charge a fee) depends on your bank; Clarity can't know.`
    : `${account} can cover ${canCover} of this ${total} payment. The other ${rest} is a shortfall counted here against your spendable accounts; Clarity hasn't chosen which one covers it.`;
/** A full-balance card payment sized to $0: an earlier full-balance payment to the same card that day already pays everything owed. */
export let FULL_BALANCE_COVERED = 'Covered by an earlier full-balance payment';
export let LEDGER_COVER_OVERDRAWN = (account: string, amount: string, own: boolean) =>
  `${account} is overdrawn by ${amount}. Safe to Spend counts it against your spendable accounts (Clarity hasn't chosen which).${own ? ' It stays in this account\'s balance until money is moved in.' : ''}`;
export let LEDGER_COVER_BADGE = (amount: string, overdrawn = false) => `${amount} ${overdrawn ? 'overdrawn' : 'shortfall'} · counted against spendable accounts`;
/** Phase 5A.2: shown above one account's schedule when a payment there is more than the account can cover. */
export let LEDGER_SHORTFALL_HINT = (account: string) =>
  `Some payments here are more than ${account} can cover. Its balances assume the full payment is taken from ${account}; the shortfall is counted against your spendable accounts (Clarity hasn't chosen which). What your bank would actually do can't be known.`;
export let LEDGER_ANCHOR: Record<'opening' | 'confirmed' | 'confirmed_from_records' | 'posted_in_records', (date: string) => string> = {
  opening: (d) => `Opening balance (${d})`,
  confirmed: (d) => `Confirmed balance (${d})`,
  // Phase 5A.1 (D4): figures Clarity works out (the one entered then isn't stored) are never called "confirmed"
  confirmed_from_records: (d) => `Balance on ${d}, reconstructed`,
  posted_in_records: (d) => `Posted balance on ${d}, as recorded now`,
};
export let LEDGER_ANCHOR_NOTE: Record<'opening' | 'confirmed' | 'confirmed_from_records' | 'posted_in_records', string> = {
  opening: 'the posted balance you entered when you added the account',
  confirmed: 'the posted balance you entered with Update balance',
  confirmed_from_records:
    "worked out from your records as they were when a balance adjustment was recorded on this date (from Update balance or a statement import). The figure entered then isn't stored, so it may differ from it: later edits or deletions of transactions dated on or before this date are included here and can't be shown separately",
  posted_in_records:
    "the balance was confirmed on this date without an adjustment, and Clarity doesn't have the time or figure of that confirmation, so it can't tell which of these transactions were recorded or changed after it",
};
export let LEDGER_RECORDED_AFTER = 'recorded after you confirmed the balance';
export let LEDGER_RECORDED_AFTER_ADJUSTMENT = 'recorded after that balance adjustment';
export let LEDGER_NOT_POSTED_BY = (d: string) => `not posted by ${d}, so not in that balance`;
export let LEDGER_ALREADY_INCLUDED = 'Already in this balance, not counted again';
export let LEDGER_EARLIER_INCLUDED = (n: number) => `${n} earlier transaction${n === 1 ? ' is' : 's are'} part of this balance and not counted again.`;
export let LEDGER_CHANGES_SINCE = (d: string) => `Changes since you confirmed it to transactions dated on or before ${d}`;
/**
 * Phase 5A.1 (D5): Clarity keeps no earlier versions of a transaction and no record of deleted ones, so it can name
 * transactions changed after the confirmation (their own change time) but never how much each one changed.
 */
export let LEDGER_CHANGES_NAMED = "Clarity doesn't keep earlier versions of a transaction, so it can't show how much each one below changed. A deleted transaction can't be listed.";
export let LEDGER_CHANGES_UNNAMED = "No transaction dated on or before that date was edited after you confirmed it, so this is likely a deleted transaction. Clarity doesn't keep deleted transactions, so it can't name it.";
/**
 * Phase 5A.3 (F3): a transaction recorded at exactly the time a balance was confirmed. Time can't place it; when the
 * figure entered supports exactly one placement it is used and said so, otherwise Clarity says it can't tell.
 */
export let LEDGER_SAME_TIME: Record<'in_confirmed' | 'after' | 'unknown', string> = {
  in_confirmed: 'recorded at the same moment as the confirmation; the confirmed figure shows it was already in it, so it isn\'t counted again',
  after: 'recorded at the same moment as the confirmation; the confirmed figure shows it wasn\'t in it',
  unknown: 'recorded at the same moment as the confirmation, so Clarity can\'t tell whether it was already in the confirmed figure; it\'s counted here',
};
export let LEDGER_CHANGES_SAME_TIME = "Some transactions were recorded at the same moment as this confirmation and Clarity can't tell whether they were already in it, so part or all of this difference may be them rather than a later edit or deletion.";
export let LEDGER_CHANGED_AFTER = (now: string, counted: boolean) => `changed after you confirmed this balance; now ${now}${counted ? '' : ', not counted'}`;
export let LEDGER_RECORDED_TODAY = 'Recorded balance today';
export let LEDGER_PENDING_HELD = 'Pending credits not yet available';
export let LEDGER_AVAILABLE_TODAY = 'Available at the start of today';
export let LEDGER_CUTOFF_RULE =
  "A confirmed balance is the bank's posted balance: anything still pending then isn't in it and is counted on top; a transaction dated on or before that date that you marked “Already included” is never counted again; anything else recorded afterwards is counted once.";
export let LEDGER_CARD_NOTE = "Projected card balances include only charges, payments and refunds you recorded or scheduled. Interest and fees you haven't recorded aren't included.";
export let LEDGER_ESTIMATED_INCOME = "Includes estimated income (≈), which may differ. Safe to Spend counts only income with a fixed amount.";
export let LEDGER_COVERED = 'Counted against your spendable accounts';

/**
 * Phase 5B.2: What-if (simulation) screen. A what-if is never saved; every label below says so in words, so
 * hypothetical figures can't be mistaken for real ones (never colour alone).
 */
export let WHATIF_TITLE = 'What if…';
export let WHATIF_BANNER = 'What-if: nothing here is saved. Your real transactions and plan are unchanged.';
export let WHATIF_BADGE = 'What-if';
/** The label the engine sees for a hypothetical record, so every engine text (Day details, warnings) names it as one. */
export let WHATIF_RECORD_LABEL = (label: string) => `What-if: ${label}`;
export let WHATIF_INVOLVES = 'Involves a what-if change';
/** Review F7: the real Add form opened while What-if is on screen. */
export let WHATIF_REAL_TX = "This records a real transaction. It isn't part of the what-if.";
export let WHATIF_ENTRY = 'Try a what-if';
export let WHATIF_ENTRY_HINT = 'See how a purchase, income, transfer or a change to a scheduled item would affect Safe to Spend. Nothing is saved.';
export let WHATIF_FROM_AFFORD = 'Try more changes in What-if';
export let WHATIF_EMPTY = 'Add a change to see what would happen. Nothing is saved, and your real plan stays as it is.';
export let WHATIF_ADD = 'Add a change';
export let WHATIF_START_OVER = 'Start over';
export let WHATIF_START_OVER_CONFIRM = 'Remove every change from this what-if? Nothing was saved.';
export let WHATIF_DISCARD_CONFIRM = 'Discard this what-if? Nothing was saved.';
export let WHATIF_CALCULATING = 'Calculating…';
export let WHATIF_INVALID = (n: number) => `This what-if can't be calculated: ${n} change${n === 1 ? ' needs' : 's need'} attention. Edit or remove ${n === 1 ? 'it' : 'them'}.`;
export let WHATIF_INVALID_WHY = 'Your real data or the date changed since this change was added.';
export let WHATIF_STATUS_POSTED = 'Posted today';
export let WHATIF_STATUS_PENDING = 'Pending';
export let WHATIF_STATUS_PLANNED = (d: string) => `Planned ${d}`;
export let WHATIF_STATUS_SCHEDULED = 'Scheduled item';
export let WHATIF_PLANNED_HINT = (d: string) => `Planned for ${d}. Posted or pending can only be chosen for a change dated today.`;
export let WHATIF_PENDING_INCOME = "Pending money in isn't spendable until it posts, so it doesn't raise Safe to Spend yet.";
export let WHATIF_TODAY_START = 'Start of today';
export let WHATIF_TODAY_START_NOTE = (n: number) => `Includes ${n} what-if change${n === 1 ? '' : 's'} recorded today.`;
export let WHATIF_OUTSIDE = 'Outside this version\'s forecast';
export let WHATIF_NO_CHANGED_DAYS = 'No day\'s closing balance changes.';
export let WHATIF_BEFORE = 'Now';
export let WHATIF_AFTER = 'With these changes';
export let WHATIF_KIND_LABELS = {
  purchase: 'Purchase',
  income: 'Income',
  transfer: 'Transfer or extra card payment',
  skip: 'Skip a scheduled item',
  move: 'Move a scheduled item',
  setAmount: 'Change a scheduled amount',
} as const;

/**
 * Phase 20: every text above is the English. The Spanish is in terms.es.ts, typed against this list, so a missing or
 * misnamed Spanish text fails the typecheck. Changing the language reassigns the exports above (live bindings): code
 * that imports them reads the current language without being edited.
 */
const EN = { TERMS, TX_PLANNED_NOT_INCLUDED, DESTINATIONS, HOLDING_KIND_LABEL, OCCURRENCE_STATUS_LABEL, INCOME_STATUS_LABEL, NO_SYNC_NOTICE, STATUS_HELP, UPCOMING_NOTE, UPCOMING_LATER_TITLE, BALANCE_ENTRY_HINT, LOWEST_THROUGH, LOWEST_MONTH_SUB, PAST_DUE_TITLE, CATCHUP_TITLE, CATCHUP_COUNT, PAST_DUE_SUMMARY, CATCHUP_HINT, CATCHUP_DONE, CATCHUP_ACTION_LABEL, PAID_TITLE, PAID_HINT, PAID_EMPTY, PAID_DUE, BALANCE_ENTRY_SHORT, BALANCE_ENTRY_MORE, CARD_BALANCE_ENTRY_HINT, UPDATE_BALANCE_HINT, UPDATE_BALANCE_PENDING_NOTE, SIGNED_BALANCE_ERROR, CARD_BALANCE_ERROR, ALREADY_INCLUDED_LABEL, ALREADY_INCLUDED_HINT, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, PENDING_MATCH_TITLE, PENDING_MATCH_NOTE, PENDING_PARTIAL_TITLE, PENDING_PARTIAL_NOTE, MATCH_CHOICE_TITLE, MATCH_NONE_LABEL, MATCH_SKIP_LABEL, MATCH_PENDING_NOTE, MATCH_POSTED_NOTE, MATCH_AMOUNT_NOTE, MATCH_TAKEN, MATCH_STALE_TITLE, MATCH_TRANSFER_NOTE, MATCH_FEE_LABEL, MATCH_FEE_NOTE, MATCH_RETURN_LABEL, MATCH_RETURN_NOTE, MATCH_PARTIAL_RETURN_LABEL, MATCH_PARTIAL_RETURN_NOTE, RETURN_ROW_BADGE, RETURN_ROW_TEXT, STATEMENT_RETURN_LABEL, STATEMENT_RETURN_NOTE, STATEMENT_RETURN_TITLE, STATEMENT_RETURN_NONE_LABEL, STATEMENT_RETURN_NEEDS_PAYMENT, STATEMENT_RETURN_ROW_TEXT, FEE_BLOCKED_BY_RETURNS, MARK_PAID_EXISTING_TITLE, MARK_PAID_NEW, MARK_PAID_CHOOSE, MARK_PAID_LINK_NOTE, MARK_PAID_SCHEDULED, MARK_PAID_SHOW_OLDER, MARK_PAID_OLDER_HINT, MARK_PAID_NO_OLDER, MARK_PAID_NOT_LISTED, LINK_ITEM_MISSING, LINK_OCCURRENCE_MISSING, LINK_INVALID, LINKED_TO_OCCURRENCE, OCCURRENCE_WEAK_HINT, OCCURRENCE_WEAK_ROW, OCCURRENCE_WEAK_BADGE, RETURN_CHECK_TITLE, RETURN_SEPARATE_LABEL, RETURN_DECIDE_HINT, RETURN_ASK_LINK, RETURN_NEEDS_DECISION, OPENING_POSTED_LABEL, OPENING_POSTED_HINT, MATCH_NOT_FEE, IMPORT_BUTTON, PENDING_MATCH_UNRELATED, RECONCILED_MESSAGE, TRANSFER_STATUS_LABEL, TRANSFER_STATUS_OPTIONS, transferStatusOptions, TRANSFER_STATUS_HINT, LEDGER_ALL_CASH, LEDGER_SHOW, LEDGER_DAY_DETAILS, LEDGER_DAY_LABEL, LEDGER_BASIS, LEDGER_START_OF_DAY, LEDGER_DAY_HINT, LEDGER_START_SHORT, LEDGER_LOWEST_SHORT, LEDGER_OWED_START_SHORT, LEDGER_START_INCLUDES_RECORDED, LEDGER_PENDING_IN_LATER, LEDGER_RECORDED_ACTIVITY_NOTE, LEDGER_VIEW_TRANSACTIONS, LEDGER_END_OF_DAY, LEDGER_LOWEST, LEDGER_BALANCE_AFTER, LEDGER_OWED_AFTER, LEDGER_SUMMARY, LEDGER_SUMMARY_ACCOUNT, LEDGER_COVER_PAYMENT, FULL_BALANCE_COVERED, LEDGER_COVER_OVERDRAWN, LEDGER_COVER_BADGE, LEDGER_SHORTFALL_HINT, LEDGER_ANCHOR, LEDGER_ANCHOR_NOTE, LEDGER_RECORDED_AFTER, LEDGER_RECORDED_AFTER_ADJUSTMENT, LEDGER_NOT_POSTED_BY, LEDGER_ALREADY_INCLUDED, LEDGER_EARLIER_INCLUDED, LEDGER_CHANGES_SINCE, LEDGER_CHANGES_NAMED, LEDGER_CHANGES_UNNAMED, LEDGER_SAME_TIME, LEDGER_CHANGES_SAME_TIME, LEDGER_CHANGED_AFTER, LEDGER_RECORDED_TODAY, LEDGER_PENDING_HELD, LEDGER_AVAILABLE_TODAY, LEDGER_CUTOFF_RULE, LEDGER_CARD_NOTE, LEDGER_ESTIMATED_INCOME, LEDGER_COVERED, WHATIF_TITLE, WHATIF_BANNER, WHATIF_BADGE, WHATIF_RECORD_LABEL, WHATIF_INVOLVES, WHATIF_REAL_TX, WHATIF_ENTRY, WHATIF_ENTRY_HINT, WHATIF_FROM_AFFORD, WHATIF_EMPTY, WHATIF_ADD, WHATIF_START_OVER, WHATIF_START_OVER_CONFIRM, WHATIF_DISCARD_CONFIRM, WHATIF_CALCULATING, WHATIF_INVALID, WHATIF_INVALID_WHY, WHATIF_STATUS_POSTED, WHATIF_STATUS_PENDING, WHATIF_STATUS_PLANNED, WHATIF_STATUS_SCHEDULED, WHATIF_PLANNED_HINT, WHATIF_PENDING_INCOME, WHATIF_TODAY_START, WHATIF_TODAY_START_NOTE, WHATIF_OUTSIDE, WHATIF_NO_CHANGED_DAYS, WHATIF_BEFORE, WHATIF_AFTER, WHATIF_KIND_LABELS };
type Fixed = 'TRANSFER_STATUS_OPTIONS' | 'transferStatusOptions';
export type TermsDict = Omit<Loc<typeof EN>, Fixed> & Pick<typeof EN, Fixed>;
onLocale((l) => {
  const d = (l === 'es' ? TERMS_ES : EN) as unknown as typeof EN;
  TERMS = d.TERMS;
  TX_PLANNED_NOT_INCLUDED = d.TX_PLANNED_NOT_INCLUDED;
  DESTINATIONS = d.DESTINATIONS;
  HOLDING_KIND_LABEL = d.HOLDING_KIND_LABEL;
  OCCURRENCE_STATUS_LABEL = d.OCCURRENCE_STATUS_LABEL;
  INCOME_STATUS_LABEL = d.INCOME_STATUS_LABEL;
  NO_SYNC_NOTICE = d.NO_SYNC_NOTICE;
  STATUS_HELP = d.STATUS_HELP;
  UPCOMING_NOTE = d.UPCOMING_NOTE;
  UPCOMING_LATER_TITLE = d.UPCOMING_LATER_TITLE;
  BALANCE_ENTRY_HINT = d.BALANCE_ENTRY_HINT;
  LOWEST_THROUGH = d.LOWEST_THROUGH;
  LOWEST_MONTH_SUB = d.LOWEST_MONTH_SUB;
  PAST_DUE_TITLE = d.PAST_DUE_TITLE;
  CATCHUP_TITLE = d.CATCHUP_TITLE;
  CATCHUP_COUNT = d.CATCHUP_COUNT;
  PAST_DUE_SUMMARY = d.PAST_DUE_SUMMARY;
  CATCHUP_HINT = d.CATCHUP_HINT;
  CATCHUP_DONE = d.CATCHUP_DONE;
  CATCHUP_ACTION_LABEL = d.CATCHUP_ACTION_LABEL;
  PAID_TITLE = d.PAID_TITLE;
  PAID_HINT = d.PAID_HINT;
  PAID_EMPTY = d.PAID_EMPTY;
  PAID_DUE = d.PAID_DUE;
  BALANCE_ENTRY_SHORT = d.BALANCE_ENTRY_SHORT;
  BALANCE_ENTRY_MORE = d.BALANCE_ENTRY_MORE;
  CARD_BALANCE_ENTRY_HINT = d.CARD_BALANCE_ENTRY_HINT;
  UPDATE_BALANCE_HINT = d.UPDATE_BALANCE_HINT;
  UPDATE_BALANCE_PENDING_NOTE = d.UPDATE_BALANCE_PENDING_NOTE;
  SIGNED_BALANCE_ERROR = d.SIGNED_BALANCE_ERROR;
  CARD_BALANCE_ERROR = d.CARD_BALANCE_ERROR;
  ALREADY_INCLUDED_LABEL = d.ALREADY_INCLUDED_LABEL;
  ALREADY_INCLUDED_HINT = d.ALREADY_INCLUDED_HINT;
  HISTORY_ONLY_BADGE = d.HISTORY_ONLY_BADGE;
  HISTORY_ONLY_REASON = d.HISTORY_ONLY_REASON;
  BEFORE_OPENING_BADGE = d.BEFORE_OPENING_BADGE;
  BEFORE_OPENING_REASON = d.BEFORE_OPENING_REASON;
  PENDING_MATCH_TITLE = d.PENDING_MATCH_TITLE;
  PENDING_MATCH_NOTE = d.PENDING_MATCH_NOTE;
  PENDING_PARTIAL_TITLE = d.PENDING_PARTIAL_TITLE;
  PENDING_PARTIAL_NOTE = d.PENDING_PARTIAL_NOTE;
  MATCH_CHOICE_TITLE = d.MATCH_CHOICE_TITLE;
  MATCH_NONE_LABEL = d.MATCH_NONE_LABEL;
  MATCH_SKIP_LABEL = d.MATCH_SKIP_LABEL;
  MATCH_PENDING_NOTE = d.MATCH_PENDING_NOTE;
  MATCH_POSTED_NOTE = d.MATCH_POSTED_NOTE;
  MATCH_AMOUNT_NOTE = d.MATCH_AMOUNT_NOTE;
  MATCH_TAKEN = d.MATCH_TAKEN;
  MATCH_STALE_TITLE = d.MATCH_STALE_TITLE;
  MATCH_TRANSFER_NOTE = d.MATCH_TRANSFER_NOTE;
  MATCH_FEE_LABEL = d.MATCH_FEE_LABEL;
  MATCH_FEE_NOTE = d.MATCH_FEE_NOTE;
  MATCH_RETURN_LABEL = d.MATCH_RETURN_LABEL;
  MATCH_RETURN_NOTE = d.MATCH_RETURN_NOTE;
  MATCH_PARTIAL_RETURN_LABEL = d.MATCH_PARTIAL_RETURN_LABEL;
  MATCH_PARTIAL_RETURN_NOTE = d.MATCH_PARTIAL_RETURN_NOTE;
  RETURN_ROW_BADGE = d.RETURN_ROW_BADGE;
  RETURN_ROW_TEXT = d.RETURN_ROW_TEXT;
  STATEMENT_RETURN_LABEL = d.STATEMENT_RETURN_LABEL;
  STATEMENT_RETURN_NOTE = d.STATEMENT_RETURN_NOTE;
  STATEMENT_RETURN_TITLE = d.STATEMENT_RETURN_TITLE;
  STATEMENT_RETURN_NONE_LABEL = d.STATEMENT_RETURN_NONE_LABEL;
  STATEMENT_RETURN_NEEDS_PAYMENT = d.STATEMENT_RETURN_NEEDS_PAYMENT;
  STATEMENT_RETURN_ROW_TEXT = d.STATEMENT_RETURN_ROW_TEXT;
  FEE_BLOCKED_BY_RETURNS = d.FEE_BLOCKED_BY_RETURNS;
  MARK_PAID_EXISTING_TITLE = d.MARK_PAID_EXISTING_TITLE;
  MARK_PAID_NEW = d.MARK_PAID_NEW;
  MARK_PAID_CHOOSE = d.MARK_PAID_CHOOSE;
  MARK_PAID_LINK_NOTE = d.MARK_PAID_LINK_NOTE;
  MARK_PAID_SCHEDULED = d.MARK_PAID_SCHEDULED;
  MARK_PAID_SHOW_OLDER = d.MARK_PAID_SHOW_OLDER;
  MARK_PAID_OLDER_HINT = d.MARK_PAID_OLDER_HINT;
  MARK_PAID_NO_OLDER = d.MARK_PAID_NO_OLDER;
  MARK_PAID_NOT_LISTED = d.MARK_PAID_NOT_LISTED;
  LINK_ITEM_MISSING = d.LINK_ITEM_MISSING;
  LINK_OCCURRENCE_MISSING = d.LINK_OCCURRENCE_MISSING;
  LINK_INVALID = d.LINK_INVALID;
  LINKED_TO_OCCURRENCE = d.LINKED_TO_OCCURRENCE;
  OCCURRENCE_WEAK_HINT = d.OCCURRENCE_WEAK_HINT;
  OCCURRENCE_WEAK_ROW = d.OCCURRENCE_WEAK_ROW;
  OCCURRENCE_WEAK_BADGE = d.OCCURRENCE_WEAK_BADGE;
  RETURN_CHECK_TITLE = d.RETURN_CHECK_TITLE;
  RETURN_SEPARATE_LABEL = d.RETURN_SEPARATE_LABEL;
  RETURN_DECIDE_HINT = d.RETURN_DECIDE_HINT;
  RETURN_ASK_LINK = d.RETURN_ASK_LINK;
  RETURN_NEEDS_DECISION = d.RETURN_NEEDS_DECISION;
  OPENING_POSTED_LABEL = d.OPENING_POSTED_LABEL;
  OPENING_POSTED_HINT = d.OPENING_POSTED_HINT;
  MATCH_NOT_FEE = d.MATCH_NOT_FEE;
  IMPORT_BUTTON = d.IMPORT_BUTTON;
  PENDING_MATCH_UNRELATED = d.PENDING_MATCH_UNRELATED;
  RECONCILED_MESSAGE = d.RECONCILED_MESSAGE;
  TRANSFER_STATUS_LABEL = d.TRANSFER_STATUS_LABEL;
  TRANSFER_STATUS_OPTIONS = d.TRANSFER_STATUS_OPTIONS;
  transferStatusOptions = d.transferStatusOptions;
  TRANSFER_STATUS_HINT = d.TRANSFER_STATUS_HINT;
  LEDGER_ALL_CASH = d.LEDGER_ALL_CASH;
  LEDGER_SHOW = d.LEDGER_SHOW;
  LEDGER_DAY_DETAILS = d.LEDGER_DAY_DETAILS;
  LEDGER_DAY_LABEL = d.LEDGER_DAY_LABEL;
  LEDGER_BASIS = d.LEDGER_BASIS;
  LEDGER_START_OF_DAY = d.LEDGER_START_OF_DAY;
  LEDGER_DAY_HINT = d.LEDGER_DAY_HINT;
  LEDGER_START_SHORT = d.LEDGER_START_SHORT;
  LEDGER_LOWEST_SHORT = d.LEDGER_LOWEST_SHORT;
  LEDGER_OWED_START_SHORT = d.LEDGER_OWED_START_SHORT;
  LEDGER_START_INCLUDES_RECORDED = d.LEDGER_START_INCLUDES_RECORDED;
  LEDGER_PENDING_IN_LATER = d.LEDGER_PENDING_IN_LATER;
  LEDGER_RECORDED_ACTIVITY_NOTE = d.LEDGER_RECORDED_ACTIVITY_NOTE;
  LEDGER_VIEW_TRANSACTIONS = d.LEDGER_VIEW_TRANSACTIONS;
  LEDGER_END_OF_DAY = d.LEDGER_END_OF_DAY;
  LEDGER_LOWEST = d.LEDGER_LOWEST;
  LEDGER_BALANCE_AFTER = d.LEDGER_BALANCE_AFTER;
  LEDGER_OWED_AFTER = d.LEDGER_OWED_AFTER;
  LEDGER_SUMMARY = d.LEDGER_SUMMARY;
  LEDGER_SUMMARY_ACCOUNT = d.LEDGER_SUMMARY_ACCOUNT;
  LEDGER_COVER_PAYMENT = d.LEDGER_COVER_PAYMENT;
  FULL_BALANCE_COVERED = d.FULL_BALANCE_COVERED;
  LEDGER_COVER_OVERDRAWN = d.LEDGER_COVER_OVERDRAWN;
  LEDGER_COVER_BADGE = d.LEDGER_COVER_BADGE;
  LEDGER_SHORTFALL_HINT = d.LEDGER_SHORTFALL_HINT;
  LEDGER_ANCHOR = d.LEDGER_ANCHOR;
  LEDGER_ANCHOR_NOTE = d.LEDGER_ANCHOR_NOTE;
  LEDGER_RECORDED_AFTER = d.LEDGER_RECORDED_AFTER;
  LEDGER_RECORDED_AFTER_ADJUSTMENT = d.LEDGER_RECORDED_AFTER_ADJUSTMENT;
  LEDGER_NOT_POSTED_BY = d.LEDGER_NOT_POSTED_BY;
  LEDGER_ALREADY_INCLUDED = d.LEDGER_ALREADY_INCLUDED;
  LEDGER_EARLIER_INCLUDED = d.LEDGER_EARLIER_INCLUDED;
  LEDGER_CHANGES_SINCE = d.LEDGER_CHANGES_SINCE;
  LEDGER_CHANGES_NAMED = d.LEDGER_CHANGES_NAMED;
  LEDGER_CHANGES_UNNAMED = d.LEDGER_CHANGES_UNNAMED;
  LEDGER_SAME_TIME = d.LEDGER_SAME_TIME;
  LEDGER_CHANGES_SAME_TIME = d.LEDGER_CHANGES_SAME_TIME;
  LEDGER_CHANGED_AFTER = d.LEDGER_CHANGED_AFTER;
  LEDGER_RECORDED_TODAY = d.LEDGER_RECORDED_TODAY;
  LEDGER_PENDING_HELD = d.LEDGER_PENDING_HELD;
  LEDGER_AVAILABLE_TODAY = d.LEDGER_AVAILABLE_TODAY;
  LEDGER_CUTOFF_RULE = d.LEDGER_CUTOFF_RULE;
  LEDGER_CARD_NOTE = d.LEDGER_CARD_NOTE;
  LEDGER_ESTIMATED_INCOME = d.LEDGER_ESTIMATED_INCOME;
  LEDGER_COVERED = d.LEDGER_COVERED;
  WHATIF_TITLE = d.WHATIF_TITLE;
  WHATIF_BANNER = d.WHATIF_BANNER;
  WHATIF_BADGE = d.WHATIF_BADGE;
  WHATIF_RECORD_LABEL = d.WHATIF_RECORD_LABEL;
  WHATIF_INVOLVES = d.WHATIF_INVOLVES;
  WHATIF_REAL_TX = d.WHATIF_REAL_TX;
  WHATIF_ENTRY = d.WHATIF_ENTRY;
  WHATIF_ENTRY_HINT = d.WHATIF_ENTRY_HINT;
  WHATIF_FROM_AFFORD = d.WHATIF_FROM_AFFORD;
  WHATIF_EMPTY = d.WHATIF_EMPTY;
  WHATIF_ADD = d.WHATIF_ADD;
  WHATIF_START_OVER = d.WHATIF_START_OVER;
  WHATIF_START_OVER_CONFIRM = d.WHATIF_START_OVER_CONFIRM;
  WHATIF_DISCARD_CONFIRM = d.WHATIF_DISCARD_CONFIRM;
  WHATIF_CALCULATING = d.WHATIF_CALCULATING;
  WHATIF_INVALID = d.WHATIF_INVALID;
  WHATIF_INVALID_WHY = d.WHATIF_INVALID_WHY;
  WHATIF_STATUS_POSTED = d.WHATIF_STATUS_POSTED;
  WHATIF_STATUS_PENDING = d.WHATIF_STATUS_PENDING;
  WHATIF_STATUS_PLANNED = d.WHATIF_STATUS_PLANNED;
  WHATIF_STATUS_SCHEDULED = d.WHATIF_STATUS_SCHEDULED;
  WHATIF_PLANNED_HINT = d.WHATIF_PLANNED_HINT;
  WHATIF_PENDING_INCOME = d.WHATIF_PENDING_INCOME;
  WHATIF_TODAY_START = d.WHATIF_TODAY_START;
  WHATIF_TODAY_START_NOTE = d.WHATIF_TODAY_START_NOTE;
  WHATIF_OUTSIDE = d.WHATIF_OUTSIDE;
  WHATIF_NO_CHANGED_DAYS = d.WHATIF_NO_CHANGED_DAYS;
  WHATIF_BEFORE = d.WHATIF_BEFORE;
  WHATIF_AFTER = d.WHATIF_AFTER;
  WHATIF_KIND_LABELS = d.WHATIF_KIND_LABELS;
});
