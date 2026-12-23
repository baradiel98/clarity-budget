import { tr } from '@clarity/shared';
import { Copy, Download, TriangleAlert } from 'lucide-react';
import { Fragment, useState } from 'react';
import { downloadText, stamp } from '../platform/files';
import { Field } from '../ui/Field';
import { Orb } from '../ui/Orb';
import { EntryTop } from './EntryStep';

/** Show a newly created recovery key once and make the user prove they saved it: a page in setup, or inside a dialog in Settings. */
export function RecoveryKeyStep({ recoveryKey, onDone, inDialog }: { recoveryKey: string; onDone: () => void; inDialog?: boolean }) {
  const [check, setCheck] = useState('');
  const [copied, setCopied] = useState(false);
  const last = recoveryKey.split('-').pop()!;
  const ok = check.trim().toUpperCase() === last;
  const words = {
    title: tr('Save your recovery key', 'Guarda tu clave de recuperación'),
    why: tr('This is shown only once. Store it somewhere safe and separate from this device: a password manager, or printed and kept at home.', 'Solo se muestra una vez. Guárdala en un lugar seguro y separado de este dispositivo: un administrador de contraseñas, o impresa y guardada en casa.'),
    lost: tr('If you lose both your passphrase and this recovery key, no one, including us, can recover your data.', 'Si pierdes tu frase de contraseña y esta clave de recuperación, nadie, ni nosotros, puede recuperar tus datos.'),
    confirm: tr(`To confirm you saved it, type the last group (${last.length} characters)`, `Para confirmar que la guardaste, escribe el último grupo (${last.length} caracteres)`),
    done: tr('I\'ve saved it', 'Ya la guardé'),
  };
  const copy = <button type="button" className="btn btn-secondary btn-sm" onClick={() => { void navigator.clipboard?.writeText(recoveryKey); setCopied(true); }}><Copy size={14} /> {copied ? tr('Copied', 'Copiada') : tr('Copy', 'Copiar')}</button>;
  const download = <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadText(`clarity-recovery-key-${stamp()}.txt`, tr(`Clarity recovery key\n\n${recoveryKey}\n\nKeep this private. Anyone with this key and your data or backup file can read your finances.\n`, `Clave de recuperación de Clarity

${recoveryKey}

Mantenla en privado. Cualquiera con esta clave y tus datos o tu archivo de copia de seguridad puede leer tus finanzas.
`), 'text/plain')}><Download size={14} /> {tr('Download', 'Descargar')}</button>;
  if (!inDialog) {
    const typed = [...check.trim().toUpperCase()], groups = recoveryKey.split('-');
    return (
      <form className="en" onSubmit={(e) => { e.preventDefault(); if (ok) onDone(); }}>
        <EntryTop step={2} />
        <div className="en-w en-head">
          <h1>{words.title}</h1>
          <p>{words.why}</p>
        </div>
        <div className="en-w en-body">
          <div className="en-card en-key">
            {/* one text, dashes included, for a reader or a selection; the dashes are not drawn */}
            <div className="en-groups" data-testid="recovery-key" data-unsaved="reload" onCopy={(e) => { e.preventDefault(); e.clipboardData.setData('text/plain', recoveryKey); }}>
              {groups.map((g, i) => <Fragment key={i}>{i > 0 && <span className="en-dash">-</span>}<b>{g}</b></Fragment>)}
            </div>
            <div className="en-two">{copy}{download}</div>
          </div>
          <p className="en-warn"><TriangleAlert size={22} aria-hidden /><span>{words.lost}</span></p>
          <Field label={words.confirm} className="en-code">
            {(id) => (
              <div className="en-boxes">
                {[...last].map((_, i) => <span key={i} aria-hidden className={i === Math.min(typed.length, last.length - 1) ? 'at' : ''}>{typed[i] ?? ''}</span>)}
                <input id={id} value={check} onChange={(e) => setCheck(e.target.value.trim().slice(0, last.length))} autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
              </div>
            )}
          </Field>
        </div>
        <div className="en-sky en-low"><Orb /></div>
        <div className="en-w en-ground"><button type="submit" className="en-go" disabled={!ok}>{words.done}</button></div>
      </form>
    );
  }
  return (
    <>
      <h1 className="t-title1">{words.title}</h1>
      <p className="muted t-callout">{words.why}</p>
      <div className="recovery-key" data-testid="recovery-key" data-unsaved="page">{recoveryKey}</div>
      <div className="row" style={{ marginTop: 12 }}>
        {copy}
        {download}
      </div>
      <div className="callout warn" style={{ marginTop: 16 }}>{words.lost}</div>
      <div style={{ marginTop: 16 }}>
        <Field label={words.confirm}>
          {(id) => <input id={id} className="input" value={check} onChange={(e) => setCheck(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-primary" disabled={!ok} onClick={onDone}>{words.done}</button>
      </div>
    </>
  );
}
