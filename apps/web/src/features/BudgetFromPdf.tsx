import { AlertTriangle, CheckCircle2, ChevronLeft, FileUp, ListChecks, ShieldCheck, Undo2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { budgetCategoryName, comparePlanning, matchBudgetLine, type PlanLine } from '@clarity/capture';
import { applyBudgetPlan, applyPlanningChanges } from '@clarity/data';
import { budgetColumnChoices, budgetLineAmount, budgetTotalCheck, suggestBudgetColumn, type BudgetColumn, type BudgetLine, type BudgetPdf } from '@clarity/import';
import { centsToDecimalString, formatCents, parseAmountInput, tr, type Cents } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useUndo } from '../state/changes';
import { useData, useRun, useSession } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Field } from '../ui/Field';
import { CategoryIcon } from '../ui/icons';
import { Money } from '../ui/Money';
import { Spinner } from '../ui/Spinner';
import { useToast } from '../ui/Toast';
import { Listed } from '../ui/Unfold';
import { BudgetPdfError, readBudgetFile } from './budgetPdfClient';
import { howOften, EMPTY_CHOICES, PlanningCompare, PlanningPlan, planningChanges, type PlanChoices } from './PdfPlanning';

export const BUDGET_PDF_TITLE = () => tr('Budget from a PDF', 'Presupuesto desde un PDF');

/** `target`: a category id, 'new' (a category named after the line) or '' (not chosen). */
interface Pick { include: boolean; amount: string; target: string }
type Group = 'ask' | 'ready' | 'left';


/**
 * Phase 43 (owner: "I have a budget pdf, can my app use that pdf and smartly make me a budget?"): the file is read on this
 * device (budgetPdfClient), every line is shown with the category and the monthly amount Clarity understood, and only
 * what the person leaves ticked is saved, together, with one Undo.
 */
