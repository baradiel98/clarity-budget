import { OffNote } from '../ui/OffNote';
import { Fill } from '../ui/Sprung';
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, FileUp, PieChart } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { BUDGET_UI, budgetPace, budgetRingSlices, budgetRowPct, buildBudgetView, buildSpendingShare, paceWords, REPORTS_UI, shiftMonth, updateCategory, type BudgetRingTab } from '@clarity/data';

const RING_TAB = (t: BudgetRingTab) => ({ planned: tr('Planned', 'Planeado'), spent: tr('Spent', 'Gastado'), left: tr('Left', 'Restante') })[t];
const RING_TITLE = (t: BudgetRingTab) => ({ planned: tr('How it’s planned', 'Cómo está planeado'), spent: tr('Where it went', 'En qué se fue'), left: tr('What’s left', 'Lo que queda') })[t];
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, monthNameLong, parseAmountDetailed, parseAmountInput, type Cents, tr, WHY_OFF } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useRun, useSession } from '../state/session';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { Liquid } from '../ui/Liquid';
import { Money } from '../ui/Money';
import { SlideMark } from '../ui/SlideMark';
import { useToast } from '../ui/Toast';
import { PageHero } from '../ui/PageHero';
import { fitChars } from '../ui/fit';
import { SpendingRing } from '../ui/SpendingRing';
import { useClearPanes } from '../ui/glassBar';
import { PaceChart } from '../ui/PaceChart';
import { Rows, Unfold } from '../ui/Unfold';
import { AmountInput } from '../ui/AmountInput';
import { Field } from '../ui/Field';

