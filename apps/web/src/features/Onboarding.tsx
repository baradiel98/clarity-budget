import { useMemo, useState } from 'react';
import { countedOutflows, engineInput, onboard, type OnboardingInput } from '@clarity/data';
import { buildDashboard, scheduleDates } from '@clarity/engine';
import { addDays, BALANCE_ENTRY_HINT, BALANCE_ENTRY_MORE, BALANCE_ENTRY_SHORT, parseBalanceEntry, formatMonthYear, formatShortDate, formatWeekdayDate, monthNameLong, parseAmountInput, parseISO, type ISODate, type Schedule, TERMS, tr } from '@clarity/shared';
import { Plus, X } from 'lucide-react';
import { useData, useRun, useSession } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { RecoveryKeyStep } from './RecoveryKey';
import { Spinner } from '../ui/Spinner';
import { Unfold } from '../ui/Unfold';
import { GlassFace } from '../ui/Glass';

type Freq = 'weekly' | 'biweekly' | 'twice' | 'monthly' | 'none';
const FREQS = (): { value: Freq; label: string }[] => [
  { value: 'weekly', label: tr('Weekly', 'Semanal') },
  { value: 'biweekly', label: tr('Every 2 weeks', 'Cada 2 semanas') },
  { value: 'twice', label: tr('Twice a month', 'Dos veces al mes') },
  { value: 'monthly', label: tr('Monthly', 'Mensual') },
  { value: 'none', label: tr('Irregular', 'Irregular') },
];

export function scheduleFor(freq: Exclude<Freq, 'none'>, nextDate: string, twice: '1-15' | '15-last'): Schedule {
  switch (freq) {
    case 'weekly':
      return { freq: 'weekly', interval: 1, anchor: nextDate };
    case 'biweekly':
      return { freq: 'weekly', interval: 2, anchor: nextDate };
    case 'twice':
      return twice === '1-15' ? { freq: 'twice_monthly', day1: 1, day2: 15 } : { freq: 'twice_monthly', day1: 15, day2: 'last' };
    case 'monthly':
      return { freq: 'monthly', interval: 1, day: parseISO(nextDate).d, anchor: nextDate };
  }
}

