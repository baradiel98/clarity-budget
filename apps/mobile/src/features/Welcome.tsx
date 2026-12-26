import { LockKeyhole } from 'lucide-react-native';
import { useState } from 'react';
import { Alert, Animated, Image, Pressable, useWindowDimensions, View } from 'react-native';
import { WorkspaceStore } from '@clarity/data';
import { checkPassphrase } from '@clarity/security';
import { NO_SYNC_NOTICE, tr, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../ui/OffNote';
import { pickTextFile } from '../platform/files';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { Field, Input } from '../ui/Field';
import { useFollow } from '../ui/motion';
import { Orb } from '../ui/Orb';
import { Segmented } from '../ui/Segmented';
import { useSystemBack } from '../ui/systemBack';
import { T } from '../ui/Text';
import { BrandTheme, useTheme } from '../ui/theme';
import { FoldArrow, Unfold } from '../ui/Unfold';
import { Body, EntryPage, Go, Horizon, Pane, Row, SwitchRow } from './EntryStep';
import { Panel } from './Panel';
import { PassphraseFields, passphraseValid } from './Passphrase';
import { WelcomePreview } from './WelcomePreview';

/** Phase 29 (as the website): the starter page and its restore step, in the brand's blue. The passphrase is the first setup page (Phase 45). */
export function Welcome() {
  return <BrandTheme><Steps /></BrandTheme>;
}

function Steps() {
  const session = useSession();
  const { c, scheme } = useTheme();
  const low = useWindowDimensions().height < 700; // the smallest phones: a little tighter, so the note under the sun shows
  const [how, setHow] = useState(false);
  const [step, setStep] = useState<'welcome' | 'passphrase' | 'restore'>('welcome');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [withRecovery, setWithRecovery] = useState(true);
  const [ack, setAck] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (step === 'restore') return <Restore onBack={() => setStep('welcome')} />;

  if (step === 'passphrase') {
    const create = async () => {
      setShowErrors(true);
      if (!passphraseValid(pass, confirm) || (!withRecovery && !ack)) return;
      setBusy(true);
      try {
        await session.createVault(pass, withRecovery);
      } catch (e) {
        setError((e as Error).message);
        setBusy(false);
      }
    };
    // the sun comes up as the passphrase gets stronger, and says so once it is good enough
    const check = checkPassphrase(pass);
    return (
      <EntryPage step={1} busy={busy} error={error} onBack={() => setStep('welcome')} title={tr('Create your passphrase', 'Crea tu frase de contraseña')} sub={tr('It encrypts your data on this phone. We never see it and can\'t reset it.', 'Cifra tus datos en este teléfono. Nunca los vemos y no podemos restablecerla.')}
        foot={<Go title={busy ? tr('Encrypting…', 'Cifrando…') : tr('Continue', 'Continuar')} busy={busy} onPress={() => void create()} />}>
        <Body>
          <Pane>
            <PassphraseFields entry pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={showErrors} />
            <SwitchRow label={tr('Create a recovery key (recommended)', 'Crear una clave de recuperación (recomendado)')} hint={tr('A second key that unlocks your data if you forget the passphrase.', 'Una segunda clave que desbloquea tus datos si olvidas la frase de contraseña.')} value={withRecovery} onChange={setWithRecovery} />
          </Pane>
          {!withRecovery && <Pane><Row first><Check label={tr('I understand that if I forget my passphrase, my data cannot be recovered by anyone.', 'Entiendo que si olvido mi frase de contraseña, nadie podrá recuperar mis datos.')} value={ack} onChange={setAck} /></Row></Pane>}
        </Body>
        <StrengthSun score={check.ok ? check.score : 0} says={check.ok ? check.message : ''} />
      </EntryPage>
    );
  }

  return (
    <Panel footer={(
      <>
        <Button title={tr('Get started', 'Comenzar')} onPress={() => setStep('passphrase')} style={{ minHeight: low ? 48 : 52, borderRadius: 26 }} />
        <Button title={tr('Explore sample data', 'Explorar datos de ejemplo')} kind="secondary" onPress={() => void session.startDemo()} style={{ minHeight: low ? 48 : 52, borderRadius: 26, borderWidth: 1, borderColor: scheme === 'dark' ? 'rgba(255, 255, 255, 0.16)' : 'rgba(255, 255, 255, 0.7)' }} />
      </>
    )}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 44, marginTop: -12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Image source={require('../../assets/icon.png')} style={{ width: 36, height: 36, borderRadius: 9 }} accessibilityIgnoresInvertColors accessibilityElementsHidden importantForAccessibility="no" />
          <T style={{ fontSize: 19, lineHeight: 26, letterSpacing: -0.4, fontFamily: 'Inter_700Bold' }}>Clarity</T>
        </View>
        <Pressable accessibilityRole="button" onPress={() => setStep('restore')} style={{ flexShrink: 1, minHeight: 44, justifyContent: 'center' }}>
          <T style={{ fontSize: 15, lineHeight: 19, textAlign: 'right', fontFamily: 'Inter_600SemiBold' }}>{tr('Restore a backup', 'Restaurar una copia de seguridad')}</T>
        </Pressable>
      </View>
      {/* Phase 34, as the website: the words, then the sun on the open sky; the two ways in stay at the bottom */}
      <View style={{ flexGrow: 1, justifyContent: 'center', gap: low ? 4 : 14, marginTop: low ? -18 : 0 }}>
        <View style={{ gap: low ? 4 : 8 }}>
          <T variant="display" accessibilityRole="header" maxFontSizeMultiplier={1.2} style={{ fontSize: low ? 30 : 36, lineHeight: low ? 33 : 40, letterSpacing: -1.4, textAlign: 'center', fontFamily: 'Inter_700Bold' }}>{tr('Understand your money. Privately.', 'Entiende tu dinero. En privado.')}</T>
          <T color="textSecondary" style={{ fontSize: low ? 16 : 17, lineHeight: low ? 21 : 24, paddingHorizontal: 16, textAlign: 'center' }}>{tr('See what’s safe to spend and what’s coming next.', 'Ve cuánto puedes gastar y lo que viene.')}</T>
        </View>
        <WelcomePreview low={low} />
        <View>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: how }} onPress={() => setHow((x) => !x)} testID="welcome-privacy" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            <LockKeyhole size={18} color={c.text} />
            <T style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>{tr('Encrypted on this phone. No account, no bank login.', 'Cifrado en este teléfono. Sin cuenta ni acceso a tu banco.')}</T>
            <FoldArrow open={how} color={c.text} />
          </Pressable>
          <Unfold open={how}>{() => (
            <View style={{ gap: 8, paddingLeft: 28, paddingTop: 4 }}>
              {[tr('No server holds your finances.', 'Ningún servidor guarda tus finanzas.'), tr('Add transactions yourself or import a statement file.', 'Agrega movimientos tú mismo o importa un archivo de estado de cuenta.'),
                `${tr('Encrypted with your passphrase.', 'Cifrado con tu frase de contraseña.')} ${tr('Unlock with Face ID or fingerprint once set up.', 'Desbloquea con Face ID o huella digital una vez configurado.')}`, NO_SYNC_NOTICE].map((t) => <T key={t} color="textSecondary" style={{ fontSize: 15, lineHeight: 21 }}>{t}</T>)}
            </View>
          )}</Unfold>
        </View>
      </View>
    </Panel>
  );
}

