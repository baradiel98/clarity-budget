import { addDays, addMonths, clampDay, diffDays, endOfMonth, parseISO, type ISODate, type WorkspaceData, getLocale } from '@clarity/shared';
import { applyOps } from './ops';
import { addTransaction, createAccount, createRecurring, defaultSettings, seedCategories, updateCategory, updateSettings, type Ctx } from './commands';
import { emptyWorkspace } from './ops';
import { createHolding, setHoldingValue } from './netWorth';

/**
 * Fictional sample data for Demo mode. Never mixed with real data: demo mode runs in memory
 * only and every screen shows a "Sample data" banner.
 */

/** Phase 20b: sample names in the language the sample data is created in (stored as data; never renamed later). */
const DEMO_ES: Record<string, string> = {
  'Paycheck': 'Sueldo',
  'Rent': 'Renta',
  'Electricity': 'Luz',
  'Phone': 'Teléfono',
  'Streaming': 'Streaming',
  'Card payment': 'Pago de tarjeta',
  'Savings': 'Ahorro',
  'Everyday Checking': 'Cuenta de cheques',
  'Visa Card': 'Tarjeta Visa',
  'Corner Bistro': 'Bistró de la esquina',
  'Pharmacy': 'Farmacia',
  'Bookshop': 'Librería',
  'City Transit': 'Transporte público',
  'Cinema': 'Cine',
  'Brokerage': 'Cuenta de inversión',
  'Car loan': 'Préstamo del auto',
};
const L = (en: string): string => (getLocale() === 'es' ? DEMO_ES[en] ?? en : en);
export function buildDemoWorkspace(today: ISODate, now: number, seed = 1): WorkspaceData {
  // Sample ids: a counter, so every id is unique and the same on every run (same shape as real ids: prefix + 16
  // base-36 characters). The earlier byte generator multiplied past 2^53, lost its low bits to rounding and repeated ids,
  // so some sample transactions silently replaced others. Real workspaces use the platform's secure random bytes.
  let counter = 0;
  const newId = (prefix: string): string => `${prefix}_${(seed * 1_000_000 + ++counter).toString(36).padStart(16, '0')}`;
  let data = emptyWorkspace(defaultSettings(now));
  const ctx = (): Ctx => ({ data, now, today, newId });
  const run = (ops: Parameters<typeof applyOps>[1]) => {
    // A sample record is only ever created once: refuse a new record whose id is already taken instead of replacing it.
    for (const op of ops) {
      if (op.t === 'put' && op.table === 'transactions' && data.transactions.some((t) => t.id === op.value.id)) throw new Error(`Sample data: duplicate id ${op.value.id}`);
    }
    data = applyOps(data, ops);
  };
  run(seedCategories(ctx()));
  // A few monthly budgets so the Budget screen has something to show (fictional, like everything here).
  // Phase 10K: the 12 default categories have no Coffee or Fuel; coffee is Dining out and fuel is Transport, and their
  // budgets moved with them (dining 150 + 30 = 180, transport 60 + 120 = 180; the total stays 960.00)
  const budgets: [string, number][] = [['cat_groceries', 45000], ['cat_dining', 18000], ['cat_transport', 18000], ['cat_entertainment', 5000], ['cat_shopping', 10000]];
  for (const [id, cents] of budgets) run(updateCategory(ctx(), id, { budgetCents: cents }));
  const back = (d: number) => addDays(today, -d);
  const chk = createAccount({ ...ctx(), today: back(30) }, { name: L('Everyday Checking'), type: 'checking', currentBalanceCents: 100000 });
  run(chk.ops);
  const sav = createAccount({ ...ctx(), today: back(30) }, { name: L('Savings'), type: 'savings', currentBalanceCents: 520000 });
  run(sav.ops);
  const card = createAccount({ ...ctx(), today: back(30) }, { name: L('Visa Card'), type: 'credit_card', currentBalanceCents: 0 });
  run(card.ops);
  run(updateSettings(ctx(), { minReserveCents: 20000, defaultAccountId: chk.account.id, onboardingComplete: true }));

  const rec = (r: Parameters<typeof createRecurring>[1]) => run(createRecurring(ctx(), r).ops);
  const payAnchor = addDays(today, 6);
  rec({ name: L('Paycheck'), kind: 'income', accountId: chk.account.id, categoryId: 'cat_paycheck', schedule: { freq: 'weekly', interval: 2, anchor: payAnchor }, amount: { type: 'fixed', cents: 186000 } });
  rec({ name: L('Rent'), kind: 'bill', accountId: chk.account.id, categoryId: 'cat_housing', schedule: { freq: 'monthly', interval: 1, day: 1, anchor: '2024-01-01' }, amount: { type: 'fixed', cents: 145000 } });
  rec({ name: L('Electricity'), kind: 'bill', accountId: chk.account.id, categoryId: 'cat_utilities', schedule: { freq: 'monthly', interval: 1, day: 18, anchor: '2024-01-18' }, amount: { type: 'variable', cents: 8800 } });
  rec({ name: L('Phone'), kind: 'bill', accountId: chk.account.id, categoryId: 'cat_internet', schedule: { freq: 'monthly', interval: 1, day: 22, anchor: '2024-01-22' }, amount: { type: 'fixed', cents: 6500 } });
  rec({ name: L('Streaming'), kind: 'subscription', accountId: card.account.id, categoryId: 'cat_subscriptions', schedule: { freq: 'monthly', interval: 1, day: 9, anchor: '2024-01-09' }, amount: { type: 'fixed', cents: 1549 } });
  rec({ name: L('Card payment'), kind: 'transfer', accountId: chk.account.id, toAccountId: card.account.id, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 25, anchor: '2024-01-25' }, amount: { type: 'card_full_balance' } });
  rec({ name: L('Savings'), kind: 'savings', accountId: chk.account.id, toAccountId: sav.account.id, categoryId: null, schedule: { freq: 'monthly', interval: 1, day: 'last', anchor: endOfMonth('2024-01-01') }, amount: { type: 'fixed', cents: 25000 } });

  const add = (input: Parameters<typeof addTransaction>[1], at: ISODate) => run(addTransaction({ ...ctx(), now: now - diffDays(today, at) * 86_400_000 }, input).ops);
  const chkId = chk.account.id;
  const cardId = card.account.id;
  const recId = (name: string) => data.recurring.find((r) => r.name === name)!.id;
  const opened = back(30);

  // Last 30 days: recorded paychecks and bills, linked to their schedules so nothing is counted twice.
  for (const d of [addDays(payAnchor, -14), addDays(payAnchor, -28)]) {
    add({ kind: 'income', accountId: chkId, date: d, amountCents: 186000, merchant: L('Paycheck'), categoryId: 'cat_paycheck', occurrenceRef: { recurringId: recId(L('Paycheck')), originalDate: d } }, d);
  }
  /** Most recent date with this day-of-month, if it falls after the accounts were opened. */
  const lastDom = (day: number): ISODate | null => {
    const { y, m } = parseISO(today);
    let d = clampDay(y, m, day);
    if (d > today) {
      const prev = addMonths(y, m, -1);
      d = clampDay(prev.y, prev.m, day);
    }
    return d > opened ? d : null;
  };
  const bills: [string, number, string, number, string][] = [[L('Rent'), 1, 'cat_housing', 145000, chkId], [L('Electricity'), 18, 'cat_utilities', 9140, chkId], [L('Phone'), 22, 'cat_internet', 6500, chkId], [L('Streaming'), 9, 'cat_subscriptions', 1549, cardId]];
  for (const [name, day, categoryId, cents, accountId] of bills) {
    const d = lastDom(day);
    if (d) add({ kind: 'expense', accountId, date: d, amountCents: cents, merchant: name, categoryId, occurrenceRef: { recurringId: recId(name), originalDate: d } }, d);
  }

  const spend: [number, string, string, number, 'chk' | 'card'][] = [
    [1, 'Whole Foods', 'cat_groceries', 6412, 'card'],
    [2, 'Blue Bottle Coffee', 'cat_dining', 575, 'card'],
    [3, 'Shell', 'cat_transport', 4820, 'chk'],
    [5, L('Corner Bistro'), 'cat_dining', 3860, 'card'],
    [6, 'Trader Joe’s', 'cat_groceries', 5233, 'chk'],
    [8, L('Pharmacy'), 'cat_health', 1899, 'chk'],
    [9, L('Bookshop'), 'cat_shopping', 2450, 'card'],
    [12, 'Blue Bottle Coffee', 'cat_dining', 575, 'card'],
    [14, L('City Transit'), 'cat_transport', 3000, 'chk'],
    [17, 'Whole Foods', 'cat_groceries', 7120, 'card'],
    [20, L('Cinema'), 'cat_entertainment', 2800, 'card'],
    [24, 'Trader Joe’s', 'cat_groceries', 4875, 'chk'],
    [27, 'Shell', 'cat_transport', 4410, 'chk'],
  ];
  for (const [d, merchant, categoryId, cents, acct] of spend) {
    add({ kind: 'expense', accountId: acct === 'chk' ? chkId : cardId, date: back(d), amountCents: cents, merchant, categoryId }, back(d));
  }

  // Earlier months, for Reports. Dated before the accounts were opened, so they are history only
  // and do not change any balance.
  const pattern: [number, string, string, number][] = [
    [1, L('Rent'), 'cat_housing', 145000], [3, 'Whole Foods', 'cat_groceries', 6890], [4, 'Blue Bottle Coffee', 'cat_dining', 575], [6, 'Shell', 'cat_transport', 4630],
    [8, L('Corner Bistro'), 'cat_dining', 4210], [9, L('Streaming'), 'cat_subscriptions', 1549], [11, 'Trader Joe’s', 'cat_groceries', 5540], [13, L('Bookshop'), 'cat_shopping', 3120],
    [15, 'Blue Bottle Coffee', 'cat_dining', 575], [17, 'Whole Foods', 'cat_groceries', 7350], [18, L('Electricity'), 'cat_utilities', 8600], [20, L('Cinema'), 'cat_entertainment', 2800],
    [22, L('Phone'), 'cat_internet', 6500], [24, 'Trader Joe’s', 'cat_groceries', 4980], [26, 'Shell', 'cat_transport', 4390], [27, L('Corner Bistro'), 'cat_dining', 3650],
  ];
  const { y: ty, m: tm } = parseISO(today);
  for (let k = 1; k <= 5; k++) {
    const { y, m } = addMonths(ty, tm, -k);
    for (const day of [5, 19]) {
      const d = clampDay(y, m, day);
      if (d < opened) add({ kind: 'income', accountId: chkId, date: d, amountCents: 186000, merchant: L('Paycheck'), categoryId: 'cat_paycheck' }, d);
    }
    for (const [day, merchant, categoryId, cents] of pattern) {
      const d = clampDay(y, m, day);
      // small, fixed month-to-month variation so the charts are not perfectly flat
      const varied = categoryId === 'cat_housing' || categoryId === 'cat_subscriptions' || categoryId === 'cat_internet' ? cents : cents + ((k * 37 + day * 11) % 9) * 115 - 400;
      if (d < opened) add({ kind: 'expense', accountId: chkId, date: d, amountCents: varied, merchant, categoryId }, d);
    }
  }
  // Phase 19a: a few things owned and owed, so Net worth has something to show (fictional, values entered by hand)
  const holding = (name: string, kind: Parameters<typeof createHolding>[1]['kind'], values: [number, number][]) => {
    const h = createHolding(ctx(), { name, kind, valueCents: values[0]![1], date: back(values[0]![0]) });
    run(h.ops);
    for (const [d, cents] of values.slice(1)) run(setHoldingValue(ctx(), h.holding.id, cents, back(d)));
  };
  holding('401(k)', 'retirement', [[30, 3820000], [16, 3890000], [2, 3945000]]);
  holding(L('Brokerage'), 'investment', [[30, 1240000], [9, 1285000]]);
  holding('Honda Civic', 'vehicle', [[30, 1450000]]);
  holding(L('Car loan'), 'loan', [[30, 980000], [12, 945000]]);
  return { ...data, settings: { ...data.settings, txSinceBackup: 0 } };
}
