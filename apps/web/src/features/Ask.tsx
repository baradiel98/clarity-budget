import { ArrowRight, Info, RotateCcw } from 'lucide-react';
import { OffNote } from '../ui/OffNote';
import { Listed, MovingRow } from '../ui/Unfold';
import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ASK_UI, askAnnouncement, BASIS_LABEL, handoffOf, HANDOFF_UI, evidenceRecords, explanationFor, isStale, MAX_QUESTION_LENGTH, workingActions, type AnswerResponse, type Basis, type Evidence, type Fact, type Line, type Response, type WorkingAction } from '@clarity/ask';
import { formatShortDate, tr, WHY_OFF } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useAskHistory, useHandoffs, type AskEntry, type AskSource } from '../state/ask';
import { useData, useSession, useWorkspaceRevision } from '../state/session';
import { useUi } from '../state/ui';
import { Money } from '../ui/Money';

/**
 * Phase 7B: Ask Clarity on the web. Answers come only from packages/ask (validated there); this screen renders them and
 * adds no amount, total, record or explanation of its own. Each question is answered on its own, and the history is kept
 * for this session only (see state/ask.tsx).
 */
export const ASK_PRIVACY = () => tr('Questions and answers stay on this device and aren’t saved. They are cleared when Clarity locks or the page is reloaded.', 'Las preguntas y respuestas se quedan en este dispositivo y no se guardan. Se borran cuando Clarity se bloquea o se vuelve a cargar la página.');

export function Ask() {
  const { entries, submit, clear } = useAskHistory();
  const handoffs = useHandoffs();
  useEffect(() => { handoffs?.consume(); }, [handoffs]); // back on Ask: a handoff that wasn't used is dropped
  const [text, setText] = useState('');
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [announce, setAnnounce] = useState('');

  const run = (source: AskSource, againOf?: number) => {
    const e = submit(source, againOf);
    setAnnounce(askAnnouncement(e.response));
  };
  const onSubmit = (ev: FormEvent) => {
    ev.preventDefault();
    const q = text.trim();
    if (!q) return;
    run({ kind: 'text', text: q });
    setText('');
    inputRef.current?.focus();
  };

  return (
    <div className="ask">
      <div className="page-head">
        <div>
          <h1>{ASK_UI.title}</h1>
          <div className="sub muted t-callout" data-testid="ask-intro">{ASK_UI.intro}</div>
        </div>
      </div>

      <section className="card ask-form-card" aria-label={tr('Ask a question', 'Hacer una pregunta')}>
        <form className="ask-form" onSubmit={onSubmit} role="search" aria-label={tr('Ask Clarity', 'Pregúntale a Clarity')}>
          <label htmlFor={inputId} className="label">{tr('Your question', 'Tu pregunta')}</label>
          <div className="ask-row">
            <input
              id={inputId} ref={inputRef} className="input" data-testid="ask-input" value={text} maxLength={MAX_QUESTION_LENGTH}
              onChange={(e) => setText(e.target.value)} placeholder={tr('For example: How much did I spend last month?', 'Por ejemplo: ¿Cuánto gasté el mes pasado?')} autoComplete="off" spellCheck
            />
            <button className="btn btn-primary" type="submit" disabled={!text.trim()} aria-describedby={text.trim() ? undefined : 'ask-why'} data-testid="ask-submit">{tr('Ask', 'Preguntar')} <ArrowRight size={16} /></button>
          </div>
          <OffNote id="ask-why" on={!text.trim()} keep>{WHY_OFF.ask()}</OffNote>
        </form>
        <div className="ask-suggest" role="group" aria-label={tr('Suggested questions', 'Preguntas sugeridas')}>
          {ASK_UI.suggestions.map((s) => (
            <button key={s} type="button" className="ask-chip" data-testid="ask-suggestion" onClick={() => run({ kind: 'text', text: s })}>{s}</button>
          ))}
        </div>
        <p className="hint ask-privacy" data-testid="ask-privacy"><Info size={13} aria-hidden /> {ASK_PRIVACY()}</p>
      </section>

      <div className="sr-only" role="status" aria-live="polite" data-testid="ask-announce">{announce}</div>

      {entries.length > 0 && (
        <div className="ask-history-head">
          <h2 className="overline">{tr(`This session · ${entries.length} question${entries.length === 1 ? '' : 's'}`, `Esta sesión · ${entries.length} pregunta${entries.length === 1 ? '' : 's'}`)}</h2>
          <button type="button" className="btn-link" data-testid="ask-clear" onClick={() => { clear(); setAnnounce(ASK_UI.cleared); inputRef.current?.focus(); }}>{tr('Clear answers', 'Borrar respuestas')}</button>
        </div>
      )}
      <Listed as="ol" className="ask-history" data-testid="ask-history" aria-label={tr('Answers, newest first', 'Respuestas, la más reciente primero')}>{entries.map((e) => (
          <MovingRow key={e.id} as="li"><EntryCard entry={e} onAsk={run} /></MovingRow>
        ))}</Listed>
    </div>
  );
}

