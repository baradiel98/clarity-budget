import { motion } from 'motion/react';
import { SETTLE } from '../lib/springs';
import { Arc, Bar, Fill, useLater } from '../ui/Sprung';
import { ArrowDownLeft, ArrowUpRight, BarChart3, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { barAmount, buildReportsView, buildWeekSpending, pctText, REPORTS_UI, weeklySpending, weeklyWords } from '@clarity/data';
import { formatCents, formatMonthYear, formatShortDate, monthNameShort, TERMS, tr } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useSession } from '../state/session';
import { useUi } from '../state/ui';
import { categoryColors } from '../ui/categoryColor';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { WeekBars } from '../ui/WeekBars';
import { WeekCard } from './WeekCard';
import { WeeklyBars } from '../ui/WeeklyBars';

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
        <Segmented label={tr('Period', 'Periodo')} value={span} onChange={setSpan} options={[{ value: '6', label: tr('6 months', '6 meses') }, { value: '12', label: tr('12 months', '12 meses') }]} />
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
            <div className="group-head"><h2 className="group-title" id="h-month">{tr(`${formatMonthYear(today)} so far`, `${formatMonthYear(today)} hasta ahora`)}</h2></div>
            <div className="tile r12">
              <div className="r12-total"><b className="num" data-testid="report-by-week-spent"><Money cents={weekly.soFarCents} currency={cur} /></b><span>{tr(`spent through ${formatShortDate(today)}`, `gastado hasta el ${formatShortDate(today)}`)}</span></div>
              {weeklyLine && <p className="r12-line" data-testid="report-by-week-line">{weeklyLine}</p>}
              <WeeklyBars w={weekly} currency={cur} today={today} detail={(week) => <WeekCard week={week} />} />
            </div>
          </section>
          {/* Phase 11B: what was spent in the last 7 days, by category (moved here from Home, owner-approved spec) */}
          <section className="group" aria-labelledby="h-week" data-testid="report-week">
            <div className="group-head"><h2 className="group-title" id="h-week">{tr('This week', 'Esta semana')}</h2></div>
            <div className="tile"><WeekBars week={week} colors={colors} names={catNames} currency={cur} /></div>
          </section>
          <div className="grid dash-mid">
            <section className="card" aria-labelledby="r-ie">
              <div className="card-head">
                <h2 className="card-title" id="r-ie">{tr('Income and spending', 'Ingresos y gastos')}</h2>
                <div className="legend" style={{ marginTop: 0 }} aria-hidden><span><i className="in" /> {tr('Income', 'Ingresos')}</span><span><i className="spend" /> {tr('Spending', 'Gastos')}</span></div>
              </div>
              {/* Phase 62 (review M11): every bar has its figure under it; twelve months are two rows of six on one scale, so that the figures fit a phone */}
              {(series.length > 6 ? [series.slice(0, 6), series.slice(6)] : [series]).map((band) => {
                // one scale for both rows: a row is only as tall as its own largest amount needs
                const top = Math.max(1, ...band.map((p) => Math.max(p.incomeCents, p.spendingCents)));
                return <div key={band[0]!.month} className="bar-band">
              <div className="bars r21" style={{ height: 26 + Math.round((184 * top) / max) }} role="group" aria-label={tr('Months. Choose one to see its categories.', 'Meses. Elige uno para ver sus categorías.')}>
                {/* Phase 21: a dashed guide at the chosen month's spending (Phase 62: level with that bar; it was 14 px too high, by the box's top padding), its amount at the left (the bars carry the words) */}
                {selPoint.spendingCents > 0 && band.includes(selPoint) && <motion.span layout="position" layoutDependency={`${selPoint.spendingCents}/${max}`} transition={SETTLE} className="bar-guide" aria-hidden style={{ bottom: `calc((100% - 26px) * ${selPoint.spendingCents / top})` }}><em className="num">{formatCents(selPoint.spendingCents, cur)}</em></motion.span>}
                {band.map((p) => (
                  <button key={p.month} className={`bar-col ${p.month === sel ? 'on' : ''}`} aria-pressed={p.month === sel} onClick={() => setPicked(p.month)} data-testid={`bar-${p.month}`}
                    aria-label={tr(`${formatMonthYear(`${p.month}-01`)}: income ${formatCents(p.incomeCents, cur)}, spending ${formatCents(p.spendingCents, cur)}`, `${formatMonthYear(`${p.month}-01`)}: ingresos ${formatCents(p.incomeCents, cur)}, gastos ${formatCents(p.spendingCents, cur)}`)}
                    title={tr(`${formatMonthYear(`${p.month}-01`)}\nIncome ${formatCents(p.incomeCents, cur)}\nSpending ${formatCents(p.spendingCents, cur)}`, `${formatMonthYear(`${p.month}-01`)}
Ingresos ${formatCents(p.incomeCents, cur)}
Gastos ${formatCents(p.spendingCents, cur)}`)}>
                    <span className="bar-pair">
                      <Bar className="bar in" on={`${p.incomeCents}/${max}`} style={{ height: `${(p.incomeCents * 100) / top}%`, borderRadius: 999, ...(p.incomeCents > 0 ? {} : { minHeight: 0 }) }} />
                      <Bar className="bar out" on={`${p.spendingCents}/${max}`} style={{ height: `${(Math.max(0, p.spendingCents) * 100) / top}%`, borderRadius: 999, ...(p.spendingCents > 0 ? {} : { minHeight: 0 }) }} />
                    </span>
                  </button>
                ))}
              </div>
              <div className="bar-labels" aria-hidden>{band.map((p) => (
                <span key={p.month} className={p.month === sel ? 'on' : ''}>{label(p.month)}<b className="num in">{barAmount(p.incomeCents, cur)}</b><b className="num out">{barAmount(p.spendingCents, cur)}</b></span>
              ))}</div>
              </div>;
              })}
              <p className="hint" style={{ margin: '12px 0 0' }}>{REPORTS_UI.barsNote}</p>
            </section>

            <section className="card" aria-labelledby="r-sel">
              <div className="card-head"><h2 className="card-title" id="r-sel">{formatMonthYear(from)}{sel === today.slice(0, 7) ? tr(' so far', ' hasta ahora') : ''}</h2></div>
              {/* Phase 21 (owner references): three ring gauges. Each ring is its amount's share of the larger of income and
                  spending, so the three are drawn to one scale; the words under them are the figures */}
              <div className="gauges" data-testid="report-gauges">
                <Gauge kind="in" label={tr('Income', 'Ingresos')} cents={selPoint.incomeCents} base={Math.max(selPoint.incomeCents, selPoint.spendingCents)} currency={cur} />
                <Gauge kind="out" label={tr('Spending', 'Gastos')} cents={selPoint.spendingCents} base={Math.max(selPoint.incomeCents, selPoint.spendingCents)} currency={cur} />
                <Gauge kind={selPoint.netCents < 0 ? 'neg' : 'net'} label={tr('Net', 'Neto')} cents={selPoint.netCents} base={Math.max(selPoint.incomeCents, selPoint.spendingCents)} currency={cur} testId="report-net" />
              </div>
              <button className="btn-link" onClick={() => navigate(`/transactions?from=${from}&to=${to}`)}>{tr('View these transactions', 'Ver estos movimientos')}</button>
            </section>
          </div>

          <div className="grid cols-2">
            <section className="card" aria-labelledby="r-cat">
              <div className="card-head">
                <h2 className="card-title" id="r-cat">{tr('Spending by category', 'Gastos por categoría')} <span className="faint" style={{ fontWeight: 500 }}>· {formatMonthYear(from)}</span></h2>
              </div>
              {byCat.length === 0 ? (
                <p className="t-callout muted">{REPORTS_UI.noSpending}</p>
              ) : (
                <div data-testid="report-categories">
                  <p className="hint" style={{ margin: '0 0 10px' }}>{REPORTS_UI.categoryNote}</p>
                  {byCat.map((r) => (
                    <button key={r.id ?? 'none'} className="hbar" data-testid="report-category" onClick={() => navigate(`/transactions?category=${r.id ?? '__none'}&from=${from}&to=${to}`)}
                      aria-label={tr(`${r.name}: ${formatCents(r.cents, cur)}${r.refundsCents ? ` (purchases ${formatCents(r.purchasesCents, cur)}, refunds ${formatCents(r.refundsCents, cur)})` : ''}${r.pct !== null ? `, ${REPORTS_UI.pctOfPurchases(pctText(r.pct, r.purchasesCents))}` : ''}. View transactions.`, `${r.name}: ${formatCents(r.cents, cur)}${r.refundsCents ? ` (compras ${formatCents(r.purchasesCents, cur)}, reembolsos ${formatCents(r.refundsCents, cur)})` : ''}${r.pct !== null ? `, ${REPORTS_UI.pctOfPurchases(pctText(r.pct, r.purchasesCents))}` : ''}. Ver movimientos.`)}>
                      <span className="name"><span className="dot" style={{ background: r.id ? colors.get(r.id) : undefined }} /> {r.name}</span>
                      <span className="num" style={{ fontWeight: 600 }}><Money cents={r.cents} currency={cur} />{r.pct !== null && <span className="pct">{pctText(r.pct, r.purchasesCents)}</span>}</span>
                      <span className="track"><Fill share={r.barPct / 100} style={{ background: (r.id && colors.get(r.id)) || 'var(--c-chart-neutral)' }} /></span>
                      {r.refundsCents > 0 && <span className="hbar-sub">{REPORTS_UI.rowRefunds(formatCents(r.purchasesCents, cur), formatCents(r.refundsCents, cur))}</span>}
                    </button>
                  ))}
                  {catTotals.refundsCents > 0 && <p className="hint" data-testid="report-reconcile" style={{ margin: '10px 0 0' }}>{REPORTS_UI.reconcile(formatCents(catTotals.purchasesCents, cur), formatCents(catTotals.refundsCents, cur), formatCents(catTotals.netCents, cur))}</p>}
                </div>
              )}
            </section>

            <section className="card flush" aria-labelledby="r-tbl">
              <h2 className="card-title mbm-title" id="r-tbl">{tr('Month by month', 'Mes a mes')}</h2>
              {/* each month's net, its income and spending under it, as in the phone app: four columns did not fit this card */}
              <div className="mbm" data-testid="report-table">
                {[...series].reverse().map((p) => {
                  const name = formatMonthYear(`${p.month}-01`);
                  const so = p.month === today.slice(0, 7) ? tr(' · so far', ' · hasta ahora') : '';
                  return (
                    <button key={p.month} className="mbm-row" aria-pressed={p.month === sel} onClick={() => setPicked(p.month)} data-testid={`report-row-${p.month}`}
                      aria-label={p.count
                        ? tr(`${name}${so}: income ${formatCents(p.incomeCents, cur)}, spending ${formatCents(p.spendingCents, cur)}, net ${formatCents(p.netCents, cur, { sign: 'always' })}`, `${name}${so}: ingresos ${formatCents(p.incomeCents, cur)}, gastos ${formatCents(p.spendingCents, cur)}, neto ${formatCents(p.netCents, cur, { sign: 'always' })}`)
                        : tr(`${name}${so}: nothing recorded`, `${name}${so}: nada registrado`)}>
                      <span>{name}<span className="faint">{so}</span></span>
                      {p.count ? <b className={`num ${p.netCents < 0 ? 'neg' : ''}`}><Money cents={p.netCents} currency={cur} sign="always" /></b> : <span className="faint">{tr('None', 'Ninguno')}</span>}
                      {p.count > 0 && <small><InOut income={p.incomeCents} spending={p.spendingCents} currency={cur} /></small>}
                    </button>
                  );
                })}
                <div className="mbm-row mbm-total" data-testid="report-total">
                  <b>{tr(`Total, ${span} months`, `Total, ${span} meses`)}</b>
                  <b className={`num ${totals.netCents < 0 ? 'neg' : ''}`}><Money cents={totals.netCents} currency={cur} sign="always" /></b>
                  <small><InOut income={totals.incomeCents} spending={totals.spendingCents} currency={cur} /></small>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}

