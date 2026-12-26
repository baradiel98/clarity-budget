import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { AlertTriangle, ChevronDown, NotebookPen, Pencil, Split, Trash2 } from 'lucide-react';
import { budgetRowPct, buildBudgetView, deleteTransaction, linkedOccurrenceState, merchantHistory } from '@clarity/data';
import { formatCents, formatMonthYear, formatShortDate, formatWeekdayDate, LINK_INVALID, LINK_ITEM_MISSING, LINK_OCCURRENCE_MISSING, LINKED_TO_OCCURRENCE, monthNameLong, tr, type ISODate, type Transaction } from '@clarity/shared';
import { useUndo } from '../state/changes';
import { useData, useRun, useSession } from '../state/session';
import { categoryColors } from '../ui/categoryColor';
import { Dialog } from '../ui/Dialog';
import { CategoryIcon } from '../ui/icons';
import { Liquid } from '../ui/Liquid';
import { MerchantHistory } from '../ui/MerchantHistory';
import { Money } from '../ui/Money';
import { useToast } from '../ui/Toast';
import { describeTx, matchedText, TxBadges, txColor, txHistoryOnly, type TxLook } from '../ui/txView';
import { Unfold } from '../ui/Unfold';

const LABEL = 'txp-name';

/** "October"; another year is named: "October 2025". */
function monthOf(month: string, today: ISODate): string {
  return month.slice(0, 4) === today.slice(0, 4) ? monthNameLong(Number(month.slice(5))) : formatMonthYear(`${month}-01`);
}

/**
 * Phase 47 (owner-approved): tapping a transaction opens this page, to read first: the amount, what is left in that budget
 * and what was spent there before. Edit is on it (the same form as before), with Split, Notes and Delete. It reads and
 * calculates nothing of its own: the budget is Budget's (`buildBudgetView`), the history is `merchantHistory`.
 */