/** Under the horizon until the passphrase is good enough; then it rises with every step of strength. */
function StrengthSun({ score, says }: { score: number; says: string }) {
  const lift = useFollow(score ? 0.45 + score * 0.14 : 0, { native: true, duration: 700 });
  return (
    <Horizon height={184} from="bottom">
      <Animated.View style={{ marginBottom: -250, transform: [{ translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, -118] }) }] }}>
        <Orb size={300} inside={{ justifyContent: 'flex-start', paddingTop: 58 }}><T maxFontSizeMultiplier={1.1} accessibilityLiveRegion="polite" style={{ maxWidth: 200, minHeight: 25, textAlign: 'center', fontSize: 19, lineHeight: 25, fontFamily: 'Inter_600SemiBold' }}>{says}</T></Orb>
      </Animated.View>
    </Horizon>
  );
}

export function Check({ label, hint, value, onChange, warn }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; warn?: boolean }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: value }} onPress={() => onChange(!value)} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: warn ? 12 : 0, borderRadius: 12, backgroundColor: warn ? c.warningSoft : 'transparent' }}>
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: value ? c.accent : c.borderStrong, backgroundColor: value ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {value && <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c.accentText }} />}
      </View>
      <View style={{ flex: 1 }}>
        <T color={warn ? 'warning' : 'text'}>{label}</T>
        {hint && <T variant="footnote" color="textTertiary">{hint}</T>}
      </View>
    </Pressable>
  );
}

