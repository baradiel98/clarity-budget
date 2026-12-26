import { annualEquivalentCents, expandOccurrences, monthlyEquivalentCents, type Forecast } from '@clarity/engine';
import { addDays, formatCents, formatShortDate, tr, type Cents, type ISODate, type RecurringItem, type Transaction, type WorkspaceData } from '@clarity/shared';
import { hasEnded } from './paydays';
import { recurringAmountView } from './recurringView';

/**
 * Planning's explanations for both apps: why a balance moved (or didn't) and what a list's total is made of.
 * Nothing here changes a figure of the forecast: everything is read from it, and a line is left out when its parts
 * wouldn't add up to the amount shown.
 */

/** How far past the list a card's next full-balance payment is looked for (the engine's own limit for a payment to count). */
const PAYMENT_LOOKAHEAD_DAYS = 62;

const list = (xs: readonly string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${tr('and', 'y')} ${xs.at(-1)}`;

/**
 * By forecast event id: for what is charged to a card, the payment that moves the cash; for a full-balance card payment,
 * what its amount is made of. With both, every balance in the list follows from the rows that can be seen.
 */
export function cardPaymentNotes(data: WorkspaceData, forecast: Forecast): Map<string, string> {
  const notes = new Map<string, string>();
  for (const card of data.accounts) {
    if (card.type !== 'credit_card') continue;
    const money = (c: Cents) => formatCents(c, card.currency);
    const onCard = (e: Forecast['days'][number]['events'][number]) => (e.applied ?? []).reduce((n, l) => n + (l.accountId === card.id ? l.deltaCents : 0), 0);
    const paysAll = (e: Forecast['days'][number]['events'][number]) => e.occurrence?.amountBasis === 'card_balance' && e.occurrence.toAccountId === card.id && !e.coveredByEarlierPayment;
    const moved = forecast.days.reduce((n, d) => n + d.events.reduce((m, e) => m + onCard(e), 0), 0);
    /** Owed before the first day's changes, or still owed after a payment. */
    let owed = moved - (forecast.endBalances[card.id] ?? 0);
    let first = true;
    let parts: { label: string; cents: Cents }[] = [];
    /** Charged to the card and not yet in a full payment. */
    let waiting: { id: string; note: (payment: string) => void }[] = [];
    for (const day of forecast.days) {
      const pay = day.events.find(paysAll);
      if (pay) {
        const amount = pay.occurrence!.amountCents;
        const items = parts.reduce((n, p) => n + p.cents, 0);
        if (amount > 0 && parts.length > 0 && owed + items === amount) {
          const start = owed !== 0 ? [first ? tr(`${money(owed)} owed today`, `${money(owed)} que debes hoy`) : tr(`${money(owed)} still owed`, `${money(owed)} que aún debes`)] : [];
          const rest = parts.length <= 3
            ? parts.map((p) => `${p.cents < 0 ? '− ' : start.length || p !== parts[0] ? '+ ' : ''}${p.label} ${money(Math.abs(p.cents))}`)
            : [tr(`${start.length ? '+ ' : ''}${money(items)} from the ${parts.length} card items above`, `${start.length ? '+ ' : ''}${money(items)} de los ${parts.length} cargos a la tarjeta de arriba`)];
          notes.set(pay.id, `${[...start, ...rest].join(' ')}`);
        }
        for (const w of waiting) w.note(tr(`counted in ${pay.label} on ${formatShortDate(day.date)}`, `se cuenta en ${pay.label} el ${formatShortDate(day.date)}`));
        owed = owed + items - day.events.reduce((n, e) => n + (e.occurrence?.amountBasis === 'card_balance' ? onCard(e) : 0), 0);
        first = false;
        parts = [];
        waiting = [];
      }
      for (const e of day.events) {
        const delta = onCard(e);
        if (!delta || e.occurrence?.amountBasis === 'card_balance') continue;
        parts.push({ label: e.label, cents: -delta });
        if (e.cashDeltaCents === 0) waiting.push({ id: e.id, note: (payment) => notes.set(e.id, tr(`On ${card.name}: ${payment}`, `Con ${card.name}: ${payment}`)) });
      }
    }
    if (!waiting.length) continue;
    const later = expandOccurrences(data.recurring.filter((r) => r.amount.type === 'card_full_balance' && r.toAccountId === card.id), data.exceptions, data.transactions,
      { from: addDays(forecast.horizonEnd, 1), to: addDays(forecast.horizonEnd, PAYMENT_LOOKAHEAD_DAYS), today: forecast.today })
      .filter((o) => o.status !== 'skipped').sort((a, b) => a.date.localeCompare(b.date))[0];
    for (const w of waiting) w.note(later
      ? tr(`counted in ${later.name} on ${formatShortDate(later.date)}, after this list ends`, `se cuenta en ${later.name} el ${formatShortDate(later.date)}, después de esta lista`)
      : tr('your cash changes when you pay the card', 'tu efectivo cambia cuando pagas la tarjeta'));
  }
  return notes;
}

export interface PlanTotals {
  monthlyCents: Cents;
  annualCents: Cents;
  /** What the total leaves out or spreads over the year, one plain sentence each. */
  notes: string[];
  /** The names left out that would be expected in it, for the folded heading: "without Card payment". */
  without: string | null;
}

/** A list's monthly and yearly total, from the same amounts its rows show (an estimate's forecast figure, never the "usual" one behind it). */
export function planTotals(items: readonly RecurringItem[], transactions: readonly Transaction[], today: ISODate): PlanTotals {
  let monthlyCents = 0, annualCents = 0;
  const left = { card: [] as string[], unknown: [] as string[], paused: [] as string[], once: [] as string[], ended: [] as string[] };
  const spread: string[] = [];
  for (const r of items) {
    const v = recurringAmountView(r, transactions);
    if (r.paused) left.paused.push(r.name);
    else if (v.kind === 'card_full_balance') left.card.push(r.name);
    else if (v.kind === 'unknown') left.unknown.push(r.name);
    else if (r.schedule.freq === 'once') left.once.push(r.name);
    else if (hasEnded(r, today)) left.ended.push(r.name); // Phase 63
    else {
      monthlyCents += monthlyEquivalentCents(r.schedule, v.forecastCents);
      annualCents += annualEquivalentCents(r.schedule, v.forecastCents);
      if (r.schedule.freq !== 'monthly' || r.schedule.interval !== 1) spread.push(r.name);
    }
  }
  const one = (xs: string[], en: [string, string], es: [string, string]) => xs.length ? [tr(`${list(xs)} ${en[xs.length > 1 ? 1 : 0]}`, `${list(xs)} ${es[xs.length > 1 ? 1 : 0]}`)] : [];
  const notes = [
    ...one(spread, ['isn’t once a month: its yearly amount is divided by 12.', 'aren’t once a month: their yearly amounts are divided by 12.'], ['no es una vez al mes: su monto anual se divide entre 12.', 'no son una vez al mes: sus montos anuales se dividen entre 12.']),
    ...one(left.card, ['isn’t included: it pays whatever the card owes, so its amount changes.', 'aren’t included: they pay whatever the cards owe, so their amounts change.'], ['no se incluye: paga lo que se deba en la tarjeta, así que su monto cambia.', 'no se incluyen: pagan lo que se deba en las tarjetas, así que sus montos cambian.']),
    ...one(left.unknown, ['isn’t included: it has no amount yet.', 'aren’t included: they have no amount yet.'], ['no se incluye: aún no tiene monto.', 'no se incluyen: aún no tienen monto.']),
    ...one(left.once, ['isn’t included: it happens only once.', 'aren’t included: they happen only once.'], ['no se incluye: ocurre una sola vez.', 'no se incluyen: ocurren una sola vez.']),
    ...one(left.ended, ['isn’t included: it has ended.', 'aren’t included: they have ended.'], ['no se incluye: ya terminó.', 'no se incluyen: ya terminaron.']),
    ...one(left.paused, ['isn’t included: it’s paused.', 'aren’t included: they’re paused.'], ['no se incluye: está en pausa.', 'no se incluyen: están en pausa.']),
  ];
  const out = [...left.card, ...left.unknown];
  return { monthlyCents, annualCents, notes, without: out.length ? tr(`without ${list(out)}`, `sin ${list(out)}`) : null };
}
