import { FlaskConical, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Listed, MovingRow, Unfold } from '../ui/Unfold';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  changedDays, describeEdit, editBadge, engineInput, evaluate, issuesByField, occurrenceChoices, pendingMoneyIn, proposeEdits, realExceptionOf,
  resultAnnouncement, rowExplanation, simulate, statusChoiceAllowed, summaryRows, todayStart, transferChoiceOfEdit, transferStatusOf, userLabelOf, warningChanges,
  whatIfDayExplanation, whatIfKindLabel, whatIfLedgerChoices, whatIfRecordLabel, WHATIF_KINDS, type Outcome, type ScenarioEdit, type ScenarioIssue,
  type SimulationResult, type SummaryRow, type WhatIfKind,
} from '@clarity/data';
import { planningWindowEnd, type Explanation } from '@clarity/engine';
import {
  centsToDecimalString, formatCents, formatShortDate, formatWeekdayDate, LEDGER_ALL_CASH, LEDGER_SHOW, amountProblem, parseAmountInput, transferStatusOptions, TRANSFER_STATUS_HINT, TRANSFER_STATUS_LABEL,
  WHATIF_ADD, WHATIF_AFTER, WHATIF_BADGE, WHATIF_BANNER, WHATIF_BEFORE, WHATIF_CALCULATING, WHATIF_DISCARD_CONFIRM, WHATIF_EMPTY, WHATIF_INVALID,
  WHATIF_INVALID_WHY, WHATIF_INVOLVES, WHATIF_NO_CHANGED_DAYS, WHATIF_OUTSIDE, WHATIF_PENDING_INCOME, WHATIF_PLANNED_HINT, WHATIF_START_OVER,
  WHATIF_START_OVER_CONFIRM, WHATIF_TITLE, WHATIF_TODAY_START, WHATIF_TODAY_START_NOTE, type ISODate, type TransferSettlementChoice, type WorkspaceData, tr } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useData, useSession } from '../state/session';
import { useUi } from '../state/ui';
import { takeWhatIfSeed } from '../state/whatif';
import { useHandoffOnce } from '../state/ask';
import { HANDOFF_FILLED } from '@clarity/ask';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { Spinner } from '../ui/Spinner';
import { WarningList } from '../ui/WarningList';
import { AccountSelect } from './AddTransaction';

/**
 * Phase 5B.2: the What-if screen. The scenario lives only in this component's state (never stored, never in the URL);
 * every figure comes from `simulate()` (Phase 5B.1) and the engine; this file formats and lays them out.
 */
type Ok = Extract<SimulationResult, { ok: true }>;
/** A calculated state is shown only while it matches the current data, date and changes (never a stale result). */
interface Calc { data: WorkspaceData; today: ISODate; edits: readonly ScenarioEdit[]; baseline: Outcome; result: SimulationResult | null }

/** Lets the "Calculating…" state paint before the synchronous engine run starts. */
const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn, 0));
const DAYS_SHOWN = 10;
const whatIfExplanation = (ex: Explanation): Explanation => ({ ...ex, title: `${WHATIF_BADGE}: ${ex.title}` });

