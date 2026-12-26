import { CalendarDays, LayoutGrid, NotebookPen, Wallet } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { addTransaction, QUICK_ADD_UI, quickAddView, quickCategories, quickShown, quickToFull, type QuickDraft, type TxInput } from '@clarity/data';
import { buildMerchantMemory, merchantKey } from '@clarity/engine';
import { formatCents, formatShortDate, shortName, TERMS, tr } from '@clarity/shared';
import { useMedia } from '../lib/media';
import { beforeSeen, settle, type Settled } from '../lib/clickThrough';
import { NameCount } from '../ui/NameCount';
import { useUndo } from '../state/changes';
import { useData, useRun, useSession } from '../state/session';
import type { AddPrefill } from '../state/ui';
import { AmountInput } from '../ui/AmountInput';
import { categoryColors } from '../ui/categoryColor';
import { Dialog } from '../ui/Dialog';
import { CategoryIcon } from '../ui/icons';
import { Segmented } from '../ui/Segmented';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/Toast';
import { KINDS } from './AddTransaction';

/**
 * Phase 30 (owner-approved): an expense on one screen: amount, category, Save. Account, date and notes are small buttons
 * that show what is already filled in. "More options", or another type, opens the full form with everything typed so far.
 * It keeps the full form's safeguards (data/quickAdd.ts): a possible duplicate, a scheduled payment, the balance date.
 */