export function Onboarding() {
  const session = useSession();
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [step, setStep] = useState(0);
  const [balance, setBalance] = useState('');
  const [pays, setPays] = useState<PayDraft[]>(() => [newPay(session.today, 1)]);
  const setPay = (key: number, patch: Partial<PayDraft>) => setPays((xs) => xs.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const [billName, setBillName] = useState(tr('Rent', 'Renta'));
  const [billAmount, setBillAmount] = useState('');
  const [billDate, setBillDate] = useState(addDays(session.today, 10));
  const [billMonthly, setBillMonthly] = useState(true);
  const [skipBill, setSkipBill] = useState(false);
  const [balanceMore, setBalanceMore] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const done = data.settings.onboardingComplete;
  const dash = useMemo(() => (done ? buildDashboard(engineInput(data, session.today)) : null), [done, data, session.today]);

  if (session.pendingRecoveryKey) return <RecoveryKeyStep recoveryKey={session.pendingRecoveryKey} onDone={session.clearPendingRecoveryKey} />;

  // Phase 4A.5.8: signed; an overdrawn balance keeps its minus sign
  const balanceParsed = parseBalanceEntry(balance, cur);
  const balanceCents = balanceParsed.ok ? balanceParsed.cents : null;
  const billCents = parseAmountInput(billAmount, cur);

  const next = () => {
    const e: Record<string, string> = {};
    if (step === 0 && !balanceParsed.ok) e.balance = balance.trim() ? balanceParsed.message : tr('Enter your current balance (0 is fine).', 'Escribe tu saldo actual (0 está bien).');
    if (step === 1) {
      for (const p of pays) {
        if (p.freq === 'none') continue;
        if (p.freq !== 'twice' && (!p.nextPay || p.nextPay < session.today)) e[`${p.key}.nextPay`] = tr('Choose a date today or later.', 'Elige una fecha de hoy o posterior.');
        const c = parseAmountInput(p.amount, cur);
        if (!p.varies && p.amount !== '' && (c === null || c <= 0)) e[`${p.key}.amount`] = tr('Enter an amount, or choose “It varies”.', 'Escribe un monto o elige “Varía”.');
        if (pays.length > 1 && !p.name.trim()) e[`${p.key}.name`] = tr('Give this paycheck a name.', 'Ponle nombre a este sueldo.');
      }
    }
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(step + 1);
  };

  const finish = async (withBill: boolean) => {
    const e: Record<string, string> = {};
    if (withBill) {
      if (!billName.trim()) e.billName = tr('Name the bill.', 'Ponle nombre a la factura.');
      if (billCents === null || billCents <= 0) e.billAmount = tr('Enter the amount.', 'Escribe el monto.');
      if (!billDate) e.billDate = tr('Choose the due date.', 'Elige la fecha de vencimiento.');
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    const input: OnboardingInput = {
      checkingBalanceCents: balanceCents ?? 0,
      pays: pays
        .filter((p) => p.freq !== 'none')
        .map((p) => ({
          name: pays.length > 1 ? p.name.trim() : tr('Paycheck', 'Sueldo'),
          schedule: scheduleFor(p.freq as Exclude<Freq, 'none'>, p.nextPay, p.twice),
          amountCents: p.varies || p.amount.trim() === '' ? null : parseAmountInput(p.amount, cur),
        })),
      ...(withBill && billCents ? { bill: { name: billName.trim(), amountCents: billCents, date: billDate, monthly: billMonthly } } : {}),
    };
    setBusy(true);
    const r = await run((ctx) => onboard(ctx, input));
    setBusy(false);
    if (!r.ok) setErrors({ form: r.errors.map((x) => x.message).join(' ') });
    else setStep(3);
  };

  const Steps = ({ n }: { n: number }) => (
    <div className="steps" aria-hidden>
      {[0, 1, 2, 3, 4].map((i) => <span key={i} className={i <= n ? 'on' : ''} />)}
    </div>
  );

  if (step === 3 && dash) {
    const m = parseISO(session.today).m;
    const low = dash.lowestThroughMonthEnd;
    const counted = countedOutflows(dash);
    return (
      <div className="center-screen">
        <div className="panel">
          <Steps n={4} />
          <p className="t-overline muted" style={{ margin: 0 }}>{tr('Your first overview', 'Tu primer resumen')}</p>
          <h1 className="t-display" style={{ margin: '4px 0 20px' }}>{tr(`Here's your ${monthNameLong(m)}.`, `Este es tu ${monthNameLong(m)}.`)}</h1>
          <div className="stack">
            <div>
              <div className="t-footnote muted">{tr('Projected month-end balance', 'Saldo proyectado a fin de mes')}</div>
              <div className="t-hero" data-testid="overview-month-end"><Money cents={dash.monthEnd.cents} currency={cur} /></div>
            </div>
            <div className="facts" style={{ marginTop: 0 }}>
              <div><div className="k">{TERMS.lowestBalance}</div><div className={`v ${low.cents < 0 ? 'neg' : ''}`}><Money cents={low.cents} currency={cur} /></div></div>
              <div><div className="k">{tr('Lowest point', 'Punto más bajo')}</div><div className="v">{formatShortDate(low.date)}</div></div>
              <div><div className="k">{tr('Safe to Spend', 'Disponible para gastar')}</div><div className={`v ${dash.safeToSpend.cents < 0 ? 'neg' : ''}`}><Money cents={dash.safeToSpend.cents} currency={cur} /></div></div>
            </div>
            <p className="t-callout muted" style={{ margin: 0 }}>{dash.lowestThroughMonthEnd.explanation.summary}</p>
            {counted.items.length > 0 && (
              <div data-testid="overview-counted">
                <div className="t-footnote muted">{tr(`Counted in Safe to Spend through ${formatShortDate(counted.until)}`, `Contado en Disponible para gastar hasta el ${formatShortDate(counted.until)}`)}</div>
                <ul className="up-later-list">
                  {counted.items.map((u) => (
                    <li key={u.id}><span className="up-later-date">{formatShortDate(u.date)}</span><span className="up-later-name">{u.label}</span><span className="num"><Money cents={u.cents} currency={cur} sign="always" /></span></li>
                  ))}
                </ul>
                {counted.more > 0 && <div className="t-footnote muted">{tr(`and ${counted.more} more`, `y ${counted.more} más`)}</div>}
              </div>
            )}
            {dash.warnings.filter((w) => w.id.startsWith('unknown:')).map((w) => (
              <div key={w.id} className="callout">{w.title}. {w.detail}</div>
            ))}
          </div>
          <div className="dialog-foot">
            <button className="btn btn-primary btn-lg" onClick={session.finishIntro} autoFocus data-testid="go-dashboard"><GlassFace />
              {tr('Go to my dashboard', 'Ir a mi panel')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="center-screen" data-unsaved={step > 0 || balance.trim() ? 'reload' : undefined}>
      <form className="panel" onSubmit={(e) => { e.preventDefault(); if (step === 2) void finish(!skipBill); else next(); }}>
        <Steps n={step + 1} />
        {step === 0 && (
          <>
            <p className="muted t-callout" data-testid="onb-today" style={{ margin: 0 }}>{tr(`Today, ${formatWeekdayDate(session.today)}`, `Hoy, ${formatWeekdayDate(session.today)}`)}</p>
            <h1 className="t-title1">{tr('How much is in your checking account today?', '¿Cuánto hay hoy en tu cuenta de cheques?')}</h1>
            <p className="muted t-callout">{tr('Balance by day starts from this amount. You can add savings, cash and cards later.', 'El saldo por día empieza con este monto. Puedes agregar ahorros, efectivo y tarjetas después.')}</p>
            <Field label={tr('Current checking balance', 'Saldo actual de la cuenta de cheques')} hint={BALANCE_ENTRY_SHORT} error={errors.balance}>
              {(id) => <AmountInput id={id} value={balance} onChange={setBalance} currency={cur} signed autoFocus />}
            </Field>
            {/* Phase 4B.1: the full explanation on request (a disclosure; the text itself is unchanged) */}
            <button type="button" className="btn-link" aria-expanded={balanceMore} aria-controls="balance-more" data-testid="balance-more-toggle" onClick={() => setBalanceMore((v) => !v)}>{BALANCE_ENTRY_MORE}</button>
            <Unfold open={balanceMore}><p className="hint" id="balance-more" data-testid="balance-more">{BALANCE_ENTRY_HINT}</p></Unfold>
          </>
        )}
        {step === 1 && (
          <>
            <h1 className="t-title1">{tr('When do you get paid?', '¿Cuándo te pagan?')}</h1>
            <p className="muted t-callout">{tr('Add each paycheck that goes into this account. If you share it with a partner, add theirs too. Skip anything you\'re not sure about.', 'Agrega cada sueldo que llega a esta cuenta. Si la compartes con tu pareja, agrega también el suyo. Omite lo que no tengas claro.')}</p>
            <div className="stack">
              {pays.map((p, i) => (
                <PayCard key={p.key} p={p} index={i} many={pays.length > 1} today={session.today} cur={cur} errors={errors}
                  onChange={(patch) => setPay(p.key, patch)}
                  onRemove={pays.length > 1 ? () => setPays((xs) => xs.filter((x) => x.key !== p.key)) : undefined} />
              ))}
              {pays.length < 4 && (
                <button type="button" className="btn btn-secondary add-pay" onClick={() => setPays((xs) => [...xs, newPay(session.today, Math.max(...xs.map((x) => x.key)) + 1)])}>
                  <Plus size={16} /> {tr('Add another paycheck', 'Agregar otro sueldo')}
                </button>
              )}
            </div>
          </>
        )}
        {step === 2 && (
          <>
            <h1 className="t-title1">{tr('Any big bill coming up?', '¿Viene alguna factura grande?')}</h1>
            <p className="muted t-callout">{tr('Optional. Rent, a loan or a card payment is a good start. You can add the rest later.', 'Opcional. La renta, un préstamo o un pago de tarjeta son un buen comienzo. Puedes agregar el resto después.')}</p>
            {!skipBill && (
              <div className="form-grid">
                <Field label={tr('Name', 'Nombre')} error={errors.billName} className="full">{(id) => <input id={id} className="input" value={billName} onChange={(e) => setBillName(e.target.value)} />}</Field>
                <Field label={tr('Amount', 'Monto')} error={errors.billAmount}>{(id) => <AmountInput id={id} value={billAmount} onChange={setBillAmount} currency={cur} />}</Field>
                <Field label={tr('Due date', 'Fecha de vencimiento')} error={errors.billDate}>{(id) => <input id={id} className="input" type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />}</Field>
                <label className="check full"><input type="checkbox" className="sw" checked={billMonthly} onChange={(e) => setBillMonthly(e.target.checked)} /> {tr('Repeats every month', 'Se repite cada mes')}</label>
              </div>
            )}
            {errors.form && <p className="error-text">{errors.form}</p>}
          </>
        )}
        <div className="dialog-foot">
          {step > 0 && <button type="button" className="btn btn-ghost" onClick={() => setStep(step - 1)}>{tr('Back', 'Atrás')}</button>}
          <span className="spacer" />
          {step === 1 && <button type="button" className="btn btn-ghost" onClick={() => { setPays([newPay(session.today, 1, 'none')]); setErrors({}); setStep(2); }}>{tr('Skip', 'Omitir')}</button>}
          {step === 2 && <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { setSkipBill(true); void finish(false); }}>{tr('Skip', 'Omitir')}</button>}
          <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}><GlassFace />{step === 2 ? (busy ? <><Spinner /> {tr('Saving…', 'Guardando…')}</> : tr('See my overview', 'Ver mi resumen')) : tr('Continue', 'Continuar')}</button>
        </div>
        <p className="hint" style={{ marginTop: 16 }}>{tr(`${formatMonthYear(session.today)} · Everything stays on this device.`, `${formatMonthYear(session.today)} · Todo se queda en este dispositivo.`)}</p>
      </form>
    </div>
  );
}

interface PayDraft {
  key: number;
  name: string;
  freq: Freq;
  nextPay: ISODate;
  twice: '1-15' | '15-last';
  amount: string;
  varies: boolean;
}

function newPay(today: ISODate, key: number, freq: Freq = 'biweekly'): PayDraft {
  return { key, name: key === 1 ? tr('Paycheck', 'Sueldo') : tr(`Paycheck ${key}`, `Sueldo ${key}`), freq, nextPay: addDays(today, 7), twice: '1-15', amount: '', varies: false };
}

/** The next three paydays for a draft, worked out by the same engine that builds the forecast. */
function upcoming(p: PayDraft, today: ISODate): ISODate[] {
  if (p.freq === 'none' || (p.freq !== 'twice' && (!p.nextPay || p.nextPay < today))) return [];
  return scheduleDates(scheduleFor(p.freq, p.nextPay, p.twice), today, addDays(today, 120)).slice(0, 3);
}

function ChoiceGrid<T extends string>({ legend, name, value, options, onChange }: { legend: string; name: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="choice-grid">
      <legend>{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className={`choice ${o.value === value ? 'on' : ''}`}>
          <input type="radio" name={name} value={o.value} checked={o.value === value} onChange={() => onChange(o.value)} />
          <span>{o.label}</span>
        </label>
      ))}
    </fieldset>
  );
}

