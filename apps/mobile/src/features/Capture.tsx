import { AlertTriangle, Info, ShieldCheck, Trash2 } from 'lucide-react-native';
import { useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { batchAccountNote, CAPTURE_OCCURRENCE_CLEAR, captureOccurrenceText, captureTotals, chosenReturnOf, draftOccurrenceLink, draftCardIssues, draftReturnOptions, localInterpreter, parseDrafts, reviewDraft, toCaptureItem, type CaptureContext, type CaptureDraft, type DraftKind, type Issue } from '@clarity/capture';
import { capturedStill, matchOptionView, type CapturedBatch, type CaptureItem } from '@clarity/data';
import { centsToDecimalString, formatCents, formatShortDate, OCCURRENCE_WEAK_HINT, parseAmountInput, RETURN_ASK_LINK, RETURN_CHECK_TITLE, RETURN_DECIDE_HINT, RETURN_SEPARATE_LABEL, type WorkspaceData, tr, onLocale, WHY_OFF, NOT_IN_SAMPLE } from '@clarity/shared';
import { OffNote } from '../ui/OffNote';
import { captureStore } from '../state/capture';
import { Check as CheckRow } from './Welcome';
import { Button } from '../ui/Button';
import { DateField } from '../ui/DateField';
import { Field, Input } from '../ui/Field';
import { T } from '../ui/Text';
import { DoneTick } from '../ui/DoneTick';
import { FONT, radius, useTheme } from '../ui/theme';
import { Arrive, LeavingRows } from '../ui/Unfold';
import { AmountNote } from '../ui/AmountNote';

/**
 * Clarity Capture on mobile. Same shared interpreter, validation and review rules as the web app
 * (packages/capture). Reading happens on the device; nothing is saved until approved.
 */
const MAX_CHARS = 4000;
const EXAMPLES__ = () => ([
  tr('Yesterday I spent $45 at Walmart on groceries, $18 at Starbucks for coffee, and today I paid $65 for gas at Shell.', 'Ayer gasté $45 en Walmart en supermercado, $18 en Starbucks en café, y hoy pagué $65 de gasolina en Shell.'),
  tr('Received my paycheck of $1,850 today.', 'Hoy recibí mi sueldo de $1,850.'),
  tr('Paid $300 toward my credit card today.', 'Hoy pagué $300 a mi tarjeta de crédito.'),
]);
let EXAMPLES = EXAMPLES__();
const KIND_LABEL__ = (): Record<DraftKind, string> => ({ expense: tr('Expense', 'Gasto'), income: tr('Income', 'Ingreso'), refund: tr('Refund', 'Reembolso'), transfer: tr('Transfer', 'Transferencia') });
let KIND_LABEL: Record<DraftKind, string> = KIND_LABEL__();
const SOURCE__ = (): Record<string, string> => ({ words: tr('from your words', 'según tus palabras'), memory: tr('used before', 'usado antes'), rule: tr('suggested', 'sugerido'), default: tr('your default', 'tu predeterminado'), carried: tr('from earlier', 'de antes'), later: tr('from later', 'de después'), none: tr('not mentioned', 'no mencionado'), description: tr('your words', 'tus palabras') });
let SOURCE: Record<string, string> = SOURCE__();

export function captureContext(data: WorkspaceData, today: string): CaptureContext {
  return { today, currency: data.settings.baseCurrency, categories: data.categories, accounts: data.accounts, defaultAccountId: data.settings.defaultAccountId, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions };
}

function Pill({ label, on, onPress, testID }: { label: string; on?: boolean; onPress: () => void; testID?: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress}
      style={{ paddingHorizontal: 12, minHeight: 36, borderRadius: 10, justifyContent: 'center', backgroundColor: on ? c.accentSoft : c.surface, borderWidth: 1, borderColor: on ? c.accent : c.border }}>
      <T variant="footnote" color={on ? 'accent' : 'text'} style={{ fontFamily: FONT.medium }} numberOfLines={1}>{label}</T>
    </Pressable>
  );
}

/** Horizontal row of choices (accessible as a group). */
function Choices<V extends string>({ label, value, options, onChange }: { label: string; value: V | null; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <View accessibilityLabel={label} style={{ gap: 6 }}>
      <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }}>{label}</T>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
        {options.map((o) => <Pill key={o.value} label={o.label} on={o.value === value} onPress={() => onChange(o.value)} />)}
      </ScrollView>
    </View>
  );
}

