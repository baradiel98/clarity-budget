import { ArrowRight, Info, RotateCcw } from 'lucide-react';
import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { BASIS_LABEL, isStale, MAX_QUESTION_LENGTH, type AnswerResponse, type Basis, type Evidence, type Fact, type Line, type Response, type SuggestedAction } from '@clarity/ask';
import { engineInput } from '@clarity/data';
import { buildDailyLedger, buildDashboard, computeSafeToSpend, ledgerDayExplanation, type Explanation } from '@clarity/engine';
import { formatCents, formatShortDate, type WorkspaceData } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { useAskHistory, type AskEntry, type AskSource } from '../state/ask';
import { useData, useSession, useWorkspaceRevision } from '../state/session';
import { useUi } from '../state/ui';
import { Money } from '../ui/Money';

/**
 * Phase 7B: Ask Clarity on the web. Answers come only from packages/ask (validated there); this screen renders them and
 * adds no amount, total, record or explanation of its own. Each question is answered on its own, and the history is kept
 * for this session only (see state/ask.tsx).
 */
export const ASK_TITLE = 'Ask Clarity';
export const ASK_INTRO = 'Questions about your records, schedule and forecast, answered on this device with the same calculations as the rest of Clarity. It understands a fixed set of questions, and each question is answered on its own.';
export const ASK_PRIVACY = 'Questions and answers stay on this device and aren’t saved. They are cleared when Clarity locks or the page is reloaded.';
/** Supported question types only, worded so they make sense for any workspace (no payee or category names). */
export const ASK_SUGGESTIONS = [
  'What is my Safe to Spend?',
  'What bills are due this week?',
  'How much did I spend last month?',
  'How is my budget this month?',
  'What is my lowest projected balance?',
  'Is there any unusual activity?',
];
const STALE_DATA = 'Your data has changed since this answer was calculated, so it may be out of date.';
const STALE_DAY = 'The date has changed since this answer was calculated, so it may be out of date.';

export function Ask() {
  const { entries, submit, clear } = useAskHistory();
  const [text, setText] = useState('');
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [announce, setAnnounce] = useState('');

  const run = (source: AskSource, againOf?: number) => {
    const e = submit(source, againOf);
    setAnnounce(announcement(e.response));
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
          <h1>{ASK_TITLE}</h1>
          <div className="sub muted t-callout" data-testid="ask-intro">{ASK_INTRO}</div>
        </div>
      </div>

      <section className="card ask-form-card" aria-label="Ask a question">
        <form className="ask-form" onSubmit={onSubmit} role="search" aria-label="Ask Clarity">
          <label htmlFor={inputId} className="label">Your question</label>
          <div className="ask-row">
            <input
              id={inputId} ref={inputRef} className="input" data-testid="ask-input" value={text} maxLength={MAX_QUESTION_LENGTH}
              onChange={(e) => setText(e.target.value)} placeholder="For example: How much did I spend last month?" autoComplete="off" spellCheck
            />
            <button className="btn btn-primary" type="submit" disabled={!text.trim()} data-testid="ask-submit">Ask <ArrowRight size={16} /></button>
          </div>
        </form>
        <div className="ask-suggest" role="group" aria-label="Suggested questions">
          {ASK_SUGGESTIONS.map((s) => (
            <button key={s} type="button" className="ask-chip" data-testid="ask-suggestion" onClick={() => run({ kind: 'text', text: s })}>{s}</button>
          ))}
        </div>
        <p className="hint ask-privacy" data-testid="ask-privacy"><Info size={13} aria-hidden /> {ASK_PRIVACY}</p>
      </section>

      <div className="sr-only" role="status" aria-live="polite" data-testid="ask-announce">{announce}</div>

      {entries.length > 0 && (
        <div className="ask-history-head">
          <h2 className="overline">This session · {entries.length} question{entries.length === 1 ? '' : 's'}</h2>
          <button type="button" className="btn-link" data-testid="ask-clear" onClick={() => { clear(); setAnnounce('Answers cleared.'); inputRef.current?.focus(); }}>Clear answers</button>
        </div>
      )}
      <ol className="ask-history" data-testid="ask-history" aria-label="Answers, newest first">
        {entries.map((e) => (
          <li key={e.id}><EntryCard entry={e} onAsk={run} /></li>
        ))}
      </ol>
    </div>
  );
}

function announcement(r: Response): string {
  if (r.type === 'answer') return `Answer: ${plain(r.headline, r.facts)}`;
  if (r.type === 'clarify') return `Clarity needs more detail: ${r.question}`;
  if (r.type === 'capture_handoff') return `Not a question: ${r.message}`;
  return `Not answered: ${r.message}`;
}

/** Text of a line for screen-reader announcements (amounts from the Facts, formatted as on screen). */
function plain(line: Line, facts: readonly Fact[]): string {
  return line.map((s) => (typeof s === 'string' ? s : 'fact' in s ? (() => { const f = facts.find((x) => x.id === s.fact); return f ? formatCents(f.cents, f.currency) : ''; })() : s.name)).join('');
}