/** Monthly budget per category against actual spending. All figures come from the engine's budgetSummary (Phase 8G: via the shared `buildBudgetView`, as on mobile). */
export function Budget() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const panes = useClearPanes();
  const cur = data.settings.baseCurrency;
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [dir, setDir] = useState<'next' | 'prev' | null>(null);
  const go = (step: 1 | -1) => { setDir(step > 0 ? 'next' : 'prev'); setMonth(shiftMonth(month, step)); };
  // Phase 8A: budgets are in the base currency; only accounts in that currency count, other currencies are named, never added
  const view = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  const { from, to, summary: b, currencyNote, groups, isCurrent, monthPct, totalPct, anyBudget } = view;
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const share = useMemo(() => buildSpendingShare(data, today, month), [data, today, month]); // Phase 10J: Where it went
  const [setting, setSetting] = useState<string | null>(null); // Phase 64 (review L17): the category being given a budget
  const [ringTab, setRingTab] = useState<BudgetRingTab>('spent');
  const ring = useMemo(() => budgetRingSlices(view, share, ringTab), [view, share, ringTab]);
  const open = (categoryId: string) => navigate(`/transactions?category=${categoryId}&from=${from}&to=${to}`);
  // Phase 13 (owner-approved combined design): this month's pace, as on Home (current month only)
  const pace = useMemo(() => (isCurrent ? budgetPace(data, today) : null), [isCurrent, data, today]);
  const words = pace ? paceWords(pace, cur) : null;

  // Phase 10C: budgeted categories first; then the ones with spending but no budget (never hidden); categories with
  // neither are collapsed. Same rows and figures as before, organised by what needs attention.
  const allRows = groups.flatMap(([, rows]) => rows);
  const budgeted = allRows.filter((r) => r.budgetCents !== null);
  const unbudgeted = allRows.filter((r) => r.budgetCents === null && (r.spentCents !== 0 || !!view.plannedByCategory.get(r.categoryId)));
  const idleRows = allRows.filter((r) => r.budgetCents === null && r.spentCents === 0 && !view.plannedByCategory.get(r.categoryId));

  return (
    <div className={panes ? 'clear-glass' : undefined}>
      <PageHero
        tone="plain"
        title={BUDGET_UI.title}
        actions={
          <div className="month-side"><div className="month-nav" role="group" aria-label={tr('Month', 'Mes')}>
            <button className="icon-btn" aria-label={tr('Previous month', 'Mes anterior')} onClick={() => go(-1)}><ChevronLeft size={18} /></button>
            {/* Phase 10M: the month is also a dropdown (EveryDollar-style "November ▾"); the arrows stay */}
            <label className="month-pick">
              <span className="label" aria-live="polite">{formatMonthYear(from)}</span><ChevronDown size={16} aria-hidden />
              <select aria-label={tr('Choose a month', 'Elegir un mes')} value={month} onChange={(e) => { setDir(e.target.value > month ? 'next' : 'prev'); setMonth(e.target.value); }} data-testid="budget-month-select">
                {Array.from({ length: 24 }, (_, i) => shiftMonth(thisMonth, -i)).map((m) => <option key={m} value={m}>{formatMonthYear(`${m}-01`)}</option>)}
              </select>
            </label>
            <button className="icon-btn" aria-label={tr('Next month', 'Mes siguiente')} disabled={month >= thisMonth} aria-describedby={month >= thisMonth ? 'budget-latest' : undefined} onClick={() => go(1)}><ChevronRight size={18} /></button>
          </div><OffNote id="budget-latest" on={month >= thisMonth} keep>{WHY_OFF.latestMonth()}</OffNote></div>
        }
      >
        <div className="hero-month" key={month} data-dir={dir ?? undefined} aria-label={tr('Budget summary', 'Resumen del presupuesto')} role="group">
          {/* Phase 23 (direction A): a plain headline on the page (the blue card is Home's alone): what is left, what was
              spent of what, and one bar with today on it */}
          <div className="hero-figure">
            <div className="k">{b.remainingCents < 0 ? tr('Over budget', 'Presupuesto excedido') : tr('Left to spend', 'Queda por gastar')}</div>
            <div className={`v money ${b.remainingCents < 0 ? 'neg' : ''}`} data-testid="budget-left" style={fitChars(formatCents(Math.abs(b.remainingCents), cur))}><Money cents={Math.abs(b.remainingCents)} currency={cur} splitCents /></div>
          </div>
          <p className="bh-of"><span className="money" data-testid="budget-spent"><Money cents={b.spentBudgetedCents} currency={cur} /></span> {tr('spent of', 'gastados de')} <span className="money" data-testid="budget-total"><Money cents={b.budgetedCents} currency={cur} /></span></p>
          <div className={`hero-meter ${b.remainingCents < 0 ? 'over' : ''}`} role="img" aria-label={anyBudget ? tr(`${totalPct}% of the budget spent${isCurrent ? `, ${monthPct}% of the month gone` : ''}`, `${totalPct}% del presupuesto gastado${isCurrent ? `, ${monthPct}% del mes transcurrido` : ''}`) : tr('No budget set', 'Sin presupuesto')}>
            <Fill share={Math.min(100, totalPct) / 100} />
            {isCurrent && anyBudget && <i style={{ left: `${monthPct}%` }} data-testid="budget-today"><em aria-hidden>{tr('Today', 'Hoy')}</em></i>}
          </div>
          <p className="hero-sub" data-testid="budget-status">{view.status}</p>
        </div>
      </PageHero>

      <div className="stack month-body" key={month} data-dir={dir ?? undefined}>
        {currencyNote && <div className="callout" role="note" data-testid="currency-note">{currencyNote}</div>}
        {/* Phase 9A (audit M1): planned transactions dated later this month are shown, never counted as spent */}
        {view.plannedCents !== 0 && (
          <div className="callout" role="note">
            <span data-testid="budget-planned">{BUDGET_UI.plannedTotal(formatCents(view.plannedCents, cur))}</span>
            <details className="inline-more"><summary>{tr('How spending is counted', 'Cómo se cuenta el gasto')}</summary><p>{BUDGET_UI.plannedRule}</p></details>
          </div>
        )}

        {pace && words && (
          <section className="card h13-pace" aria-labelledby="h-pace" data-testid="budget-pace">
            <div className="card-head"><h2 className="card-title" id="h-pace">{tr('This month’s pace', 'Ritmo de este mes')}</h2></div>
            <PaceChart pace={pace} flag={words.flag} under={words.under} testId="budget-pace-chart" label={tr(`This month’s pace: ${words.line}`, `Ritmo de este mes: ${words.line}`)} />
            <div className="h12-legend" aria-hidden><span><i className="k-now" />{formatMonthYear(from).split(' ')[0]}</span><span><i className="k-last" />{monthNameLong(pace.lastMonthLabel.m)}</span><span><i className="k-even" />{tr('Even pace', 'Ritmo parejo')}</span></div>
            <p className={`h12-paceline ${words.under ? 'under' : 'over'}`} data-testid="budget-pace-line">{words.line}</p>
          </section>
        )}

        <section className="card" aria-labelledby="h-budgeted">
          <div className="card-head"><h2 className="card-title" id="h-budgeted">{tr('Budgets', 'Presupuestos')}</h2><span className="faint num">{budgeted.length}</span></div>
          {!anyBudget ? (
            <p className="t-callout muted" data-testid="budget-empty"><PieChart size={16} style={{ verticalAlign: -3, marginRight: 6 }} aria-hidden />{tr('No budgets yet. Set an amount for any category below.', 'Aún no hay presupuestos. Pon un monto a cualquier categoría abajo.')}</p>
          ) : (
            <>
              <div className="liquid-tiles"><Rows>{budgeted.map(tile)}</Rows></div>
            </>
          )}
          <div className="budget-pdf"><span className="t-callout">{tr('Have a budget in a PDF?', '¿Tienes un presupuesto en PDF?')}</span><button className="btn btn-secondary btn-sm" onClick={() => navigate('/budget/pdf')} data-testid="budget-pdf"><FileUp size={15} aria-hidden /> {tr('Start from a PDF', 'Empezar desde un PDF')}</button></div>
        </section>

        <section className="card" aria-labelledby="h-unbudgeted">
          <div className="card-head"><h2 className="card-title" id="h-unbudgeted">{tr('Not budgeted', 'Sin presupuesto')}</h2>{b.spentUnbudgetedCents > 0 && <span className="num muted"><Money cents={b.spentUnbudgetedCents} currency={cur} /> {tr('spent', 'gastados')}</span>}</div>
          <Rows>{unbudgeted.map(row)}</Rows>
          {b.uncategorizedCents > 0 && (
            <div className="budget-row">
              <span className="name"><span className="bring" aria-hidden><span className="cat-icon sm cc"><CategoryIcon name="tag" size={15} /></span></span><button onClick={() => open('__none')}>{BUDGET_UI.uncategorized}</button></span>
              <span className="col-meter" />
              <span className="right num col-spent"><Money cents={b.uncategorizedCents} currency={cur} /></span>
              <span />
              <span className="right col-left faint">{BUDGET_UI.notBudgeted}</span>
            </div>
          )}
          {idleRows.length > 0 && (
            <details className="budget-idle" data-testid="budget-idle">
              <summary>{tr(`${idleRows.length} categor${idleRows.length === 1 ? 'y' : 'ies'} with no spending`, `${idleRows.length} categoría${idleRows.length === 1 ? '' : 's'} sin gastos`)}</summary>
              {idleRows.map(row)}
            </details>
          )}
          {unbudgeted.length === 0 && b.uncategorizedCents === 0 && idleRows.length === 0 && <p className="t-callout muted">{tr('Every category has a budget.', 'Todas las categorías tienen presupuesto.')}</p>}
        </section>

        {/* Phase 10J: where the month's spending went, after the budgets (owner: budgets first) */}
        {(share.slices.length > 0 || anyBudget) && (
          <section className="card" aria-labelledby="h-where">
            <div className="card-head"><h2 className="card-title" id="h-where">{RING_TITLE(ringTab)}</h2></div>
            {/* Phase 10M (EveryDollar-style): the same ring shows what was planned, spent or is left */}
            <div className="utabs" role="tablist" aria-label={tr('Show', 'Mostrar')}>
              <div className="utab-track">
                {(['planned', 'spent', 'left'] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={ringTab === t} className={ringTab === t ? 'on' : ''} onClick={() => setRingTab(t)} data-testid={`ring-tab-${t}`}>
                    {ringTab === t && <SlideMark group="ring-tab" value={t} radius={0} className="utab-bar" />}<span className="seg-label">{RING_TAB(t)}</span>
                  </button>
                ))}
              </div>
            </div>
            {ringTab === 'spent' ? (
              share.slices.length > 0 ? <SpendingRing share={share} base={share.slices.map((s) => s.id)} currency={cur} monthName={formatMonthYear(from).split(' ')[0]!} /> : <p className="t-callout muted">{REPORTS_UI.noSpending}</p>
            ) : ring.slices.length > 0 ? (
              <SpendingRing share={{ ...share, slices: ring.slices, purchasesCents: ring.totalCents, spendingCents: ring.totalCents, refundsCents: 0 }} base={share.slices.map((s) => s.id)} currency={cur} monthName=""
                centre={ringTab === 'planned' ? tr('budgeted', 'presupuestado') : tr('left to spend', 'queda por gastar')} pctOf={ringTab === 'planned' ? tr('of the budget', 'del presupuesto') : tr('of what’s left', 'de lo que queda')}
                note={ringTab === 'planned' ? tr('Your monthly budgets. Categories without a budget aren’t included.', 'Tus presupuestos mensuales. Las categorías sin presupuesto no se incluyen.') : tr('What is left of each budget this month; an overspent budget has nothing left.', 'Lo que queda de cada presupuesto este mes; un presupuesto excedido no tiene nada restante.')} />
            ) : <p className="t-callout muted">{ringTab === 'planned' ? tr('No budgets set yet.', 'Aún no hay presupuestos.') : tr('Nothing left in any budget this month.', 'No queda nada en ningún presupuesto este mes.')}</p>}
          </section>
        )}
      </div>
    </div>
  );

  /** Phase 27 (owner: "Daybreak with liquid budget tiles"): a budget as a glass tile that fills as it is spent. */
  // plain functions, not components: a component declared in here would be a new one at every render
  function tile(r: BudgetRow, i: number) {
    const pct = budgetRowPct(r);
    const planned = view.plannedByCategory.get(r.categoryId) ?? 0;
    return (
      <div key={r.categoryId} className={`budget-row ltile ${r.over ? 'over' : ''} ${r.name.split(/\s+/).some((w) => w.length > 13) ? 'long' : ''}`} data-testid={`budget-${r.categoryId}`} style={{ '--lq': r.over ? 'var(--liquid-over)' : `var(--liquid-${i % 5})`, '--fill': `${pct}%`, '--f': pct, '--k': Math.min(i, 8) } as CSSProperties}>
        <Liquid pct={pct} />
        <span className="name"><button onClick={() => open(r.categoryId)} aria-label={tr(`${r.name}: view transactions`, `${r.name}: ver movimientos`)}>{r.name}</button><span className="cat-icon"><CategoryIcon name={r.icon} size={18} /></span></span>
        <span className="col-left">
          {r.over ? <span key="over" className="left-text value-in"><AlertTriangle size={18} aria-hidden /> <small>{tr('Over by', 'Excedido por')}</small> <Money cents={-(r.remainingCents ?? 0)} currency={cur} /></span>
            : <span key="left" className="left-text"><Money cents={r.remainingCents ?? 0} currency={cur} /> <small>{tr('left', 'restantes')}</small></span>}
        </span>
        <span className="tile-of"><span className="col-spent num"><Money cents={r.spentCents} currency={cur} /> {tr('spent of', 'gastados de')}</span> <BudgetInput key={`${r.categoryId}:${r.budgetCents}`} row={r} /></span>
        {planned !== 0 && <span className="planned-text" data-testid={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(planned, cur))}</span>}
      </div>
    );
  }

  /** A category without a budget: what was spent, and Set budget, which opens its field under the row. */
  function row(r: BudgetRow) {
    const idle = r.budgetCents === null && r.spentCents === 0 && !view.plannedByCategory.get(r.categoryId); // Phase 9A: planned-only rows stay visible
    return (
      <div key={r.categoryId} className={`budget-row ${idle ? 'idle' : ''}`} data-testid={`budget-${r.categoryId}`} style={colors.get(r.categoryId) ? ({ '--cc': colors.get(r.categoryId) } as CSSProperties) : undefined}>
        <span className="name">
          <span className="bring" aria-hidden>
            <span className="cat-icon sm cc" style={colors.get(r.categoryId) ? ({ '--cc': colors.get(r.categoryId) } as CSSProperties) : undefined}><CategoryIcon name={r.icon} size={15} /></span>
          </span>
          <button onClick={() => open(r.categoryId)} aria-label={tr(`${r.name}: view transactions`, `${r.name}: ver movimientos`)}>{r.name}</button>
        </span>
        <span className="col-meter" />
        <span className="right num col-spent"><span className="sr-only">{tr('Spent', 'Gastado')} </span><Money cents={r.spentCents} currency={cur} /><span className="row-word" aria-hidden> {tr('spent', 'gastados')}</span></span>
        {setting !== r.categoryId ? <button type="button" className="btn btn-secondary btn-sm set-budget" aria-label={tr(`Set budget for ${r.name}`, `Fijar monto del presupuesto de ${r.name}`)} onClick={() => setSetting(r.categoryId)}>{tr('Set budget', 'Fijar monto')}</button> : <span className="set-budget" />}
        <span className="right col-left">
          <span className="faint">{BUDGET_UI.notBudgeted}</span>
          {(view.plannedByCategory.get(r.categoryId) ?? 0) !== 0 && <span className="planned-text" data-testid={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(view.plannedByCategory.get(r.categoryId)!, cur))}</span>}
        </span>
        <Unfold open={setting === r.categoryId}>{() => <SetBudget row={r} month={from} onDone={(saved) => { setSetting(null); setTimeout(() => document.querySelector<HTMLElement>(`[data-testid="budget-${r.categoryId}"] ${saved ? '.name button' : '.set-budget'}`)?.focus(), 60); /* the row it belongs to, which a saved budget moves to the tiles */ }} />}</Unfold>
      </div>
    );
  }
}


