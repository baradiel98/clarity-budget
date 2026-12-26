import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createRecurring, previewScheduleDates, updateRecurring, type RecurringInput } from '@clarity/data';
import { nextScheduleDate } from '@clarity/engine';
import { addDays, centsToDecimalString, formatWeekdayDate, parseAmountInput, parseISO, type DayOfMonth, type RecurringAmount, type RecurringItem, type RecurringKind, type Schedule, type WeekendRule, tr } from '@clarity/shared';
import { Check } from '../src/features/Welcome';
import { checkScheduleProposal, nameRecognized, SCHEDULE_PROPOSAL_UI, type ScheduleProposal } from '@clarity/insights';
import { DayChips } from '../src/ui/DayChips';
import { useFormSync } from '../src/state/formSync';
import { useData, useSession, useStore } from '../src/state/session';
import { useToast } from '../src/ui/Toast';
import { Button, LinkButton } from '../src/ui/Button';
import { DateField } from '../src/ui/DateField';
import { Field, Input } from '../src/ui/Field';
import { FormChanges } from '../src/ui/FormChanges';
import { Segmented } from '../src/ui/Segmented';
import { Ground } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { Chip } from './add';
import { AmountNote } from '../src/ui/AmountNote';

/** In-memory hand-off to this screen (never a route param). Phase 8D: taken once, so a proposal can't be reused. */
let pending: { item?: RecurringItem; kind: RecurringKind; proposal?: ScheduleProposal } = { kind: 'bill' };
export const setRecurringEdit = (p: { item?: RecurringItem; kind: RecurringKind; proposal?: ScheduleProposal }) => (pending = p);
const takeRecurringEdit = () => { const p = pending; pending = { kind: 'bill' }; return p; };

type Freq = 'once' | 'weekly' | 'biweekly' | 'twice' | 'monthly' | 'quarterly' | 'yearly';

/** Phase 63: something that happens once keeps its own day, even one that has passed: this form used to change it without a word. */
const dateOf = (s: Schedule, today: string) => (s.freq === 'once' ? s.date : nextScheduleDate(s, today));
const freqOf = (s?: Schedule): Freq => (!s ? 'monthly' : s.freq === 'once' ? 'once' : s.freq === 'weekly' ? (s.interval === 2 ? 'biweekly' : 'weekly') : s.freq === 'twice_monthly' ? 'twice' : s.freq === 'monthly' ? (s.interval === 3 ? 'quarterly' : s.interval === 12 ? 'yearly' : 'monthly') : 'weekly');

