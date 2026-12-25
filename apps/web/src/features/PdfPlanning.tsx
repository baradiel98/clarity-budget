import { Check } from 'lucide-react';
import { useState } from 'react';
import type { PlanKind, PlanMatch } from '@clarity/capture';
import { recurringAmountView, type RecurringInput } from '@clarity/data';
import type { BudgetEvery } from '@clarity/import';
import { describeSchedule, monthlyEquivalentCents } from '@clarity/engine';
import { centsToDecimalString, formatCents, parseAmountInput, tr, type Cents, type ID, type RecurringItem } from '@clarity/shared';
import { useData } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Money } from '../ui/Money';
import { RecurringDialog, type RecurringDraft } from './Planning';

/**
 * Phase 56: the PDF's income, bills, savings and card payments beside Planning (rules: `comparePlanning`). What needs the
 * person comes first. Nothing here is on by default; what they choose is saved with the budgets, with the same Undo.
 */
export interface PlanChoices {
  /** By match id: the item the person says it is ('' = not in Planning). */
  is: ReadonlyMap<number, ID | ''>;
  /** A new amount for the item in Planning, as typed; missing = keep Planning's. */
  amount: ReadonlyMap<number, string>;
  /** What will be added to Planning. */
  add: ReadonlyMap<number, RecurringInput>;
}
export const EMPTY_CHOICES: PlanChoices = { is: new Map(), amount: new Map(), add: new Map() };
const put = <V,>(m: ReadonlyMap<number, V>, id: number, v: V | undefined) => { const n = new Map(m); if (v === undefined) n.delete(id); else n.set(id, v); return n; };

export interface PlanningChanges { amounts: { id: ID; cents: Cents; match: number }[]; add: RecurringInput[]; /** The first amount that can't be read. */ unread: string | null }
export function planningChanges(matches: readonly PlanMatch[], c: PlanChoices, currency: string): PlanningChanges {
  const out: PlanningChanges = { amounts: [], add: [], unread: null };
  for (const m of matches) {
    const typed = c.amount.get(m.id), add = c.add.get(m.id);
    if (m.state === 'missing' && add) out.add.push(add);
    if (m.state !== 'different' || typed === undefined || m.items.length !== 1) continue;
    const cents = parseAmountInput(typed, currency);
    if (cents === null || cents <= 0) out.unread ??= nameOf(m);
    else out.amounts.push({ id: m.items[0]!.id, cents, match: m.id });
  }
  return out;
}

export const howOften = (every: BudgetEvery) => ({
  week: tr('a week', 'a la semana'), 'two-weeks': tr('every two weeks', 'cada dos semanas'), 'half-month': tr('twice a month', 'cada quincena'),
  month: tr('a month', 'al mes'), quarter: tr('a quarter', 'al trimestre'), year: tr('a year', 'al año'),
})[every];

const nameOf = (m: PlanMatch) => [...new Set(m.lines.map((l) => l.name))].join(' + ');
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

