import {
  addDays, diffDays, endOfMonth, formatCents, formatShortDate, HOLDING_KIND_LABEL, isDebtKind, isValidISO, maxISO, type Account, type Cents, type CurrencyCode, type Holding,
  type HoldingKind, type HoldingValue, type ID, type ISODate, type WorkspaceData, tr } from '@clarity/shared';
import { balanceSummary } from '@clarity/engine';
import { CommandError, type Ctx } from './commands';
import { checkOwner, matchesOwner, ownerName, type OwnerFilter } from './household';
import type { Op } from './ops';

/**
 * Phase 19a: net worth. Everything you own minus everything you owe, in the base currency:
 *   bank, savings and cash accounts and credit cards: the same balances (and the same archived-debt rule) as
 *     `balanceSummary`, so this never disagrees with the rest of the app;
 *   plus holdings (a home, a car, investments, retirement, a mortgage, a loan), whose values are entered by hand.
 * Holdings are a separate table: nothing in the engine, Safe to Spend, forecasts, budgets or imports reads them.
 * Amounts in another currency are left out and named, as elsewhere in the app; nothing is converted.
 */

const fail = (message: string, field = 'form'): never => {
  throw new CommandError([{ field, message }]);
};

function checkValue(cents: Cents, date: ISODate, today: ISODate, debt: boolean) {
  if (!Number.isSafeInteger(cents)) fail(tr('Enter a valid amount.', 'Ingresa un monto válido.'), 'value');
  if (cents < 0) fail(debt ? tr('Enter how much is still owed (0 or more).', 'Ingresa cuánto se sigue debiendo (0 o más).') : tr('Enter a value of 0 or more.', 'Ingresa un valor de 0 o más.'), 'value');
  if (!isValidISO(date)) fail(tr('Enter a valid date.', 'Ingresa una fecha válida.'), 'date');
  if (date > today) fail(tr('The date can’t be in the future.', 'La fecha no puede ser futura.'), 'date');
}

