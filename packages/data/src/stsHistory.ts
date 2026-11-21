import { buildDashboard, computeSafeToSpend, type ForecastEvent } from '@clarity/engine';
import { addDays, type Cents, type ID, type ISODate, type StsSnapshot, type WorkspaceData } from '@clarity/shared';
import type { Ctx } from './commands';
import { engineInput } from './selectors';
import type { Op } from './ops';

/**
 * Phase 8E: what changed in Safe to Spend.
 *
 * Before this phase Clarity kept no earlier figure: an edit replaces a record, a deletion leaves an empty tombstone, the
 * workspace revision is a random string, and a balance confirmation proves only an account's posted balance on one day.
 * Rebuilding an earlier Safe to Spend from today's records would be a guess. So the figure is SAVED once a day, from
 * saved data only, with the exact inputs it came from (`StsSnapshot`), and later figures are compared with that.
 *
 *  - When: the first time the unlocked app opens on a day (`dailySnapshotOps`): one per calendar day, never for a form
 *    being edited, never in sample data. Kept for SNAPSHOT_KEEP_DAYS days (older ones are removed in the same write).
 *  - What: the figure, its currency and scope (all spendable cash), the period end, the lowest point, available cash,
 *    the reserve, each counted account's balance, every forecast item counted (by id and amount), and the recorded
 *    transactions of the last TX_WINDOW_DAYS days (by id and amount). No payee, description or account name.
 *  - The comparison (`compareSafeToSpend`) uses only the stored snapshot and today's calculation; it is reproducible.
 *    Changes are attributed only where the arithmetic proves it; otherwise the difference is shown as not traceable.
 *
 * The Safe to Spend calculation itself is unchanged: `computeSafeToSpend` is only read.
 */
export const SNAPSHOT_KEEP_DAYS = 35;
export const TX_WINDOW_DAYS = 62;

const eventKey = (e: ForecastEvent): string => (e.occurrence ? `occ:${e.occurrence.recurringId}:${e.occurrence.originalDate}` : e.txId ? `tx:${e.txId}` : `ev:${e.id}`);
const eventBasis = (e: ForecastEvent): StsSnapshot['events'][number]['basis'] =>
  e.estimated ? 'estimated' : e.occurrence?.status === 'overdue' ? 'overdue' : e.txId && !e.occurrence ? 'planned' : 'scheduled';

