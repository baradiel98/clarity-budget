import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { accountUsage, archiveAccount, archiveBalanceReview, archiveTargets, describeUsage, PAUSE_NOTE, type ArchivePlan } from '@clarity/data';
import { formatShortDate, tr } from '@clarity/shared';
import { useData, useRun, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Money } from '../../src/ui/Money';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { Chip } from '../add';

/**
 * Archive an account that scheduled items still use (Phase 4A.4.2), the same choices as the web dialog:
 * keep (still counted), move to another active account, or pause. Nothing changes unless chosen; Cancel changes nothing.
 */
export default function ArchiveReview() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const account = data.accounts.find((a) => a.id === id);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  if (!account) return <SubScreen title={tr('Archive account', 'Archivar cuenta')}><T>{tr('Account not found.', 'No se encontró la cuenta.')}</T></SubScreen>;
  const usage = accountUsage(data, account.id, today);
  const balanceNote = archiveBalanceReview(data, account.id, today).note;
  const confirm = async () => {
    const plan: ArchivePlan = { reassign: {}, pause: [] };
    for (const [rid, c] of Object.entries(choice)) {
      if (c === 'pause') plan.pause!.push(rid);
      else if (c.startsWith('move:')) plan.reassign![rid] = c.slice(5);
    }
    const r = await run((ctx) => archiveAccount(ctx, account.id, plan));
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not archive.', 'No se pudo archivar.'));
    router.back();
  };
  return (
    <SubScreen title={tr(`Archive ${account.name}?`, `¿Archivar ${account.name}?`)}>
      {balanceNote && <Card><T variant="callout" testID="archive-balance-note">{balanceNote}</T></Card>}
      {(usage.recurring.length > 0 || usage.planned.length > 0) && <T variant="callout">{tr(`These are still scheduled with ${account.name}. Choose what happens to each one. Nothing changes unless you choose it.`, `Estos elementos siguen programados con ${account.name}. Elige qué pasa con cada uno. Nada cambia a menos que lo elijas.`)}</T>}
      {usage.recurring.map((u) => {
        const v = choice[u.item.id] ?? 'keep';
        const set = (x: string) => setChoice({ ...choice, [u.item.id]: x });
        return (
          <Card key={u.item.id} title={describeUsage(u, data.accounts)}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label={tr(`Keep with ${account.name}`, `Mantener con ${account.name}`)} on={v === 'keep'} onPress={() => set('keep')} />
              {archiveTargets(u, data.accounts, account.id).map((a) => <Chip key={a.id} label={tr(`Move to ${a.name}`, `Mover a ${a.name}`)} on={v === `move:${a.id}`} onPress={() => set(`move:${a.id}`)} />)}
              <Chip label={tr('Pause', 'Pausar')} on={v === 'pause'} onPress={() => set('pause')} />
            </ScrollView>
          </Card>
        );
      })}
      {usage.planned.length > 0 && (
        <Card title={tr(`Planned transactions (they stay with ${account.name})`, `Movimientos planeados (se quedan con ${account.name})`)}>
          {usage.planned.map((t) => (
            <View key={t.id} style={{ flexDirection: 'row', gap: 8, paddingVertical: 4 }}>
              <T variant="footnote" style={{ width: 52 }}>{formatShortDate(t.date)}</T>
              <T variant="footnote" style={{ flex: 1 }}>{t.merchant || tr('Planned transaction', 'Movimiento planeado')}</T>
              <Money cents={t.amountCents} currency={cur} variant="footnote" />
            </View>
          ))}
        </Card>
      )}
      {(usage.recurring.length > 0 || usage.planned.length > 0) && <T variant="footnote" color="textSecondary">{tr(`Kept items are still counted: bills and transfers out are paid from what ${account.name} holds, and anything it can't cover is counted against your spendable accounts. Money going into an archived account isn't counted as spendable. Paused items aren't counted in Safe to Spend until you resume them in Planning. ${PAUSE_NOTE()}`, `Los elementos que se mantienen se siguen contando: las facturas y transferencias salientes se pagan con lo que tenga ${account.name}, y lo que no alcance a cubrir se cuenta contra tus cuentas disponibles. El dinero que entra a una cuenta archivada no se cuenta como disponible. Los elementos en pausa no se cuentan en Disponible para gastar hasta que los reanudes en Planificación. ${PAUSE_NOTE()}`)}</T>}
      {error && <T color="negative" accessibilityRole="alert">{error}</T>}
      <Button title={tr('Archive account', 'Archivar cuenta')} onPress={() => void confirm()} testID="archive-confirm" />
      <Button title={tr('Cancel', 'Cancelar')} kind="secondary" onPress={() => router.back()} />
    </SubScreen>
  );
}