export interface CaptureViewProps {
  data: WorkspaceData;
  today: string;
  /** Saves the approved drafts atomically (saveCaptured). Fills in `batch.ids`. Returns an error message, or null on success. */
  approve: (items: CaptureItem[], batch: CapturedBatch<CaptureDraft>) => Promise<string | null>;
  onAddManually: () => void;
  disabled?: boolean;
}

export function CaptureView({ data, today, approve, onAddManually, disabled }: CaptureViewProps) {
  const { c } = useTheme();
  const st = useSyncExternalStore(captureStore.subscribe, captureStore.get);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const ctx = useMemo(() => captureContext(data, today), [data, today]);
  const cur = data.settings.baseCurrency;
  const reviews = useMemo(() => new Map(st.drafts.map((d) => [d.id, reviewDraft(d, ctx)])), [st.drafts, ctx]);
  const ready = st.drafts.filter((d) => !reviews.get(d.id)!.some((i) => i.blocking));
  const totals = captureTotals(st.drafts);
  const batch = useMemo(() => batchAccountNote(st.drafts, reviews, ctx), [st.drafts, reviews, ctx]);

  const read = async () => {
    const text = st.text.trim();
    if (!text) return;
    if (text.length > MAX_CHARS) { captureStore.set({ error: tr(`That is more than ${MAX_CHARS.toLocaleString()} characters. Split it into smaller messages.`, `Son más de ${MAX_CHARS.toLocaleString()} caracteres. Divídelo en mensajes más cortos.`) }); return; }
    setReading(true);
    try {
      const raw = await localInterpreter.interpret(text, ctx);
      const parsed = parseDrafts(raw, ctx);
      if (!parsed.ok) { captureStore.set({ error: parsed.error }); return; }
      const notUnderstood = (raw as { notUnderstood?: string[] }).notUnderstood ?? [];
      const stamp = Date.now().toString(36);
      const drafts = parsed.drafts.map((d, i) => ({ ...d, id: `${stamp}-${i}` }));
      captureStore.set((s) => ({ drafts: [...s.drafts, ...drafts], notUnderstood, error: drafts.length === 0 && notUnderstood.length === 0 ? tr('Clarity couldn’t find any amounts in that. Include the amount, like “$12 at Target”.', 'Clarity no encontró ningún monto. Incluye el monto, como “$12 en Target”.') : null, text: drafts.length ? '' : s.text }));
    } catch {
      captureStore.set({ error: tr('Something went wrong while reading that. Your text is still here: try again, or add it manually.', 'Algo salió mal al leerlo. Tu texto sigue aquí: inténtalo de nuevo o agrégalo a mano.') });
    } finally {
      setReading(false);
    }
  };

  const update = (id: string, patch: Partial<CaptureDraft>) => captureStore.set((s) => ({ drafts: s.drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  const working = useRef(false); // at once: the button only knows after the screen is drawn again
  const doApprove = async (ids: string[]) => {
    const drafts = captureStore.get().drafts.filter((d) => ids.includes(d.id));
    const inputs = drafts.map((d) => toCaptureItem(d, ctx));
    if (working.current || !inputs.length || inputs.some((x) => !x)) return;
    working.current = true;
    setSaving(true);
    const batch: CapturedBatch<CaptureDraft> = { drafts, ids: [] };
    const err = await approve(inputs as CaptureItem[], batch);
    working.current = false;
    setSaving(false);
    if (err) { captureStore.set({ error: tr(`Nothing was saved: ${err} Your drafts are still here.`, `No se guardó nada: ${err} Tus borradores siguen aquí.`) }); return; }
    captureStore.set((s) => ({ drafts: s.drafts.filter((d) => !ids.includes(d.id)), error: null, saved: [...s.saved, batch] }));
  };
  const saved = useMemo(() => capturedStill(st.saved, data.transactions), [st.saved, data.transactions]);

  return (
    <View style={{ gap: 14 }}>
      <View style={{ backgroundColor: c.surface, borderRadius: radius.card, borderWidth: 1, borderColor: c.accentSoft, padding: 14, gap: 10 }}>
        <Input testID="capture-text" accessibilityLabel={tr('Describe what you spent, earned or paid', 'Describe lo que gastaste, ganaste o pagaste')} value={st.text} onChangeText={(t) => captureStore.set({ text: t, error: null })}
          placeholder={tr('Tell me what you spent, earned, or paid today…', 'Cuéntame lo que gastaste, ganaste o pagaste hoy…')} multiline style={{ minHeight: 96, paddingTop: 12, textAlignVertical: 'top', borderWidth: 0, paddingHorizontal: 0 }} />
        {!st.text && st.drafts.length === 0 && (
          <View style={{ gap: 8 }}>
            {EXAMPLES.map((x) => (
              <Pressable key={x} accessibilityRole="button" accessibilityLabel={tr(`Example: ${x}`, `Ejemplo: ${x}`)} onPress={() => captureStore.set({ text: x })} style={{ borderWidth: 1, borderColor: c.border, borderRadius: 12, padding: 10 }}>
                <T variant="footnote" color="textSecondary">{x}</T>
              </Pressable>
            ))}
          </View>
        )}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ShieldCheck size={14} color={c.positive} />
          <T variant="caption" color="textTertiary" style={{ flex: 1 }}>{tr('Read on this device. Nothing is sent anywhere.', 'Se lee en este dispositivo. No se envía nada a ningún lado.')}</T>
        </View>
        <Button testID="capture-read" title={reading ? tr('Reading…', 'Leyendo…') : tr('Prepare', 'Preparar')} busy={reading} disabled={!st.text.trim()} onPress={() => void read()} />
        <OffNote on={!st.text.trim()} keep testID="capture-why" align="center">{WHY_OFF.prepare()}</OffNote>
      </View>

      {st.error && (
        <View accessibilityRole="alert" style={{ backgroundColor: c.negativeSoft, borderRadius: 12, padding: 12, gap: 8 }}>
          <T color="negative">{st.error}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button small kind="secondary" title={tr('Try again', 'Intentar de nuevo')} onPress={() => void read()} />
            <Button small kind="ghost" title={tr('Add manually', 'Agregar a mano')} onPress={onAddManually} />
          </View>
        </View>
      )}
      {st.notUnderstood.length > 0 && (
        <T variant="footnote" color="textSecondary" testID="not-understood">{tr(`No amount found in ${st.notUnderstood.map((x) => `“${x}”`).join(', ')}. Add the amount and prepare again, or add it manually.`, `No se encontró un monto en ${st.notUnderstood.map((x) => `“${x}”`).join(', ')}. Agrega el monto y prepara otra vez, o agrégalo manualmente.`)}</T>
      )}

      {st.drafts.length > 0 && (
        <View style={{ gap: 12 }}>
          <View testID="capture-summary" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <T style={{ fontFamily: FONT.semibold }}>{tr(`${st.drafts.length} draft${st.drafts.length === 1 ? '' : 's'}`, `${st.drafts.length} ${st.drafts.length === 1 ? 'borrador' : 'borradores'}`)}</T>
            {totals.out > 0 && <T color="textSecondary">{tr(`${formatCents(totals.out, cur)} out`, `${formatCents(totals.out, cur)} salen`)}</T>}
            {totals.in > 0 && <T color="positive">{tr(`${formatCents(totals.in, cur)} in`, `${formatCents(totals.in, cur)} entran`)}</T>}
            {totals.moved > 0 && <T color="textSecondary">{tr(`${formatCents(totals.moved, cur)} moved`, `${formatCents(totals.moved, cur)} movidos`)}</T>}
          </View>
          <T variant="caption" color="textTertiary">{tr('Drafts don’t change your balances, budget or Safe to Spend until you approve them.', 'Los borradores no cambian tus saldos, tu presupuesto ni Disponible para gastar hasta que los apruebes.')}</T>
          {batch.notes.map((n) => (
            <View key={n} testID="capture-batch-note" style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.surfaceMuted, borderRadius: 10, padding: 10 }}>
              <Info size={14} color={c.textSecondary} />
              <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{n}</T>
            </View>
          ))}
          <LeavingRows gap={12} rows={st.drafts.map((d) => ({ key: d.id, node: (
            <DraftCard d={d} issues={draftCardIssues(reviews.get(d.id)!, d.id, batch)} data={data} ctx={ctx} today={today} cur={cur} busy={saving || !!disabled} off={!!disabled}
              onChange={(p) => update(d.id, p)} onRemove={() => captureStore.set((s) => ({ drafts: s.drafts.filter((x) => x.id !== d.id) }))} onApprove={() => void doApprove([d.id])} />
          ) }))} />
          <Button testID="approve-all" title={ready.length === st.drafts.length ? tr(`Approve all ${ready.length}`, `Aprobar los ${ready.length}`) : tr(`Approve ${ready.length} ready`, `Aprobar ${ready.length} listos`)} disabled={ready.length === 0 || saving || disabled} busy={saving} onPress={() => void doApprove(ready.map((d) => d.id))} />
          <OffNote on={!!disabled || ready.length === 0} testID="none-ready" align="center">{disabled ? NOT_IN_SAMPLE() : WHY_OFF.noneReady()}</OffNote>
          <Button kind="ghost" title={tr('Discard all', 'Descartar todo')} onPress={() => captureStore.set({ drafts: [], notUnderstood: [], error: null })} />
        </View>
      )}
      {saved > 0 && st.drafts.length === 0 && (
        <Arrive style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.positiveSoft, borderRadius: 12, padding: 12 }}>
          <DoneTick size={18} color={c.positive} />
          <T color="positive" testID="capture-saved">{tr(`Saved ${saved} transaction${saved === 1 ? '' : 's'} from Capture.`, `${saved === 1 ? 'Se guardó 1 movimiento' : `Se guardaron ${saved} movimientos`} desde Capturar.`)}</T>
        </Arrive>
      )}
    </View>
  );
}

