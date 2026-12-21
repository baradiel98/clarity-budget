import { accountBalance, buildDailyLedger, cashHistory, isCashAccount, planningWindowEnd, postedBalance, type LedgerBasis } from '@clarity/engine';
import { addDays, formatCents, type Account, type CurrencyCode, type ID, type ISODate, type WorkspaceData, tr } from '@clarity/shared';
import { engineInput } from './selectors';

/**
 * Phase 10M: "Your bank should show": what each account should hold at the end of a chosen day.
 *  - Today and past days: the engine's RECORDED balance (`accountBalance`), split into posted (`postedBalance`, what a
 *    bank shows as cleared) and pending, from the transactions the user recorded. Before an account's opening date the
 *    balance is not known (the same rule as the Home chart's `cashHistory`), so it is never guessed.
 *  - Future days: the engine's PROJECTED balance from the Planning daily ledger (`buildDailyLedger`, the same forecast
 *    Planning shows, scheduled items and estimates included), up to the Planning window's end; later days are not shown.
 * Nothing new is calculated: every figure is one the engine already gives.
 * Only bank and cash accounts are listed (owner, Phase 10M): a credit card's balance is money owed, not money in the
 * bank, so cards are left out; paying the card shows as the payment leaving the account it is paid from.
 */
export type BalanceDayKind = 'past' | 'today' | 'future' | 'beyond';

export interface BalanceDayAccount {
  accountId: ID;
  name: string;
  type: Account['type'];
  currency: CurrencyCode;
  /** Counted in spendable cash (Home's recorded balance). */
  spendable: boolean;
  /** False before the account's opening date (no figure is shown). */
  known: boolean;
  knownFrom: ISODate;
  /** End-of-day balance: recorded (past/today) or projected (future). */
  cents: number | null;
  /** Past and today only: the part already posted, and the part still pending. */
  postedCents: number | null;
  pendingCents: number | null;
}

export interface BalanceDayRow {
  date: ISODate;
  /** What changed the balance that day (payees, bills, paychecks); empty for a quiet day. */
  labels: string[];
  /** Projected rows: how sure each item is (scheduled, estimated…); empty for recorded rows. */
  bases: LedgerBasis[];
  changeCents: number;
  endCents: number;
}

export interface BalanceDayView {
  today: ISODate;
  date: ISODate;
  kind: BalanceDayKind;
  /** The last day a projection is shown for (Planning's window). */
  windowEnd: ISODate;
  accounts: BalanceDayAccount[];
  /** Spendable cash at the end of the day (base currency): recorded or projected; null when not known. */
  cashCents: number | null;
  baseCurrency: CurrencyCode;
  /** The account the day-by-day table is for, and its rows (oldest first). */
  focusId: ID | null;
  startCents: number | null;
  startDate: ISODate | null;
  rows: BalanceDayRow[];
}

/**
 * Phase 19c (owner: "tell me how much money I am supposed to have the day I login"): the Home card that shows Balance
 * by day for TODAY. Same figures as `buildBalanceDay(data, today, today)`; each account's POSTED balance (what a bank
 * app shows as cleared), with any pending amount noted under it. Shared by web and mobile.
 */
export const BANK_TODAY_UI = {
  get title() { return tr('Your bank should show', 'Tu banco debería mostrar'); },
  /** Phase 23: the short link beside the title; `check` stays its full name for assistive technology. */
  get checkShort() { return tr('Check', 'Comparar'); },
  get check() { return tr('Check against my bank', 'Comparar con mi banco'); },
  /** Under an account: only when something is pending. */
  pending: (cents: number | null, currency: CurrencyCode): string => (cents === null || cents === 0 ? '' : tr(`${formatCents(cents, currency, { sign: 'always' })} still pending`, `${formatCents(cents, currency, { sign: 'always' })} aún pendiente`)),
  get note() { return tr('Posted balances, from what you recorded. Pending amounts may not be in your bank yet. Cards show what you owe.', 'Saldos procesados, según lo que registraste. Los montos pendientes quizá todavía no aparezcan en tu banco. Las tarjetas muestran lo que debes.'); },
} as const;

const DAYS_BACK = 7;

