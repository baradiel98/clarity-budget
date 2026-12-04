import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, PieChart } from 'lucide-react';
import { useMemo, useState, type CSSProperties } from 'react';
import { Highlight, HighlightItem } from '@animate-ui/react/primitives/effects/highlight';
import { BUDGET_UI, budgetPace, budgetRingSlices, budgetRowPct, buildBudgetView, buildSpendingShare, paceWords, REPORTS_UI, shiftMonth, updateCategory, type BudgetRingTab } from '@clarity/data';

const RING_TAB = { planned: 'Planned', spent: 'Spent', left: 'Left' } as const;
const RING_TITLE = { planned: 'How it’s planned', spent: 'Where it went', left: 'What’s left' } as const;
import type { BudgetRow } from '@clarity/engine';
import { centsToDecimalString, formatCents, formatMonthYear, monthNameLong, parseAmountDetailed, parseAmountInput, type Cents } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useRun, useSession } from '../state/session';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { Money } from '../ui/Money';
import { useToast } from '../ui/Toast';
import { PageHero } from '../ui/PageHero';
import { fitChars } from '../ui/fit';
import { SpendingRing } from '../ui/SpendingRing';
import { PaceChart } from '../ui/PaceChart';

/** Monthly budget per category against actual spending. All figures come from the engine's budgetSummary (Phase 8G: via the shared `buildBudgetView`, as on mobile). */
export function Budget() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency;
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [dir, setDir] = useState<'next' | 'prev' | null>(null);
  const go = (step: 1 | -1) => { setDir(step > 0 ? 'next' : 'prev'); setMonth(shiftMonth(month, step)); };
  // Phase 8A: budgets are in the base currency; only accounts in that currency count, other currencies are named, never added
  const view = useMemo(() => buildBudgetView(data, today, month), [data, today, month]);
  const { from, to, summary: b, currencyNote, groups, isCurrent, monthPct, totalPct, anyBudget } = view;
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const icons = useMemo(() => new Map(data.categories.map((c) => [c.id, c.icon])), [data.categories]);
  const share = useMemo(() => buildSpendingShare(data, today, month), [data, today, month]); // Phase 10J: Where it went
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
    <div>
      <PageHero
        title={BUDGET_UI.title}
        actions={
          <div className="month-nav" role="group" aria-label="Month">
            <button className="icon-btn" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft size={18} /></button>
            {/* Phase 10M: the month is also a dropdown (EveryDollar-style "November ▾"); the arrows stay */}
            <label className="month-pick">
              <span className="label" aria-live="polite">{formatMonthYear(from)}</span><ChevronDown size={16} aria-hidden />
              <select aria-label="Choose a month" value={month} onChange={(e) => { setDir(e.target.value > month ? 'next' : 'prev'); setMonth(e.target.value); }} data-testid="budget-month-select">
                {Array.from({ length: 24 }, (_, i) => shiftMonth(thisMonth, -i)).map((m) => <option key={m} value={m}>{formatMonthYear(`${m}-01`)}</option>)}
              </select>
            </label>
            <button className="icon-btn" aria-label="Next month" disabled={month >= thisMonth} onClick={() => go(1)}><ChevronRight size={18} /></button>
          </div>
        }
      >
        <div className="hero-month" key={month} data-dir={dir ?? undefined} aria-label="Budget summary" role="group">
          <div className="hero-figure">
            <div className="k">{b.remainingCents < 0 ? 'Over budget' : 'Left to spend'}</div>
            <div className="v money" data-testid="budget-left" style={fitChars(formatCents(Math.abs(b.remainingCents), cur))}><Money cents={Math.abs(b.remainingCents)} currency={cur} animate splitCents /></div>
          </div>
          <div className="hero-meter-legend">
            <span><b className="money" data-testid="budget-spent"><Money cents={b.spentBudgetedCents} currency={cur} animate /></b> spent</span>
            <span>of <b className="money" data-testid="budget-total"><Money cents={b.budgetedCents} currency={cur} animate /></b></span>
          </div>
          <div className={`hero-meter ${b.remainingCents < 0 ? 'over' : ''}`} role="img" aria-label={anyBudget ? `${totalPct}% of the budget spent${isCurrent ? `, ${monthPct}% of the month gone` : ''}` : 'No budget set'}>
            <span style={{ width: `${totalPct}%` }} />
            {isCurrent && anyBudget && <i style={{ left: `${monthPct}%` }} data-testid="budget-today"><em aria-hidden>Today</em></i>}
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
            <details className="inline-more"><summary>How spending is counted</summary><p>{BUDGET_UI.plannedRule}</p></details>
          </div>
        )}

        {pace && words && (
          <section className="card h13-pace" aria-labelledby="h-pace" data-testid="budget-pace">
            <div className="card-head"><h2 className="card-title" id="h-pace">This month’s pace</h2></div>
            <PaceChart pace={pace} flag={words.flag} under={words.under} testId="budget-pace-chart" label={`This month’s pace: ${words.line}`} />
            <div className="h12-legend" aria-hidden><span><i className="k-now" />{formatMonthYear(from).split(' ')[0]}</span><span><i className="k-last" />{monthNameLong(pace.lastMonthLabel.m)}</span><span><i className="k-even" />Even pace</span></div>
            <p className={`h12-paceline ${words.under ? 'under' : 'over'}`} data-testid="budget-pace-line">{words.line}</p>
          </section>
        )}

        <section className="card" aria-labelledby="h-budgeted">
          <div className="card-head"><h2 className="card-title" id="h-budgeted">Budgets</h2><span className="faint num">{budgeted.length}</span></div>
          {!anyBudget ? (
            <p className="t-callout muted" data-testid="budget-empty"><PieChart size={16} style={{ verticalAlign: -3, marginRight: 6 }} aria-hidden />No budgets yet. Set an amount for any category below.</p>
          ) : (
            <>
              <div className="budget-row head" aria-hidden>
                <span>Category</span><span>Progress</span><span className="right">Spent</span><span className="right">Budget</span><span className="right">Left</span>
              </div>
              {budgeted.map((r) => <Row key={r.categoryId} r={r} />)}
            </>
          )}
        </section>

        <section className="card" aria-labelledby="h-unbudgeted">
          <div className="card-head"><h2 className="card-title" id="h-unbudgeted">Not budgeted</h2>{b.spentUnbudgetedCents > 0 && <span className="num muted"><Money cents={b.spentUnbudgetedCents} currency={cur} /> spent</span>}</div>
          {unbudgeted.map((r) => <Row key={r.categoryId} r={r} />)}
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
              <summary>{idleRows.length} categor{idleRows.length === 1 ? 'y' : 'ies'} with no spending</summary>
              {idleRows.map((r) => <Row key={r.categoryId} r={r} />)}
            </details>
          )}
          {unbudgeted.length === 0 && b.uncategorizedCents === 0 && idleRows.length === 0 && <p className="t-callout muted">Every category has a budget.</p>}
        </section>

        {/* Phase 10J: where the month's spending went, after the budgets (owner: budgets first) */}
        {(share.slices.length > 0 || anyBudget) && (
          <section className="card" aria-labelledby="h-where">
            <div className="card-head"><h2 className="card-title" id="h-where">{RING_TITLE[ringTab]}</h2></div>
            {/* Phase 10M (EveryDollar-style): the same ring shows what was planned, spent or is left */}
            <div className="utabs" role="tablist" aria-label="Show">
              {/* Phase 16: Animate UI Highlight slides the underline to the chosen tab (instant under reduced motion) */}
              <Highlight controlledItems value={ringTab} hover={false} click={false} className="utab-bar" containerClassName="utab-track" mode="parent">
                {(['planned', 'spent', 'left'] as const).map((t) => (
                  <HighlightItem key={t} value={t} asChild>
                    <button type="button" role="tab" aria-selected={ringTab === t} className={ringTab === t ? 'on' : ''} onClick={() => setRingTab(t)} data-testid={`ring-tab-${t}`}>{RING_TAB[t]}</button>
                  </HighlightItem>
                ))}
              </Highlight>
            </div>
            {ringTab === 'spent' ? (
              share.slices.length > 0 ? <SpendingRing share={share} colors={colors} icons={icons} currency={cur} monthName={formatMonthYear(from).split(' ')[0]!} /> : <p className="t-callout muted">{REPORTS_UI.noSpending}</p>
            ) : ring.slices.length > 0 ? (
              <SpendingRing share={{ ...share, slices: ring.slices, purchasesCents: ring.totalCents, spendingCents: ring.totalCents, refundsCents: 0 }} colors={colors} icons={icons} currency={cur} monthName=""
                centre={ringTab === 'planned' ? 'budgeted' : 'left to spend'} pctOf={ringTab === 'planned' ? 'of the budget' : 'of what’s left'}
                note={ringTab === 'planned' ? 'Your monthly budgets. Categories without a budget aren’t included.' : 'What is left of each budget this month; an overspent budget has nothing left.'} />
            ) : <p className="t-callout muted">{ringTab === 'planned' ? 'No budgets set yet.' : 'Nothing left in any budget this month.'}</p>}
          </section>
        )}
      </div>
    </div>
  );

  function Row({ r }: { r: BudgetRow }) {
    const pct = budgetRowPct(r);
    const idle = r.budgetCents === null && r.spentCents === 0 && !view.plannedByCategory.get(r.categoryId); // Phase 9A: planned-only rows stay visible
    return (
      <div className={`budget-row ${idle ? 'idle' : ''}`} data-testid={`budget-${r.categoryId}`}>
        <span className="name">
          {/* Phase 10J: on phones a ring around the category's circle fills as it is spent (the dot is today); the bar
              beside it says the same for assistive technology and on wide screens */}
          <span className="bring" aria-hidden>
            {r.budgetCents !== null && (
              <svg className="bring-arc" viewBox="0 0 48 48" width="48" height="48">
                <circle cx="24" cy="24" r="21" fill="none" strokeWidth="4" className="bring-track" />
                <circle cx="24" cy="24" r="21" fill="none" strokeWidth="4" strokeLinecap="round" className={`bring-fill ${r.over ? 'over' : ''}`} stroke={r.over ? undefined : colors.get(r.categoryId)} strokeDasharray={`${Math.max(0.01, (pct / 100) * RING_C)} ${RING_C}`} transform="rotate(-90 24 24)" />
                {isCurrent && <circle className="bring-today" r="2.2" cx={24 + 21 * Math.sin((monthPct / 100) * 2 * Math.PI)} cy={24 - 21 * Math.cos((monthPct / 100) * 2 * Math.PI)} />}
              </svg>
            )}
            <span className="cat-icon sm cc" style={colors.get(r.categoryId) ? ({ '--cc': colors.get(r.categoryId) } as CSSProperties) : undefined}><CategoryIcon name={r.icon} size={15} /></span>
          </span>
          <button onClick={() => open(r.categoryId)} aria-label={`${r.name}: view transactions`}>{r.name}</button>
        </span>
        <span className="col-meter">
          {r.budgetCents !== null && (
            <div className={`meter ${r.over ? 'over' : ''}`} role="img" aria-label={`${pct}% of budget spent`}>
              <span style={{ width: `${pct}%` }} />
              {isCurrent && <i style={{ left: `${monthPct}%` }} />}
            </div>
          )}
        </span>
        <span className="right num col-spent"><span className="sr-only">Spent </span><Money cents={r.spentCents} currency={cur} /></span>
        <BudgetInput key={`${r.categoryId}:${r.budgetCents}`} row={r} />
        <span className="right col-left">
          {r.remainingCents === null ? (
            <span className="faint">Not budgeted</span>
          ) : r.over ? (
            <span key="over" className="left-text neg value-in"><AlertTriangle size={14} /> Over by <Money cents={-r.remainingCents} currency={cur} animate /></span>
          ) : (
            <span key="left" className="left-text"><Money cents={r.remainingCents} currency={cur} animate /> left</span>
          )}
          {(view.plannedByCategory.get(r.categoryId) ?? 0) !== 0 && <span className="planned-text" data-testid={`budget-planned-${r.categoryId}`}>{BUDGET_UI.planned(formatCents(view.plannedByCategory.get(r.categoryId)!, cur))}</span>}
        </span>
      </div>
    );
  }
}

