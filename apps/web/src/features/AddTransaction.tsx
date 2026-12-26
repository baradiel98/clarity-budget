import { AlertTriangle, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { beforeSeen, settle, type Settled } from '../lib/clickThrough';
import { NameCount } from '../ui/NameCount';
import { addTransaction, deleteTransaction, editedRows, FORM_CHANGED, txFormValues, type TxFormValues, occurrenceSuggestionFor, linkCandidateLabel, linkCandidatesForOccurrence, linkedOccurrenceState, linkTransactionToOccurrence, markPostedBeforeOpening, unlinkTransactionFromOccurrence, matchOptionView, recordPaymentReturn, returnOptionsForEntry, updateTransaction, type TxInput } from '@clarity/data';
import { balanceAsOfDate, buildMerchantMemory, inclusionProblem, findPossibleDuplicates, merchantKey, OVERDUE_LINK_WINDOW_DAYS } from '@clarity/engine';
import { amountProblem, merchantProblem, shortName, WHATIF_REAL_TX, ALREADY_INCLUDED_HINT, LINK_INVALID, LINK_ITEM_MISSING, LINK_OCCURRENCE_MISSING, LINKED_TO_OCCURRENCE, MARK_PAID_NO_OLDER, MARK_PAID_NOT_LISTED, MARK_PAID_OLDER_HINT, MARK_PAID_SHOW_OLDER, MARK_PAID_CHOOSE, MARK_PAID_EARLY, MARK_PAID_SAVE_EARLY, MARK_PAID_USE_DUE, MARK_PAID_EXISTING_TITLE, MARK_PAID_LINK_NOTE, MARK_PAID_NEW, MARK_PAID_SCHEDULED, OCCURRENCE_WEAK_HINT, ALREADY_INCLUDED_LABEL, OPENING_POSTED_HINT, OPENING_POSTED_LABEL, RETURN_ASK_LINK, RETURN_CHECK_TITLE, RETURN_DECIDE_HINT, RETURN_NEEDS_DECISION, RETURN_SEPARATE_LABEL, addDays, centsToDecimalString, formatCents, formatShortDate, legsPendingOf, parseAmountInput, TERMS, transferChoiceOf, TRANSFER_STATUS_HINT, TRANSFER_STATUS_LABEL, transferStatusOptions, type Transaction, type TransferSettlementChoice, tr } from '@clarity/shared';
import { useSave, useUndo } from '../state/changes';
import { useFormSync } from '../state/formSync';
import { useFieldErrors } from '../lib/fieldErrors';
import { useData, useRun, useSession } from '../state/session';
import type { AddPrefill } from '../state/ui';
import { AmountInput } from '../ui/AmountInput';
import { Dialog, Shown } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { FormChanges } from '../ui/FormChanges';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../ui/Toast';
import { Spinner } from '../ui/Spinner';
import { MerchantHistory } from '../ui/MerchantHistory';
import { Unfold } from '../ui/Unfold';

type Kind = TxInput['kind'];
export const KINDS = (): { value: Kind; label: string }[] => [
  { value: 'expense', label: tr('Expense', 'Gasto') },
  { value: 'income', label: tr('Income', 'Ingreso') },
  { value: 'transfer', label: tr('Transfer', 'Transferencia') },
  { value: 'refund', label: tr('Refund', 'Reembolso') },
];

export function CategorySelect({ id, value, onChange, kind, allowNone = true, label }: { id?: string; /** Its name when no <label> points at it. */ label?: string; value: string | null; onChange: (v: string | null) => void; kind: 'expense' | 'income'; allowNone?: boolean }) {
  const data = useData();
  const groups = useMemo(() => {
    const m = new Map<string, typeof data.categories>();
    for (const c of data.categories) {
      if (c.archived && c.id !== value) continue;
      if (c.kind !== kind && c.id !== value) continue;
      m.set(c.group, [...(m.get(c.group) ?? []), c]);
    }
    return [...m];
  }, [data.categories, kind, value]);
  return (
    <select id={id} aria-label={label} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">{tr('Uncategorized', 'Sin categoría')}</option>}
      {groups.map(([g, cs]) => (
        <optgroup key={g} label={g}>
          {cs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export function AccountSelect({ id, value, onChange, exclude }: { id?: string; value: string; onChange: (v: string) => void; exclude?: string }) {
  const data = useData();
  return (
    <select id={id} className="select" value={value} onChange={(e) => onChange(e.target.value)}>
      {/* Phase 8D: no account chosen yet (e.g. payments from two accounts): say so instead of showing the first one */}
      {value === '' && <option value="" disabled>{tr('Choose…', 'Elegir…')}</option>}
      {data.accounts.filter((a) => (!a.archived || a.id === value) && a.id !== exclude).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
}

function initialFrom(prefill: AddPrefill | undefined, existing: Transaction[] | null, defaults: { accountId: string; today: string }, recurring: ReturnType<typeof useData>['recurring']): TxFormValues {
  if (existing?.length) return txFormValues(existing);
  const item = prefill?.occurrenceRef ? recurring.find((r) => r.id === prefill.occurrenceRef!.recurringId) : undefined;
  const kind: Kind = prefill?.kind ?? (item ? (item.kind === 'income' ? 'income' : item.kind === 'transfer' || item.kind === 'savings' ? 'transfer' : 'expense') : 'expense');
  return {
    kind,
    amount: prefill?.amountCents ? centsToDecimalString(prefill.amountCents) : '',
    merchant: prefill?.merchant ?? item?.name ?? '',
    categoryId: prefill?.categoryId ?? item?.categoryId ?? null,
    accountId: prefill?.accountId ?? item?.accountId ?? defaults.accountId,
    toAccountId: prefill?.toAccountId ?? item?.toAccountId ?? '',
    date: prefill?.date ?? defaults.today,
    notes: prefill?.notes ?? '',
    pending: false,
    toPending: false,
    // Phase 4A.5.8 (D6): null = not chosen yet, so the default rule applies (ticked when dated before the confirmed date)
    included: null as boolean | null,
    toIncluded: null as boolean | null,
    splits: [] as { categoryId: string; amount: string }[],
  };
}

export function AddTransactionDialog({ prefill, onClose, onBack = onClose, fromWhatIf }: { prefill?: AddPrefill; onClose: () => void; /** Phase 47: leaving without saving, when that is not simply closing. */ onBack?: () => void; fromWhatIf?: boolean }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const existing = prefill?.editId
    ? editedRows(data, prefill.editId)
    : null;
  const defaultAccount = data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable && !a.archived)?.id ?? data.accounts[0]?.id ?? '';
  const init = useMemo(() => initialFrom(prefill, existing, { accountId: defaultAccount, today }, data.recurring), []);
  const [kind, setKind] = useState<Kind>(init.kind);
  const [amount, setAmount] = useState(init.amount);
  const [merchant, setMerchant] = useState(init.merchant);
  const [categoryId, setCategoryId] = useState<string | null>(init.categoryId);
  const [categoryTouched, setCategoryTouched] = useState(!!init.categoryId);
  const [accountId, setAccountId] = useState(init.accountId);
  const [toAccountId, setToAccountId] = useState(init.toAccountId);
  const [date, setDate] = useState(init.date);
  const [notes, setNotes] = useState(init.notes);
  const [pending, setPending] = useState(init.pending);
  // Phase 4A.5.14: for a transfer, `pending` is the sending leg and `toPending` the receiving leg (shown as one visible
  // "Status" choice); switching the type carries the state over visibly, never as a hidden setting
  const [toPending, setToPending] = useState(init.toPending);
  // Phase 47: Split on the transaction's page is the first "Add part" already done
  const start = prefill?.start;
  const [splits, setSplits] = useState(start === 'split' && !init.splits.length ? [{ categoryId: init.categoryId ?? '', amount: init.amount }, { categoryId: '', amount: '' }] : init.splits);
  const [more, setMore] = useState(init.splits.length > 0 || !!init.notes || init.pending || !!start);
  const moreRef = useRef<HTMLDivElement>(null);
  const toStart = () => {
    const el = start === 'notes' ? moreRef.current?.querySelector('textarea') : [...(moreRef.current?.querySelectorAll('select') ?? [])].find((x, i, all) => !x.value || i === all.length - 1);
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'center' });
  };
  const asked = useRef<Settled>({ at: Infinity }); // since when the question about a duplicate can be read
  const [dupConfirmed, setDupConfirmed] = useState(false);
  // Phase 4A.9: null = not chosen → ticked only for a strong suggestion (evidence beyond amount and date)
  const [linkOccChoice, setLinkOcc] = useState<boolean | null>(null);
  const [included, setIncluded] = useState<boolean | null>(init.included);
  const [toIncluded, setToIncluded] = useState<boolean | null>(init.toIncluded);
  const [showSuggest, setShowSuggest] = useState(false);
  const [busy, setBusy] = useState(false);

  const isEdit = !!existing;
  // Phase 13A: another tab may change (or delete) this transaction while it is open here
  const editId = prefill?.editId;
  const sync = useFormSync<TxFormValues>(editId ? (d) => { const rows = editedRows(d, editId); return rows && txFormValues(rows); } : null,
    { kind, amount, merchant, categoryId, accountId, toAccountId, date, notes, pending, toPending, included, toIncluded, splits },
    (p) => {
      if (p.kind !== undefined) setKind(p.kind);
      if (p.amount !== undefined) setAmount(p.amount);
      if (p.merchant !== undefined) setMerchant(p.merchant);
      if (p.categoryId !== undefined) setCategoryId(p.categoryId);
      if (p.accountId !== undefined) setAccountId(p.accountId);
      if (p.toAccountId !== undefined) setToAccountId(p.toAccountId);
      if (p.date !== undefined) setDate(p.date);
      if (p.notes !== undefined) { setNotes(p.notes); if (p.notes) setMore(true); }
      if (p.pending !== undefined) { setPending(p.pending); if (p.pending) setMore(true); }
      if (p.toPending !== undefined) setToPending(p.toPending);
      if (p.included !== undefined) setIncluded(p.included);
      if (p.toIncluded !== undefined) setToIncluded(p.toIncluded);
      if (p.splits !== undefined) { setSplits(p.splits); if (p.splits.length) setMore(true); }
    });
  const removedHere = useRef(false); // deleted or replaced by this form itself
  // Phase 4A.5.14 (D7): switching the type never keeps a hidden pending setting. To a transfer: a pending item becomes
  // "Not posted by either bank yet", shown in the transfer's Status choice. From a transfer: if either side was
  // pending, the item is pending and the Pending checkbox is shown (the notes/pending section opens).
  const changeKind = (k: Kind) => {
    if (k === kind) return;
    if (k === 'transfer') setToPending(pending);
    else if (kind === 'transfer') { const p = pending || toPending; setPending(p); if (p) setMore(true); }
    setKind(k);
  };
  // Phase 4A.5.8: a reconciliation record; the data layer refuses edits too
  const isAdjustment = !!existing?.some((t) => t.kind === 'adjustment');
  // Phase 4A.5.6/4A.5.8: a posted transaction dated from the opening date through the account's confirmed balance date
  // may already be in that balance. Never offered for pending or future-dated items; for a transfer, each account is
  // decided against its own balance date. Default (D6): ticked when dated before that date; unticked on the date itself.
  const status = pending ? 'pending' : 'confirmed';
  const inclusion = (acctId: string, chosen: boolean | null, legStatus: 'pending' | 'confirmed' = status) => {
    const a = data.accounts.find((x) => x.id === acctId);
    if (!a) return null;
    if (inclusionProblem(a, data.transactions, date, legStatus, today)) return null;
    const bd = balanceAsOfDate(a, data.transactions);
    return { account: a, date: bd, checked: chosen ?? date < bd }; // default: ticked only when dated before the confirmed date
  };
  const fromInc = inclusion(accountId, included);
  const toInc = kind === 'transfer' && toAccountId ? inclusion(toAccountId, toIncluded, toPending ? 'pending' : 'confirmed') : null;
  const cents = parseAmountInput(amount, cur);
  const memory = useMemo(() => buildMerchantMemory(data.transactions, merchantKey), [data.transactions]);
  const merchants = useMemo(() => {
    const count = new Map<string, number>();
    for (const t of data.transactions) if (t.merchant && t.kind !== 'transfer' && t.kind !== 'adjustment') count.set(t.merchant, (count.get(t.merchant) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([m]) => m);
  }, [data.transactions]);
  const matches = merchant.trim() ? merchants.filter((m) => m.toLowerCase().includes(merchant.trim().toLowerCase()) && m !== merchant).slice(0, 6) : [];

  const applyMerchant = (m: string) => {
    setMerchant(m);
    const mem = memory.get(merchantKey(m));
    if (mem && !categoryTouched) setCategoryId(mem.categoryId);
    if (mem && !isEdit && kind !== 'transfer' && data.accounts.some((a) => a.id === mem.accountId && !a.archived)) setAccountId(mem.accountId);
  };

  const signed = cents === null ? null : kind === 'expense' ? -cents : kind === 'transfer' ? -cents : cents;
  const duplicates = !isEdit && signed !== null && kind !== 'transfer' ? findPossibleDuplicates({ accountId, date, amountCents: signed, merchant }, data.transactions) : [];
  const occurrenceSuggestion = useMemo(() => {
    if (prefill?.occurrenceRef || isEdit || signed === null || kind === 'refund') return null;
    // Phase 9A: the shared rule (also used by Capture)
    return occurrenceSuggestionFor(data, today, { kind, accountId, date, amountCents: Math.abs(signed), merchant, toAccountId: kind === 'transfer' ? toAccountId || null : null });
  }, [prefill, isEdit, signed, kind, data, date, accountId, merchant, today, toAccountId]);
  const linkOcc = linkOccChoice ?? !!occurrenceSuggestion?.strong;
  // Phase 4A.10: Mark paid: an existing transaction may already be this payment (nothing is chosen for the user)
  // Phase 4A.11: an overdue occurrence can also list late payments, only when the user asks
  const [showOlder, setShowOlder] = useState(false);
  const markPaid = useMemo(() => (prefill?.occurrenceRef && !isEdit ? linkCandidatesForOccurrence(data, prefill.occurrenceRef, today, { older: showOlder }) : null), [prefill, isEdit, data, today, showOlder]);
  const overdue = markPaid?.occurrence?.status === 'overdue';
  const [payChoice, setPayChoice] = useState<string | null>(null); // an existing transaction id, 'new', or null (not chosen)
  const linkingTx = markPaid?.candidates.find((c) => c.tx.id === payChoice)?.tx ?? null;
  const needsPayChoice = !!markPaid?.candidates.length && payChoice === null;
  // Phase 62 (review M10): recorded as paid before the day it is due
  const paidEarly = !!markPaid?.occurrence && !linkingTx && !needsPayChoice && markPaid.occurrence.date > today && !!date && date < markPaid.occurrence.date;
  // Phase 4A.10: an existing link, shown in the Edit form with a way to undo it
  // Phase 4A.11: the link's state (its item or occurrence may be gone); Unlink is always offered
  const linkState = isEdit ? linkedOccurrenceState(data, existing![0]!.id, today) : null;
  const occurrence = occurrenceSuggestion?.occurrence ?? null;

  // Phase 4A.5.18: money coming in that could be a returned card payment needs an explicit decision (never automatic)
  const [returnChoice, setReturnChoice] = useState<string | null>(null); // a payment leg id, 'separate', or null
  const [askReturn, setAskReturn] = useState(false);
  const retEntry = { kind, accountId, amountCents: cents, date, merchant };
  const editingPlain = !isEdit || (existing!.length === 1 && !existing![0]!.transferGroupId);
  const suggestedReturns = editingPlain ? returnOptionsForEntry(data, retEntry) : [];
  const returnOptions = askReturn ? returnOptionsForEntry(data, retEntry, true) : suggestedReturns;
  const anyReturnPossible = editingPlain && !askReturn && suggestedReturns.length === 0 && returnOptionsForEntry(data, retEntry, true).length > 0;
  const chosenReturn = returnOptions.find((m) => m.txId === returnChoice) ?? null;
  const needsReturnDecision = suggestedReturns.length > 0 && returnChoice === null;
  const isPreOpeningPending = isEdit && existing!.length === 1 && existing![0]!.status === 'pending' && (data.accounts.find((a) => a.id === existing![0]!.accountId)?.openingDate ?? '') > existing![0]!.date;

  const splitTotal = splits.reduce((s, x) => s + (parseAmountInput(x.amount, cur) ?? 0), 0);
  // Phase 62 (review M6, M8): what is wrong now, field by field; Save shows it, and it goes once it is put right
  const wrong: Record<string, string | null> = {
    amount: amountProblem(amount, cur),
    merchant: kind === 'transfer' ? null : kind !== 'income' && !merchant.trim() ? tr('Add a merchant or description.', 'Agrega un comercio o una descripción.') : merchantProblem(merchant, existing?.[0]?.merchant),
    toAccountId: kind === 'transfer' && !toAccountId ? tr('Choose where the money goes.', 'Elige a dónde va el dinero.') : null,
    splits: splits.some((s) => !s.categoryId || (parseAmountInput(s.amount, cur) ?? 0) <= 0) ? tr('Each split part needs a category and an amount.', 'Cada parte necesita una categoría y un monto.')
      : splits.length > 0 && cents !== null && splitTotal !== cents ? tr(`Split parts add up to ${formatCents(splitTotal, cur)}, not ${formatCents(cents, cur)}.`, `Las partes suman ${formatCents(splitTotal, cur)}, no ${formatCents(cents, cur)}.`) : null,
  };
  const [errors, setErrors] = useFieldErrors(wrong, { amount, merchant, toAccountId, accountId, categoryId, date });

  const save = async () => {
    if (needsPayChoice) { setErrors({ paid: MARK_PAID_CHOOSE }); return; }
    if (linkingTx && prefill?.occurrenceRef) {
      setBusy(true);
      const r = await run((ctx) => linkTransactionToOccurrence(ctx, linkingTx.id, prefill.occurrenceRef!, { older: showOlder }), { undoLabel: tr(`Linked to ${prefill.occurrenceName ?? 'the scheduled payment'}`, `Vinculado a ${prefill.occurrenceName ?? 'el pago programado'}`) });
      setBusy(false);
      if (!r.ok) { setErrors({ paid: r.errors.map((x) => x.message).join(' ') }); return; }
      toast({ done: true, message: tr(`Linked “${linkingTx.merchant || linkingTx.kind}” to ${prefill.occurrenceName ?? 'the scheduled payment'}`, `Se vinculó “${linkingTx.merchant || linkingTx.kind}” a ${prefill.occurrenceName ?? 'el pago programado'}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      onClose();
      return;
    }
    const e = Object.fromEntries(Object.entries(wrong).filter((x): x is [string, string] => !!x[1]));
    setErrors(e);
    if (Object.keys(e).length) return;
    if (needsReturnDecision) { setErrors({ form: RETURN_NEEDS_DECISION }); return; }
    if (chosenReturn) {
      setBusy(true);
      removedHere.current = isEdit;
      const r = await sync.save((ctx) => recordPaymentReturn(ctx, { paymentLegId: chosenReturn.txId, accountId, amountCents: cents!, date, status: pending ? 'pending' : 'confirmed', merchant, ...(isEdit ? { replaceTxId: existing![0]!.id } : {}) }), { undoLabel: tr('Recorded returned payment', 'Se registró el pago devuelto') });
      setBusy(false);
      if (!r.ok) { removedHere.current = false; setErrors(Object.fromEntries(r.errors.map((x) => [x.field === 'form' ? 'form' : x.field, x.message]))); return; }
      toast({ done: true, message: tr(`Recorded a returned card payment of ${formatCents(cents!, cur)}`, `Se registró un pago de tarjeta devuelto de ${formatCents(cents!, cur)}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      onClose();
      return;
    }
    if (duplicates.length && !dupConfirmed) {
      setDupConfirmed(true);
      asked.current = settle();
      return;
    }
    if (duplicates.length && beforeSeen(asked.current)) return; // the same double-click: the question has not been read
    const input: TxInput = {
      kind,
      accountId,
      ...(kind === 'transfer' ? { toAccountId } : {}),
      date,
      amountCents: cents!,
      merchant,
      categoryId: kind === 'transfer' ? null : categoryId,
      notes,
      status: pending ? 'pending' : 'confirmed',
      ...(kind === 'transfer' ? { toStatus: toPending ? 'pending' : 'confirmed' } : {}),
      includedInBalance: !!fromInc?.checked,
      ...(kind === 'transfer' ? { toIncludedInBalance: !!toInc?.checked } : {}),
      ...(splits.length ? { splits: splits.map((s) => ({ categoryId: s.categoryId, amountCents: parseAmountInput(s.amount, cur)! })) } : {}),
      ...(prefill?.occurrenceRef ? { occurrenceRef: prefill.occurrenceRef } : occurrence && linkOcc ? { occurrenceRef: { recurringId: occurrence.recurringId, originalDate: occurrence.originalDate } } : {}),
      // Phase 4A.5.18: the user said it's separate income: the payments it could have been are kept on record
      ...(!isEdit && returnChoice === 'separate' && suggestedReturns.length ? { provenance: { source: 'manual' as const, separateFrom: suggestedReturns.map((m) => m.txId) } } : {}),
    };
    setBusy(true);
    const label = `${shortName(merchant) || (kind === 'transfer' ? tr('Transfer', 'Transferencia') : tr('Income', 'Ingreso'))} ${formatCents(signed!, cur, { sign: kind === 'transfer' ? 'never' : 'always' })}`;
    const r = await sync.save((ctx) => (isEdit ? updateTransaction(ctx, existing![0]!.id, input) : addTransaction(ctx, input)), { undoLabel: isEdit ? tr(`Edited ${label}`, `Se editó ${label}`) : tr(`Added ${label}`, `Se agregó ${label}`) });
    setBusy(false);
    if (!r.ok) {
      setErrors(Object.fromEntries(r.errors.map((x) => [x.field === 'form' ? 'form' : x.field, x.message])));
      return;
    }
    toast({ done: true, message: isEdit ? tr(`Saved ${label}`, `Se guardó ${label}`) : tr(`Added ${label}`, `Se agregó ${label}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    onClose();
  };

  const remove = async () => {
    if (!existing) return;
    removedHere.current = true;
    const r = await run((ctx) => deleteTransaction(ctx, existing[0]!.id), { undoLabel: tr('Deleted transaction', 'Movimiento eliminado') });
    if (r.ok) {
      toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      onClose();
    } else { removedHere.current = false; setErrors({ delete: r.errors.map((x) => x.message).join(' ') }); } // Phase 4A.7: e.g. a payment with returns
  };

  // Phase 13A: never an "add" form for a transaction that was deleted elsewhere: saving would bring it back
  if (editId && !existing && !removedHere.current) {
    return (
      <Dialog title={tr('Edit transaction', 'Editar movimiento')} onClose={onClose} nothingToLose footer={<button type="button" className="btn btn-primary" onClick={onClose}>{tr('Close', 'Cerrar')}</button>}>
        <p role="alert" data-testid="edit-gone">{FORM_CHANGED.gone}</p>
      </Dialog>
    );
  }

  if (data.accounts.filter((a) => !a.archived).length === 0) {
    return (
      <Dialog title={TERMS.addTransaction} onClose={onClose}>
        <p>{tr('Add an account first in Settings → Accounts.', 'Primero agrega una cuenta en Ajustes → Cuentas.')}</p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={isEdit ? tr('Edit transaction', 'Editar movimiento') : prefill?.occurrenceName ? tr(`Record ${prefill.occurrenceName}`, `Registrar ${prefill.occurrenceName}`) : TERMS.addTransaction}
      onClose={onBack}
      footer={
        <>
          {isEdit && (
            <button type="button" className="btn btn-ghost" onClick={() => void remove()} style={{ marginRight: 'auto' }}>
              <Trash2 size={15} /> {tr('Delete', 'Eliminar')}
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onBack}>{tr('Cancel', 'Cancelar')}</button>
          <button type="submit" form="tx-form" className="btn btn-primary" disabled={busy || isAdjustment} aria-busy={busy} data-testid="save-tx">
            {busy && <Spinner />}{linkingTx ? tr('Link transaction', 'Vincular movimiento') : duplicates.length && dupConfirmed ? tr('Save anyway', 'Guardar de todos modos') : paidEarly ? MARK_PAID_SAVE_EARLY() : tr('Save', 'Guardar')} <kbd aria-hidden="true" style={{ background: 'transparent', color: 'inherit', borderColor: 'currentColor', opacity: 0.9 }}>↵</kbd>
          </button>
        </>
      }
    >
      <form id="tx-form" onSubmit={(e) => { e.preventDefault(); void save(); }} className="stack">
        {fromWhatIf && <div className="callout warn" role="note" data-testid="add-real-note">{WHATIF_REAL_TX}</div>}
        {isAdjustment && <div className="callout warn" role="alert" data-testid="adjustment-locked">{tr('Balance adjustments can’t be edited: changing it here would turn it into an expense or income and could flip its sign. Delete it, or use Update balance again in Settings.', 'Los ajustes de saldo no se pueden editar: cambiarlo aquí lo convertiría en un gasto o un ingreso y podría invertir su signo. Elimínalo o vuelve a usar Actualizar saldo en Ajustes.')}</div>}
        {markPaid?.occurrence && (() => { const o = markPaid.occurrence; return (
          <div className="callout" data-testid="mark-paid">
            <div className="hint" data-testid="mark-paid-scheduled">{MARK_PAID_SCHEDULED(o.name, formatShortDate(o.date), o.amountCents ? formatCents(o.amountCents, cur) : tr('amount not set', 'monto sin definir'), data.accounts.find((a) => a.id === o.accountId)?.name ?? '')}</div>
            {paidEarly && <p data-testid="mark-paid-early" style={{ margin: '6px 0 0' }}>{MARK_PAID_EARLY(formatShortDate(o.date), formatShortDate(date), date === today)} <button type="button" className="btn-link" onClick={() => setDate(o.date)} data-testid="mark-paid-use-due">{MARK_PAID_USE_DUE(formatShortDate(o.date))}</button></p>}
            {overdue && showOlder && <div className="hint" data-testid="mark-paid-older-hint">{MARK_PAID_OLDER_HINT(OVERDUE_LINK_WINDOW_DAYS)}</div>}
            {overdue && showOlder && markPaid.candidates.length === 0 && <div className="hint" data-testid="mark-paid-no-older">{MARK_PAID_NO_OLDER(OVERDUE_LINK_WINDOW_DAYS)}</div>}
            {markPaid.candidates.length > 0 && (
              <div role="radiogroup" aria-label={MARK_PAID_EXISTING_TITLE} className="stack" style={{ gap: 4, marginTop: 6 }}>
                <strong style={{ fontSize: 'var(--fs-sm)' }}>{MARK_PAID_EXISTING_TITLE}</strong>
                {markPaid.candidates.map((c) => (
                  <label key={c.tx.id} className="check"><input type="radio" name="mark-paid" checked={payChoice === c.tx.id} onChange={() => { setPayChoice(c.tx.id); setErrors({}); }} /><span>{linkCandidateLabel(c, data, { showDays: showOlder })}</span></label>
                ))}
                <label className="check"><input type="radio" name="mark-paid" checked={payChoice === 'new'} onChange={() => { setPayChoice('new'); setErrors({}); }} /><span>{MARK_PAID_NEW}</span></label>
                {linkingTx && <div className="hint" data-testid="mark-paid-note">{MARK_PAID_LINK_NOTE}</div>}
                {errors.paid && <div className="error-text" role="alert" data-testid="mark-paid-error">{errors.paid}</div>}
              </div>
            )}
            {overdue && !showOlder && <button type="button" className="btn-link" onClick={() => { setShowOlder(true); setPayChoice(null); setErrors({}); }} data-testid="mark-paid-show-older">{MARK_PAID_SHOW_OLDER}</button>}
            {overdue && !linkingTx && <div className="hint" data-testid="mark-paid-not-listed">{MARK_PAID_NOT_LISTED(o.name)}</div>}
          </div>
        ); })()}
        {linkState && (() => {
          const name = linkState.name ?? tr('the scheduled payment', 'el pago programado');
          const due = formatShortDate(linkState.ref.originalDate);
          const text = linkState.state === 'ok' ? LINKED_TO_OCCURRENCE(name, due) : linkState.state === 'item_missing' ? LINK_ITEM_MISSING : linkState.state === 'occurrence_missing' ? LINK_OCCURRENCE_MISSING(name, due) : LINK_INVALID(name, due);
          return (
            <div className={`callout ${linkState.state === 'ok' ? '' : 'warn'}`} data-testid="linked-occurrence" data-state={linkState.state}>
              <span className="grow">{text}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { const r = await run((ctx) => unlinkTransactionFromOccurrence(ctx, existing![0]!.id), { undoLabel: tr(`Unlinked from ${name}`, `Se desvinculó de ${name}`) }); if (r.ok) { toast({ message: linkState.state === 'ok' ? tr(`Unlinked from ${name}; it counts as due again`, `Se desvinculó de ${name}; vuelve a contar como pendiente`) : tr('Link removed', 'Vínculo eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); onClose(); } else setErrors({ form: r.errors.map((x) => x.message).join(' ') }); }}>{tr('Unlink', 'Desvincular')}</button>
            </div>
          );
        })()}
        {!linkingTx && <>
        {!prefill?.occurrenceRef && !isEdit && <Segmented label={tr('Type', 'Tipo')} value={kind} options={KINDS()} onChange={(k) => { changeKind(k); if (!categoryTouched) setCategoryId(k === 'income' ? 'cat_paycheck' : null); }} block />}
        <Field label={tr('Amount', 'Monto')} error={errors.amount}>
          {(id) => <AmountInput id={id} value={amount} onChange={setAmount} currency={cur} large autoFocus={!start} aria-invalid={!!errors.amount} explained={!!errors.amount} data-testid="amount" />}
        </Field>
        <div className="form-grid">
          {kind !== 'transfer' && (
            <Field label={kind === 'income' ? tr('From (optional)', 'De (opcional)') : tr('Merchant', 'Comercio')} error={errors.merchant} className="full">
              {(id) => (
                <div className="name-field" style={{ position: 'relative' }}>
                  <input
                    id={id}
                    className="input"
                    value={merchant}
                    autoComplete="off"
                    onChange={(e) => { setMerchant(e.target.value); setShowSuggest(true); }}
                    onBlur={() => { setTimeout(() => setShowSuggest(false), 120); applyMerchant(merchant); }}
                    onKeyDown={(e) => { if (e.key === 'Tab' && showSuggest && matches[0]) applyMerchant(matches[0]); }}
                    placeholder={kind === 'income' ? tr('Employer or source', 'Empleador u origen') : tr('Where did you spend?', '¿Dónde gastaste?')}
                    data-testid="merchant"
                  />
                  <NameCount value={merchant} />
                  {showSuggest && matches.length > 0 && (
                    <div className="suggest" role="listbox">
                      {matches.map((m) => (
                        <button key={m} type="button" role="option" aria-selected={false} onMouseDown={(e) => { e.preventDefault(); applyMerchant(m); setShowSuggest(false); }}>
                          {m}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </Field>
          )}
          {kind !== 'transfer' && splits.length === 0 && !chosenReturn && (
            <Field label={tr('Category', 'Categoría')} hint={!categoryTouched && categoryId ? tr('Suggested from your history', 'Sugerida según tu historial') : undefined}>
              {(id) => <CategorySelect id={id} value={categoryId} onChange={(v) => { setCategoryId(v); setCategoryTouched(true); }} kind={kind === 'income' ? 'income' : 'expense'} />}
            </Field>
          )}
          <Field label={kind === 'transfer' ? tr('From account', 'Desde la cuenta') : tr('Account', 'Cuenta')}>{(id) => <AccountSelect id={id} value={accountId} onChange={setAccountId} />}</Field>
          {kind === 'transfer' && (
            <Field label={tr('To account', 'A la cuenta')} error={errors.toAccountId}>
              {(id) => (
                <select id={id} className="select" value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
                  <option value="">{tr('Choose…', 'Elegir…')}</option>
                  {data.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}{a.type === 'credit_card' ? tr(' (card payment)', ' (pago de tarjeta)') : ''}</option>)}
                </select>
              )}
            </Field>
          )}
          {/* Phase 10G: Today and Tomorrow in one tap; the third button is the date field itself (any date) */}
          <Field label={tr('Date', 'Fecha')}>{(id) => (
            <div className="date-chips">
              <button type="button" className={`dchip ${date === today ? 'on' : ''}`} aria-pressed={date === today} onClick={() => setDate(today)}>{tr('Today', 'Hoy')}</button>
              <button type="button" className={`dchip ${date === addDays(today, 1) ? 'on' : ''}`} aria-pressed={date === addDays(today, 1)} onClick={() => setDate(addDays(today, 1))}>{tr('Tomorrow', 'Mañana')}</button>
              <input id={id} className={`input dchip-date ${date !== today && date !== addDays(today, 1) ? 'on' : ''}`} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          )}</Field>
          {returnOptions.length > 0 && (
            <div className="callout full" role="radiogroup" aria-label={RETURN_CHECK_TITLE} data-testid="return-check">
              <strong>{RETURN_CHECK_TITLE}</strong>
              {returnOptions.map((m) => { const v = matchOptionView(m, cents ?? 0, data, cur); return (
                <label key={m.txId} className="check"><input type="radio" name="return-choice" checked={returnChoice === m.txId} onChange={() => { setReturnChoice(m.txId); setErrors({}); }} /><span>{v.label}</span></label>
              ); })}
              <label className="check"><input type="radio" name="return-choice" checked={returnChoice === 'separate'} onChange={() => { setReturnChoice('separate'); setErrors({}); }} /><span>{RETURN_SEPARATE_LABEL}</span></label>
              {chosenReturn ? <div className="hint" data-testid="return-note">{matchOptionView(chosenReturn, cents ?? 0, data, cur).note}</div> : <div className="hint">{RETURN_DECIDE_HINT}</div>}
            </div>
          )}
          {anyReturnPossible && <button type="button" className="btn-link full" onClick={() => setAskReturn(true)} data-testid="return-ask">{RETURN_ASK_LINK}</button>}
          {isPreOpeningPending && (() => { const a = data.accounts.find((x) => x.id === existing![0]!.accountId)!; return (
            <div className="callout full" data-testid="opening-posted">
              <div className="hint">{OPENING_POSTED_HINT(a.name, formatShortDate(a.openingDate))}</div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={async () => { const r = await saveNow((ctx) => markPostedBeforeOpening(ctx, existing![0]!.id), { undoLabel: tr('Marked as already in the opening balance', 'Marcado como ya incluido en el saldo inicial') }); if (r.ok) { toast({ message: tr(`Marked as already in ${a.name}'s opening balance`, `Marcado como ya incluido en el saldo inicial de ${a.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); onClose(); } }}>{OPENING_POSTED_LABEL(a.name)}</button>
            </div>
          ); })()}
          {kind === 'transfer' && (
            <Field label={TRANSFER_STATUS_LABEL} hint={TRANSFER_STATUS_HINT}>
              {(id) => (
                <select id={id} className="select" data-testid="transfer-status" value={transferChoiceOf(pending, toPending)} onChange={(e) => { const l = legsPendingOf(e.target.value as TransferSettlementChoice); setPending(l.fromPending); setToPending(l.toPending); }}>
                  {transferStatusOptions(data.accounts.find((a) => a.id === toAccountId)?.type === 'credit_card').map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              )}
            </Field>
          )}
        </div>

        {occurrence && (
          <label className="check callout" data-testid="occurrence-link">
            <input type="checkbox" checked={linkOcc} onChange={(e) => setLinkOcc(e.target.checked)} />
            <span>{tr(<>This {occurrence.kind === 'income' ? 'is' : 'pays'} <strong>{occurrence.name}</strong> {occurrence.kind === 'income' ? 'expected' : 'due'} {formatShortDate(occurrence.date)}, so it won't be counted again in your forecast.</>, <>{occurrence.kind === 'income' ? 'Es' : 'Paga'} <strong>{occurrence.name}</strong>, {occurrence.kind === 'income' ? 'esperado' : 'con vencimiento'} el {formatShortDate(occurrence.date)}, así que no se volverá a contar en tu pronóstico.</>)}{!occurrenceSuggestion!.strong && <span className="hint" data-testid="occurrence-weak"> {OCCURRENCE_WEAK_HINT}</span>}</span>
          </label>
        )}
        {fromInc && (
          <label className="check" data-testid="already-included">
            <input type="checkbox" checked={fromInc.checked} onChange={(e) => setIncluded(e.target.checked)} />
            <span>{ALREADY_INCLUDED_LABEL(formatShortDate(fromInc.date), kind === 'transfer' ? fromInc.account.name : undefined)}. <span className="hint">{ALREADY_INCLUDED_HINT}</span></span>
          </label>
        )}
        {toInc && (
          <label className="check" data-testid="already-included-to">
            <input type="checkbox" checked={toInc.checked} onChange={(e) => setToIncluded(e.target.checked)} />
            <span>{ALREADY_INCLUDED_LABEL(formatShortDate(toInc.date), toInc.account.name)}. <span className="hint">{ALREADY_INCLUDED_HINT}</span></span>
          </label>
        )}
        {date > today && <div className="callout">{tr(`Dated in the future: it will appear as planned in your forecast and count toward your balance on ${formatShortDate(date)}.`, `Con fecha futura: aparecerá como planeado en tu pronóstico y contará en tu saldo el ${formatShortDate(date)}.`)}</div>}
        {duplicates.length > 0 && (
          <div className="callout warn" role="alert">
            <AlertTriangle size={14} /> {tr(`A ${formatCents(Math.abs(duplicates[0]!.amountCents), cur)} transaction at ${duplicates[0]!.merchant} on this date already exists.`, `Ya existe un movimiento de ${formatCents(Math.abs(duplicates[0]!.amountCents), cur)} en ${duplicates[0]!.merchant} con esta fecha.`)} {dupConfirmed ? tr('Press Save again to add it anyway.', 'Vuelve a presionar Guardar para agregarlo de todos modos.') : tr('Is this a duplicate?', '¿Es un duplicado?')}
          </div>
        )}

        {kind !== 'transfer' && (
          <div ref={moreRef}>{start && <Shown run={toStart} />}
            {!more && <button type="button" className="btn-link" onClick={() => setMore(true)}>{tr('Notes, split or pending', 'Notas, dividir o pendiente')}</button>}
            <Unfold open={more}>{() => (
              <div className="stack">
                <Field label={tr('Notes', 'Notas')}>{(id) => <textarea id={id} className="textarea" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />}</Field>
                <label className="check"><input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> {tr('Pending (not yet cleared by the bank)', 'Pendiente (el banco aún no lo procesa)')}</label>
                <div className="field">
                  <div className="row between"><span className="label">{tr('Split across categories', 'Dividir entre categorías')}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSplits([...(splits.length ? splits : [{ categoryId: categoryId ?? '', amount: amount }]), { categoryId: '', amount: '' }])}><Plus size={14} /> {tr('Add part', 'Agregar parte')}</button>
                  </div>
                  {splits.map((s, i) => (
                    <div key={i} className="row">
                      <div style={{ flex: 1 }}><CategorySelect value={s.categoryId || null} onChange={(v) => setSplits(splits.map((x, j) => (j === i ? { ...x, categoryId: v ?? '' } : x)))} kind={kind === 'income' ? 'income' : 'expense'} /></div>
                      <div style={{ width: 140 }}><AmountInput value={s.amount} onChange={(v) => setSplits(splits.map((x, j) => (j === i ? { ...x, amount: v } : x)))} currency={cur} aria-label={tr(`Split ${i + 1} amount`, `Monto de la parte ${i + 1}`)} /></div>
                      <button type="button" className="icon-btn" aria-label={tr('Remove part', 'Quitar parte')} onClick={() => setSplits(splits.length <= 2 ? [] : splits.filter((_, j) => j !== i))}><X size={16} /></button>
                    </div>
                  ))}
                  {splits.length > 0 && cents !== null && (
                    <div className={`hint ${splitTotal !== cents ? 'warn' : ''}`}>{splitTotal === cents ? tr('Parts add up to the total.', 'Las partes suman el total.') : splitTotal > cents ? tr(`The parts are ${formatCents(splitTotal - cents, cur)} more than the total.`, `Las partes suman ${formatCents(splitTotal - cents, cur)} más que el total.`) : tr(`${formatCents(cents - splitTotal, cur)} left to assign.`, `Faltan ${formatCents(cents - splitTotal, cur)} por asignar.`)}</div>
                  )}
                  {errors.splits && <div className="error-text">{errors.splits}</div>}
                </div>
              </div>
            )}</Unfold>
          </div>
        )}
        <FormChanges sync={sync} />
        {/* Phase 4A.5.14: also changes refused because another tab changed the data (stale) or because a linked item can't be made pending (status) */}
        {(errors.form ?? errors.return ?? errors.delete ?? errors.includedInBalance ?? errors.stale ?? errors.status ?? errors.transfer) && <div className="error-text" role="alert" data-testid="form-error">{errors.form ?? errors.return ?? errors.delete ?? errors.includedInBalance ?? errors.stale ?? errors.status ?? errors.transfer}</div>}
        </>}
      </form>
      {/* Phase 12D (owner-approved): this merchant's recorded history by month */}
      {isEdit && existing!.length === 1 && existing![0]!.kind !== 'transfer' && <MerchantHistory data={data} txId={existing![0]!.id} today={today} />}
    </Dialog>
  );
}
