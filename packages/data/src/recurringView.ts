import { tr } from '@clarity/shared';
import type { Cents, RecurringItem, Transaction } from '@clarity/shared';
import { historyEstimate } from '@clarity/engine';

/**
 * How a recurring item's amount is shown in Planning (web and mobile).
 * For a variable bill there are two legitimate numbers:
 *  - `typicalCents`: what the user entered as the usual amount;
 *  - `forecastCents`: what the forecast actually uses — the engine's `historyEstimate` (average of the
 *    last 3 recorded payments) when there is history, otherwise the user's amount.
 * Nothing is calculated here; the forecast figure comes from the same engine function the forecast uses.
 */
export type RecurringAmountView =
  | { kind: 'fixed'; forecastCents: Cents }
  | { kind: 'estimate'; forecastCents: Cents; typicalCents: Cents; basis: 'history_average' | 'user_estimate' }
  | { kind: 'unknown' }
  | { kind: 'card_full_balance' };

export function recurringAmountView(item: RecurringItem, transactions: readonly Transaction[]): RecurringAmountView {
  const a = item.amount;
  switch (a.type) {
    case 'fixed':
      return { kind: 'fixed', forecastCents: a.cents };
    case 'variable': {
      const h = historyEstimate(item.id, transactions);
      return { kind: 'estimate', forecastCents: h ?? a.cents, typicalCents: a.cents, basis: h === null ? 'user_estimate' : 'history_average' };
    }
    case 'unknown':
      return { kind: 'unknown' };
    case 'card_full_balance':
      return { kind: 'card_full_balance' };
  }
}

/** One short line under an estimated item explaining where the forecast figure comes from. */
export function estimateNote(v: Extract<RecurringAmountView, { kind: 'estimate' }>, fmt: (c: Cents) => string): string {
  return v.basis === 'history_average'
    ? v.forecastCents === v.typicalCents
      ? tr('Estimate: average of recent payments', 'Estimado: promedio de los pagos recientes')
      : tr(`Estimate: average of recent payments (you entered ${fmt(v.typicalCents)} as the usual amount)`, `Estimado: promedio de los pagos recientes (pusiste ${fmt(v.typicalCents)} como monto usual)`)
    : tr('Estimate: the usual amount you entered (no payments recorded yet)', 'Estimado: el monto usual que pusiste (aún no hay pagos registrados)');
}

/* Phase 64 (review L15): the forecast's own words, said in plain ones where they are used */
export const FULL_BALANCE_MEANS = () => tr('Full balance: pays off everything owed on the card that day.', 'Saldo total: paga todo lo que se deba en la tarjeta ese día.');
export const PROJECTED_CASH_MEANS = () => tr('Each day shows its projected available cash: what you have now, plus the income and minus the bills scheduled up to that day.', 'Cada día muestra su efectivo disponible proyectado: lo que tienes ahora, más los ingresos y menos los pagos programados hasta ese día.');
export const BALANCE_ON_DATE_MEANS = (day: string) => tr(`Projected available cash at the end of ${day}: what you have now, plus the income and minus the bills scheduled up to then.`, `Efectivo disponible proyectado al final del ${day}: lo que tienes ahora, más los ingresos y menos los pagos programados hasta entonces.`);