export function WhatIf() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const ui = useUi();
  const cur = data.settings.baseCurrency;
  const [edits, setEdits] = useState<readonly ScenarioEdit[]>([]);
  const [calc, setCalc] = useState<Calc | null>(null);
  const [busy, setBusy] = useState(false);
  const [chooser, setChooser] = useState(false);
  const [form, setForm] = useState<{ kind: WhatIfKind; edit?: ScenarioEdit; issues?: ScenarioIssue[]; /** Phase 7D: filled in from Ask, not yet added */ isNew?: boolean } | null>(null);
  const [scope, setScope] = useState<string>('cash');
  const [announce, setAnnounce] = useState('');
  const seq = useRef(0);
  const nextId = useRef(0);
  const baselineCache = useRef<{ data: WorkspaceData; today: ISODate; outcome: Outcome } | null>(null);
  const latest = useRef({ data, today });
  latest.current = { data, today };
  const focusId = useRef<string | null>(null);
  /** Where focus goes after a Remove: the next change's Edit button, else "Add a change" (review F6). */
  const focusAfterRemove = useRef<{ editOf: string } | 'add' | null>(null);
  /**
   * The latest change list, updated the moment the user acts (review F4): every action and every recalculation starts
   * from it, never from a render's snapshot, so a quick second action or a data change can't bring back a removed change.
   */
  const editsRef = useRef<readonly ScenarioEdit[]>([]);
  const commit = (next: readonly ScenarioEdit[]) => { editsRef.current = next; setEdits(next); };

  /** Baseline for the current data and date, reused until either changes. */
  const baselineFor = (d: WorkspaceData, t: ISODate) => {
    const c = baselineCache.current;
    if (c && c.data === d && c.today === t) return c.outcome;
    const outcome = evaluate(d, t);
    baselineCache.current = { data: d, today: t, outcome };
    return outcome;
  };

  /**
   * Calculate `next` (all-or-nothing). For a draft (Add / Save), the change list is updated only when the whole
   * proposed scenario is valid; otherwise the form shows why and nothing changes.
   */
  const calculate = useCallback((next: readonly ScenarioEdit[], draft?: { kind: WhatIfKind; edit: ScenarioEdit }) => {
    const id = ++seq.current;
    setBusy(true);
    afterPaint(() => {
      if (id !== seq.current) return; // a newer change superseded this one
      const { data: d, today: t } = latest.current;
      const baseline = baselineFor(d, t);
      const result = next.length ? simulate(d, t, Date.now(), next, { baseline }) : null;
      setBusy(false);
      if (draft && result && !result.ok) { setForm({ kind: draft.kind, edit: draft.edit, issues: result.issues }); return; }
      if (draft) { setForm(null); focusId.current = draft.edit.id; }
      editsRef.current = next;
      setEdits(next);
      setCalc({ data: d, today: t, edits: next, baseline, result });
      setAnnounce(result?.ok ? resultAnnouncement(result, d.settings.baseCurrency) : result ? WHATIF_INVALID(new Set(result.issues.map((i) => i.editId)).size) : '');
    });
  }, []);

  // Phase 7D: a change handed over from Ask opens the change form filled in; nothing is added or calculated until the
  // user presses the form's own Add change.
  const askHandoff = useHandoffOnce('what_if');

  // First open: the hand-off from "Can I afford this?" (D1), else just the baseline.
  useEffect(() => {
    const seed = takeWhatIfSeed();
    if (seed) calculate([seed], { kind: 'purchase', edit: seed });
    else {
      calculate([]);
      if (askHandoff) setForm((f) => f ?? { kind: askHandoff.edit.kind, edit: { ...askHandoff.edit, id: `w${++nextId.current}` }, isNew: true });
    }
  }, [calculate]);

  // Real data or the date changed (another tab, an import, midnight): recalculate everything from the real data.
  useEffect(() => {
    if (calc && (calc.data !== data || calc.today !== today)) calculate(editsRef.current);
  }, [data, today]);

  // Move focus to a change card after it is added or saved, and to the next control after a Remove.
  useEffect(() => {
    if (focusId.current) { document.getElementById(`whatif-card-${focusId.current}`)?.focus(); focusId.current = null; }
    const f = focusAfterRemove.current;
    if (f) {
      focusAfterRemove.current = null;
      ((f !== 'add' && document.getElementById(`whatif-edit-${f.editOf}`)) || document.querySelector<HTMLElement>('[data-testid="whatif-add"]'))?.focus();
    }
  });

  const current = calc && calc.data === data && calc.today === today && calc.edits === edits ? calc : null;
  const result = current?.result ?? null;
  const ok = result?.ok ? result : null;
  const invalid = result && !result.ok ? result.issues : null;

  const remove = (id: string) => {
    const list = editsRef.current;
    const i = list.findIndex((e) => e.id === id);
    if (i < 0) return;
    const next = list.filter((e) => e.id !== id);
    const neighbour = next[i] ?? next[i - 1];
    focusAfterRemove.current = neighbour ? { editOf: neighbour.id } : 'add';
    commit(next); // shown at once; the old result no longer matches, so it is hidden until this list is calculated
    calculate(next);
  };
  const startOver = () => { if (editsRef.current.length < 2 || window.confirm(WHATIF_START_OVER_CONFIRM)) { focusAfterRemove.current = 'add'; commit([]); calculate([]); } };
  const close = () => navigate('/planning'); // asks first when there are changes (data-unsaved)
  const submit = (kind: WhatIfKind, e: ScenarioEdit) => calculate(proposeEdits(editsRef.current, e, today), { kind, edit: e });
  const newId = () => `w${++nextId.current}`;

  return (
    <div className="whatif" data-testid="whatif" data-unsaved={edits.length ? 'page' : undefined} data-leave={WHATIF_DISCARD_CONFIRM}>
      <div className="whatif-banner" role="note" data-testid="whatif-banner"><FlaskConical size={18} aria-hidden="true" /> <span>{WHATIF_BANNER}</span></div>
      <div className="page-head">
        <div>
          <h1 className="t-title1">{WHATIF_TITLE}</h1>
          <div className="sub muted t-callout">{tr('Try changes and compare them with your real forecast.', 'Prueba cambios y compáralos con tu pronóstico real.')}</div>
        </div>
        <div className="whatif-head-actions">
          {edits.length > 0 && <button className="btn btn-ghost" onClick={startOver} data-testid="whatif-start-over">{WHATIF_START_OVER}</button>}
          <button className="btn btn-secondary" onClick={close} data-testid="whatif-close"><X size={15} /> {tr('Close', 'Cerrar')}</button>
        </div>
      </div>
      <div className="sr-only" aria-live="polite" data-testid="whatif-live">{announce}</div>

      <div className="grid whatif-grid">
        <section className="card" aria-labelledby="h-changes" data-testid="whatif-changes">
          {/* Visual V4: adding sits with the changes it adds to */}
          <div className="card-head"><h2 className="card-title" id="h-changes">{tr(`Changes (${edits.length})`, `Cambios (${edits.length})`)}</h2><button className="btn btn-primary btn-sm" onClick={() => setChooser(true)} data-testid="whatif-add"><Plus size={14} /> {WHATIF_ADD}</button></div>
          <Unfold open={edits.length === 0}><p className="t-callout muted" data-testid="whatif-empty" style={{ margin: 0 }}>{WHATIF_EMPTY}</p></Unfold>
            <Listed className="whatif-list">{edits.map((e) => {
                const d = describeEdit(e, data);
                const errs = invalid ? Object.values(issuesByField(invalid, e.id)) : [];
                return (
                  <MovingRow key={e.id} as="li">
                  <div role="group" className={`whatif-card ${errs.length ? 'invalid' : ''}`} id={`whatif-card-${e.id}`} tabIndex={-1} data-testid="whatif-card" aria-label={tr(`${WHATIF_BADGE} change: ${d.title}, ${d.detail}`, `Cambio de ${WHATIF_BADGE}: ${d.title}, ${d.detail}`)}>
                    <div className="whatif-card-main">
                      <span className="badge whatif" data-testid="whatif-badge">{editBadge(e, today)}</span>
                      <div className="t" data-testid="whatif-card-title">{d.title}</div>
                      <div className="t-footnote muted">{d.detail}</div>
                      {pendingMoneyIn(e, today) && <div className="hint" data-testid="whatif-pending-note">{WHATIF_PENDING_INCOME}</div>}
                      {errs.map((m) => <div key={m} className="t-footnote neg" role="alert" data-testid="whatif-card-error">{m}</div>)}
                    </div>
                    <div className="whatif-card-acts">
                      <button className="btn btn-ghost btn-sm" id={`whatif-edit-${e.id}`} aria-label={tr(`Edit ${d.title}`, `Editar ${d.title}`)} onClick={() => setForm({ kind: e.kind, edit: e })} data-testid="whatif-edit"><Pencil size={14} /> {tr('Edit', 'Editar')}</button>
                      <button className="btn btn-ghost btn-sm" aria-label={tr(`Remove ${d.title}`, `Quitar ${d.title}`)} onClick={() => remove(e.id)} data-testid="whatif-remove"><Trash2 size={14} /> {tr('Remove', 'Quitar')}</button>
                    </div>
                  </div>
                  </MovingRow>
                );
              })}</Listed>
        </section>

        <section className="card" aria-labelledby="h-results" aria-busy={busy} data-testid="whatif-results">
          <div className="card-head"><h2 className="card-title" id="h-results">{edits.length ? tr(`${WHATIF_BEFORE} vs ${WHATIF_AFTER.toLowerCase()}`, `${WHATIF_BEFORE} vs. ${WHATIF_AFTER.toLowerCase()}`) : tr('Your forecast now', 'Tu pronóstico ahora')}</h2>{busy && <span className="row muted t-footnote" data-testid="whatif-busy"><Spinner /> {WHATIF_CALCULATING}</span>}</div>
          {invalid && !busy && (
            <div className="whatif-invalid" role="alert" data-testid="whatif-invalid">
              <p style={{ margin: 0 }}>{WHATIF_INVALID(new Set(invalid.map((i) => i.editId)).size)}</p>
              <p className="t-footnote muted" style={{ margin: '4px 0 0' }}>{WHATIF_INVALID_WHY}</p>
              {invalid.filter((i) => !i.editId).map((i) => <p key={i.message} className="t-footnote neg" style={{ margin: '4px 0 0' }}>{i.message}</p>)}
            </div>
          )}
          {!current && !invalid && <p className="t-callout muted" data-testid="whatif-pending">{WHATIF_CALCULATING}</p>}
          {current && !result && <div className="arrive"><Baseline outcome={current.baseline} currency={cur} onExplain={ui.explain} /></div>}
          {ok && <div className="arrive"><Results r={ok} edits={edits} today={today} currency={cur} scope={scope} setScope={setScope} onExplain={ui.explain} /></div>}
        </section>
      </div>

      {chooser && (
        <Dialog title={WHATIF_ADD} onClose={() => setChooser(false)}>
          <div className="more-list" data-testid="whatif-chooser">
            {WHATIF_KINDS.map((k) => <button key={k} className="nav-item" onClick={() => { setChooser(false); setForm({ kind: k }); }} data-testid={`whatif-kind-${k}`}>{whatIfKindLabel(k)}</button>)}
          </div>
        </Dialog>
      )}
      {form && <EditForm key={`${form.kind}-${form.edit?.id ?? 'new'}`} kind={form.kind} edit={form.edit} isNew={form.isNew} issues={form.issues} edits={edits} busy={busy} newId={newId} onCancel={() => setForm(null)} onSubmit={submit} />}
    </div>
  );
}