/** Reads and saves a category's monthly budget; what it couldn't read or save is returned in words. */
function useSaveBudget(row: BudgetRow) {
  const cur = useData().settings.baseCurrency;
  const run = useRun();
  return async (text: string): Promise<string | null> => {
    const next: Cents | null = text === '' ? null : parseAmountInput(text, cur);
    if (text !== '' && next === null) {
      // Phase 9D: say why ("1,250" is unclear; "12 50" isn't an amount) instead of only marking the field
      const why = parseAmountDetailed(text, cur);
      return why.ok ? tr('Could not read that amount', 'No se pudo leer ese monto') : why.message;
    }
    const r = await run((ctx) => updateCategory(ctx, row.categoryId, { budgetCents: next }), { undoLabel: tr(`Budget for ${row.name}`, `Presupuesto de ${row.name}`) });
    return r.ok ? null : r.errors[0]?.message ?? tr('Could not save the budget', 'No se pudo guardar el presupuesto');
  };
}

/** Phase 64 (review L17): a first budget for a category, filled in with what the month spent there; nothing is saved until Save. */
function SetBudget({ row, month, onDone }: { row: BudgetRow; month: string; onDone: (saved: boolean) => void }) {
  const cur = useData().settings.baseCurrency;
  const save = useSaveBudget(row);
  const spent = Math.max(0, row.spentCents);
  const initial = spent ? centsToDecimalString(spent) : '';
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (busy) return;
    if (value.trim() === '') return setError(tr('Enter an amount, like 250.', 'Escribe un monto, como 250.'));
    setBusy(true);
    const why = await save(value.trim());
    setBusy(false);
    if (why) setError(why); else onDone(true);
  };
  return (
    <form className="budget-set" data-testid="budget-set" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
      <Field label={tr(`Monthly budget for ${row.name}`, `Presupuesto mensual de ${row.name}`)} error={error} hint={spent ? tr(`Filled in with what you spent in ${monthNameLong(Number(month.slice(5, 7)))}. Change it if you want another amount.`, `Puesto con lo que gastaste en ${monthNameLong(Number(month.slice(5, 7)))}. Cámbialo si quieres otro monto.`) : undefined}>
        {(id) => <AmountInput id={id} value={value} onChange={(v) => { setValue(v); setError(null); }} currency={cur} explained={!!error} autoFocus data-unsaved={value !== initial ? 'page' : undefined} />}
      </Field>
      <div className="row"><button type="submit" className="btn btn-primary" aria-busy={busy}>{tr('Save', 'Guardar')}</button><button type="button" className="btn btn-ghost" onClick={() => onDone(false)}>{tr('Cancel', 'Cancelar')}</button></div>
    </form>
  );
}

function BudgetInput({ row }: { row: BudgetRow }) {
  const cur = useData().settings.baseCurrency;
  const save = useSaveBudget(row);
  const toast = useToast();
  const initial = row.budgetCents === null ? '' : centsToDecimalString(row.budgetCents);
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const commit = async () => {
    const text = value.trim();
    if (text === initial) return;
    const why = await save(text);
    setInvalid(!!why);
    if (why) toast({ message: why, tone: 'error' });
  };
  return (
    <input
      className="input num"
      inputMode="decimal"
      aria-label={tr(`Monthly budget for ${row.name}`, `Presupuesto mensual de ${row.name}`)}
      aria-invalid={invalid}
      data-unsaved={value.trim() !== initial ? 'page' : undefined}
      value={value}
      onChange={(e) => { const t = e.target.value.replace(/[^\d.,\-\u2212]/g, ''); setValue(t); if (invalid && (t.trim() === '' || parseAmountInput(t, cur) !== null)) setInvalid(false); }}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setValue(initial);
      }}
    />
  );
}
