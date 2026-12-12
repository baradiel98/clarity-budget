import { formatCents, formatShortDate, formatWeekdayDate, LEDGER_BASIS, type CurrencyCode, type ID, type ISODate, tr, onLocale } from '@clarity/shared';
import type { DailyLedger, LedgerDay, LedgerEntry } from '@clarity/engine';

/**
 * Phase 6C: what leads to the lowest point of Planning's forecast, for the scope Planning shows (all spendable cash or one
 * account). It explains the daily ledger the engine already built (`buildDailyLedger`): every figure shown is one of the
 * ledger's own (start of day, the day's low, each entry's change and balance after it). Nothing is added up, estimated or
 * forecast here, and no record changes.
 *
 * The lowest point is chosen the way the engine's `lowestBetween` chooses it: the first day whose low is the smallest.
 * On that day, the entries up to the one after which the balance is at that low count (for all spendable cash that is the
 * day's money going out; money coming in later that day doesn't lower it).
 */

const LOW_TITLE__ = () => (tr('What leads to the lowest point', 'Qué lleva al punto más bajo'));
export let LOW_TITLE = LOW_TITLE__();
const LOW_SOURCE__ = () => (tr('From the same forecast as the schedule below: nothing is recalculated.', 'Del mismo pronóstico que la programación de abajo: no se recalcula nada.'));
export let LOW_SOURCE = LOW_SOURCE__();
const LOW_CARD__ = () => (tr('A card shows what is owed, not money you have, so it has no lowest balance to explain. Choose a cash or savings account, or all spendable cash.', 'Una tarjeta muestra lo que se debe, no dinero que tienes, así que no tiene un saldo mínimo que explicar. Elige una cuenta de efectivo o de ahorro, o todo el efectivo disponible.'));
export let LOW_CARD = LOW_CARD__();
export const LOW_NOTHING = (to: string, start: string) => tr(`Nothing is scheduled through ${to}, so there is no lowest point to explain. The balance stays at ${start}.`, `No hay nada programado hasta el ${to}, así que no hay punto más bajo que explicar. El saldo se queda en ${start}.`);
export const LOW_NO_DROP = (to: string, start: string) => tr(`Nothing scheduled through ${to} takes the balance below today's ${start}, so there is no lower point to explain.`, `Nada programado hasta el ${to} baja el saldo de los ${start} de hoy, así que no hay un punto más bajo que explicar.`);
const LOW_ESTIMATES__ = () => (tr('Estimated amounts are Clarity’s estimates, not recorded transactions; what you actually pay or receive can differ.', 'Los montos estimados son estimados de Clarity, no movimientos registrados; lo que realmente pagues o recibas puede variar.'));
export let LOW_ESTIMATES = LOW_ESTIMATES__();
const LOW_ESTIMATED_INCOME__ = () => (tr('Planning counts estimated income (marked Estimated). Safe to Spend leaves it out, so its lowest point can be on another day or lower.', 'Planificación cuenta los ingresos estimados (marcados como Estimado). Disponible para gastar los deja fuera, así que su punto más bajo puede ser otro día o más bajo.'));
export let LOW_ESTIMATED_INCOME = LOW_ESTIMATED_INCOME__();
/** Where a scheduled contributor comes from; its name only when it differs from the item's label. */
export const LOW_SCHEDULED_SOURCE = (name: string, label: string, due: string) => (name === label ? tr(`Scheduled item, due ${due}`, `Elemento programado, vence el ${due}`) : tr(`Scheduled item “${name}”, due ${due}`, `Elemento programado “${name}”, vence el ${due}`));
const LOW_START_RECORDED__ = () => (tr('Today’s start already includes every transaction you’ve recorded through today, pending ones too.', 'El saldo inicial de hoy ya incluye cada movimiento que registraste hasta hoy, también los pendientes.'));
export let LOW_START_RECORDED = LOW_START_RECORDED__();

export interface LowPointContributor {
  key: string;
  date: ISODate;
  dateText: string;
  label: string;
  /** Existing ledger terminology (Scheduled, Estimated, Planned, Past due…). */
  basisLabel: string;
  estimated: boolean;
  deltaCents: number;
  deltaText: string;
  balanceAfterText: string;
  /** The ledger's own notes on this item (e.g. a payment covered from spendable accounts). */
  notes: string[];
  /** Where it comes from: a recorded or planned transaction, or a scheduled item's occurrence. */
  source: { kind: 'transaction'; transactionId: ID } | { kind: 'scheduled'; recurringId: ID; name: string; dueDate: ISODate } | { kind: 'other' };
}

export interface LowPointView {
  state: 'card' | 'nothing_scheduled' | 'no_drop' | 'ready';
  scopeName: string;
  currency: CurrencyCode;
  through: ISODate;
  throughText: string;
  /** Today's start of day for this scope (the ledger's own figure). */
  startCents: number;
  startText: string;
  /** For 'ready': the lowest point (the ledger's low for that day). */
  low?: { date: ISODate; dateText: string; cents: number; text: string; shortfall: boolean; headline: string };
  /** In date order, then in the order the ledger lists each day's items. */
  contributors: LowPointContributor[];
  /** Plain-language lines on the largest items going out and coming in before the low (no totals, no causes). */
  largest: string[];
  /** Items on those days the forecast lists but doesn't count (unknown amounts, pending credits, estimated income left out). */
  notCounted: { date: ISODate; label: string }[];
  notes: string[];
  /** The days with contributors, for Day details links. */
  days: ISODate[];
}

