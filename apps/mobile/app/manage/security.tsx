import { useState } from 'react';
import { Alert, Share, Switch, View } from 'react-native';
import { RECOVERY_RESET_UI, recoveryResetError } from '@clarity/data';
import { PassphraseFields, passphraseValid } from '../../src/features/Passphrase';
import { useSession, useStore } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Field, Input } from '../../src/ui/Field';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { fontSize, useTheme } from '../../src/ui/theme';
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
    <SubScreen title="Security">
      <Card title="Biometric unlock">
        {s.biometric.available ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <T style={{ flex: 1 }}>Unlock with {s.biometric.label}</T>
            <Switch
              value={s.biometric.enabled}
              trackColor={{ true: c.accent }}
              accessibilityLabel={`Unlock with ${s.biometric.label}`}
              onValueChange={async (on) => {
                try {
                  await s.setBiometric(on);
                } catch (e) {
                  toast({ message: `Could not turn on ${s.biometric.label}: ${(e as Error).message}` });
                }
              }}
            />
          </View>
        ) : (
          <T color="textSecondary">Not available. Set up Face ID, Touch ID or a fingerprint in your phone's settings first. (In Expo Go on iPhone, Face ID requires a development build.)</T>
        )}
        <T variant="footnote" color="textSecondary" style={{ marginTop: 8 }}>A copy of the encryption key is kept in the phone's secure hardware ({'Keychain / Keystore'}) and released only after biometric verification. Your passphrase still works.</T>
      </Card>

      {!demo && <RecoveryReset />}

      <Card title="Passphrase">
        {!changing ? (
          <Button title="Change passphrase" kind="secondary" small onPress={() => setChanging(true)} />
        ) : (
          <View style={{ gap: 14 }}>
            <Field label="Current passphrase" error={error}><Input value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" /></Field>
            <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} />
            <Button title={busy ? 'Saving…' : 'Change passphrase'} busy={busy} onPress={async () => {
              setShow(true);
              if (!passphraseValid(pass, confirm)) return;
              setBusy(true);
              try {
                await store.changePassphrase(current, pass);
                toast({ message: 'Passphrase changed. Older backups still need the old passphrase or your recovery key.' });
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

      <Card title="Recovery key">
        <T color="textSecondary">{hasRecovery ? 'Set up. Creating a new one makes the old key stop working.' : 'Not set up. Without one, a forgotten passphrase means your data cannot be recovered.'}</T>
        {newKey && (
          <View style={{ marginTop: 10, gap: 8 }}>
            <T selectable style={{ fontFamily: 'Courier', fontSize: fontSize.lg, textAlign: 'center' }}>{newKey}</T>
            <Button title="Save to password manager or notes" small kind="secondary" onPress={() => void Share.share({ message: `Clarity recovery key: ${newKey}` })} />
            <T variant="footnote" color="warning">Shown only once. Save it now.</T>
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
          <Button title={hasRecovery ? 'Create new key' : 'Create key'} small kind="secondary" onPress={async () => { setNewKey(await store.regenerateRecoveryKey()); setHasRecovery(true); }} />
          {hasRecovery && <Button title="Remove" small kind="ghost" onPress={() => Alert.alert('Remove the recovery key?', 'Only your passphrase will unlock your data.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Remove', style: 'destructive', onPress: async () => { await store.removeRecoveryKey(); setHasRecovery(false); setNewKey(null); } }])} />}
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
      {!open ? (
        <View style={{ marginTop: 12 }}><Button title={RECOVERY_RESET_UI.action} small onPress={() => setOpen(true)} testID="recovery-reset-open" /></View>
      ) : (
        <View style={{ gap: 14, marginTop: 12 }}>
          <T>{RECOVERY_RESET_UI.intro}</T>
          {formError && <T color="negative" accessibilityRole="alert" testID="recovery-reset-error">{formError}</T>}
          <Field label={RECOVERY_RESET_UI.keyLabel} error={keyError}><Input value={key} onChangeText={setKey} autoCapitalize="characters" autoCorrect={false} textContentType="none" autoComplete="off" accessibilityLabel={RECOVERY_RESET_UI.keyLabel} invalid={!!keyError} autoFocus /></Field>
          <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} autoFocus={false} />
          <T variant="footnote" color="textSecondary">{RECOVERY_RESET_UI.note}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title={busy ? 'Saving…' : RECOVERY_RESET_UI.submit} busy={busy} onPress={() => void save()} testID="recovery-reset-save" />
            <Button title="Cancel" kind="ghost" onPress={() => { clear(); setOpen(false); }} />
          </View>
        </View>
      )}
    </Card>
  );
}
