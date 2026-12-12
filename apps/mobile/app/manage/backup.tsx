import { useState } from 'react';
import { Alert, View } from 'react-native';
import { exportTransactionsCsv } from '@clarity/data';
import { BACKUP_EXTENSION } from '@clarity/security';
import { NO_SYNC_NOTICE, tr } from '@clarity/shared';
import { Restore } from '../../src/features/Welcome';
import { shareTextFile, stamp } from '../../src/platform/files';
import { useData, useStore } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { useToast } from '../../src/ui/Toast';
import { Platform } from 'react-native';

export default function Backup() {
  const data = useData();
  const { store, demo } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  if (restoring) return <Restore onBack={() => setRestoring(false)} replacing />;
  return (
    <SubScreen title={tr('Backup & export', 'Copia de seguridad y exportación')} backLabel={null}>
      <T variant="footnote" color="textSecondary">{NO_SYNC_NOTICE}</T>
      <Card title={tr('Encrypted backup', 'Copia de seguridad cifrada')}>
        <T color="textSecondary">{tr(`${data.settings.lastBackupAt ? `Last backup ${new Date(data.settings.lastBackupAt).toLocaleString()}.` : 'No backup yet.'} Save the file to Files, iCloud Drive, Google Drive or a computer. It restores on any phone or on the Clarity web app with your passphrase or recovery key.`, `${data.settings.lastBackupAt ? `Última copia de seguridad: ${new Date(data.settings.lastBackupAt).toLocaleString()}.` : 'Aún no hay copia de seguridad.'} Guarda el archivo en Archivos, iCloud Drive, Google Drive o una computadora. Se restaura en cualquier teléfono o en la app web de Clarity con tu frase de contraseña o tu clave de recuperación.`)}</T>
        <View style={{ marginTop: 12 }}>
          <Button title={tr('Save encrypted backup', 'Guardar copia de seguridad cifrada')} busy={busy} disabled={demo} onPress={async () => {
            setBusy(true);
            try {
              const text = await store.exportBackup(Platform.OS === 'ios' ? 'ios' : 'android');
              await shareTextFile(`clarity-${stamp()}${BACKUP_EXTENSION}`, text, 'application/json', 'public.json');
            } catch (e) {
              toast({ message: (e as Error).message });
            } finally {
              setBusy(false);
            }
          }} />
        </View>
      </Card>
      <Card title={tr('Restore a backup', 'Restaurar una copia de seguridad')}>
        <T color="textSecondary">{tr('Replaces everything on this phone with the backup\'s contents.', 'Reemplaza todo lo que hay en este teléfono con el contenido de la copia de seguridad.')}</T>
        <View style={{ marginTop: 12 }}><Button title={tr('Restore from file', 'Restaurar desde archivo')} kind="secondary" disabled={demo} onPress={() => setRestoring(true)} /></View>
      </Card>
      <Card title={tr('Export CSV', 'Exportar CSV')}>
        <T color="textSecondary">{tr('Readable in any spreadsheet. Not encrypted.', 'Se puede abrir en cualquier hoja de cálculo. No está cifrado.')}</T>
        <View style={{ marginTop: 12 }}>
          <Button title={tr('Export CSV', 'Exportar CSV')} kind="secondary" onPress={() => Alert.alert(tr('This file is not encrypted', 'Este archivo no está cifrado'), tr('Anyone who opens it can read every transaction, amount and note. For moving your data to another device, use an encrypted backup instead.', 'Cualquiera que lo abra puede leer cada movimiento, monto y nota. Para pasar tus datos a otro dispositivo, usa una copia de seguridad cifrada.'), [
            { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
            { text: tr('Export', 'Exportar'), onPress: () => void shareTextFile(`clarity-transactions-${stamp()}.csv`, exportTransactionsCsv(data), 'text/csv', 'public.comma-separated-values-text') },
          ])} />
        </View>
      </Card>
    </SubScreen>
  );
}
