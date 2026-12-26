import { tr, WHY_OFF } from '@clarity/shared';
import { Check, Copy, Download, TriangleAlert } from 'lucide-react';
import { Fragment, useRef, useState } from 'react';
import { downloadText, stamp } from '../platform/files';
import { Field } from '../ui/Field';
import { Orb } from '../ui/Orb';
import { EntryTop } from './EntryStep';

/** Show a newly created recovery key once and make the user prove they saved it: a page in setup, or inside a dialog in Settings. */
export function RecoveryKeyStep({ recoveryKey, onDone, inDialog }: { recoveryKey: string; onDone: () => void; inDialog?: boolean }) {
  const [check, setCheck] = useState('');
  const [copied, setCopied] = useState<boolean | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const last = recoveryKey.split('-').pop()!;
  const ok = check.trim().toUpperCase() === last;
  const wrong = !ok && check.trim().length >= last.length ? WHY_OFF.lastGroup() : null;
  // Phase 65: a browser may refuse, or have no clipboard at all. Only a copy that worked says so; otherwise the key is selected, ready to copy by hand.
  const copyKey = async () => {
    try {
      await navigator.clipboard.writeText(recoveryKey);
      setCopied(true);
    } catch {
      if (box.current) window.getSelection()?.selectAllChildren(box.current);
      setCopied(false);
    }
  };
  const words = {
    title: tr('Save your recovery key', 'Guarda tu clave de recuperación'),
    why: tr('This is shown only once. Store it somewhere safe and separate from this device: a password manager, or printed and kept at home.', 'Solo se muestra una vez. Guárdala en un lugar seguro y separado de este dispositivo: un administrador de contraseñas, o impresa y guardada en casa.'),
    lost: tr('If you lose both your passphrase and this recovery key, no one, including us, can recover your data.', 'Si pierdes tu frase de contraseña y esta clave de recuperación, nadie, ni nosotros, puede recuperar tus datos.'),
    confirm: tr(`To confirm you saved it, type the last group (${last.length} characters)`, `Para confirmar que la guardaste, escribe el último grupo (${last.length} caracteres)`),
    done: tr('I\'ve saved it', 'Ya la guardé'),
  };
  const copy = <button type="button" className="btn btn-secondary btn-sm" onClick={() => void copyKey()}>{copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? tr('Copied', 'Copiada') : tr('Copy', 'Copiar')}</button>;
  const said = copied === null ? null : copied
    ? <p className="key-said" role="status" data-testid="key-copied"><Check size={18} aria-hidden /><span>{tr('Recovery key copied. Paste it somewhere safe now.', 'Clave de recuperación copiada. Pégala ahora en un lugar seguro.')}</span></p>
    : <p className="key-said" role="alert" data-testid="key-not-copied"><TriangleAlert size={18} aria-hidden /><span><strong>{tr('Not copied: your browser didn’t allow it.', 'No se copió: tu navegador no lo permitió.')}</strong> {tr('Copy it yourself: press and hold the key above, then choose Copy. On a computer, select the key and press Ctrl+C (Cmd+C on a Mac). You can also use Download, or write it down.', 'Cópiala tú: mantén presionada la clave de arriba y elige Copiar. En una computadora, selecciona la clave y presiona Ctrl+C (Cmd+C en una Mac). También puedes usar Descargar o escribirla en papel.')}</span></p>;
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
            <div ref={box} className="en-groups" data-testid="recovery-key" data-unsaved="reload" onCopy={(e) => { e.preventDefault(); e.clipboardData.setData('text/plain', recoveryKey); }}>
              {groups.map((g, i) => <Fragment key={i}>{i > 0 && <span className="en-dash">-</span>}<b>{g}</b></Fragment>)}
            </div>
            <div className="en-two">{copy}{download}</div>
            {said}
          </div>
          <p className="en-warn"><TriangleAlert size={22} aria-hidden /><span>{words.lost}</span></p>
          <Field label={words.confirm} className="en-code" error={wrong}>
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
      <div ref={box} className="recovery-key" data-testid="recovery-key" data-unsaved="page">{recoveryKey}</div>
      <div className="row" style={{ marginTop: 12 }}>
        {copy}
        {download}
      </div>
      {said}
      <div className="callout warn" style={{ marginTop: 16 }}>{words.lost}</div>
      <div style={{ marginTop: 16 }}>
        <Field label={words.confirm} error={wrong}>
          {(id) => <input id={id} className="input" value={check} onChange={(e) => setCheck(e.target.value)} autoComplete="off" spellCheck={false} />}
        </Field>
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-primary" disabled={!ok} onClick={onDone}>{words.done}</button>
      </div>
    </>
  );
}
