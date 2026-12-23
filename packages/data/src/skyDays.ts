import { buildDailyLedger, type Dashboard } from '@clarity/engine';
import { formatCents, tr, type Cents, type CurrencyCode, type ISODate, type WorkspaceData } from '@clarity/shared';
import type { HomeTimeline } from './homeTimeline';
import { engineInput } from './selectors';

/**
 * Phase 27: the days the sun on Home travels through, from today to Safe to Spend's last day. Nothing here is a new
 * calculation: today is the recorded balance Home already shows, and every later day is the end-of-day spendable cash of
 * Planning's daily ledger, the same figure "Balance by day" gives (scheduled items and estimates included).
 */
export interface SkyItem {
  id: string;
  label: string;
  /** null: listed by the forecast but not counted (no amount yet, for example). */
  cents: Cents | null;
  estimated: boolean;
}
export interface SkyDay { date: ISODate; cents: Cents; items: SkyItem[] }

export function buildSkyDays(data: WorkspaceData, d: Pick<Dashboard, 'balances' | 'safeToSpend'>, today: ISODate): SkyDay[] {
  return buildDailyLedger(engineInput(data, today), { kind: 'cash' }).days
    .filter((x) => x.date >= today && x.date <= d.safeToSpend.horizonEnd)
    .map((x) => ({
      date: x.date,
      cents: x.date === today ? d.balances.availableCashCents : x.endCents,
      items: [
        ...x.entries.map((e) => ({ id: e.eventId, label: e.label, cents: e.deltaCents, estimated: e.basis === 'estimated' })),
        ...x.notCounted.map((e) => ({ id: `n:${e.id}`, label: e.label, cents: null, estimated: false })),
      ],
    }));
}

export const SKY_UI = {
  // getters, read in the current language
  get slider() { return tr('Projected balance by day', 'Saldo proyectado por día'); },
  get hint() { return tr('Swipe the sky to see your balance on a later day.', 'Desliza el cielo para ver tu saldo en otro día.'); },
  get nothing() { return tr('Nothing scheduled.', 'Nada programado.'); },
  get now() { return tr('Balance now', 'Saldo ahora'); },
  get projected() { return tr('Projected end of day, estimates included.', 'Proyección al final del día, con estimaciones incluidas.'); },
  item: (x: SkyItem, currency: CurrencyCode) => x.cents === null ? tr(`${x.label}, not counted`, `${x.label}, no se cuenta`) : `${x.label} ${x.estimated ? '≈ ' : ''}${formatCents(x.cents, currency, { sign: 'always' })}`,
  /** What a day holds, in one line: the first two items, then how many more. */
  day: (day: SkyDay, currency: CurrencyCode) => day.items.length === 0 ? SKY_UI.nothing
    : [...day.items.slice(0, 2).map((x) => SKY_UI.item(x, currency)), ...(day.items.length > 2 ? [tr(`${day.items.length - 2} more`, `${day.items.length - 2} más`)] : [])].join(' · '),
};

/** Phase 34: the starter page's tour ends with the sun rising, so it is seen to move. It waits, then takes this long. */
export const SKY_RISE = { wait: 250, ms: 2600 };
/** Where it stops: the payday nearest the middle of the period, or the middle when there is none. */
export function skyRiseDay(line: Pick<HomeTimeline, 'paydays'>, last: number): number {
  const mid = last / 2;
  const days = line.paydays.map((m) => Math.round((m.pct / 100) * last)).filter((n) => n > 0);
  return days.reduce((best, n) => (Math.abs(n - mid) < Math.abs(best - mid) ? n : best), days[0] ?? Math.round(mid));
}
/** The day it is on `ms` after the page was drawn: slow at both ends, never backwards. */
export function skyRiseAt(ms: number, to: number): number {
  const t = Math.max(0, Math.min(1, (ms - SKY_RISE.wait) / SKY_RISE.ms));
  return Math.round(to * t * t * (3 - 2 * t));
}
