import { HardDrive, KeyRound, ShieldCheck, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { WorkspaceStore } from '@clarity/data';
import { NO_SYNC_NOTICE, tr } from '@clarity/shared';
import { pickTextFile } from '../platform/files';
import { useSession } from '../state/session';
import { Button } from '../ui/Button';
import { Field, Input } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { Panel } from './Panel';
import { PassphraseFields, passphraseValid } from './Passphrase';

export function Welcome() {
  const session = useSession();
  const { c } = useTheme();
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
    return (
      <Panel step={0} footer={<><Button title={busy ? tr('Encrypting…', 'Cifrando…') : tr('Continue', 'Continuar')} busy={busy} onPress={() => void create()} /><Button title={tr('Back', 'Atrás')} kind="ghost" onPress={() => setStep('welcome')} /></>}>
        <T variant="title1" accessibilityRole="header">{tr('Create your passphrase', 'Crea tu frase de contraseña')}</T>
        <T color="textSecondary">{tr('It encrypts your data on this phone. We never see it and can\'t reset it.', 'Cifra tus datos en este teléfono. Nunca los vemos y no podemos restablecerla.')}</T>
        <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={showErrors} />
        <Check label={tr('Create a recovery key (recommended)', 'Crear una clave de recuperación (recomendado)')} hint={tr('A second key that unlocks your data if you forget the passphrase.', 'Una segunda clave que desbloquea tus datos si olvidas la frase de contraseña.')} value={withRecovery} onChange={setWithRecovery} />
        {!withRecovery && <Check label={tr('I understand that if I forget my passphrase, my data cannot be recovered by anyone.', 'Entiendo que si olvido mi frase de contraseña, nadie podrá recuperar mis datos.')} value={ack} onChange={setAck} warn />}
        {error && <T color="negative">{error}</T>}
      </Panel>
    );
  }

  return (
    <Panel footer={<><Button title={tr('Get started', 'Comenzar')} onPress={() => setStep('passphrase')} /><View style={{ flexDirection: 'row', gap: 8 }}><Button title={tr('Restore backup', 'Restaurar copia de seguridad')} kind="secondary" style={{ flex: 1 }} onPress={() => setStep('restore')} icon={<Upload size={16} color={c.text} />} /><Button title={tr('Sample data', 'Datos de ejemplo')} kind="secondary" style={{ flex: 1 }} onPress={() => void session.startDemo()} /></View></>}>
      <Image source={require('../../assets/splash-icon.png')} style={{ width: 52, height: 52, marginTop: 20 }} accessibilityIgnoresInvertColors />
      <T variant="display" accessibilityRole="header">{tr('Understand your money. Privately.', 'Entiende tu dinero. En privado.')}</T>
      <T color="textSecondary">{tr('See what you can safely spend, what\'s coming up, and where you\'ll land at the end of the month.', 'Ve cuánto puedes gastar con seguridad, lo que viene y cómo terminarás el mes.')}</T>
      <View style={{ gap: 14, marginTop: 8 }}>
        <Point icon={<HardDrive size={18} color={c.accent} />} title={tr('Your data stays on this phone.', 'Tus datos se quedan en este teléfono.')} body={tr('No account and no server holding your finances.', 'Sin cuenta y sin servidor que guarde tus finanzas.')} />
        <Point icon={<ShieldCheck size={18} color={c.accent} />} title={tr('No bank login, ever.', 'Nunca pide acceso a tu banco.')} body={tr('Add transactions yourself or import a statement file.', 'Agrega movimientos tú mismo o importa un archivo de estado de cuenta.')} />
        <Point icon={<KeyRound size={18} color={c.accent} />} title={tr('Encrypted with your passphrase.', 'Cifrado con tu frase de contraseña.')} body={tr('Unlock with Face ID or fingerprint once set up.', 'Desbloquea con Face ID o huella digital una vez configurado.')} />
      </View>
      <T variant="caption" color="textTertiary">{NO_SYNC_NOTICE}</T>
    </Panel>
  );
}

function Point({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <View style={{ marginTop: 2 }}>{icon}</View>
      <T color="textSecondary" style={{ flex: 1 }}><T style={{ fontFamily: 'Inter_600SemiBold' }}>{title} </T>{body}</T>
    </View>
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
      await session.restore(file.text, mode === 'passphrase' ? { passphrase: secret } : { recoveryKey: secret });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Panel footer={<><Button title={busy ? tr('Decrypting…', 'Descifrando…') : replacing ? tr('Replace data on this phone', 'Reemplazar los datos de este teléfono') : tr('Restore', 'Restaurar')} kind={replacing ? 'danger' : 'primary'} busy={busy} disabled={!file || !secret} onPress={() => void restore()} /><Button title={tr('Back', 'Atrás')} kind="ghost" onPress={onBack} /></>}>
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
