import {
  centsToDecimalString, formatShortDate, tr,
  type ID, type ISODate, type RecurringAmount, type RecurringKind, type Transaction, type WeekendRule, type WorkspaceData,
} from '@clarity/shared';
import type { TxInput } from './commands';

/**
 * Phase 13A: an open form keeps the values it was filled from. When newer data is loaded under it (another tab saved
 * first), saving the whole form would put every old value back. So the form is brought up to date first: a field the
 * person did not touch takes the newer value, one only they changed stays, and one changed on both sides is asked about.
 */
export interface FormMerge<V> {
  /** Newer values for fields the person left alone. */
  patch: Partial<V>;
  /** Fields both sides changed, to different values. */
  conflicts: (keyof V)[];
}

export const sameValue = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/** `base`: what the form was filled from; `mine`: what it says now; `latest`: what is saved now. */
export function mergeForm<V extends object>(base: V, mine: V, latest: V): FormMerge<V> {
  const patch: Partial<V> = {};
  const conflicts: (keyof V)[] = [];
  for (const k of Object.keys(latest) as (keyof V)[]) {
    if (sameValue(latest[k], base[k]) || sameValue(latest[k], mine[k])) continue;
    if (sameValue(mine[k], base[k])) patch[k] = latest[k];
    else conflicts.push(k);
  }
  return { patch, conflicts };
}

/** What the transaction form shows (both apps). `included` null: not chosen, the default rule applies. */
export interface TxFormValues {
  kind: TxInput['kind'];
  amount: string;
  merchant: string;
  categoryId: ID | null;
  accountId: ID;
  toAccountId: ID;
  date: ISODate;
  notes: string;
  pending: boolean;
  /** Phase 4A.5.14: the receiving leg's own status. */
  toPending: boolean;
  included: boolean | null;
  toIncluded: boolean | null;
  splits: { categoryId: ID; amount: string }[];
}

/** The rows one edit form stands for: the transaction, or both legs of its transfer. Null when it is gone. */
export function editedRows(data: WorkspaceData, id: ID): Transaction[] | null {
  const t = data.transactions.find((x) => x.id === id);
  if (!t) return null;
  return t.transferGroupId ? data.transactions.filter((x) => x.transferGroupId === t.transferGroupId) : [t];
}

export function txFormValues(rows: readonly Transaction[]): TxFormValues {
  const src = rows.find((t) => t.amountCents < 0) ?? rows[0]!;
  const other = rows.find((t) => t.id !== src.id);
  return {
    kind: src.kind === 'adjustment' ? 'expense' : src.kind,
    amount: centsToDecimalString(Math.abs(src.amountCents)),
    merchant: src.merchant,
    categoryId: src.categoryId,
    accountId: src.accountId,
    toAccountId: other?.accountId ?? '',
    date: src.date,
    notes: src.notes,
    pending: src.status === 'pending',
    toPending: (other ?? src).status === 'pending',
    included: !!src.includedInBalance,
    toIncluded: !!other?.includedInBalance,
    splits: src.splits?.map((s) => ({ categoryId: s.categoryId, amount: centsToDecimalString(Math.abs(s.amountCents)) })) ?? [],
  };
}

const TX_KIND: Record<TxInput['kind'], () => string> = {
  expense: () => tr('Expense', 'Gasto'),
  income: () => tr('Income', 'Ingreso'),
  transfer: () => tr('Transfer', 'Transferencia'),
  refund: () => tr('Refund', 'Reembolso'),
};
const PLAN_KIND: Record<RecurringKind, () => string> = {
  income: () => tr('Income', 'Ingreso'),
  bill: () => tr('Bill', 'Factura'),
  subscription: () => tr('Subscription', 'Suscripción'),
  savings: () => tr('Savings', 'Ahorro'),
  transfer: () => tr('Transfer / card payment', 'Transferencia / pago de tarjeta'),
};
const AMOUNT_TYPE: Record<RecurringAmount['type'], () => string> = {
  fixed: () => tr('Same every time', 'Siempre igual'),
  variable: () => tr('Varies (estimate)', 'Varía (estimado)'),
  unknown: () => tr('Don’t know', 'No lo sé'),
  card_full_balance: () => tr('Full card balance', 'Saldo total de la tarjeta'),
};
const FREQ: Record<string, () => string> = {
  once: () => tr('One time', 'Una vez'),
  weekly: () => tr('Weekly', 'Semanal'),
  biweekly: () => tr('Every 2 weeks', 'Cada 2 semanas'),
  twice: () => tr('Twice a month', 'Dos veces al mes'),
  monthly: () => tr('Monthly', 'Mensual'),
  quarterly: () => tr('Quarterly', 'Trimestral'),
  yearly: () => tr('Yearly', 'Anual'),
};
const WEEKEND: Record<WeekendRule, () => string> = {
  none: () => tr('Keep date', 'Mantener fecha'),
  before: () => tr('Friday before', 'Viernes anterior'),
  after: () => tr('Monday after', 'Lunes siguiente'),
};
const yes = (v: unknown) => (v ? tr('Yes', 'Sí') : tr('No', 'No'));
const day = (v: unknown) => (v === 'last' ? tr('Last day', 'Último día') : String(v));