function EntryCard({ entry, onAsk }: { entry: AskEntry; onAsk: (s: AskSource, againOf?: number) => void }) {
  const revision = useWorkspaceRevision();
  const { today } = useSession();
  const r = entry.response;
  const stale = isStale(r, { revision, today });
  const staleWhy = r.asOf.today !== today ? ASK_UI.staleDay : ASK_UI.staleData;
  const question = entry.source.kind === 'text' ? entry.source.text : entry.source.question;
  const headingId = useId();
  const kind = r.type === 'answer' ? (r.intent === 'what_if' ? 'whatif' : 'answer') : r.type;

  return (
    <article className={`card ask-entry ask-${kind} ${stale ? 'is-stale' : ''}`} aria-labelledby={headingId} data-testid="ask-entry" data-type={r.type} data-stale={stale ? 'true' : 'false'}>
      <header className="ask-q">
        <h3 id={headingId} className="ask-question" data-testid="ask-question">{question}</h3>
        {entry.source.kind === 'choice' && <div className="hint" data-testid="ask-choice">{tr(`Your choice: ${entry.source.label}`, `Tu elección: ${entry.source.label}`)}</div>}
        <div className="hint ask-asof">{tr(`Calculated ${r.asOf.today === today ? 'today' : `on ${formatShortDate(r.asOf.today)}`}${entry.againOf ? ' · asked again' : ''}`, `Calculado ${r.asOf.today === today ? 'hoy' : `el ${formatShortDate(r.asOf.today)}`}${entry.againOf ? ' · preguntado de nuevo' : ''}`)}</div>
      </header>
      {stale && (
        <div className="ask-stale" role="note" data-testid="ask-stale">
          <span>{staleWhy}</span>
          <button type="button" className="btn btn-secondary btn-sm" data-testid="ask-again" onClick={() => onAsk(entry.source, entry.id)}><RotateCcw size={14} /> {ASK_UI.askAgain}</button>
        </div>
      )}
      {r.type === 'answer' && <AnswerBody r={r} stale={stale} />}
      {r.type === 'clarify' && (
        <div className="ask-body" data-testid="ask-clarify">
          <div className="badge">{ASK_UI.clarifyBadge}</div>
          <p className="ask-headline">{r.question}</p>
          {r.options.length > 0 ? (
            <div className="ask-options" role="group" aria-label={tr('Choose one', 'Elige una')}>
              {r.options.map((o) => (
                <button key={o.label} type="button" className="btn btn-secondary btn-sm" data-testid="ask-option" disabled={stale}
                  onClick={() => onAsk({ kind: 'choice', query: o.query, label: o.label, question })}>{o.label}</button>
              ))}
            </div>
          ) : <p className="hint">{ASK_UI.clarifyNoOptions}</p>}
        </div>
      )}
      {r.type === 'unsupported' && (
        <div className="ask-body" data-testid="ask-unsupported">
          <div className="badge">{ASK_UI.unsupportedBadge}</div>
          <p className="ask-headline">{r.message}</p>
          <p className="hint">{ASK_UI.unsupportedHint}</p>
          <ul className="ask-examples">
            {r.examples.map((x) => <li key={x}><button type="button" className="btn-link" data-testid="ask-example" onClick={() => onAsk({ kind: 'text', text: x })}>{x}</button></li>)}
          </ul>
        </div>
      )}
      {r.type === 'capture_handoff' && <CaptureBody r={r} stale={stale} />}
    </article>
  );
}

