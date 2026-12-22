import { formatCents, formatShortDate, tr } from '@clarity/shared';
import type { InsightCard, InsightsView } from './present';
import type { SpendingCard } from './spending';
import type { UnusualCard } from './unusual';

/**
 * Phase 28 (owner: "do you think insight can be made easier to read?"): each finding in one or two plain sentences, made
 * only from what its card already says. Nothing is calculated or judged here; the full wording stays under the finding's More.
 */
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function repeatedLine(c: InsightCard): string {
  const last = formatShortDate(c.lastPaidDate);
  const same = c.evidence.every((e) => e.amountText === c.amountText);
  return same
    ? tr(`${c.amountText} ${lower(c.frequency)}. Last paid ${last}.`, `${c.amountText} ${lower(c.frequency)}. Último pago: ${last}.`)
    : tr(`${c.frequency}, ${c.amountText}. Last paid ${last}.`, `${c.frequency}, ${c.amountText}. Último pago: ${last}.`);
}

export function spendingLine(c: SpendingCard): string {
  const by = formatCents(Math.abs(c.changeCents), c.currency);
  const up = c.direction === 'up';
  const start = c.comparison === 'month' ? tr(`${c.amountText} in ${c.periodText}`, `${c.amountText} en ${c.periodText}`) : `${c.periodText}: ${c.amountText}`;
  const days = c.comparison === 'month' ? '' : tr(' for the same days', ' en los mismos días');
  if (c.pct === null) return tr(`${start}. Your usual${days} is ${c.medianText}.`, `${start}. Lo habitual${days} es ${c.medianText}.`);
  return tr(`${start}, ${by} ${up ? 'more' : 'less'} than your usual ${c.medianText}${days}.`, `${start}, ${by} ${up ? 'más' : 'menos'} que lo habitual${days}: ${c.medianText}.`);
}

export function unusualLine(c: UnusualCard): string {
  switch (c.kind) {
    case 'duplicate': return tr(`Recorded ${c.evidence.length} times on ${c.dateText}, ${c.amountText} each. They may be separate purchases.`, `Registrado ${c.evidence.length} veces el ${lower(c.dateText)}, ${c.amountText} cada vez. Pueden ser compras distintas.`);
    case 'large': return tr(`${c.amountText} on ${c.dateText}, more than you usually spend here.`, `${c.amountText} el ${lower(c.dateText)}, más de lo que sueles gastar aquí.`);
    case 'new_payee': return tr(`${c.amountText} on ${c.dateText}. Your first recorded purchase here, and larger than most of yours.`, `${c.amountText} el ${lower(c.dateText)}. Tu primera compra registrada aquí, y mayor que la mayoría de las tuyas.`);
    case 'frequency': return tr(`${c.amountText} in ${c.dateText}, more than usual.`, `${c.amountText} en ${c.dateText}, más de lo habitual.`);
  }
}

/** The page's own words (getters, so they follow the language). */
export const INSIGHTS_PAGE = {
  get none() { return tr('No findings right now', 'Sin hallazgos por ahora'); },
  get basis() { return tr('Based only on what you have recorded or imported. A finding doesn’t mean anything is wrong.', 'Se basa solo en lo que registraste o importaste. Un hallazgo no significa que algo esté mal.'); },
  get repeated() { return tr('Repeated payments', 'Pagos repetidos'); },
  get how() { return tr('How this is compared', 'Cómo se compara'); },
  get compared() { return tr('How this was compared', 'Cómo se comparó'); },
  get more() { return tr('More', 'Más'); },
  get less() { return tr('Less', 'Menos'); },
  moreAbout: (name: string) => tr(`More about ${name}`, `Más sobre ${name}`),
  lessAbout: (name: string) => tr(`Less about ${name}`, `Menos sobre ${name}`),
  /** One line for no repeated payments; payees already in the schedule are named, so an empty list is not a surprise. */
  noRepeated: (v: Pick<InsightsView, 'alreadyScheduledCount'>) => v.alreadyScheduledCount > 0
    ? tr(`No repeated payments found, apart from ${v.alreadyScheduledCount} already in your schedule`, `No se encontraron pagos repetidos, aparte de ${v.alreadyScheduledCount} que ya ${v.alreadyScheduledCount === 1 ? 'está' : 'están'} en tu programación`)
    : tr('No repeated payments found', 'No se encontraron pagos repetidos'),
};
