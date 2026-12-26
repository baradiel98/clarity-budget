import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addTransaction, deleteProblem, editedRows, FORM_CHANGED, txFormValues, type TxFormValues, occurrenceSuggestionFor, deleteTransaction, linkCandidateLabel, linkCandidatesForOccurrence, linkedOccurrenceState, linkTransactionToOccurrence, markPostedBeforeOpening, unlinkTransactionFromOccurrence, matchOptionView, recordPaymentReturn, returnOptionsForEntry, updateTransaction, type TxInput } from '@clarity/data';
import { merchantProblem, ALREADY_INCLUDED_HINT, LINK_INVALID, LINK_ITEM_MISSING, LINK_OCCURRENCE_MISSING, LINKED_TO_OCCURRENCE, MARK_PAID_NO_OLDER, MARK_PAID_NOT_LISTED, MARK_PAID_OLDER_HINT, MARK_PAID_SHOW_OLDER, MARK_PAID_CHOOSE, MARK_PAID_EARLY, MARK_PAID_SAVE_EARLY, MARK_PAID_USE_DUE, MARK_PAID_EXISTING_TITLE, MARK_PAID_LINK_NOTE, MARK_PAID_NEW, MARK_PAID_SCHEDULED, OCCURRENCE_WEAK_HINT, ALREADY_INCLUDED_LABEL, OPENING_POSTED_HINT, OPENING_POSTED_LABEL, RETURN_ASK_LINK, RETURN_CHECK_TITLE, RETURN_DECIDE_HINT, RETURN_NEEDS_DECISION, RETURN_SEPARATE_LABEL, centsToDecimalString, formatCents, formatShortDate, legsPendingOf, parseAmountInput, TERMS, transferChoiceOf, TRANSFER_STATUS_HINT, TRANSFER_STATUS_LABEL, transferStatusOptions, tr } from '@clarity/shared';
import { balanceAsOfDate, buildMerchantMemory, inclusionProblem, findPossibleDuplicates, merchantKey, OVERDUE_LINK_WINDOW_DAYS } from '@clarity/engine';
import { Check } from '../src/features/Welcome';
import { QuickAdd } from '../src/features/QuickAdd';
import { deletingTx, readAddPrefill, takeAddPrefill, type AddPrefill } from '../src/state/nav';
import { useSave, useUndo } from '../src/state/changes';
import { useFormSync } from '../src/state/formSync';
import { useData, useRun, useSession } from '../src/state/session';
import { MerchantHistory } from '../src/ui/MerchantHistory';
import { Button, LinkButton } from '../src/ui/Button';
import { DateField } from '../src/ui/DateField';
import { Field, Input } from '../src/ui/Field';
import { FormChanges } from '../src/ui/FormChanges';
import { Keypad } from '../src/ui/Keypad';
import { Money } from '../src/ui/Money';
import { KINDS } from '../src/ui/kinds';
import { Segmented } from '../src/ui/Segmented';
import { Ground } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { FONT, radius, useTheme } from '../src/ui/theme';
import { Arrive } from '../src/ui/Unfold';
import { useToast } from '../src/ui/Toast';

type Kind = TxInput['kind'];

import { Chip } from '../src/ui/Chip';
export { Chip }; // Phase 10M: shared (also used by DayChips)

/** Phase 30: a plain Add opens Quick add; anything prefilled, "More options", and a workspace without accounts open the full form. */
export default function AddScreen() {
  const [prefill, setPrefill] = useState(readAddPrefill);
  useEffect(() => { takeAddPrefill(); }, []);
  const anyAccount = useData().accounts.some((a) => !a.archived);
  return prefill || !anyAccount ? <AddForm prefill={prefill ?? {}} /> : <QuickAdd onMore={setPrefill} />;
}