function CaptureBody({ r, stale }: { r: Extract<Response, { type: 'capture_handoff' }>; stale: boolean }) {
  return (
    <div className="ask-body" data-testid="ask-capture">
      <div className="badge">{ASK_UI.captureBadge}</div>
      <p className="ask-headline">{r.message}</p>
      <p className="hint">{ASK_UI.captureNote}</p>
      <HandoffAction r={r} stale={stale} />
    </div>
  );
}

/**
 * Phase 7D: "Open Capture", "Open What-if" or "Open Can I afford?" with this answer's resolved details filled in for
 * review. Checked again right before opening; an out-of-date or no-longer-valid handoff is refused with a reason.
 */
function HandoffAction({ r, stale }: { r: Response; stale: boolean }) {
  const p = useMemo(() => handoffOf(r), [r]);
  const api = useHandoffs();
  const { navigate } = useRouter();
  const ui = useUi();
  const [refused, setRefused] = useState<string | null>(null);
  if (!p || !api || stale) return null;
  const open = () => {
    const check = api.start(p);
    if (!check.ok) { setRefused(check.reason === 'stale' ? HANDOFF_UI.stale : HANDOFF_UI.invalid); return; }
    try {
      if (p.handoff.kind === 'afford') ui.openAfford();
      else navigate(p.handoff.kind === 'capture' ? '/capture' : '/what-if');
    } catch {
      api.consume(); // never leave a handoff waiting after a failed navigation
    }
  };
  return (
    <div className="ask-handoff" data-testid="ask-handoff">
      <button type="button" className="btn btn-secondary btn-sm" data-testid={`ask-handoff-${p.handoff.kind}`} onClick={open}>{HANDOFF_UI[p.handoff.kind]}</button>
      <p className="hint">{HANDOFF_UI.note}</p>
      {refused && <p className="hint ask-refused" role="alert" data-testid="ask-handoff-refused">{refused}</p>}
    </div>
  );
}

const BASIS_CLASS: Partial<Record<Basis, string>> = { estimated: 'est', hypothetical: 'accent', pending: 'warn' };
function BasisBadge({ basis }: { basis: Basis }) {
  return <span className={`badge ${BASIS_CLASS[basis] ?? ''}`} data-testid="ask-basis">{BASIS_LABEL[basis]}</span>;
}

function Amount({ f }: { f: Fact }) {
  return (
    <span className={`ask-amount basis-${f.basis}`} data-fact={f.id}>
      <Money cents={f.cents} currency={f.currency} />
      {f.separateCurrency && <span className="ask-cur"> {f.currency}</span>}
    </span>
  );
}

function Text({ line, facts }: { line: Line; facts: readonly Fact[] }) {
  return (
    <>
      {line.map((s, i) => {
        if (typeof s === 'string') return <span key={i}>{s}</span>;
        if ('name' in s) return <span key={i} className="ask-name">{s.name}</span>;
        const f = facts.find((x) => x.id === s.fact);
        return f ? <Amount key={i} f={f} /> : null;
      })}
    </>
  );
}

function AnswerBody({ r, stale }: { r: AnswerResponse; stale: boolean }) {
  const bases = [...new Set(r.facts.map((f) => f.basis))];
  const whatIf = r.intent === 'what_if';
  return (
    <div className="ask-body" data-testid="ask-answer" data-intent={r.intent}>
      {whatIf && (
        <div className="ask-whatif-flag" data-testid="ask-whatif">
          <span className="badge accent">{tr('What-if', 'Escenario')}</span>
          <strong>{ASK_UI.whatIf}</strong>
        </div>
      )}
      {bases.length > 0 && <div className="ask-bases" aria-label={tr('Kinds of figures in this answer', 'Tipos de cifras en esta respuesta')}>{bases.map((b) => <BasisBadge key={b} basis={b} />)}</div>}
      <p className="ask-headline" data-testid="ask-headline"><Text line={r.headline} facts={r.facts} /></p>
      {r.lines.length > 0 && (
        <ul className="ask-lines" data-testid="ask-lines">
          {r.lines.map((l, i) => <li key={i}><Text line={l} facts={r.facts} /></li>)}
        </ul>
      )}
      {r.facts.length > 0 && <Figures facts={r.facts} />}
      {r.caveats.length > 0 && (
        <ul className="ask-caveats" data-testid="ask-caveats" aria-label={tr('What this answer counts', 'Qué cuenta esta respuesta')}>
          {r.caveats.map((c) => <li key={c}>{c}</li>)}
        </ul>
      )}
      <Records evidence={r.evidence} asOfToday={r.asOf.today} />
      <HandoffAction r={r} stale={stale} />
      <Actions r={r} stale={stale} />
    </div>
  );
}

