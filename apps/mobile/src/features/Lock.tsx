import { tr } from '@clarity/shared';
import { Fingerprint, ScanFace } from 'lucide-react-native';
import { RECOVERY_RESET_UI } from '@clarity/data';
import { useEffect, useState } from 'react';
import { Alert, Image, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSession, type Session } from '../state/session';
import { Button, LinkButton } from '../ui/Button';
import { Field, Input } from '../ui/Field';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { Panel } from './Panel';

export function LockScreen() {
  const s = useSession();
  const { c } = useTheme();
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const tryBiometric = async () => {
    const r = await s.unlockWithBiometric();
    if (r === 'unavailable') setError(tr(`${s.biometric.label} unlock is no longer available. Use your passphrase, then turn it on again in Settings.`, `El desbloqueo con ${s.biometric.label} ya no está disponible. Usa tu frase de contraseña y luego vuelve a activarlo en Ajustes.`));
  };
  useEffect(() => {
    if (s.biometric.enabled) void tryBiometric();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const unlock = async () => {
    setBusy(true);
    setError(null);
    try {
      await s.unlock(mode === 'passphrase' ? { passphrase: secret } : { recoveryKey: secret });
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError((e as Error).message);
      setSecret('');
      setBusy(false);
    }
  };
  const BioIcon = s.biometric.label === 'Face ID' || s.biometric.label === 'face unlock' ? ScanFace : Fingerprint;
  return (
    <Panel
      footer={
        <>
          <Button title={busy ? tr('Unlocking…', 'Desbloqueando…') : tr('Unlock', 'Desbloquear')} busy={busy} disabled={!secret} onPress={() => void unlock()} />
          {s.biometric.enabled && <Button title={tr(`Use ${s.biometric.label}`, `Usar ${s.biometric.label}`)} kind="secondary" icon={<BioIcon size={18} color={c.text} />} onPress={() => void tryBiometric()} />}
        </>
      }
    >
      <Image source={require('../../assets/splash-icon.png')} style={{ width: 48, height: 48, marginTop: 20 }} />
      <T variant="title1" accessibilityRole="header">{tr('Welcome back', 'Hola de nuevo')}</T>
      <T color="textSecondary">{tr(`Your data is encrypted on this phone. Enter your ${mode === 'passphrase' ? 'passphrase' : 'recovery key'} to unlock it.`, `Tus datos están cifrados en este teléfono. Escribe tu ${mode === 'passphrase' ? 'frase de contraseña' : 'clave de recuperación'} para desbloquearlos.`)}</T>
      <Field label={mode === 'passphrase' ? tr('Passphrase', 'Frase de contraseña') : tr('Recovery key', 'Clave de recuperación')} error={error}>
        <Input value={secret} onChangeText={setSecret} secureTextEntry={mode === 'passphrase'} autoCapitalize={mode === 'recovery' ? 'characters' : 'none'} autoCorrect={false} textContentType={mode === 'passphrase' ? 'password' : 'none'} onSubmitEditing={() => void unlock()} returnKeyType="go" invalid={!!error} />
      </Field>
      {mode === 'recovery' && <T variant="footnote" color="textSecondary" testID="recovery-reset-hint">{RECOVERY_RESET_UI.lockHint}</T>}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <LinkButton title={mode === 'passphrase' ? tr('Use recovery key instead', 'Usar la clave de recuperación') : tr('Use passphrase instead', 'Usar la frase de contraseña')} onPress={() => { setMode(mode === 'passphrase' ? 'recovery' : 'passphrase'); setSecret(''); setError(null); }} />
        <LinkButton
          title={tr('Lost both?', '¿Perdiste ambas?')}
          color="textSecondary"
          onPress={() =>
            Alert.alert(
              tr('If you lost your passphrase and recovery key', 'Si perdiste tu frase de contraseña y tu clave de recuperación'),
              tr('Your data is encrypted with keys only you hold. Without them, no one, including us, can unlock it. If you have a backup file and remember the passphrase used to make it, delete this data and restore the backup.', 'Tus datos están cifrados con claves que solo tú tienes. Sin ellas, nadie, ni siquiera nosotros, puede desbloquearlos. Si tienes un archivo de copia de seguridad y recuerdas la frase de contraseña con que se hizo, elimina estos datos y restaura la copia.'),
              [{ text: tr('Back', 'Atrás'), style: 'cancel' }, { text: tr('Delete data and start over', 'Eliminar datos y empezar de nuevo'), style: 'destructive', onPress: () => confirmWipe(s.wipe) }],
            )
          }
        />
      </View>
    </Panel>
  );
}

/** Phase 12B: says how the deletion ended, unless all of it is gone (the welcome screen shows that). */
async function runWipe(wipe: Session['wipe']) {
  const r = await wipe().catch(() => 'failed' as const);
  if (r === 'incomplete') {
    Alert.alert(
      tr('Deleted, except for a temporary file', 'Se eliminó, excepto un archivo temporal'),
      tr('Your data and its encryption keys were deleted from this phone. Clarity could not remove a temporary file it had made, such as an exported copy. It will try again each time it opens. To remove it now, delete the Clarity app from this phone.', 'Tus datos y sus claves de cifrado se eliminaron de este teléfono. Clarity no pudo quitar un archivo temporal que había creado, como una copia exportada. Lo intentará de nuevo cada vez que se abra. Para quitarlo ahora, elimina la app Clarity de este teléfono.'),
    );
  } else if (r === 'key_left') {
    Alert.alert(
      tr('Deleted, except for the biometric key', 'Se eliminó, excepto la clave biométrica'),
      tr('Your data was deleted from this phone, but the phone did not remove the key Clarity saved for biometric unlock. There is no data left on this phone for it to open. Clarity will try to remove it again each time it opens.', 'Tus datos se eliminaron de este teléfono, pero el teléfono no quitó la clave que Clarity guardó para el desbloqueo biométrico. Ya no quedan datos en este teléfono que pueda abrir. Clarity intentará quitarla de nuevo cada vez que se abra.'),
    );
  } else if (r === 'failed') {
    Alert.alert(tr('Nothing was deleted', 'No se eliminó nada'), tr('Clarity could not delete the data on this phone. Try again.', 'Clarity no pudo eliminar los datos de este teléfono. Inténtalo de nuevo.'));
  } else if (r === 'changed') {
    Alert.alert(tr('Nothing was deleted', 'No se eliminó nada'), tr('The data on this phone had changed. Check what is shown now, then try again if you still want to delete it.', 'Los datos de este teléfono habían cambiado. Revisa lo que se muestra ahora e inténtalo de nuevo si todavía quieres eliminarlos.'));
  }
}

export function confirmWipe(wipe: Session['wipe']) {
  Alert.alert(tr('Delete all data on this phone?', '¿Eliminar todos los datos de este teléfono?'), tr('This destroys the encryption keys stored with your data, deletes the database, and then removes the key saved for biometric unlock. The remaining data cannot be decrypted by anyone. Backup files you saved elsewhere are not affected.', 'Esto destruye las claves de cifrado guardadas con tus datos, elimina la base de datos y luego quita la clave guardada para el desbloqueo biométrico. Nadie podrá descifrar los datos restantes. Las copias de seguridad que guardaste en otro lugar no se ven afectadas.'), [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: tr('Delete permanently', 'Eliminar para siempre'), style: 'destructive', onPress: () => void runWipe(wipe) },
  ]);
}