function EntryCard({ entry, onAsk }: { entry: AskEntry; onAsk: (s: AskSource, againOf?: number) => void }) {
  const revision = useWorkspaceRevision();
  const { today } = useSession();
  const r = entry.response;
  const stale = isStale(r, { revision, today });
  const staleWhy = r.asOf.today !== today ? STALE_DAY : STALE_DATA;
  const question = entry.source.kind === 'text' ? entry.source.text : entry.source.question;
  const headingId = useId();
  const kind = r.type === 'answer' ? (r.intent === 'what_if' ? 'whatif' : 'answer') : r.type;

  return (
    <article className={`card ask-entry ask-${kind} ${stale ? 'is-stale' : ''}`} aria-labelledby={headingId} data-testid="ask-entry" data-type={r.type} data-stale={stale ? 'true' : 'false'}>
      <header className="ask-q">
        <h3 id={headingId} className="ask-question" data-testid="ask-question">{question}</h3>
        {entry.source.kind === 'choice' && <div className="hint" data-testid="ask-choice">Your choice: {entry.source.label}</div>}
        <div className="hint ask-asof">Calculated {r.asOf.today === today ? 'today' : `on ${formatShortDate(r.asOf.today)}`}{entry.againOf ? ' · asked again' : ''}</div>
      </header>
      {stale && (
        <div className="ask-stale" role="note" data-testid="ask-stale">
          <span>{staleWhy}</span>
          <button type="button" className="btn btn-secondary btn-sm" data-testid="ask-again" onClick={() => onAsk(entry.source, entry.id)}><RotateCcw size={14} /> Ask again</button>
        </div>
      )}
      {r.type === 'answer' && <AnswerBody r={r} stale={stale} />}
      {r.type === 'clarify' && (
        <div className="ask-body" data-testid="ask-clarify">
          <div className="badge">Needs more detail</div>
          <p className="ask-headline">{r.question}</p>
          {r.options.length > 0 ? (
            <div className="ask-options" role="group" aria-label="Choose one">
              {r.options.map((o) => (
                <button key={o.label} type="button" className="btn btn-secondary btn-sm" data-testid="ask-option" disabled={stale}
                  onClick={() => onAsk({ kind: 'choice', query: o.query, label: o.label, question })}>{o.label}</button>
              ))}
            </div>
          ) : <p className="hint">Ask again with more detail.</p>}
        </div>
      )}
      {r.type === 'unsupported' && (
        <div className="ask-body" data-testid="ask-unsupported">
          <div className="badge">Not answered</div>
          <p className="ask-headline">{r.message}</p>
          <p className="hint">Questions Clarity can answer include:</p>
          <ul className="ask-examples">
            {r.examples.map((x) => <li key={x}><button type="button" className="btn-link" data-testid="ask-example" onClick={() => onAsk({ kind: 'text', text: x })}>{x}</button></li>)}
          </ul>
        </div>
      )}
      {r.type === 'capture_handoff' && <CaptureBody message={r.message} />}
    </article>
  );
}

function CaptureBody({ message }: { message: string }) {
  const { navigate } = useRouter();
  return (
    <div className="ask-body" data-testid="ask-capture">
      <div className="badge">Not a question</div>
      <p className="ask-headline">{message}</p>
      <p className="hint">Nothing was recorded. Ask Clarity never adds or changes transactions.</p>
      <div className="ask-actions"><button type="button" className="btn btn-secondary btn-sm" data-testid="ask-go-capture" onClick={() => navigate('/capture')}>Go to Clarity Capture</button></div>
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
          <span className="badge accent">What-if</span>
          <strong>Hypothetical. Nothing was saved.</strong>
        </div>
      )}
      {bases.length > 0 && <div className="ask-bases" aria-label="Kinds of figures in this answer">{bases.map((b) => <BasisBadge key={b} basis={b} />)}</div>}
      <p className="ask-headline" data-testid="ask-headline"><Text line={r.headline} facts={r.facts} /></p>
      {r.lines.length > 0 && (
        <ul className="ask-lines" data-testid="ask-lines">
          {r.lines.map((l, i) => <li key={i}><Text line={l} facts={r.facts} /></li>)}
        </ul>
      )}
      {r.facts.length > 0 && <Figures facts={r.facts} />}
      {r.caveats.length > 0 && (
        <ul className="ask-caveats" data-testid="ask-caveats" aria-label="What this answer counts">
          {r.caveats.map((c) => <li key={c}>{c}</li>)}
        </ul>
      )}
      <Records evidence={r.evidence} asOfToday={r.asOf.today} />
      <Actions r={r} stale={stale} />
    </div>
  );
}