export function BudgetFromPdf() {
  const data = useData();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const { today } = useSession();
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency, month = Number(today.slice(5, 7));
  const [read, setRead] = useState<{ name: string; pdf: BudgetPdf } | null>(null);
  const [column, setColumn] = useState('');
  const [picks, setPicks] = useState<Pick[]>([]);
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [planning, setPlanning] = useState<PlanChoices>(EMPTY_CHOICES); // Phase 56: what to change in Planning beside it
  const stop = useRef<AbortController | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => stop.current?.abort(), []);
  useEffect(() => { if (read) { window.scrollTo(0, 0); title.current?.focus({ preventScroll: true }); } }, [read]);

  const matches = useMemo(() => new Map((read?.pdf.lines ?? []).map((l) => [l.id, matchBudgetLine(l, data.categories)])), [read, data.categories]);
  const amountOf = (l: BudgetLine, pdf = read!.pdf, col = column) => budgetLineAmount(l, pdf.columns, col, month);
  const groupOf = (l: BudgetLine): Group => (l.kind !== 'spending' || !amountOf(l)?.cents ? 'left' : first.current.get(l.id) ? 'ready' : 'ask');
  /** What was understood when the file was read; a line stays in its group while it is being filled in. */
  const first = useRef(new Map<number, string>());

  const start = (pdf: BudgetPdf, col: string, keep?: readonly Pick[]) => pdf.lines.map((l, i): Pick => {
    const cents = amountOf(l, pdf, col)?.cents ?? 0, target = keep?.[i]?.target ?? first.current.get(l.id) ?? '';
    return { include: l.kind === 'spending' && cents > 0 && target !== '', amount: cents ? centsToDecimalString(cents) : '', target };
  });

  const onFile = async (file: File) => {
    if (busy) return;
    setError(null);
    setBusy('reading');
    const ctl = (stop.current = new AbortController());
    try {
      const pdf = await readBudgetFile(file, cur, ctl.signal);
      if (ctl.signal.aborted) return;
      const col = suggestBudgetColumn(pdf.columns, month) ?? '';
      first.current = new Map(pdf.lines.map((l) => [l.id, matchBudgetLine(l, data.categories)?.categoryId ?? '']));
      setColumn(col);
      setPicks(start(pdf, col));
      setPlanning(EMPTY_CHOICES);
      setRead({ name: file.name, pdf });
    } catch (e) {
      if (ctl.signal.aborted) return;
      setError(e instanceof BudgetPdfError ? e.message : new BudgetPdfError('broken').message);
    } finally {
      if (!ctl.signal.aborted) setBusy(null);
    }
  };
  const again = () => { setRead(null); setPicks([]); setError(null); };
  const set = (id: number, patch: Partial<Pick>) => setPicks((p) => p.map((x, i) => (i === id ? { ...x, ...patch } : x)));

  // ── what would be saved: one amount per category, whatever number of lines it comes from ──
  const cats = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);
  const lines = read?.pdf.lines ?? [];
  const chosen = lines.filter((l) => picks[l.id]?.include && picks[l.id]!.target);
  const cents = (l: BudgetLine): Cents | null => parseAmountInput(picks[l.id]!.amount, cur);
  const unread = chosen.filter((l) => cents(l) === null);
  const plan = new Map<string, { name: string; icon: string; was: Cents | null; isNew: boolean; cents: Cents }>();
  for (const l of chosen) {
    const t = picks[l.id]!.target, name = budgetCategoryName(l.name), c = cats.get(t);
    const key = t === 'new' ? `new:${name.toLowerCase()}` : t, p = plan.get(key);
    plan.set(key, { name: c?.name ?? name, icon: c?.icon ?? 'tag', was: c?.budgetCents ?? null, isNew: t === 'new', cents: (p?.cents ?? 0) + (cents(l) ?? 0) });
  }
  const total = [...plan.values()].reduce((n, p) => n + p.cents, 0);
  const groups = { ask: [] as BudgetLine[], ready: [] as BudgetLine[], left: [] as BudgetLine[] };
  // tables that stand side by side are read across; their lines belong together again here
  const order = [...new Set(lines.map((l) => l.section))];
  for (const l of [...lines].sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section))) if (l.kind !== 'total') groups[groupOf(l)].push(l);
  const noCategory = groups.ask.filter((l) => !picks[l.id]!.target).length;

  // ── Phase 56: the same lines beside Planning; an amount corrected above counts here too ──
  const planLines = lines.flatMap((l): PlanLine[] => {
    const a = amountOf(l), typed = l.kind === 'spending' && picks[l.id]?.amount ? cents(l) : null;
    const use = typed !== null && typed !== a?.cents ? { written: typed, every: 'month' as const, cents: typed } : a;
    const t = picks[l.id]?.target;
    return use?.cents ? [{ id: l.id, name: l.name, section: l.section, kind: l.kind, ...use, due: l.due, ...(l.dueDay ? { dueDay: l.dueDay } : {}), categoryId: t && t !== 'new' ? t : null }] : [];
  });
  const compared = comparePlanning(planLines, { recurring: data.recurring, accounts: data.accounts, transactions: data.transactions, currency: cur, today }, planning.is);
  const changes = planningChanges(compared, planning, cur);
  const nPlan = changes.amounts.length + changes.add.length;

  const save = async () => {
    setBusy('saving');
    const r = await run((ctx) => [...(chosen.length ? applyBudgetPlan(ctx, chosen.map((l) => ({ target: picks[l.id]!.target === 'new' ? { newName: budgetCategoryName(l.name) } : { categoryId: picks[l.id]!.target }, cents: cents(l)! }))) : []), ...applyPlanningChanges(ctx, changes)], { undoLabel: BUDGET_PDF_TITLE() });
    setBusy(null);
    if (!r.ok) return setError(r.errors.map((e) => e.message).join(' '));
    const n = plan.size;
    toast({ done: true, message: nPlan ? tr('Budgets and Planning saved', 'Presupuestos y Planificación guardados') : tr(`${n} budget${n === 1 ? '' : 's'} saved`, n === 1 ? '1 presupuesto guardado' : `${n} presupuestos guardados`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    setRead(null); // nothing is unsaved any more, so leaving asks nothing
    requestAnimationFrame(() => navigate(n ? '/budget' : '/planning'));
  };

  if (!read) return (
    <div>
      <Head />
      {error && <div className="callout neg" role="alert" data-testid="pdf-error" style={{ marginBottom: 16 }}>{error}</div>}
      <div className="card stack">
        <div
          className={`dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void onFile(f); }}
        >
          <div className="ico"><FileUp size={22} /></div>
          <p className="t-headline">{tr('Choose your budget', 'Elige tu presupuesto')}</p>
          <p className="t-callout muted">{tr('A PDF with a name and an amount on each line, such as “Rent 1,450”. A scan or a photo can’t be read. Up to 10 MB.', 'Un PDF con un nombre y un monto en cada línea, como “Renta 1,450”. Un escaneo o una foto no se puede leer. Hasta 10 MB.')}</p>
          <label className="btn btn-primary" style={{ marginTop: 8 }} aria-busy={busy === 'reading'}>
            {busy === 'reading' ? <><Spinner /> {tr('Reading…', 'Leyendo…')}</> : <><Upload size={15} aria-hidden /> {tr('Choose PDF', 'Elegir PDF')}</>}
            <input type="file" accept=".pdf,application/pdf" className="sr-only" disabled={busy !== null} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f); }} data-testid="pdf-file" />
          </label>
          <span className="sr-only" role="status">{busy === 'reading' ? tr('Reading your PDF', 'Leyendo tu PDF') : ''}</span>
        </div>
        <div className="assure">
          <div><ShieldCheck size={16} /><span><strong>{tr('Stays on this device.', 'Se queda en este dispositivo.')}</strong> {tr('The file is read here, never uploaded and not kept.', 'El archivo se lee aquí, nunca se sube y no se guarda.')}</span></div>
          <div><ListChecks size={16} /><span><strong>{tr('You check every line.', 'Tú revisas cada línea.')}</strong> {tr('Nothing is saved until you say so.', 'No se guarda nada hasta que tú lo digas.')}</span></div>
          <div><Undo2 size={16} /><span><strong>{tr('Easy to undo.', 'Fácil de deshacer.')}</strong> {tr('One tap takes all of it back.', 'Un toque lo deshace todo.')}</span></div>
        </div>
      </div>
    </div>
  );

  const { pdf } = read;
  const choices = budgetColumnChoices(pdf);
  const check = budgetTotalCheck(pdf, column, month);
  const foreign = pdf.currencies.filter((c) => c !== cur);
  const count = lines.filter((l) => l.kind !== 'total').length;
  const columnName = (c: BudgetColumn, i: number) => c.label || tr(`Column ${i + 1}, no heading`, `Columna ${i + 1}, sin título`);

  const reason = (l: BudgetLine): string | null => {
    if (l.kind === 'income') return tr('Income. It isn’t part of a budget; see Planning below.', 'Ingreso. No es parte de un presupuesto; mira Planificación más abajo.');
    if (l.kind === 'saving') return tr('Savings. Moving money to savings isn’t spending in Clarity.', 'Ahorro. Pasar dinero a ahorros no es un gasto en Clarity.');
    if (l.kind === 'card') return tr('Card payment. What you buy with the card already counts as spending.', 'Pago de tarjeta. Lo que compras con la tarjeta ya cuenta como gasto.');
    return amountOf(l)?.cents ? null : tr('No amount planned.', 'Sin monto planeado.');
  };
  const hints = (l: BudgetLine, group: Group) => {
    const a = amountOf(l), out: string[] = [];
    const why = group === 'left' ? reason(l) : null;
    if (!why && l.section && l.section.toLowerCase() !== l.name.toLowerCase()) out.push(budgetCategoryName(l.section));
    if (a && a.every !== 'month' && a.cents) out.push(tr(`${formatCents(a.written, cur)} ${howOften(a.every)} in the PDF`, `${formatCents(a.written, cur)} ${howOften(a.every)} en el PDF`));
    return [out.join(' · '), why].filter(Boolean).join(out.length ? '. ' : '');
  };
  const row = (l: BudgetLine, group: Group) => {
    const p = picks[l.id]!, hint = hints(l, group);
    if (l.kind === 'income') return (
      <li key={l.id} className="pdf-line plain" data-testid="pdf-line"><span className="pdf-name"><strong>{l.name}</strong><small>{hint}</small></span><span className="num muted"><Money cents={amountOf(l)?.cents ?? 0} currency={cur} /></span></li>
    );
    const sure = matches.get(l.id);
    return (
      <li key={l.id} className={`pdf-line ${p.include ? '' : 'off'}`} data-testid="pdf-line">
        <label className="pdf-pick">
          <input type="checkbox" checked={p.include} onChange={(e) => set(l.id, { include: e.target.checked })} aria-label={tr(`Use ${l.name}`, `Usar ${l.name}`)} />
          <span className="pdf-name"><strong>{l.name}</strong>{hint && <small>{hint}</small>}</span>
        </label>
        <div className="pdf-amount"><AmountInput value={p.amount} onChange={(v) => set(l.id, { amount: v })} currency={cur} aria-label={tr(`Monthly amount for ${l.name}`, `Monto mensual de ${l.name}`)} /></div>
        <div className="pdf-cat">
          <select className="select" aria-label={tr(`Category for ${l.name}`, `Categoría de ${l.name}`)} aria-invalid={p.include && !p.target ? true : undefined} value={p.target} onChange={(e) => set(l.id, { target: e.target.value, include: e.target.value !== '' })}>
            <option value="">{tr('Choose a category', 'Elige una categoría')}</option>
            <option value="new">{tr(`New category: ${budgetCategoryName(l.name)}`, `Categoría nueva: ${budgetCategoryName(l.name)}`)}</option>
            {groupsOf(data.categories).map(([g, cs]) => <optgroup key={g} label={g}>{cs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</optgroup>)}
          </select>
          {group === 'ready' && sure?.check && p.target === sure.categoryId && <small>{tr('A guess from its section. Check it.', 'Una suposición por su sección. Revísala.')}</small>}
        </div>
      </li>
    );
  };

  return (
    <div data-unsaved="page">
      <Head />
      {error && <div className="callout neg" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      <div className="stack pdf-review">
        <section className="card">
          <h2 className="card-title" ref={title} tabIndex={-1} data-testid="pdf-found">{tr(`${count} line${count === 1 ? '' : 's'} found`, count === 1 ? '1 línea encontrada' : `${count} líneas encontradas`)}</h2>
          <div className="pdf-file"><span className="t-callout muted">{read.name}</span><button className="btn btn-secondary btn-sm" onClick={again}>{tr('Choose another PDF', 'Elegir otro PDF')}</button></div>
          {check?.ok && <p className="pdf-note good" data-testid="pdf-total"><CheckCircle2 size={16} aria-hidden /> <span>{tr(`They add up to the PDF’s own total, ${formatCents(check.statedCents, cur)}.`, `Suman el total que indica el PDF, ${formatCents(check.statedCents, cur)}.`)}</span></p>}
          {check && !check.ok && <p className="pdf-note warn" data-testid="pdf-total"><AlertTriangle size={16} aria-hidden /> <span>{tr(`The PDF’s total is ${formatCents(check.statedCents, cur)}, but the lines add up to ${formatCents(check.readCents, cur)}. Check for a missing or misread line.`, `El total del PDF es ${formatCents(check.statedCents, cur)}, pero las líneas suman ${formatCents(check.readCents, cur)}. Revisa si falta una línea o si alguna se leyó mal.`)}</span></p>}
          {foreign.length > 0 && <p className="pdf-note warn"><AlertTriangle size={16} aria-hidden /> <span>{tr(`The PDF mentions ${foreign.join(', ')}. Your budget is in ${cur}, and amounts aren’t converted.`, `El PDF menciona ${foreign.join(', ')}. Tu presupuesto está en ${cur} y los montos no se convierten.`)}</span></p>}
          {choices.length > 1 && (
            <Field className="pdf-column" label={tr('Amounts to use', 'Montos que se usan')} hint={tr('Changing this resets the amounts below.', 'Si lo cambias, los montos de abajo se vuelven a llenar.')}>
              {(id) => <select id={id} className="select" value={column} onChange={(e) => { setColumn(e.target.value); setPicks(start(pdf, e.target.value, picks)); setPlanning(EMPTY_CHOICES); }}>{choices.map((c, i) => <option key={c.id} value={c.id}>{columnName(c, i)}</option>)}</select>}
            </Field>
          )}
        </section>

        {groups.ask.length > 0 && (
          <section className="card" aria-labelledby="pdf-ask"><h2 className="card-title" id="pdf-ask">{tr('Choose a category', 'Elige una categoría')}</h2>
            <p className="t-callout muted">{tr('Clarity isn’t sure where these go. Lines without a category aren’t saved.', 'Clarity no está segura de dónde van. Las líneas sin categoría no se guardan.')}</p>
            <Listed className="pdf-lines">{groups.ask.map((l) => row(l, 'ask'))}</Listed></section>
        )}
        {groups.ready.length > 0 && (
          <section className="card" aria-labelledby="pdf-ready"><h2 className="card-title" id="pdf-ready">{tr('Check these', 'Revisa estas')}</h2>
            <Listed className="pdf-lines">{groups.ready.map((l) => row(l, 'ready'))}</Listed></section>
        )}
        {groups.left.length > 0 && (
          <section className="card" aria-labelledby="pdf-left"><h2 className="card-title" id="pdf-left">{tr('Left out', 'No se incluyen')}</h2>
            <Listed className="pdf-lines">{groups.left.map((l) => row(l, 'left'))}</Listed></section>
        )}

        <PlanningCompare matches={compared} choices={planning} setChoices={setPlanning} currency={cur} />

        <section className="card" aria-labelledby="pdf-save"><h2 className="card-title" id="pdf-save">{tr('What will be saved', 'Lo que se guardará')}</h2>
          {plan.size === 0 && (nPlan > 0 || unread.length > 0) ? null : plan.size === 0 ? <p className="t-callout muted">{tr('Nothing yet. Give at least one line a category.', 'Nada todavía. Ponle una categoría al menos a una línea.')}</p> : (
            <>
              <ul className="pdf-plan" data-testid="pdf-plan">
                {[...plan].map(([key, p]) => (
                  <li key={key}><span className="cat-icon sm" aria-hidden><CategoryIcon name={p.icon} size={15} /></span>
                    <span className="pdf-name"><strong>{p.name}</strong>{(p.isNew || (p.was !== null && p.was !== p.cents)) && <small>{p.isNew ? tr('New category', 'Categoría nueva') : tr(`Replaces ${formatCents(p.was!, cur)}`, `Reemplaza ${formatCents(p.was!, cur)}`)}</small>}</span>
                    <span className="num"><Money cents={p.cents} currency={cur} /></span></li>
                ))}
                <li className="pdf-sum"><span /><strong>{tr('Every month', 'Cada mes')}</strong><strong className="num" data-testid="pdf-sum"><Money cents={total} currency={cur} /></strong></li>
              </ul>
              {noCategory > 0 && <p className="t-callout muted">{tr(`${noCategory} line${noCategory === 1 ? ' has' : 's have'} no category and won’t be saved.`, noCategory === 1 ? '1 línea no tiene categoría y no se guardará.' : `${noCategory} líneas no tienen categoría y no se guardarán.`)}</p>}
            </>
          )}
          {unread.length > 0 && <p className="error-text" role="alert">{tr(`Check the amount for ${unread[0]!.name}.`, `Revisa el monto de ${unread[0]!.name}.`)}</p>}
          <PlanningPlan changes={changes} matches={compared} currency={cur} />
          <button className="btn btn-primary" disabled={(plan.size === 0 && nPlan === 0) || unread.length > 0 || changes.unread !== null || busy !== null} aria-busy={busy === 'saving'} onClick={() => void save()} data-testid="pdf-save-btn">{busy === 'saving' ? <><Spinner /> {tr('Saving…', 'Guardando…')}</> : saveLabel(plan.size, nPlan)}</button>
        </section>
      </div>
    </div>
  );
}

function saveLabel(budgets: number, planning: number): string {
  if (!budgets && !planning) return tr('Save budgets', 'Guardar presupuestos');
  const b = tr(`${budgets} budget${budgets === 1 ? '' : 's'}`, `${budgets} presupuesto${budgets === 1 ? '' : 's'}`);
  const p = tr(`${planning} Planning change${planning === 1 ? '' : 's'}`, `${planning} cambio${planning === 1 ? '' : 's'} en Planificación`);
  return tr('Save ', 'Guardar ') + [budgets ? b : '', planning ? p : ''].filter(Boolean).join(tr(' and ', ' y '));
}

function groupsOf(categories: ReturnType<typeof useData>['categories']) {
  const m = new Map<string, typeof categories>();
  for (const c of categories) if (c.kind === 'expense' && !c.archived) m.set(c.group, [...(m.get(c.group) ?? []), c]);
  return [...m];
}

function Head() {
  const { navigate } = useRouter();
  return (
    <>
      <button className="btn btn-secondary btn-sm pdf-back" onClick={() => navigate('/budget')}><ChevronLeft size={16} aria-hidden /> {tr('Budget', 'Presupuesto')}</button>
      <div className="page-head">
        <div><h1>{BUDGET_PDF_TITLE()}</h1><div className="sub muted t-callout">{tr('Clarity reads the lines and suggests a monthly amount for each category.', 'Clarity lee las líneas y sugiere un monto mensual para cada categoría.')}</div></div>
      </div>
    </>
  );
}
