import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { buildBalanceDay } from '@clarity/data';
import { addDays, formatShortDate, formatWeekdayDate, tr, onLocale } from '@clarity/shared';
import { useData, useSession } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { DateField } from '../src/ui/DateField';
import { Money } from '../src/ui/Money';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { FONT, useTheme } from '../src/ui/theme';
import { UpdateBalancePanel } from './manage/accounts';

const BASIS__ = (): Record<string, string> => ({ estimated: tr('estimated', 'estimado'), overdue: tr('overdue', 'vencido'), planned: tr('planned', 'planeado'), hypothetical: 'what-if', overdrawn: tr('overdrawn', 'sobregirado') });
let BASIS: Record<string, string> = BASIS__();

/**
 * Phase 10M: "Your bank should show" (Balance by day), as on the web. Every figure is the shared `buildBalanceDay`:
 * recorded balances for today and past days (posted and pending apart), Planning's projection for future days, and
 * nothing before an account's opening date or past the Planning window.
 */
export default function BalanceDayScreen() {
  const data = useData();
  const { today } = useSession();
  const { c } = useTheme();
  const [date, setDate] = useState(today);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [picking, setPicking] = useState(false);
  const v = useMemo(() => buildBalanceDay(data, today, date, focusId), [data, today, date, focusId]);
  const recorded = v.kind === 'past' || v.kind === 'today';
  const focus = data.accounts.find((a) => a.id === v.focusId);
  const go = (d: string) => { setChecking(false); setDate(d); };
  const tag = (label: string, warn?: boolean) => <View style={{ backgroundColor: warn ? c.warningSoft : c.accentSoft, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}><T variant="caption" color={warn ? 'warning' : 'accent'} style={{ fontFamily: FONT.bold }}>{label}</T></View>;

  return (
    <SubScreen title={tr('Balance by day', 'Saldo por día')} backLabel={null}>
      <T variant="callout" color="textTertiary" style={{ marginTop: -10 }}>{tr('Your bank should show', 'Tu banco debería mostrar')}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Nav label={tr('Previous day', 'Día anterior')} onPress={() => go(addDays(date, -1))}><ChevronLeft size={22} color={c.accent} /></Nav>
        <Pressable accessibilityRole="button" accessibilityLabel={tr(`Choose a date, ${formatWeekdayDate(date)}`, `Elige una fecha, ${formatWeekdayDate(date)}`)} onPress={() => setPicking((p) => !p)} testID="bd-date" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
          <T variant="headline">{formatWeekdayDate(date)}</T><CalendarDays size={16} color={c.textTertiary} />
        </Pressable>
        <Nav label={tr('Next day', 'Día siguiente')} onPress={() => go(addDays(date, 1))}><ChevronRight size={22} color={c.accent} /></Nav>
      </View>
      {picking && <DateField label={tr('Date', 'Fecha')} value={date} onChange={(d) => { setPicking(false); go(d); }} />}
      <View style={{ alignItems: 'center', gap: 6, marginTop: -6 }} testID="bd-kind">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {v.kind === 'future' ? tag(tr('Projected', 'Proyectado'), true) : v.kind === 'beyond' ? null : tag(tr('Recorded', 'Registrado'))}
          {date !== today && <Button small kind="secondary" title={tr('Today', 'Hoy')} onPress={() => go(today)} style={{ minHeight: 36 }} />}
        </View>
        <T variant="footnote" color="textTertiary" style={{ textAlign: 'center' }}>
          {v.kind === 'future' ? tr('Not recorded yet: what’s scheduled, estimates included.', 'Aún no registrado: lo programado, con estimaciones incluidas.') : v.kind === 'beyond' ? tr(`Projections run through ${formatWeekdayDate(v.windowEnd)}.`, `Las proyecciones llegan hasta el ${formatWeekdayDate(v.windowEnd)}.`) : tr('From the transactions you’ve recorded.', 'Según los movimientos que registraste.')}
        </T>
      </View>

      <Card>
        <T variant="callout" color="textTertiary">{tr(`Spendable cash, end of ${v.kind === 'today' ? 'today' : formatShortDate(date)}`, `${v.kind === 'today' ? 'Efectivo disponible al final de hoy' : `Efectivo disponible al final del ${formatShortDate(date)}`}`)}</T>
        {v.cashCents === null
          ? <T color="textSecondary" testID="bd-cash-none">{v.kind === 'beyond' ? tr('Not projected this far ahead.', 'No se proyecta tan adelante.') : tr('Not known for this day: it is before your accounts’ balances were entered.', 'No se sabe para este día: es anterior a cuando se ingresaron los saldos de tus cuentas.')}</T>
          : <Money cents={v.cashCents} currency={v.baseCurrency} variant="hero" splitCents testID="bd-cash" numberOfLines={1} adjustsFontSizeToFit />}
        <T variant="footnote" color="textSecondary" style={{ marginTop: 6 }}>{recorded ? tr('Only as accurate as what’s been recorded: a fee you never entered won’t be here.', 'Solo es tan preciso como lo registrado: una comisión que nunca anotaste no aparecerá aquí.') : tr('If income arrives and bills are paid as scheduled; estimated amounts can differ.', 'Si los ingresos llegan y las facturas se pagan según lo programado; los montos estimados pueden variar.')}</T>
        {v.kind === 'today' && focus && <Button title={tr('Matches my bank?', '¿Coincide con mi banco?')} onPress={() => setChecking((x) => !x)} testID="bd-check" style={{ marginTop: 12, alignSelf: 'flex-start', minHeight: 44 }} />}
        {checking && focus && <View style={{ marginTop: 12 }}><UpdateBalancePanel account={focus} onDone={() => setChecking(false)} /></View>}
      </Card>

      <Card title={tr('Should be in your bank', 'Debería estar en tu banco')} right={<T variant="footnote" color="textTertiary">{recorded ? tr('Posted · Pending', 'Procesado · Pendiente') : v.kind === 'beyond' ? '' : tr('Projected', 'Proyectado')}</T>} testID="bd-accounts">
        {v.accounts.map((a, i) => (
          <Pressable key={a.accountId} testID={`bd-acct-${a.accountId}`} accessibilityRole="button" accessibilityState={{ selected: a.accountId === v.focusId }} accessibilityHint={tr('Shows this account day by day below', 'Muestra esta cuenta día por día abajo')} onPress={() => setFocusId(a.accountId)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: a.accountId === v.focusId ? FONT.semibold : FONT.regular }}>{a.name}</T>
              <T variant="footnote" color="textTertiary">{!a.known ? (v.kind === 'beyond' ? tr('not projected', 'no proyectado') : tr(`not known before ${formatShortDate(a.knownFrom)}`, `desconocido antes del ${formatShortDate(a.knownFrom)}`)) : a.spendable ? tr('spendable', 'disponible') : tr('not spendable cash', 'no es efectivo disponible')}</T>
            </View>
            {recorded ? (
              <View style={{ alignItems: 'flex-end' }}>
                {a.postedCents === null ? <T color="textTertiary">—</T> : <Money cents={a.postedCents} currency={a.currency} style={{ fontFamily: FONT.semibold }} />}
                <T variant="footnote" color="textTertiary">{a.pendingCents === null ? '' : a.pendingCents === 0 ? tr('nothing pending', 'nada pendiente') : <><Money cents={a.pendingCents} currency={a.currency} sign="always" variant="footnote" color="textTertiary" /> {tr('pending', 'pendiente')}</>}</T>
              </View>
            ) : a.cents === null ? <T color="textTertiary">—</T> : <Money cents={a.cents} currency={a.currency} style={{ fontFamily: FONT.semibold }} />}
          </Pressable>
        ))}
      </Card>

      {focus && v.kind !== 'beyond' && (
        <Card title={recorded ? tr('The days before', 'Los días anteriores') : tr('Until then', 'Hasta entonces')} right={<T variant="footnote" color="textTertiary" numberOfLines={1}>{focus.name}</T>} testID="bd-days">
          {v.startCents !== null && v.startDate && <Row date={v.startDate === today ? tr('Today', 'Hoy') : formatShortDate(v.startDate)} sub={v.startDate === today ? tr('recorded', 'registrado') : tr('end of the day', 'fin del día')} change={null} end={v.startCents} cur={focus.currency} first />}
          {v.rows.length === 0 && <T color="textSecondary">{date < focus.openingDate ? tr(`Not known before ${formatShortDate(focus.openingDate)}.`, `Desconocido antes del ${formatShortDate(focus.openingDate)}.`) : tr('Nothing changes this account in these days.', 'Nada cambia esta cuenta en estos días.')}</T>}
          {v.rows.map((r) => <Row key={r.date} date={formatShortDate(r.date)} sub={r.labels.length ? r.labels.map((l, i) => `${l}${r.bases[i] && BASIS[r.bases[i]!] ? ` (${BASIS[r.bases[i]!]})` : ''}`).join(' · ') : tr('no change', 'sin cambio')} change={r.changeCents} end={r.endCents} cur={focus.currency} />)}
        </Card>
      )}
    </SubScreen>
  );
}

function Row({ date, sub, change, end, cur, first }: { date: string; sub: string; change: number | null; end: number; cur: string; first?: boolean }) {
  const { c } = useTheme();
  return (
    <View testID={first ? 'bd-start' : 'bd-row'} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 6, borderTopWidth: first ? 0 : 1, borderTopColor: c.border }}>
      <View style={{ flex: 1 }}><T>{date}</T><T variant="footnote" color="textTertiary">{sub}</T></View>
      <View style={{ width: 92, alignItems: 'flex-end' }}>{change === null || change === 0 ? <T color="textTertiary">—</T> : <Money cents={change} currency={cur} sign="always" color={change > 0 ? 'positive' : 'textTertiary'} />}</View>
      <View style={{ width: 96, alignItems: 'flex-end' }}><Money cents={end} currency={cur} style={{ fontFamily: FONT.semibold }} /></View>
    </View>
  );
}

function Nav({ label, onPress, children }: { label: string; onPress: () => void; children: React.ReactNode }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>{children}</Pressable>;
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  BASIS = BASIS__();
});
