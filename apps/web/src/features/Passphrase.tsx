import { Pop } from '../ui/Pop';
import { tr } from '@clarity/shared';
import { checkPassphrase } from '@clarity/security';
import { Eye, EyeOff } from 'lucide-react';
import { useState } from 'react';
import { Field } from '../ui/Field';

export function PassphraseFields({ pass, confirm, setPass, setConfirm, showErrors, autoFocus = true, reveal }: { pass: string; confirm: string; setPass: (v: string) => void; setConfirm: (v: string) => void; showErrors: boolean; autoFocus?: boolean; /** Phase 44: a button that shows what was typed (the setup page). */ reveal?: boolean }) {
  const check = checkPassphrase(pass);
  const [shown, setShown] = useState(false);
  const type = shown ? 'text' : 'password';
  const mismatch = confirm.length > 0 && confirm !== pass;
  return (
    <div className="stack">
      <Field label={tr('Passphrase', 'Frase de contraseña')} hint={pass ? check.message : tr('At least 10 characters. A few unrelated words work well.', 'Al menos 10 caracteres. Unas cuantas palabras sin relación funcionan bien.')} error={showErrors && !check.ok ? check.message : null}>
        {(id) => (
          <>
            <input id={id} className="input" type={type} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} aria-invalid={showErrors && !check.ok} autoFocus={autoFocus} />
            {reveal && <button type="button" className="en-eye" onClick={() => setShown((v) => !v)} aria-label={shown ? tr('Hide passphrase', 'Ocultar frase de contraseña') : tr('Show passphrase', 'Mostrar frase de contraseña')} aria-pressed={shown} aria-controls={id}><Pop on={String(shown)}>{shown ? <EyeOff size={20} aria-hidden /> : <Eye size={20} aria-hidden />}</Pop></button>}
            <div className={`strength ${check.score < 2 ? 'weak' : ''}`} aria-hidden>
              {[1, 2, 3, 4].map((i) => (
                <span key={i} className={pass && check.ok && check.score >= i ? 'on' : ''} />
              ))}
            </div>
          </>
        )}
      </Field>
      <Field label={tr('Confirm passphrase', 'Confirmar frase de contraseña')} error={mismatch || (showErrors && confirm !== pass) ? tr('Passphrases do not match.', 'Las frases de contraseña no coinciden.') : null}>
        {(id) => <input id={id} className="input" type={type} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} />}
      </Field>
    </div>
  );
}

export const passphraseValid = (pass: string, confirm: string) => checkPassphrase(pass).ok && pass === confirm;
