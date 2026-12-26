import { useMemo, useState, type CSSProperties } from 'react';
import { countedOutflows, engineInput, onboard, type OnboardingInput } from '@clarity/data';
import { buildDashboard, scheduleDates } from '@clarity/engine';
import { addDays, amountProblem, formatCents, BALANCE_ENTRY_HINT, BALANCE_ENTRY_MORE, BALANCE_ENTRY_SHORT, parseBalanceEntry, formatShortDate, formatWeekdayDate, monthNameLong, parseAmountInput, parseISO, type ISODate, type Schedule, TERMS, tr, weekdayLong } from '@clarity/shared';
import { Plus, X } from 'lucide-react';
import { useFieldErrors } from '../lib/fieldErrors';
import { useData, useRun, useSession } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { Orb } from '../ui/Orb';
import { EntryTop } from './EntryStep';
import { RecoveryKeyStep } from './RecoveryKey';
import { Spinner } from '../ui/Spinner';
import { Unfold } from '../ui/Unfold';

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
  const [busy, setBusy] = useState(false);
  // Phase 4A.5.8: signed; an overdrawn balance keeps its minus sign
  const balanceParsed = parseBalanceEntry(balance, cur);
  const balanceCents = balanceParsed.ok ? balanceParsed.cents : null;
  const billCents = parseAmountInput(billAmount, cur);
  // Phase 62 (review M6, M8): what is wrong now on this page; its button shows it, and it goes once it is put right
  const wrong: Record<string, string | null> = step === 0
    ? { balance: balanceParsed.ok ? null : balance.trim() ? balanceParsed.message : tr('Enter your current balance (0 is fine).', 'Escribe tu saldo actual (0 está bien).') }
    : step === 1 ? Object.fromEntries(pays.filter((p) => p.freq !== 'none').flatMap((p) => {
      const c = parseAmountInput(p.amount, cur);
      return [
        [`${p.key}.nextPay`, p.freq !== 'twice' && (!p.nextPay || p.nextPay < session.today) ? tr('Choose a date today or later.', 'Elige una fecha de hoy o posterior.') : null],
        [`${p.key}.amount`, p.varies || p.amount === '' || (c !== null && c > 0) ? null : c === null && p.amount.trim() ? amountProblem(p.amount, cur) : tr('Enter an amount, or choose “It varies”.', 'Escribe un monto o elige “Varía”.')],
        [`${p.key}.name`, pays.length > 1 && !p.name.trim() ? tr('Give this paycheck a name.', 'Ponle nombre a este sueldo.') : null],
      ];
    }))
    : { billName: billName.trim() ? null : tr('Name the bill.', 'Ponle nombre a la factura.'), billAmount: billAmount.trim() ? amountProblem(billAmount, cur) : tr('Enter the amount.', 'Escribe el monto.'), billDate: !billDate ? tr('Choose the due date.', 'Elige la fecha de vencimiento.') : billDate < session.today ? tr('Choose a date today or later.', 'Elige una fecha de hoy o posterior.') : null };
  const [errors, setErrors] = useFieldErrors(wrong);
  const wrongNow = () => Object.fromEntries(Object.entries(wrong).filter((x): x is [string, string] => !!x[1]));

  const done = data.settings.onboardingComplete;
  const dash = useMemo(() => (done ? buildDashboard(engineInput(data, session.today)) : null), [done, data, session.today]);

  if (session.pendingRecoveryKey) return <RecoveryKeyStep recoveryKey={session.pendingRecoveryKey} onDone={session.clearPendingRecoveryKey} />;

  const next = () => {
    const e = wrongNow();
    setErrors(e);
    if (Object.keys(e).length === 0) setStep(step + 1);
  };

  const finish = async (withBill: boolean) => {
    const e = withBill ? wrongNow() : {};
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

  if (step === 3 && dash) {
    const m = parseISO(session.today).m;
    const low = dash.lowestThroughMonthEnd;
    const counted = countedOutflows(dash);
    return (
      <div className="en">
        <EntryTop step={6} />
        <div className="en-w en-head"><h1>{tr(`Here's your ${monthNameLong(m)}.`, `Este es tu ${monthNameLong(m)}.`)}</h1></div>
        <div className="en-sky en-full">
          <Orb>
            <span className="orb-k">{tr('Projected month-end balance', 'Saldo proyectado a fin de mes')}</span>
            <b className="orb-v" data-testid="overview-month-end" style={len(formatCents(dash.monthEnd.cents, cur))}><Money cents={dash.monthEnd.cents} currency={cur} /></b>
          </Orb>
        </div>
        <div className="en-w en-ground">
          <dl className="en-facts">
            <div><dt>{TERMS.lowestBalance}</dt><dd className={low.cents < 0 ? 'neg' : ''}><Money cents={low.cents} currency={cur} /></dd></div>
            <div><dt>{tr('Lowest point', 'Punto más bajo')}</dt><dd>{formatShortDate(low.date)}</dd></div>
            <div><dt>{tr('Safe to Spend', 'Disponible para gastar')}</dt><dd className={dash.safeToSpend.cents < 0 ? 'neg' : ''}><Money cents={dash.safeToSpend.cents} currency={cur} /></dd></div>
          </dl>
          <p className="en-say">{dash.lowestThroughMonthEnd.explanation.summary}</p>
          {counted.items.length > 0 && (
            <div className="en-card en-counted" data-testid="overview-counted">
              <div className="en-cap">{tr(`Counted in Safe to Spend through ${formatShortDate(counted.until)}`, `Contado en Disponible para gastar hasta el ${formatShortDate(counted.until)}`)}</div>
              <ul>
                {counted.items.map((u) => (
                  <li key={u.id} className="en-row"><span>{u.label}<small>{formatShortDate(u.date)}</small></span><b className="num"><Money cents={u.cents} currency={cur} sign="always" /></b></li>
                ))}
              </ul>
              {counted.more > 0 && <div className="en-cap">{tr(`and ${counted.more} more`, `y ${counted.more} más`)}</div>}
            </div>
          )}
          {dash.warnings.filter((w) => w.id.startsWith('unknown:')).map((w) => (
            <div key={w.id} className="callout">{w.title}. {w.detail}</div>
          ))}
          <button className="en-go" onClick={session.finishIntro} autoFocus data-testid="go-dashboard">{tr('Go to my dashboard', 'Ir a mi panel')}</button>
        </div>
      </div>
    );
  }

  return (
    <form className="en" noValidate data-unsaved={step > 0 || balance.trim() ? 'reload' : undefined} onSubmit={(e) => { e.preventDefault(); if (step === 2) void finish(!skipBill); else next(); }}>
      <EntryTop step={step + 3} busy={busy}
        {...(step > 0 ? { onBack: () => setStep(step - 1) } : {})}
        {...(step === 1 ? { onSkip: () => { setPays([newPay(session.today, 1, 'none')]); setErrors({}); setStep(2); } } : step === 2 ? { onSkip: () => { setSkipBill(true); void finish(false); } } : {})} />
      {step === 0 && (
        <>
          <div className="en-w en-head en-ask1">
            <h1>{tr('How much is in your checking account today?', '¿Cuánto hay hoy en tu cuenta de cheques?')}</h1>
            <p>{tr('Balance by day starts from this amount. You can add savings, cash and cards later.', 'El saldo por día empieza con este monto. Puedes agregar ahorros, efectivo y tarjetas después.')}</p>
          </div>
          <div className="en-sky en-full en-ask">
            <Orb>
              <div className="en-amt" style={len(balance)}>
                <Field label={tr('Current checking balance', 'Saldo actual de la cuenta de cheques')} hint={BALANCE_ENTRY_SHORT} error={errors.balance}>
                  {(id) => <AmountInput id={id} value={balance} onChange={setBalance} currency={cur} signed explained={!!errors.balance} autoFocus />}
                </Field>
              </div>
              <small data-testid="onb-today">{tr(`Today, ${formatWeekdayDate(session.today)}`, `Hoy, ${formatWeekdayDate(session.today)}`)}</small>
            </Orb>
          </div>
          <div className="en-w en-ground">
            {/* Phase 4B.1: the full explanation on request (a disclosure; the text itself is unchanged) */}
            <button type="button" className="en-link" aria-expanded={balanceMore} aria-controls="balance-more" data-testid="balance-more-toggle" onClick={() => setBalanceMore((v) => !v)}>{BALANCE_ENTRY_MORE}</button>
            <Unfold open={balanceMore}><p className="en-say" id="balance-more" data-testid="balance-more">{BALANCE_ENTRY_HINT}</p></Unfold>
            <button type="submit" className="en-go">{tr('Continue', 'Continuar')}</button>
          </div>
        </>
      )}
      {step === 1 && (
        <>
          <div className="en-w en-head">
            <h1>{tr('When do you get paid?', '¿Cuándo te pagan?')}</h1>
            <p>{tr('Add each paycheck that goes into this account.', 'Agrega cada sueldo que llega a esta cuenta.')}</p>
          </div>
          <div className={`en-pays ${pays.length > 1 ? 'en-w' : ''}`}>
            {pays.map((p, i) => (
              <PayCard key={p.key} p={p} index={i} many={pays.length > 1} today={session.today} cur={cur} errors={errors}
                onChange={(patch) => setPay(p.key, patch)}
                onRemove={pays.length > 1 ? () => setPays((xs) => xs.filter((x) => x.key !== p.key)) : undefined} />
            ))}
          </div>
          <div className={`en-w en-ground ${pays.length > 1 || pays[0]?.freq === 'none' ? '' : 'en-on'}`}>
            {pays.length < 4 && (
              <button type="button" className="en-link en-add" onClick={() => setPays((xs) => [...xs, newPay(session.today, Math.max(...xs.map((x) => x.key)) + 1)])}>
                <Plus size={18} aria-hidden /> {tr('Add another paycheck', 'Agregar otro sueldo')}
              </button>
            )}
            <button type="submit" className="en-go">{tr('Continue', 'Continuar')}</button>
          </div>
        </>
      )}
      {step === 2 && (
        <>
          <div className="en-w en-head">
            <h1>{tr('Any big bill coming up?', '¿Viene alguna factura grande?')}</h1>
            <p>{tr('Optional. Rent, a loan or a card payment is a good start. You can add the rest later.', 'Opcional. La renta, un préstamo o un pago de tarjeta son un buen comienzo. Puedes agregar el resto después.')}</p>
          </div>
          <div className="en-sky en-date">
            {!skipBill && <Orb><DayField label={tr('Due date', 'Fecha de vencimiento')} value={billDate} min={session.today} error={errors.billDate} onChange={setBillDate} /></Orb>}
          </div>
          <div className="en-w en-ground">
            {!skipBill && (
              <div className="en-card">
                <Field label={tr('Name', 'Nombre')} error={errors.billName} className="en-f">{(id) => <input id={id} className="input" value={billName} onChange={(e) => setBillName(e.target.value)} />}</Field>
                <Field label={tr('Amount', 'Monto')} error={errors.billAmount} className="en-f">{(id) => <AmountInput id={id} value={billAmount} onChange={setBillAmount} currency={cur} explained={!!errors.billAmount} />}</Field>
                <label className="en-row"><span>{tr('Repeats every month', 'Se repite cada mes')}</span><input type="checkbox" className="en-sw" checked={billMonthly} onChange={(e) => setBillMonthly(e.target.checked)} /></label>
              </div>
            )}
            {errors.form && <p className="error-text" role="alert">{errors.form}</p>}
            <button type="submit" className="en-go" disabled={busy} aria-busy={busy}>{busy ? <><Spinner /> {tr('Saving…', 'Guardando…')}</> : tr('See my overview', 'Ver mi resumen')}</button>
          </div>
        </>
      )}
    </form>
  );
}