/** Values sorted by date, one per date: a value on a date that already has one replaces it. */
function withValue(values: readonly HoldingValue[], v: HoldingValue): HoldingValue[] {
  return [...values.filter((x) => x.date !== v.date), v].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export interface HoldingInput {
  name: string;
  kind: HoldingKind;
  valueCents: Cents;
  /** Defaults to today. */
  date?: ISODate;
  /** Phase 19b: a household member's id; absent or null = shared. */
  ownerId?: ID | null;
}

export function createHolding(ctx: Ctx, input: HoldingInput): { ops: Op[]; holding: Holding } {
  const name = input.name.trim();
  if (!name) fail(tr('Give it a name.', 'Ponle un nombre.'), 'name');
  if (!(input.kind in HOLDING_KIND_LABEL)) fail(tr('Choose what it is.', 'Elige qué es.'), 'kind');
  const date = input.date ?? ctx.today;
  checkValue(input.valueCents, date, ctx.today, isDebtKind(input.kind));
  const owner = checkOwner(ctx.data, input.ownerId);
  const holding: Holding = {
    id: ctx.newId('hold'),
    name,
    kind: input.kind,
    currency: ctx.data.settings.baseCurrency,
    values: [{ date, cents: input.valueCents, at: ctx.now }],
    archived: false,
    ...(owner ? { ownerId: owner } : {}),
    createdAt: ctx.now,
    updatedAt: ctx.now,
  };
  return { ops: [{ t: 'put', table: 'holdings', value: holding }], holding };
}

function find(ctx: Ctx, id: ID): Holding {
  return ctx.data.holdings.find((h) => h.id === id) ?? fail(tr('Not found. It may have been removed in another window.', 'No encontrado. Puede que se haya eliminado en otra ventana.'));
}

/** Record a value (or, for a debt, the amount owed) on a date; a value already on that date is replaced. */
export function setHoldingValue(ctx: Ctx, id: ID, valueCents: Cents, date: ISODate = ctx.today): Op[] {
  const h = find(ctx, id);
  checkValue(valueCents, date, ctx.today, isDebtKind(h.kind));
  return [{ t: 'put', table: 'holdings', value: { ...h, values: withValue(h.values, { date, cents: valueCents, at: ctx.now }), updatedAt: ctx.now } }];
}

/** Remove one recorded value. The last remaining value can't be removed (remove the item instead). */
export function removeHoldingValue(ctx: Ctx, id: ID, date: ISODate): Op[] {
  const h = find(ctx, id);
  if (!h.values.some((v) => v.date === date)) fail(tr('That value is no longer there.', 'Ese valor ya no está.'));
  if (h.values.length === 1) fail(tr('This is its only value. Remove the item instead.', 'Este es su único valor. Mejor elimina el elemento.'));
  return [{ t: 'put', table: 'holdings', value: { ...h, values: h.values.filter((v) => v.date !== date), updatedAt: ctx.now } }];
}

export function renameHolding(ctx: Ctx, id: ID, name: string): Op[] {
  const h = find(ctx, id);
  if (!name.trim()) fail(tr('Give it a name.', 'Ponle un nombre.'), 'name');
  return [{ t: 'put', table: 'holdings', value: { ...h, name: name.trim(), updatedAt: ctx.now } }];
}

/**
 * "Sold or paid off": records 0 on that date and hides it from the list. Its earlier values still count in the trend,
 * so past net worth doesn't change. Restoring shows it again (its 0 stays until a new value is entered).
 */
export function closeHolding(ctx: Ctx, id: ID, date: ISODate = ctx.today): Op[] {
  const h = find(ctx, id);
  checkValue(0, date, ctx.today, isDebtKind(h.kind));
  if (h.values.some((v) => v.date > date)) fail(tr('It has a value recorded after that date. Choose a later date.', 'Tiene un valor registrado después de esa fecha. Elige una fecha posterior.'), 'date');
  return [{ t: 'put', table: 'holdings', value: { ...h, values: withValue(h.values, { date, cents: 0, at: ctx.now }), archived: true, updatedAt: ctx.now } }];
}

export function restoreHolding(ctx: Ctx, id: ID): Op[] {
  const h = find(ctx, id);
  return [{ t: 'put', table: 'holdings', value: { ...h, archived: false, updatedAt: ctx.now } }];
}

/** Remove completely, history included (past net worth changes). Undo brings it back. */
export function deleteHolding(ctx: Ctx, id: ID): Op[] {
  find(ctx, id);
  return [{ t: 'del', table: 'holdings', id }];
}

// ───────────────────────── view model ─────────────────────────

/** The value in effect at the end of `date`: the latest value dated on or before it; null before the first one. */
export function holdingValueAt(h: Pick<Holding, 'values'>, date: ISODate): Cents | null {
  let found: Cents | null = null;
  for (const v of h.values) {
    if (v.date <= date) found = v.cents;
    else break;
  }
  return found;
}

export type NetWorthGroupKey = 'cash' | HoldingKind | 'cards';

export interface NetWorthItem {
  id: ID;
  source: 'account' | 'holding';
  name: string;
  /** Asset: its value (an overdrawn account is negative). Debt: the amount owed (a card in credit is negative). */
  cents: Cents;
  /** Holdings: the date of the value shown. */
  asOf?: ISODate;
  /** Holdings: the value is more than 90 days old. */
  stale?: boolean;
  archived?: boolean;
  /** Phase 19b: "Shared" or the person's name; only set once someone has been added to the household. */
  owner?: string;
}

export interface NetWorthGroup {
  key: NetWorthGroupKey;
  label: string;
  side: 'asset' | 'debt';
  cents: Cents;
  items: NetWorthItem[];
}

export interface NetWorthPoint {
  date: ISODate;
  netCents: Cents;
}

export interface NetWorthView {
  currency: CurrencyCode;
  today: ISODate;
  /** Phase 19b: whose net worth this is. */
  owner: OwnerFilter;
  netCents: Cents;
  assetsCents: Cents;
  debtsCents: Cents;
  /** Cash, bank accounts and cards only: what you could reach quickly, minus card debt. */
  liquidCents: Cents;
  /** Groups with something in them, assets first, each sorted largest first. */
  groups: NetWorthGroup[];
  /** Names of accounts and holdings left out because they are in another currency. */
  otherCurrency: string[];
  /** Sold or paid off items (hidden from the groups), for the "Show" list. */
  closed: Holding[];
  trend: {
    /** Oldest first; empty unless there are at least two dates. The last point is today. */
    points: NetWorthPoint[];
    /** First date shown: the day from which every item counted today has a known value. */
    since: ISODate | null;
    changeCents: Cents | null;
  };
  /** Nothing to show: no accounts and no holdings. */
  empty: boolean;
}

const STALE_DAYS = 90;
const GROUP_ORDER: NetWorthGroupKey[] = ['cash', 'investment', 'retirement', 'home', 'vehicle', 'other_asset', 'cards', 'mortgage', 'loan', 'other_debt'];
const GROUP_LABEL: Record<NetWorthGroupKey, string> = {
  get cash() { return tr('Cash and bank accounts', 'Efectivo y cuentas bancarias'); },
  get cards() { return tr('Credit cards', 'Tarjetas de crédito'); },
  get investment() { return tr('Investments', 'Inversiones'); },
  get retirement() { return tr('Retirement', 'Jubilación'); },
  get home() { return tr('Homes and property', 'Viviendas y propiedades'); },
  get vehicle() { return tr('Vehicles', 'Vehículos'); },
  get other_asset() { return tr('Other assets', 'Otros activos'); },
  get mortgage() { return tr('Mortgages', 'Hipotecas'); },
  get loan() { return tr('Loans', 'Préstamos'); },
  get other_debt() { return tr('Other debts', 'Otras deudas'); },
};

/** Net worth at the end of `date`, counting only accounts opened by then and holdings with a value by then. */
function netAt(accounts: readonly Account[], holdings: readonly Holding[], data: WorkspaceData, date: ISODate): Cents {
  const open = accounts.filter((a) => a.openingDate <= date);
  let net = balanceSummary(open, data.transactions, date, data.settings.baseCurrency).netCents;
  for (const h of holdings) {
    const v = holdingValueAt(h, date);
    if (v !== null) net += isDebtKind(h.kind) ? -v : v;
  }
  return net;
}

/** Trend dates: weekly for up to about two months, else every month end; the first date and today always included. */
function trendDates(since: ISODate, today: ISODate): ISODate[] {
  const span = diffDays(today, since);
  const out: ISODate[] = [since];
  if (span <= 62) {
    for (let d = addDays(since, 7); d < today; d = addDays(d, 7)) out.push(d);
  } else {
    // at most the last 24 month ends
    let start = since;
    const earliest = addDays(today, -730);
    if (start < earliest) {
      start = earliest;
      out.length = 0;
      out.push(start);
    }
    for (let d = endOfMonth(start); d < today; d = endOfMonth(addDays(d, 1))) if (d > start) out.push(d);
  }
  if (out[out.length - 1] !== today) out.push(today);
  return out;
}

/**
 * Phase 19b: `owner` limits everything (totals, groups, trend, the closed list, the currency note) to one person's
 * accounts and holdings, or to the shared ones. 'all' (the default) is the whole household, exactly as before.
 * Shared items are never divided between people.
 */
export function netWorthView(data: WorkspaceData, today: ISODate, owner: OwnerFilter = 'all'): NetWorthView {
  const currency = data.settings.baseCurrency;
  const mine = <T extends { ownerId?: ID }>(x: T) => matchesOwner(data, x, owner);
  const named = data.people.length > 0;
  const accounts = data.accounts.filter((a) => a.currency === currency && mine(a));
  const holdings = data.holdings.filter((h) => h.currency === currency && h.values.length > 0 && mine(h));
  const otherCurrency = [
    ...data.accounts.filter((a) => a.currency !== currency && !a.archived && mine(a)).map((a) => a.name),
    ...data.holdings.filter((h) => h.currency !== currency && !h.archived && mine(h)).map((h) => h.name),
  ];
  const ownerOfAccount = (id: ID) => (named ? { owner: ownerName(data, accounts.find((a) => a.id === id)!) } : {});

  const summary = balanceSummary(accounts, data.transactions, today, currency);
  const groups = new Map<NetWorthGroupKey, NetWorthGroup>();
  const add = (key: NetWorthGroupKey, item: NetWorthItem) => {
    const side = key === 'cards' || isDebtKind(key) ? 'debt' : 'asset';
    const g = groups.get(key) ?? { key, label: GROUP_LABEL[key], side, cents: 0, items: [] };
    g.cents += item.cents;
    g.items.push(item);
    groups.set(key, g);
  };
  for (const l of summary.lines) {
    const card = l.type === 'credit_card';
    add(card ? 'cards' : 'cash', { id: l.accountId, source: 'account', name: l.name, cents: card ? 0 - l.balanceCents : l.balanceCents, ...(l.archived ? { archived: true } : {}), ...ownerOfAccount(l.accountId) });
  }
  let holdingAssets = 0;
  let holdingDebts = 0;
  for (const h of holdings) {
    if (h.archived) continue;
    const v = holdingValueAt(h, today) ?? 0;
    const last = h.values.filter((x) => x.date <= today).at(-1);
    if (isDebtKind(h.kind)) holdingDebts += v;
    else holdingAssets += v;
    add(h.kind, { id: h.id, source: 'holding', name: h.name, cents: v, ...(last ? { asOf: last.date, stale: diffDays(today, last.date) > STALE_DAYS } : {}), ...(named ? { owner: ownerName(data, h) } : {}) });
  }
  // a closed holding is 0 from its closing date, but a later value (entered after closing) would still count: keep totals exact
  for (const h of holdings) {
    if (!h.archived) continue;
    const v = holdingValueAt(h, today) ?? 0;
    if (isDebtKind(h.kind)) holdingDebts += v;
    else holdingAssets += v;
  }

  const assetsCents = summary.totalAssetsCents + holdingAssets;
  const debtsCents = summary.cardOwedCents + holdingDebts;
  const sorted = GROUP_ORDER.map((k) => groups.get(k)).filter((g): g is NetWorthGroup => !!g);
  for (const g of sorted) g.items.sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  // Trend: from the day every item counted today has a known value (accounts: their opening date; holdings: their
  // first value), so no line jumps because something was only added later. Closed items count for their history.
  const counted = [
    ...summary.lines.map((l) => accounts.find((a) => a.id === l.accountId)!.openingDate),
    ...holdings.filter((h) => !h.archived).map((h) => h.values[0]!.date),
  ];
  const since = counted.length ? counted.reduce((a, b) => maxISO(a, b)) : null;
  let points: NetWorthPoint[] = [];
  if (since && since < today) points = trendDates(since, today).map((date) => ({ date, netCents: netAt(accounts, holdings, data, date) }));

  return {
    currency,
    today,
    owner,
    netCents: assetsCents - debtsCents,
    assetsCents,
    debtsCents,
    liquidCents: summary.netCents,
    groups: sorted,
    otherCurrency,
    closed: data.holdings.filter((h) => h.archived && mine(h)),
    trend: { points, since: points.length ? points[0]!.date : null, changeCents: points.length ? points[points.length - 1]!.netCents - points[0]!.netCents : null },
    empty: data.accounts.length === 0 && data.holdings.length === 0,
  };
}

/**
 * Phase 19e: which way net worth moved over the trend, for the arrow chip under the total ('none' = no trend yet).
 * No percentage on purpose: with debts the starting value can be negative or near zero, where a percentage misleads.
 */
export function netWorthDirection(v: Pick<NetWorthView, 'trend'>): 'up' | 'down' | 'flat' | 'none' {
  const { changeCents, since } = v.trend;
  if (changeCents === null || !since) return 'none';
  return changeCents > 0 ? 'up' : changeCents < 0 ? 'down' : 'flat';
}

/** Phase 19a: the words both apps show, so web and mobile can't drift apart. */
export function netWorthChangeLine(v: Pick<NetWorthView, 'trend' | 'currency'>): string {
  const { changeCents, since } = v.trend;
  if (changeCents === null || !since) return tr('Your trend starts once your values cover more than one day.', 'Tu tendencia empieza cuando tus valores cubren más de un día.');
  if (changeCents === 0) return tr(`No change since ${formatShortDate(since)}`, `Sin cambios desde el ${formatShortDate(since)}`);
  return tr(`${changeCents > 0 ? 'Up' : 'Down'} ${formatCents(Math.abs(changeCents), v.currency)} since ${formatShortDate(since)}`, `${changeCents > 0 ? 'Subió' : 'Bajó'} ${formatCents(Math.abs(changeCents), v.currency)} desde el ${formatShortDate(since)}`);
}

export const NET_WORTH_UI = {
  get add() { return tr('Add asset or debt', 'Agregar activo o deuda'); },
  get emptyTitle() { return tr('Nothing to add up yet', 'Todavía no hay nada que sumar'); },
  get emptyBody() { return tr('Add a home, a car, investments, retirement savings, a mortgage or a loan. Your bank accounts and cards are counted automatically.', 'Agrega una casa, un auto, inversiones, ahorro para la jubilación, una hipoteca o un préstamo. Tus cuentas bancarias y tarjetas se cuentan automáticamente.'); },
  get note() { return tr('Values of homes, vehicles, investments and loans are the amounts you enter. Clarity doesn’t look up prices or connect to your bank. Nothing here changes Safe to Spend.', 'Los valores de viviendas, vehículos, inversiones y préstamos son los montos que tú ingresas. Clarity no consulta precios ni se conecta a tu banco. Nada de esto cambia Disponible para gastar.'); },
  get addCallout() { return tr('This only changes your net worth. It never counts toward Safe to Spend.', 'Esto solo cambia tu patrimonio neto. Nunca cuenta para Disponible para gastar.'); },
  get ownGroup() { return tr('Something you own', 'Algo que tienes'); },
  get oweGroup() { return tr('Something you owe', 'Algo que debes'); },
  valueLabel: (debt: boolean) => (debt ? tr('Amount still owed', 'Monto que se sigue debiendo') : tr('What it’s worth', 'Lo que vale')),
  updateLabel: (debt: boolean) => (debt ? tr('Amount still owed', 'Monto que se sigue debiendo') : tr('What it’s worth now', 'Lo que vale ahora')),
  valueHint: (debt: boolean) => (debt ? tr('From your latest statement.', 'De tu estado de cuenta más reciente.') : tr('Your best estimate. You can update it any time.', 'Tu mejor estimado. Puedes actualizarlo cuando quieras.')),
  get dateHint() { return tr('Choose an earlier date to start your history from then.', 'Elige una fecha anterior para empezar tu historial desde entonces.'); },
  asOf: (asOf: ISODate, today: ISODate, stale: boolean) => tr(`${asOf === today ? 'Updated today' : `Value from ${formatShortDate(asOf)}`}${stale ? '. Worth updating' : ''}`, `${asOf === today ? 'Actualizado hoy' : `Valor del ${formatShortDate(asOf)}`}${stale ? '. Conviene actualizarlo' : ''}`),
  currencyNote: (names: readonly string[]) => tr(`Not included because ${names.length === 1 ? 'it is' : 'they are'} in another currency: ${names.join(', ')}. Nothing is converted.`, `No se incluye${names.length === 1 ? '' : 'n'} porque ${names.length === 1 ? 'está' : 'están'} en otra moneda: ${names.join(', ')}. No se convierte nada.`),
  closedTitle: (n: number) => tr(`Sold or paid off (${n})`, `Vendidos o liquidados (${n})`),
  closeAction: (debt: boolean) => (debt ? tr('Paid off', 'Liquidado') : tr('Sold', 'Vendido')),
  closeConfirm: (name: string, debt: boolean) => (debt
    ? tr(`Mark ${name} as paid off? It will count as $0 from today. Its earlier amounts stay in your net worth history.`, `¿Marcar ${name} como liquidado? Contará como $0 desde hoy. Sus montos anteriores se quedan en tu historial de patrimonio neto.`)
    : tr(`Mark ${name} as sold? It will count as $0 from today. Its earlier values stay in your net worth history.`, `¿Marcar ${name} como vendido? Contará como $0 desde hoy. Sus valores anteriores se quedan en tu historial de patrimonio neto.`)),
  removeConfirm: (name: string) => tr(`Remove ${name} and all of its history? Your past net worth will change. You can undo this right after.`, `¿Eliminar ${name} y todo su historial? Tu patrimonio neto pasado cambiará. Puedes deshacerlo justo después.`),
  placeholder: {
    get home() { return tr('e.g. Our house', 'p. ej., Nuestra casa'); },
    get vehicle() { return tr('e.g. Honda Civic', 'p. ej., Honda Civic'); },
    get investment() { return tr('e.g. Brokerage account', 'p. ej., Cuenta de inversión'); },
    get retirement() { return tr('e.g. 401(k)', 'p. ej., Plan de retiro'); },
    get other_asset() { return tr('e.g. Jewelry', 'p. ej., Joyas'); },
    get mortgage() { return tr('e.g. Home mortgage', 'p. ej., Hipoteca de la casa'); },
    get loan() { return tr('e.g. Car loan', 'p. ej., Préstamo del auto'); },
    get other_debt() { return tr('e.g. Family loan', 'p. ej., Préstamo familiar'); },
  } satisfies Record<HoldingKind, string>,
} as const;
