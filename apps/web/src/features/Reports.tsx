import { BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { buildReportsView, buildWeekSpending, REPORTS_UI, weeklySpending, weeklyWords } from '@clarity/data';
import { formatCents, formatMonthYear, formatShortDate, monthNameShort, TERMS } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useSession } from '../state/session';
import { useUi } from '../state/ui';
import { categoryColors } from '../ui/categoryColor';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { WeekBars } from '../ui/WeekBars';
import { WeeklyBars, WeeklyList } from '../ui/WeeklyBars';

/** Income vs spending by month and spending by category. Only recorded transactions; nothing estimated. */
export function Reports() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const ui = useUi();
  const cur = data.settings.baseCurrency;
  const [span, setSpan] = useState<'6' | '12'>('6');
  const [picked, setPicked] = useState<string | null>(null);
  // Phase 8A: base-currency accounts only; activity in other currencies is named, never added or converted.
  // Phase 8G: every figure comes from the shared `buildReportsView` (packages/data), as on mobile.
  const v = useMemo(() => buildReportsView(data, today, Number(span), picked), [data, today, span, picked]);
  const { months, series, currencyNote, selected: sel, selectedPoint: selPoint, from, to, categories: byCat, categoryTotals: catTotals, max, totals, hasAny } = v;
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);
  const week = useMemo(() => buildWeekSpending(data, today), [data, today]); // Phase 11B: moved here from Home
  const catNames = useMemo(() => new Map(data.categories.map((c) => [c.id, c.name])), [data.categories]);
  // Phase 12D (owner-approved): this month's spending by week, against last month by the same day
  const weekly = useMemo(() => weeklySpending(data, today), [data, today]);
  const weeklyLine = weeklyWords(weekly, cur);
  const label = (month: string) => `${monthNameShort(Number(month.slice(5, 7)))}${month.endsWith('-01') || month === months[0] ? ` ’${month.slice(2, 4)}` : ''}`;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{REPORTS_UI.title}</h1>
          <div className="sub muted t-callout">{REPORTS_UI.intro}</div>
        </div>
        <Segmented label="Period" value={span} onChange={setSpan} options={[{ value: '6', label: '6 months' }, { value: '12', label: '12 months' }]} />
      </div>

      {currencyNote && <div className="callout" role="note" data-testid="currency-note" style={{ marginBottom: 16 }}>{currencyNote}</div>}
      {!hasAny ? (
        <div className="card empty">
          <div className="ico"><BarChart3 size={24} /></div>
          <div className="t-headline">{currencyNote ? REPORTS_UI.emptyCurrency(cur) : REPORTS_UI.empty}</div>
          <div className="t-callout">{REPORTS_UI.emptyHint}</div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}>{TERMS.addTransaction}</button>
            <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          {/* Phase 12D: this month by week, last month's weeks behind (owner-approved combined design) */}
          <section className="group" aria-labelledby="h-month" data-testid="report-by-week">
            <div className="group-head"><h2 className="group-title" id="h-month">{formatMonthYear(today)} so far</h2></div>
            <div className="tile r12">
              <div className="r12-total"><b className="num" data-testid="report-by-week-spent"><Money cents={weekly.soFarCents} currency={cur} /></b><span>spent through {formatShortDate(today)}</span></div>
              <WeeklyBars w={weekly} currency={cur} />
              <WeeklyList w={weekly} currency={cur} today={today} />
              {weeklyLine && <p className="r12-line" data-testid="report-by-week-line">{weeklyLine}</p>}
            </div>
          </section>
          {/* Phase 11B: what was spent in the last 7 days, by category (moved here from Home, owner-approved spec) */}
          <section className="group" aria-labelledby="h-week" data-testid="report-week">
            <div className="group-head"><h2 className="group-title" id="h-week">This week</h2></div>
            <div className="tile"><WeekBars week={week} colors={colors} names={catNames} currency={cur} /></div>
          </section>
          <div className="grid dash-mid">
            <section className="card" aria-labelledby="r-ie">
              <div className="card-head">
                <h2 className="card-title" id="r-ie">Income and spending</h2>
                <div className="legend" style={{ marginTop: 0 }} aria-hidden><span><i className="in" /> Income</span><span><i className="spend" /> Spending</span></div>
              </div>
              <div className="bars" role="group" aria-label="Months. Choose one to see its categories.">
                {series.map((p, i) => (
                  <button key={p.month} className="bar-col" aria-pressed={p.month === sel} onClick={() => setPicked(p.month)} data-testid={`bar-${p.month}`}
                    aria-label={`${formatMonthYear(`${p.month}-01`)}: income ${formatCents(p.incomeCents, cur)}, spending ${formatCents(p.spendingCents, cur)}`}
                    title={`${formatMonthYear(`${p.month}-01`)}\nIncome ${formatCents(p.incomeCents, cur)}\nSpending ${formatCents(p.spendingCents, cur)}`}>
                    <span className="bar-pair">
                      <span className="bar in" style={{ height: `${(p.incomeCents * 100) / max}%`, ['--i' as string]: i }} />
                      <span className="bar out" style={{ height: `${(Math.max(0, p.spendingCents) * 100) / max}%`, ['--i' as string]: i }} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="bar-labels" aria-hidden>{series.map((p) => <span key={p.month} className={p.month === sel ? 'on' : ''}>{label(p.month)}</span>)}</div>
            </section>

            <section className="card" aria-labelledby="r-sel">
              <div className="card-head"><h2 className="card-title" id="r-sel">{formatMonthYear(from)}{sel === today.slice(0, 7) ? ' so far' : ''}</h2></div>
              <div className="eq" style={{ margin: 0 }}>
                <div><span>Income</span><span className="num pos"><Money cents={selPoint.incomeCents} currency={cur} /></span></div>
                <div><span>Spending</span><span className="num"><Money cents={selPoint.spendingCents} currency={cur} /></span></div>
                <div className="total"><span>Net</span><span className={`num ${selPoint.netCents < 0 ? 'neg' : ''}`} data-testid="report-net"><Money cents={selPoint.netCents} currency={cur} sign="always" /></span></div>
              </div>
              <button className="btn-link" onClick={() => navigate(`/transactions?from=${from}&to=${to}`)}>View these transactions</button>
            </section>
          </div>

          <div className="grid cols-2">
            <section className="card" aria-labelledby="r-cat">
              <div className="card-head">
                <h2 className="card-title" id="r-cat">Spending by category <span className="faint" style={{ fontWeight: 500 }}>· {formatMonthYear(from)}</span></h2>
              </div>
              {byCat.length === 0 ? (
                <p className="t-callout muted">{REPORTS_UI.noSpending}</p>
              ) : (
                <div data-testid="report-categories">
                  <p className="hint" style={{ margin: '0 0 10px' }}>{REPORTS_UI.categoryNote}</p>
                  {byCat.map((r) => (
                    <button key={r.id ?? 'none'} className="hbar" data-testid="report-category" onClick={() => navigate(`/transactions?category=${r.id ?? '__none'}&from=${from}&to=${to}`)}
                      aria-label={`${r.name}: ${formatCents(r.cents, cur)}${r.refundsCents ? ` (purchases ${formatCents(r.purchasesCents, cur)}, refunds ${formatCents(r.refundsCents, cur)})` : ''}${r.pct !== null ? `, ${REPORTS_UI.pctOfPurchases(r.pct)}` : ''}. View transactions.`}>
                      <span className="name"><span className="dot" style={{ background: r.id ? colors.get(r.id) : undefined }} /> {r.name}</span>
                      <span className="num" style={{ fontWeight: 600 }}><Money cents={r.cents} currency={cur} />{r.pct !== null && <span className="pct" title={REPORTS_UI.pctOfPurchases(r.pct)}>{r.pct}%</span>}</span>
                      <span className="track"><span className="fill" style={{ width: `${r.barPct}%`, background: r.id ? colors.get(r.id) : 'var(--c-chart-neutral)' }} /></span>
                      {r.refundsCents > 0 && <span className="hbar-sub">{REPORTS_UI.rowRefunds(formatCents(r.purchasesCents, cur), formatCents(r.refundsCents, cur))}</span>}
                    </button>
                  ))}
                  {catTotals.refundsCents > 0 && <p className="hint" data-testid="report-reconcile" style={{ margin: '10px 0 0' }}>{REPORTS_UI.reconcile(formatCents(catTotals.purchasesCents, cur), formatCents(catTotals.refundsCents, cur), formatCents(catTotals.netCents, cur))}</p>}
                </div>
              )}
            </section>

            <section className="card flush" aria-labelledby="r-tbl">
              <div style={{ padding: '22px 24px 8px' }}><h2 className="card-title" id="r-tbl">Month by month</h2></div>
              <div className="table-wrap">
                <table className="data" data-testid="report-table">
                  <thead><tr><th>Month</th><th className="right">Income</th><th className="right">Spending</th><th className="right">Net</th></tr></thead>
                  <tbody>
                    {[...series].reverse().map((p) => (
                      <tr key={p.month} aria-selected={p.month === sel} onClick={() => setPicked(p.month)} style={{ cursor: 'pointer' }}>
                        <td>{formatMonthYear(`${p.month}-01`)}{p.month === today.slice(0, 7) ? <span className="faint"> · so far</span> : ''}</td>
                        <td className="right num">{p.count ? <Money cents={p.incomeCents} currency={cur} /> : <span className="faint">None</span>}</td>
                        <td className="right num">{p.count ? <Money cents={p.spendingCents} currency={cur} /> : <span className="faint">None</span>}</td>
                        <td className={`right num ${p.netCents < 0 ? 'neg' : ''}`} style={{ fontWeight: 600 }}>{p.count ? <Money cents={p.netCents} currency={cur} sign="always" /> : <span className="faint">None</span>}</td>
                      </tr>
                    ))}
                    <tr className="group total">
                      <td>Total, {span} months</td>
                      <td className="right num"><Money cents={totals.incomeCents} currency={cur} /></td>
                      <td className="right num"><Money cents={totals.spendingCents} currency={cur} /></td>
                      <td className="right num"><Money cents={totals.netCents} currency={cur} sign="always" /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