export type FormKey = keyof TxFormValues | 'name' | 'amountType' | 'freq' | 'lastDay' | 'd1' | 'd2' | 'weekendRule' | 'endDate' | 'spendable' | 'owner';

/** A form field and one of its values in words, for "changed somewhere else" (both apps). */
export function formFieldText(data: WorkspaceData, key: FormKey, value: unknown): { label: string; text: string } {
  const none = tr('None', 'Ninguno');
  const account = (id: unknown) => data.accounts.find((a) => a.id === id)?.name ?? none;
  switch (key) {
    case 'kind': return { label: tr('Type', 'Tipo'), text: (TX_KIND[value as TxInput['kind']] ?? PLAN_KIND[value as RecurringKind] ?? (() => String(value)))() };
    case 'amount': return { label: tr('Amount', 'Monto'), text: String(value) || none };
    case 'merchant': return { label: tr('Merchant', 'Comercio'), text: String(value) || none };
    case 'name': return { label: tr('Name', 'Nombre'), text: String(value) || none };
    case 'categoryId': return { label: tr('Category', 'Categoría'), text: data.categories.find((c) => c.id === value)?.name ?? none };
    case 'accountId': return { label: tr('Account', 'Cuenta'), text: account(value) };
    case 'toAccountId': return { label: tr('To account', 'A la cuenta'), text: account(value) };
    case 'date': return { label: tr('Date', 'Fecha'), text: value ? formatShortDate(value as ISODate) : none };
    case 'endDate': return { label: tr('End date', 'Fecha de fin'), text: value ? formatShortDate(value as ISODate) : none };
    case 'notes': return { label: tr('Notes', 'Notas'), text: String(value) || none };
    case 'pending': return { label: tr('Pending', 'Pendiente'), text: yes(value) };
    case 'toPending': return { label: tr('Pending in the receiving account', 'Pendiente en la cuenta que recibe'), text: yes(value) };
    case 'included': return { label: tr('Already included', 'Ya incluido'), text: yes(value) };
    case 'toIncluded': return { label: tr('Already included in the receiving account', 'Ya incluido en la cuenta que recibe'), text: yes(value) };
    case 'splits': {
      const parts = value as TxFormValues['splits'];
      return { label: tr('Split', 'División'), text: parts.length ? parts.map((p) => `${data.categories.find((c) => c.id === p.categoryId)?.name ?? '?'} ${p.amount}`).join(', ') : none };
    }
    case 'amountType': return { label: tr('Amount type', 'Tipo de monto'), text: (AMOUNT_TYPE[value as RecurringAmount['type']] ?? (() => String(value)))() };
    case 'freq': return { label: tr('How often', 'Frecuencia'), text: (FREQ[String(value)] ?? (() => String(value)))() };
    case 'lastDay': return { label: tr('Always on the last day of the month', 'Siempre el último día del mes'), text: yes(value) };
    case 'd1': return { label: tr('First day of the month', 'Primer día del mes'), text: day(value) };
    case 'd2': return { label: tr('Second day of the month', 'Segundo día del mes'), text: day(value) };
    case 'weekendRule': return { label: tr('If it falls on a weekend', 'Si cae en fin de semana'), text: (WEEKEND[value as WeekendRule] ?? (() => String(value)))() };
    case 'spendable': return { label: tr('Count toward available cash and Safe to Spend', 'Contar en el efectivo disponible y en Disponible para gastar'), text: yes(value) };
    case 'owner': return { label: tr('Owner', 'Propietario'), text: data.people.find((p) => p.id === value)?.name ?? tr('Shared', 'Compartido') };
  }
}

export const FORM_CHANGED = {
  get title() { return tr('Changed somewhere else while you were editing', 'Cambió en otro lugar mientras editabas'); },
  updated: (labels: string[]) => tr(`Now up to date here: ${labels.join(', ')}.`, `Ya se actualizó aquí: ${labels.join(', ')}.`),
  both: (label: string, theirs: string, mine: string) => tr(`${label}: it was changed to ${theirs}. You entered ${mine}.`, `${label}: se cambió a ${theirs}. Tú escribiste ${mine}.`),
  use: (v: string) => tr(`Use ${v}`, `Usar ${v}`),
  keep: (v: string) => tr(`Keep ${v}`, `Conservar ${v}`),
  get choose() { return tr('Choose which value to keep first.', 'Primero elige qué valor conservar.'); },
  get gone() { return tr('This was deleted somewhere else while it was open here. Nothing was saved.', 'Esto se eliminó en otro lugar mientras estaba abierto aquí. No se guardó nada.'); },
};
