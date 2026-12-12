import { formatCents, tr, onLocale } from '@clarity/shared';
import type { Basis, Fact, Line, Segment } from './types';

/**
 * Phase 7A: fixed wording. Template text never contains an amount: money is always a `{ fact }` reference, rendered from
 * the Fact's integer cents and currency with the app's own formatter. Names from the user's records are `{ name }`.
 */
const ASK__ = () => ({
  nothingSaved: tr('Nothing was saved: this What-if was calculated on a temporary copy of your data.', 'No se guardó nada: esta simulación se calculó en una copia temporal de tus datos.'),
  detected: tr('Found by Clarity’s Insights in your records: a pattern, not a confirmed fact about the payee, and not fraud detection.', 'Lo encontró Análisis de Clarity en tus registros: un patrón, no un hecho confirmado sobre el beneficiario, ni detección de fraude.'),
  recordedOnly: tr('Counts recorded transactions only; planned transactions dated after today aren’t spending yet.', 'Solo cuenta movimientos registrados; los movimientos planeados con fecha posterior a hoy todavía no son gastos.'),
  /** Phase 9A: the Budget screen's rule (BUDGET_UI.plannedRule). */
  budgetSpentRule: tr('Like the Budget screen, Spent counts recorded transactions dated today or earlier; planned ones dated later this month are shown separately, not as spent.', 'Como en la pantalla Presupuesto, lo gastado cuenta los movimientos registrados con fecha de hoy o anterior; los planeados con fecha posterior este mes se muestran aparte, no como gastados.'),
  transfersExcluded: tr('Transfers between your accounts (card payments included) and balance adjustments are never counted as spending or income.', 'Las transferencias entre tus cuentas (incluidos los pagos de tarjeta) y los ajustes de saldo nunca se cuentan como gastos ni ingresos.'),
  pendingIncluded: (n: number) => tr(`Includes ${n} pending transaction${n === 1 ? '' : 's'}.`, `Incluye ${n === 1 ? '1 movimiento pendiente' : `${n} movimientos pendientes`}.`),
  plannedLeftOut: (n: number) => tr(`${n} planned transaction${n === 1 ? '' : 's'} dated after today ${n === 1 ? 'is' : 'are'} not counted.`, `${n === 1 ? '1 movimiento planeado con fecha posterior a hoy no se cuenta' : `${n} movimientos planeados con fecha posterior a hoy no se cuentan`}.`),
  estimates: tr('Estimated amounts are Clarity’s estimates, not recorded transactions; what you actually pay or receive can differ.', 'Los montos estimados son estimados de Clarity, no movimientos registrados; lo que realmente pagues o recibas puede variar.'),
  balanceIncludesPending: tr('Recorded balances include pending transactions.', 'Los saldos registrados incluyen los movimientos pendientes.'),
  historicalRule: tr('Recorded balance at the end of that day: the opening balance plus every transaction recorded on or before it, pending ones too. Accounts are the ones in Clarity now.', 'Saldo registrado al final de ese día: el saldo inicial más cada movimiento registrado ese día o antes, también los pendientes. Las cuentas son las que hay ahora en Clarity.'),
  projectedRule: tr('A projection: today’s recorded balances plus everything scheduled or planned until then. It doesn’t predict spending you haven’t scheduled.', 'Una proyección: los saldos registrados de hoy más todo lo programado o planeado hasta entonces. No predice gastos que no hayas programado.'),
  otherCurrency: (code: string) => tr(`Accounts in ${code} are shown in ${code} and never added to the totals.`, `Las cuentas en ${code} se muestran en ${code} y nunca se suman a los totales.`),
  budgetScope: (code: string) => tr(`Budgets count spending on your ${code} accounts only.`, `Los presupuestos solo cuentan los gastos de tus cuentas en ${code}.`),
  demo: tr('This is sample data (demo mode).', 'Estos son datos de ejemplo (modo de demostración).'),
  splitRule: tr('A split purchase counts in each of its categories; refunds reduce the category or payee they refund.', 'Una compra dividida cuenta en cada una de sus categorías; los reembolsos reducen la categoría o el beneficiario que reembolsan.'),
});
export let ASK = ASK__();

