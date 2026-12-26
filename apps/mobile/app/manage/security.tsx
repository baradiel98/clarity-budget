import { tr, NOT_IN_SAMPLE } from '@clarity/shared';
import { OffNote } from '../../src/ui/OffNote';
import { shareKey } from '../../src/platform/shareKey';
import { useState } from 'react';
import { Alert, Switch, View } from 'react-native';
import { RECOVERY_RESET_UI, recoveryResetError } from '@clarity/data';
import { PassphraseFields, passphraseValid } from '../../src/features/Passphrase';
import { useSession, useStore } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Field, Input } from '../../src/ui/Field';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { fontSize, useTheme } from '../../src/ui/theme';
import { Unfold } from '../../src/ui/Unfold';
import { useToast } from '../../src/ui/Toast';

export default function Security() {
  const s = useSession();
  const { store, demo } = useStore();
  const { c } = useTheme();
  const toast = useToast();
  const [changing, setChanging] = useState(false);
  const [current, setCurrent] = useState('');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [hasRecovery, setHasRecovery] = useState(store.hasRecoveryKey);
  const [newKey, setNewKey] = useState<string | null>(null);

  return (
    <SubScreen title={tr('Security', 'Seguridad')}>
      {!demo && <Card title={tr('Biometric unlock', 'Desbloqueo biométrico')}>
        {s.biometric.available ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1 }}>{tr(`Unlock with ${s.biometric.label}`, `Desbloquear con ${s.biometric.label}`)}</T>
            <Switch
              value={s.biometric.enabled}
              trackColor={{ true: c.accent }}
              accessibilityLabel={tr(`Unlock with ${s.biometric.label}`, `Desbloquear con ${s.biometric.label}`)}
              onValueChange={async (on) => {
                try {
                  if ((await s.setBiometric(on)) === false && !on) toast({ message: tr(`Could not turn off ${s.biometric.label}: the phone kept the saved key, so it is still on. Try again.`, `No se pudo desactivar ${s.biometric.label}: el teléfono conservó la clave guardada, así que sigue activado. Inténtalo de nuevo.`) });
                } catch (e) {
                  toast({ message: tr(`Could not turn on ${s.biometric.label}: ${(e as Error).message}`, `No se pudo activar ${s.biometric.label}: ${(e as Error).message}`) });
                }
              }}
            />
          </View>
        ) : (
          <T color="textSecondary">{tr('Not available. Set up Face ID, Touch ID or a fingerprint in your phone\'s settings first. (In Expo Go on iPhone, Face ID requires a development build.)', 'No disponible. Primero configura Face ID, Touch ID o una huella digital en los ajustes del teléfono. (En Expo Go en iPhone, Face ID requiere una compilación de desarrollo.)')}</T>
        )}
        <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>{tr(`A copy of the encryption key is kept in the phone's secure hardware (${'Keychain / Keystore'}) and released only after biometric verification. Your passphrase still works.`, `Se guarda una copia de la clave de cifrado en el hardware seguro del teléfono (${'Keychain / Keystore'}) y solo se libera tras la verificación biométrica. Tu frase de contraseña sigue funcionando.`)}</T>
      </Card>}

      {!demo && <RecoveryReset />}

      <Card title={tr('Passphrase', 'Frase de contraseña')}>
        <OffNote on={demo} testID="off-passphrase">{NOT_IN_SAMPLE()}</OffNote>
        {!changing ? (
          <Button title={tr('Change passphrase', 'Cambiar frase de contraseña')} kind="secondary" small disabled={demo} onPress={() => setChanging(true)} />
        ) : (
          <View style={{ gap: 14 }}>
            <Field label={tr('Current passphrase', 'Frase de contraseña actual')} error={error}><Input value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" /></Field>
            <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} />
            <Button title={busy ? tr('Saving…', 'Guardando…') : tr('Change passphrase', 'Cambiar frase de contraseña')} busy={busy} onPress={async () => {
              setShow(true);
              if (!passphraseValid(pass, confirm)) return;
              setBusy(true);
              try {
                await store.changePassphrase(current, pass);
                toast({ message: tr('Passphrase changed. Older backups still need the old passphrase or your recovery key.', 'Se cambió la frase de contraseña. Las copias de seguridad anteriores aún necesitan la frase anterior o tu clave de recuperación.') });
                setChanging(false);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }} />
          </View>
        )}
      </Card>

      <Card title={tr('Recovery key', 'Clave de recuperación')}>
        <T color="textSecondary">{hasRecovery ? tr('Set up. Creating a new one makes the old key stop working.', 'Configurada. Crear una nueva hace que la anterior deje de funcionar.') : tr('Not set up. Without one, a forgotten passphrase means your data cannot be recovered.', 'Sin configurar. Sin ella, si olvidas tu frase de contraseña, tus datos no se podrán recuperar.')}</T>
        {newKey && (
          <View style={{ marginTop: 10, gap: 8 }}>
            <T selectable style={{ fontFamily: 'Courier', fontSize: fontSize.lg, textAlign: 'center' }}>{newKey}</T>
            <Button title={tr('Save to password manager or notes', 'Guardar en el gestor de contraseñas o en notas')} small kind="secondary" onPress={() => void shareKey(newKey)} />
            <T variant="footnote" color="warning">{tr('Shown only once. Save it now.', 'Se muestra solo una vez. Guárdala ahora.')}</T>
          </View>
        )}
        <OffNote on={demo} testID="off-key">{NOT_IN_SAMPLE()}</OffNote>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button title={hasRecovery ? tr('Create new key', 'Crear clave nueva') : tr('Create key', 'Crear clave')} small kind="secondary" disabled={demo} onPress={async () => { setNewKey(await store.regenerateRecoveryKey()); setHasRecovery(true); }} />
          {hasRecovery && <Button title={tr('Remove', 'Quitar')} small kind="ghost" onPress={() => Alert.alert(tr('Remove the recovery key?', '¿Quitar la clave de recuperación?'), tr('Only your passphrase will unlock your data.', 'Solo tu frase de contraseña desbloqueará tus datos.'), [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: tr('Remove', 'Quitar'), style: 'destructive', onPress: async () => { await store.removeRecoveryKey(); setHasRecovery(false); setNewKey(null); } }])} />}
        </View>
      </Card>
    </SubScreen>
  );
}

