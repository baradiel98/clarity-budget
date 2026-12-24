import type { ReactNode } from 'react';
import { transferSettlement } from '@clarity/data';
import { balanceAsOfDate, historyStatus } from '@clarity/engine';
import { BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, formatShortDate, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, tr, type Account, type Category, type Transaction, type WorkspaceData } from '@clarity/shared';
import { Badge } from './Card';

/** Phase 51 (the web's ui/txView.tsx): how a transaction is named and marked, the same in the list and on its own page. */
export interface TxLook { data: WorkspaceData; today: string; accounts: ReadonlyMap<string, Account>; categories: ReadonlyMap<string, Category> }

export function describeTx({ data, accounts, categories }: TxLook, t: Transaction) {
  const cat = t.categoryId ? categories.get(t.categoryId) : undefined, acct = accounts.get(t.accountId);
  const other = t.transferGroupId ? data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id) : undefined;
  const icon = t.splits?.length ? 'tag' : t.kind === 'transfer' ? 'transfer' : t.kind === 'adjustment' ? 'adjustment' : cat?.icon ?? 'tag';
  const name = t.kind === 'transfer' ? `${t.amountCents < 0 ? tr('To', 'A') : tr('From', 'De')} ${other ? accounts.get(other.accountId)?.name ?? '' : ''}` : t.merchant || (t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción'));
  const catName = t.splits?.length ? t.splits.map((x) => categories.get(x.categoryId)?.name).join(', ') : t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : t.kind === 'adjustment' ? tr('Adjustment', 'Ajuste') : cat?.name ?? tr('Uncategorized', 'Sin categoría');
  return { cat, acct, other, icon, name, catName, inflow: t.amountCents > 0 && t.kind !== 'transfer' };
}

/** The category whose colour it wears; income is green, and a transfer or a split has none. */
export const txColorId = (t: Transaction) => (t.splits?.length || t.kind === 'transfer' ? null : t.categoryId ?? null);

/** Phase 4A.5.8 (D7): kept for history but not added to the balance again, with the reason. */
export function txHistoryOnly({ data, accounts }: TxLook, t: Transaction): { badge: string; reason: string } | null {
  const acc = accounts.get(t.accountId), h = acc ? historyStatus(acc, t, balanceAsOfDate(acc, data.transactions)) : null;
  if (!h) return null;
  const on = formatShortDate(h.asOf);
  return h.kind === 'included' ? { badge: `${HISTORY_ONLY_BADGE} · ${on}`, reason: HISTORY_ONLY_REASON(on) } : { badge: BEFORE_OPENING_BADGE, reason: BEFORE_OPENING_REASON(on) };
}

/** `full`: on its own page, where there is room to say everything. */
export function TxBadges({ look, t, full }: { look: TxLook; t: Transaction; full?: boolean }): ReactNode {
  const hist = txHistoryOnly(look, t);
  // Phase 4A.5.14: where a transfer leg is in its settlement ("Sent · awaiting deposit"), never "posted" for both sides
  const settle = transferSettlement(t, look.data.transactions, look.data.accounts);
  return (
    <>
      {hist && <Badge label={hist.badge} />}
      {settle ? <Badge label={settle} tone="warn" /> : t.status === 'pending' && <Badge label={tr('Pending', 'Pendiente')} tone="warn" />}
      {full && t.kind === 'refund' && <Badge label={tr('Refund', 'Reembolso')} tone="pos" />}
      {full && t.kind === 'adjustment' && <Badge label={tr('Adjustment', 'Ajuste')} />}
      {full && !!t.splits?.length && <Badge label={tr('Split', 'Dividido')} />}
      {full && t.provenance.source === 'import' && <Badge label={tr('Imported', 'Importado')} />}
      {t.statementMatch && <Badge label={tr('Matched to statement', 'Coincide con el estado de cuenta')} />}
      {t.date > look.today && <Badge label={tr('Planned', 'Planeado')} tone="accent" />}
    </>
  );
}