/**
 * Phase 8C: Clarity keeps no earlier Safe to Spend, forecast or month-end figures (each is calculated from the records as
 * they are now, and records edited or deleted since don't keep their earlier values), so a change over time can't be
 * explained reliably. Said plainly; the current calculation is offered as a separate question.
 */
/** Phase 8E: no saved figure to compare with (yet, or from far enough back). */
const HISTORY_NONE__ = () => (tr('Clarity has no earlier Safe to Spend figure to compare with yet. It saves one each day you open Clarity (not in sample data), so from tomorrow it can show what changed. I can explain how your current Safe to Spend is calculated.', 'Clarity todavía no tiene una cifra anterior de Disponible para gastar con la cual comparar. Guarda una cada día que abres Clarity (no con datos de ejemplo), así que desde mañana podrá mostrar qué cambió. Puedo explicarte cómo se calcula tu Disponible para gastar actual.'));
export let HISTORY_NONE = HISTORY_NONE__();
export const HISTORY_NONE_WEEK = (earliest: string) => tr(`Clarity has no Safe to Spend figure saved a week ago or earlier; the earliest it has is from ${earliest}. Ask “What changed since yesterday?” to compare with the most recent one.`, `Clarity no tiene una cifra de Disponible para gastar guardada de hace una semana o más; la más antigua es del ${earliest}. Pregunta “¿Qué cambió desde ayer?” para comparar con la más reciente.`);
const HISTORY_NOT_COMPARABLE__ = () => (tr('The earlier Safe to Spend figure was in another currency, so it can’t be compared with today’s. I can explain how your current Safe to Spend is calculated.', 'La cifra anterior de Disponible para gastar estaba en otra moneda, así que no se puede comparar con la de hoy. Puedo explicarte cómo se calcula tu Disponible para gastar actual.'));
export let HISTORY_NOT_COMPARABLE = HISTORY_NOT_COMPARABLE__();
const STS_CHANGE__ = () => ({
  saved: tr('Clarity kept the earlier figure on that day, together with the inputs it came from; nothing is rebuilt from today’s records.', 'Clarity guardó la cifra anterior ese día, junto con los datos de los que salió; no se reconstruye nada a partir de los registros de hoy.'),
  kinds: tr('Recorded balances come from recorded transactions (pending ones included). Forecast items are scheduled or planned, and some are estimates.', 'Los saldos registrados vienen de movimientos registrados (incluidos los pendientes). Los elementos del pronóstico son programados o planeados, y algunos son estimados.'),
});
export let STS_CHANGE = STS_CHANGE__();
const HISTORY_CHANGE_EXAMPLES__ = () => ([tr('How is my Safe to Spend calculated?', '¿Cómo se calcula mi Disponible para gastar?'), tr('What is my lowest projected balance?', '¿Cuál es mi saldo proyectado más bajo?'), tr('Show transactions from yesterday', 'Muestra los movimientos de ayer')]);
export let HISTORY_CHANGE_EXAMPLES = HISTORY_CHANGE_EXAMPLES__();
const NO_CARD__ = () => (tr('There are no credit card accounts in Clarity, so nothing is owed on a card.', 'No hay cuentas de tarjeta de crédito en Clarity, así que no se debe nada en una tarjeta.'));
export let NO_CARD = NO_CARD__();