export function Restore({ onBack, replacing }: { onBack: () => void; replacing?: boolean }) {
  const session = useSession();
  const [file, setFile] = useState<{ name: string; text: string; info: ReturnType<typeof WorkspaceStore.inspectBackup> } | null>(null);
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useSystemBack(replacing ? undefined : onBack, busy); // replacing: a screen of its own in Settings
  const choose = async () => {
    setError(null);
    try {
      const f = await pickTextFile(['application/json', 'application/octet-stream', '*/*']);
      if (f) setFile({ name: f.name, text: f.text, info: WorkspaceStore.inspectBackup(f.text) });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const restore = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const keyGone = await session.restore(file.text, mode === 'passphrase' ? { passphrase: secret } : { recoveryKey: secret });
      if (keyGone === false) Alert.alert(tr('Your backup was restored', 'Se restauró tu copia de seguridad'), tr('The phone did not remove the key saved for biometric unlock of the data that was replaced. Clarity will not use it, and will try to remove it again each time it opens.', 'El teléfono no quitó la clave guardada para el desbloqueo biométrico de los datos reemplazados. Clarity no la usará e intentará quitarla de nuevo cada vez que se abra.'));
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Panel footer={<><OffNote on={!file || !secret} keep testID="restore-why" align="center">{!file ? WHY_OFF.backupFile() : mode === 'recovery' ? WHY_OFF.backupKey() : WHY_OFF.backupPassphrase()}</OffNote><Button title={busy ? tr('Decrypting…', 'Descifrando…') : replacing ? tr('Replace data on this phone', 'Reemplazar los datos de este teléfono') : tr('Restore', 'Restaurar')} kind={replacing ? 'danger' : 'primary'} busy={busy} disabled={!file || !secret} onPress={() => void restore()} /><Button title={tr('Back', 'Atrás')} kind="ghost" onPress={onBack} /></>}>
      <T variant="title1" accessibilityRole="header">{tr('Restore a backup', 'Restaurar una copia de seguridad')}</T>
      <T color="textSecondary">{tr('Choose a .claritybackup file made on this phone, another phone, or the Clarity web app.', 'Elige un archivo .claritybackup hecho en este teléfono, en otro teléfono o en la app web de Clarity.')}</T>
      {replacing && <T color="warning">{tr('Everything currently on this phone will be replaced by the backup.', 'Todo lo que hay ahora en este teléfono se reemplazará con la copia de seguridad.')}</T>}
      {!file ? (
        <Button title={tr('Choose backup file', 'Elegir archivo de copia de seguridad')} kind="secondary" onPress={() => void choose()} />
      ) : (
        <View style={{ gap: 12 }}>
          <T variant="callout"><T style={{ fontFamily: 'Inter_600SemiBold' }}>{file.name}</T>{'\n'}{tr('Made', 'Hecha el')} {new Date(file.info.createdAt).toLocaleString()} {tr('on', 'en')} {file.info.appPlatform}</T>
          {file.info.hasRecoveryKey && <Segmented label={tr('Unlock with', 'Desbloquear con')} value={mode} onChange={setMode} options={[{ value: 'passphrase', label: tr('Passphrase', 'Frase de contraseña') }, { value: 'recovery', label: tr('Recovery key', 'Clave de recuperación') }]} />}
          <Field label={mode === 'passphrase' ? tr('Passphrase used when the backup was made', 'Frase de contraseña usada cuando se hizo la copia') : tr('Recovery key', 'Clave de recuperación')}>
            <Input value={secret} onChangeText={setSecret} secureTextEntry={mode === 'passphrase'} autoCapitalize={mode === 'recovery' ? 'characters' : 'none'} autoCorrect={false} />
          </Field>
        </View>
      )}
      {error && <T color="negative" accessibilityRole="alert">{error}</T>}
    </Panel>
  );
}