export default function RecurringForm() {
  const [{ item, kind: initialKind, proposal }] = useState(takeRecurringEdit);
  const data = useData();
  const { store } = useStore();
  const toast = useToast();
  const { today } = useSession();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const cur = proposal?.currency ?? data.settings.baseCurrency;
  const s = item?.schedule;
  const initFreq: Freq = proposal ? proposal.freq : freqOf(s);
  const [kind, setKind] = useState<RecurringKind>(item?.kind ?? proposal?.kind ?? initialKind);
  const [name, setName] = useState(item?.name ?? proposal?.name ?? '');
  const [accountId, setAccountId] = useState(item?.accountId ?? (proposal ? proposal.accountId ?? '' : data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable)?.id ?? ''));
  const [toAccountId, setToAccountId] = useState(item?.toAccountId ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? (proposal ? proposal.categoryId : initialKind === 'income' ? 'cat_paycheck' : null));
  const [amountType, setAmountType] = useState<RecurringAmount['type']>(item?.amount.type ?? proposal?.amount.type ?? 'fixed');
  const [amount, setAmount] = useState(item && 'cents' in item.amount ? centsToDecimalString(item.amount.cents) : proposal ? centsToDecimalString(proposal.amount.cents) : '');
  const [freq, setFreq] = useState<Freq>(initFreq);
  const [date, setDate] = useState(proposal?.nextDate ?? (s && dateOf(s, today)) ?? addDays(today, 7));
  // Phase 10M: any two days for twice a month (as the web), not only 1st & 15th or 15th & last day
  const [d1, setD1] = useState<string>(s?.freq === 'twice_monthly' ? String(s.day1) : '1');
  const [d2, setD2] = useState<string>(s?.freq === 'twice_monthly' ? String(s.day2) : '15');
  const [lastDay, setLastDay] = useState(proposal?.lastDay ?? (s?.freq === 'monthly' && s.day === 'last'));
  const [confirmNeeded, setConfirmNeeded] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [weekendRule, setWeekendRule] = useState<WeekendRule>(item?.weekendRule ?? 'none');
  const [error, setError] = useState<string | null>(null);
  // Phase 13A: newer data may be loaded while this item is open here (the same rules as the web form)
  const saved = (r: RecurringItem) => {
    const twice = r.schedule.freq === 'twice_monthly' ? r.schedule : null;
    return {
      kind: r.kind, name: r.name, accountId: r.accountId, toAccountId: r.toAccountId ?? '', categoryId: r.categoryId, amountType: r.amount.type, amount: 'cents' in r.amount ? centsToDecimalString(r.amount.cents) : '',
      freq: freqOf(r.schedule), date: dateOf(r.schedule, today) ?? addDays(today, 7), lastDay: r.schedule.freq === 'monthly' && r.schedule.day === 'last', d1: twice ? String(twice.day1) : '1', d2: twice ? String(twice.day2) : '15', weekendRule: r.weekendRule,
    };
  };
  const sync = useFormSync<ReturnType<typeof saved>>(item ? (d) => { const r = d.recurring.find((x) => x.id === item.id); return r ? saved(r) : null; } : null,
    { kind, name, accountId, toAccountId, categoryId, amountType, amount, freq, date, lastDay, d1, d2, weekendRule },
    (p) => {
      if (p.kind !== undefined) setKind(p.kind);
      if (p.name !== undefined) setName(p.name);
      if (p.accountId !== undefined) setAccountId(p.accountId);
      if (p.toAccountId !== undefined) setToAccountId(p.toAccountId);
      if (p.categoryId !== undefined) setCategoryId(p.categoryId);
      if (p.amountType !== undefined) setAmountType(p.amountType);
      if (p.amount !== undefined) setAmount(p.amount);
      if (p.freq !== undefined) setFreq(p.freq);
      if (p.date !== undefined) setDate(p.date);
      if (p.lastDay !== undefined) setLastDay(p.lastDay);
      if (p.d1 !== undefined) setD1(p.d1);
      if (p.d2 !== undefined) setD2(p.d2);
      if (p.weekendRule !== undefined) setWeekendRule(p.weekendRule);
    });
  const isTransfer = kind === 'transfer' || kind === 'savings';
  const toCard = data.accounts.find((a) => a.id === toAccountId)?.type === 'credit_card';
  const accounts = data.accounts.filter((a) => !a.archived);

  const draftSchedule = (): Schedule =>
    freq === 'once' ? { freq: 'once', date }
    : freq === 'weekly' ? { freq: 'weekly', interval: 1, anchor: date }
    : freq === 'biweekly' ? { freq: 'weekly', interval: 2, anchor: date }
    : freq === 'twice' ? { freq: 'twice_monthly', day1: d1 === 'last' ? 'last' : Number(d1) as DayOfMonth, day2: d2 === 'last' ? 'last' : Number(d2) as DayOfMonth }
    : { freq: 'monthly', interval: freq === 'quarterly' ? 3 : freq === 'yearly' ? 12 : 1, day: lastDay ? 'last' : parseISO(date).d, anchor: date };
  // Phase 10M: the next dates this schedule gives, shown before saving
  const preview = freq === 'once' ? [] : previewScheduleDates(draftSchedule(), weekendRule, today, 3);
  const save = async () => {
    const cents = parseAmountInput(amount, cur);
    if ((amountType === 'fixed' || amountType === 'variable') && !cents) return setError(tr('Enter an amount.', 'Escribe un monto.'));
    if (freq === 'twice' && d1 === d2) return setError(tr('Choose two different days.', 'Elige dos días distintos.'));
    const schedule: Schedule = draftSchedule();
    const amt: RecurringAmount = amountType === 'fixed' || amountType === 'variable' ? { type: amountType, cents: cents! } : { type: amountType };
    const input: RecurringInput = { name: name.trim() || (kind === 'income' ? tr('Income', 'Ingreso') : tr('Bill', 'Factura')), kind, accountId, ...(isTransfer && toAccountId ? { toAccountId } : {}), categoryId: isTransfer ? null : categoryId, schedule, amount: amt, weekendRule };
    if (proposal) {
      // Phase 8D: checked against the records as they are now; an equivalent item stops it, a similar one needs a tick
      const ck = checkScheduleProposal(proposal, { name: input.name, kind, accountId }, { transactions: store.data.transactions, accounts: store.data.accounts, recurring: store.data.recurring, today });
      if (!ck.ok) return setError(ck.message);
      if (ck.needsConfirmation && !confirmed) return setConfirmNeeded(ck.needsConfirmation.message);
    }
    // Phase 13A: this form has no end date field, so it keeps one set on the web (it used to be removed)
    const keepEnd = (r?: RecurringItem): RecurringInput => (r?.endDate ? { ...input, endDate: r.endDate } : input);
    const r = await sync.save((ctx) => (item ? updateRecurring(ctx, item.id, keepEnd(ctx.data.recurring.find((x) => x.id === item.id))) : createRecurring(ctx, input)));
    if (!r.ok) setError(r.errors.map((e) => e.message).join(' '));
    else {
      if (proposal) toast({ message: SCHEDULE_PROPOSAL_UI.saved(input.name) });
      router.back();
    }
  };
  const cancel = () => { if (proposal) toast({ message: SCHEDULE_PROPOSAL_UI.cancelled }); router.back(); };

  return (
    <Ground>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title={tr('Cancel', 'Cancelar')} color="textSecondary" onPress={cancel} testID="recurring-cancel" />
        <T variant="headline" accessibilityRole="header">{proposal ? SCHEDULE_PROPOSAL_UI.title : item ? tr(`Edit ${item.name}`, `Editar ${item.name}`) : kind === 'income' ? tr('Add income', 'Agregar ingreso') : isTransfer ? tr('Add transfer', 'Agregar transferencia') : tr('Add bill', 'Agregar factura')}</T>
        <View style={{ width: 52 }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 16, paddingBottom: 24 }}>
        {proposal && (
          <View testID="proposal-intro" style={{ gap: 6, backgroundColor: c.surfaceMuted, borderRadius: 12, padding: 12 }}>
            <T>{SCHEDULE_PROPOSAL_UI.intro}</T>
            {proposal.notes.map((x) => <T key={x} variant="footnote" color="textSecondary" testID="proposal-note">{x}</T>)}
          </View>
        )}
        {!item && kind !== 'income' && (
          <Segmented label={tr('Kind', 'Tipo')} value={kind} onChange={setKind} options={isTransfer ? [{ value: 'savings', label: tr('Savings', 'Ahorros') }, { value: 'transfer', label: tr('Transfer / card', 'Transferencia / tarjeta') }] : [{ value: 'bill', label: tr('Bill', 'Factura') }, { value: 'subscription', label: tr('Subscription', 'Suscripción') }]} />
        )}
        <Field label={tr('Name', 'Nombre')}><Input value={name} onChangeText={setName} placeholder={kind === 'income' ? tr('Paycheck', 'Sueldo') : isTransfer ? tr('Savings, Card payment', 'Ahorros, Pago de tarjeta') : tr('Rent, Phone', 'Renta, Teléfono')} accessibilityLabel={tr('Name', 'Nombre')} /></Field>
        {proposal && !nameRecognized(name, proposal) && <T variant="footnote" color="textSecondary" testID="proposal-renamed">{SCHEDULE_PROPOSAL_UI.renamed(proposal.payee)}</T>}
        <Field label={kind === 'income' ? tr('Paid into', 'Se deposita en') : tr('From account', 'Desde la cuenta')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{accounts.map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}</ScrollView>
        </Field>
        {isTransfer && (
          <Field label={tr('To account', 'A la cuenta')}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{accounts.filter((a) => a.id !== accountId).map((a) => <Chip key={a.id} label={a.name} on={a.id === toAccountId} onPress={() => setToAccountId(a.id)} />)}</ScrollView>
          </Field>
        )}
        {!isTransfer && (
          <Field label={tr('Category', 'Categoría')}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{data.categories.filter((x) => !x.archived && x.kind === (kind === 'income' ? 'income' : 'expense')).map((x) => <Chip key={x.id} label={x.name} on={x.id === categoryId} onPress={() => setCategoryId(x.id)} />)}</ScrollView>
          </Field>
        )}
        <Field label={tr('Amount', 'Monto')} hint={amountType === 'variable' ? tr('Uses your estimate until there is history, then the average of the last 3 payments.', 'Usa tu estimación hasta que haya historial; después, el promedio de los últimos 3 pagos.') : amountType === 'unknown' ? tr('Counts as $0 until you add an amount. Clarity never invents income.', 'Cuenta como $0 hasta que agregues un monto. Clarity nunca inventa ingresos.') : amountType === 'card_full_balance' ? tr('Pays whatever the card owes that day.', 'Paga lo que deba la tarjeta ese día.') : undefined}>
          <Segmented label={tr('Amount type', 'Tipo de monto')} value={amountType} onChange={setAmountType} options={[{ value: 'fixed', label: tr('Fixed', 'Fijo') }, { value: 'variable', label: tr('Varies', 'Variable') }, ...(kind === 'income' ? [{ value: 'unknown' as const, label: tr('Don\'t know', 'No lo sé') }] : []), ...(isTransfer && toCard ? [{ value: 'card_full_balance' as const, label: tr('Full balance', 'Saldo total') }] : [])]} />
          {(amountType === 'fixed' || amountType === 'variable') && <Input value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.,\-\u2212]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" />}
          {(amountType === 'fixed' || amountType === 'variable') && <AmountNote text={amount} currency={cur} />}
        </Field>
        <Field label={tr('How often', 'Frecuencia')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {([['once', tr('One time', 'Una vez')], ['weekly', tr('Weekly', 'Semanal')], ['biweekly', tr('Every 2 weeks', 'Cada 2 semanas')], ['twice', tr('Twice a month', 'Dos veces al mes')], ['monthly', tr('Monthly', 'Mensual')], ['quarterly', tr('Quarterly', 'Trimestral')], ['yearly', tr('Yearly', 'Anual')]] as [Freq, string][]).map(([v, l]) => <Chip key={v} label={l} on={freq === v} onPress={() => setFreq(v)} />)}
          </ScrollView>
        </Field>
        {freq === 'twice' ? (
          <>
            <Field label={kind === 'income' ? tr('First payday', 'Primer día de pago') : tr('First date', 'Primera fecha')}><DayChips value={d1} onChange={setD1} label={tr('First day of the month', 'Primer día del mes')} testID="twice-d1" /></Field>
            <Field label={kind === 'income' ? tr('Second payday', 'Segundo día de pago') : tr('Second date', 'Segunda fecha')}><DayChips value={d2} onChange={setD2} label={tr('Second day of the month', 'Segundo día del mes')} testID="twice-d2" /></Field>
          </>
        ) : (
          <Field label={freq === 'once' ? tr('Date', 'Fecha') : tr('Next date', 'Próxima fecha')}><DateField label={tr('Date', 'Fecha')} value={date} onChange={setDate} /></Field>
        )}
        {(freq === 'monthly' || freq === 'quarterly' || freq === 'yearly') && <Check label={tr('Always on the last day of the month', 'Siempre el último día del mes')} value={lastDay} onChange={setLastDay} />}
        {freq !== 'once' && (
          <Field label={tr('If it falls on a weekend', 'Si cae en fin de semana')}>
            <Segmented label={tr('Weekend rule', 'Regla de fin de semana')} value={weekendRule} onChange={setWeekendRule} options={[{ value: 'none', label: tr('Keep date', 'Mantener fecha') }, { value: 'before', label: tr('Friday before', 'Viernes anterior') }, { value: 'after', label: tr('Monday after', 'Lunes siguiente') }]} />
          </Field>
        )}
        {preview.length > 0 && <T variant="footnote" color="textSecondary" testID="schedule-preview">{kind === 'income' ? tr('Next paydays', 'Próximos días de pago') : tr('Next dates', 'Próximas fechas')}: {preview.map((x) => formatWeekdayDate(x)).join(' · ')}</T>}
        {confirmNeeded && (
          <View testID="proposal-confirm" style={{ gap: 8 }}>
            <T color="warning" accessibilityRole="alert">{confirmNeeded}</T>
            <Check label={SCHEDULE_PROPOSAL_UI.confirm} value={confirmed} onChange={setConfirmed} />
          </View>
        )}
        <FormChanges sync={sync} />
        {error && <T color="negative" accessibilityRole="alert" testID="recurring-error">{error}</T>}
      </ScrollView>
      <View style={{ padding: 16, paddingBottom: insets.bottom + 12 }}><Button title={tr('Save', 'Guardar')} onPress={() => void save()} testID="recurring-save" /></View>
    </Ground>
  );
}
