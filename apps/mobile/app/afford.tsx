import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { engineInput, whatIfRecordLabel } from '@clarity/data';
import { canIAfford } from '@clarity/engine';
import { centsToDecimalString, formatShortDate, parseAmountInput, TERMS, WHATIF_FROM_AFFORD, tr, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../src/ui/OffNote';
import { HANDOFF_FILLED } from '@clarity/ask';
import { useHandoffOnce } from '../src/state/ask';
import { setAddPrefill, setWhatIfSeed } from '../src/state/nav';
import { useData, useSession } from '../src/state/session';
import { Button, LinkButton } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { DateField } from '../src/ui/DateField';
import { Keypad } from '../src/ui/Keypad';
import { Money } from '../src/ui/Money';
import { Ground } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { Unfold } from '../src/ui/Unfold';
import { Chip } from './add';

/** What-if only: runs the engine's Safe to Spend with one hypothetical purchase. Nothing is saved. */
export default function Afford() {
  const data = useData();
  const { today } = useSession();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const cur = data.settings.baseCurrency;
  // Phase 7D: optional starting values handed over from Ask (only what Ask resolved); validation and calculation unchanged
  const handoff = useHandoffOnce('afford');
  const [amount, setAmount] = useState(handoff?.amountCents !== undefined ? centsToDecimalString(handoff.amountCents, cur) : '');
  const [accountId, setAccountId] = useState(handoff?.accountId ?? data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable)?.id ?? '');
  const [date, setDate] = useState(handoff?.date ?? today);
  const cents = parseAmountInput(amount || '0', cur) ?? 0;
  const r = useMemo(() => (cents > 0 && accountId ? canIAfford(engineInput(data, today), { amountCents: cents, accountId, date }) : null), [cents, accountId, date, data, today]);
  // move_first and unverified are never a plain yes (Phase 4A.4).
  const tone = r?.verdict === 'yes' ? 'positive' : r?.verdict === 'no' ? 'negative' : 'warning';
  return (
    <Ground>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title={tr('Close', 'Cerrar')} color="textSecondary" onPress={() => router.back()} />
        <T variant="headline" accessibilityRole="header">{TERMS.canIAfford}</T>
        <View style={{ width: 44 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: 16 }}>
        {handoff && <T variant="footnote" color="textTertiary" style={{ textAlign: 'center' }} testID="afford-handoff-note">{HANDOFF_FILLED}</T>}
        <Money cents={cents} currency={cur} variant="hero" style={{ textAlign: 'center' }} testID="afford-amount" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {data.accounts.filter((a) => !a.archived).map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}
        </ScrollView>
        <DateField label={tr('When', 'Cuándo')} value={date} minimum={today} onChange={setDate} testID="afford-date" />
        <Unfold open={!!r} gap={14}>{() => r && (
          <Card>
            <T variant="title2" color={tone} testID="afford-headline">{r.headline}</T>
            {r.verdict !== 'unverified' && <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
              <View><T variant="caption" color="textTertiary">{tr(`${TERMS.safeToSpend} now`, `${TERMS.safeToSpend} ahora`)}</T><Money cents={r.before.cents} currency={cur} variant="headline" /></View>
              <View style={{ alignItems: 'flex-end' }}><T variant="caption" color="textTertiary">{tr('Safe to Spend after', 'Disponible para gastar después')}</T><Money cents={r.after.cents} currency={cur} variant="headline" color={r.after.cents < 0 ? 'negative' : 'text'} /></View>
            </View>
            <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>{tr(`New lowest point: ${formatShortDate(r.after.lowPoint.date)}`, `Nuevo punto más bajo: ${formatShortDate(r.after.lowPoint.date)}`)}</T>
            </>}
            {r.shortfallNote && <T color={r.verdict === 'no' ? 'negative' : 'text'} testID="afford-short">{r.shortfallNote}</T>}
            <T variant="footnote" color="textSecondary" testID="afford-scope">{r.scope}</T>
            {r.notes.map((n) => <T key={n} variant="footnote" color="textSecondary">{n}</T>)}
            <T variant="caption" color="textTertiary" style={{ marginTop: 6 }}>{tr('This is a what-if. Nothing has been saved.', 'Esto es una simulación. No se guardó nada.')}</T>
          </Card>
        )}</Unfold>
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 8, borderTopWidth: 1, borderTopColor: c.border, gap: 8 }}>
        <Keypad value={amount} onChange={setAmount} />
        <OffNote on={!r} testID="afford-why" align="center">{WHY_OFF.affordAmount()}</OffNote>
        {/* Phase 5B.2 (D1): carry this purchase into What-if, in memory only; nothing is recorded */}
        <Button title={WHATIF_FROM_AFFORD} kind="secondary" disabled={!r} testID="afford-whatif" onPress={() => { setWhatIfSeed({ id: 'afford', kind: 'purchase', accountId, date, amountCents: cents, label: whatIfRecordLabel('', 'purchase') }); router.replace('/what-if'); }} />
        <Button title={tr('Add as transaction', 'Agregar como movimiento')} kind="secondary" disabled={!r} onPress={() => { setAddPrefill({ kind: 'expense', amountCents: cents, accountId, date }); router.replace('/add'); }} />
      </View>
    </Ground>
  );
}