/** How wide an amount is, in digits (a comma, a point or a sign is about half of one), so that it always fits inside the sun (entry.css). */
const len = (text: string) => ({ '--len': Math.max(3.5, [...text].reduce((n, c) => n + (/[\d$]/.test(c) ? 1 : 0.55), 0)) }) as CSSProperties;

/** A day as the sun shows it: its number and name, and the date field itself under them. */
function DayField({ label, value, min, error, onChange }: { label: string; value: ISODate; min?: ISODate; error?: string | undefined; onChange: (v: ISODate) => void }) {
  return (
    <Field label={label} error={error} className="en-day">
      {(id) => <><DayWords date={value} /><input id={id} className="input" type="date" min={min} value={value} onChange={(e) => onChange(e.target.value)} /></>}
    </Field>
  );
}
const DayWords = ({ date }: { date: ISODate }) => <><b className="orb-d" aria-hidden>{date ? parseISO(date).d : '–'}</b><em aria-hidden>{date ? `${weekdayLong(date)}, ${monthNameLong(parseISO(date).m)}` : ''}</em></>;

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
  const often = <ChoiceGrid legend={tr('How often', 'Frecuencia')} name={`freq-${p.key}`} value={p.freq} options={FREQS()} onChange={(freq) => onChange({ freq })} />;
  const twice = p.freq === 'twice' && <ChoiceGrid legend={tr('Paydays', 'Días de pago')} name={`twice-${p.key}`} value={p.twice} options={[{ value: '1-15', label: tr('1st and 15th', 'El 1 y el 15') }, { value: '15-last', label: tr('15th and last day', 'El 15 y el último día') }]} onChange={(twice) => onChange({ twice })} />;
  const none = <div className="callout">{tr('No problem. Clarity won\'t assume this income. You can add it later in Planning.', 'No hay problema. Clarity no supondrá este ingreso. Puedes agregarlo después en Planificación.')}</div>;
  const preview = dates.length > 0 && (
    <p className={many ? 'en-say' : 'sr-only'} data-testid="pay-preview">
      <span>{tr('Upcoming paydays', 'Próximos días de pago')}</span> {dates.map((d) => formatWeekdayDate(d)).join(' · ')}
    </p>
  );
  const amount = (
    <>
      <Field label={tr('Usual paycheck amount (optional)', 'Monto habitual del sueldo (opcional)')} className="en-f" error={errors[`${p.key}.amount`]} hint={p.varies ? tr('It will be shown as “amount unknown” and not counted until you add an amount.', 'Se mostrará como “monto desconocido” y no se contará hasta que agregues un monto.') : tr('After taxes: what actually arrives in your account.', 'Después de impuestos: lo que de verdad llega a tu cuenta.')}>
        {(id) => <AmountInput id={id} value={p.varies ? '' : p.amount} onChange={(amount) => onChange({ amount })} currency={cur} explained={!!errors[`${p.key}.amount`]} disabled={p.varies} />}
      </Field>
      <label className="en-row"><span>{tr('It varies', 'Varía')}</span><input type="checkbox" className="en-sw" checked={p.varies} onChange={(e) => onChange({ varies: e.target.checked })} /></label>
    </>
  );
  const nextPay = { label: tr('Next payday', 'Próximo día de pago'), error: errors[`${p.key}.nextPay`] };

  // several paychecks: one card each. One paycheck: its next payday is the sun, the two after it are on their way
  if (many) return (
    <div className="en-card en-pay" role="group" aria-label={group}>
      <div className="en-pay-head">
        <Field label={tr('Name', 'Nombre')} error={errors[`${p.key}.name`]} hint={index > 0 ? tr('For example “Partner’s paycheck” or “Second job”.', 'Por ejemplo “Sueldo de mi pareja” o “Segundo trabajo”.') : undefined}>
          {(id) => <input id={id} className="input" value={p.name} onChange={(e) => onChange({ name: e.target.value })} />}
        </Field>
        {onRemove && <button type="button" className="en-back" aria-label={tr(`Remove ${group}`, `Quitar ${group}`)} onClick={onRemove}><X size={18} aria-hidden /></button>}
      </div>
      {often}
      {p.freq === 'none' ? none : (
        <>
          {twice || <Field {...nextPay} className="en-f">{(id) => <input id={id} className="input" type="date" min={today} value={p.nextPay} onChange={(e) => onChange({ nextPay: e.target.value })} />}</Field>}
          {preview}
          {amount}
        </>
      )}
    </div>
  );
  return (
    <div className="en-pay1" role="group" aria-label={group}>
      <div className="en-w en-body">{often}{twice}{p.freq === 'none' && none}</div>
      <div className={`en-sky ${p.freq === 'none' ? 'en-low' : 'en-date'}`}>
        {p.freq === 'none' ? <Orb /> : (
          <>
            <Orb>
              {p.freq === 'twice'
                ? <div className="en-day"><span className="orb-k">{nextPay.label}</span><DayWords date={dates[0] ?? ''} /></div>
                : <DayField {...nextPay} min={today} value={p.nextPay} onChange={(nextPay) => onChange({ nextPay })} />}
            </Orb>
            <div className="en-later" aria-hidden>{dates.slice(1).map((d) => <span key={d}><i />{formatShortDate(d)}</span>)}</div>
            {preview}
          </>
        )}
      </div>
      {p.freq !== 'none' && <div className="en-w en-band"><div className="en-card">{amount}</div></div>}
    </div>
  );
}
