import { useEffect, useMemo, useRef, useState } from 'react';
import type { Forecast, ForecastEvent } from '@clarity/engine';
import { formatCents, formatShortDate, formatWeekdayDate, type Cents, type ISODate, tr } from '@clarity/shared';

interface Point {
  date: ISODate;
  kind: 'recorded' | 'projected';
  /** Balance at the end of the day. */
  end: Cents;
  /** Lowest balance during the day (bills are applied before income). */
  low: Cents;
  events: ForecastEvent[];
}

interface Props {
  /** Recorded available cash for days before today (may be empty). */
  history: readonly { date: ISODate; cents: Cents }[];
  forecast: Forecast;
  currency: string;
  reserve: Cents;
  monthEnd: ISODate;
}

function niceStep(span: number): number {
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1)));
  const n = raw / mag;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
}

/**
 * Cash over time. Solid line = balances you recorded; dashed line = projection from the engine.
 * Every value comes from the engine's forecast days; nothing is computed here except positions.
 */
export function ForecastChart({ history, forecast, currency, reserve, monthEnd }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [cursor, setCursor] = useState<number | null>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => { setWidth(el.clientWidth); setHeight(el.clientHeight); };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);

  const points = useMemo<Point[]>(
    () => [
      ...history.map((h) => ({ date: h.date, kind: 'recorded' as const, end: h.cents, low: h.cents, events: [] })),
      ...forecast.days.map((d) => ({ date: d.date, kind: 'projected' as const, end: d.endCashCents, low: d.lowCashCents, events: d.events.filter((e) => e.cashDeltaCents !== 0) })),
    ],
    [history, forecast],
  );

  // The chart fills the space its container gives it (the area is sized by CSS, never by the chart).
  const H = Math.max(220, height || 248);
  const n = points.length;
  const todayIdx = history.length;
  const fmt = (c: Cents) => formatCents(c, currency);

  // Y scale first: the axis labels get their own gutter on the left, sized from the widest label, so they
  // can never sit on top of the balance lines, the low-point marker or the event markers.
  const scale = useMemo(() => {
    const lows = points.map((p) => p.low);
    const highs = points.map((p) => p.end);
    const min = Math.min(0, ...lows);
    const max = Math.max(...highs, ...lows, reserve, 100);
    const step = niceStep(max - min);
    const top = Math.ceil(max / step) * step;
    const bottom = Math.floor(min / step) * step;
    const ticks: number[] = [];
    for (let v = bottom; v <= top; v += step) ticks.push(v);
    const labels = ticks.map((v) => formatCents(v, currency, { compact: true }));
    const gutter = Math.ceil(Math.max(...labels.map((l) => textWidth(l, 500)), 14)) + 10; // Phase 10D: measured in the chart's own font
    return { top, bottom, ticks, labels, gutter };
  }, [points, reserve, currency]);
  const pad = { t: 16, b: 44, l: scale.gutter, r: 4 };

  const geo = useMemo(() => {
    if (n < 2 || width <= 0) return null;
    const { top, bottom, ticks } = scale;
    const x = (i: number) => pad.l + (i / (n - 1)) * (width - pad.l - pad.r);
    const y = (v: number) => pad.t + (1 - (v - bottom) / (top - bottom || 1)) * (H - pad.t - pad.b);
    let rec = '';
    for (let i = 0; i < todayIdx; i++) rec += `${i === 0 ? 'M' : 'V'}${i === 0 ? `${x(0)},` : ''}${y(points[i]!.end)} H${x(i + 1)} `;
    let proj = `M${x(todayIdx)},${y(forecast.startCashCents)} `;
    for (let i = todayIdx; i < n; i++) {
      const p = points[i]!;
      proj += `V${y(p.low)} V${y(p.end)} `;
      if (i < n - 1) proj += `H${x(i + 1)} `;
    }
    const area = `${proj}V${y(bottom)} H${x(todayIdx)} Z`;
    let lowIdx = todayIdx;
    for (let i = todayIdx; i < n; i++) if (points[i]!.low < points[lowIdx]!.low) lowIdx = i;
    return { x, y, rec, proj, area, ticks, lowIdx, bottom };
  }, [points, n, width, H, scale, pad.l, todayIdx, forecast.startCashCents]);

  const last = points[n - 1];
  const lowP = geo ? points[geo.lowIdx]! : null;
  /**
   * Where the "Lowest …" label goes: the first of below-right, below-left, above-right, above-left of the dot
   * whose box stays inside the plot and does not cross the line (step chart: within the box's x-span the line
   * covers every value between the min and max of the points it passes).
   */
  const lowLabel = useMemo(() => {
    if (!geo || !lowP) return null;
    const text = tr(`Lowest ${fmt(lowP.low)}`, `Más bajo ${fmt(lowP.low)}`);
    const w = textWidth(text, 600) + 4; // Phase 10D: measured in the chart's own font (was a fixed 6.9 px per character for Inter)
    const fs = chartFontPx();
    const cx = geo.x(geo.lowIdx);
    const cy = geo.y(lowP.low);
    const plotBottom = H - pad.b - 4;
    const step = (width - pad.l - pad.r) / Math.max(1, n - 1);
    const crosses = (x0: number, x1: number, y0: number, y1: number) => {
      const i0 = Math.max(0, Math.floor((x0 - pad.l) / step) - 1);
      const i1 = Math.min(n - 1, Math.ceil((x1 - pad.l) / step) + 1);
      let lo = Infinity, hi = -Infinity;
      for (let i = i0; i <= i1; i++) for (const v of [points[i]!.end, points[i]!.low]) { const yy = geo.y(v); lo = Math.min(lo, yy); hi = Math.max(hi, yy); }
      return y0 < hi + 2 && y1 > lo - 2;
    };
    const cands = [16, -9, 30, -23, 44, -37].flatMap((dy) => [
      { dx: 8, dy, anchor: 'start' as const },
      { dx: -8, dy, anchor: 'end' as const },
    ]).map((c) => {
      const x = cx + c.dx;
      const y = Math.min(cy + c.dy, plotBottom);
      const x0 = c.anchor === 'start' ? x : x - w;
      const box = { x0, x1: x0 + w, y0: y - Math.ceil(fs * 1.1), y1: y + Math.ceil(fs * 0.4) }; // Phase 10D: the label's real line box (ascent and descent of the chart font)
      const inside = box.x0 >= pad.l && box.x1 <= width - pad.r && box.y0 >= 0 && box.y1 <= H - pad.b;
      return { x, y, anchor: c.anchor, ok: inside && !crosses(box.x0, box.x1, box.y0, box.y1), inside };
    });
    const pick = cands.find((c) => c.ok);
    // No clear spot next to the dot (narrow phone charts): show it as a caption above the chart instead of over the line.
    if (!pick) return { inPlot: false as const, text, date: lowP.date };
    return { inPlot: true as const, x: pick.x, y: pick.y, anchor: pick.anchor, text, date: lowP.date };
  }, [geo, lowP, H, width, n, points, pad.l, pad.r, pad.b, fmt]);
  const summary = last && lowP ? tr(`Cash from ${formatShortDate(points[0]!.date)} to ${formatShortDate(last.date)}. Projected ${fmt(last.end)} on ${formatShortDate(last.date)}. Lowest ${fmt(lowP.low)} on ${formatShortDate(lowP.date)}.`, `Efectivo del ${formatShortDate(points[0]!.date)} al ${formatShortDate(last.date)}. Proyectado ${fmt(last.end)} el ${formatShortDate(last.date)}. Más bajo ${fmt(lowP.low)} el ${formatShortDate(lowP.date)}.`) : tr('Not enough data for a chart yet.', 'Aún no hay datos suficientes para una gráfica.');

  const pick = (clientX: number) => {
    if (!geo || !box.current) return;
    const r = box.current.getBoundingClientRect();
    const f = (clientX - r.left - pad.l) / (width - pad.l - pad.r);
    setCursor(Math.max(0, Math.min(n - 1, Math.round(f * (n - 1)))));
  };

  const cur = cursor !== null ? points[cursor] : null;
  const meIdx = points.findIndex((p) => p.date === monthEnd);

  /** Date labels: today, the last day and month-end first, then weekly dates wherever they fit without colliding. */
  const xLabels = (x: (i: number) => number) => {
    const out: { i: number; x: number; text: string; anchor: 'start' | 'middle' | 'end'; strong?: boolean }[] = [];
    const MIN_GAP = 64;
    const place = (i: number, text: string, strong = false) => {
      if (i < 0 || i >= n) return;
      const px = x(i);
      if (out.some((o) => Math.abs(o.x - px) < MIN_GAP)) return;
      const anchor = px < 28 ? 'start' : px > width - 28 ? 'end' : 'middle';
      out.push({ i, x: anchor === 'start' ? pad.l : anchor === 'end' ? width - pad.r : px, text, anchor, strong });
    };
    place(todayIdx, tr('Today', 'Hoy'), true);
    place(n - 1, formatShortDate(points[n - 1]!.date));
    if (meIdx > todayIdx && meIdx < n - 1) place(meIdx, formatShortDate(monthEnd));
    if (todayIdx > 3) place(0, formatShortDate(points[0]!.date));
    for (let i = todayIdx + 7; i < n - 1; i += 7) place(i, formatShortDate(points[i]!.date));
    for (let i = todayIdx - 7; i > 0; i -= 7) place(i, formatShortDate(points[i]!.date));
    return out;
  };

  return (
    <div className="chart-box">
      {lowLabel && !lowLabel.inPlot && <div className={`fc-low-caption ${lowP!.low < 0 ? "neg" : ""}`} aria-hidden="true"><span className="fc-low-dot" />{lowLabel.text} · {formatShortDate(lowLabel.date)}</div>}
      <div className="chart-area" ref={box}>
      {geo && (
        <svg
          height={H}
          viewBox={`0 0 ${width} ${H}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          data-testid="forecast-chart"
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={() => setCursor(null)}
          onBlur={() => setCursor(null)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
              e.preventDefault();
              const base = cursor ?? todayIdx;
              setCursor(Math.max(0, Math.min(n - 1, base + (e.key === 'ArrowRight' ? 1 : -1))));
            } else if (e.key === 'Escape') setCursor(null);
          }}
        >
          <defs>
            <linearGradient id="fc-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" className="fc-stop-a" />
              <stop offset="100%" className="fc-stop-b" />
            </linearGradient>
          </defs>
          {geo.ticks.map((v, k) => (
            <g key={v}>
              <line x1={pad.l} x2={width} y1={geo.y(v)} y2={geo.y(v)} className={v === 0 && geo.bottom < 0 ? 'fc-zero' : 'fc-grid'} />
              <text className="fc-y" x={pad.l - 8} y={geo.y(v) + 4} textAnchor="end">{scale.labels[k]}</text>
            </g>
          ))}
          {reserve > 0 && <line x1={pad.l} x2={width} y1={geo.y(reserve)} y2={geo.y(reserve)} className="fc-reserve" />}
          {/* the lines, markers and lowest point draw in from left to right whenever the range changes */}
          <g className="fc-reveal" key={`${points[0]?.date}-${n}`}>
          <path d={geo.area} className="fc-area" />
          {geo.rec && <path d={geo.rec} className="fc-line recorded draw-in" pathLength={1} />}
          <path d={geo.proj} className="fc-line projected" />
          <line x1={geo.x(todayIdx)} x2={geo.x(todayIdx)} y1={pad.t} y2={H - pad.b} className="fc-today" />
          {meIdx > todayIdx && meIdx < n - 1 && <line x1={geo.x(meIdx)} x2={geo.x(meIdx)} y1={pad.t} y2={H - pad.b} className="fc-grid" />}
          {/* income / bill markers under the axis */}
          {points.map((p, i) => {
            if (i < todayIdx || p.events.length === 0) return null;
            const hasIn = p.events.some((e) => e.cashDeltaCents > 0);
            const hasOut = p.events.some((e) => e.cashDeltaCents < 0);
            return (
              <g key={p.date}>
                {hasIn && <circle cx={geo.x(i)} cy={H - pad.b + 8} r={3.5} className="fc-tick-in" />}
                {hasOut && <circle cx={geo.x(i)} cy={H - pad.b + (hasIn ? 17 : 8)} r={3.5} className="fc-tick-out" />}
              </g>
            );
          })}
          {lowP && (
            <g>
              <circle cx={geo.x(geo.lowIdx)} cy={geo.y(lowP.low)} r={4.5} className={`fc-dot ${lowP.low < 0 ? 'neg' : ''}`} />
              {lowLabel?.inPlot && <text x={lowLabel.x} y={lowLabel.y} textAnchor={lowLabel.anchor} className="fc-low">{lowLabel.text}</text>}
            </g>
          )}
          </g>
          {cur && cursor !== null && (
            <g>
              <line x1={geo.x(cursor)} x2={geo.x(cursor)} y1={pad.t} y2={H - pad.b} className="fc-cursor" />
              <circle cx={geo.x(cursor)} cy={geo.y(cur.end)} r={4.5} className="fc-dot cursor" />
            </g>
          )}
          {xLabels(geo.x).map((l) => (
            <text key={l.i} x={l.x} y={H - 6} textAnchor={l.anchor} className={l.strong ? 'fc-x strong' : 'fc-x'}>{l.text}</text>
          ))}
        </svg>
      )}
      {geo && cur && cursor !== null && (
        <div className="chart-tip" style={{ left: Math.max(0, Math.min(width - 230, geo.x(cursor) - 105)) }} data-testid="chart-tip">
          <div className="d">{formatWeekdayDate(cur.date)}{cursor === todayIdx ? tr(' · Today', ' · Hoy') : ''}</div>
          <div className="b num">{fmt(cur.end)}</div>
          <div className="e"><span>{cur.kind === 'recorded' ? tr('Recorded balance', 'Saldo registrado') : tr('Projected end of day', 'Fin del día proyectado')}</span></div>
          {cur.low !== cur.end && <div className="e"><span>{tr('Lowest that day', 'Lo más bajo ese día')}</span><span className="num">{fmt(cur.low)}</span></div>}
          {cur.events.slice(0, 5).map((e) => (
            <div key={e.id} className="e">
              <span>{e.label}{e.estimated ? tr(' (estimated)', ' (estimado)') : ''}{e.source === 'overdue' ? tr(' (overdue)', ' (vencido)') : ''}</span>
              <span className={`num ${e.cashDeltaCents > 0 ? 'pos' : ''}`}>{formatCents(e.cashDeltaCents, currency, { sign: 'always' })}</span>
            </div>
          ))}
          {cur.events.length > 5 && <div className="e"><span>{tr(`${cur.events.length - 5} more`, `${cur.events.length - 5} más`)}</span></div>}
        </div>
      )}
      </div>
      <div className="sr-only" aria-live="polite">{cur ? `${formatWeekdayDate(cur.date)}: ${fmt(cur.end)}${cur.events.length ? `, ${cur.events.map((e) => `${e.label} ${formatCents(e.cashDeltaCents, currency, { sign: 'always' })}`).join(', ')}` : ''}` : ''}</div>
      <div className="legend" aria-hidden>
        {history.length > 0 && <span><i className="rec" /> {tr('Recorded', 'Registrado')}</span>}
        <span><i className="proj" /> {tr('Projected', 'Proyectado')}</span>
        <span><i className="in" /> {tr('Income', 'Ingresos')}</span>
        <span><i className="out" /> {tr('Bills and transfers out', 'Facturas y transferencias salientes')}</span>
        {reserve > 0 && <span><i className="proj" style={{ borderColor: 'var(--c-warning)' }} /> {tr('Reserve', 'Reserva')}</span>}
      </div>
    </div>
  );
}

/**
 * Width of chart text in px, measured with the page's own typeface (the chart's labels are 13 px, `--fs-xs`) so label
 * placement stays right whatever font is in use. Falls back to a generous estimate where canvas text is unavailable.
 */
let measureCtx: CanvasRenderingContext2D | null | undefined;
function chartFontPx(): number {
  return typeof document === 'undefined' ? 13 : parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs-xs')) || 13;
}
function textWidth(text: string, weight: number): number {
  if (measureCtx === undefined) measureCtx = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
  if (!measureCtx) return text.length * 8;
  const root = getComputedStyle(document.documentElement);
  const size = parseFloat(root.getPropertyValue('--fs-xs')) || 13;
  measureCtx.font = `${weight} ${size}px ${root.getPropertyValue('--font-num') || root.getPropertyValue('--font-sans') || 'sans-serif'}`; // Phase 10G: chart text uses the number face
  return measureCtx.measureText(text).width;
}
