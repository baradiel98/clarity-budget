import { Plus, TriangleAlert, X } from 'lucide-react-native';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Platform, Pressable, useWindowDimensions, View } from 'react-native';
import { countedOutflows, engineInput, onboard, previewScheduleDates, type OnboardingInput } from '@clarity/data';
import { buildDashboard } from '@clarity/engine';
import { addDays, BALANCE_ENTRY_HINT, BALANCE_ENTRY_MORE, BALANCE_ENTRY_SHORT, formatCents, formatShortDate, formatWeekdayDate, getLocale, monthNameLong, parseAmountInput, parseBalanceEntry, parseISO, TERMS, tr, weekdayLong, type CurrencyCode, type DayOfMonth, type ISODate, type Schedule, WHY_OFF } from '@clarity/shared';
import { shareKey } from '../platform/shareKey';
import { useData, useRun, useSession } from '../state/session';
import { AmountNote } from '../ui/AmountNote';
import { DateField, DayPicker } from '../ui/DateField';
import { DayChips } from '../ui/DayChips';
import { Input } from '../ui/Field';
import { Keypad } from '../ui/Keypad';
import { Money } from '../ui/Money';
import { Orb } from '../ui/Orb';
import { T } from '../ui/Text';
import { FONT, useTheme } from '../ui/theme';
import { Unfold } from '../ui/Unfold';
import { Body, Earth, EntryPage, FieldRow, fitAmount, Go, Horizon, Pane, PaneInput, Row, SunChip, SwitchRow, useEntry, useLargeText, useShort, useSide, Words } from './EntryStep';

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
  const last = recoveryKey.split('-').pop()!;
  const [check, setCheck] = useState('');
  const ok = check.trim().toUpperCase() === last;
  return (
    <EntryPage step={2} title={tr('Save your recovery key', 'Guarda tu clave de recuperación')} sub={tr('Shown only once. Keep it somewhere safe and separate from this phone, such as a password manager or printed at home.', 'Se muestra solo una vez. Guárdala en un lugar seguro y separado de este teléfono, como un gestor de contraseñas o impresa en casa.')}
      foot={<Go title={tr('I\'ve saved it', 'Ya la guardé')} disabled={!ok} onPress={onDone} />}>
      <Body>
        <KeyPane recoveryKey={recoveryKey} />
        <Warn>{tr('If you lose both your passphrase and this recovery key, no one, including us, can recover your data.', 'Si pierdes tu frase de contraseña y esta clave de recuperación, nadie, ni nosotros, puede recuperar tus datos.')}</Warn>
        <CodeBoxes label={tr(`To confirm, type the last group (${last.length} characters)`, `Para confirmar, escribe el último grupo (${last.length} caracteres)`)} length={last.length} value={check} onChange={setCheck} error={!ok && check.trim().length >= last.length ? WHY_OFF.lastGroup() : null} />
      </Body>
      <Horizon height={116} from="bottom"><Orb size={184} style={{ marginBottom: -80 }} /></Horizon>
    </EntryPage>
  );
}

/** Four groups fit on a line, whichever letters they are, also with the phone's text set large: a key broken elsewhere is copied wrong. */
export function keySize(groups: readonly string[], room: number, most: number, scale: number) {
  const wide = (s: string) => [...s].reduce((n, ch) => n + (/[MW]/.test(ch) ? 1.02 : /[A-Z]/.test(ch) ? 0.77 : ch === '-' ? 0.48 : 0.69), 0);
  const line = [groups.slice(0, 4), groups.slice(4)].map((g) => `${g.join('-')}-`).reduce((a, b) => (wide(a) > wide(b) ? a : b));
  return Math.floor(Math.min(most, (room / scale - line.length * 0.6) / wide(line)) * 10) / 10;
}

