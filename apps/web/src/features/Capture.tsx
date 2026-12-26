import { OffNote } from '../ui/OffNote';
import { NameCount } from '../ui/NameCount';
import { AlertTriangle, ArrowRight, Check, CircleAlert, Info, PenLine, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { DoneTick } from '../ui/DoneTick';
import { NotInSample } from '../ui/NotInSample';
import { MovingRow, Rows } from '../ui/Unfold';
import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { batchAccountNote, CAPTURE_OCCURRENCE_CLEAR, captureOccurrenceText, captureTotals, chosenReturnOf, draftOccurrenceLink, draftCardIssues, draftReturnOptions, localInterpreter, parseDrafts, reviewDraft, toCaptureItem, type CaptureContext, type CaptureDraft, type DraftKind, type DraftSplit, type Issue } from '@clarity/capture';
import { capturedStill, matchOptionView, saveCaptured, type CapturedBatch } from '@clarity/data';
import { centsToDecimalString, formatCents, formatShortDate, OCCURRENCE_WEAK_HINT, parseAmountInput, RETURN_ASK_LINK, RETURN_CHECK_TITLE, RETURN_DECIDE_HINT, RETURN_SEPARATE_LABEL, type WorkspaceData, tr, WHY_OFF } from '@clarity/shared';
import { Link } from '../lib/router';
import { captureStore } from '../state/capture';
import { useHandoffOnce } from '../state/ask';
import { captureTextWith } from '@clarity/ask';
import { useUndo } from '../state/changes';
import { useData, useRun, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { AmountInput } from '../ui/AmountInput';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/Toast';
import { CategorySelect } from './AddTransaction';

const MAX_CHARS = 4000;
// Phase 20b: examples in the app's language (Capture reads Spanish entries too; see packages/capture/src/spanish.ts)
const EXAMPLES = (): string[] => [
  tr('Yesterday I spent $45 at Walmart on groceries, $18 at Starbucks for coffee, and today I paid $65 for gas at Shell.', 'Ayer gasté $45 en Walmart en supermercado, $18 en Starbucks en café, y hoy pagué $65 de gasolina en Shell.'),
  tr('Received my paycheck of $1,850 today.', 'Hoy recibí mi sueldo de $1,850.'),
  tr('Paid $300 toward my credit card today.', 'Hoy pagué $300 a mi tarjeta de crédito.'),
  tr('I spent $120 at Costco today: $70 groceries, $30 household supplies, and $20 personal care.', 'Hoy gasté $120 en Costco: $70 de supermercado, $30 de artículos para el hogar y $20 de cuidado personal.'),
];
const KIND_LABEL: Record<DraftKind, string> = {
  get expense() { return tr('Expense', 'Gasto'); }, get income() { return tr('Income', 'Ingreso'); }, get refund() { return tr('Refund', 'Reembolso'); }, get transfer() { return tr('Transfer', 'Transferencia'); },
};
const SOURCE_LABEL: Record<string, string> = {
  get words() { return tr('from your words', 'según tus palabras'); }, get memory() { return tr('you used this before', 'lo usaste antes'); }, get rule() { return tr('suggested', 'sugerido'); },
  get default() { return tr('your default', 'tu predeterminado'); }, get carried() { return tr('from earlier in your message', 'de antes en tu mensaje'); }, get later() { return tr('from later in your sentence', 'de más adelante en tu frase'); },
  get none() { return tr('not mentioned', 'no mencionado'); }, get description() { return tr('your words', 'tus palabras'); },
};

export function captureContext(data: WorkspaceData, today: string): CaptureContext {
  return { today, currency: data.settings.baseCurrency, categories: data.categories, accounts: data.accounts, defaultAccountId: data.settings.defaultAccountId, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions };
}

/** Clarity Capture: describe what you spent; review drafts; approve. Nothing is saved before approval. */
export function CapturePage() {
  const data = useData();
  const { today } = useSession();
  const { demo, store } = useStore();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const ui = useUi();
  const st = useSyncExternalStore(captureStore.subscribe, captureStore.get);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const ctx = useMemo(() => captureContext(data, today), [data, today]);
  // Phase 7D: a sentence handed over from Ask goes into the text box as it was written; nothing is read or saved until
  // the user presses Read and approves the drafts.
  const handoff = useHandoffOnce('capture');
  const handedOver = useRef(false);
  useEffect(() => {
    if (!handoff || handedOver.current) return;
    handedOver.current = true;
    captureStore.set((s) => ({ text: captureTextWith(s.text, handoff.text), error: null }));
    area.current?.focus();
  }, [handoff]);
  const cur = data.settings.baseCurrency;

  const reviews = useMemo(() => new Map(st.drafts.map((d) => [d.id, reviewDraft(d, ctx)])), [st.drafts, ctx]);
  const ready = st.drafts.filter((d) => !reviews.get(d.id)!.some((i) => i.blocking));
  const attention = st.drafts.length - ready.length;
  const batch = useMemo(() => batchAccountNote(st.drafts, reviews, ctx), [st.drafts, reviews, ctx]);
  const totals = captureTotals(st.drafts);

  const read = async () => {
    const text = st.text.trim();
    if (!text) { area.current?.focus(); return; }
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
      // Never lose what was typed.
      captureStore.set({ error: tr('Something went wrong while reading that. Your text is still here: try again, or add it manually.', 'Algo salió mal al leerlo. Tu texto sigue aquí: inténtalo de nuevo o agrégalo a mano.') });
    } finally {
      setReading(false);
    }
  };

  const update = (id: string, patch: Partial<CaptureDraft>) => captureStore.set((s) => ({ drafts: s.drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)) }));
  const remove = (id: string) => captureStore.set((s) => ({ drafts: s.drafts.filter((d) => d.id !== id) }));

  const working = useRef(false); // at once: the button only knows after the page is drawn again
  const approve = async (ids: string[]) => {
    const chosen = captureStore.get().drafts.filter((d) => ids.includes(d.id));
    const inputs = chosen.map((d) => toCaptureItem(d, ctx));
    if (working.current || inputs.some((x) => !x) || inputs.length === 0) return;
    working.current = true;
    setSaving(true);
    const batch: CapturedBatch<CaptureDraft> = { drafts: chosen, ids: [] };
    // Phase 4A.7: a draft confirmed as a returned card payment is recorded as that return, not as income
    const r = await run((c) => { const x = saveCaptured(c, inputs.map((y) => y!)); batch.ids = x.ids; return x; }, { undoLabel: tr(`Captured ${inputs.length}`, `Se capturaron ${inputs.length}`) });
    working.current = false;
    setSaving(false);
    if (!r.ok) {
      captureStore.set({ error: tr(`Nothing was saved: ${r.errors.map((e) => e.message).join(' ')} Your drafts are still here.`, `No se guardó nada: ${r.errors.map((e) => e.message).join(' ')} Tus borradores siguen aquí.`) });
      return;
    }
    captureStore.set((s) => ({ drafts: s.drafts.filter((d) => !ids.includes(d.id)), error: null, saved: [...s.saved, batch] }));
    const undo = undoLast();
    toast({
      done: true, message: inputs.length === 1 ? tr('Saved 1 transaction', 'Se guardó 1 movimiento') : tr(`Saved ${inputs.length} transactions`, `Se guardaron ${inputs.length} movimientos`),
      action: { label: tr('Undo', 'Deshacer'), run: async () => { const said = await undo(); if (!capturedStill([batch], store.data.transactions)) captureStore.back(batch); return said; } },
    });
  };
  const saved = useMemo(() => capturedStill(st.saved, data.transactions), [st.saved, data.transactions]);

  return (
    <div data-draft={st.drafts.length > 0 || undefined} data-unsaved={st.text.trim() ? 'reload' : undefined} className="capture">
      <div className="page-head">
        <div>
          <h1>{tr('Clarity Capture', 'Clarity Capture')}</h1>
          <div className="sub muted t-callout">{tr('Say what you spent. Clarity sorts it.', 'Di lo que gastaste. Clarity lo ordena.')}</div>
        </div>
      </div>

      <section className="card capture-input" aria-labelledby="cap-label">
        <label id="cap-label" htmlFor="cap-text" className="sr-only">{tr('Describe what you spent, earned or paid', 'Describe lo que gastaste, ganaste o pagaste')}</label>
        <textarea
          id="cap-text"
          ref={area}
          className="capture-text"
          value={st.text}
          onChange={(e) => captureStore.set({ text: e.target.value, error: null })}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void read(); } }}
          placeholder={tr('Tell me what you spent, earned, or paid today…', 'Cuéntame lo que gastaste, ganaste o pagaste hoy…')}
          rows={3}
          maxLength={MAX_CHARS + 500}
          autoFocus
          data-testid="capture-text"
        />
        {!st.text && st.drafts.length === 0 && (
          <div className="capture-examples" aria-label={tr('Examples', 'Ejemplos')}>
            {EXAMPLES().map((x) => <button key={x} type="button" className="chip" onClick={() => { captureStore.set({ text: x }); area.current?.focus(); }}>{x}</button>)}
          </div>
        )}
        <div className="capture-foot">
          <span className="capture-privacy"><ShieldCheck size={14} aria-hidden /> {tr('Read on this device. Nothing is sent anywhere.', 'Se lee en este dispositivo. No se envía nada a ningún lado.')}</span>
          <span className="spacer" />
          <button type="button" className="btn btn-primary" onClick={() => void read()} disabled={reading || !st.text.trim()} aria-describedby={st.text.trim() ? undefined : 'capture-why'} aria-busy={reading} data-testid="capture-read">
            {reading ? <><Spinner /> {tr('Reading…', 'Leyendo…')}</> : <><Sparkles size={15} aria-hidden /> {tr('Prepare', 'Preparar')}</>}
          </button>
        </div>
        <OffNote id="capture-why" on={!st.text.trim()} keep>{WHY_OFF.prepare()}</OffNote>
      </section>

      {st.error && (
        <div className="capture-error" role="alert">
          <CircleAlert size={18} aria-hidden />
          <div className="grow">{st.error}</div>
          <button className="btn btn-secondary btn-sm" onClick={() => void read()}>{tr('Try again', 'Intentar de nuevo')}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => ui.openAdd()}><PenLine size={14} /> {tr('Add manually', 'Agregar a mano')}</button>
        </div>
      )}
      {st.notUnderstood.length > 0 && (
        <div className="callout capture-missed" role="status">
          <Info size={15} aria-hidden /> {tr('No amount found in', 'No se encontró un monto en')} {st.notUnderstood.map((x) => `“${x}”`).join(', ')}{tr('. Add the amount and prepare again, or add it manually.', '. Agrega el monto y vuelve a preparar, o agrégalo a mano.')}
        </div>
      )}

      <Rows>{st.drafts.length > 0 && (
        <MovingRow key="drafts" className="capture-drafts">
          <div className="capture-bar" data-testid="capture-summary">
            <div className="capture-totals">
              <strong>{tr(`${st.drafts.length} draft${st.drafts.length === 1 ? '' : 's'}`, `${st.drafts.length} borrador${st.drafts.length === 1 ? '' : 'es'}`)}</strong>
              {totals.out > 0 && <span>{tr(`${formatCents(totals.out, cur)} out`, `${formatCents(totals.out, cur)} salen`)}</span>}
              {totals.in > 0 && <span className="pos">{tr(`${formatCents(totals.in, cur)} in`, `${formatCents(totals.in, cur)} entran`)}</span>}
              {totals.moved > 0 && <span>{tr(`${formatCents(totals.moved, cur)} moved between accounts`, `${formatCents(totals.moved, cur)} movidos entre cuentas`)}</span>}
              {attention > 0 && <span className="warn"><AlertTriangle size={13} aria-hidden /> {attention} {tr('need', 'requieren')}{attention === 1 ? 's' : ''} {tr('attention', 'atención')}</span>}
            </div>
            <span className="spacer" />
            <button className="btn btn-ghost btn-sm" onClick={() => captureStore.set({ drafts: [], notUnderstood: [], error: null })}>{tr('Discard all', 'Descartar todo')}</button>
            <button className="btn btn-primary" disabled={ready.length === 0 || saving || demo} aria-describedby={demo ? 'off-approve' : ready.length === 0 ? 'none-ready' : undefined} aria-busy={saving} onClick={() => void approve(ready.map((d) => d.id))} data-testid="approve-all">
              {saving ? <Spinner /> : <Check size={15} />} {ready.length === st.drafts.length ? tr(`Approve all ${ready.length}`, `Aprobar los ${ready.length}`) : tr(`Approve ${ready.length} ready`, `Aprobar ${ready.length} listos`)}
            </button>
          </div>
          {demo && <p className="off-note" id="off-approve">{tr('Not available in sample data. In your own budget, Approve saves these drafts.', 'No disponible en los datos de ejemplo. En tu propio presupuesto, Aprobar guarda estos borradores.')}</p>}
          {!demo && <OffNote id="none-ready" on={ready.length === 0}>{WHY_OFF.noneReady()}</OffNote>}
          <p className="hint capture-note">{tr('Drafts don’t change your balances, budget or Safe to Spend until you approve them.', 'Los borradores no cambian tus saldos, tu presupuesto ni Disponible para gastar hasta que los apruebes.')}</p>
          {batch.notes.map((n) => <p key={n} className="callout capture-batch-note" data-testid="capture-batch-note"><Info size={14} aria-hidden /> {n}</p>)}
          <div className="capture-list">
            <Rows>{st.drafts.map((d) => (
              <MovingRow key={d.id}><DraftCard d={d} issues={draftCardIssues(reviews.get(d.id)!, d.id, batch)} data={data} ctx={ctx} cur={cur} saving={saving || demo}
                onChange={(p) => update(d.id, p)} onRemove={() => remove(d.id)} onApprove={() => void approve([d.id])} /></MovingRow>
            ))}</Rows>
          </div>
        </MovingRow>
      )}</Rows>

      {saved > 0 && st.drafts.length === 0 && (
        <div className="capture-done arrive-in" role="status" data-testid="capture-saved">
          <DoneTick size={18} /> {saved === 1 ? tr('Saved 1 transaction from Capture.', 'Se guardó 1 movimiento desde Capture.') : tr(`Saved ${saved} transactions from Capture.`, `Se guardaron ${saved} movimientos desde Capture.`)} <Link to="/transactions">{tr('View transactions', 'Ver movimientos')} <ArrowRight size={13} /></Link>
        </div>
      )}
    </div>
  );
}

