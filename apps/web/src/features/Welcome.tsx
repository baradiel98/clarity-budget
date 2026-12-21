import { HardDrive, KeyRound, ShieldCheck, Upload } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceStore } from '@clarity/data';
import { NO_SYNC_NOTICE, tr } from '@clarity/shared';
import { useSession } from '../state/session';
import { pickFile } from '../platform/files';
import { Field } from '../ui/Field';
import { PassphraseFields, passphraseValid } from './Passphrase';
import { Spinner } from '../ui/Spinner';

type Step = 'welcome' | 'passphrase' | 'restore';

export function Welcome() {
  const session = useSession();
  const [step, setStep] = useState<Step>('welcome');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [withRecovery, setWithRecovery] = useState(true);
  const [ackNoRecovery, setAckNoRecovery] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (step === 'restore') return <Restore onBack={() => setStep('welcome')} />;

  if (step === 'passphrase') {
    const create = async () => {
      setShowErrors(true);
      if (!passphraseValid(pass, confirm) || (!withRecovery && !ackNoRecovery)) return;
      setBusy(true);
      setError(null);
      try {
        // On success the session switches to the unlocked app, which continues onboarding.
        await session.createVault(pass, withRecovery);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    };
    return (
      <div className="center-screen">
        <form className="panel" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <div className="steps" aria-hidden><span className="on" /><span /><span /><span /><span /></div>
          <h1 className="t-title1">{tr('Create your passphrase', 'Crea tu frase de contraseña')}</h1>
          <p className="muted t-callout">{tr('It encrypts your data on this device. We never see it and can\'t reset it.', 'Cifra tus datos en este dispositivo. Nunca la vemos y no la podemos restablecer.')}</p>
          <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={showErrors} />
          <div className="stack" style={{ marginTop: 20 }}>
            <label className="check">
              <input type="checkbox" checked={withRecovery} onChange={(e) => setWithRecovery(e.target.checked)} />
              <span>
                <strong>{tr('Create a recovery key', 'Crea una clave de recuperación')}</strong> {tr('(recommended)', '(recomendado)')}
                <br />
                <span className="hint">{tr('A second key that unlocks your data if you forget the passphrase.', 'Una segunda clave que desbloquea tus datos si olvidas la frase de contraseña.')}</span>
              </span>
            </label>
            {!withRecovery && (
              <label className="check callout warn">
                <input type="checkbox" checked={ackNoRecovery} onChange={(e) => setAckNoRecovery(e.target.checked)} />
                <span>{tr('I understand that if I forget my passphrase, my data cannot be recovered by anyone.', 'Entiendo que si olvido mi frase de contraseña, nadie podrá recuperar mis datos.')}</span>
              </label>
            )}
            {error && <div className="error-text">{error}</div>}
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-ghost" onClick={() => setStep('welcome')}>{tr('Back', 'Atrás')}</button>
            <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy}>{busy ? <><Spinner /> {tr('Encrypting…', 'Cifrando…')}</> : tr('Continue', 'Continuar')}</button>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="center-screen">
      <div className="panel">
        <img className="logo" src="/favicon.svg" alt="" />
        <h1 className="t-display" style={{ margin: 0 }}>{tr('Understand your money. Privately.', 'Entiende tu dinero. En privado.')}</h1>
        <p className="muted" style={{ marginTop: 10 }}>{tr('See what you can safely spend, what\'s coming up, and where you\'ll land at the end of the month.', 'Ve cuánto puedes gastar con seguridad, lo que viene y cómo terminarás el mes.')}</p>
        {session.notice && <p className="callout" role="status" data-testid="welcome-notice">{session.notice}</p>}
        <div className="privacy-points">
          <div><HardDrive size={18} /><span><strong>{tr('Your data stays on this device.', 'Tus datos se quedan en este dispositivo.')}</strong> {tr('There is no account and no server holding your finances.', 'No hay cuenta ni servidor con tus finanzas.')}</span></div>
          <div><ShieldCheck size={18} /><span><strong>{tr('No bank login, ever.', 'Nunca pide acceso a tu banco.')}</strong> {tr('Add transactions yourself or import a statement file.', 'Agrega movimientos tú mismo o importa un archivo de estado de cuenta.')}</span></div>
          <div><KeyRound size={18} /><span><strong>{tr('Encrypted with your passphrase.', 'Cifrado con tu frase de contraseña.')}</strong> {tr('Only you can unlock it.', 'Solo tú puedes desbloquearlo.')}</span></div>
        </div>
        <p className="hint">{NO_SYNC_NOTICE}</p>
        <div className="stack" style={{ marginTop: 20 }}>
          <button className="btn btn-primary btn-lg btn-block" onClick={() => setStep('passphrase')}>{tr('Get started', 'Comenzar')}</button>
          <div className="row welcome-more">
            <button className="btn btn-secondary btn-block" onClick={() => setStep('restore')}><Upload size={16} /> {tr('Restore a backup', 'Restaurar una copia de seguridad')}</button>
            <button className="btn btn-secondary btn-block" onClick={() => void session.startDemo()}>{tr('Explore sample data', 'Explorar datos de ejemplo')}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Restore({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const [file, setFile] = useState<{ name: string; text: string; info: ReturnType<typeof WorkspaceStore.inspectBackup> } | null>(null);
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setError(null);
    const f = await pickFile('.claritybackup,application/json');
    if (!f) return;
    try {
      const text = await f.text();
      setFile({ name: f.name, text, info: WorkspaceStore.inspectBackup(text) });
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
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="center-screen">
      <form className="panel" onSubmit={(e) => { e.preventDefault(); void restore(); }}>
        <h1 className="t-title1">{tr('Restore a backup', 'Restaurar una copia de seguridad')}</h1>
        <p className="muted t-callout">{tr('Choose a', 'Elige un archivo')} <code>.claritybackup</code> {tr('file made on this or another device (web, iPhone or Android).', 'hecho en este u otro dispositivo (web, iPhone o Android).')}</p>
        {!file ? (
          <button type="button" className="btn btn-secondary btn-block" onClick={() => void choose()}><Upload size={16} /> {tr('Choose backup file', 'Elegir archivo de copia de seguridad')}</button>
        ) : (
          <div className="stack">
            <div className="callout">
              <strong>{file.name}</strong>
              <br />
              {tr('Made', 'Hecha el')} {new Date(file.info.createdAt).toLocaleString()} {tr('on', 'en')} {file.info.appPlatform} · {file.info.rowCount} {tr('encrypted records', 'registros cifrados')}
            </div>
            {file.info.hasRecoveryKey && (
              <div className="segmented block" role="group" aria-label={tr('Unlock with', 'Desbloquear con')}>
                <button type="button" aria-pressed={mode === 'passphrase'} onClick={() => setMode('passphrase')}>{tr('Passphrase', 'Frase de contraseña')}</button>
                <button type="button" aria-pressed={mode === 'recovery'} onClick={() => setMode('recovery')}>{tr('Recovery key', 'Clave de recuperación')}</button>
              </div>
            )}
            <Field label={mode === 'passphrase' ? tr('Passphrase used when the backup was made', 'Frase de contraseña usada cuando se hizo la copia') : tr('Recovery key', 'Clave de recuperación')}>
              {(id) => <input id={id} className="input" type={mode === 'passphrase' ? 'password' : 'text'} value={secret} onChange={(e) => setSecret(e.target.value)} autoFocus autoComplete="off" />}
            </Field>
          </div>
        )}
        {error && <p className="error-text" role="alert">{error}</p>}
        <div className="dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onBack}>{tr('Back', 'Atrás')}</button>
          <button type="submit" className="btn btn-primary" disabled={!file || !secret || busy} aria-busy={busy}>{busy ? <><Spinner /> {tr('Decrypting…', 'Descifrando…')}</> : tr('Restore', 'Restaurar')}</button>
        </div>
      </form>
    </div>
  );
}