function KeyPane({ recoveryKey }: { recoveryKey: string }) {
  const e = useEntry(), { width, fontScale } = useWindowDimensions(), side = useSide(), groups = recoveryKey.split('-');
  const size = keySize(groups, width - 2 * side - 38, Math.min(21, width * 0.05), Math.min(1.15, Math.max(1, fontScale)));
  return (
    <Pane style={{ paddingVertical: 18, gap: 16 }}>
      {/* one text, dashes included, so that it is copied and read whole; the dashes are quiet */}
      <T selectable testID="recovery-key" maxFontSizeMultiplier={1.15} style={{ textAlign: 'center', fontSize: size, lineHeight: size * 1.8, letterSpacing: 0.6, fontFamily: FONT.bold }}>
        {groups.map((g, i) => <Fragment key={i}>{g}{i < groups.length - 1 && <T maxFontSizeMultiplier={1.15} style={{ fontSize: size, lineHeight: size * 1.8, opacity: 0.45 }}>{i === 3 ? '-\n' : '-'}</T>}</Fragment>)}
      </T>
      <Pressable accessibilityRole="button" onPress={() => void shareKey(recoveryKey)}
        style={({ pressed }) => ({ minHeight: 44, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: e.well, opacity: pressed ? 0.7 : 1 })}>
        <T style={{ fontSize: 16, lineHeight: 21, textAlign: 'center', fontFamily: FONT.semibold }}>{tr('Save to password manager or notes', 'Guardar en el gestor de contraseñas o en notas')}</T>
      </Pressable>
    </Pane>
  );
}

function Warn({ children }: { children: string }) {
  const { scheme } = useTheme();
  return <View style={{ flexDirection: 'row', gap: 12, paddingHorizontal: 4 }}><TriangleAlert size={22} color={scheme === 'dark' ? '#FFC98A' : '#A24A00'} style={{ marginTop: 1 }} /><T style={{ flex: 1, fontSize: 16, lineHeight: 23 }}>{children}</T></View>;
}

