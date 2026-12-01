import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createRecurring, previewScheduleDates, updateRecurring, type RecurringInput } from '@clarity/data';
import { nextScheduleDate } from '@clarity/engine';
import { addDays, centsToDecimalString, formatWeekdayDate, parseAmountInput, parseISO, type DayOfMonth, type RecurringAmount, type RecurringItem, type RecurringKind, type Schedule, type WeekendRule } from '@clarity/shared';
import { Check } from '../src/features/Welcome';
import { checkScheduleProposal, nameRecognized, SCHEDULE_PROPOSAL_UI, type ScheduleProposal } from '@clarity/insights';
import { DayChips } from '../src/ui/DayChips';
import { useData, useRun, useSession, useStore } from '../src/state/session';
import { useToast } from '../src/ui/Toast';
import { Button, LinkButton } from '../src/ui/Button';
import { DateField } from '../src/ui/DateField';
import { Field, Input } from '../src/ui/Field';
import { Segmented } from '../src/ui/Segmented';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { Chip } from './add';
import { AmountNote } from '../src/ui/AmountNote';

/** In-memory hand-off to this screen (never a route param). Phase 8D: taken once, so a proposal can't be reused. */
let pending: { item?: RecurringItem; kind: RecurringKind; proposal?: ScheduleProposal } = { kind: 'bill' };
export const setRecurringEdit = (p: { item?: RecurringItem; kind: RecurringKind; proposal?: ScheduleProposal }) => (pending = p);
const takeRecurringEdit = () => { const p = pending; pending = { kind: 'bill' }; return p; };

type Freq = 'once' | 'weekly' | 'biweekly' | 'twice' | 'monthly' | 'quarterly' | 'yearly';