export function QuickAddDialog({ onClose, onMore }: { onClose: () => void; onMore: (p: AddPrefill) => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const accounts = data.accounts.filter((a) => !a.archived);
  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [where, setWhere] = useState('');
  const [account, setAccount] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [link, setLink] = useState<boolean | null>(null);
  const [open, setOpen] = useState<null | 'account' | 'date' | 'notes'>(null);
  const [all, setAll] = useState(false);
  const [sure, setSure] = useState('');
  const asked = useRef<Settled>({ at: Infinity }); // since when the question about a duplicate can be read
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: 'amount' | 'category' | 'where' | 'form'; text: string } | null>(null);

  const FIRST = useMedia('(max-width: 479px)') ? 8 : 7; // with "All", three full rows of three, or two of four
  const cats = useMemo(() => quickCategories(data, today), [data, today]);
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const places = useMemo(() => {
    const names = new Set(data.categories.map((c) => c.name)); // a blank "Where?" was saved under its category's name
    return [...new Set(data.transactions.filter((t) => t.kind === 'expense' && t.merchant && !names.has(t.merchant)).map((t) => t.merchant))].slice(-200);
  }, [data.transactions, data.categories]);
  const memory = useMemo(() => buildMerchantMemory(data.transactions, merchantKey), [data.transactions]);
  const draft: QuickDraft = { amount, categoryId: picked, where, accountId: account, date, notes, link };
  const v = quickAddView(data, today, draft, memory);
  // Phase 62 (review M8): a message goes as soon as what it asks for is there
  const stale = error && error.field !== 'form' && v.problem?.field !== error.field;
  if (stale) setError(null);
  const shown = all ? cats : quickShown(cats, v.category, FIRST);
  const asking = !!v.duplicate && sure === v.key;

  // on a small screen a message at the end of the form can be out of view
  useEffect(() => { if (error || asking) document.querySelector('#qa-form [role=alert]')?.scrollIntoView({ block: 'center' }); }, [error, asking]);

  const save = async () => {
    if (v.problem) return setError(v.problem);
    setError(null);
    if (v.duplicate && !asking) { asked.current = settle(); return setSure(v.key); }
    if (v.duplicate && beforeSeen(asked.current)) return; // the same double-click: the question has not been read
    const label = `${shortName(v.merchant)} ${formatCents(-v.input.amountCents, cur, { sign: 'always' })}`;
    setBusy(true);
    const r = await run((ctx) => addTransaction(ctx, v.input), { undoLabel: label });
    setBusy(false);
    if (!r.ok) return setError({ field: 'form', text: r.errors.map((e) => e.message).join(' ') });
    toast({ done: true, message: `${tr('Added', 'Se agregó')} ${label}`, action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    onClose();
  };
  const full = (kind: TxInput['kind']) => onMore(quickToFull(data, v, draft, kind));
  const pill = (k: 'account' | 'date' | 'notes', icon: React.ReactNode, text: string, name: string) => (
    <button type="button" className={`qa-pill ${open === k ? 'on' : ''}`} aria-expanded={open === k} aria-label={`${name}: ${text}`} onClick={() => setOpen(open === k ? null : k)} data-testid={`qa-${k}`}>{icon}<span>{text}</span></button>
  );

  const message = error && <div className="error-text" role="alert" id="qa-why" data-testid="qa-error">{error.field === 'amount' && v.problem ? v.problem.text : error.text}</div>;

  return (
    <Dialog
      title={TERMS.addTransaction}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={() => full('expense')} style={{ marginRight: 'auto' }} data-testid="qa-more">{QUICK_ADD_UI.more}</button>
          <button type="submit" form="qa-form" className="btn btn-primary" disabled={busy} aria-busy={busy} data-testid="qa-save">{busy && <Spinner />}{asking ? tr('Save anyway', 'Guardar de todos modos') : tr('Save', 'Guardar')}</button>
        </>
      }
    >
      <form id="qa-form" className="qa" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Segmented label={tr('Type', 'Tipo')} value="expense" options={KINDS()} onChange={(k) => { if (k !== 'expense') full(k); }} block />
        <div className="qa-amount">
          <AmountInput value={amount} onChange={setAmount} currency={cur} large autoFocus aria-label={tr('Amount', 'Monto')} aria-invalid={error?.field === 'amount'} aria-describedby={error?.field === 'amount' ? 'qa-why' : undefined} explained={error?.field === 'amount'} data-testid="qa-amount" />
          {error?.field === 'amount' && message}
        </div>
        <div className="qa-cats" role="group" aria-label={tr('Category', 'Categoría')}>
          {shown.map((c) => (
            <button key={c.id} type="button" className="qa-cat" aria-pressed={c.id === v.category?.id} onClick={() => setPicked(c.id)} style={{ '--cc': colors.get(c.id) } as CSSProperties}>
              <span className="qa-ic"><CategoryIcon name={c.icon} size={20} /></span><span className="qa-n">{c.name}</span>
            </button>
          ))}
          {!all && cats.length > FIRST && <button type="button" className="qa-cat all" onClick={() => setAll(true)}><span className="qa-ic"><LayoutGrid size={20} aria-hidden /></span><span className="qa-n">{QUICK_ADD_UI.all}</span></button>}
        </div>
        <div className="name-field"><input className="input" list="qa-places" aria-invalid={error?.field === 'where'} value={where} onChange={(e) => setWhere(e.target.value)} placeholder={QUICK_ADD_UI.where} aria-label={QUICK_ADD_UI.whereLabel} autoComplete="off" data-testid="qa-where" /><NameCount value={where} /></div>
        <datalist id="qa-places">{places.map((p) => <option key={p} value={p} />)}</datalist>
        <div className="qa-pills">
          {pill('account', <Wallet size={15} aria-hidden />, v.accountName, tr('Account', 'Cuenta'))}
          {pill('date', <CalendarDays size={15} aria-hidden />, date === today ? tr('Today', 'Hoy') : formatShortDate(date), tr('Date', 'Fecha'))}
          {pill('notes', <NotebookPen size={15} aria-hidden />, notes.trim() ? notes.trim() : QUICK_ADD_UI.addNote, tr('Notes', 'Notas'))}
        </div>
        {open === 'account' && <div className="arrive"><select className="select" autoFocus aria-label={tr('Account', 'Cuenta')} value={v.accountId} onChange={(e) => { setAccount(e.target.value); setOpen(null); }}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></div>}
        {open === 'date' && <div className="arrive"><input className="input" type="date" autoFocus aria-label={tr('Date', 'Fecha')} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>}
        {open === 'notes' && <div className="arrive"><input className="input" autoFocus aria-label={tr('Notes', 'Notas')} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>}
        {v.occurrence && <label className="qa-link"><input type="checkbox" checked={v.linked} onChange={(e) => setLink(e.target.checked)} /><span>{QUICK_ADD_UI.bill(v.occurrence.name, v.occurrence.date)}</span></label>}
        {v.history && <p className="hint" style={{ margin: 0 }}>{QUICK_ADD_UI.history(v.accountName)}</p>}
        {asking && <div className="callout warn" role="alert">{QUICK_ADD_UI.duplicate}</div>}
        {error?.field !== 'amount' && message}
      </form>
    </Dialog>
  );
}
