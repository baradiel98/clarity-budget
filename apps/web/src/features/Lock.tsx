import { Pop } from '../ui/Pop';
import { tr } from '@clarity/shared';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Fingerprint, KeyRound, Lock as LockIcon, ShieldCheck } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { RECOVERY_RESET_UI } from '@clarity/data';
import { useRouter } from '../lib/router';
import { TEST_MODE, TEST_PASSPHRASE, useSession, type LockReason } from '../state/session';
import { TRUST_CHOICES, type TrustDays } from '../platform/deviceTrust';
import { Field } from '../ui/Field';
import { NoticeSlot } from '../ui/BehindBanner';
import { Dialog } from '../ui/Dialog';

type View = 'passphrase' | 'recovery' | 'help';

/**
 * Unlock screen. Phase 48: Daybreak's sky, with the sun coming up (a full moon where the app is dark). Light or dark
 * follows the device on a fresh page, because the user's own setting is inside the encrypted data; in a tab that was
 * already open, that setting stays.
 * Behavior is unchanged from before the redesign: session.unlock() does all the cryptography.
 */
export function LockScreen() {
  const session = useSession();
  const { navigate } = useRouter();
  const [view, setView] = useState<View>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState(false);
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const [shake, setShake] = useState(0);
  const [hasRecovery, setHasRecovery] = useState<boolean | null>(null);
  const [erase, setErase] = useState(false);
  // Pre-select "remember" if this browser was remembered before a lock paused it.
  const [remember, setRemember] = useState(!!session.trust);
  const [days, setDays] = useState<TrustDays>(session.trust?.days ?? 7);
  const reason = session.phase.kind === 'locked' ? session.phase.reason : undefined;
  const inFlight = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  const ids = { title: useId(), desc: useId(), field: useId(), err: useId(), caps: useId() };

  useEffect(() => {
    let live = true;
    session.recoveryKeyAvailable().then((v) => live && setHasRecovery(v)).catch(() => live && setHasRecovery(null));
    return () => { live = false; };
  }, [session]);

  // Phase 9K: an erase refused because the data changed in another tab: back to the main view, where the reason shows
  useEffect(() => {
    if (reason === 'erase-refused') setView('passphrase');
  }, [session.phase, reason]);

  const go = (v: View) => {
    setView(v);
    setSecret('');
    setError(null);
    setShown(false);
    if (v !== 'help') setTimeout(() => input.current?.focus(), 0);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return; // one attempt at a time (Enter can repeat)
    if (!secret.trim()) {
      // Keep a real error (e.g. wrong passphrase) visible if Enter is pressed again on the cleared field.
      if (!error) setError(view === 'passphrase' ? tr('Enter your passphrase to unlock.', 'Escribe tu frase de contraseña para desbloquear.') : tr('Enter your recovery key to unlock.', 'Escribe tu clave de recuperación para desbloquear.'));
      setShake((n) => n + 1);
      input.current?.focus();
      return;
    }
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await session.unlock(view === 'passphrase' ? { passphrase: secret } : { recoveryKey: secret }, remember ? days : null);
    } catch (err) {
      setError((err as Error).message);
      setSecret('');
      setShake((n) => n + 1);
      setTimeout(() => input.current?.focus(), 0);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };

  // Passkey unlock (set up in Settings → Security): Face ID, Touch ID, Windows Hello or the device's screen lock.
  const withPasskey = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await session.unlockWithPasskey();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  const hasPasskey = !!session.passkey;

  // Phase 48: the sample data again, after setup. It lives in memory only; what is stored on this device stays locked.
  const explore = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setOpening(true);
    setError(null);
    try {
      navigate('/');
      await session.startDemo();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      inFlight.current = false;
      setOpening(false);
    }
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => setCaps(e.getModifierState?.('CapsLock') ?? false);
  const isPass = view === 'passphrase';
  const describedBy = [ids.desc, error ? ids.err : null, caps && isPass ? ids.caps : null].filter(Boolean).join(' ');

  return (
    <main className="auth lk">
      <div className="lk-sky" aria-hidden><i className="lk-orb" /></div>
      <div className="lk-ground">
      <div className="auth-col">
        <section className="auth-panel" aria-labelledby={ids.title} key={view}>
          {view === 'help' ? (
            <HelpView titleId={ids.title} hasRecovery={hasRecovery} onRecovery={() => go('recovery')} onBack={() => go('passphrase')} onErase={() => setErase(true)} />
          ) : (
            <form onSubmit={submit} noValidate aria-busy={busy}>
              <h1 className="auth-title" id={ids.title}>{isPass ? tr('Unlock Clarity', 'Desbloquear Clarity') : tr('Use your recovery key', 'Usa tu clave de recuperación')}</h1>
              <p className="auth-sub" id={ids.desc}>
                {isPass
                  ? tr('Your financial world, securely stored on this device.', 'Tu mundo financiero, guardado de forma segura en este dispositivo.')
                  : tr('Enter the recovery key you saved when you set up Clarity. Dashes and capital letters are optional.', 'Escribe la clave de recuperación que guardaste al configurar Clarity. Los guiones y las mayúsculas son opcionales.')}
              </p>

              {!isPass && <p className="auth-status" data-testid="recovery-reset-hint">{RECOVERY_RESET_UI.lockHint}</p>}
              {reason && <p className="auth-status" role="status" data-testid="lock-reason"><LockIcon size={14} aria-hidden /> {REASON[reason]}</p>}
              {isPass && hasPasskey && (
                <>
                  <button type="button" className="auth-primary auth-passkey" onClick={() => void withPasskey()} disabled={busy} autoFocus data-testid="passkey-unlock">
                    <Fingerprint size={18} aria-hidden /> {tr('Unlock with passkey', 'Desbloquear con llave de acceso')}
                  </button>
                  <p className="auth-hint">{tr('Face ID, Touch ID, fingerprint or your device’s screen lock.', 'Face ID, Touch ID, huella o el bloqueo de pantalla de tu dispositivo.')}</p>
                  <div className="auth-or" role="separator"><span>{tr('or use your passphrase', 'o usa tu frase de contraseña')}</span></div>
                </>
              )}
              {TEST_MODE && <p className="auth-status">{tr(`Test mode: the sample data passphrase is “${TEST_PASSPHRASE}”.`, `Modo de prueba: la frase de contraseña de los datos de ejemplo es “${TEST_PASSPHRASE}”.`)}</p>}
              <label className="sr-only" htmlFor={ids.field}>{isPass ? tr('Passphrase', 'Frase de contraseña') : tr('Recovery key', 'Clave de recuperación')}</label>
              <div className={`auth-input ${error ? 'invalid' : ''}`} data-shake={shake ? (shake % 2 ? 'a' : 'b') : undefined}>
                <input
                  ref={input}
                  id={ids.field}
                  type={isPass && !shown ? 'password' : 'text'}
                  className={isPass ? '' : 'mono'}
                  value={secret}
                  onChange={(e) => { setSecret(e.target.value); if (error) setError(null); }}
                  onKeyDown={onKey}
                  onKeyUp={onKey}
                  readOnly={busy}
                  autoFocus={!(isPass && hasPasskey)}
                  autoComplete={isPass ? 'current-password' : 'off'}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={isPass ? tr('Passphrase', 'Frase de contraseña') : 'XXXX-XXXX-XXXX-…'}
                  aria-invalid={!!error}
                  aria-describedby={describedBy}
                />
                {isPass && (
                  <button type="button" className="auth-eye" onClick={() => { setShown((v) => !v); input.current?.focus(); }} aria-label={shown ? tr('Hide passphrase', 'Ocultar frase de contraseña') : tr('Show passphrase', 'Mostrar frase de contraseña')} aria-pressed={shown} aria-controls={ids.field}>
                    <Pop on={String(shown)}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</Pop>
                  </button>
                )}
              </div>
              <div className="auth-msgs" aria-live="polite">
                {error && <p className="auth-error" id={ids.err} role="alert"><AlertCircle size={15} aria-hidden /> {error}</p>}
                {!error && caps && isPass && <p className="auth-caps" id={ids.caps}>{tr('Caps Lock is on', 'Bloq Mayús está activado')}</p>}
              </div>

              <div className="auth-remember">
                <label className="auth-check">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} disabled={busy} />
                  <span>{tr('Remember this device', 'Recordar este dispositivo')}</span>
                </label>
                {remember && (
                  <div className="auth-days" role="radiogroup" aria-label={tr('Remember for', 'Recordar durante')}>
                    {TRUST_CHOICES.map((d) => (
                      <label key={d} className={`auth-day ${days === d ? 'on' : ''}`}>
                        <input type="radio" name="trust-days" checked={days === d} onChange={() => setDays(d)} disabled={busy} />
                        {d} {tr('days', 'días')}
                      </label>
                    ))}
                  </div>
                )}
              </div>
              {remember && <p className="auth-hint auth-remember-hint">{tr(`You won't need your passphrase on this browser for ${days} days, unless you lock Clarity. Only choose this on a device you don't share.`, `No necesitarás tu frase de contraseña en este navegador durante ${days} días, a menos que bloquees Clarity. Elige esto solo en un dispositivo que no compartas.`)}</p>}
              <button type="submit" className={`auth-primary ${isPass && hasPasskey ? 'auth-primary-quiet' : ''}`} disabled={busy}>
                {busy ? <><span className="auth-spinner" aria-hidden /> {tr('Unlocking…', 'Desbloqueando…')}</> : tr('Unlock', 'Desbloquear')}
              </button>

              <div className="auth-secondary">
                {isPass ? (
                  hasRecovery !== false && <button type="button" className="auth-link" onClick={() => go('recovery')} disabled={busy}><KeyRound size={15} aria-hidden /> {tr('Use recovery key instead', 'Usar la clave de recuperación')}</button>
                ) : (
                  <button type="button" className="auth-link" onClick={() => go('passphrase')} disabled={busy}><ArrowLeft size={15} aria-hidden /> {tr('Use passphrase instead', 'Usar la frase de contraseña')}</button>
                )}
              </div>
              <button type="button" className="auth-help" onClick={() => go('help')} disabled={busy}>{tr('Forgot your passphrase?', '¿Olvidaste tu frase de contraseña?')}</button>
              {isPass && <button type="button" className="auth-help" onClick={() => void explore()} disabled={busy || opening} aria-busy={opening} data-testid="lock-demo">{opening && <span className="auth-spinner" aria-hidden />}{tr('Explore sample data', 'Explorar datos de ejemplo')}</button>}
            </form>
          )}
        </section>

        <div className="lk-end">
          <NoticeSlot />
          <p className="auth-foot"><ShieldCheck size={14} aria-hidden /> {tr('Encrypted on this device. No account, no server.', 'Cifrado en este dispositivo. Sin cuenta, sin servidor.')}</p>
          <button type="button" className="auth-help auth-preview-link" onClick={() => navigate('/preview/sign-in')}>{tr('Preview: account sign-in (coming later)', 'Vista previa: inicio de sesión con cuenta (más adelante)')}</button>
        </div>
      </div>
      </div>
      {erase && <DeleteEverything onClose={() => setErase(false)} onDone={() => setErase(false)} title={tr('Erase data on this device', 'Borrar los datos de este dispositivo')} />}
    </main>
  );
}

