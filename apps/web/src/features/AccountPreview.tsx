import { Pop } from '../ui/Pop';
import { tr } from '@clarity/shared';
import { AlertCircle, ArrowLeft, Eye, EyeOff, Info } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from '../lib/router';
import { Segmented } from '../ui/Segmented';
import { useForcedDark } from './Lock';

/**
 * PREVIEW of the future email + password sign-in (see docs/accounts-architecture.md).
 * There is no account server yet, so this screen never signs anyone in, never sends anything,
 * and never stores what is typed: values live only in component state and are cleared on submit.
 * The real way into the data on this device is still the unlock screen (passphrase / recovery key).
 */
type View = 'signin' | 'create' | 'forgot';
type DemoState = 'normal' | 'loading' | 'error';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 10;

const COPY = (): Record<View, { title: string; sub: string; cta: string; busy: string; sampleError: string }> => ({
  signin: { title: tr('Welcome to Clarity', 'Te damos la bienvenida a Clarity'), sub: tr('Your financial picture, all in one place.', 'Tu panorama financiero, todo en un lugar.'), cta: tr('Sign in', 'Iniciar sesión'), busy: tr('Signing in…', 'Iniciando sesión…'), sampleError: tr('That email and password don’t match an account.', 'Ese correo y esa contraseña no coinciden con ninguna cuenta.') },
  create: { title: tr('Create your account', 'Crea tu cuenta'), sub: tr('One account for Clarity on your devices.', 'Una cuenta para Clarity en tus dispositivos.'), cta: tr('Create account', 'Crear cuenta'), busy: tr('Creating account…', 'Creando cuenta…'), sampleError: tr('An account with this email already exists.', 'Ya existe una cuenta con este correo.') },
  forgot: { title: tr('Reset your password', 'Restablece tu contraseña'), sub: tr('Enter the email for your account and we’ll send you a link to reset your password.', 'Escribe el correo de tu cuenta y te enviaremos un enlace para restablecer tu contraseña.'), cta: tr('Send reset link', 'Enviar enlace'), busy: tr('Sending…', 'Enviando…'), sampleError: tr('We couldn’t send the email. Try again in a moment.', 'No pudimos enviar el correo. Inténtalo de nuevo en un momento.') },
});

const NOTICE = (): Record<View, { title: string; body: string }> => ({
  signin: { title: tr('Accounts aren’t available yet', 'Las cuentas aún no están disponibles'), body: tr('This is a preview of the sign-in screen. Nothing was sent and no account was checked. The data on this device is still protected by your passphrase.', 'Esta es una vista previa de la pantalla de inicio de sesión. No se envió nada y no se verificó ninguna cuenta. Los datos de este dispositivo siguen protegidos con tu frase de contraseña.') },
  create: { title: tr('No account was created', 'No se creó ninguna cuenta'), body: tr('This is a preview of account sign-up. Nothing was sent or saved. Clarity accounts are not live yet.', 'Esta es una vista previa del registro de cuenta. No se envió ni se guardó nada. Las cuentas de Clarity aún no están activas.') },
  forgot: { title: tr('No email was sent', 'No se envió ningún correo'), body: tr('Password reset needs Clarity accounts, which are not live yet. When they are, a reset will let you sign in again, but only your passphrase or recovery key can decrypt your financial data.', 'Restablecer la contraseña requiere cuentas de Clarity, que aún no están activas. Cuando lo estén, restablecerla te permitirá volver a iniciar sesión, pero solo tu frase de contraseña o tu clave de recuperación pueden descifrar tus datos financieros.') },
});