const RING_C = 2 * Math.PI * 21;

function BudgetInput({ row }: { row: BudgetRow }) {
  const data = useData();
  const run = useRun();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const initial = row.budgetCents === null ? '' : centsToDecimalString(row.budgetCents);
  const [value, setValue] = useState(initial);
  const [invalid, setInvalid] = useState(false);
  const commit = async () => {
    const text = value.trim();
    if (text === initial) return;
    const next: Cents | null = text === '' ? null : parseAmountInput(text, cur);
    if (text !== '' && next === null) {
      // Phase 9D: say why ("1,250" is unclear; "12 50" isn't an amount) instead of only marking the field
      setInvalid(true);
      const why = parseAmountDetailed(text, cur);
      toast({ message: why.ok ? 'Could not read that amount' : why.message, tone: 'error' });
      return;
    }
    setInvalid(false);
    const r = await run((ctx) => updateCategory(ctx, row.categoryId, { budgetCents: next }), { undoLabel: `Budget for ${row.name}` });
    if (!r.ok) {
      setInvalid(true);
      toast({ message: r.errors[0]?.message ?? 'Could not save the budget', tone: 'error' });
    }
  };
  return (
    <input
      className="input num"
      inputMode="decimal"
      placeholder="Set"
      aria-label={`Monthly budget for ${row.name}`}
      aria-invalid={invalid}
      value={value}
      onChange={(e) => setValue(e.target.value.replace(/[^\d.,]/g, ''))}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') setValue(initial);
      }}
    />
  );
}