export function TransactionPage({ id, from, still, onEdit, onClose }: { id: string; from?: HTMLElement | undefined; still: boolean; onEdit: (start?: 'split' | 'notes') => void; onClose: () => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const removed = useRef(false);
  const look = useMemo<TxLook>(() => ({ data, today, accounts: new Map(data.accounts.map((a) => [a.id, a])), categories: new Map(data.categories.map((c) => [c.id, c])), colors: categoryColors(data.categories) }), [data, today]);
  const t = data.transactions.find((x) => x.id === id);

  if (!t) {
    if (removed.current) return null; // deleted from here: it is closing
    return (
      <Dialog title={tr('Transaction', 'Movimiento')} onClose={onClose} nothingToLose from={from ?? null} footer={<button type="button" className="btn btn-primary" onClick={onClose}>{tr('Close', 'Cerrar')}</button>}>
        <p role="alert" data-testid="tx-gone">{tr('This transaction was deleted somewhere else.', 'Este movimiento se eliminó en otro lugar.')}</p>
      </Dialog>
    );
  }

  const { acct, other, icon, name, catName, inflow } = describeTx(look, t);
  const cur = acct?.currency ?? data.settings.baseCurrency;
  const amount = formatCents(t.amountCents, cur, { sign: 'always' });
  const date = `${formatWeekdayDate(t.date)}${t.date.slice(0, 4) === today.slice(0, 4) ? '' : tr(`, ${t.date.slice(0, 4)}`, ` de ${t.date.slice(0, 4)}`)}`;
  const plain = t.kind !== 'transfer' && t.kind !== 'adjustment';
  const hist = txHistoryOnly(look, t);
  const link = linkedOccurrenceState(data, t.id, today);
  const due = link && formatShortDate(link.ref.originalDate);
  const raw = t.provenance.source === 'import' ? t.provenance.rawDescription?.trim() : undefined;

  const remove = async () => {
    setBusy(true);
    removed.current = true;
    const r = await run((ctx) => deleteTransaction(ctx, t.id), { undoLabel: tr('Deleted transaction', 'Movimiento eliminado') });
    if (r.ok) {
      toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      onClose();
    } else { removed.current = false; setBusy(false); setError(r.errors.map((x) => x.message).join(' ')); } // e.g. a card payment with returns
  };

  return (
    <Dialog
      variant="page" className="txp" title={name} labelId={LABEL} from={from ?? null} still={still} onClose={onClose} nothingToLose
      style={inflow ? ({ '--cc': 'var(--c-positive)' } as CSSProperties) : txColor(look, t, inflow)}
      footer={
        <div className="txp-acts">
          {t.kind !== 'adjustment' && <button type="button" className="on" onClick={() => onEdit()}><Pencil size={18} aria-hidden /> {tr('Edit', 'Editar')}</button>}
          {plain && <button type="button" onClick={() => onEdit('split')}><Split size={20} aria-hidden /><span>{tr('Split', 'Dividir')}</span></button>}
          {plain && <button type="button" onClick={() => onEdit('notes')}><NotebookPen size={20} aria-hidden /><span>{tr('Notes', 'Notas')}</span></button>}
          <button type="button" onClick={() => void remove()} disabled={busy}><Trash2 size={20} aria-hidden /><span>{tr('Delete', 'Eliminar')}</span></button>
        </div>
      }
    >
      <header className="txp-head">
        <span className="txp-icon" aria-hidden><CategoryIcon name={icon} size={34} /></span>
        <h2 id={LABEL}>{name}</h2>
        <p className={`txp-amt money ${inflow ? 'pos' : ''}`} style={{ '--len': amount.length } as CSSProperties} data-testid="tx-amount">{amount}</p>
        <p className="txp-date">{date}</p>
        <div className="txp-badges"><TxBadges look={look} t={t} /></div>
      </header>

      <div className="txp-pane">
        <dl>
          {plain && !t.splits?.length && <div><dt>{tr('Category', 'Categoría')}</dt><dd>{catName}</dd></div>}
          {t.splits?.map((s, i) => <div key={i}><dt>{look.categories.get(s.categoryId)?.name}</dt><dd className="num"><Money cents={s.amountCents} currency={cur} sign="always" /></dd></div>)}
          {t.kind === 'transfer' && other
            ? <><div><dt>{tr('From account', 'Desde la cuenta')}</dt><dd>{(t.amountCents < 0 ? acct : look.accounts.get(other.accountId))?.name}</dd></div><div><dt>{tr('To account', 'A la cuenta')}</dt><dd>{(t.amountCents < 0 ? look.accounts.get(other.accountId) : acct)?.name}</dd></div></>
            : <div><dt>{tr('Account', 'Cuenta')}</dt><dd>{acct?.name}</dd></div>}
          {t.adjustmentReason && <div><dt>{tr('Reason', 'Motivo')}</dt><dd>{t.adjustmentReason}</dd></div>}
          {raw && raw.toLowerCase() !== t.merchant.trim().toLowerCase() && <div><dt>{tr('On the statement', 'En el estado de cuenta')}</dt><dd>{raw}</dd></div>}
        </dl>
        <Before t={t} today={today} />
      </div>

      <Budgets t={t} currency={cur} />

      {t.notes && <div className="txp-pane txp-text" data-testid="tx-notes"><h3>{tr('Notes', 'Notas')}</h3><p>{t.notes}</p></div>}
      {(link || hist || matchedText(t) || t.date > today || t.kind === 'adjustment') && (
        <div className="txp-more">
          {link && <p data-testid="tx-link">{link.state === 'ok' ? LINKED_TO_OCCURRENCE(link.name ?? '', due!) : link.state === 'item_missing' ? LINK_ITEM_MISSING : link.state === 'occurrence_missing' ? LINK_OCCURRENCE_MISSING(link.name ?? '', due!) : LINK_INVALID(link.name ?? '', due!)}</p>}
          {hist && <p>{hist.reason}</p>}
          {matchedText(t) && <p data-testid="tx-matched">{matchedText(t)}</p>}
          {t.date > today && <p data-testid="tx-ahead">{tr(`Dated in the future: it counts toward your balance on ${formatShortDate(t.date)}.`, `Con fecha futura: contará en tu saldo el ${formatShortDate(t.date)}.`)}</p>}
          {t.kind === 'adjustment' && <p>{tr('Balance adjustments can’t be edited. Delete it, or use Update balance again in Settings.', 'Los ajustes de saldo no se pueden editar. Elimínalo o vuelve a usar Actualizar saldo en Ajustes.')}</p>}
        </div>
      )}
      {error && <p className="error-text txp-error" role="alert" data-testid="tx-error">{error}</p>}
    </Dialog>
  );
}

/** "Here in October −$144.15", opening the history by month. Left out when this is the only one recorded. */
function Before({ t, today }: { t: Transaction; today: ISODate }) {
  const data = useData();
  const [open, setOpen] = useState(false);
  const h = useMemo(() => merchantHistory(data, t.id, today), [data, t.id, today]);
  const own = t.date.slice(0, 7);
  const at = h?.months.find((x) => x.month === own);
  // alone in its month, that month's total is this amount again: the last month before it says more
  const m = at && at.rows.length > 1 ? at : h?.months.find((x) => x.month < own) ?? h?.months.find((x) => x.month !== own);
  if (!h || !m) return null;
  const when = monthOf(m.month, today);
  return (
    <div className="txp-before">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} data-testid="tx-before">
        <span>{t.kind === 'income' ? tr(`Received in ${when}`, `Recibido en ${when}`) : tr(`Here in ${when}`, `Aquí en ${when}`)}</span>
        <b className="num"><Money cents={m.totalCents} currency={h.currency} sign="always" /></b><ChevronDown size={18} aria-hidden />
      </button>
      <Unfold open={open}>{() => <MerchantHistory data={data} txId={t.id} today={today} />}</Unfold>
    </div>
  );
}