export function AccountPreview() {
  const { navigate } = useRouter();
  const [view, setView] = useState<View>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [shown, setShown] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'email' | 'password' | 'confirm', string>>>({});
  const [notice, setNotice] = useState<View | null>(null);
  const [demo, setDemo] = useState<DemoState>('normal');
  const emailRef = useRef<HTMLInputElement>(null);
  const ids = { title: useId(), email: useId(), pass: useId(), confirm: useId(), eErr: useId(), pErr: useId(), cErr: useId(), formErr: useId() };
  useForcedDark();

  // Never keep typed passwords around longer than the screen.
  useEffect(() => () => { setPassword(''); setConfirm(''); }, []);

  const go = (v: View) => {
    setView(v);
    setNotice(null);
    setErrors({});
    setPassword('');
    setConfirm('');
    setShown(false);
    setDemo('normal');
    setTimeout(() => emailRef.current?.focus(), 0);
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (demo === 'loading') return;
    const next: typeof errors = {};
    if (!email.trim()) next.email = tr('Enter your email address.', 'Escribe tu correo electrónico.');
    else if (!EMAIL.test(email.trim())) next.email = tr('Enter a valid email address, like name@example.com.', 'Escribe un correo válido, como nombre@ejemplo.com.');
    if (view !== 'forgot') {
      if (!password) next.password = tr('Enter your password.', 'Escribe tu contraseña.');
      else if (view === 'create' && password.length < MIN_PASSWORD) next.password = tr(`Use at least ${MIN_PASSWORD} characters.`, `Usa al menos ${MIN_PASSWORD} caracteres.`);
      if (view === 'create' && password && confirm !== password) next.confirm = tr('The passwords don’t match.', 'Las contraseñas no coinciden.');
    }
    setErrors(next);
    if (Object.keys(next).length) return;
    // Nothing is sent anywhere: explain that instead of pretending.
    setPassword('');
    setConfirm('');
    setNotice(view);
  };

  const c = COPY()[view];
  const busy = demo === 'loading';
  const formError = demo === 'error' ? c.sampleError : null;

  return (
    <main className="auth">
      <div className="auth-col">
        <div className="auth-brand">
          <img src="/favicon.svg" alt="" width={40} height={40} />
          <span>Clarity</span>
        </div>

        <section className="auth-panel" aria-labelledby={ids.title} key={`${view}-${notice ?? ''}`}>
          <span className="auth-badge">{tr('Preview · not connected', 'Vista previa · sin conexión')}</span>
          {notice ? (
            <div role="status">
              <h1 className="auth-title" id={ids.title}>{NOTICE()[notice].title}</h1>
              <p className="auth-sub">{NOTICE()[notice].body}</p>
              <button type="button" className="auth-primary" onClick={() => navigate('/')}>{tr('Go to this device’s data', 'Ir a los datos de este dispositivo')}</button>
              <button type="button" className="auth-link auth-back" onClick={() => go(notice)}><ArrowLeft size={15} aria-hidden /> {tr('Back to the preview', 'Volver a la vista previa')}</button>
            </div>
          ) : (
            <form onSubmit={submit} noValidate aria-busy={busy}>
              <h1 className="auth-title" id={ids.title}>{c.title}</h1>
              <p className="auth-sub">{c.sub}</p>

              {formError && <p className="auth-error auth-form-error" id={ids.formErr} role="alert"><AlertCircle size={15} aria-hidden /> {formError}</p>}

              <label className="auth-label" htmlFor={ids.email}>{tr('Email', 'Correo electrónico')}</label>
              <div className={`auth-input ${errors.email ? 'invalid' : ''}`}>
                <input ref={emailRef} id={ids.email} type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined })); }}
                  readOnly={busy} autoFocus autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder={tr('name@example.com', 'nombre@ejemplo.com')}
                  aria-invalid={!!errors.email} aria-describedby={[errors.email ? ids.eErr : null, formError ? ids.formErr : null].filter(Boolean).join(' ') || undefined} />
              </div>
              <div className="auth-msgs">{errors.email && <p className="auth-error" id={ids.eErr}><AlertCircle size={15} aria-hidden /> {errors.email}</p>}</div>

              {view !== 'forgot' && (
                <>
                  <div className="auth-label-row">
                    <label className="auth-label" htmlFor={ids.pass}>{tr('Password', 'Contraseña')}</label>
                    {view === 'signin' && <button type="button" className="auth-link auth-small" onClick={() => go('forgot')} disabled={busy}>{tr('Forgot password?', '¿Olvidaste tu contraseña?')}</button>}
                  </div>
                  <div className={`auth-input ${errors.password ? 'invalid' : ''}`}>
                    <input id={ids.pass} type={shown ? 'text' : 'password'} value={password} onChange={(e) => { setPassword(e.target.value); setErrors((x) => ({ ...x, password: undefined })); }}
                      readOnly={busy} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                      aria-invalid={!!errors.password} aria-describedby={errors.password ? ids.pErr : undefined} />
                    <button type="button" className="auth-eye" onClick={() => setShown((v) => !v)} aria-label={shown ? tr('Hide password', 'Ocultar contraseña') : tr('Show password', 'Mostrar contraseña')} aria-pressed={shown} aria-controls={ids.pass}>
                      <Pop on={String(shown)}>{shown ? <EyeOff size={18} /> : <Eye size={18} />}</Pop>
                    </button>
                  </div>
                  <div className="auth-msgs">
                    {errors.password ? <p className="auth-error" id={ids.pErr}><AlertCircle size={15} aria-hidden /> {errors.password}</p> : view === 'create' ? <p className="auth-hint">{tr(`At least ${MIN_PASSWORD} characters.`, `Al menos ${MIN_PASSWORD} caracteres.`)}</p> : null}
                  </div>
                </>
              )}

              {view === 'create' && (
                <>
                  <label className="auth-label" htmlFor={ids.confirm}>{tr('Confirm password', 'Confirmar contraseña')}</label>
                  <div className={`auth-input ${errors.confirm ? 'invalid' : ''}`}>
                    <input id={ids.confirm} type={shown ? 'text' : 'password'} value={confirm} onChange={(e) => { setConfirm(e.target.value); setErrors((x) => ({ ...x, confirm: undefined })); }}
                      readOnly={busy} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
                      aria-invalid={!!errors.confirm} aria-describedby={errors.confirm ? ids.cErr : undefined} />
                  </div>
                  <div className="auth-msgs">{errors.confirm && <p className="auth-error" id={ids.cErr}><AlertCircle size={15} aria-hidden /> {errors.confirm}</p>}</div>
                </>
              )}

              <button type="submit" className="auth-primary" disabled={busy}>{busy ? <><span className="auth-spinner" aria-hidden /> {c.busy}</> : c.cta}</button>

              <div className="auth-secondary">
                {view === 'signin' && <p className="auth-switch">{tr('New to Clarity?', '¿Eres nuevo en Clarity?')} <button type="button" className="auth-link" onClick={() => go('create')} disabled={busy}>{tr('Create an account', 'Crear una cuenta')}</button></p>}
                {view === 'create' && <p className="auth-switch">{tr('Already have an account?', '¿Ya tienes una cuenta?')} <button type="button" className="auth-link" onClick={() => go('signin')} disabled={busy}>{tr('Sign in', 'Iniciar sesión')}</button></p>}
                {view === 'forgot' && <button type="button" className="auth-link" onClick={() => go('signin')} disabled={busy}><ArrowLeft size={15} aria-hidden /> {tr('Back to sign in', 'Volver a iniciar sesión')}</button>}
              </div>
            </form>
          )}
        </section>

        <div className="auth-preview-bar">
          <p><Info size={14} aria-hidden /> {tr('Accounts aren’t live yet. This preview doesn’t sign you in, send email or store what you type.', 'Las cuentas aún no están activas. Esta vista previa no inicia sesión, no envía correos ni guarda lo que escribes.')}</p>
          {!notice && <Segmented label={tr('Preview state', 'Estado de la vista previa')} value={demo} onChange={setDemo} options={[{ value: 'normal', label: tr('Normal', 'Normal') }, { value: 'loading', label: tr('Loading', 'Cargando') }, { value: 'error', label: tr('Error', 'Error') }]} />}
          <button type="button" className="auth-link" onClick={() => navigate('/')}><ArrowLeft size={15} aria-hidden /> {tr('Back to Clarity', 'Volver a Clarity')}</button>
        </div>
      </div>
    </main>
  );
}