/**
 * Phase 8B: only while the store says this session was unlocked with the recovery key; the store checks again and
 * needs the recovery key re-entered before anything changes. The secrets live only in this component's state.
 */
function RecoveryReset() {
  const { store } = useStore();
  const toast = useToast();
  const [available, setAvailable] = useState(store.unlockedWithRecoveryKey);
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!available) return null;
  const clear = () => { setKey(''); setPass(''); setConfirm(''); setShow(false); setKeyError(null); setFormError(null); };
  const save = async () => {
    setShow(true);
    setKeyError(null);
    setFormError(null);
    if (!key.trim()) { setKeyError(RECOVERY_RESET_UI.keyMissing); return; }
    if (!passphraseValid(pass, confirm)) return;
    setBusy(true);
    try {
      await store.resetPassphraseWithRecoveryKey(key, pass);
      clear();
      setOpen(false);
      setAvailable(store.unlockedWithRecoveryKey);
      toast({ message: RECOVERY_RESET_UI.success });
    } catch (e) {
      const r = recoveryResetError(e);
      if (r.field === 'key') { setKey(''); setKeyError(r.message); } else setFormError(r.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title={RECOVERY_RESET_UI.rowTitle}>
      <T color="textSecondary">{RECOVERY_RESET_UI.rowHint}</T>
      {!open && <View style={{ marginTop: 12 }}><Button title={RECOVERY_RESET_UI.action} small onPress={() => setOpen(true)} testID="recovery-reset-open" /></View>}
      <Unfold open={open}>{() => (
        <View style={{ gap: 14, marginTop: 12 }}>
          <T>{RECOVERY_RESET_UI.intro}</T>
          {formError && <T color="negative" accessibilityRole="alert" testID="recovery-reset-error">{formError}</T>}
          <Field label={RECOVERY_RESET_UI.keyLabel} error={keyError}><Input value={key} onChangeText={setKey} autoCapitalize="characters" autoCorrect={false} textContentType="none" autoComplete="off" accessibilityLabel={RECOVERY_RESET_UI.keyLabel} invalid={!!keyError} autoFocus /></Field>
          <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} autoFocus={false} />
          <T variant="footnote" color="textSecondary">{RECOVERY_RESET_UI.note}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={busy ? tr('Saving…', 'Guardando…') : RECOVERY_RESET_UI.submit} busy={busy} onPress={() => void save()} testID="recovery-reset-save" />
            <Button title={tr('Cancel', 'Cancelar')} kind="ghost" onPress={() => { clear(); setOpen(false); }} />
          </View>
        </View>
      )}</Unfold>
    </Card>
  );
}