function contributorOf(e: LedgerEntry, cur: CurrencyCode): LowPointContributor {
  const o = e.occurrence;
  return {
    key: e.eventId,
    date: e.date,
    dateText: formatShortDate(e.date),
    label: e.label,
    basisLabel: LEDGER_BASIS[e.basis],
    estimated: e.basis === 'estimated',
    deltaCents: e.deltaCents,
    deltaText: formatCents(e.deltaCents, cur, { sign: 'always' }),
    balanceAfterText: formatCents(e.balanceAfterCents, cur),
    notes: e.notes,
    source: e.txId ? { kind: 'transaction', transactionId: e.txId } : o ? { kind: 'scheduled', recurringId: o.recurringId, name: o.name, dueDate: o.date } : { kind: 'other' },
  };
}

/** The first day whose low is the smallest (the engine's `lowestBetween` rule). */
function lowestDay(days: readonly LedgerDay[]): LedgerDay | null {
  let best: LedgerDay | null = null;
  for (const d of days) if (!best || d.lowCents < best.lowCents) best = d;
  return best;
}

/** The low day's entries up to the one after which the balance is at the day's low. */
function entriesToLow(d: LedgerDay): LedgerEntry[] {
  if (d.lowCents >= d.startCents) return [];
  const i = d.entries.findIndex((e) => e.balanceAfterCents === d.lowCents);
  return i < 0 ? d.entries.filter((e) => e.deltaCents < 0) : d.entries.slice(0, i + 1);
}

export function buildLowPointExplanation(ledger: DailyLedger, scopeName: string): LowPointView {
  const cur = ledger.currency;
  const first = ledger.days[0];
  const startCents = first?.startCents ?? 0;
  const base: LowPointView = {
    state: 'ready', scopeName, currency: cur, through: ledger.to, throughText: formatShortDate(ledger.to), startCents, startText: formatCents(startCents, cur),
    contributors: [], largest: [], notCounted: [], notes: [], days: [],
  };
  if (ledger.isCard) return { ...base, state: 'card' };
  if (!first || ledger.days.every((d) => d.entries.length === 0)) return { ...base, state: 'nothing_scheduled' };
  const low = lowestDay(ledger.days)!;
  if (low.date === first.date && low.lowCents >= first.startCents) return { ...base, state: 'no_drop' };

  const entries = [...ledger.days.filter((d) => d.date < low.date).flatMap((d) => d.entries), ...entriesToLow(low)];
  const contributors = entries.map((e) => contributorOf(e, cur));
  const shortfall = low.lowCents < 0;
  const lowText = formatCents(low.lowCents, cur);
  const dateText = formatWeekdayDate(low.date);

  // a word joiner keeps the minus sign with its amount when the sentence wraps ("−" and "$" may otherwise break apart)
  const describe = (c: LowPointContributor) => tr(`${c.label}, ${c.deltaText.replace('−', '−\u2060')} on ${formatWeekdayDate(c.date)}${c.estimated ? ' (estimated)' : ''}`, `${c.label}, ${c.deltaText.replace('−', '−\u2060')} el ${formatWeekdayDate(c.date)}${c.estimated ? ' (estimado)' : ''}`);
  const out = contributors.filter((c) => c.deltaCents < 0).sort((a, b) => a.deltaCents - b.deltaCents || (a.date < b.date ? -1 : 1)).slice(0, 3);
  const into = contributors.filter((c) => c.deltaCents > 0).sort((a, b) => b.deltaCents - a.deltaCents || (a.date < b.date ? -1 : 1)).slice(0, 2);
  const largest: string[] = [];
  if (out.length) largest.push(tr(`The largest amounts going out before then: ${out.map(describe).join('; ')}.`, `Las salidas más grandes antes de esa fecha: ${out.map(describe).join('; ')}.`));
  if (into.length) largest.push(tr(`The largest amounts coming in before then: ${into.map(describe).join('; ')}.`, `Las entradas más grandes antes de esa fecha: ${into.map(describe).join('; ')}.`));

  const notes: string[] = [LOW_START_RECORDED];
  if (contributors.some((c) => c.estimated)) notes.push(LOW_ESTIMATES);
  if (ledger.includesEstimatedIncome && contributors.some((c) => c.estimated && c.deltaCents > 0)) notes.push(LOW_ESTIMATED_INCOME);

  return {
    ...base,
    low: {
      date: low.date, dateText, cents: low.lowCents, text: lowText, shortfall,
      headline: shortfall ? tr(`Projected to be ${formatCents(-low.lowCents, cur)} below zero on ${dateText}`, `Se proyecta ${formatCents(-low.lowCents, cur)} por debajo de cero el ${dateText}`) : tr(`Lowest projected balance: ${lowText} on ${dateText}`, `Saldo proyectado más bajo: ${lowText} el ${dateText}`),
    },
    contributors,
    largest,
    notCounted: ledger.days.filter((d) => d.date <= low.date).flatMap((d) => d.notCounted.map((e) => ({ date: e.date, label: e.label }))),
    notes,
    days: [...new Set(contributors.map((c) => c.date))],
  };
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  LOW_TITLE = LOW_TITLE__();
  LOW_SOURCE = LOW_SOURCE__();
  LOW_CARD = LOW_CARD__();
  LOW_ESTIMATES = LOW_ESTIMATES__();
  LOW_ESTIMATED_INCOME = LOW_ESTIMATED_INCOME__();
  LOW_START_RECORDED = LOW_START_RECORDED__();
});