export function buildBalanceDay(data: WorkspaceData, today: ISODate, date: ISODate, focusId?: ID | null): BalanceDayView {
  const base = data.settings.baseCurrency;
  const input = engineInput(data, today);
  const windowEnd = planningWindowEnd(input);
  const kind: BalanceDayKind = date < today ? 'past' : date === today ? 'today' : date <= windowEnd ? 'future' : 'beyond';
  const active = data.accounts.filter((a) => !a.archived && a.type !== 'credit_card'); // money in the bank only
  const tx = data.transactions;
  const ledgers = kind === 'future' ? new Map(active.map((a) => [a.id, buildDailyLedger(input, { kind: 'account', accountId: a.id })])) : new Map();
  const accounts: BalanceDayAccount[] = active.map((a) => {
    const known = date >= a.openingDate && kind !== 'beyond';
    let cents: number | null = null;
    let posted: number | null = null;
    if (known && kind === 'future') cents = ledgers.get(a.id)?.days.find((d: { date: string }) => d.date === date)?.endCents ?? null;
    else if (known) { cents = accountBalance(a, tx, date); posted = postedBalance(a, tx, date); }
    return {
      accountId: a.id, name: a.name, type: a.type, currency: a.currency, spendable: isCashAccount(a, base), known: known && cents !== null, knownFrom: a.openingDate,
      cents, postedCents: posted, pendingCents: posted === null || cents === null ? null : cents - posted,
    };
  });

  // spendable cash: the Home chart's recorded history, or Planning's combined forecast
  let cashCents: number | null = null;
  if (kind === 'past' || kind === 'today') cashCents = cashHistory(data.accounts, tx, date, date, base)[0]?.cents ?? null;
  else if (kind === 'future') cashCents = buildDailyLedger(input, { kind: 'cash' }).days.find((d) => d.date === date)?.endCents ?? null;

  // the day-by-day table for one account: the 7 days up to a past day, or today through a future day
  const focus = active.find((a) => a.id === focusId) ?? active.find((a) => isCashAccount(a, base)) ?? active[0] ?? null;
  const rows: BalanceDayRow[] = [];
  let startCents: number | null = null;
  let startDate: ISODate | null = null;
  if (focus && kind !== 'beyond' && date >= focus.openingDate) {
    if (kind === 'future') {
      const days = ledgers.get(focus.id)!.days.filter((d: { date: string }) => d.date >= today && d.date <= date);
      startDate = today;
      startCents = accountBalance(focus, tx, today);
      for (const d of days) {
        if (d.date === today) continue; // today's recorded activity is already in the start figure
        if (d.entries.length === 0 && d.date !== date) continue;
        rows.push({ date: d.date, labels: d.entries.map((e: { label: string }) => e.label), bases: d.entries.map((e: { basis: LedgerBasis }) => e.basis), changeCents: d.endCents - d.startCents, endCents: d.endCents });
      }
    } else {
      const from = maxDate(addDays(date, -(DAYS_BACK - 1)), focus.openingDate);
      startDate = addDays(from, -1);
      startCents = startDate >= focus.openingDate ? accountBalance(focus, tx, startDate) : null;
      let prev = startCents ?? focus.openingBalanceCents;
      for (let d = from; d <= date; d = addDays(d, 1)) {
        const end = accountBalance(focus, tx, d);
        const labels = tx.filter((t) => t.accountId === focus.id && t.date === d).map((t) => label(data, t));
        if (labels.length > 0 || end !== prev || d === date) rows.push({ date: d, labels, bases: [], changeCents: end - prev, endCents: end });
        prev = end;
      }
    }
  }
  return { today, date, kind, windowEnd, accounts, cashCents, baseCurrency: base, focusId: focus?.id ?? null, startCents, startDate, rows };
}

const maxDate = (a: ISODate, b: ISODate) => (a > b ? a : b);

function label(data: WorkspaceData, t: WorkspaceData['transactions'][number]): string {
  if (t.kind === 'transfer') {
    const other = data.transactions.find((x) => x.transferGroupId && x.transferGroupId === t.transferGroupId && x.id !== t.id);
    const name = other ? data.accounts.find((a) => a.id === other.accountId)?.name : undefined;
    return `${t.amountCents < 0 ? 'To' : 'From'} ${name ?? 'another account'}`;
  }
  if (t.kind === 'adjustment') return tr('Balance update', 'Actualización de saldo');
  return t.merchant || data.categories.find((c) => c.id === t.categoryId)?.name || (t.kind === 'income' ? tr('Income', 'Ingresos') : tr('Spending', 'Gastos'));
}