function Baseline({ outcome, currency, onExplain }: { outcome: Outcome; currency: string; onExplain: (e: Explanation) => void }) {
  return (
    <div className="facts whatif-facts" data-testid="whatif-baseline" style={{ borderTop: 0, marginTop: 0, paddingTop: 0 }}>
      <div><div className="k">{tr('Safe to Spend', 'Disponible para gastar')}</div><div className="v"><Money cents={outcome.safeToSpend.cents} currency={currency} /></div><button className="btn-link t-footnote" onClick={() => onExplain(outcome.safeToSpend.explanation)}>{tr('Why this number?', '¿Por qué este número?')}</button></div>
      <div><div className="k">{tr('Lowest point', 'Punto más bajo')}</div><div className="v"><Money cents={outcome.safeToSpend.lowPoint.cents} currency={currency} /> <span className="faint t-footnote">{formatShortDate(outcome.safeToSpend.lowPoint.date)}</span></div></div>
      <div><div className="k">{tr('Month-end', 'Fin de mes')}</div><div className="v"><Money cents={outcome.dashboard.monthEnd.cents} currency={currency} /></div></div>
    </div>
  );
}

function Fig({ v, currency, outside }: { v: SummaryRow['before']; currency: string; outside?: boolean }) {
  if (!v || outside) return <span className="muted">{WHATIF_OUTSIDE}</span>;
  return (
    <span>
      {v.cents !== undefined && <Money cents={v.cents} currency={currency} className={v.cents < 0 ? 'neg' : ''} />}
      {v.date && <span className="faint t-footnote whatif-date"> {formatShortDate(v.date)}</span>}
      {v.text && <span className="t-footnote muted"> {v.text}</span>}
    </span>
  );
}