function PayCard({ p, index, many, today, cur, errors, onChange, onRemove }: {
  p: PayDraft; index: number; many: boolean; today: ISODate; cur: string; errors: Record<string, string>;
  onChange: (patch: Partial<PayDraft>) => void; onRemove: (() => void) | undefined;
}) {
  const dates = upcoming(p, today);
  const group = many ? p.name.trim() || tr(`Paycheck ${index + 1}`, `Sueldo ${index + 1}`) : tr('Paycheck', 'Sueldo');
  return (
    <div className={`pay-card ${many ? 'many' : ''}`} role="group" aria-label={group}>
      {many && (
        <div className="pay-card-head">
          <Field label={tr('Name', 'Nombre')} error={errors[`${p.key}.name`]} hint={index > 0 ? tr('For example “Partner’s paycheck” or “Second job”.', 'Por ejemplo “Sueldo de mi pareja” o “Segundo trabajo”.') : undefined} className="grow">
            {(id) => <input id={id} className="input" value={p.name} onChange={(e) => onChange({ name: e.target.value })} />}
          </Field>
          {onRemove && <button type="button" className="icon-btn" aria-label={tr(`Remove ${group}`, `Quitar ${group}`)} onClick={onRemove}><X size={16} /></button>}
        </div>
      )}
      <ChoiceGrid legend={tr('How often', 'Frecuencia')} name={`freq-${p.key}`} value={p.freq} options={FREQS()} onChange={(freq) => onChange({ freq })} />
      {p.freq === 'none' ? (
        <div className="callout">{tr('No problem. Clarity won\'t assume this income. You can add it later in Planning.', 'No hay problema. Clarity no supondrá este ingreso. Puedes agregarlo después en Planificación.')}</div>
      ) : (
        <>
          {p.freq === 'twice' ? (
            <ChoiceGrid legend={tr('Paydays', 'Días de pago')} name={`twice-${p.key}`} value={p.twice} options={[{ value: '1-15', label: tr('1st and 15th', 'El 1 y el 15') }, { value: '15-last', label: tr('15th and last day', 'El 15 y el último día') }]} onChange={(twice) => onChange({ twice })} />
          ) : (
            <Field label={tr('Next payday', 'Próximo día de pago')} error={errors[`${p.key}.nextPay`]}>
              {(id) => <input id={id} className="input" type="date" min={today} value={p.nextPay} onChange={(e) => onChange({ nextPay: e.target.value })} />}
            </Field>
          )}
          {dates.length > 0 && (
            <p className="pay-preview" data-testid="pay-preview">
              <span>{tr('Upcoming paydays', 'Próximos días de pago')}</span> {dates.map((d) => formatWeekdayDate(d)).join(' · ')}
            </p>
          )}
          <Field label={tr('Usual paycheck amount (optional)', 'Monto habitual del sueldo (opcional)')} error={errors[`${p.key}.amount`]} hint={p.varies ? tr('It will be shown as “amount unknown” and not counted until you add an amount.', 'Se mostrará como “monto desconocido” y no se contará hasta que agregues un monto.') : tr('After taxes: what actually arrives in your account.', 'Después de impuestos: lo que de verdad llega a tu cuenta.')}>
            {(id) => <AmountInput id={id} value={p.varies ? '' : p.amount} onChange={(amount) => onChange({ amount })} currency={cur} disabled={p.varies} />}
          </Field>
          <label className="check"><input type="checkbox" className="sw" checked={p.varies} onChange={(e) => onChange({ varies: e.target.checked })} /> {tr('It varies', 'Varía')}</label>
        </>
      )}
    </div>
  );
}
