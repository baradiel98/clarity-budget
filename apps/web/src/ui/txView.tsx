import type { CSSProperties } from 'react';
import { transferSettlement } from '@clarity/data';
import { balanceAsOfDate, historyStatus, inOpeningBalance } from '@clarity/engine';
import { BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, formatShortDate, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, tr, type Account, type Category, type Transaction, type WorkspaceData } from '@clarity/shared';

/** How a transaction is named and marked, the same in the list and on its own page (features/TransactionPage). */
export interface TxLook {
  data: WorkspaceData;
  today: string;
  accounts: ReadonlyMap<string, Account>;
  categories: ReadonlyMap<string, Category>;
  colors: ReadonlyMap<string, string>;
}

export function describeTx({ data, accounts, categories }: TxLook, t: Transaction) {
  const cat = t.categoryId ? categories.get(t.categoryId) : undefined;
  const acct = accounts.get(t.accountId);
  const other = t.transferGroupId ? data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id) : undefined;
  const icon = t.kind === 'transfer' ? 'transfer' : t.kind === 'adjustment' ? 'adjustment' : cat?.icon;
  const name = t.kind === 'transfer' ? `${t.amountCents < 0 ? tr('To', 'A') : tr('From', 'De')} ${other ? accounts.get(other.accountId)?.name ?? '' : ''}` : t.merchant || (t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción'));
  const catName = t.splits?.length ? t.splits.map((x) => categories.get(x.categoryId)?.name).join(', ') : t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : t.kind === 'adjustment' ? tr('Adjustment', 'Ajuste') : cat?.name ?? tr('Uncategorized', 'Sin categoría');
  const inflow = t.amountCents > 0 && t.kind !== 'transfer';
  return { cat, acct, other, icon, name, catName, inflow };
}

/** Phase 10J: the category's colour fills the icon's circle (income is green; transfers and splits stay neutral). */
export function txColor({ colors }: TxLook, t: Transaction, inflow: boolean): CSSProperties | undefined {
  const c = !inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined;
  return c ? ({ '--cc': c } as CSSProperties) : undefined;
}

/** Phase 4A.5.8 (D7): kept for history but not added to the balance again, with the reason. */
export function txHistoryOnly({ data, accounts }: TxLook, t: Transaction): { badge: string; reason: string; before?: true } | null {
  const acc = accounts.get(t.accountId);
  const h = acc ? historyStatus(acc, t, balanceAsOfDate(acc, data.transactions)) : null;
  if (!h) return null;
  const on = formatShortDate(h.asOf);
  return h.kind === 'included' ? { badge: `${HISTORY_ONLY_BADGE} · ${on}`, reason: HISTORY_ONLY_REASON(on) } : { badge: BEFORE_OPENING_BADGE, reason: BEFORE_OPENING_REASON(on), before: true };
}

/** Which of these are from before their account was added. */
export const beforeAdded = (accounts: Map<string, Account>, rows: Transaction[]) => rows.filter((t) => { const a = accounts.get(t.accountId); return !!a && inOpeningBalance(a, t); });

/** What "Matched to statement" means for this one. */
export const matchedText = (t: Transaction): string | null => (t.statementMatch ? tr(`Matched to the statement row “${t.statementMatch.rawDescription}” on ${formatShortDate(t.statementMatch.date)}; posted then. No second transaction was added.`, `Coincide con la fila “${t.statementMatch.rawDescription}” del estado de cuenta del ${formatShortDate(t.statementMatch.date)}; se procesó entonces. No se agregó un segundo movimiento.`) : null);

export function TxBadges({ look, t, told }: { look: TxLook; t: Transaction; /** one line above the list already says which are from before the account was added */ told?: boolean }) {
  const hist = txHistoryOnly(look, t);
  // Phase 4A.5.14: a transfer leg says where the transfer is in its settlement; one side posting is never "posted" for both
  const settlement = transferSettlement(t, look.data.transactions, look.data.accounts);
  return (
    <>
      {hist && !(told && hist.before) && <span className="badge" title={hist.reason} aria-label={hist.reason} data-testid="history-only">{hist.badge}</span>}
      {settlement ? <span className="badge warn wrap" data-testid="transfer-settlement">{settlement}</span> : t.status === 'pending' && <span className="badge warn">{tr('Pending', 'Pendiente')}</span>}
      {t.kind === 'refund' && <span className="badge pos">{tr('Refund', 'Reembolso')}</span>}
      {t.kind === 'adjustment' && <span className="badge" title={t.adjustmentReason}>{tr('Adjustment', 'Ajuste')}</span>}
      {t.splits?.length ? <span className="badge">{tr('Split', 'Dividido')}</span> : null}
      {t.provenance.source === 'import' && <span className="badge hide-mobile" title={t.provenance.rawDescription}>{tr('Imported', 'Importado')}</span>}
      {t.statementMatch && <span className="badge" data-testid="statement-match" title={matchedText(t)!}>{tr('Matched to statement', 'Coincide con el estado de cuenta')}</span>}
      {t.date > look.today && <span className="badge accent">{tr('Planned', 'Planeado')}</span>}
    </>
  );
}
