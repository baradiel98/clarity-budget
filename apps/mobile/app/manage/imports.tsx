import { tr } from '@clarity/shared';
import { View } from 'react-native';
import { describeImportResult, describeImportUndo, undoImportBatch } from '@clarity/data';
import { useData, useRun } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { useToast } from '../../src/ui/Toast';

export default function Imports() {
  const data = useData();
  const run = useRun();
  const toast = useToast();
  const batches = [...data.importBatches].sort((a, b) => b.importedAt - a.importedAt);
  return (
    <SubScreen title={tr('Import history', 'Historial de importaciones')}>
      {batches.length === 0 && <T color="textSecondary">{tr('No statements imported yet.', 'Todavía no has importado estados de cuenta.')}</T>}
      {batches.map((b) => (
        <Card key={b.id}>
          <T style={{ fontFamily: 'Inter_600SemiBold' }}>{b.fileName}{b.undoneAt ? tr(' · undone', ' · deshecho') : ''}</T>
          <T variant="footnote" color="textSecondary">{tr(`${new Date(b.importedAt).toLocaleString()} · ${data.accounts.find((a) => a.id === b.accountId)?.name} · ${describeImportResult(b)} · ${b.counts.excluded} excluded, ${b.counts.errors} unreadable`, `${new Date(b.importedAt).toLocaleString()} · ${data.accounts.find((a) => a.id === b.accountId)?.name} · ${describeImportResult(b)} · ${b.counts.excluded} excluidos, ${b.counts.errors} ilegibles`)}</T>
          {!b.undoneAt && <View style={{ marginTop: 10 }}><Button title={tr('Undo import', 'Deshacer importación')} small kind="secondary" onPress={async () => { const msg = describeImportUndo(data, b.id); const r = await run((ctx) => undoImportBatch(ctx, b.id)); toast({ message: r.ok ? msg : r.errors.map((e) => e.message).join(' ') }); }} /></View>}
        </Card>
      ))}
    </SubScreen>
  );
}