function DraftCard({ d, issues, data, ctx, cur, saving, onChange, onRemove, onApprove }: {
  d: CaptureDraft; issues: Issue[]; data: WorkspaceData; ctx: CaptureContext; cur: string; saving: boolean;
  onChange: (p: Partial<CaptureDraft>) => void; onRemove: () => void; onApprove: () => void;
}) {
  const { demo } = useStore();
  const [amountText, setAmountText] = useState(d.amountCents === null ? '' : centsToDecimalString(d.amountCents));
  const blocking = issues.filter((i) => i.blocking);
  const notes = issues.filter((i) => !i.blocking);
  const accounts = data.accounts.filter((a) => !a.archived);
  const has = (field: Issue['field']) => blocking.some((i) => i.field === field);
  const label = d.merchant || KIND_LABEL[d.kind];
  const ack = (code: Issue['code']) => onChange({ acknowledged: [...d.acknowledged, code] });

  return (
    <article className={`draft ${blocking.length ? 'needs' : 'ready'}`} aria-label={tr(`Draft: ${label}`, `Borrador: ${label}`)} data-testid="draft">
      <header className="draft-head">
        <select className="draft-kind" aria-label={tr('Type', 'Tipo')} value={d.kind} onChange={(e) => {
          const kind = e.target.value as DraftKind;
          onChange({ kind, kindUnclear: false, role: kind === 'transfer' ? d.role ?? 'transfer' : null, categoryId: kind === 'transfer' ? null : d.categoryId, splits: kind === 'expense' ? d.splits : [] });
        }}>
          {(Object.keys(KIND_LABEL) as DraftKind[]).map((k) => <option key={k} value={k}>{d.role === 'card_payment' && k === 'transfer' ? tr('Card payment', 'Pago de tarjeta') : KIND_LABEL[k]}</option>)}
        </select>
        <span className={`draft-status ${blocking.length ? 'warn' : 'pos'}`}>{blocking.length ? <><AlertTriangle size={13} /> {tr('Needs attention', 'Requiere atención')}</> : <><Check size={13} /> {tr('Ready', 'Listo')}</>}</span>
        <span className="spacer" />
        <button className="icon-btn" aria-label={tr(`Remove draft ${label}`, `Quitar el borrador ${label}`)} onClick={onRemove}><Trash2 size={16} /></button>
      </header>
      <blockquote className="draft-source">“{d.sourceText}”</blockquote>

      <div className="draft-grid">
        {d.kind !== 'transfer' && (
          <Cell label={d.kind === 'income' ? tr('From', 'De') : tr('Merchant', 'Comercio')} hint={d.merchant ? SOURCE_LABEL[d.merchantSource ?? ''] : undefined} invalid={has('merchant')}>
            {(id) => <div className="name-field"><input id={id} className="input" value={d.merchant} onChange={(e) => onChange({ merchant: e.target.value, merchantSource: 'words' })} aria-invalid={has('merchant')} /><NameCount value={d.merchant} /></div>}
          </Cell>
        )}
        <Cell label={tr('Amount', 'Monto')} hint={d.approximate && !d.acknowledged.includes('amount_approx') ? tr('approximate', 'aproximado') : undefined} invalid={has('amount') || has('currency')}>
          {(id) => <AmountInput id={id} value={amountText} currency={cur} aria-invalid={has('amount')} onChange={(v) => {
            setAmountText(v);
            const c = parseAmountInput(v, cur);
            onChange({ amountCents: c !== null && c > 0 ? c : null, approximate: false, currency: cur });
          }} />}
        </Cell>
        <Cell label={tr('Date', 'Fecha')} hint={d.date ? SOURCE_LABEL[d.dateSource ?? ''] : undefined} invalid={has('date')}>
          {(id) => <input id={id} className="input" type="date" value={d.date ?? ''} aria-invalid={has('date')} onChange={(e) => onChange({ date: e.target.value || null, dateSource: 'words', dateAmbiguous: false, dateText: null })} />}
        </Cell>
        {/* Phase 4A.8 (N3): a confirmed returned card payment has no category (as in the Add form) */}
        {d.kind !== 'transfer' && d.splits.length === 0 && !chosenReturnOf(d, ctx) && (
          <Cell label={tr('Category', 'Categoría')} hint={d.categoryId ? SOURCE_LABEL[d.categorySource ?? ''] : undefined}>
            {(id) => <CategorySelect id={id} value={d.categoryId} kind={d.kind === 'income' ? 'income' : 'expense'} onChange={(v) => onChange({ categoryId: v, categorySource: 'words', categoryWords: null })} />}
          </Cell>
        )}
        <Cell label={d.kind === 'transfer' ? tr('From account', 'Desde la cuenta') : tr('Account', 'Cuenta')} hint={d.accountId ? SOURCE_LABEL[d.accountSource ?? ''] : undefined} invalid={has('account')}>
          {(id) => (
            <select id={id} className="select" value={d.accountId ?? ''} aria-invalid={has('account')} onChange={(e) => onChange({ accountId: e.target.value || null, accountSource: 'words', accountWords: null })}>
              <option value="">{tr('Choose…', 'Elegir…')}</option>
              {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </Cell>
        {d.kind === 'transfer' && (
          <Cell label={d.role === 'card_payment' ? tr('Card paid', 'Tarjeta pagada') : tr('To account', 'A la cuenta')} invalid={has('toAccount')}>
            {(id) => (
              <select id={id} className="select" value={d.toAccountId ?? ''} aria-invalid={has('toAccount')} onChange={(e) => onChange({ toAccountId: e.target.value || null, toAccountWords: null })}>
                <option value="">{tr('Choose…', 'Elegir…')}</option>
                {accounts.filter((a) => a.id !== d.accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </select>
            )}
          </Cell>
        )}
      </div>

      {d.splits.length > 0 && (
        <div className="draft-splits" role="group" aria-label={tr('Split into categories', 'Dividir en categorías')}>
          <div className="t-footnote muted">{tr(`Split into ${d.splits.length} categories (one transaction)`, `Dividir en ${d.splits.length} categorías (un movimiento)`)}</div>
          {d.splits.map((s, i) => (
            <SplitPart key={i} s={s} name={s.label || tr(`Part ${i + 1}`, `Parte ${i + 1}`)} cur={cur} onChange={(p) => onChange({ splits: d.splits.map((x, j) => (j === i ? { ...x, ...p } : x)) })} />
          ))}
        </div>
      )}

      <ReturnCheck d={d} data={data} ctx={ctx} cur={cur} onChange={onChange} />
      <OccurrenceCheck d={d} ctx={ctx} onChange={onChange} />

      {(blocking.length > 0 || notes.length > 0) && (
        <ul className="draft-issues" id={`needs-${d.id}`}>
          {blocking.map((i) => (
            <li key={i.code} className="blocking">
              <AlertTriangle size={14} aria-hidden /> <span className="grow">{i.message}</span>
              {i.confirmable && <button className="btn btn-secondary btn-sm" onClick={() => ack(i.code)}>{i.code === 'duplicate' ? tr('Keep it', 'Mantenerlo') : tr('Confirm', 'Confirmar')}</button>}
            </li>
          ))}
          {notes.map((i) => <li key={i.code} className="note"><Info size={14} aria-hidden /> <span className="grow">{i.message}</span></li>)}
        </ul>
      )}

      <footer className="draft-foot">
        <NotInSample id={`off-${d.id}`} />
        <button aria-describedby={demo ? `off-${d.id}` : blocking.length > 0 ? `needs-${d.id}` : undefined} className="btn btn-secondary btn-sm" disabled={blocking.length > 0 || saving} onClick={onApprove}>
          <Check size={14} /> {tr('Approve', 'Aprobar')}
        </button>
      </footer>
    </article>
  );
}

/** One part of a split: its amount and category (Phase 62, review M9: the amount can be corrected here). An amount that can't be read counts as 0, which blocks approving. */
function SplitPart({ s, name, cur, onChange }: { s: DraftSplit; name: string; cur: string; onChange: (p: Partial<DraftSplit>) => void }) {
  const [text, setText] = useState(centsToDecimalString(s.amountCents, cur));
  return (
    <div className="split-line">
      <span className="split-label">{name}</span>
      <AmountInput value={text} currency={cur} aria-label={tr(`Amount for ${name}`, `Monto de ${name}`)} aria-invalid={s.amountCents <= 0} onChange={(v) => { setText(v); onChange({ amountCents: parseAmountInput(v, cur) ?? 0 }); }} data-testid="split-amount" />
      <CategorySelect value={s.categoryId} kind="expense" label={tr(`Category for ${name}`, `Categoría de ${name}`)} onChange={(v) => onChange({ categoryId: v })} />
    </div>
  );
}

/**
 * Phase 9A: a draft that records a scheduled payment can be linked to it (the Add form's rule and wording): a strong
 * suggestion is ticked, a weak one never is; the user can tick or untick it. A choice that can't be made any more is
 * reported (blocking) and can be cleared here.
 */
function OccurrenceCheck({ d, ctx, onChange }: { d: CaptureDraft; ctx: CaptureContext; onChange: (p: Partial<CaptureDraft>) => void }) {
  const { occurrence, suggestion, stale } = draftOccurrenceLink(d, ctx);
  if (!suggestion && !stale) return null;
  return (
    <div className="draft-occurrence">
      {suggestion && (
        <label className="check callout" data-testid="capture-occurrence">
          <input type="checkbox" checked={!!occurrence} onChange={(e) => onChange({ occurrenceChoice: e.target.checked ? suggestion.occurrence.key : 'none' })} />
          <span>{captureOccurrenceText(suggestion.occurrence, formatShortDate(suggestion.occurrence.date))}{!suggestion.strong && <span className="hint" data-testid="capture-occurrence-weak"> {OCCURRENCE_WEAK_HINT}</span>}</span>
        </label>
      )}
      {stale && !suggestion && <button className="btn btn-secondary btn-sm" data-testid="capture-occurrence-clear" onClick={() => onChange({ occurrenceChoice: 'none' })}>{CAPTURE_OCCURRENCE_CLEAR}</button>}
    </div>
  );
}

/**
 * Phase 4A.7: money coming in that could be a returned card payment: the same choice as the Add form (the payment,
 * how much of it, or "separate income"). Nothing is chosen for the user; the draft can't be approved until they choose.
 */
function ReturnCheck({ d, data, ctx, cur, onChange }: { d: CaptureDraft; data: WorkspaceData; ctx: CaptureContext; cur: string; onChange: (p: Partial<CaptureDraft>) => void }) {
  const name = useId();
  const suggested = draftReturnOptions(d, ctx);
  const options = d.askReturn ? draftReturnOptions(d, ctx, true) : suggested;
  const chosen = chosenReturnOf(d, ctx);
  const anyPossible = !d.askReturn && suggested.length === 0 && draftReturnOptions(d, ctx, true).length > 0;
  if (options.length === 0) return anyPossible ? <button type="button" className="btn-link" onClick={() => onChange({ askReturn: true })} data-testid="capture-return-ask">{RETURN_ASK_LINK}</button> : null;
  return (
    <div className="callout" role="radiogroup" aria-label={RETURN_CHECK_TITLE} data-testid="capture-return-check">
      <strong>{RETURN_CHECK_TITLE}</strong>
      {options.map((m) => (
        <label key={m.txId} className="check"><input type="radio" name={name} checked={d.returnChoice === m.txId} onChange={() => onChange({ returnChoice: m.txId })} /><span>{matchOptionView(m, d.amountCents ?? 0, data, cur).label}</span></label>
      ))}
      <label className="check"><input type="radio" name={name} checked={d.returnChoice === 'separate'} onChange={() => onChange({ returnChoice: 'separate' })} /><span>{RETURN_SEPARATE_LABEL}</span></label>
      {chosen ? <div className="hint" data-testid="capture-return-note">{matchOptionView(chosen, d.amountCents ?? 0, data, cur).note}</div> : <div className="hint">{RETURN_DECIDE_HINT.replace(tr('Close without saving and decide later', 'Cierra sin guardar y decide después'), tr('Leave this draft and decide later', 'Deja este borrador y decide después'))}</div>}
    </div>
  );
}

function Cell({ label, hint, invalid, children }: { label: string; hint?: string | undefined; invalid?: boolean; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className={`draft-cell ${invalid ? 'invalid' : ''}`}>
      <label htmlFor={id}>{label}{hint && <span className="draft-hint"> · {hint}</span>}</label>
      {children(id)}
    </div>
  );
}