function HelpView({ titleId, hasRecovery, onRecovery, onBack, onErase }: { titleId: string; hasRecovery: boolean | null; onRecovery: () => void; onBack: () => void; onErase: () => void }) {
  return (
    <div className="auth-help-view">
      <h1 className="auth-title" id={titleId}>{tr('Can\'t unlock Clarity?', '¿No puedes desbloquear Clarity?')}</h1>
      <p className="auth-sub">{tr('Clarity has no account and keeps no copy of your data or keys on a server, so there is no password reset. Here is what you can do.', 'Clarity no tiene cuenta y no guarda ninguna copia de tus datos ni de tus claves en un servidor, así que no hay forma de restablecer la contraseña. Esto es lo que puedes hacer.')}</p>

      <div className="auth-steps">
        <section>
          <h2>{tr('Forgot your passphrase', 'Olvidaste tu frase de contraseña')}</h2>
          {hasRecovery === false ? (
            <p>{tr('No recovery key was set up for the data on this device, so only the passphrase can unlock it.', 'No se configuró una clave de recuperación para los datos de este dispositivo, así que solo la frase de contraseña puede desbloquearlos.')}</p>
          ) : (
            <>
              <p>{tr('Unlock with the recovery key you saved during setup.', 'Desbloquea con la clave de recuperación que guardaste al configurar.')}</p>
              <button type="button" className="auth-link" onClick={onRecovery}><KeyRound size={15} aria-hidden /> {tr('Use recovery key', 'Usar la clave de recuperación')}</button>
            </>
          )}
        </section>
        <section>
          <h2>{tr('Have a backup file?', '¿Tienes un archivo de copia de seguridad?')}</h2>
          <p>{tr('Erase the data on this device, then choose', 'Borra los datos de este dispositivo y luego elige')} <strong>{tr('Restore a backup', 'Restaurar una copia de seguridad')}</strong>{tr('. You\'ll need the passphrase or recovery key that was in use when the backup was made.', '. Necesitarás la frase de contraseña o la clave de recuperación que se usaba cuando se hizo la copia.')}</p>
        </section>
        <section>
          <h2>{tr('Lost your passphrase and recovery key', 'Perdiste tu frase de contraseña y tu clave de recuperación')}</h2>
          <p>{tr('The data on this device can\'t be decrypted by you, by us, or by anyone. The only option is to erase it and start over. This can\'t be undone.', 'Ni tú, ni nosotros, ni nadie puede descifrar los datos de este dispositivo. La única opción es borrarlos y empezar de nuevo. Esto no se puede deshacer.')}</p>
        </section>
      </div>

      <button type="button" className="auth-danger" onClick={onErase}>{tr('Erase data on this device…', 'Borrar los datos de este dispositivo…')}</button>
      <button type="button" className="auth-link auth-back" onClick={onBack}><ArrowLeft size={15} aria-hidden /> {tr('Back to unlock', 'Volver a desbloquear')}</button>
    </div>
  );
}