/** The last group, a box for each character. One ordinary field lies over them, so pasting, deleting and screen readers work as always. */
function CodeBoxes({ label, length, value, onChange, error }: { label: string; length: number; value: string; onChange: (v: string) => void; error: string | null }) {
  const { c } = useTheme();
  const e = useEntry();
  const [on, setOn] = useState(false);
  const typed = [...value.toUpperCase()], at = Math.min(typed.length, length - 1);
  return (
    <View style={{ gap: 6 }}>
      <T style={{ fontSize: 16, lineHeight: 22, paddingHorizontal: 4 }}>{label}</T>
      <View>
        <View style={{ flexDirection: 'row', gap: 10 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {Array.from({ length }, (_, i) => (
            <View key={i} style={{ flex: 1, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: e.pane, borderWidth: on && i === at ? 2 : 1, borderColor: on && i === at ? c.accent : e.paneLine }}>
              <T maxFontSizeMultiplier={1.2} style={{ fontSize: 24, lineHeight: 30, fontFamily: FONT.bold }}>{typed[i] ?? ''}</T>
            </View>
          ))}
        </View>
        <Input value={value} onChangeText={(t) => onChange(t.trim().slice(0, length))} autoCapitalize="characters" autoCorrect={false} autoComplete="off" spellCheck={false} accessibilityLabel={label} caretHidden selectionColor="transparent"
          onFocus={() => setOn(true)} onBlur={() => setOn(false)} style={{ position: 'absolute', inset: 0, minHeight: 56, borderWidth: 0, backgroundColor: 'transparent', color: 'transparent', ...(Platform.OS === 'web' ? { outlineStyle: 'none' as never } : {}) }} />
      </View>
      {error && <T accessibilityRole="alert" style={{ fontSize: 15, lineHeight: 21, paddingHorizontal: 4, fontFamily: FONT.semibold }}>{error}</T>}
    </View>
  );
}

export function Onboarding() {
  const pad = useSide(), ink = useTheme().scheme === 'dark' ? '#FFFFFF' : '#101A3D';
  const s = useSession(), short = useShort();
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [step, setStep] = useState(0);
  const [balance, setBalance] = useState('');
  // Phase 4A.5.8: the keypad has no minus key, so an overdrawn balance is an explicit choice; the sign is never dropped
  const [overdrawn, setOverdrawn] = useState(false);
  const [balanceMore, setBalanceMore] = useState(false);
  const balanceCents = (() => { const p = parseBalanceEntry(`${overdrawn ? '-' : ''}${balance || '0'}`, cur); return p.ok ? p.cents : 0; })();
  const newPay = (key: number): PayDraft => ({ key, name: key === 1 ? tr('Paycheck', 'Sueldo') : tr(`Paycheck ${key}`, `Sueldo ${key}`), freq: 'biweekly', nextPay: addDays(s.today, 7), d1: '1', d2: '15', amount: '', varies: false });
  const [pays, setPays] = useState<PayDraft[]>(() => [newPay(1)]);
  const [skipPay, setSkipPay] = useState(false);
  const setPay = (key: number, patch: Partial<PayDraft>) => setPays((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  const [billName, setBillName] = useState(tr('Rent', 'Renta'));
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
    if (withBill && (!billName.trim() || !billCents)) return setError(tr('Enter the bill name and amount, or skip.', 'Escribe el nombre y el monto de la factura, u omite este paso.'));
    if (withBill && billDate < s.today) return setError(tr('Choose a date today or later.', 'Elige una fecha de hoy o posterior.')); // Phase 63
    if (!skipPay && pays.length > 1 && pays.some((p) => !p.name.trim())) return setError(tr('Give each paycheck a name.', 'Ponle nombre a cada sueldo.'));
    if (!skipPay && pays.some((p) => p.freq === 'twice' && p.d1 === p.d2)) return setError(tr('Choose two different paydays.', 'Elige dos días de pago distintos.'));
    const input: OnboardingInput = {
      checkingBalanceCents: balanceCents,
      ...(skipPay ? {} : { pays: pays.map((p) => { const cents = parseAmountInput(p.amount, cur); return { name: pays.length > 1 ? p.name.trim() : tr('Paycheck', 'Sueldo'), schedule: scheduleFor(p.freq, p.nextPay, p.d1, p.d2), amountCents: p.varies || !cents ? null : cents }; }) }),
      ...(withBill && billCents ? { bill: { name: billName.trim(), amountCents: billCents, date: billDate, monthly: billMonthly } } : {}),
    };
    setBusy(true);
    const r = await run((ctx) => onboard(ctx, input));
    setBusy(false);
    if (!r.ok) setError(r.errors.map((e) => e.message).join(' '));
    else setStep(3);
  };

  if (step === 3 && dash) return <Overview dash={dash} currency={cur} today={s.today} onDone={s.finishIntro} />;

  if (step === 0) {
    // on a short phone the question, the sun and the keypad come first, and what the amount is for is under them
    const later = tr('Balance by day starts from this amount. You can add savings, cash and cards later.', 'El saldo por día parte de este monto. Puedes agregar ahorros, efectivo y tarjetas después.');
    return (
      <EntryPage step={3} long title={tr('How much is in your checking account today?', '¿Cuánto hay hoy en tu cuenta de cheques?')} sub={short ? BALANCE_ENTRY_SHORT : later}
        grounded foot={<Go title={tr('Continue', 'Continuar')} onPress={() => setStep(1)} />}>
        <BalanceSun cents={balanceCents} currency={cur} today={s.today} />
        <Earth gap={2}>
          <SwitchRow first label={tr('This account is overdrawn (the balance is negative)', 'Esta cuenta está sobregirada (el saldo es negativo)')} value={overdrawn} onChange={setOverdrawn} />
          <Keypad value={balance} onChange={setBalance} keyHeight={short ? 44 : 46} />
          {short && <T color="textSecondary" style={{ fontSize: 15, lineHeight: 21 }}>{later}</T>}
          {/* Phase 4B.1: the full explanation on request (the text itself is unchanged) */}
          <Pressable testID="balance-more-toggle" accessibilityRole="button" accessibilityState={{ expanded: balanceMore }} onPress={() => setBalanceMore((v) => !v)} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center' }}>
            <T style={{ fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }}>{BALANCE_ENTRY_MORE}</T>
          </Pressable>
          <Unfold open={balanceMore}><T color="textSecondary" testID="balance-more" style={{ fontSize: 16, lineHeight: 23 }}>{BALANCE_ENTRY_HINT}</T></Unfold>
        </Earth>
      </EntryPage>
    );
  }

  if (step === 1) {
    const many = pays.length > 1;
    return (
      <EntryPage step={4} onBack={() => setStep(0)} onSkip={() => { setSkipPay(true); setStep(2); }} title={tr('When do you get paid?', '¿Cuándo te pagan?')} sub={tr('Add each paycheck that goes into this account. If you share it with a partner, add theirs too.', 'Agrega cada sueldo que entra a esta cuenta. Si la compartes con tu pareja, agrega también el suyo.')}
        grounded foot={<Go title={tr('Continue', 'Continuar')} onPress={() => { setSkipPay(false); setStep(2); }} />}>
        {many ? (
          <View style={{ paddingVertical: 18, paddingHorizontal: pad, gap: 14, flexGrow: 1, zIndex: 2 }}>
            {pays.map((p, i) => <PayCard key={p.key} p={p} index={i} today={s.today} currency={cur} onChange={(patch) => setPay(p.key, patch)} onRemove={() => setPays((ps) => ps.filter((x) => x.key !== p.key))} />)}
          </View>
        ) : <OnePay p={pays[0]!} today={s.today} onChange={(patch) => setPay(pays[0]!.key, patch)} />}
        <Earth>
          {!many && <Pane><PayAmount p={pays[0]!} index={0} first currency={cur} onChange={(patch) => setPay(pays[0]!.key, patch)} /></Pane>}
          <Pressable accessibilityRole="button" testID="add-another-paycheck" onPress={() => setPays((ps) => [...ps, newPay(Math.max(...ps.map((x) => x.key)) + 1)])} style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Plus size={18} color={ink} /><T style={{ fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }}>{tr('Add another paycheck', 'Agregar otro sueldo')}</T>
          </Pressable>
        </Earth>
      </EntryPage>
    );
  }

  return (
    <EntryPage step={5} busy={busy} error={error} onBack={() => { setError(null); setStep(1); }} onSkip={() => void finish(false)} title={tr('Any big bill coming up?', '¿Viene alguna factura grande?')} sub={tr('Optional. Rent, a loan or a card payment is a good start.', 'Opcional. La renta, un préstamo o un pago de tarjeta es un buen comienzo.')}
      grounded foot={<Go title={busy ? tr('Saving…', 'Guardando…') : tr('See my overview', 'Ver mi resumen')} busy={busy} onPress={() => void finish(true)} />}>
      <DaySun label={tr('Due date', 'Fecha de vencimiento')} value={billDate} minimum={s.today} onChange={setBillDate} />
      <Earth>
        <Pane>
          <FieldRow first label={tr('Name', 'Nombre')}><PaneInput value={billName} onChangeText={(v) => { setBillName(v); setError(null); }} accessibilityLabel={tr('Name', 'Nombre')} style={{ textAlign: 'right' }} /></FieldRow>
          <FieldRow label={tr('Amount', 'Monto')} note={<AmountNote text={billAmount} currency={cur} />}><AmountField value={billAmount} onChange={(v) => { setBillAmount(v); setError(null); }} label={tr('Amount', 'Monto')} /></FieldRow>
          <SwitchRow label={tr('Repeats every month', 'Se repite cada mes')} value={billMonthly} onChange={setBillMonthly} />
        </Pane>
      </Earth>
    </EntryPage>
  );
}

const useBigSun = () => { const { width, height } = useWindowDimensions(); return Math.min(width - 20, 420, height * 0.46); };
const label17 = { fontSize: 17, lineHeight: 23, textAlign: 'center' } as const;
const amountStyle = (size: number) => ({ fontSize: size, lineHeight: Math.round(size * 1.16), letterSpacing: size * -0.045, fontFamily: FONT.bold, textAlign: 'center' }) as const;

/** The balance on the rising sun; the keypad is on the ground under it. */
function BalanceSun({ cents, currency, today }: { cents: number; currency: CurrencyCode; today: ISODate }) {
  // the Spanish label takes two lines
  const es = getLocale() === 'es', short = useShort(), { width, fontScale } = useWindowDimensions(), size = Math.min(width - 20, 420);
  const larger = fontScale > 1 ? 40 : 0; // the words grow a little with the phone's text, and take one more line
  return (
    <Horizon height={(short ? (es ? 152 : 136) : es ? 216 : 194) + larger} from="top">
      <Orb size={size} style={{ marginTop: 10, marginBottom: -size }} inside={{ justifyContent: 'flex-start', paddingTop: short ? 26 : 30 }}>
        <T maxFontSizeMultiplier={1.1} style={{ ...label17, fontFamily: FONT.semibold, maxWidth: size * 0.6 }}>{tr('Current checking balance', 'Saldo actual de la cuenta de cheques')}</T>
        <Money cents={cents} currency={currency} maxFontSizeMultiplier={1} numberOfLines={1} style={amountStyle(fitAmount(formatCents(cents, currency), size * 0.78, short ? (es ? 42 : 48) : 56))} />
        {!short && <T maxFontSizeMultiplier={1.1} style={{ fontSize: 15, lineHeight: 20, textAlign: 'center', maxWidth: 236 }}>{BALANCE_ENTRY_SHORT}</T>}
        <T testID="onb-today" maxFontSizeMultiplier={1.1} style={{ fontSize: 14, lineHeight: 20, opacity: 0.85 }}>{tr(`Today, ${formatWeekdayDate(today)}`, `Hoy, ${formatWeekdayDate(today)}`)}</T>
      </Orb>
    </Horizon>
  );
}

const DayWords = ({ label, date }: { label: string; date: ISODate | undefined }) => (
  <>
    <T maxFontSizeMultiplier={1.15} style={{ ...label17, fontFamily: FONT.semibold }}>{label}</T>
    <T maxFontSizeMultiplier={1} style={{ fontSize: 88, lineHeight: 94, letterSpacing: -4.4, fontFamily: FONT.bold }}>{date ? parseISO(date).d : '–'}</T>
    <T maxFontSizeMultiplier={1.15} style={{ ...label17, fontFamily: FONT.medium }}>{date ? `${weekdayLong(date)}, ${monthNameLong(parseISO(date).m)}` : ''}</T>
  </>
);

/** A day as the sun shows it. A tap on it opens the phone's own picker: on iPhone the calendar takes the sun's place until Done. `fixed`: a day that follows from another answer. */
function DaySun({ label, value, minimum, onChange, fixed, later }: { label: string; value: ISODate | undefined; minimum?: ISODate; onChange?: (d: ISODate) => void; fixed?: boolean; later?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { scheme } = useTheme(), { width } = useWindowDimensions(), size = later ? 252 : 280;
  const calendar = open && Platform.OS === 'ios', picker = open && value && onChange && <DayPicker value={value} onChange={onChange} minimum={minimum} onClose={() => setOpen(false)} />;
  return (
    <Horizon height={later ? 324 : 316}>
      {calendar ? (
        <View testID="day-calendar" style={{ alignSelf: 'stretch', marginHorizontal: Math.max(14, (width - 460) / 2), marginVertical: 12, padding: 10, borderRadius: 28, backgroundColor: scheme === 'dark' ? '#16224F' : '#FFFFFF' }}>
          {picker}
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><T style={{ ...label17, fontFamily: FONT.semibold }}>{tr('Done', 'Listo')}</T></Pressable>
        </View>
      ) : (
        <>
          <Orb size={size} style={later ? { marginBottom: 46 } : {}} inside={{ paddingHorizontal: 0 }}>
            {fixed || !value ? <DayWords label={label} date={value} /> : (
              <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${formatWeekdayDate(value)}`} accessibilityHint={tr('Change date', 'Cambiar fecha')} testID="day-sun" onPress={() => setOpen(true)} style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}>
                <DayWords label={label} date={value} />
                <Pill>{tr('Change date', 'Cambiar fecha')}</Pill>
              </Pressable>
            )}
          </Orb>
          {later}
          {picker}
        </>
      )}
    </Horizon>
  );
}

function Pill({ children }: { children: string }) {
  const { scheme } = useTheme();
  return <View style={{ marginTop: 10, minHeight: 36, paddingHorizontal: 16, borderRadius: 18, justifyContent: 'center', backgroundColor: scheme === 'dark' ? 'rgba(255, 255, 255, 0.45)' : 'rgba(255, 255, 255, 0.56)' }}><T maxFontSizeMultiplier={1.15} style={{ fontSize: 16, lineHeight: 21, fontFamily: FONT.semibold }}>{children}</T></View>;
}

const FREQS = (): { value: PayDraft['freq']; label: string }[] => [{ value: 'weekly', label: tr('Weekly', 'Semanal') }, { value: 'biweekly', label: tr('Every 2 weeks', 'Cada 2 semanas') }, { value: 'twice', label: tr('Twice a month', 'Dos veces al mes') }, { value: 'monthly', label: tr('Monthly', 'Mensual') }];
const upcoming = (p: PayDraft, today: ISODate) => previewScheduleDates(scheduleFor(p.freq, p.nextPay, p.d1, p.d2), 'none', today, 3);
const upcomingText = (dates: ISODate[]) => { const list = dates.map((d) => formatWeekdayDate(d)).join(' · '); return tr(`Next paydays: ${list}`, `Próximos días de pago: ${list}`); };
type PayProps = { p: PayDraft; today: ISODate; onChange: (patch: Partial<PayDraft>) => void };

function Often({ p, onChange, onPane }: Omit<PayProps, 'today'> & { onPane: boolean }) {
  return <View accessibilityRole="radiogroup" accessibilityLabel={tr('Pay frequency', 'Frecuencia de pago')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{FREQS().map((f) => <SunChip key={f.value} radio style={{ flexGrow: 1, flexBasis: '45%', paddingHorizontal: 6 }} onPane={onPane} label={f.label} on={p.freq === f.value} onPress={() => onChange({ freq: f.value })} />)}</View>;
}

function TwoDays({ p, onChange }: Omit<PayProps, 'today'>) {
  return (
    <>
      <View style={{ gap: 6 }}><Words soft>{tr('First payday', 'Primer día de pago')}</Words><DayChips chip={SunChip} value={p.d1} onChange={(d1) => onChange({ d1 })} label={tr('First payday of the month', 'Primer día de pago del mes')} /></View>
      <View style={{ gap: 6 }}><Words soft>{tr('Second payday', 'Segundo día de pago')}</Words><DayChips chip={SunChip} value={p.d2} onChange={(d2) => onChange({ d2 })} label={tr('Second payday of the month', 'Segundo día de pago del mes')} /></View>
    </>
  );
}

const AmountField = ({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) => <PaneInput value={value} onChangeText={(t) => onChange(t.replace(/[^\d.,\-\u2212]/g, ''))} keyboardType="decimal-pad" placeholder="0.00" accessibilityLabel={label} style={{ textAlign: 'right' }} />;

function PayAmount({ p, index, currency, onChange, first }: Omit<PayProps, 'today'> & { index: number; currency: CurrencyCode; first?: boolean }) {
  return (
    <>
      {!p.varies && (
        <FieldRow first={first} label={tr('Usual paycheck amount (optional)', 'Monto habitual del sueldo (opcional)')} hint={tr('After taxes: what actually arrives in your account.', 'Después de impuestos: lo que de verdad llega a tu cuenta.')} note={<AmountNote text={p.amount} currency={currency} />}>
          <AmountField value={p.amount} onChange={(amount) => onChange({ amount })} label={tr(`Amount of paycheck ${index + 1}`, `Monto del sueldo ${index + 1}`)} />
        </FieldRow>
      )}
      <SwitchRow first={first && p.varies} label={tr('It varies', 'Varía')} hint={tr('It will show as “amount unknown” and won\'t be counted until you add an amount.', 'Se mostrará como “monto desconocido” y no se contará hasta que agregues un monto.')} value={p.varies} onChange={(varies) => onChange({ varies })} />
    </>
  );
}

/** One paycheck: its next payday is the sun, and the two after it are on their way. */
function OnePay({ p, today, onChange }: PayProps) {
  const dates = upcoming(p, today), { scheme } = useTheme(), narrow = useWindowDimensions().width < 360;
  const nextPay = tr('Next payday', 'Próximo día de pago');
  return (
    <View testID="pay-0" style={{ flexGrow: 1 }}>
      <Body><Often p={p} onChange={onChange} onPane={false} />{p.freq === 'twice' && <Pane style={{ paddingVertical: 14, gap: 12 }}><TwoDays p={p} onChange={onChange} /></Pane>}</Body>
      <DaySun key={p.freq === 'twice' ? 'fixed' : 'asked'} label={nextPay} minimum={today} fixed={p.freq === 'twice'} value={p.freq === 'twice' ? dates[0] : p.nextPay} onChange={(d) => onChange({ nextPay: d })}
        later={(
          <View accessible accessibilityLabel={upcomingText(dates)} testID="pay-preview-0" style={{ position: 'absolute', left: 0, right: 0, bottom: 14, flexDirection: 'row', justifyContent: 'center', gap: narrow ? 40 : 64 }}>
            {dates.slice(1).map((d) => (
              <View key={d} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: scheme === 'dark' ? '#EFE6D4' : '#FFCB66', boxShadow: `0px 0px 18px 0px ${scheme === 'dark' ? 'rgba(255, 243, 214, 0.31)' : 'rgba(255, 178, 125, 0.56)'}` }} />
                <T maxFontSizeMultiplier={1.2} style={{ fontSize: 18, lineHeight: 24, fontFamily: FONT.semibold }}>{formatShortDate(d)}</T>
              </View>
            ))}
          </View>
        )} />
    </View>
  );
}

/** Several paychecks: a card each. */
function PayCard({ p, index, today, currency, onChange, onRemove }: PayProps & { index: number; currency: CurrencyCode; onRemove: () => void }) {
  const { c } = useTheme();
  const e = useEntry();
  const nextPay = tr('Next payday', 'Próximo día de pago');
  return (
    <Pane testID={`pay-${index}`} style={{ paddingTop: 16, paddingBottom: 6, gap: 12 }}>
      <View style={{ gap: 6 }}>
        <Words soft>{tr('Name', 'Nombre')}</Words>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <PaneInput value={p.name} onChangeText={(name) => onChange({ name })} accessibilityLabel={tr(`Name of paycheck ${index + 1}`, `Nombre del sueldo ${index + 1}`)} style={{ flex: 1, minWidth: 0 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={`${tr('Remove', 'Quitar')} ${p.name}`} onPress={onRemove} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: e.well }}><X size={18} color={c.text} /></Pressable>
        </View>
        {index > 0 && <Words soft>{tr('For example “Partner’s paycheck” or “Second job”.', 'Por ejemplo “Sueldo de mi pareja” o “Segundo trabajo”.')}</Words>}
      </View>
      <Often p={p} onChange={onChange} onPane />
      {p.freq === 'twice' ? <TwoDays p={p} onChange={onChange} /> : <View style={{ gap: 6 }}><Words soft>{nextPay}</Words><DateField label={nextPay} value={p.nextPay} minimum={today} onChange={(d) => onChange({ nextPay: d })} /></View>}
      <Words soft testID={`pay-preview-${index}`}>{upcomingText(upcoming(p, today))}</Words>
      <View><PayAmount p={p} index={index} currency={currency} onChange={onChange} /></View>
    </Pane>
  );
}

/** The last page: the month's end is the sun, and the figures it comes from are on the ground. */
function Overview({ dash, currency, today, onDone }: { dash: ReturnType<typeof buildDashboard>; currency: CurrencyCode; today: ISODate; onDone: () => void }) {
  const month = monthNameLong(parseISO(today).m), size = useBigSun(), large = useLargeText(), narrow = useWindowDimensions().width < 360 || large;
  const low = dash.lowestThroughMonthEnd, counted = countedOutflows(dash);
  const fact = (name: string, value: ReactNode) => <View key={name} style={large ? {} : narrow ? { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 } : { flexShrink: 1, maxWidth: '36%', justifyContent: 'flex-end' }}><Words soft>{name}</Words>{value}</View>;
  const figure = { fontSize: 20, lineHeight: 28, fontFamily: FONT.bold } as const;
  return (
    <EntryPage step={6} title={tr(`Here's your ${month}.`, `Así se ve tu ${month}.`)} grounded foot={<Go title={tr('Go to my dashboard', 'Ir a mi panel')} onPress={onDone} />}>
      <Horizon height={size + 40}>
        <Orb size={size}>
          <T maxFontSizeMultiplier={1.2} style={{ ...label17, fontFamily: FONT.semibold }}>{tr('Projected month-end balance', 'Saldo proyectado a fin de mes')}</T>
          <Money testID="overview-month-end" cents={dash.monthEnd.cents} currency={currency} maxFontSizeMultiplier={1} numberOfLines={1} style={amountStyle(fitAmount(formatCents(dash.monthEnd.cents, currency), size * 0.8))} />
        </Orb>
      </Horizon>
      <Earth>
        <View style={narrow ? { gap: large ? 10 : 4 } : { flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
          {fact(TERMS.lowestBalance, <Money cents={low.cents} currency={currency} color={low.cents < 0 ? 'negative' : 'text'} style={figure} maxFontSizeMultiplier={1.2} />)}
          {fact(tr('Lowest point', 'Punto más bajo'), <T style={figure} maxFontSizeMultiplier={1.2}>{formatShortDate(low.date)}</T>)}
          {fact(tr('Safe to Spend', 'Disponible para gastar'), <Money cents={dash.safeToSpend.cents} currency={currency} color={dash.safeToSpend.cents < 0 ? 'negative' : 'text'} style={figure} maxFontSizeMultiplier={1.2} />)}
        </View>
        <T color="textSecondary" style={{ fontSize: 16, lineHeight: 23 }}>{low.explanation.summary}</T>
        {counted.items.length > 0 && (
          <Pane testID="overview-counted" style={{ paddingTop: 12 }}>
            <Words soft>{tr(`Counted in Safe to Spend through ${formatShortDate(counted.until)}`, `Se cuenta en Disponible para gastar hasta el ${formatShortDate(counted.until)}`)}</Words>
            {counted.items.map((u, i) => (
              <Row key={u.id} first={i === 0}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <View style={{ flex: 1 }}><Words>{u.label}</Words><Words soft>{formatShortDate(u.date)}</Words></View>
                  <Money cents={u.cents} currency={currency} sign="always" style={{ fontSize: 17, lineHeight: 23, fontFamily: FONT.bold }} />
                </View>
              </Row>
            ))}
            {counted.more > 0 && <View style={{ paddingBottom: 10 }}><Words soft>{tr(`and ${counted.more} more`, `y ${counted.more} más`)}</Words></View>}
          </Pane>
        )}
        {dash.warnings.filter((w) => w.id.startsWith('unknown:')).map((w) => <Pane key={w.id} style={{ paddingVertical: 12 }}><T style={{ fontSize: 16, lineHeight: 23 }}>{w.title}. {w.detail}</T></Pane>)}
      </Earth>
    </EntryPage>
  );
}