/** The figure and its inputs as they are now (the same values Home shows). */
export function stsSnapshotValue(data: WorkspaceData, today: ISODate): Omit<StsSnapshot, 'id' | 'takenAt' | 'createdAt' | 'updatedAt'> {
  const input = engineInput(data, today);
  const s = computeSafeToSpend(input);
  const lines = buildDashboard(input).balances.lines.filter((l) => l.countsAsCash);
  const accountIds = lines.map((l) => l.accountId).sort();
  const ids = new Set(accountIds);
  const from = addDays(today, -TX_WINDOW_DAYS);
  const counted = [...s.lowPoint.obligations, ...s.lowPoint.incomeBefore, ...s.afterLow.events].filter((e) => !e.excluded && e.cashDeltaCents !== 0);
  const events = [...new Map(counted.map((e) => [eventKey(e), e])).values()]
    .map((e) => ({ key: eventKey(e), date: e.date, cents: e.cashDeltaCents, basis: eventBasis(e) }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : 1));
  return {
    v: 1,
    day: today,
    currency: data.settings.baseCurrency,
    scope: 'spendable_cash',
    accountIds,
    cents: s.cents,
    shortfallCents: s.shortfallCents,
    horizonEnd: s.horizonEnd,
    lowDate: s.lowPoint.date,
    lowCents: s.lowPoint.cents,
    lowKind: s.lowPoint.cardsOwed ? 'horizon_end' : 'day',
    cardSetAsideCents: s.lowPoint.cardsOwed
      ? s.lowPoint.cardsOwed.reduce((a, x) => a + x.cents, 0)
      : (s.lowPoint.cardReserves ?? []).reduce((a, r) => a + r.uncoveredCents + r.advanceCents, 0),
    availableCashCents: s.availableCashCents,
    reserveCents: s.reserveCents,
    accounts: lines.map((l) => ({ accountId: l.accountId, cents: l.balanceCents })).sort((a, b) => (a.accountId < b.accountId ? -1 : 1)),
    events,
    txs: data.transactions
      .filter((t) => ids.has(t.accountId) && t.date <= today && t.date >= from)
      .map((t) => ({ id: t.id, accountId: t.accountId, date: t.date, cents: t.amountCents, pending: t.status === 'pending' }))
      .sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

/** The day's snapshot, if none was saved today yet (plus the removal of snapshots older than the keep period). */
export function dailySnapshotOps(ctx: Ctx): Op[] {
  if (ctx.data.stsSnapshots.some((x) => x.day === ctx.today)) return [];
  const cutoff = addDays(ctx.today, -SNAPSHOT_KEEP_DAYS);
  const value: StsSnapshot = { ...stsSnapshotValue(ctx.data, ctx.today), id: ctx.newId('sts'), takenAt: ctx.now, createdAt: ctx.now, updatedAt: ctx.now };
  return [
    { t: 'put', table: 'stsSnapshots', value },
    ...ctx.data.stsSnapshots.filter((x) => x.day < cutoff || x.day > ctx.today).map((x): Op => ({ t: 'del', table: 'stsSnapshots', id: x.id })),
  ];
}

export type CompareSince = 'previous_day' | 'week';

export interface TracedTx {
  id: ID;
  accountId: ID;
  change: 'added' | 'edited' | 'deleted' | 'was_planned';
  /** Effect on the recorded balance: now minus then (integer cents). */
  cents: Cents;
  date: ISODate;
  pending: boolean;
}
export interface EventChange {
  key: string;
  change: 'added' | 'removed' | 'amount' | 'moved';
  /** Then and now (null when it wasn't / isn't counted). */
  before: StsSnapshot['events'][number] | null;
  after: StsSnapshot['events'][number] | null;
  /** What it changes in the lowest point: only items up to each figure's lowest point count (outflows on that day). */
  lowEffectCents: Cents;
}

export type StsComparison =
  | { state: 'none'; reason: 'no_snapshot' | 'none_old_enough'; earliestDay: ISODate | null }
  | { state: 'not_comparable'; reason: 'currency'; before: StsSnapshot }
  | {
      state: 'ok';
      before: StsSnapshot;
      now: Omit<StsSnapshot, 'id' | 'takenAt' | 'createdAt' | 'updatedAt'>;
      differenceCents: Cents;
      /** `untracedCents`: the change in recorded balances no listed transaction or account change accounts for. */
      cash: { differenceCents: Cents; accounts: { accountId: ID; before: Cents | null; now: Cents | null }[]; scopeCents: Cents; traced: TracedTx[]; untracedCents: Cents };
      events: EventChange[];
      reserve: { before: Cents; now: Cents };
      cardSetAside: { before: Cents; now: Cents };
      /** True only when both figures equal cash + items up to their lowest point − card set-aside − reserve: the parts then add up exactly. */
      exact: boolean;
      /** The part of the difference no listed change accounts for (0 when `exact`). */
      unexplainedCents: Cents;
    };

type Parts = Pick<StsSnapshot, 'availableCashCents' | 'events' | 'lowDate' | 'lowKind' | 'cardSetAsideCents'>;
/** What one forecast item adds to the lowest cash: everything before the low day, the low day's outflows (or, at the end of the period, everything). */
const lowShare = (e: StsSnapshot['events'][number] | null, s: Pick<StsSnapshot, 'lowDate' | 'lowKind'>) =>
  e && (e.date < s.lowDate || (e.date === s.lowDate && (e.cents < 0 || s.lowKind === 'horizon_end'))) ? e.cents : 0;
/** The lowest point rebuilt from a snapshot's own parts (cash + items up to it − card set-aside). */
const lowFromParts = (s: Parts): Cents => s.availableCashCents + s.events.reduce((a, e) => a + lowShare(e, s), 0) - s.cardSetAsideCents;

/**
 * Today's Safe to Spend compared with a saved one: the latest saved on an earlier day ('previous_day'), or the latest
 * saved at least seven days ago ('week'). Only the same currency and the same kind of figure are ever compared.
 */
export function compareSafeToSpend(data: WorkspaceData, today: ISODate, since: CompareSince): StsComparison {
  const earlier = data.stsSnapshots.filter((x) => x.day < today).sort((a, b) => b.takenAt - a.takenAt || (a.day < b.day ? 1 : -1));
  const before = since === 'week' ? earlier.find((x) => x.day <= addDays(today, -7)) : earlier[0];
  if (!before) return { state: 'none', reason: earlier.length ? 'none_old_enough' : 'no_snapshot', earliestDay: earlier.length ? earlier[earlier.length - 1]!.day : null };
  if (before.currency !== data.settings.baseCurrency) return { state: 'not_comparable', reason: 'currency', before };
  const now = stsSnapshotValue(data, today);

  // recorded balances: per account, and the transactions that changed since (by id and amount)
  const accIds = [...new Set([...before.accountIds, ...now.accountIds])].sort();
  const accounts = accIds.map((id) => ({ accountId: id, before: before.accounts.find((a) => a.accountId === id)?.cents ?? null, now: now.accounts.find((a) => a.accountId === id)?.cents ?? null }));
  // transactions are traced only on accounts counted then AND now; an account counted on one side only is its own change
  const both = new Set(now.accountIds.filter((id) => before.accountIds.includes(id)));
  const scopeCents = accounts.reduce((a, x) => a + (x.before === null ? x.now ?? 0 : x.now === null ? -x.before : 0), 0);
  const windowFrom = addDays(before.day, -TX_WINDOW_DAYS);
  const then = new Map(before.txs.filter((t) => both.has(t.accountId)).map((t) => [t.id, t]));
  const current = data.transactions.filter((t) => both.has(t.accountId) && t.date <= today && t.date >= windowFrom);
  const plannedThen = new Set(before.events.filter((e) => e.key.startsWith('tx:')).map((e) => e.key.slice(3)));
  const traced: TracedTx[] = [];
  for (const t of current) {
    const p = then.get(t.id);
    const pending = t.status === 'pending';
    if (!p) traced.push({ id: t.id, accountId: t.accountId, change: plannedThen.has(t.id) ? 'was_planned' : 'added', cents: t.amountCents, date: t.date, pending });
    else if (p.cents !== t.amountCents || p.accountId !== t.accountId || p.date !== t.date || p.pending !== pending) traced.push({ id: t.id, accountId: t.accountId, change: 'edited', cents: t.amountCents - p.cents, date: t.date, pending });
  }
  const currentIds = new Set(current.map((t) => t.id));
  for (const p of then.values()) if (!currentIds.has(p.id)) traced.push({ id: p.id, accountId: p.accountId, change: 'deleted', cents: -p.cents, date: p.date, pending: p.pending });
  traced.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : 1));
  const cashDiff = now.availableCashCents - before.availableCashCents;
  const untracedCents = cashDiff - scopeCents - traced.reduce((a, t) => a + t.cents, 0);

  // forecast items: matched by key (a scheduled date or a planned transaction)
  const keys = [...new Set([...before.events.map((e) => e.key), ...now.events.map((e) => e.key)])];
  const events: EventChange[] = [];
  for (const key of keys) {
    const b = before.events.find((e) => e.key === key) ?? null;
    const a = now.events.find((e) => e.key === key) ?? null;
    const lowEffectCents = lowShare(a, now) - lowShare(b, before);
    if (b && a && b.cents === a.cents && b.date === a.date) { if (lowEffectCents) events.push({ key, change: 'moved', before: b, after: a, lowEffectCents }); continue; }
    events.push({ key, change: !b ? 'added' : !a ? 'removed' : b.cents !== a.cents ? 'amount' : 'moved', before: b, after: a, lowEffectCents });
  }
  events.sort((x, y) => Math.abs(y.lowEffectCents) - Math.abs(x.lowEffectCents) || (x.key < y.key ? -1 : 1));

  const differenceCents = now.cents - before.cents;
  const exact = before.cents === lowFromParts(before) - before.reserveCents && now.cents === lowFromParts(now) - now.reserveCents;
  const explained = exact ? cashDiff + events.reduce((a, e) => a + e.lowEffectCents, 0) - (now.cardSetAsideCents - before.cardSetAsideCents) - (now.reserveCents - before.reserveCents) : 0;
  return {
    state: 'ok', before, now, differenceCents,
    cash: { differenceCents: cashDiff, accounts, scopeCents, traced, untracedCents },
    events, reserve: { before: before.reserveCents, now: now.reserveCents }, cardSetAside: { before: before.cardSetAsideCents, now: now.cardSetAsideCents },
    exact: exact && explained === differenceCents,
    unexplainedCents: exact ? differenceCents - explained : differenceCents,
  };
}