function DraftCard({ d, issues, data, ctx, today, cur, busy, off, onChange, onRemove, onApprove }: {
  d: CaptureDraft; issues: Issue[]; data: WorkspaceData; ctx: CaptureContext; today: string; cur: string; busy: boolean; /** Off in the sample. */ off: boolean;
  onChange: (p: Partial<CaptureDraft>) => void; onRemove: () => void; onApprove: () => void;
}) {
  const { c } = useTheme();
  const [amountText, setAmountText] = useState(d.amountCents === null ? '' : centsToDecimalString(d.amountCents));
  const blocking = issues.filter((i) => i.blocking);
  const notes = issues.filter((i) => !i.blocking);
  const accounts = data.accounts.filter((a) => !a.archived);
  const cats = data.categories.filter((x) => !x.archived && x.kind === (d.kind === 'income' ? 'income' : 'expense'));
  const label = d.merchant || KIND_LABEL[d.kind];

  return (
    <View testID="draft" accessibilityLabel={tr(`Draft: ${label}`, `Borrador: ${label}`)} style={{ backgroundColor: c.surface, borderRadius: radius.card, borderWidth: 1, borderColor: c.border, borderLeftWidth: 3, borderLeftColor: blocking.length ? c.warning : c.positive, padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <T variant="footnote" color={blocking.length ? 'warning' : 'positive'} style={{ fontFamily: FONT.semibold, flex: 1 }}>{blocking.length ? tr('Needs attention', 'Requiere atención') : tr('Ready', 'Listo')}</T>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(`Remove draft ${label}`, `Quitar borrador ${label}`)} onPress={onRemove} hitSlop={10}><Trash2 size={18} color={c.textTertiary} /></Pressable>
      </View>
      <T variant="footnote" color="textSecondary" style={{ fontStyle: 'italic' }}>“{d.sourceText}”</T>
      <Choices label={tr('Type', 'Tipo')} value={d.kind} options={(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => ({ value: k, label: d.role === 'card_payment' && k === 'transfer' ? tr('Card payment', 'Pago de tarjeta') : KIND_LABEL[k] }))}
        onChange={(kind) => onChange({ kind, kindUnclear: false, role: kind === 'transfer' ? d.role ?? 'transfer' : null, categoryId: kind === 'transfer' ? null : d.categoryId, splits: kind === 'expense' ? d.splits : [] })} />
      {d.kind !== 'transfer' && (
        <Field label={`${d.kind === 'income' ? tr('From', 'De') : tr('Merchant', 'Comercio')}${d.merchant && d.merchantSource ? ` · ${SOURCE[d.merchantSource]}` : ''}`}>
          <Input accessibilityLabel={tr('Merchant', 'Comercio')} value={d.merchant} onChangeText={(t) => onChange({ merchant: t, merchantSource: 'words' })} invalid={blocking.some((i) => i.field === 'merchant')} />
        </Field>
      )}
      <Field label={tr('Amount', 'Monto')}>
        <Input accessibilityLabel={tr('Amount', 'Monto')} keyboardType="decimal-pad" value={amountText} onChangeText={(v) => { setAmountText(v); const x = parseAmountInput(v, cur); onChange({ amountCents: x !== null && x > 0 ? x : null, approximate: false, currency: cur }); }} invalid={blocking.some((i) => i.field === 'amount')} />
        <AmountNote text={amountText} currency={cur} />
      </Field>
      <DateField label={tr(`Date${d.date && d.dateSource ? ` · ${SOURCE[d.dateSource]}` : ''}`, `Fecha${d.date && d.dateSource ? ` · ${SOURCE[d.dateSource]}` : ''}`)} value={d.date ?? today} onChange={(date) => onChange({ date, dateSource: 'words', dateAmbiguous: false, dateText: null })} />
      {/* Phase 4A.8 (N3): a confirmed returned card payment has no category (as in the Add form) */}
      {d.kind !== 'transfer' && d.splits.length === 0 && !chosenReturnOf(d, ctx) && (
        <Choices label={tr(`Category${d.categoryId && d.categorySource ? ` · ${SOURCE[d.categorySource]}` : ''}`, `Categoría${d.categoryId && d.categorySource ? ` · ${SOURCE[d.categorySource]}` : ''}`)} value={d.categoryId} options={cats.map((x) => ({ value: x.id, label: x.name }))} onChange={(v) => onChange({ categoryId: v, categorySource: 'words', categoryWords: null })} />
      )}
      {d.splits.map((s, i) => (
        <Choices key={i} label={`${s.label || tr(`Part ${i + 1}`, `Parte ${i + 1}`)} · ${formatCents(s.amountCents, cur)}`} value={s.categoryId} options={cats.map((x) => ({ value: x.id, label: x.name }))}
          onChange={(v) => onChange({ splits: d.splits.map((x, j) => (j === i ? { ...x, categoryId: v } : x)) })} />
      ))}
      <Choices label={d.kind === 'transfer' ? tr('From account', 'Desde la cuenta') : tr(`Account${d.accountId && d.accountSource ? ` · ${SOURCE[d.accountSource]}` : ''}`, `Cuenta${d.accountId && d.accountSource ? ` · ${SOURCE[d.accountSource]}` : ''}`)} value={d.accountId} options={accounts.map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => onChange({ accountId: v, accountSource: 'words', accountWords: null })} />
      {d.kind === 'transfer' && (
        <Choices label={d.role === 'card_payment' ? tr('Card paid', 'Tarjeta pagada') : tr('To account', 'A la cuenta')} value={d.toAccountId} options={accounts.filter((a) => a.id !== d.accountId).map((a) => ({ value: a.id, label: a.name }))} onChange={(v) => onChange({ toAccountId: v, toAccountWords: null })} />
      )}
      <ReturnCheck d={d} data={data} ctx={ctx} cur={cur} onChange={onChange} />
      <OccurrenceCheck d={d} ctx={ctx} onChange={onChange} />
      {blocking.map((i) => (
        <View key={i.code} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.warningSoft, borderRadius: 10, padding: 10 }}>
          <AlertTriangle size={14} color={c.warning} />
          <T variant="footnote" color="warning" style={{ flex: 1 }}>{i.message}</T>
          {i.confirmable && <Button small kind="secondary" title={i.code === 'duplicate' ? tr('Keep it', 'Mantenerlo') : tr('Confirm', 'Confirmar')} onPress={() => onChange({ acknowledged: [...d.acknowledged, i.code] })} />}
        </View>
      ))}
      {notes.map((i) => (
        <View key={i.code} style={{ flexDirection: 'row', gap: 8, alignItems: 'center', backgroundColor: c.surfaceMuted, borderRadius: 10, padding: 10 }}>
          <Info size={14} color={c.textSecondary} />
          <T variant="footnote" color="textSecondary" style={{ flex: 1 }}>{i.message}</T>
        </View>
      ))}
      <Button small kind="secondary" title={tr('Approve', 'Aprobar')} accessibilityLabel={tr(`Approve ${label}`, `Aprobar ${label}`)} disabled={blocking.length > 0 || busy} onPress={onApprove} />
      <OffNote on={off} testID="off-draft" align="center">{NOT_IN_SAMPLE()}</OffNote>
    </View>
  );
}

