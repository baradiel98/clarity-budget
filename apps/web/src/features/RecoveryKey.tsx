import { tr } from '@clarity/shared';
import { Copy, Download } from 'lucide-react';
import { useState } from 'react';
import { downloadText, stamp } from '../platform/files';
import { Field } from '../ui/Field';
import { GlassFace } from '../ui/Glass';

/** Show a newly created recovery key once and make the user prove they saved it. */
export function RecoveryKeyStep({ recoveryKey, onDone, inDialog }: { recoveryKey: string; onDone: () => void; inDialog?: boolean }) {
  const [check, setCheck] = useState('');
  const [copied, setCopied] = useState(false);
  const last = recoveryKey.split('-').pop()!;
  const ok = check.trim().toUpperCase() === last;
  const body = (
    <>
      <h1 className="t-title1">{tr('Save your recovery key', 'Guarda tu clave de recuperación')}</h1>
      <p className="muted t-callout">{tr('This is shown only once. Store it somewhere safe and separate from this device: a password manager, or printed and kept at home.', 'Solo se muestra una vez. Guárdala en un lugar seguro y separado de este dispositivo: un administrador de contraseñas, o impresa y guardada en casa.')}</p>
      <div className="recovery-key" data-testid="recovery-key" data-unsaved={inDialog ? 'page' : 'reload'}>{recoveryKey}</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void navigator.clipboard?.writeText(recoveryKey); setCopied(true); }}><Copy size={14} /> {copied ? tr('Copied', 'Copiada') : tr('Copy', 'Copiar')}</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`clarity-recovery-key-${stamp()}.txt`, tr(`Clarity recovery key\n\n${recoveryKey}\n\nKeep this private. Anyone with this key and your data or backup file can read your finances.\n`, `Clave de recuperación de Clarity

${recoveryKey}

Mantenla en privado. Cualquiera con esta clave y tus datos o tu archivo de copia de seguridad puede leer tus finanzas.
`), 'text/plain')}><Download size={14} /> {tr('Download', 'Descargar')}</button>
      </div>
      <div className="callout warn" style={{ marginTop: 16 }}>{tr('If you lose both your passphrase and this recovery key, no one, including us, can recover your data.', 'Si pierdes tu frase de contraseña y esta clave de recuperación, nadie, ni nosotros, puede recuperar tus datos.')}</div>
      <div style={{ marginTop: 16 }}>
        <Field label={tr(`To confirm you saved it, type the last group (${last.length} characters)`, `Para confirmar que la guardaste, escribe el último grupo (${last.length} caracteres)`)}>
          {(id) => <input id={id} className="input" value={check} onChange={(e) => setCheck(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-primary" disabled={!ok} onClick={onDone}><GlassFace />{tr('I\'ve saved it', 'Ya la guardé')}</button>
      </div>
    </>
  );
  if (inDialog) return body;
  return (
    <div className="center-screen">
      <div className="panel">
        <div className="steps" aria-hidden><span className="on" /><span className="on" /><span /><span /><span /></div>
        {body}
      </div>
    </div>
  );
}
