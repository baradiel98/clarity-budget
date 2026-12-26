import { ChevronDown, LockKeyhole, Upload } from 'lucide-react';
import { useState, type CSSProperties } from 'react';
import { WorkspaceStore } from '@clarity/data';
import { tr, WHY_OFF } from '@clarity/shared';
import { UNLOCK_LEFT_AFTER_RESTORE, useSession } from '../state/session';
import { OffNote } from '../ui/OffNote';
import { useToast } from '../ui/Toast';
import { pickFile } from '../platform/files';
import { checkPassphrase } from '@clarity/security';
import { Field } from '../ui/Field';
import { Orb } from '../ui/Orb';
import { PassphraseFields, passphraseValid } from './Passphrase';
import { Spinner } from '../ui/Spinner';
import { EntryTop } from './EntryStep';
import { useFacts, WelcomeFacts } from './WelcomeFacts';
import { WelcomePreview } from './WelcomePreview';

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
  const facts = useFacts();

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
    // the sun comes up as the passphrase gets stronger, and says so once it is good enough
    const check = checkPassphrase(pass);
    return (
      <form className={`en en-pass ${check.ok ? 'ok' : ''}`} data-unsaved={pass || confirm ? 'reload' : undefined} onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <EntryTop step={1} onBack={() => setStep('welcome')} />
        <div className="en-w en-head">
          <h1>{tr('Create your passphrase', 'Crea tu frase de contraseña')}</h1>
          <p>{tr('It encrypts your data on this device. We never see it and can\'t reset it.', 'Cifra tus datos en este dispositivo. Nunca la vemos y no la podemos restablecer.')}</p>
        </div>
        <div className="en-w en-body">
          <div className="en-card">
            <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={showErrors} reveal />
            <label className="en-row">
              <span>{tr('Create a recovery key', 'Crea una clave de recuperación')} {tr('(recommended)', '(recomendado)')}<small>{tr('A second key that unlocks your data if you forget the passphrase.', 'Una segunda clave que desbloquea tus datos si olvidas la frase de contraseña.')}</small></span>
              <input type="checkbox" className="en-sw" checked={withRecovery} onChange={(e) => setWithRecovery(e.target.checked)} />
            </label>
          </div>
          {!withRecovery && (
            <label className="check callout warn">
              <input type="checkbox" checked={ackNoRecovery} onChange={(e) => setAckNoRecovery(e.target.checked)} />
              <span>{tr('I understand that if I forget my passphrase, my data cannot be recovered by anyone.', 'Entiendo que si olvido mi frase de contraseña, nadie podrá recuperar mis datos.')}</span>
            </label>
          )}
          {error && <div className="error-text" role="alert">{error}</div>}
        </div>
        <div className="en-sky en-rise" style={{ '--lift': check.ok ? 0.45 + check.score * 0.14 : 0 } as CSSProperties}><Orb>{check.ok && <em aria-hidden>{check.message}</em>}</Orb></div>
        <div className="en-w en-ground"><button type="submit" className="en-go" disabled={busy} aria-busy={busy}>{busy ? <><Spinner /> {tr('Encrypting…', 'Cifrando…')}</> : tr('Continue', 'Continuar')}</button></div>
      </form>
    );
  }

  return (
    <main className="wl">
      <div className="wl-first">
      <header className="wl-top">
        <span className="wl-brand"><img src="/favicon.svg" alt="" /><span>Clarity</span></span>
        <div className="wl-back">
          <button className="btn wl-restore" onClick={() => setStep('restore')} aria-describedby="wl-restore-d">{tr('Restore a backup', 'Restaurar una copia de seguridad')}</button>
          <p id="wl-restore-d">{tr('Opens a file you saved earlier', 'Abre un archivo que guardaste antes')}</p>
        </div>
      </header>
      <div className="wl-say">
        <h1>{tr('Understand your money. Privately.', 'Entiende tu dinero. En privado.')}</h1>
        <p className="wl-sub">{tr('See what’s safe to spend and what’s coming next.', 'Ve cuánto puedes gastar y lo que viene.')}</p>
        {session.notice && <p className="callout" role="status" data-testid="welcome-notice">{session.notice}</p>}
      </div>
      <WelcomePreview />
      <div className="wl-end">
        <div className="wl-acts">
          <div>
            <button className="btn btn-lg btn-block wl-start" onClick={() => setStep('passphrase')} aria-describedby="wl-start-d">{tr('Get started', 'Comenzar')}</button>
            <p id="wl-start-d">{tr('Make a passphrase, then add your accounts. Free.', 'Creas tu frase de contraseña y agregas tus cuentas. Gratis.')}</p>
          </div>
          <div>
            <button className="btn btn-lg btn-block wl-demo" onClick={() => void session.startDemo()} aria-describedby="wl-demo-d">{tr('Explore sample data', 'Explorar datos de ejemplo')}</button>
            <p id="wl-demo-d">{tr('A made-up budget. Nothing you do is saved.', 'Un presupuesto inventado. No se guarda nada.')}</p>
          </div>
        </div>
        <button className="wl-private" onClick={facts.show} data-testid="welcome-privacy"><LockKeyhole size={18} aria-hidden /><span>{tr('Encrypted on this device. No account, no bank login.', 'Cifrado en este dispositivo. Sin cuenta ni acceso a tu banco.')}</span><ChevronDown size={18} aria-hidden /></button>
      </div>
      </div>
      <WelcomeFacts head={facts.head} onStart={() => { setStep('passphrase'); window.scrollTo(0, 0); }} />
    </main>
  );
}

function Restore({ onBack }: { onBack: () => void }) {
  const session = useSession();
  const toast = useToast();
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
      if (!(await session.restore(file.text, mode === 'passphrase' ? { passphrase: secret } : { recoveryKey: secret }))) toast({ message: UNLOCK_LEFT_AFTER_RESTORE() });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="center-screen wl-step">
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
        <OffNote id="restore-why" on={!file || !secret} keep>{!file ? WHY_OFF.backupFile() : mode === 'recovery' ? WHY_OFF.backupKey() : WHY_OFF.backupPassphrase()}</OffNote>
        <div className="dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={onBack}>{tr('Back', 'Atrás')}</button>
          <button type="submit" className="btn btn-primary" disabled={!file || !secret || busy} aria-describedby={!file || !secret ? 'restore-why' : undefined} aria-busy={busy}>{busy ? <><Spinner /> {tr('Decrypting…', 'Descifrando…')}</> : tr('Restore', 'Restaurar')}</button>
        </div>
      </form>
    </div>
  );
}