const G_R = 26;
const G_C = 2 * Math.PI * G_R;

/** Phase 21: a small ring gauge (270° track) with an icon in the middle and the label and amount under it. */
function Gauge({ kind, label, cents, base, currency, testId }: { kind: 'in' | 'out' | 'net' | 'neg'; label: string; cents: number; base: number; currency: string; testId?: string }) {
  const arc = G_C * 0.75;
  const later = useLater();
  const share = base > 0 ? Math.min(1, Math.abs(cents) / base) : 0;
  const Icon = kind === 'in' ? ArrowDownLeft : kind === 'out' ? ArrowUpRight : Scale;
  return (
    <div className={`gauge ${kind}`}>
      <span className="gauge-pic" aria-hidden>
        <svg width="72" height="72" viewBox="0 0 72 72">
          <circle cx="36" cy="36" r={G_R} className="g-track" strokeDasharray={`${arc} ${G_C}`} transform="rotate(135 36 36)" />
          {share > 0 && <Arc cx="36" cy="36" r={G_R} className="g-fill" len={Math.max(0.01, arc * share)} round={G_C} fresh={later} transform="rotate(135 36 36)" />}
        </svg>
        <span className="g-ico"><Icon size={16} /></span>
      </span>
      <span className="g-label">{label}</span>
      <b className={`num g-amt ${kind === 'neg' ? 'neg' : ''}`} data-testid={testId}><Money cents={cents} currency={currency} sign={kind === 'net' || kind === 'neg' ? 'always' : 'auto'} /></b>
    </div>
  );
}

/** "Income $1,860.00 · Spending $1,723.73", breaking only between the two. */
function InOut({ income, spending, currency }: { income: number; spending: number; currency: string }) {
  return <><span className="nowrap">{tr('Income', 'Ingresos')} <Money cents={income} currency={currency} /> ·</span> <span className="nowrap">{tr('Spending', 'Gastos')} <Money cents={spending} currency={currency} /></span></>;
}