function Figures({ facts }: { facts: readonly Fact[] }) {
  const [open, setOpen] = useState(facts.length <= 8);
  return (
    <details className="ask-figures" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)} data-testid="ask-figures">
      <summary>Figures in this answer ({facts.length})</summary>
      <div className="ask-table-wrap">
        <table className="ask-table">
          <thead><tr><th scope="col">Figure</th><th scope="col" className="right">Amount</th><th scope="col">Basis</th><th scope="col">Date</th></tr></thead>
          <tbody>
            {facts.map((f) => (
              <tr key={f.id} data-testid="ask-fact">
                <td>{f.label}</td>
                <td className="right num"><Money cents={f.cents} currency={f.currency} /> <span className="ask-cur">{f.currency}</span></td>
                <td><BasisBadge basis={f.basis} /></td>
                <td className="nowrap">{f.date ? formatShortDate(f.date) : '—'}</td>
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
  const rows = useMemo(() => recordRows(evidence, data, asOfToday), [evidence, data, asOfToday]);
  if (rows.length === 0) return null;
  return (
    <details className="ask-records" data-testid="ask-records">
      <summary>Show records ({rows.length})</summary>
      <ul className="ask-record-list">
        {rows.slice(0, RECORDS_SHOWN).map((x) => (
          <li key={x.key} className={x.missing ? 'missing' : ''} data-testid="ask-record">
            <span className="ask-rec-main"><span className="ask-name">{x.title}</span><span className="hint">{x.meta}</span></span>
            {x.cents !== undefined && <span className="num"><Money cents={x.cents} currency={x.currency!} /></span>}
          </li>
        ))}
      </ul>
      {rows.length > RECORDS_SHOWN && <p className="hint">And {rows.length - RECORDS_SHOWN} more.</p>}
    </details>
  );
}

interface RecordRow { key: string; title: string; meta: string; cents?: number; currency?: string; missing?: boolean }
function recordRows(evidence: readonly Evidence[], data: WorkspaceData, asOfToday: string): RecordRow[] {
  const tx = new Map(data.transactions.map((t) => [t.id, t]));
  const acc = new Map(data.accounts.map((a) => [a.id, a]));
  const rec = new Map(data.recurring.map((r) => [r.id, r]));
  const out: RecordRow[] = [];
  for (const e of evidence) {
    if (e.kind === 'transaction') {
      const t = tx.get(e.id);
      if (!t) { out.push({ key: `t:${e.id}`, title: 'A record that is no longer in Clarity', meta: 'Deleted or changed since this answer', missing: true }); continue; }
      const a = acc.get(t.accountId);
      const status = t.date > asOfToday ? 'Planned' : t.status === 'pending' ? 'Pending' : 'Recorded';
      out.push({ key: `t:${t.id}`, title: t.merchant || (t.kind === 'transfer' ? 'Transfer' : t.kind === 'income' ? 'Income' : 'No description'), meta: `${formatShortDate(t.date)} · ${a?.name ?? 'Account'} · ${status}`, cents: t.amountCents, currency: a?.currency ?? data.settings.baseCurrency });
    } else if (e.kind === 'occurrence' || e.kind === 'scheduled_item') {
      const item = rec.get(e.recurringId);
      if (!item) { out.push({ key: `o:${e.recurringId}:${'originalDate' in e ? e.originalDate : ''}`, title: 'A scheduled item that is no longer in Clarity', meta: 'Deleted since this answer', missing: true }); continue; }
      out.push(e.kind === 'occurrence'
        ? { key: `o:${e.recurringId}:${e.originalDate}`, title: item.name, meta: `Scheduled · due ${formatShortDate(e.originalDate)}` }
        : { key: `s:${e.recurringId}`, title: item.name, meta: 'Scheduled item' });
    }
  }
  return out;
}

/** The existing explanation an answer refers to, calculated now from the same engine functions as the rest of the app. */
function explanationFor(target: Extract<Evidence, { kind: 'explanation' }>['target'], data: WorkspaceData, today: string): Explanation | null {
  const input = engineInput(data, today);
  if (target === 'safe_to_spend') return computeSafeToSpend(input).explanation;
  if (target === 'month_end') return buildDashboard(input).monthEnd.explanation;
  const ledger = buildDailyLedger(input, target.scope.kind === 'cash' ? { kind: 'cash' } : { kind: 'account', accountId: target.scope.accountId });
  return ledgerDayExplanation(input, ledger, target.day);
}

const sameTarget = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Only actions that work now: navigation, and an explanation the answer's own evidence points to. 7D handoffs are not shown. */
function Actions({ r, stale }: { r: AnswerResponse; stale: boolean }) {
  const { navigate } = useRouter();
  const ui = useUi();
  const data = useData();
  const { today } = useSession();
  const shown = r.actions.filter((a): a is Exclude<SuggestedAction, { kind: 'open_what_if' | 'open_afford' | 'open_capture' }> => {
    if (a.kind === 'open_explain') return !stale && r.evidence.some((e) => e.kind === 'explanation' && sameTarget(e.target, a.target));
    if (a.kind === 'open_transactions') return !a.filter.account; // the Transactions screen has no account link
    return a.kind === 'open_planning' || a.kind === 'open_insights' || a.kind === 'open_backup';
  });
  if (shown.length === 0) return null;
  const go = (a: (typeof shown)[number]) => {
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