/** Phase 4A.7: the returned-card-payment decision for money coming in (same choice as the Add form and the web app). */
/** Phase 9A: link a draft to the scheduled payment it records (as the web Capture and the Add form). */
function OccurrenceCheck({ d, ctx, onChange }: { d: CaptureDraft; ctx: CaptureContext; onChange: (p: Partial<CaptureDraft>) => void }) {
  const { occurrence, suggestion, stale } = draftOccurrenceLink(d, ctx);
  if (!suggestion && !stale) return null;
  return (
    <View testID="capture-occurrence" style={{ gap: 6 }}>
      {suggestion && (
        <CheckRow
          label={captureOccurrenceText(suggestion.occurrence, formatShortDate(suggestion.occurrence.date))}
          {...(suggestion.strong ? {} : { hint: OCCURRENCE_WEAK_HINT })}
          value={!!occurrence}
          onChange={(v) => onChange({ occurrenceChoice: v ? suggestion.occurrence.key : 'none' })}
        />
      )}
      {stale && !suggestion && <Button small kind="secondary" title={CAPTURE_OCCURRENCE_CLEAR} testID="capture-occurrence-clear" onPress={() => onChange({ occurrenceChoice: 'none' })} style={{ alignSelf: 'flex-start', minHeight: 44 }} />}
    </View>
  );
}

