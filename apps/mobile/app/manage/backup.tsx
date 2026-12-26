import { useState } from 'react';
import { Alert, View } from 'react-native';
import { exportTransactionsCsv, SchemaTooNewError, WorkspaceChangedError, type BackupReceipt } from '@clarity/data';
import { BACKUP_EXTENSION } from '@clarity/security';
import { NO_SYNC_NOTICE, tr, NOT_IN_SAMPLE } from '@clarity/shared';
import { Restore } from '../../src/features/Welcome';
import { shareTextFile, ShareUnavailableError, stamp } from '../../src/platform/files';
import { useData, useStore } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { useToast } from '../../src/ui/Toast';
import { Platform } from 'react-native';

const nothingRecorded = () => tr('Nothing was recorded.', 'No se registró nada.');

const shareProblem = (e: unknown) => (e instanceof ShareUnavailableError
  ? tr('This phone can’t share files from Clarity.', 'Este teléfono no puede compartir archivos de Clarity.')
  : tr('Try again; if it keeps failing, close Clarity and open it again.', 'Inténtalo de nuevo; si sigue fallando, cierra Clarity y vuelve a abrirla.'));

export default function Backup() {
  const data = useData();
  const { store, demo } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [restoring, setRestoring] = useState(false);
  /** Phase 11C (as on the web since 11B): the share sheet was shown, and only the person can say whether the file was kept. */
  const [asked, setAsked] = useState<{ name: string; receipt: BackupReceipt } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** Phase 11D: what is known after a CSV export: the sheet was shown, or it failed. */
  const [csv, setCsv] = useState<{ failed: boolean; text: string } | null>(null);
  const step = async (fn: () => Promise<void>, failed: string) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      const why = e instanceof WorkspaceChangedError || e instanceof SchemaTooNewError ? e.message : shareProblem(e);
      setProblem(`${failed} ${nothingRecorded()} ${why}`);
    } finally {
      setBusy(false);
    }
  };
  const make = () => step(async () => {
    setAsked(null);
    const { text, receipt } = await store.makeBackupFile(Platform.OS === 'ios' ? 'ios' : 'android');
    const name = `clarity-${stamp()}${BACKUP_EXTENSION}`;
    await shareTextFile(name, text, 'application/json', 'public.json');
    setAsked({ name, receipt });
  }, tr('The backup couldn’t be saved.', 'No se pudo guardar la copia de seguridad.'));
  const confirm = () => step(async () => {
    await store.confirmBackup(asked!.receipt);
    setAsked(null);
    toast({ message: tr('Backup recorded', 'Copia de seguridad registrada') });
  }, tr('The backup date couldn’t be saved.', 'No se pudo guardar la fecha de la copia.'));
  const exportCsv = async () => {
    if (busy) return;
    setBusy(true);
    setCsv(null);
    const name = `clarity-transactions-${stamp()}.csv`;
    try {
      await shareTextFile(name, exportTransactionsCsv(data), 'text/csv', 'public.comma-separated-values-text');
      setCsv({ failed: false, text: tr(`Clarity can’t see whether ${name} was saved or sent, so check that you have it. Clarity deletes its own copy about an hour later, once it is open.`, `Clarity no puede ver si ${name} se guardó o se envió, así que comprueba que lo tienes. Clarity borra su propia copia más o menos una hora después, cuando esté abierta.`) });
    } catch (e) {
      setCsv({ failed: true, text: `${tr('The CSV file couldn’t be shared.', 'No se pudo compartir el archivo CSV.')} ${shareProblem(e)}` });
    } finally {
      setBusy(false);
    }
  };
  if (restoring) return <Restore onBack={() => setRestoring(false)} replacing />;
  return (
    <SubScreen title={tr('Backup & export', 'Copia de seguridad y exportación')} backLabel={null}>
      <T variant="footnote" color="textSecondary">{NO_SYNC_NOTICE}</T>
      <Card title={tr('Encrypted backup', 'Copia de seguridad cifrada')}>
        <T color="textSecondary">{tr(`${data.settings.lastBackupAt ? `Last backup ${new Date(data.settings.lastBackupAt).toLocaleString()}.` : 'No backup yet.'} Save the file to Files, iCloud Drive, Google Drive or a computer. It restores on any phone or on the Clarity web app with your passphrase or recovery key.`, `${data.settings.lastBackupAt ? `Última copia de seguridad: ${new Date(data.settings.lastBackupAt).toLocaleString()}.` : 'Aún no hay copia de seguridad.'} Guarda el archivo en Archivos, iCloud Drive, Google Drive o una computadora. Se restaura en cualquier teléfono o en la app web de Clarity con tu frase de contraseña o tu clave de recuperación.`)}</T>
        <View style={{ marginTop: 12 }}>
          <Button title={tr('Save encrypted backup', 'Guardar copia de seguridad cifrada')} busy={busy} disabled={demo} onPress={() => void make()} />
          {demo && <T variant="footnote" color="textSecondary" style={{ marginTop: 6 }}>{NOT_IN_SAMPLE()}</T>}
        </View>
        {asked && (
          <View testID="backup-check" accessibilityLiveRegion="polite" style={{ marginTop: 16, gap: 8 }}>
            <T variant="headline">{tr('Check that you have the file', 'Comprueba que tienes el archivo')}</T>
            <T color="textSecondary">{tr(`Clarity can’t see whether ${asked.name} was saved or sent. Look for it where you put it, for example in Files or Google Drive.`, `Clarity no puede ver si ${asked.name} se guardó o se envió. Búscalo donde lo pusiste, por ejemplo en Archivos o Google Drive.`)}</T>
            <Button title={tr('I have the file', 'Tengo el archivo')} kind="secondary" disabled={busy} onPress={() => void confirm()} />
            <Button title={tr('It didn’t save', 'No se guardó')} kind="secondary" disabled={busy} onPress={() => { setAsked(null); setProblem(`${nothingRecorded()} ${tr('Use Save encrypted backup to try again.', 'Usa Guardar copia de seguridad cifrada para intentarlo de nuevo.')}`); }} />
          </View>
        )}
        {problem && <View testID="backup-problem" accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ marginTop: 12 }}><T>{problem}</T></View>}
      </Card>
      <Card title={tr('Restore a backup', 'Restaurar una copia de seguridad')}>
        <T color="textSecondary">{tr('Replaces everything on this phone with the backup\'s contents.', 'Reemplaza todo lo que hay en este teléfono con el contenido de la copia de seguridad.')}</T>
        <View style={{ marginTop: 12 }}><Button title={tr('Restore from file', 'Restaurar desde archivo')} kind="secondary" disabled={demo} onPress={() => setRestoring(true)} />{demo && <T variant="footnote" color="textSecondary" style={{ marginTop: 6 }}>{NOT_IN_SAMPLE()}</T>}</View>
      </Card>
      <Card title={tr('Export CSV', 'Exportar CSV')}>
        <T color="textSecondary">{tr('Readable in any spreadsheet. Not encrypted.', 'Se puede abrir en cualquier hoja de cálculo. No está cifrado.')}</T>
        <View style={{ marginTop: 12 }}>
          <Button title={tr('Export CSV', 'Exportar CSV')} kind="secondary" disabled={busy} onPress={() => Alert.alert(tr('This file is not encrypted', 'Este archivo no está cifrado'), tr('Anyone who opens it can read every transaction, amount and note. For moving your data to another device, use an encrypted backup instead.', 'Cualquiera que lo abra puede leer cada movimiento, monto y nota. Para pasar tus datos a otro dispositivo, usa una copia de seguridad cifrada.'), [
            { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
            { text: tr('Export', 'Exportar'), onPress: () => void exportCsv() },
          ])} />
        </View>
        {csv && <View testID="csv-result" accessibilityRole={csv.failed ? 'alert' : undefined} accessibilityLiveRegion={csv.failed ? 'assertive' : 'polite'} style={{ marginTop: 12 }}><T>{csv.text}</T></View>}
      </Card>
    </SubScreen>
  );
}