function AddForm({ prefill }: { prefill: AddPrefill }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const close = () => (prefill.fromPage ? router.dismiss(2) : router.back()); // its page closes with it; Cancel goes back to it
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;

  const existing = prefill.editId
    ? editedRows(data, prefill.editId)
    : null;
  const src = existing ? existing.find((t) => t.amountCents < 0) ?? existing[0]! : null;
  const item = prefill.occurrenceRef ? data.recurring.find((r) => r.id === prefill.occurrenceRef!.recurringId) : undefined;
  const defaultAccount = data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable && !a.archived)?.id ?? data.accounts[0]?.id ?? '';

  const [kind, setKind] = useState<Kind>(src ? (src.kind === 'adjustment' ? 'expense' : (src.kind as Kind)) : prefill.kind ?? (item ? (item.kind === 'income' ? 'income' : item.kind === 'transfer' || item.kind === 'savings' ? 'transfer' : 'expense') : 'expense'));
  const [amount, setAmount] = useState(src ? centsToDecimalString(Math.abs(src.amountCents)) : prefill.amountCents ? centsToDecimalString(prefill.amountCents) : '');
  const [merchant, setMerchant] = useState(src?.merchant ?? prefill.merchant ?? item?.name ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(src?.categoryId ?? prefill.categoryId ?? item?.categoryId ?? null);
  const [accountId, setAccountId] = useState(src?.accountId ?? prefill.accountId ?? item?.accountId ?? defaultAccount);
  const [toAccountId, setToAccountId] = useState(existing?.find((t) => t.id !== src?.id)?.accountId ?? item?.toAccountId ?? '');
  const [date, setDate] = useState(src?.date ?? prefill.date ?? today);
  const [notes, setNotes] = useState(src?.notes ?? prefill.notes ?? '');
  const [pending, setPending] = useState(src?.status === 'pending');
  // Phase 4A.5.14: for a transfer, `pending` is the sending leg and `toPending` the receiving leg (one visible Status choice)
  const [toPending, setToPending] = useState((existing?.find((t) => t.id !== src?.id) ?? src)?.status === 'pending');
  // Phase 4A.5.8: null = not chosen yet → default rule (ticked when dated before the confirmed date, D6); edits start from the stored state
  const [included, setIncluded] = useState<boolean | null>(src ? !!src.includedInBalance : null);
  const [toIncluded, setToIncluded] = useState<boolean | null>(src ? !!existing?.find((t) => t.id !== src.id)?.includedInBalance : null);
  const toNotes = prefill.start === 'notes';
  const [more, setMore] = useState(toNotes || (!src && !!prefill.notes));
  // Phase 4B.5: the form scrolls above a fixed keypad; opening "Notes or pending" adds fields at its end, so bring them into view
  const form = useRef<ScrollViewInstance>(null);
  const openMore = () => { setMore(true); setTimeout(() => form.current?.scrollToEnd({ animated: true }), 50); };
  const atNotes = useRef(false); // opened with Notes on the transaction's page: seen once it is laid out
  const [dupConfirmed, setDupConfirmed] = useState(false);
  // Phase 4A.9: null = not chosen → ticked only for a strong suggestion (evidence beyond amount and date)
  const [linkOccChoice, setLinkOcc] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isEdit = !!existing;
  // Phase 13A: newer data may be loaded, or this transaction deleted, while it is open here (the same rules as the web form)
  const editId = prefill.editId;
  const removedHere = useRef(false); // deleted or replaced by this form itself
  type Shown = Omit<TxFormValues, 'splits'>; // splits are edited on the web app; saving keeps the latest ones
  const sync = useFormSync<Shown>(editId ? (d) => { const rows = editedRows(d, editId); if (!rows) return null; const { splits: _, ...v } = txFormValues(rows); return v; } : null,
    { kind, amount, merchant, categoryId, accountId, toAccountId, date, notes, pending, toPending, included, toIncluded },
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
    });
  // Phase 4A.5.8: a reconciliation record; the data layer refuses edits too
  const isAdjustment = !!existing?.some((t) => t.kind === 'adjustment');
  // Phase 4A.5.6/4A.5.8: only a posted transaction dated from the opening date through the account's confirmed balance
  // date can already be in that balance; never pending or future-dated; a transfer decides each account separately.
  const inclusion = (acctId: string, chosen: boolean | null, legPending = pending) => {
    const a = data.accounts.find((x) => x.id === acctId);
    if (!a || inclusionProblem(a, data.transactions, date, legPending ? 'pending' : 'confirmed', today)) return null;
    const bd = balanceAsOfDate(a, data.transactions);
    return { account: a, date: bd, checked: chosen ?? date < bd }; // default: ticked only when dated before the confirmed date
  };
  const fromInc = inclusion(accountId, included);
  const toInc = kind === 'transfer' && toAccountId ? inclusion(toAccountId, toIncluded, toPending) : null;
  // Phase 4A.5.14 (D7): switching the type never keeps a hidden pending setting (the same rule as the web form)
  const changeKind = (k: Kind) => {
    if (k === kind) return;
    if (k === 'transfer') setToPending(pending);
    else if (kind === 'transfer') { const p = pending || toPending; setPending(p); if (p) setMore(true); }
    setKind(k);
  };

  const cents = parseAmountInput(amount || '0', cur) ?? 0;
  const memory = useMemo(() => buildMerchantMemory(data.transactions, merchantKey), [data.transactions]);
  const recent = useMemo(() => {
    const count = new Map<string, number>();
    for (const t of data.transactions) if (t.merchant && (t.kind === 'expense' || t.kind === 'income')) count.set(t.merchant, (count.get(t.merchant) ?? 0) + 1);
    return [...count].sort((a, b) => b[1] - a[1]).map(([m]) => m).filter((m) => !merchant || m.toLowerCase().includes(merchant.toLowerCase())).slice(0, 8);
  }, [data.transactions, merchant]);
  const categories = data.categories.filter((x) => !x.archived && x.kind === (kind === 'income' ? 'income' : 'expense'));
  const accounts = data.accounts.filter((a) => !a.archived);

  const pickMerchant = (m: string) => {
    setMerchant(m);
    const mem = memory.get(merchantKey(m));
    if (mem) {
      setCategoryId(mem.categoryId);
      if (kind !== 'transfer' && accounts.some((a) => a.id === mem.accountId)) setAccountId(mem.accountId);
    }
  };

  const signed = kind === 'expense' || kind === 'transfer' ? -cents : cents;
  const duplicates = !isEdit && cents > 0 && kind !== 'transfer' ? findPossibleDuplicates({ accountId, date, amountCents: signed, merchant }, data.transactions) : [];
  const occurrenceSuggestion = useMemo(() => {
    if (prefill.occurrenceRef || isEdit || cents <= 0 || kind === 'refund') return null;
    // Phase 9A: the shared rule (also used by Capture)
    return occurrenceSuggestionFor(data, today, { kind, accountId, date, amountCents: cents, merchant, toAccountId: kind === 'transfer' ? toAccountId || null : null });
  }, [prefill, isEdit, cents, kind, data, date, accountId, merchant, today, signed, toAccountId]);
  const occurrence = occurrenceSuggestion?.occurrence ?? null;
  const linkOcc = linkOccChoice ?? !!occurrenceSuggestion?.strong;
  // Phase 4A.10: Mark paid: an existing transaction may already be this payment (nothing is chosen for the user)
  // Phase 4A.11: an overdue occurrence can also list late payments, only when the user asks
  const [showOlder, setShowOlder] = useState(false);
  const markPaid = useMemo(() => (prefill.occurrenceRef && !isEdit ? linkCandidatesForOccurrence(data, prefill.occurrenceRef, today, { older: showOlder }) : null), [prefill, isEdit, data, today, showOlder]);
  const overdue = markPaid?.occurrence?.status === 'overdue';
  const [payChoice, setPayChoice] = useState<string | null>(null);
  const linkingTx = markPaid?.candidates.find((x) => x.tx.id === payChoice)?.tx ?? null;
  const needsPayChoice = !!markPaid?.candidates.length && payChoice === null;
  // Phase 62 (review M10): recorded as paid before the day it is due
  const paidEarly = !!markPaid?.occurrence && !linkingTx && !needsPayChoice && markPaid.occurrence.date > today && date < markPaid.occurrence.date;
  // Phase 4A.11: the link's state (its item or occurrence may be gone); Unlink is always offered
  const linkState = isEdit && existing?.[0] ? linkedOccurrenceState(data, existing[0].id, today) : null;

  // Phase 4A.5.18: money coming in that could be a returned card payment needs an explicit decision (never automatic)
  const [returnChoice, setReturnChoice] = useState<string | null>(null);
  const [askReturn, setAskReturn] = useState(false);
  const retEntry = { kind, accountId, amountCents: cents, date, merchant };
  const editingPlain = !isEdit || (existing!.length === 1 && !existing![0]!.transferGroupId);
  const suggestedReturns = editingPlain ? returnOptionsForEntry(data, retEntry) : [];
  const returnOptions = askReturn ? returnOptionsForEntry(data, retEntry, true) : suggestedReturns;
  const anyReturnPossible = editingPlain && !askReturn && suggestedReturns.length === 0 && returnOptionsForEntry(data, retEntry, true).length > 0;
  const chosenReturn = returnOptions.find((m) => m.txId === returnChoice) ?? null;
  const preOpening = isEdit && existing!.length === 1 && existing![0]!.status === 'pending' ? data.accounts.find((a) => a.id === existing![0]!.accountId && a.openingDate > existing![0]!.date) : undefined;

  const save = async () => {
    if (needsPayChoice) return fail(MARK_PAID_CHOOSE);
    if (linkingTx && prefill.occurrenceRef) {
      setBusy(true);
      const r = await run((ctx) => linkTransactionToOccurrence(ctx, linkingTx.id, prefill.occurrenceRef!, { older: showOlder }), { undoLabel: tr(`Linked to ${prefill.occurrenceName ?? 'the scheduled payment'}`, `Vinculado a ${prefill.occurrenceName ?? 'el pago programado'}`) });
      setBusy(false);
      if (!r.ok) return fail(r.errors.map((e) => e.message).join(' '));
      toast({ message: tr(`Linked “${linkingTx.merchant || linkingTx.kind}” to ${prefill.occurrenceName ?? 'the scheduled payment'}`, `Se vinculó “${linkingTx.merchant || linkingTx.kind}” a ${prefill.occurrenceName ?? 'el pago programado'}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      close();
      return;
    }
    if (cents <= 0) return fail(tr('Enter an amount greater than zero.', 'Escribe un monto mayor que cero.'));
    if (suggestedReturns.length && returnChoice === null) return fail(RETURN_NEEDS_DECISION);
    if (chosenReturn) {
      setBusy(true);
      removedHere.current = isEdit;
      const rr = await sync.save((ctx) => recordPaymentReturn(ctx, { paymentLegId: chosenReturn.txId, accountId, amountCents: cents, date, status: pending ? 'pending' : 'confirmed', merchant, ...(isEdit ? { replaceTxId: src!.id } : {}) }), { undoLabel: tr('Recorded returned payment', 'Se registró el pago devuelto') });
      setBusy(false);
      if (!rr.ok) removedHere.current = false;
      if (!rr.ok) return fail(rr.errors.map((e) => e.message).join(' '));
      toast({ message: tr(`Recorded a returned card payment of ${formatCents(cents, cur)}`, `Se registró un pago de tarjeta devuelto de ${formatCents(cents, cur)}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
      close();
      return;
    }
    if (kind !== 'income' && kind !== 'transfer' && !merchant.trim()) return fail(tr('Add a merchant or description.', 'Agrega un comercio o una descripción.'));
    const long = kind === 'transfer' ? null : merchantProblem(merchant, src?.merchant);
    if (long) return fail(long);
    if (kind === 'transfer' && !toAccountId) return fail(tr('Choose where the money goes.', 'Elige a dónde va el dinero.'));
    if (duplicates.length && !dupConfirmed) {
      setDupConfirmed(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    const input: TxInput = {
      kind, accountId, ...(kind === 'transfer' ? { toAccountId } : {}), date, amountCents: cents, merchant, categoryId: kind === 'transfer' ? null : categoryId, notes,
      status: pending ? 'pending' : 'confirmed',
      ...(kind === 'transfer' ? { toStatus: toPending ? 'pending' : 'confirmed' } : {}),
      includedInBalance: !!fromInc?.checked,
      ...(kind === 'transfer' ? { toIncludedInBalance: !!toInc?.checked } : {}),
      // Splits are edited on the web app in Phase 1; keep them intact when editing here.
      ...(src?.splits?.length ? { splits: src.splits.map((x) => ({ categoryId: x.categoryId, amountCents: Math.abs(x.amountCents) })) } : {}),
      ...(prefill.occurrenceRef ? { occurrenceRef: prefill.occurrenceRef } : occurrence && linkOcc ? { occurrenceRef: { recurringId: occurrence.recurringId, originalDate: occurrence.originalDate } } : {}),
      ...(!isEdit && returnChoice === 'separate' && suggestedReturns.length ? { provenance: { source: 'manual' as const, separateFrom: suggestedReturns.map((m) => m.txId) } } : {}),
    };
    setBusy(true);
    const label = `${merchant.trim() || (kind === 'transfer' ? tr('Transfer', 'Transferencia') : tr('Income', 'Ingreso'))} ${formatCents(signed, cur, { sign: kind === 'transfer' ? 'never' : 'always' })}`;
    const r = await sync.save((ctx) => (isEdit ? updateTransaction(ctx, src!.id, input) : addTransaction(ctx, input)), { undoLabel: label });
    setBusy(false);
    if (!r.ok) return fail(r.errors.map((e) => e.message).join(' '));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast({ message: `${isEdit ? tr('Saved', 'Se guardó') : tr('Added', 'Se agregó')} ${label}`, action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    close();
  };
  const fail = (m: string) => {
    setError(m);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  };

  // Phase 13A: never an "add" form for a transaction that was deleted elsewhere: saving would bring it back
  if (editId && !existing && !removedHere.current) {
    return (
      <Ground>
        <View style={{ padding: 20, gap: 16 }}>
          <T variant="title2" accessibilityRole="header">{tr('Edit transaction', 'Editar movimiento')}</T>
          <T accessibilityRole="alert" testID="edit-gone">{FORM_CHANGED.gone}</T>
          <Button title={tr('Close', 'Cerrar')} onPress={() => close()} />
        </View>
      </Ground>
    );
  }

  return (
    <Ground>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
        <LinkButton title={tr('Cancel', 'Cancelar')} color="textSecondary" onPress={() => router.back()} />
        <T variant="headline" accessibilityRole="header">{isEdit ? tr('Edit transaction', 'Editar movimiento') : prefill.occurrenceName ? tr(`Record ${prefill.occurrenceName}`, `Registrar ${prefill.occurrenceName}`) : TERMS.addTransaction}</T>
        {isEdit ? (
          <LinkButton title={tr('Delete', 'Eliminar')} color="negative" onPress={() => { const why = deleteProblem(data, src!.id); if (why) { fail(why); return; } Alert.alert(tr('Delete this transaction?', '¿Eliminar este movimiento?'), undefined, [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: tr('Delete', 'Eliminar'), style: 'destructive', onPress: async () => { removedHere.current = true; deletingTx.id = src!.id; const r = await run((ctx) => deleteTransaction(ctx, src!.id), { undoLabel: tr('Delete', 'Eliminar') }); if (r.ok) { toast({ message: tr('Transaction deleted', 'Movimiento eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); close(); } else { removedHere.current = false; deletingTx.id = null; fail(r.errors.map((e) => e.message).join(' ')); } } }]); }} />
        ) : <View style={{ width: 52 }} />}
      </View>
      <ScrollView ref={form} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: 16 }}>
        {markPaid?.occurrence && (() => { const o = markPaid.occurrence; return (
          <View testID="mark-paid" style={{ gap: 8, backgroundColor: c.surface, borderRadius: 12, padding: 12 }}>
            <T variant="footnote" color="textSecondary" testID="mark-paid-scheduled">{MARK_PAID_SCHEDULED(o.name, formatShortDate(o.date), o.amountCents ? formatCents(o.amountCents, cur) : tr('amount not set', 'monto sin definir'), data.accounts.find((a) => a.id === o.accountId)?.name ?? '')}</T>
            {paidEarly && <T variant="footnote" testID="mark-paid-early">{MARK_PAID_EARLY(formatShortDate(o.date), formatShortDate(date), date === today)}</T>}
            {paidEarly && <LinkButton title={MARK_PAID_USE_DUE(formatShortDate(o.date))} onPress={() => setDate(o.date)} />}
            {overdue && showOlder && <T variant="caption" color="textSecondary" testID="mark-paid-older-hint">{MARK_PAID_OLDER_HINT(OVERDUE_LINK_WINDOW_DAYS)}</T>}
            {overdue && showOlder && markPaid.candidates.length === 0 && <T variant="caption" color="textSecondary" testID="mark-paid-no-older">{MARK_PAID_NO_OLDER(OVERDUE_LINK_WINDOW_DAYS)}</T>}
            {markPaid.candidates.length > 0 && (
              <View accessibilityRole="radiogroup" accessibilityLabel={MARK_PAID_EXISTING_TITLE} style={{ gap: 6 }}>
                <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{MARK_PAID_EXISTING_TITLE}</T>
                {markPaid.candidates.map((x) => <Check key={x.tx.id} label={linkCandidateLabel(x, data, { showDays: showOlder })} value={payChoice === x.tx.id} onChange={() => { setPayChoice(x.tx.id); setError(null); }} />)}
                <Check label={MARK_PAID_NEW} value={payChoice === 'new'} onChange={() => { setPayChoice('new'); setError(null); }} />
                {linkingTx && <T variant="caption" color="textSecondary" testID="mark-paid-note">{MARK_PAID_LINK_NOTE}</T>}
              </View>
            )}
            {overdue && !showOlder && <LinkButton title={MARK_PAID_SHOW_OLDER} onPress={() => { setShowOlder(true); setPayChoice(null); setError(null); }} />}
            {overdue && !linkingTx && <T variant="caption" color="textSecondary" testID="mark-paid-not-listed">{MARK_PAID_NOT_LISTED(o.name)}</T>}
          </View>
        ); })()}
        {linkState && (() => {
          const name = linkState.name ?? tr('the scheduled payment', 'el pago programado');
          const due = formatShortDate(linkState.ref.originalDate);
          const text = linkState.state === 'ok' ? LINKED_TO_OCCURRENCE(name, due) : linkState.state === 'item_missing' ? LINK_ITEM_MISSING : linkState.state === 'occurrence_missing' ? LINK_OCCURRENCE_MISSING(name, due) : LINK_INVALID(name, due);
          return (
            <View testID="linked-occurrence" style={{ gap: 8, backgroundColor: linkState.state === 'ok' ? c.surface : c.warningSoft, borderRadius: 12, padding: 12 }}>
              <T variant="footnote" testID={`linked-occurrence-${linkState.state}`}>{text}</T>
              <Button small kind="secondary" title={tr('Unlink', 'Desvincular')} accessibilityLabel={tr('Unlink from the scheduled payment', 'Desvincular del pago programado')} onPress={async () => { const r = await run((ctx) => unlinkTransactionFromOccurrence(ctx, existing![0]!.id), { undoLabel: tr(`Unlinked from ${name}`, `Se desvinculó de ${name}`) }); if (r.ok) { toast({ message: linkState.state === 'ok' ? tr(`Unlinked from ${name}; it counts as due again`, `Se desvinculó de ${name}; vuelve a contar como pendiente de pago`) : tr('Link removed', 'Vínculo eliminado'), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); close(); } else fail(r.errors.map((e) => e.message).join(' ')); }} />
            </View>
          );
        })()}
        {!linkingTx && <>
        {!prefill.occurrenceRef && !isEdit && <Segmented label={tr('Type', 'Tipo')} value={kind} onChange={(k) => { changeKind(k); setCategoryId(k === 'income' ? 'cat_paycheck' : null); }} options={KINDS()} />}
        <Money cents={cents} currency={cur} variant="hero" style={{ textAlign: 'center' }} accessibilityRole="text" />
        {kind !== 'transfer' && (
          <>
            <Input value={merchant} onChangeText={setMerchant} placeholder={kind === 'income' ? tr('From (optional)', 'De (opcional)') : tr('Merchant', 'Comercio')} autoCorrect={false} returnKeyType="done" accessibilityLabel={tr('Merchant', 'Comercio')} />
            {recent.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
                {recent.map((m) => <Chip key={m} label={m} on={m === merchant} onPress={() => pickMerchant(m)} />)}
              </ScrollView>
            )}
            {!chosenReturn && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel={tr('Category', 'Categoría')}>
              {categories.map((x) => <Chip key={x.id} label={x.name} on={x.id === categoryId} onPress={() => setCategoryId(x.id === categoryId ? null : x.id)} />)}
            </ScrollView>}
          </>
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel={kind === 'transfer' ? tr('From account', 'Desde la cuenta') : tr('Account', 'Cuenta')}>
          {accounts.map((a) => <Chip key={a.id} label={kind === 'transfer' ? tr(`From ${a.name}`, `De ${a.name}`) : a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}
        </ScrollView>
        {kind === 'transfer' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} accessibilityLabel={tr('To account', 'A la cuenta')}>
            {accounts.filter((a) => a.id !== accountId).map((a) => <Chip key={a.id} label={tr(`To ${a.name}`, `A ${a.name}`)} on={a.id === toAccountId} onPress={() => setToAccountId(a.id)} />)}
          </ScrollView>
        )}
        <DateField label={tr('Date', 'Fecha')} value={date} onChange={setDate} />
        {returnOptions.length > 0 && (
          <View accessibilityRole="radiogroup" testID="return-check" style={{ gap: 6 }}>
            <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{RETURN_CHECK_TITLE}</T>
            {returnOptions.map((m) => <Check key={m.txId} label={matchOptionView(m, cents, data, cur).label} value={returnChoice === m.txId} onChange={() => { setReturnChoice(m.txId); setError(null); }} />)}
            <Check label={RETURN_SEPARATE_LABEL} value={returnChoice === 'separate'} onChange={() => { setReturnChoice('separate'); setError(null); }} />
            <T variant="footnote" color="textSecondary" testID="return-note">{chosenReturn ? matchOptionView(chosenReturn, cents, data, cur).note : RETURN_DECIDE_HINT}</T>
          </View>
        )}
        {anyReturnPossible && <LinkButton title={RETURN_ASK_LINK} onPress={() => setAskReturn(true)} />}
        {preOpening && (
          <View testID="opening-posted" style={{ gap: 6 }}>
            <T variant="footnote" color="textSecondary">{OPENING_POSTED_HINT(preOpening.name, formatShortDate(preOpening.openingDate))}</T>
            <Button title={OPENING_POSTED_LABEL(preOpening.name)} kind="secondary" small onPress={async () => { const r = await saveNow((ctx) => markPostedBeforeOpening(ctx, existing![0]!.id), { undoLabel: tr('Marked as already in the opening balance', 'Marcado como ya incluido en el saldo inicial') }); if (r.ok) { toast({ message: tr(`Marked as already in ${preOpening.name}'s opening balance`, `Marcado como ya incluido en el saldo inicial de ${preOpening.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); close(); } }} />
          </View>
        )}
        {kind === 'transfer' && (
          <View style={{ gap: 6 }} testID="transfer-status">
            <T variant="footnote" color="textSecondary">{TRANSFER_STATUS_LABEL}</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {transferStatusOptions(data.accounts.find((a) => a.id === toAccountId)?.type === 'credit_card').map((o) => <Chip key={o.value} label={o.label} on={transferChoiceOf(pending, toPending) === o.value} onPress={() => { const l = legsPendingOf(o.value); setPending(l.fromPending); setToPending(l.toPending); }} />)}
            </View>
            <T variant="footnote" color="textSecondary">{TRANSFER_STATUS_HINT}</T>
          </View>
        )}
        {fromInc && (
          <View testID="already-included">
            <Check label={ALREADY_INCLUDED_LABEL(formatShortDate(fromInc.date), kind === 'transfer' ? fromInc.account.name : undefined)} value={fromInc.checked} onChange={setIncluded} />
            <T variant="footnote" color="textSecondary">{ALREADY_INCLUDED_HINT}</T>
          </View>
        )}
        {toInc && (
          <View testID="already-included-to">
            <Check label={ALREADY_INCLUDED_LABEL(formatShortDate(toInc.date), toInc.account.name)} value={toInc.checked} onChange={setToIncluded} />
          </View>
        )}
        {occurrence && <Check label={tr(`This ${occurrence.kind === 'income' ? 'is' : 'pays'} ${occurrence.name} ${occurrence.kind === 'income' ? 'expected' : 'due'} ${formatShortDate(occurrence.date)}`, `${occurrence.kind === 'income' ? `Este es ${occurrence.name}, esperado el` : `Esto paga ${occurrence.name}, con vencimiento el`} ${formatShortDate(occurrence.date)}`)} hint={occurrenceSuggestion!.strong ? tr('So it isn\'t counted again in your forecast.', 'Así no se vuelve a contar en tu pronóstico.') : tr(`So it isn't counted again in your forecast. ${OCCURRENCE_WEAK_HINT}`, `Así no se vuelve a contar en tu pronóstico. ${OCCURRENCE_WEAK_HINT}`)} value={linkOcc} onChange={setLinkOcc} />}
        {duplicates.length > 0 && <T color="warning" accessibilityRole="alert">{tr(`A ${formatCents(Math.abs(duplicates[0]!.amountCents), cur)} transaction at ${duplicates[0]!.merchant} on this date already exists. ${dupConfirmed ? 'Tap Save again to add it anyway.' : ''}`, `Ya existe un movimiento de ${formatCents(Math.abs(duplicates[0]!.amountCents), cur)} en ${duplicates[0]!.merchant} en esta fecha. ${dupConfirmed ? 'Toca Guardar otra vez para agregarlo de todos modos.' : ''}`)}</T>}
        {src?.splits?.length ? <T variant="footnote" color="textSecondary">{tr(`This transaction is split across ${src.splits.length} categories. Its split stays as is; change the split on the web app. If you change the amount, the parts must still add up.`, `Este movimiento está dividido en ${src.splits.length} categorías. La división se mantiene; cámbiala en la app web. Si cambias el monto, las partes deben seguir sumando el total.`)}</T> : null}
        {date > today && <T variant="footnote" color="textSecondary">{tr(`Dated in the future: shown as planned until ${formatShortDate(date)}.`, `Con fecha futura: se muestra como planeado hasta el ${formatShortDate(date)}.`)}</T>}
        {more ? (
          <View onLayout={(e) => { if (toNotes && !atNotes.current) { atNotes.current = true; form.current?.scrollTo({ y: e.nativeEvent.layout.y - 12, animated: false }); } }}>
          <Arrive style={{ gap: 12 }}>
            <Field label={tr('Notes', 'Notas')}><Input value={notes} onChangeText={setNotes} multiline autoFocus={toNotes} accessibilityLabel={tr('Notes', 'Notas')} style={{ minHeight: 72, paddingTop: 12 }} /></Field>
            {kind !== 'transfer' && <Check label={tr('Pending (not yet cleared)', 'Pendiente (aún no procesado)')} value={pending} onChange={setPending} />}
          </Arrive>
          </View>
        ) : (
          kind !== 'transfer' && <LinkButton title={tr('Notes or pending', 'Notas o pendiente')} onPress={openMore} />
        )}
        </>}
        <FormChanges sync={sync} />
        {error && <T color="negative" accessibilityRole="alert">{error}</T>}
        {/* Phase 12D (owner-approved): this merchant's recorded history by month */}
        {isEdit && existing!.length === 1 && existing![0]!.kind !== 'transfer' && <MerchantHistory data={data} txId={existing![0]!.id} today={today} />}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 8, borderTopWidth: 1, borderTopColor: c.border }}>
        {!linkingTx && <Keypad value={amount} onChange={setAmount} />}
        {isAdjustment && <T color="warning" accessibilityRole="alert" testID="adjustment-locked">{tr('Balance adjustments can’t be edited: changing it here would turn it into an expense or income and could flip its sign. Delete it, or use Update balance again.', 'Los ajustes de saldo no se pueden editar: cambiarlo aquí lo convertiría en gasto o ingreso y podría invertir su signo. Elimínalo o vuelve a usar Actualizar saldo.')}</T>}
        <Button title={linkingTx ? tr('Link transaction', 'Vincular movimiento') : duplicates.length && dupConfirmed ? tr('Save anyway', 'Guardar de todos modos') : paidEarly ? MARK_PAID_SAVE_EARLY() : tr('Save', 'Guardar')} busy={busy} disabled={isAdjustment} onPress={() => void save()} />
      </View>
    </Ground>
  );
}