function Results({ r, edits, today, currency, scope, setScope, onExplain }: { r: Ok; edits: readonly ScenarioEdit[]; today: ISODate; currency: string; scope: string; setScope: (s: string) => void; onExplain: (e: Explanation) => void }) {
  const rows = summaryRows(r);
  const choices = whatIfLedgerChoices(r);
  const scopeId = choices.length === 1 ? choices[0]!.id : scope !== 'cash' && choices.some((a) => a.id === scope) ? scope : 'cash';
  const ledgerCur = scopeId === 'cash' ? currency : (r.baseline.accounts[scopeId]?.currency ?? currency);
  const isCard = scopeId !== 'cash' && !!r.baseline.accounts[scopeId]?.isCard;
  const days = changedDays(r, scopeId);
  const start = todayStart(r, scopeId, edits, today);
  const w = warningChanges(r);
  const explain = (o: Outcome, date: ISODate, whatIf: boolean) => { const ex = whatIfDayExplanation(o, scopeId, date); if (ex) onExplain(whatIf ? whatIfExplanation(ex) : ex); };
  const [allDays, setAllDays] = useState(false);
  const shownDays = allDays ? days : days.slice(0, DAYS_SHOWN);
  return (
    <div className="stack" data-testid="whatif-result">
      <div className="table-wrap">
        <table className="data whatif-summary whatif-stack" data-testid="whatif-summary">
          <thead><tr><th scope="col">{tr('Figure', 'Cifra')}</th><th scope="col" className="num">{WHATIF_BEFORE}</th><th scope="col" className="num whatif-after">{WHATIF_AFTER} <span className="badge whatif">{WHATIF_BADGE}</span></th><th scope="col" className="num">{tr('Change', 'Cambio')}</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.key} data-testid={`whatif-row-${x.key}`} className={x.changed ? 'changed' : ''}>
                <th scope="row"><span className="whatif-row-label">{x.label}</span>{(() => {
                  // each version's own explanation of this very figure (review F1)
                  const now = rowExplanation(x.key, r.baseline), withChanges = rowExplanation(x.key, r.scenario);
                  return (now || withChanges) && <div className="row whatif-why" style={{ gap: 8 }}>
                    {now && <button className="btn-link t-footnote" onClick={() => onExplain(now)} data-testid={`whatif-why-now-${x.key}`}>{tr('Why now?', '¿Por qué ahora?')}</button>}
                    {withChanges && <button className="btn-link t-footnote" onClick={() => onExplain(whatIfExplanation(withChanges))} data-testid={`whatif-why-${x.key}`}>{tr('Why with changes?', '¿Por qué con los cambios?')}</button>}
                  </div>;
                })()}</th>
                <td className="num" data-label={WHATIF_BEFORE} data-testid="before"><Fig v={x.before} currency={currency} /></td>
                <td className="num whatif-after" data-label={`${tr('With changes', 'Con cambios')} (${WHATIF_BADGE})`} data-testid="after"><Fig v={x.after} currency={currency} /></td>
                <td className="num" data-label={tr('Change', 'Cambio')} data-testid="delta">{x.deltaCents !== undefined ? <Money cents={x.deltaCents} currency={currency} sign="always" className={x.deltaCents < 0 ? 'neg' : ''} /> : x.changed ? <span className="t-footnote muted">{tr('Changed', 'Cambió')}</span> : <span className="t-footnote faint">{tr('No change', 'Sin cambio')}</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Visual V4: what the changes would cause comes before the day-by-day list */}
      {(w.added.length > 0 || w.removed.length > 0 || w.changed.length > 0) && (
        <div className="whatif-section" data-testid="whatif-warnings">
          <h3 className="t-headline whatif-h">{tr('Warnings', 'Alertas')}</h3>
          {w.added.length > 0 && <div data-testid="whatif-warnings-added"><h4 className="t-footnote muted">{tr('New with these changes', 'Nuevas con estos cambios')}</h4>
            {w.added.map((x) => (
              <div key={x.warning.id}>
                {x.involvesWhatIf && <span className="badge whatif" data-testid="whatif-involves">{WHATIF_INVOLVES}</span>}
                <WarningList warnings={[x.warning]} currency={currency} />
              </div>
            ))}</div>}
          {w.removed.length > 0 && <div data-testid="whatif-warnings-removed"><h4 className="t-footnote muted">{tr('Would clear', 'Desaparecerían')}</h4><WarningList warnings={w.removed} currency={currency} /></div>}
          {w.changed.length > 0 && <div data-testid="whatif-warnings-changed"><h4 className="t-footnote muted">{tr('Would change', 'Cambiarían')}</h4>
            {w.changed.map((x) => (
              <div key={x.after.id}>
                {x.involvesWhatIf && <span className="badge whatif" data-testid="whatif-involves">{WHATIF_INVOLVES}</span>}
                <p className="t-footnote muted" style={{ margin: '4px 0' }}>{WHATIF_BEFORE}: {x.before.detail}</p>
                <WarningList warnings={[x.after]} currency={currency} />
              </div>
            ))}</div>}
        </div>
      )}
      <div className="whatif-section">
        <div className="card-head" style={{ marginBottom: 6 }}>
          <h3 className="t-headline" style={{ margin: 0 }}>{tr('Days that change', 'Días que cambian')}</h3>
          {choices.length > 1 && (
            <label className="row" style={{ gap: 8 }}>
              <span className="t-footnote muted">{LEDGER_SHOW}</span>
              <select className="input" style={{ width: 'auto' }} value={scopeId} onChange={(e) => setScope(e.target.value)} data-testid="whatif-scope" aria-label={tr(`${LEDGER_SHOW}: account`, `${LEDGER_SHOW}: cuenta`)}>
                <option value="cash">{LEDGER_ALL_CASH}</option>
                {choices.map((a) => <option key={a.id} value={a.id}>{a.name}{a.archived ? tr(' (archived)', ' (archivada)') : ''}</option>)}
              </select>
            </label>
          )}
        </div>
        {start.before !== null && (start.whatIfToday > 0 || start.before !== start.after) && (
          <p className="t-footnote" data-testid="whatif-today-start">
            <strong>{WHATIF_TODAY_START}{isCard ? tr(' (owed)', ' (adeudado)') : ''}:</strong> <Money cents={isCard ? -start.before : start.before} currency={ledgerCur} /> → <Money cents={isCard ? -(start.after ?? start.before) : (start.after ?? start.before)} currency={ledgerCur} /> <span className="badge whatif">{WHATIF_BADGE}</span> {start.whatIfToday > 0 && WHATIF_TODAY_START_NOTE(start.whatIfToday)}
          </p>
        )}
        {days.length === 0 ? <p className="t-callout muted" data-testid="whatif-no-days">{WHATIF_NO_CHANGED_DAYS}</p> : (
          <div className="table-wrap">
            <table className="data whatif-stack whatif-days" data-testid="whatif-days">
              <caption className="sr-only">{tr(`${isCard ? 'Amount owed' : 'Closing balance'} on each day that changes`, `${isCard ? 'Monto adeudado' : 'Saldo al cierre'} en cada día que cambia`)}</caption>
              <thead><tr><th scope="col">{tr('Day', 'Día')}</th><th scope="col" className="num">{isCard ? tr(`Owed ${WHATIF_BEFORE.toLowerCase()}`, `Adeudado ${WHATIF_BEFORE.toLowerCase()}`) : WHATIF_BEFORE}</th><th scope="col" className="num whatif-after">{isCard ? tr(`Owed ${WHATIF_AFTER.toLowerCase()}`, `Adeudado ${WHATIF_AFTER.toLowerCase()}`) : WHATIF_AFTER} <span className="badge whatif">{WHATIF_BADGE}</span></th><th scope="col"><span className="sr-only">{tr('Day details', 'Detalles del día')}</span></th></tr></thead>
              <tbody>
                {shownDays.map((d) => (
                  <tr key={d.date} data-testid="whatif-day">
                    <th scope="row">{formatWeekdayDate(d.date)}</th>
                    <td className="num" data-label={isCard ? tr(`Owed ${WHATIF_BEFORE.toLowerCase()}`, `Adeudo ${WHATIF_BEFORE.toLowerCase()}`) : WHATIF_BEFORE} data-testid="before">{d.before === null ? <span className="muted">{WHATIF_OUTSIDE}</span> : <Money cents={isCard ? -d.before : d.before} currency={ledgerCur} className={!isCard && d.before < 0 ? 'neg' : ''} />}</td>
                    <td className="num whatif-after" data-label={`${isCard ? tr('Owed with changes', 'Adeudo con cambios') : tr('With changes', 'Con cambios')} (${WHATIF_BADGE})`} data-testid="after">{d.after === null ? <span className="muted">{WHATIF_OUTSIDE}</span> : <Money cents={isCard ? -d.after : d.after} currency={ledgerCur} className={!isCard && d.after < 0 ? 'neg' : ''} />}</td>
                    <td className="whatif-day-links"><span className="row" style={{ gap: 8, justifyContent: 'flex-end' }}>
                      {d.before !== null && <button className="btn-link t-footnote" onClick={() => explain(r.baseline, d.date, false)} aria-label={tr(`Day details now: ${formatWeekdayDate(d.date)}`, `Detalles del día ahora: ${formatWeekdayDate(d.date)}`)}>{tr('Now', 'Ahora')}</button>}
                      {d.after !== null && <button className="btn-link t-footnote" onClick={() => explain(r.scenario, d.date, true)} aria-label={tr(`Day details with these changes: ${formatWeekdayDate(d.date)}`, `Detalles del día con estos cambios: ${formatWeekdayDate(d.date)}`)} data-testid="whatif-day-details">{tr('With changes', 'Con cambios')}</button>}
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {days.length > DAYS_SHOWN && <button className="btn btn-ghost btn-sm" aria-expanded={allDays} onClick={() => setAllDays((v) => !v)} data-testid="whatif-days-toggle">{allDays ? tr(`Show the first ${DAYS_SHOWN} days`, `Mostrar los primeros ${DAYS_SHOWN} días`) : tr(`Show all ${days.length} days that change`, `Mostrar los ${days.length} días que cambian`)}</button>}
          </div>
        )}
      </div>

    </div>
  );
}

/** Add or edit one change. Its amount and dates are the user's inputs; checking happens against the whole scenario. */
function EditForm({ kind, edit, isNew, issues, edits, busy, newId, onCancel, onSubmit }: {
  kind: WhatIfKind; edit?: ScenarioEdit; /** Phase 7D: `edit` holds starting values for a new change (Ask), not an existing one */ isNew?: boolean;
  issues?: ScenarioIssue[]; edits: readonly ScenarioEdit[]; busy: boolean; newId: () => string;
  onCancel: () => void; onSubmit: (kind: WhatIfKind, e: ScenarioEdit) => void;
}) {
  const data = useData();
  const { today } = useSession();
  const windowEnd = useMemo(() => planningWindowEnd(engineInput(data, today)), [data, today]);
  const e = edit as (ScenarioEdit & Record<string, unknown>) | undefined;
  const firstAccount = data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable && !a.archived)?.id ?? data.accounts.find((a) => !a.archived)?.id ?? '';
  const [id] = useState(() => edit?.id ?? newId());
  const [accountId, setAccountId] = useState<string>((e?.accountId as string) ?? (e?.fromAccountId as string) ?? firstAccount);
  const [toAccountId, setToAccountId] = useState<string>((e?.toAccountId as string) ?? data.accounts.find((a) => !a.archived && a.id !== firstAccount)?.id ?? '');
  const acctCur = data.accounts.find((a) => a.id === accountId)?.currency ?? data.settings.baseCurrency;
  const [amount, setAmount] = useState(typeof e?.amountCents === 'number' ? centsToDecimalString(e.amountCents as number, acctCur) : '');
  const [label, setLabel] = useState(typeof e?.label === 'string' ? userLabelOf(e.label as string) : '');
  const [date, setDate] = useState<string>((e?.date as string) ?? today);
  const [status, setStatus] = useState<'confirmed' | 'pending'>(e?.status === 'pending' ? 'pending' : 'confirmed');
  const [choice, setChoice] = useState<TransferSettlementChoice>(edit?.kind === 'transfer' ? transferChoiceOfEdit(edit) : 'both');
  const choices = useMemo(() => occurrenceChoices(data, today, edits, edit?.id), [data, today, edits, edit?.id]);
  const occKey = (rid: string, od: string) => `${rid}|${od}`;
  const [occ, setOcc] = useState<string>(e?.recurringId ? occKey(e.recurringId as string, e.originalDate as string) : choices[0] ? occKey(choices[0].recurringId, choices[0].originalDate) : '');
  const [newDate, setNewDate] = useState<string>((e?.newDate as string) ?? '');
  const errs = issues ? issuesByField(issues, id) : {};
  const others = issues ? issues.filter((i) => i.editId !== id) : [];
  const amountCur = kind === 'setAmount' ? data.settings.baseCurrency : acctCur;
  const cents = parseAmountInput(amount, amountCur) ?? 0;
  const amountError = errs.amount ? amountProblem(amount, amountCur) : null; // Phase 62: the real reason, and gone once it is put right
  const isToday = statusChoiceAllowed(date, today);
  const selected = choices.find((o) => occKey(o.recurringId, o.originalDate) === occ);

  const build = (): ScenarioEdit => {
    const [recurringId, originalDate] = occ.split('|') as [string, string];
    switch (kind) {
      case 'purchase': case 'income': return { id, kind, accountId, date, amountCents: cents, label: whatIfRecordLabel(label, kind), ...(isToday ? { status } : {}) };
      case 'transfer': return { id, kind, fromAccountId: accountId, toAccountId, date, amountCents: cents, label: whatIfRecordLabel(label, 'transfer'), ...(isToday ? transferStatusOf(choice) : {}) };
      case 'skip': return { id, kind, recurringId, originalDate };
      case 'move': return { id, kind, recurringId, originalDate, newDate };
      case 'setAmount': return { id, kind, recurringId, originalDate, amountCents: cents };
    }
  };
  const editing = !!edit && !isNew;
  const title = `${editing ? tr('Edit', 'Editar') : tr('Add', 'Agregar')}: ${whatIfKindLabel(kind)}`;
  const toCard = data.accounts.find((a) => a.id === toAccountId)?.type === 'credit_card';
  const isOcc = kind === 'skip' || kind === 'move' || kind === 'setAmount';
  /** Review F5: the To list never offers the From account, so a clash moves To to another account (what is shown is what is sent). */
  const changeFrom = (id: string) => {
    setAccountId(id);
    if (kind === 'transfer' && id === toAccountId) setToAccountId(data.accounts.find((a) => !a.archived && a.id !== id)?.id ?? '');
  };
  return (
    <Dialog title={title} onClose={onCancel} footer={<>
      <button className="btn btn-ghost" onClick={onCancel}>{tr('Cancel', 'Cancelar')}</button>
      <button className="btn btn-primary" disabled={busy || (isOcc && !occ)} onClick={() => onSubmit(kind, build())} data-testid="whatif-save">{busy ? WHATIF_CALCULATING : editing ? tr('Save change', 'Guardar cambio') : tr('Add change', 'Agregar cambio')}</button>
    </>}>
      <div className="stack" data-testid="whatif-form">
        <p className="t-footnote muted" style={{ margin: 0 }}><span className="badge whatif">{WHATIF_BADGE}</span> {tr('Nothing is saved: this change exists only on this screen.', 'No se guarda nada: este cambio solo existe en esta pantalla.')}</p>
        {isNew && <p className="hint" style={{ margin: 0 }} data-testid="whatif-handoff-note">{tr(`${HANDOFF_FILLED} Press Add change to try it.`, `${HANDOFF_FILLED} Presiona Agregar cambio para probarlo.`)}</p>}
        {others.length > 0 && <div className="t-footnote neg" role="alert" data-testid="whatif-form-others">{others.map((i) => <div key={i.editId + i.field}>{i.message}</div>)}</div>}
        {errs.internal && <div className="t-footnote neg" role="alert">{errs.internal}</div>}
        {!isOcc && <>
          <Field label={tr('Amount', 'Monto')} error={amountError}>{(fid) => <AmountInput id={fid} explained={!!amountError} value={amount} onChange={setAmount} currency={acctCur} large autoFocus data-testid="whatif-amount" />}</Field>
          <div className="form-grid">
            <Field label={kind === 'transfer' ? tr('From', 'De') : kind === 'income' ? tr('Into', 'Hacia') : tr('Pay with', 'Pagar con')} error={errs.accountId ?? errs.fromAccountId}>{(fid) => <AccountSelect id={fid} value={accountId} onChange={changeFrom} />}</Field>
            {kind === 'transfer' && <Field label={tr('To', 'A')} error={errs.toAccountId}>{(fid) => <AccountSelect id={fid} value={toAccountId} onChange={setToAccountId} exclude={accountId} />}</Field>}
            <Field label={tr('Date', 'Fecha')} error={errs.date} hint={!isToday && date ? WHATIF_PLANNED_HINT(formatShortDate(date)) : undefined}>{(fid) => <input id={fid} className="input" type="date" min={today} max={windowEnd} value={date} onChange={(ev) => setDate(ev.target.value)} data-testid="whatif-date" />}</Field>
            <Field label={tr('What is it? (optional)', '¿Qué es? (opcional)')} error={errs.label}>{(fid) => <input id={fid} className="input" value={label} onChange={(ev) => setLabel(ev.target.value)} data-testid="whatif-label" />}</Field>
            {isToday && kind !== 'transfer' && (
              <Field label={tr('Status', 'Estado')} error={errs.status}>{(fid) => (
                <select id={fid} className="select" value={status} onChange={(ev) => setStatus(ev.target.value as 'confirmed' | 'pending')} data-testid="whatif-status">
                  <option value="confirmed">{tr('Posted', 'Procesado')}</option>
                  <option value="pending">{tr('Pending', 'Pendiente')}</option>
                </select>
              )}</Field>
            )}
            {isToday && kind === 'transfer' && (
              <Field label={TRANSFER_STATUS_LABEL} hint={TRANSFER_STATUS_HINT} error={errs.status ?? errs.toStatus}>{(fid) => (
                <select id={fid} className="select" value={choice} onChange={(ev) => setChoice(ev.target.value as TransferSettlementChoice)} data-testid="whatif-status">
                  {transferStatusOptions(toCard).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </select>
              )}</Field>
            )}
          </div>
          {isToday && kind === 'income' && status === 'pending' && <p className="hint" style={{ margin: 0 }}>{WHATIF_PENDING_INCOME}</p>}
        </>}
        {isOcc && (choices.length === 0 ? <p className="t-callout muted" data-testid="whatif-no-occurrences">{tr(`No scheduled items from today through ${formatShortDate(windowEnd)} can be changed.`, `No hay elementos programados de hoy al ${formatShortDate(windowEnd)} que se puedan cambiar.`)}</p> : <>
          <Field label={tr('Scheduled item', 'Elemento programado')} error={errs.occurrence}>{(fid) => (
            <select id={fid} className="select" value={occ} onChange={(ev) => setOcc(ev.target.value)} data-testid="whatif-occurrence">
              {choices.map((o) => {
                const ex = realExceptionOf(data, o);
                const amt = o.amountCents ? ` · ${formatCents(o.amountCents, data.accounts.find((a) => a.id === o.accountId)?.currency ?? data.settings.baseCurrency)}` : '';
                return <option key={o.key} value={occKey(o.recurringId, o.originalDate)}>{`${o.name} · ${formatShortDate(o.date)}${amt}${ex ? tr(` (already ${ex.action === 'move' ? 'moved' : ex.action === 'override' ? 'amount changed' : 'changed'} in your plan)`, ` (ya ${ex.action === 'move' ? 'movido' : ex.action === 'override' ? 'con monto cambiado' : 'cambiado'} en tu plan)`) : ''}`}</option>;
              })}
            </select>
          )}</Field>
          {selected && realExceptionOf(data, selected) && <p className="hint" style={{ margin: 0 }}>{tr('This what-if replaces that real change only here. Your plan keeps it.', 'Este escenario reemplaza ese cambio real solo aquí. Tu plan lo conserva.')}</p>}
          {kind === 'move' && <Field label={tr('New date', 'Nueva fecha')} error={errs.newDate}>{(fid) => <input id={fid} className="input" type="date" min={today} max={windowEnd} value={newDate} onChange={(ev) => setNewDate(ev.target.value)} data-testid="whatif-newdate" />}</Field>}
          {kind === 'setAmount' && <Field label={tr('New amount', 'Nuevo monto')} error={amountError}>{(fid) => <AmountInput id={fid} explained={!!amountError} value={amount} onChange={setAmount} currency={data.settings.baseCurrency} data-testid="whatif-amount" />}</Field>}
        </>)}
      </div>
    </Dialog>
  );
}