const RUN_OUT__ = () => ({
  notGuaranteed: tr('This isn’t a guarantee: the forecast counts only what is recorded and scheduled. Spending you haven’t entered or scheduled isn’t included, and estimated amounts can differ.', 'Esto no es una garantía: el pronóstico solo cuenta lo registrado y programado. Los gastos que no hayas ingresado ni programado no se incluyen, y los montos estimados pueden variar.'),
  projection: tr('A projection from Planning’s forecast, not a confirmed outcome.', 'Una proyección del pronóstico de Planificación, no un resultado confirmado.'),
  combined: tr('All spendable cash: your spendable accounts added together, as in Safe to Spend.', 'Todo el efectivo disponible: tus cuentas disponibles sumadas, como en Disponible para gastar.'),
});
export let RUN_OUT = RUN_OUT__();
const CARD__ = () => ({
  notCash: tr('What you owe on a card isn’t spending cash: it isn’t part of Available cash. Purchases on the card add to what you owe; payments to it reduce it.', 'Lo que debes en una tarjeta no es efectivo para gastar: no forma parte del efectivo disponible. Las compras con la tarjeta aumentan lo que debes; los pagos a ella lo reducen.'),
  recorded: tr('Clarity’s recorded balance for the card (pending items included). Interest, fees and statement balances aren’t modelled; check your card statement for the amount due.', 'El saldo registrado de Clarity para la tarjeta (incluidos los pendientes). No se modelan intereses, comisiones ni saldos del estado de cuenta; revisa tu estado de cuenta para ver el monto a pagar.'),
});
export let CARD = CARD__();
const SUBSCRIPTIONS__ = () => ({
  meaning: tr('Only items scheduled in Planning as subscriptions are called subscriptions. Repeated payments found in your records are patterns, not confirmed subscriptions.', 'Solo los elementos programados en Planificación como suscripciones se llaman suscripciones. Los pagos repetidos encontrados en tus registros son patrones, no suscripciones confirmadas.'),
  noTotal: tr('Nothing is added up here, so nothing is counted twice: a payment linked to, or named like, a scheduled item is listed only once, under Planning.', 'Aquí no se suma nada, así que nada se cuenta dos veces: un pago vinculado a un elemento programado, o con un nombre parecido, aparece una sola vez, en Planificación.'),
});
export let SUBSCRIPTIONS = SUBSCRIPTIONS__();

const EXAMPLES_HINT__ = () => (tr('Here are some questions Clarity can answer:', 'Estas son algunas preguntas que Clarity puede responder:'));
export let EXAMPLES_HINT = EXAMPLES_HINT__();
const UNSUPPORTED__ = () => (tr('Clarity can’t answer that yet. Ask Clarity answers a fixed set of questions about your recorded transactions, balances, schedule and forecast, using the same calculations as the rest of the app.', 'Clarity todavía no puede responder eso. Aquí responde un conjunto fijo de preguntas sobre tus movimientos registrados, saldos, programación y pronóstico, con los mismos cálculos que el resto de la app.'));
export let UNSUPPORTED = UNSUPPORTED__();
const ADVICE__ = () => (tr('Ask Clarity doesn’t give financial advice. It can tell you what your records and forecast show.', 'Clarity no da asesoría financiera. Puede decirte lo que muestran tus registros y tu pronóstico.'));
export let ADVICE = ADVICE__();
const CAPTURE__ = () => (tr('That sounds like something to record. Ask Clarity only answers questions; Clarity Capture can turn it into a draft for you to review and save.', 'Eso parece algo para registrar. Aquí Clarity solo responde preguntas; Clarity Capture puede convertirlo en un borrador para que lo revises y lo guardes.'));
export let CAPTURE = CAPTURE__();

export function money(f: Fact, opts: { sign?: 'auto' | 'always' | 'never' } = {}): string {
  return formatCents(f.cents, f.currency, opts);
}

const BASIS_NOTE__ = (): Partial<Record<Basis, string>> => ({ estimated: tr(' (estimated)', ' (estimado)'), pending: tr(' (pending)', ' (pendiente)') });
export let BASIS_NOTE: Partial<Record<Basis, string>> = BASIS_NOTE__();

/** Plain text of a line (UI renders facts with its own money component). */
export function renderLine(line: Line, facts: readonly Fact[]): string {
  return line.map((s: Segment) => (typeof s === 'string' ? s : 'fact' in s ? (() => { const f = facts.find((x) => x.id === s.fact); return f ? money(f) : tr('[missing amount]', '[falta el monto]'); })() : s.name)).join('');
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  ASK = ASK__();
  HISTORY_NONE = HISTORY_NONE__();
  HISTORY_NOT_COMPARABLE = HISTORY_NOT_COMPARABLE__();
  STS_CHANGE = STS_CHANGE__();
  HISTORY_CHANGE_EXAMPLES = HISTORY_CHANGE_EXAMPLES__();
  NO_CARD = NO_CARD__();
  RUN_OUT = RUN_OUT__();
  CARD = CARD__();
  SUBSCRIPTIONS = SUBSCRIPTIONS__();
  EXAMPLES_HINT = EXAMPLES_HINT__();
  UNSUPPORTED = UNSUPPORTED__();
  ADVICE = ADVICE__();
  CAPTURE = CAPTURE__();
  BASIS_NOTE = BASIS_NOTE__();
});