/** Dark theme while the lock screen is shown (page, dialogs and browser chrome); restores the previous state after. */
export function useForcedDark() {
  useEffect(() => {
    const root = document.documentElement;
    const prev = root.dataset.theme;
    root.dataset.theme = 'dark';
    const metas = Array.from(document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]'));
    const prevColors = metas.map((m) => m.content);
    metas.forEach((m) => { m.content = '#070B14'; });
    return () => {
      if (prev === undefined) delete root.dataset.theme;
      else root.dataset.theme = prev;
      metas.forEach((m, i) => { m.content = prevColors[i]!; });
    };
  }, []);
}

export function DeleteEverything({ onClose, onDone, title = tr('Delete all data on this device', 'Eliminar todos los datos de este dispositivo') }: { onClose: () => void; onDone: () => void; title?: string }) {
  const session = useSession();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Phase 9M (audit L1): a delete that fails for another reason than a workspace change (which session.wipe handles and
  // explains) changed nothing; say so and let the person try again. Never retried automatically.
  const erase = async () => {
    setBusy(true);
    setError(null);
    try {
      await session.wipe();
    } catch (e) {
      setBusy(false);
      const reason = (e instanceof Error ? e.message.split('\n')[0]!.trim().replace(/[.\s]+$/, '') : '') || tr('the data on this device could not be changed', 'los datos de este dispositivo no se pudieron cambiar');
      setError(tr(`Nothing was deleted: ${reason}. Your data is unchanged. Try again; if it keeps failing, reload Clarity and try once more.`, `No se eliminó nada: ${reason}. Tus datos no cambiaron. Inténtalo de nuevo; si sigue fallando, vuelve a cargar Clarity e inténtalo otra vez.`));
      return;
    }
    onDone();
  };
  return (
    <Dialog
      nothingToLose
      title={title}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button>
          <button className="btn btn-danger" disabled={typed.trim().toUpperCase() !== tr('DELETE', 'ELIMINAR') || busy} aria-busy={busy} onClick={() => void erase()}>
            {tr('Delete permanently', 'Eliminar para siempre')}
          </button>
        </>
      }
    >
      <div className="stack">
        <p className="t-callout" style={{ margin: 0 }}>{tr('This destroys the encryption keys stored on this device and then deletes all of its data from this browser. The remaining data cannot be decrypted by anyone. Backup files you saved elsewhere are not affected.', 'Esto destruye las claves de cifrado guardadas en este dispositivo y luego elimina todos sus datos de este navegador. Nadie podrá descifrar los datos restantes. Las copias de seguridad que guardaste en otro lugar no se ven afectadas.')}</p>
        <Field label={tr('Type DELETE to confirm', 'Escribe ELIMINAR para confirmar')}>{(id) => <input id={id} className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />}</Field>
        {error && <p className="error-text" role="alert" data-testid="erase-error">{error}</p>}
      </div>
    </Dialog>
  );
}

