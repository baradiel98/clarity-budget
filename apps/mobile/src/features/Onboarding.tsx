import { useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { countedOutflows, engineInput, onboard, previewScheduleDates, type OnboardingInput } from '@clarity/data';
import { buildDashboard } from '@clarity/engine';
import { addDays, BALANCE_ENTRY_HINT, BALANCE_ENTRY_MORE, BALANCE_ENTRY_SHORT, formatShortDate, formatWeekdayDate, type DayOfMonth, parseBalanceEntry, monthNameLong, parseAmountInput, parseISO, TERMS, type Schedule } from '@clarity/shared';
import { useData, useRun, useSession } from '../state/session';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { DateField } from '../ui/DateField';
import { Field, Input } from '../ui/Field';
import { Keypad } from '../ui/Keypad';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { DayChips } from '../ui/DayChips';
import { T } from '../ui/Text';
import { fontSize, useTheme } from '../ui/theme';
import { Panel } from './Panel';
import { Check } from './Welcome';
import { AmountNote } from '../ui/AmountNote';

type Freq = 'weekly' | 'biweekly' | 'twice' | 'monthly' | 'none';

/** Phase 10M: twice a month on any two days (as the web), e.g. the 5th and 20th. */
export function scheduleFor(freq: Exclude<Freq, 'none'>, nextDate: string, d1: string, d2: string): Schedule {
  if (freq === 'weekly') return { freq: 'weekly', interval: 1, anchor: nextDate };
  if (freq === 'biweekly') return { freq: 'weekly', interval: 2, anchor: nextDate };
  if (freq === 'twice') return { freq: 'twice_monthly', day1: d1 === 'last' ? 'last' : (Number(d1) as DayOfMonth), day2: d2 === 'last' ? 'last' : (Number(d2) as DayOfMonth) };
  return { freq: 'monthly', interval: 1, day: parseISO(nextDate).d, anchor: nextDate };
}

/** Phase 10M: one paycheck in setup (several can be added: "My paycheck", "Partner's paycheck"…). */
type PayDraft = { key: number; name: string; freq: Exclude<Freq, 'none'>; nextPay: string; d1: string; d2: string; amount: string; varies: boolean };

export function RecoveryKeyView({ recoveryKey, onDone }: { recoveryKey: string; onDone: () => void }) {
  const { c } = useTheme();
  const [check, setCheck] = useState('');
  const last = recoveryKey.split('-').pop()!;
  return (
    <Panel step={1} footer={<Button title="I've saved it" disabled={check.trim().toUpperCase() !== last} onPress={onDone} />}>
      <T variant="title1" accessibilityRole="header">Save your recovery key</T>
      <T color="textSecondary">Shown only once. Keep it somewhere safe and separate from this phone, such as a password manager or printed at home.</T>
      <View style={{ backgroundColor: c.surfaceMuted, borderRadius: 14, padding: 16 }}>
        <T selectable style={{ fontFamily: 'Courier', fontSize: fontSize.lg, lineHeight: 26, textAlign: 'center', letterSpacing: 1 }}>{recoveryKey.replace(/-/g, ' - ')}</T>
      </View>
      <Button title="Save to password manager or notes" kind="secondary" small onPress={() => void Share.share({ message: `Clarity recovery key: ${recoveryKey}` })} />
      <T color="warning" variant="callout">If you lose both your passphrase and this recovery key, no one, including us, can recover your data.</T>
      <Field label={`To confirm, type the last group (${last.length} characters)`}>
        <Input value={check} onChangeText={setCheck} autoCapitalize="characters" autoCorrect={false} />
      </Field>
    </Panel>
  );
}

export function Onboarding() {
  const { c } = useTheme();
  const s = useSession();
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [step, setStep] = useState(0);
  const [balance, setBalance] = useState('');
  // Phase 4A.5.8: the keypad has no minus key, so an overdrawn balance is an explicit choice; the sign is never dropped
  const [overdrawn, setOverdrawn] = useState(false);
  const [balanceMore, setBalanceMore] = useState(false);
  const balanceCents = (() => { const p = parseBalanceEntry(`${overdrawn ? '-' : ''}${balance || '0'}`, cur); return p.ok ? p.cents : 0; })();
  const newPay = (key: number): PayDraft => ({ key, name: key === 1 ? 'Paycheck' : `Paycheck ${key}`, freq: 'biweekly', nextPay: addDays(s.today, 7), d1: '1', d2: '15', amount: '', varies: false });
  const [pays, setPays] = useState<PayDraft[]>(() => [newPay(1)]);
  const [skipPay, setSkipPay] = useState(false);
  const setPay = (key: number, patch: Partial<PayDraft>) => setPays((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const [billName, setBillName] = useState('Rent');
  const [billAmount, setBillAmount] = useState('');
  const [billDate, setBillDate] = useState(addDays(s.today, 10));
  const [billMonthly, setBillMonthly] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const done = data.settings.onboardingComplete;
  const dash = useMemo(() => (done ? buildDashboard(engineInput(data, s.today)) : null), [done, data, s.today]);

  if (s.pendingRecoveryKey) return <RecoveryKeyView recoveryKey={s.pendingRecoveryKey} onDone={s.clearPendingRecoveryKey} />;

  const finish = async (withBill: boolean) => {
    const billCents = parseAmountInput(billAmount, cur);
    if (withBill && (!billName.trim() || !billCents)) return setError('Enter the bill name and amount, or skip.');
    if (!skipPay && pays.length > 1 && pays.some((p) => !p.name.trim())) return setError('Give each paycheck a name.');
    if (!skipPay && pays.some((p) => p.freq === 'twice' && p.d1 === p.d2)) return setError('Choose two different paydays.');
    const input: OnboardingInput = {
      checkingBalanceCents: balanceCents,
      ...(skipPay ? {} : { pays: pays.map((p) => { const cents = parseAmountInput(p.amount, cur); return { name: pays.length > 1 ? p.name.trim() : 'Paycheck', schedule: scheduleFor(p.freq, p.nextPay, p.d1, p.d2), amountCents: p.varies || !cents ? null : cents }; }) }),
      ...(withBill && billCents ? { bill: { name: billName.trim(), amountCents: billCents, date: billDate, monthly: billMonthly } } : {}),
    };
    setBusy(true);
    const r = await run((ctx) => onboard(ctx, input));
    setBusy(false);
    if (!r.ok) setError(r.errors.map((e) => e.message).join(' '));
    else setStep(3);
  };

  if (step === 3 && dash) {
    const low = dash.lowestThroughMonthEnd;
    const counted = countedOutflows(dash);
    return (
      <Panel step={4} footer={<Button title="Go to my dashboard" onPress={s.finishIntro} />}>
        <T variant="overline" color="textSecondary">Your first overview</T>
        <T variant="display" accessibilityRole="header">Here's your {monthNameLong(parseISO(s.today).m)}.</T>
        <Card title="Projected month-end balance">
          <Money cents={dash.monthEnd.cents} currency={cur} variant="hero" />
        </Card>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <Card title={TERMS.lowestBalance} style={{ flex: 1 }}><Money cents={low.cents} currency={cur} variant="title2" color={low.cents < 0 ? 'negative' : 'text'} /><T variant="footnote" color="textTertiary">{formatShortDate(low.date)}</T></Card>
          <Card title="Safe to Spend" style={{ flex: 1 }}><Money cents={dash.safeToSpend.cents} currency={cur} variant="title2" color={dash.safeToSpend.cents < 0 ? 'negative' : 'text'} /></Card>
        </View>
        <T color="textSecondary">{low.explanation.summary}</T>
        {counted.items.length > 0 && (
          <View testID="overview-counted" style={{ gap: 4 }}>
            <T variant="footnote" color="textSecondary">Counted in Safe to Spend through {formatShortDate(counted.until)}</T>
            {counted.items.map((u) => (
              <View key={u.id} style={{ flexDirection: 'row', gap: 10 }}>
                <T variant="footnote" color="textTertiary" style={{ width: 52 }}>{formatShortDate(u.date)}</T>
                <T variant="callout" style={{ flex: 1 }}>{u.label}</T>
                <Money cents={u.cents} currency={cur} sign="always" variant="callout" />
              </View>
            ))}
            {counted.more > 0 && <T variant="footnote" color="textTertiary">and {counted.more} more</T>}
          </View>
        )}
      </Panel>
    );
  }

  if (step === 0) {
    return (
      <Panel step={1} footer={<Button title="Continue" onPress={() => setStep(1)} />}>
        <T variant="callout" color="textTertiary" testID="onb-today">Today, {formatWeekdayDate(s.today)}</T>
        <T variant="title1" accessibilityRole="header">How much is in your checking account today?</T>
        <T color="textSecondary">{BALANCE_ENTRY_SHORT} Balance by day starts from this amount. You can add savings, cash and cards later.</T>
        {/* Phase 4B.1: the full explanation on request (the text itself is unchanged) */}
        <Pressable testID="balance-more-toggle" accessibilityRole="button" accessibilityState={{ expanded: balanceMore }} onPress={() => setBalanceMore((v) => !v)} hitSlop={10} style={{ alignSelf: 'flex-start', paddingVertical: 4 }}>
          <T variant="callout" color="accent" style={{ fontFamily: 'Inter_500Medium' }}>{BALANCE_ENTRY_MORE}</T>
        </Pressable>
        {balanceMore && <T variant="footnote" color="textSecondary" testID="balance-more">{BALANCE_ENTRY_HINT}</T>}
        <Money cents={balanceCents} currency={cur} variant="hero" style={{ textAlign: 'center', marginVertical: 12 }} />
        <Check label="This account is overdrawn (the balance is negative)" value={overdrawn} onChange={setOverdrawn} />
        <Keypad value={balance} onChange={setBalance} />
      </Panel>
    );
  }

  if (step === 1) {
    return (
      <Panel step={2} footer={<><Button title="Continue" onPress={() => { setSkipPay(false); setStep(2); }} /><Button title="Skip" kind="ghost" onPress={() => { setSkipPay(true); setStep(2); }} /></>}>
        <T variant="title1" accessibilityRole="header">When do you get paid?</T>
        <T color="textSecondary">Add each paycheck that goes into this account. If you share it with a partner, add theirs too.</T>
        {pays.map((p, i) => (
          <View key={p.key} testID={`pay-${i}`} style={{ gap: 12, paddingTop: i > 0 ? 14 : 0, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: c.border }}>
            {pays.length > 1 && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <View style={{ flex: 1 }}><Field label="Name" hint={i > 0 ? 'For example “Partner’s paycheck” or “Second job”.' : undefined}><Input value={p.name} onChangeText={(t) => setPay(p.key, { name: t })} accessibilityLabel={`Name of paycheck ${i + 1}`} /></Field></View>
                <Button small kind="ghost" title="Remove" onPress={() => setPays((ps) => ps.filter((x) => x.key !== p.key))} style={{ minHeight: 44 }} />
              </View>
            )}
            <Segmented label="Pay frequency" value={p.freq} onChange={(f) => setPay(p.key, { freq: f })} options={[{ value: 'weekly', label: 'Weekly' }, { value: 'biweekly', label: '2 weeks' }, { value: 'twice', label: '2× month' }, { value: 'monthly', label: 'Monthly' }]} />
            {p.freq === 'twice' ? (
              <>
                <Field label="First payday"><DayChips value={p.d1} onChange={(d) => setPay(p.key, { d1: d })} label="First payday of the month" /></Field>
                <Field label="Second payday"><DayChips value={p.d2} onChange={(d) => setPay(p.key, { d2: d })} label="Second payday of the month" /></Field>
              </>
            ) : (
              <Field label="Next payday"><DateField label="Next payday" value={p.nextPay} minimum={s.today} onChange={(d) => setPay(p.key, { nextPay: d })} /></Field>
            )}
            {!p.varies && (
              <Field label="Usual paycheck amount (optional)" hint="After taxes: what actually arrives in your account.">
                <Input value={p.amount} onChangeText={(t) => setPay(p.key, { amount: t.replace(/[^\d.,]/g, '') })} keyboardType="decimal-pad" placeholder="0.00" accessibilityLabel={`Amount of paycheck ${i + 1}`} />
                <AmountNote text={p.amount} currency={cur} />
              </Field>
            )}
            <Check label="It varies" hint="It will show as “amount unknown” and won't be counted until you add an amount." value={p.varies} onChange={(v) => setPay(p.key, { varies: v })} />
            <T variant="footnote" color="textTertiary" testID={`pay-preview-${i}`}>Next paydays: {previewScheduleDates(scheduleFor(p.freq, p.nextPay, p.d1, p.d2), 'none', s.today, 3).map((d) => formatWeekdayDate(d)).join(' · ')}</T>
          </View>
        ))}
        <Button kind="secondary" title="Add another paycheck" testID="add-another-paycheck" onPress={() => setPays((ps) => [...ps, newPay(Math.max(...ps.map((x) => x.key)) + 1)])} style={{ alignSelf: 'flex-start', minHeight: 44 }} />
      </Panel>
    );
  }

  return (
    <Panel step={3} footer={<><Button title={busy ? 'Saving…' : 'See my overview'} busy={busy} onPress={() => void finish(true)} /><Button title="Skip" kind="ghost" onPress={() => void finish(false)} /></>}>
      <T variant="title1" accessibilityRole="header">Any big bill coming up?</T>
      <T color="textSecondary">Optional. Rent, a loan or a card payment is a good start.</T>
      <Field label="Name"><Input value={billName} onChangeText={setBillName} /></Field>
      <Field label="Amount"><Input value={billAmount} onChangeText={(t) => setBillAmount(t.replace(/[^\d.,]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" /><AmountNote text={billAmount} currency={cur} /></Field>
      <Field label="Due date"><DateField label="Due date" value={billDate} onChange={setBillDate} /></Field>
      <Check label="Repeats every month" value={billMonthly} onChange={setBillMonthly} />
      {error && <T color="negative" accessibilityRole="alert">{error}</T>}
    </Panel>
  );
}