export function PlanningCompare({ matches, choices, setChoices, currency: cur }: { matches: readonly PlanMatch[]; choices: PlanChoices; setChoices: (f: (c: PlanChoices) => PlanChoices) => void; currency: string }) {
  const data = useData();
  const [open, setOpen] = useState<PlanMatch | null>(null);
  const money = (c: Cents) => formatCents(c, cur);
  if (!matches.length) return null;

  const amountText = (r: RecurringItem) => {
    const v = recurringAmountView(r, data.transactions);
    if (!('forecastCents' in v)) return v.kind === 'unknown' ? tr('no amount yet', 'sin monto todavía') : tr('the full card balance', 'el saldo total de la tarjeta');
    const month = monthlyEquivalentCents(r.schedule, v.forecastCents);
    const about = r.schedule.freq !== 'once' && month !== v.forecastCents ? tr(` (about ${money(month)} a month)`, ` (aprox. ${money(month)} al mes)`) : '';
    return `${v.kind === 'estimate' ? '≈ ' : ''}${money(v.forecastCents)}, ${lower(describeSchedule(r.schedule))}${about}`;
  };
  const said = (m: PlanMatch): string => {
    const r = m.items[0];
    if (!r) return '';
    if (m.note === 'whole') {
      const sum = m.items.reduce((n, x) => n + ('cents' in x.amount ? monthlyEquivalentCents(x.schedule, x.amount.cents) : 0), 0);
      const names = m.items.map((x) => x.name).join(', ');
      return tr(`Planning has ${names}: about ${money(sum)} a month together.`, `Planificación tiene ${names}: aprox. ${money(sum)} al mes en total.`);
    }
    if (m.note === 'currency') return tr('In another currency, so the amounts aren’t compared.', 'En otra moneda, así que los montos no se comparan.');
    const has = tr(`Planning has ${amountText(r)}.`, `Planificación tiene ${amountText(r)}.`);
    const why = m.payments ? tr(`${m.payments} payments make the PDF’s month.`, `${m.payments} pagos suman el mes del PDF.`)
      : m.note === 'rounded' ? tr('The PDF rounds it.', 'El PDF lo redondea.')
        : m.note === 'close' ? tr('Close to your estimate.', 'Cerca de tu estimado.')
          : m.note === 'average' ? tr('That is the average of your recent payments.', 'Es el promedio de tus pagos recientes.')
            : m.note === 'paused' ? tr('It is paused.', 'Está en pausa.') : '';
    return [has, why].filter(Boolean).join(' ');
  };

  const kindItems = (k: PlanKind) => data.recurring.filter((r) => (k === 'income' ? r.kind === 'income' : k === 'bill' ? r.kind === 'bill' || r.kind === 'subscription' : r.kind === 'savings' || r.kind === 'transfer'));
  /** Another item means another question: what was chosen for the old one goes. */
  const say = (id: number, v: ID | '' | undefined) => setChoices((c) => ({ is: put(c.is, id, v), amount: put(c.amount, id, undefined), add: put(c.add, id, undefined) }));
  const which = (m: PlanMatch) => {
    const items = kindItems(m.kind), whole = m.note === 'whole';
    return items.length > 0 && (
      <label className="pp-which"><span>{tr('In Planning', 'En Planificación')}</span>
        <select className="select" aria-label={tr(`${nameOf(m)} in Planning`, `${nameOf(m)} en Planificación`)} value={whole ? '*' : m.items[0]?.id ?? ''} onChange={(e) => say(m.id, e.target.value === '*' ? undefined : e.target.value)}>
          <option value="">{tr('Not there', 'No está')}</option>
          {whole && <option value="*">{tr('All your income', 'Todos tus ingresos')}</option>}
          {items.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
      </label>
    );
  };
  const top = (m: PlanMatch) => (
    <div className="pp-top">
      <span className="pdf-name"><strong>{nameOf(m)}</strong>{said(m) && <small>{said(m)}</small>}</span>
      <span className="pp-pdf num"><Money cents={m.written} currency={cur} /><small>{howOften(m.every)}</small></span>
    </div>
  );

  const draftOf = (m: PlanMatch): RecurringDraft => {
    const l = m.lines[0]!, input = choices.add.get(m.id), days = [...new Set(m.lines.map((x) => x.dueDay))];
    const to = data.accounts.filter((a) => !a.archived && a.type === (m.kind === 'card' ? 'credit_card' : 'savings'));
    const notes = [tr(`Your PDF says ${money(m.written)} ${howOften(m.every)}.`, `Tu PDF dice ${money(m.written)} ${howOften(m.every)}.`)
      + (m.kind === 'income' && m.every === 'month' ? tr(' If you’re paid more than once a month, enter the amount of each payment.', ' Si te pagan más de una vez al mes, ingresa el monto de cada pago.') : '')
      + (l.dueDay && days.length === 1 && m.every === 'month' ? tr(` The date comes from the PDF: day ${l.dueDay}.`, ` La fecha viene del PDF: día ${l.dueDay}.`) : tr(' Add the date.', ' Agrega la fecha.')),
    tr('It’s saved with everything else on the page.', 'Se guarda junto con todo lo demás de la página.')];
    return {
      kind: m.kind === 'card' ? 'transfer' : m.kind === 'savings' ? 'savings' : m.kind, name: nameOf(m).slice(0, 60), amountCents: m.written, every: m.every, notes,
      categoryId: m.kind === 'income' ? 'cat_paycheck' : m.kind === 'bill' ? l.categoryId : null,
      ...(l.dueDay && days.length === 1 ? { dueDay: l.dueDay } : {}), ...((m.kind === 'card' || m.kind === 'savings') && to.length === 1 ? { toAccountId: to[0]!.id } : {}), ...(input ? { input } : {}),
    };
  };

  const by = (s: PlanMatch['state']) => matches.filter((m) => m.state === s);
  const different = by('different'), missing = by('missing'), same = by('same');
  return (
    <section className="card pp" aria-labelledby="pdf-planning" data-testid="pdf-planning">
      <h2 className="card-title" id="pdf-planning">{tr('Compared with Planning', 'Comparado con Planificación')}</h2>
      <p className="t-callout muted">{tr('The amounts on the right are from your PDF. Nothing in Planning changes unless you choose it here.', 'Los montos de la derecha son de tu PDF. Nada cambia en Planificación a menos que lo elijas aquí.')}</p>

      {different.length > 0 && <><h3 className="pp-h" id="pp-diff">{tr('Different amount', 'Monto distinto')}</h3>
        <ul className="pdf-lines" aria-labelledby="pp-diff">{different.map((m) => {
          const typed = choices.amount.get(m.id), on = typed !== undefined, one = m.items.length === 1 ? m.items[0]! : null;
          return (
            <li key={m.id} className="pp-line" data-testid="pp-different">
              {top(m)}
              {which(m)}
              {one ? (
                <div className="pp-change">
                  <label className="pdf-pick"><input type="checkbox" checked={on} onChange={(e) => { const v = e.target.checked ? (m.suggested ? centsToDecimalString(m.suggested) : '') : undefined; setChoices((c) => ({ ...c, amount: put(c.amount, m.id, v) })); }} />
                    <span>{tr('Change it in Planning', 'Cambiarlo en Planificación')}</span></label>
                  {on && <AmountInput value={typed} onChange={(v) => setChoices((c) => ({ ...c, amount: put(c.amount, m.id, v) }))} currency={cur} aria-label={tr(`New amount for ${one.name}, each payment`, `Monto nuevo de ${one.name}, cada pago`)} />}
                  {on && m.suggested === null && <small>{tr('The PDF gives a month’s total. Enter the amount of each payment.', 'El PDF da el total del mes. Ingresa el monto de cada pago.')}</small>}
                </div>
              ) : <small>{tr('To change one of them, choose it above.', 'Para cambiar uno, elígelo arriba.')}</small>}
            </li>
          );
        })}</ul></>}

      {missing.length > 0 && <><h3 className="pp-h" id="pp-miss">{tr('Not in Planning', 'No está en Planificación')}</h3>
        <ul className="pdf-lines" aria-labelledby="pp-miss">{missing.map((m) => {
          const input = choices.add.get(m.id);
          return (
            <li key={m.id} className="pp-line" data-testid="pp-missing">
              {top(m)}
              {which(m)}
              <div className="pp-act">
                {input && <span className="pp-will" role="status"><Check size={16} aria-hidden /> {tr(`Will be added: ${describeSchedule(input.schedule)}`, `Se agregará: ${describeSchedule(input.schedule)}`)}</span>}
                <button className="btn btn-secondary btn-sm" onClick={() => setOpen(m)} aria-label={input ? tr(`Change ${nameOf(m)}`, `Cambiar ${nameOf(m)}`) : tr(`Add ${nameOf(m)} to Planning`, `Agregar ${nameOf(m)} a Planificación`)}>{input ? tr('Change', 'Cambiar') : tr('Add to Planning', 'Agregar a Planificación')}</button>
                {input && <button className="btn btn-ghost btn-sm" onClick={() => setChoices((c) => ({ ...c, add: put(c.add, m.id, undefined) }))} aria-label={tr(`Don’t add ${nameOf(m)}`, `No agregar ${nameOf(m)}`)}>{tr('Don’t add', 'No agregar')}</button>}
              </div>
            </li>
          );
        })}</ul></>}

      {same.length > 0 && <><h3 className="pp-h" id="pp-same">{tr('Already in Planning', 'Ya está en Planificación')}</h3>
        <ul className="pdf-lines" aria-labelledby="pp-same">{same.map((m) => <li key={m.id} className="pp-line" data-testid="pp-same">{top(m)}{choices.is.has(m.id) && which(m)}</li>)}</ul></>}

      {open && <RecurringDialog kind={draftOf(open).kind} once={false} draft={draftOf(open)} onClose={() => setOpen(null)} onDraft={(input) => { const id = open.id; setChoices((c) => ({ ...c, add: put(c.add, id, input) })); setOpen(null); }} />}
    </section>
  );
}

/** What will be saved in Planning, under the budgets. */
export function PlanningPlan({ changes, matches, currency: cur }: { changes: PlanningChanges; matches: readonly PlanMatch[]; currency: string }) {
  const n = changes.amounts.length + changes.add.length;
  if (!n && !changes.unread) return null;
  return (
    <>
      {n > 0 && <h3 className="pp-h" id="pp-plan">{tr('In Planning', 'En Planificación')}</h3>}
      {n > 0 && <ul className="pdf-plan pp-plan" aria-labelledby="pp-plan" data-testid="pp-plan">
        {changes.amounts.map((a) => { const r = matches.find((m) => m.id === a.match)!.items[0]!; return (
          <li key={r.id}><span className="pdf-name"><strong>{r.name}</strong><small>{'cents' in r.amount ? tr(`Replaces ${formatCents(r.amount.cents, cur)}`, `Reemplaza ${formatCents(r.amount.cents, cur)}`) : tr('Had no amount', 'No tenía monto')}, {lower(describeSchedule(r.schedule))}</small></span><span className="num"><Money cents={a.cents} currency={cur} /></span></li>
        ); })}
        {changes.add.map((a, i) => <li key={i}><span className="pdf-name"><strong>{a.name}</strong><small>{tr('New', 'Nuevo')}, {lower(describeSchedule(a.schedule))}</small></span><span className="num">{'cents' in a.amount ? <Money cents={a.amount.cents} currency={cur} /> : a.amount.type === 'unknown' ? tr('No amount', 'Sin monto') : tr('Full balance', 'Saldo total')}</span></li>)}
      </ul>}
      {changes.unread && <p className="error-text" role="alert">{tr(`Enter the new amount for ${changes.unread}.`, `Ingresa el monto nuevo de ${changes.unread}.`)}</p>}
    </>
  );
}
