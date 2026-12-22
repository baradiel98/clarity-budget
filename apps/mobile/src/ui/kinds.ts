import { tr } from '@clarity/shared';

/** The types a transaction can be added as, in the Add screens' order. */
export const KINDS = () => [{ value: 'expense', label: tr('Expense', 'Gasto') }, { value: 'income', label: tr('Income', 'Ingreso') }, { value: 'transfer', label: tr('Transfer', 'Transferencia') }, { value: 'refund', label: tr('Refund', 'Reembolso') }] as const;