export default function RecurringForm() {
  const [{ item, kind: initialKind, proposal }] = useState(takeRecurringEdit);
  const data = useData();
  const { store } = useStore();
  const toast = useToast();
  const { today } = useSession();
  const run = useRun();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const cur = proposal?.currency ?? data.settings.baseCurrency;
  const s = item?.schedule;
  const initFreq: Freq = proposal ? proposal.freq : !s ? 'monthly' : s.freq === 'once' ? 'once' : s.freq === 'weekly' ? (s.interval === 2 ? 'biweekly' : 'weekly') : s.freq === 'twice_monthly' ? 'twice' : s.freq === 'monthly' ? (s.interval === 3 ? 'quarterly' : s.interval === 12 ? 'yearly' : 'monthly') : 'weekly';
  const [kind, setKind] = useState<RecurringKind>(item?.kind ?? proposal?.kind ?? initialKind);
  const [name, setName] = useState(item?.name ?? proposal?.name ?? '');
  const [accountId, setAccountId] = useState(item?.accountId ?? (proposal ? proposal.accountId ?? '' : data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable)?.id ?? ''));
  const [toAccountId, setToAccountId] = useState(item?.toAccountId ?? '');
  const [categoryId, setCategoryId] = useState<string | null>(item?.categoryId ?? (proposal ? proposal.categoryId : initialKind === 'income' ? 'cat_paycheck' : null));
  const [amountType, setAmountType] = useState<RecurringAmount['type']>(item?.amount.type ?? proposal?.amount.type ?? 'fixed');
  const [amount, setAmount] = useState(item && 'cents' in item.amount ? centsToDecimalString(item.amount.cents) : proposal ? centsToDecimalString(proposal.amount.cents) : '');
  const [freq, setFreq] = useState<Freq>(initFreq);
  const [date, setDate] = useState(proposal?.nextDate ?? (s && nextScheduleDate(s, today)) ?? addDays(today, 7));
  // Phase 10M: any two days for twice a month (as the web), not only 1st & 15th or 15th & last day
  const [d1, setD1] = useState<string>(s?.freq === 'twice_monthly' ? String(s.day1) : '1');
  const [d2, setD2] = useState<string>(s?.freq === 'twice_monthly' ? String(s.day2) : '15');
  const [lastDay, setLastDay] = useState(proposal?.lastDay ?? (s?.freq === 'monthly' && s.day === 'last'));
  const [confirmNeeded, setConfirmNeeded] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [weekendRule, setWeekendRule] = useState<WeekendRule>(item?.weekendRule ?? 'none');
  const [error, setError] = useState<string | null>(null);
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
    if ((amountType === 'fixed' || amountType === 'variable') && !cents) return setError('Enter an amount.');
    if (freq === 'twice' && d1 === d2) return setError('Choose two different days.');
    const schedule: Schedule = draftSchedule();
    const amt: RecurringAmount = amountType === 'fixed' || amountType === 'variable' ? { type: amountType, cents: cents! } : { type: amountType };
    const input: RecurringInput = { name: name.trim() || (kind === 'income' ? 'Income' : 'Bill'), kind, accountId, ...(isTransfer && toAccountId ? { toAccountId } : {}), categoryId: isTransfer ? null : categoryId, schedule, amount: amt, weekendRule };
    if (proposal) {
      // Phase 8D: checked against the records as they are now; an equivalent item stops it, a similar one needs a tick
      const ck = checkScheduleProposal(proposal, { name: input.name, kind, accountId }, { transactions: store.data.transactions, accounts: store.data.accounts, recurring: store.data.recurring, today });
      if (!ck.ok) return setError(ck.message);
      if (ck.needsConfirmation && !confirmed) return setConfirmNeeded(ck.needsConfirmation.message);
    }
    const r = await run((ctx) => (item ? updateRecurring(ctx, item.id, input) : createRecurring(ctx, input)));
    if (!r.ok) setError(r.errors.map((e) => e.message).join(' '));
    else {
      if (proposal) toast({ message: SCHEDULE_PROPOSAL_UI.saved(input.name) });
      router.back();
    }
  };
  const cancel = () => { if (proposal) toast({ message: SCHEDULE_PROPOSAL_UI.cancelled }); router.back(); };

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title="Cancel" color="textSecondary" onPress={cancel} testID="recurring-cancel" />
        <T variant="headline" accessibilityRole="header">{proposal ? SCHEDULE_PROPOSAL_UI.title : item ? `Edit ${item.name}` : kind === 'income' ? 'Add income' : isTransfer ? 'Add transfer' : 'Add bill'}</T>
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
          <Segmented label="Kind" value={kind} onChange={setKind} options={isTransfer ? [{ value: 'savings', label: 'Savings' }, { value: 'transfer', label: 'Transfer / card' }] : [{ value: 'bill', label: 'Bill' }, { value: 'subscription', label: 'Subscription' }]} />
        )}
        <Field label="Name"><Input value={name} onChangeText={setName} placeholder={kind === 'income' ? 'Paycheck' : isTransfer ? 'Savings, Card payment' : 'Rent, Phone'} accessibilityLabel="Name" /></Field>
        {proposal && !nameRecognized(name, proposal) && <T variant="footnote" color="textSecondary" testID="proposal-renamed">{SCHEDULE_PROPOSAL_UI.renamed(proposal.payee)}</T>}
        <Field label={kind === 'income' ? 'Paid into' : 'From account'}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{accounts.map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}</ScrollView>
        </Field>
        {isTransfer && (
          <Field label="To account">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{accounts.filter((a) => a.id !== accountId).map((a) => <Chip key={a.id} label={a.name} on={a.id === toAccountId} onPress={() => setToAccountId(a.id)} />)}</ScrollView>
          </Field>
        )}
        {!isTransfer && (
          <Field label="Category">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{data.categories.filter((x) => !x.archived && x.kind === (kind === 'income' ? 'income' : 'expense')).map((x) => <Chip key={x.id} label={x.name} on={x.id === categoryId} onPress={() => setCategoryId(x.id)} />)}</ScrollView>
          </Field>
        )}
        <Field label="Amount" hint={amountType === 'variable' ? 'Uses your estimate until there is history, then the average of the last 3 payments.' : amountType === 'unknown' ? 'Counts as $0 until you add an amount. Clarity never invents income.' : amountType === 'card_full_balance' ? 'Pays whatever the card owes that day.' : undefined}>
          <Segmented label="Amount type" value={amountType} onChange={setAmountType} options={[{ value: 'fixed', label: 'Fixed' }, { value: 'variable', label: 'Varies' }, ...(kind === 'income' ? [{ value: 'unknown' as const, label: "Don't know" }] : []), ...(isTransfer && toCard ? [{ value: 'card_full_balance' as const, label: 'Full balance' }] : [])]} />
          {(amountType === 'fixed' || amountType === 'variable') && <Input value={amount} onChangeText={(t) => setAmount(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" />}
          {(amountType === 'fixed' || amountType === 'variable') && <AmountNote text={amount} currency={cur} />}
        </Field>
        <Field label="How often">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {([['once', 'One time'], ['weekly', 'Weekly'], ['biweekly', 'Every 2 weeks'], ['twice', 'Twice a month'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['yearly', 'Yearly']] as [Freq, string][]).map(([v, l]) => <Chip key={v} label={l} on={freq === v} onPress={() => setFreq(v)} />)}
          </ScrollView>
        </Field>
        {freq === 'twice' ? (
          <>
            <Field label={kind === 'income' ? 'First payday' : 'First date'}><DayChips value={d1} onChange={setD1} label="First day of the month" testID="twice-d1" /></Field>
            <Field label={kind === 'income' ? 'Second payday' : 'Second date'}><DayChips value={d2} onChange={setD2} label="Second day of the month" testID="twice-d2" /></Field>
          </>
        ) : (
          <Field label={freq === 'once' ? 'Date' : 'Next date'}><DateField label="Date" value={date} onChange={setDate} /></Field>
        )}
        {(freq === 'monthly' || freq === 'quarterly' || freq === 'yearly') && <Check label="Always on the last day of the month" value={lastDay} onChange={setLastDay} />}
        {freq !== 'once' && (
          <Field label="If it falls on a weekend">
            <Segmented label="Weekend rule" value={weekendRule} onChange={setWeekendRule} options={[{ value: 'none', label: 'Keep date' }, { value: 'before', label: 'Friday before' }, { value: 'after', label: 'Monday after' }]} />
          </Field>
        )}
        {preview.length > 0 && <T variant="footnote" color="textSecondary" testID="schedule-preview">{kind === 'income' ? 'Next paydays' : 'Next dates'}: {preview.map((x) => formatWeekdayDate(x)).join(' · ')}</T>}
        {confirmNeeded && (
          <View testID="proposal-confirm" style={{ gap: 8 }}>
            <T color="warning" accessibilityRole="alert">{confirmNeeded}</T>
            <Check label={SCHEDULE_PROPOSAL_UI.confirm} value={confirmed} onChange={setConfirmed} />
          </View>
        )}
        {error && <T color="negative" accessibilityRole="alert" testID="recurring-error">{error}</T>}
      </ScrollView>
      <View style={{ padding: 16, paddingBottom: insets.bottom + 12 }}><Button title="Save" onPress={() => void save()} testID="recurring-save" /></View>
    </View>
  );
}
