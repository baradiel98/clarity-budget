import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { buildBalanceDay } from '@clarity/data';
import { addDays, formatShortDate, formatWeekdayDate } from '@clarity/shared';
import { useData, useSession } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { DateField } from '../src/ui/DateField';
import { Money } from '../src/ui/Money';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { FONT, useTheme } from '../src/ui/theme';
import { UpdateBalancePanel } from './manage/accounts';

const BASIS: Record<string, string> = { estimated: 'estimated', overdue: 'overdue', planned: 'planned', hypothetical: 'what-if', overdrawn: 'overdrawn' };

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
    <SubScreen title="Balance by day" backLabel={null}>
      <T variant="callout" color="textTertiary" style={{ marginTop: -10 }}>Your bank should show</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Nav label="Previous day" onPress={() => go(addDays(date, -1))}><ChevronLeft size={22} color={c.accent} /></Nav>
        <Pressable accessibilityRole="button" accessibilityLabel={`Choose a date, ${formatWeekdayDate(date)}`} onPress={() => setPicking((p) => !p)} testID="bd-date" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 }}>
          <T variant="headline">{formatWeekdayDate(date)}</T><CalendarDays size={16} color={c.textTertiary} />
        </Pressable>
        <Nav label="Next day" onPress={() => go(addDays(date, 1))}><ChevronRight size={22} color={c.accent} /></Nav>
      </View>
      {picking && <DateField label="Date" value={date} onChange={(d) => { setPicking(false); go(d); }} />}
      <View style={{ alignItems: 'center', gap: 6, marginTop: -6 }} testID="bd-kind">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {v.kind === 'future' ? tag('Projected', true) : v.kind === 'beyond' ? null : tag('Recorded')}
          {date !== today && <Button small kind="secondary" title="Today" onPress={() => go(today)} style={{ minHeight: 36 }} />}
        </View>
        <T variant="footnote" color="textTertiary" style={{ textAlign: 'center' }}>
          {v.kind === 'future' ? 'Not recorded yet: what’s scheduled, estimates included.' : v.kind === 'beyond' ? `Projections run through ${formatWeekdayDate(v.windowEnd)}.` : 'From the transactions you’ve recorded.'}
        </T>
      </View>

      <Card>
        <T variant="callout" color="textTertiary">Spendable cash, end of {v.kind === 'today' ? 'today' : formatShortDate(date)}</T>
        {v.cashCents === null
          ? <T color="textSecondary" testID="bd-cash-none">{v.kind === 'beyond' ? 'Not projected this far ahead.' : 'Not known for this day: it is before your accounts’ balances were entered.'}</T>
          : <Money cents={v.cashCents} currency={v.baseCurrency} variant="hero" splitCents testID="bd-cash" numberOfLines={1} adjustsFontSizeToFit />}
        <T variant="footnote" color="textSecondary" style={{ marginTop: 6 }}>{recorded ? 'Only as accurate as what’s been recorded: a fee you never entered won’t be here.' : 'If income arrives and bills are paid as scheduled; estimated amounts can differ.'}</T>
        {v.kind === 'today' && focus && <Button title="Matches my bank?" onPress={() => setChecking((x) => !x)} testID="bd-check" style={{ marginTop: 12, alignSelf: 'flex-start', minHeight: 44 }} />}
        {checking && focus && <View style={{ marginTop: 12 }}><UpdateBalancePanel account={focus} onDone={() => setChecking(false)} /></View>}
      </Card>

      <Card title="Should be in your bank" right={<T variant="footnote" color="textTertiary">{recorded ? 'Posted · Pending' : v.kind === 'beyond' ? '' : 'Projected'}</T>} testID="bd-accounts">
        {v.accounts.map((a, i) => (
          <Pressable key={a.accountId} testID={`bd-acct-${a.accountId}`} accessibilityRole="button" accessibilityState={{ selected: a.accountId === v.focusId }} accessibilityHint="Shows this account day by day below" onPress={() => setFocusId(a.accountId)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: c.border }}>
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: a.accountId === v.focusId ? FONT.semibold : FONT.regular }}>{a.name}</T>
              <T variant="footnote" color="textTertiary">{!a.known ? (v.kind === 'beyond' ? 'not projected' : `not known before ${formatShortDate(a.knownFrom)}`) : a.isCard ? ((a.cents ?? 0) <= 0 ? 'owed' : 'in credit') : a.spendable ? 'spendable' : 'not spendable cash'}</T>
            </View>
            {recorded ? (
              <View style={{ alignItems: 'flex-end' }}>
                {a.postedCents === null ? <T color="textTertiary">—</T> : <Money cents={a.isCard ? Math.abs(a.postedCents) : a.postedCents} currency={a.currency} style={{ fontFamily: FONT.semibold }} />}
                <T variant="footnote" color="textTertiary">{a.pendingCents === null ? '' : a.pendingCents === 0 ? 'nothing pending' : <><Money cents={a.pendingCents} currency={a.currency} sign="always" variant="footnote" color="textTertiary" /> pending</>}</T>
              </View>
            ) : a.cents === null ? <T color="textTertiary">—</T> : <Money cents={a.isCard ? Math.abs(a.cents) : a.cents} currency={a.currency} style={{ fontFamily: FONT.semibold }} />}
          </Pressable>
        ))}
      </Card>

      {focus && v.kind !== 'beyond' && (
        <Card title={recorded ? 'The days before' : 'Until then'} right={<T variant="footnote" color="textTertiary" numberOfLines={1}>{focus.name}</T>} testID="bd-days">
          {v.startCents !== null && v.startDate && <Row date={v.startDate === today ? 'Today' : formatShortDate(v.startDate)} sub={v.startDate === today ? 'recorded' : 'end of the day'} change={null} end={v.startCents} cur={focus.currency} first />}
          {v.rows.length === 0 && <T color="textSecondary">{date < focus.openingDate ? `Not known before ${formatShortDate(focus.openingDate)}.` : 'Nothing changes this account in these days.'}</T>}
          {v.rows.map((r) => <Row key={r.date} date={formatShortDate(r.date)} sub={r.labels.length ? r.labels.map((l, i) => `${l}${r.bases[i] && BASIS[r.bases[i]!] ? ` (${BASIS[r.bases[i]!]})` : ''}`).join(' · ') : 'no change'} change={r.changeCents} end={r.endCents} cur={focus.currency} />)}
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