/** What is left in the budget of its category (of each, when it is split), as on Budget and in the same colour. */
function Budgets({ t, currency }: { t: Transaction; currency: string }) {
  const data = useData();
  const { today } = useSession();
  const month = t.date.slice(0, 7);
  const view = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  if ((t.kind !== 'expense' && t.kind !== 'refund') || currency !== data.settings.baseCurrency) return null; // budgets are in the base currency
  const rows = view.groups.flatMap(([, r]) => r).filter((r) => r.budgetCents !== null);
  const mine = new Set(t.splits?.length ? t.splits.map((s) => s.categoryId) : [t.categoryId]);
  const when = month === today.slice(0, 7) ? tr('this month', 'este mes') : tr(`in ${monthOf(month, today)}`, `en ${monthOf(month, today)}`);
  return rows.map((r, i) => mine.has(r.categoryId) && (
    <div key={r.categoryId} className={`txp-pane txp-budget ${r.over ? 'over' : ''}`} data-testid="tx-budget" style={{ '--lq': r.over ? 'var(--liquid-over)' : `var(--liquid-${i % 5})`, '--fill': `${budgetRowPct(r)}%`, '--k': 2 } as CSSProperties}>
      <Liquid pct={budgetRowPct(r)} />
      <p>{r.over
        ? <><AlertTriangle size={18} aria-hidden /> <small>{tr('Over by', 'Excedido por')}</small> <b className="num">{formatCents(-(r.remainingCents ?? 0), currency)}</b> <small>{tr(`in ${r.name}`, `en ${r.name}`)}</small></>
        : <><b className="num">{formatCents(r.remainingCents ?? 0, currency)}</b> <small>{tr(`left for ${r.name}`, `restantes para ${r.name}`)}</small></>}</p>
      <p className="txp-of num">{tr(`of ${formatCents(r.budgetCents!, currency)} ${when}`, `de ${formatCents(r.budgetCents!, currency)} ${when}`)}</p>
    </div>
  ));
}
