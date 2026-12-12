import { isValidISO, type Account, type Category, type Transaction, tr } from '@clarity/shared';

export interface ValidationIssue {
  field: string;
  message: string;
}

/** Validate one transaction against the sign rules in docs/calculation-rules.md. */
export function validateTransaction(
  tx: Transaction,
  accounts: readonly Account[],
  categories: readonly Category[],
): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const acct = accounts.find((a) => a.id === tx.accountId);
  if (!acct) issues.push({ field: 'accountId', message: tr('Choose an account.', 'Elige una cuenta.') });
  if (!isValidISO(tx.date)) issues.push({ field: 'date', message: tr('Enter a valid date.', 'Ingresa una fecha válida.') });
  if (!Number.isSafeInteger(tx.amountCents)) issues.push({ field: 'amount', message: tr('Amount must be whole cents.', 'El monto debe estar en centavos enteros.') });
  if (tx.amountCents === 0) issues.push({ field: 'amount', message: tr('Amount cannot be zero.', 'El monto no puede ser cero.') });
  switch (tx.kind) {
    case 'expense':
      if (tx.amountCents > 0) issues.push({ field: 'amount', message: tr('An expense must reduce the account balance.', 'Un gasto debe reducir el saldo de la cuenta.') });
      break;
    case 'income':
    case 'refund':
      if (tx.amountCents < 0) issues.push({ field: 'amount', message: tr(`${tx.kind === 'income' ? 'Income' : 'A refund'} must increase the account balance.`, `${tx.kind === 'income' ? 'Un ingreso' : 'Un reembolso'} debe aumentar el saldo de la cuenta.`) });
      break;
    case 'transfer':
      if (!tx.transferGroupId) issues.push({ field: 'kind', message: tr('A transfer needs both accounts.', 'Una transferencia necesita ambas cuentas.') });
      break;
    case 'adjustment':
      if (!tx.adjustmentReason) issues.push({ field: 'notes', message: tr('Balance adjustments need a reason.', 'Los ajustes de saldo necesitan un motivo.') });
      break;
  }
  if (tx.categoryId && !categories.some((c) => c.id === tx.categoryId)) {
    issues.push({ field: 'categoryId', message: tr('Unknown category.', 'Categoría desconocida.') });
  }
  if (tx.splits && tx.splits.length > 0) {
    if (tx.kind === 'transfer' || tx.kind === 'adjustment') issues.push({ field: 'splits', message: tr('Transfers and adjustments cannot be split.', 'Las transferencias y los ajustes no se pueden dividir.') });
    if (tx.splits.length < 2) issues.push({ field: 'splits', message: tr('A split needs at least two parts.', 'Una división necesita al menos dos partes.') });
    let sum = 0;
    for (const s of tx.splits) {
      if (!Number.isSafeInteger(s.amountCents) || s.amountCents === 0) issues.push({ field: 'splits', message: tr('Each split needs a non-zero amount.', 'Cada parte necesita un monto distinto de cero.') });
      if (Math.sign(s.amountCents) !== Math.sign(tx.amountCents)) issues.push({ field: 'splits', message: tr('Split parts must have the same sign as the total.', 'Las partes deben tener el mismo signo que el total.') });
      if (!categories.some((c) => c.id === s.categoryId)) issues.push({ field: 'splits', message: tr('Each split needs a category.', 'Cada parte necesita una categoría.') });
      sum += s.amountCents;
    }
    if (sum !== tx.amountCents) issues.push({ field: 'splits', message: tr('Split parts must add up exactly to the total.', 'Las partes deben sumar exactamente el total.') });
  }
  return issues;
}

/** Both legs of a transfer: two different accounts, same date, same currency, amounts cancel. */
export function validateTransferPair(legs: readonly Transaction[], accounts: readonly Account[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (legs.length !== 2) return [{ field: 'transfer', message: tr('A transfer must have exactly two sides.', 'Una transferencia debe tener exactamente dos lados.') }];
  const [a, b] = legs as [Transaction, Transaction];
  if (a.transferGroupId !== b.transferGroupId || !a.transferGroupId) issues.push({ field: 'transfer', message: tr('Transfer sides are not linked.', 'Los lados de la transferencia no están vinculados.') });
  if (a.accountId === b.accountId) issues.push({ field: 'transfer', message: tr('Choose two different accounts.', 'Elige dos cuentas distintas.') });
  if (a.amountCents + b.amountCents !== 0 || a.amountCents === 0) issues.push({ field: 'amount', message: tr('Transfer sides must cancel out exactly.', 'Los lados de la transferencia deben compensarse exactamente.') });
  if (a.date !== b.date) issues.push({ field: 'date', message: tr('Both sides of a transfer must have the same date.', 'Ambos lados de una transferencia deben tener la misma fecha.') });
  if (a.kind !== 'transfer' || b.kind !== 'transfer') issues.push({ field: 'kind', message: tr('Both sides must be transfers.', 'Ambos lados deben ser transferencias.') });
  const ca = accounts.find((x) => x.id === a.accountId)?.currency;
  const cb = accounts.find((x) => x.id === b.accountId)?.currency;
  if (ca && cb && ca !== cb) issues.push({ field: 'transfer', message: tr('Transfers between currencies are not supported yet.', 'Todavía no se admiten transferencias entre monedas.') });
  return issues;
}

/** Workspace-level integrity: every transfer group has exactly two legs. */
export function findOrphanTransferLegs(transactions: readonly Transaction[]): string[] {
  const groups = new Map<string, number>();
  for (const t of transactions) if (t.transferGroupId) groups.set(t.transferGroupId, (groups.get(t.transferGroupId) ?? 0) + 1);
  return [...groups].filter(([, n]) => n !== 2).map(([g]) => g);
}

export function assertSameCurrency(accounts: readonly Account[], baseCurrency: string): void {
  const bad = accounts.filter((a) => !a.archived && a.currency !== baseCurrency);
  if (bad.length) throw new Error(tr(`Cannot combine currencies: ${bad.map((a) => a.currency).join(', ')} ≠ ${baseCurrency}`, `No se pueden combinar monedas: ${bad.map((a) => a.currency).join(', ')} ≠ ${baseCurrency}`));
}