function ReturnCheck({ d, data, ctx, cur, onChange }: { d: CaptureDraft; data: WorkspaceData; ctx: CaptureContext; cur: string; onChange: (p: Partial<CaptureDraft>) => void }) {
  const { c } = useTheme();
  const suggested = draftReturnOptions(d, ctx);
  const options = d.askReturn ? draftReturnOptions(d, ctx, true) : suggested;
  const chosen = chosenReturnOf(d, ctx);
  if (options.length === 0) {
    return !d.askReturn && draftReturnOptions(d, ctx, true).length > 0
      ? <Pressable testID="capture-return-ask" accessibilityRole="button" onPress={() => onChange({ askReturn: true })}><T variant="footnote" color="accent">{RETURN_ASK_LINK}</T></Pressable>
      : null;
  }
  const opt = (id: string, label: string) => (
    <Pressable key={id} testID={`capture-return-${id}`} accessibilityRole="radio" accessibilityState={{ checked: d.returnChoice === id }} accessibilityLabel={label} onPress={() => onChange({ returnChoice: id })}
      style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: d.returnChoice === id ? c.accent : c.border, backgroundColor: d.returnChoice === id ? c.accentSoft : c.surface }}>
      <T variant="footnote" style={{ flex: 1 }}>{label}</T>
    </Pressable>
  );
  return (
    <View testID="capture-return-check" accessibilityRole="radiogroup" accessibilityLabel={RETURN_CHECK_TITLE} style={{ gap: 8 }}>
      <T variant="footnote" style={{ fontFamily: FONT.semibold }}>{RETURN_CHECK_TITLE}</T>
      {options.map((m) => opt(m.txId, matchOptionView(m, d.amountCents ?? 0, data, cur).label))}
      {opt('separate', RETURN_SEPARATE_LABEL)}
      <T variant="caption" color="textSecondary" testID={chosen ? 'capture-return-note' : undefined}>{chosen ? matchOptionView(chosen, d.amountCents ?? 0, data, cur).note : RETURN_DECIDE_HINT.replace(tr('Close without saving and decide later', 'Cierra sin guardar y decide después'), tr('Leave this draft and decide later', 'Deja este borrador y decide después'))}</T>
    </View>
  );
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  EXAMPLES = EXAMPLES__();
  KIND_LABEL = KIND_LABEL__();
  SOURCE = SOURCE__();
});