function Figures({ facts }: { facts: readonly Fact[] }) {
  const [open, setOpen] = useState(facts.length <= 8);
  return (
    <details className="ask-figures" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="ask-figures">
      <summary>{ASK_UI.figures(facts.length)}</summary>
      <div className="ask-table-wrap">
        <table className="ask-table">
          <thead><tr><th scope="col">{tr('Figure', 'Cifra')}</th><th scope="col" className="right">{tr('Amount', 'Monto')}</th><th scope="col">{tr('Basis', 'Base')}</th><th scope="col">{tr('Date', 'Fecha')}</th></tr></thead>
          <tbody>
            {facts.map((f) => (
              <tr key={f.id} data-testid="ask-fact">
                <td>{f.label}</td>
                <td className="right num"><Money cents={f.cents} currency={f.currency} /> <span className="ask-cur">{f.currency}</span></td>
                <td><BasisBadge basis={f.basis} /></td>
                <td className="nowrap">{f.date ? formatShortDate(f.date) : tr('No date', 'Sin fecha')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const RECORDS_SHOWN = 100;
function Records({ evidence, asOfToday }: { evidence: readonly Evidence[]; asOfToday: string }) {
  const data = useData();
  const rows = useMemo(() => evidenceRecords(evidence, data, asOfToday), [evidence, data, asOfToday]);
  if (rows.length === 0) return null;
  return (
    <details className="ask-records" data-testid="ask-records">
      <summary>{ASK_UI.records(rows.length)}</summary>
      <ul className="ask-record-list">
        {rows.slice(0, RECORDS_SHOWN).map((x) => (
          <li key={x.key} className={x.missing ? 'missing' : ''} data-testid="ask-record">
            <span className="ask-rec-main"><span className="ask-name">{x.title}</span><span className="hint">{x.meta}</span></span>
            {x.cents !== undefined && <span className="num"><Money cents={x.cents} currency={x.currency!} /></span>}
          </li>
        ))}
      </ul>
      {rows.length > RECORDS_SHOWN && <p className="hint">{tr(`And ${rows.length - RECORDS_SHOWN} more.`, `Y ${rows.length - RECORDS_SHOWN} más.`)}</p>}
    </details>
  );
}

/** Only actions that work now: navigation, and an explanation the answer's own evidence points to. 7D handoffs are not shown. */
function Actions({ r, stale }: { r: AnswerResponse; stale: boolean }) {
  const { navigate } = useRouter();
  const ui = useUi();
  const data = useData();
  const { today } = useSession();
  const shown = workingActions(r, stale, { transactionsLink: 'filtered' });
  if (shown.length === 0) return null;
  const go = (a: WorkingAction) => {
    if (a.kind === 'open_explain') { const ex = explanationFor(a.target, data, today); if (ex) ui.explain(ex); return; }
    if (a.kind === 'open_transactions') {
      const f = a.filter;
      const p = new URLSearchParams({ ...(f.from ? { from: f.from } : {}), ...(f.to ? { to: f.to } : {}), ...(f.category ? { category: f.category } : {}), ...(f.q ? { q: f.q } : {}) });
      navigate(`/transactions${p.toString() ? `?${p.toString()}` : ''}`);
      return;
    }
    navigate(a.kind === 'open_planning' ? '/planning' : a.kind === 'open_insights' ? '/insights' : '/settings');
  };
  return (
    <div className="ask-actions" data-testid="ask-actions">
      {shown.map((a, i) => <button key={i} type="button" className="btn btn-secondary btn-sm" data-testid={`ask-action-${a.kind}`} onClick={() => go(a)}>{a.label}</button>)}
    </div>
  );
}