const REASON: Record<LockReason, string> = {
  get manual() { return tr('Clarity is locked.', 'Clarity está bloqueado.'); },
  get idle() { return tr('Locked after a period of inactivity.', 'Se bloqueó después de un rato sin actividad.'); },
  get suspended() { return tr('Clarity was locked on this device. Enter your passphrase to continue.', 'Clarity se bloqueó en este dispositivo. Escribe tu frase de contraseña para continuar.'); },
  get expired() { return tr('Your remembered access on this device has ended. Enter your passphrase to continue.', 'Terminó tu acceso recordado en este dispositivo. Escribe tu frase de contraseña para continuar.'); },
  get forgotten() { return tr('This device is no longer remembered. Enter your passphrase to continue.', 'Este dispositivo ya no se recuerda. Escribe tu frase de contraseña para continuar.'); },
  get elsewhere() { return tr('Clarity was changed in another tab or window (its passphrase, recovery key or data), so this tab was locked. Unlock again to continue.', 'Clarity cambió en otra pestaña o ventana (su frase de contraseña, clave de recuperación o datos), así que esta pestaña se bloqueó. Desbloquea de nuevo para continuar.'); },
  get 'erase-refused'() { return tr('Nothing was erased: the data on this device was changed in another tab or window (restored, deleted or replaced) after this screen opened. This is what is on the device now.', 'No se borró nada: los datos de este dispositivo cambiaron en otra pestaña o ventana (se restauraron, eliminaron o reemplazaron) después de abrir esta pantalla. Esto es lo que hay ahora en el dispositivo.'); },
};
