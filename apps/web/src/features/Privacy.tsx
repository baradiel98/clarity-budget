import { useEffect, useState } from 'react';
import { Fold } from '../ui/Fold';
import { PageBack } from '../ui/PageBack';
import { NO_SYNC_NOTICE, TERMS, tr } from '@clarity/shared';
import { canPromptInstall, isStandalone, persistenceState, promptInstall, requestPersistence, type PersistState } from '../platform/persistence';
import { useData } from '../state/session';

const QA = (): [string, string][] => [
  [
    tr('What information is collected?', '¿Qué información se recopila?'),
    tr('Only what you enter or import: accounts, balances, transactions, categories, bills, income and settings. There is no sign-up, so we don’t have your name, email or bank details. Clarity has no analytics, tracking or advertising code.', 'Solo lo que ingresas o importas: cuentas, saldos, movimientos, categorías, facturas, ingresos y ajustes. No hay registro, así que no tenemos tu nombre, correo ni datos bancarios. Clarity no tiene código de analítica, rastreo ni publicidad.'),
  ],
  [
    tr('Where is my financial information stored?', '¿Dónde se guarda mi información financiera?'),
    tr('In this browser’s own storage on this device, and nowhere else. There is no Clarity server or cloud copy. Your other devices only receive data if you move it with an encrypted backup.', 'En el almacenamiento propio de este navegador en este dispositivo, y en ningún otro lugar. No hay servidor de Clarity ni copia en la nube. Tus otros dispositivos solo reciben datos si los pasas con una copia de seguridad cifrada.'),
  ],
  [
    tr('How are uploaded statements processed?', '¿Cómo se procesan los estados de cuenta que subo?'),
    tr('The CSV file is read inside your browser by Clarity’s own code. It is never uploaded. The file itself isn’t kept: only the transactions you approve are saved (encrypted), including each row’s original description so you can trace where it came from.', 'El archivo CSV lo lee dentro de tu navegador el propio código de Clarity. Nunca se sube. El archivo en sí no se guarda: solo se guardan (cifrados) los movimientos que apruebas, incluida la descripción original de cada fila para que puedas ver de dónde salió.'),
  ],
  [
    tr('Does any AI service see my financial information?', '¿Algún servicio de IA ve mi información financiera?'),
    tr('No. Categories are suggested by fixed rules and by your own past choices, computed on this device. All numbers come from a deterministic calculation engine. No external AI service is used.', 'No. Las categorías se sugieren con reglas fijas y con tus propias elecciones anteriores, calculadas en este dispositivo. Todos los números salen de un motor de cálculo determinista. No se usa ningún servicio externo de IA.'),
  ],
  [
    tr('What happens to what I type in Clarity Capture?', '¿Qué pasa con lo que escribo en Clarity Capture?'),
    tr('It is read on this device by Clarity’s own language rules. Nothing is sent to any server or AI provider, and it works offline. Drafts are kept only in memory and cleared when Clarity locks. Only the transactions you approve are saved, encrypted, together with the sentence they came from so you can see where each one came from.', 'Lo leen en este dispositivo las propias reglas de lenguaje de Clarity. No se envía nada a ningún servidor ni proveedor de IA, y funciona sin conexión. Los borradores solo se guardan en memoria y se borran cuando Clarity se bloquea. Solo se guardan, cifrados, los movimientos que apruebas, junto con la frase de la que salieron para que veas el origen de cada uno.'),
  ],
  [
    tr('How is my information protected?', '¿Cómo se protege mi información?'),
    PROTECTED(),
  ],
  [
    tr('How do I export my data?', '¿Cómo exporto mis datos?'),
    tr('Settings → Backup & export. An encrypted backup restores on any browser or on the Clarity mobile app. A CSV export is readable in spreadsheets but is not encrypted, so the app warns you first.', 'Ajustes → Copia de seguridad y exportación. Una copia de seguridad cifrada se restaura en cualquier navegador o en la app móvil de Clarity. Una exportación CSV se puede leer en hojas de cálculo pero no está cifrada, así que la app te avisa primero.'),
  ],
  [
    tr('How do I permanently delete everything?', '¿Cómo elimino todo para siempre?'),
    tr('Settings → Privacy & data → Delete all data. Clarity first destroys the encryption keys stored on this device and then deletes all of its data from this browser, so what remains cannot be decrypted by anyone. Backup files you saved elsewhere are not affected; delete them yourself.', 'Ajustes → Privacidad y datos → Eliminar todos los datos. Primero, Clarity destruye las claves de cifrado guardadas en este dispositivo y luego elimina todos sus datos de este navegador, así que nadie puede descifrar lo que quede. Las copias de seguridad que guardaste en otro lugar no se ven afectadas; elimínalas tú.'),
  ],
];

const PROTECTED = () => tr('Everything is encrypted on this device before it is saved, and your passphrase is what opens it. If you set up a recovery key, it opens it too. If you turn on passkey unlock, this browser also keeps a locked copy of the key, which your device opens only after Face ID, Touch ID, a fingerprint or its screen lock; nothing is sent anywhere. Clarity locks after a while without use and clears your data from memory. The page cannot connect to other servers.', 'Todo se cifra en este dispositivo antes de guardarse, y tu frase de contraseña es lo que lo abre. Si configuras una clave de recuperación, también lo abre. Si activas el desbloqueo con llave de acceso, este navegador guarda además una copia bloqueada de la clave, que tu dispositivo solo abre después de Face ID, Touch ID, una huella o su bloqueo de pantalla; no se envía nada a ningún lado. Clarity se bloquea tras un rato sin uso y borra tus datos de la memoria. La página no puede conectarse a otros servidores.');
/** Phase 64 (review L15): the exact methods, for whoever wants them, under Technical details. */
const METHODS = () => tr('Each record is encrypted with AES-256-GCM using a random key. That key is protected by your passphrase through Argon2id key derivation. A Content Security Policy blocks connections to other servers.', 'Cada registro se cifra con AES-256-GCM usando una clave aleatoria. Esa clave está protegida por tu frase de contraseña mediante derivación de clave Argon2id. Una política de seguridad de contenido (Content Security Policy) bloquea las conexiones a otros servidores.');

export function PrivacyCenter() {
  const data = useData();
  const [persist, setPersist] = useState<PersistState>('unsupported');
  useEffect(() => {
    void persistenceState().then(setPersist);
  }, []);
  return (
    <div>
      <PageBack to="/settings#data" label={tr('Settings', 'Ajustes')} />
      <div className="page-head">
        <div>
          <h1 className="t-title1">{TERMS.privacyCenter}</h1>
          <div className="sub muted t-callout">{tr('What happens to your information.', 'Qué pasa con tu información.')}</div>
        </div>
      </div>
      <div className="grid dash-mid">
        <div className="card">
          {QA().map(([q, a], i) => (
            <div key={q} className="kv" style={{ display: 'block', borderTop: i ? undefined : 0 }}>
              <h2 className="t-headline">{i + 1}. {q}</h2>
              <p className="t-callout muted" style={{ marginBottom: 0 }}>{a}</p>
              {a === PROTECTED() && <Fold title={tr('Technical details', 'Detalles técnicos')} testId="privacy-methods"><p>{METHODS()}</p></Fold>}
            </div>
          ))}
        </div>
        <div className="stack" style={{ alignContent: 'start' }}>
          <div className="card">
            <h2 className="card-title">{tr('This device', 'Este dispositivo')}</h2>
            <div className="kv"><span>{tr('Storage protected from automatic clearing', 'Almacenamiento protegido contra el borrado automático')}</span><span className={`badge ${persist === 'persisted' ? 'pos' : 'warn'}`}>{persist === 'persisted' ? tr('Yes', 'Sí') : persist === 'not-persisted' ? tr('Not granted', 'No concedido') : tr('Unknown', 'Desconocido')}</span></div>
            {persist !== 'persisted' && <button className="btn btn-secondary btn-sm" onClick={() => void requestPersistence().then(setPersist)}>{tr('Ask the browser again', 'Volver a pedirlo al navegador')}</button>}
            <div className="kv"><span>{tr('Installed as an app', 'Instalado como app')}</span><span className="badge">{isStandalone() ? tr('Yes', 'Sí') : tr('No', 'No')}</span></div>
            {!isStandalone() && (
              <div className="callout" style={{ marginTop: 8 }}>
                {tr('Installing protects your data from automatic browser clean-up.', 'Instalar protege tus datos de la limpieza automática del navegador.')}{' '}
                {canPromptInstall() ? (
                  <button className="btn-link" onClick={() => void promptInstall()}>{tr('Install Clarity', 'Instalar Clarity')}</button>
                ) : (
                  <>{tr('Safari on Mac: File → Add to Dock. Chrome or Edge: the install icon in the address bar.', 'Safari en Mac: Archivo → Agregar al Dock. Chrome o Edge: el ícono de instalar en la barra de direcciones.')}</>
                )}
              </div>
            )}
            {!isStandalone() && (
              <div className="callout" style={{ marginTop: 8 }} data-testid="iphone-install">
                <strong>{tr('On iPhone', 'En iPhone')}</strong>
                <ol style={{ margin: '4px 0 8px', paddingLeft: 20 }}>
                  <li>{tr('Open Clarity in Safari.', 'Abre Clarity en Safari.')}</li>
                  <li>{tr('Tap Share, then Add to Home Screen.', 'Toca Compartir y luego Agregar a inicio.')}</li>
                  <li>{tr('Open Clarity from its new icon.', 'Abre Clarity desde su nuevo ícono.')}</li>
                </ol>
                {tr('Safari and the Home Screen app may keep separate data. Adding the app doesn’t move your data. Before you switch, check that Clarity opens here and that you have your backup file; then restore it in the app.', 'Safari y la app de la pantalla de inicio pueden guardar datos por separado. Agregar la app no traslada tus datos. Antes de cambiar, comprueba que Clarity se abre aquí y que tienes el archivo de tu copia de seguridad; luego restáuralo en la app.')}
              </div>
            )}
            <div className="kv"><span>{tr('Last encrypted backup', 'Última copia de seguridad cifrada')}</span><span className="t-footnote">{data.settings.lastBackupAt ? new Date(data.settings.lastBackupAt).toLocaleDateString() : tr('Never', 'Nunca')}</span></div>
          </div>
          <div className="card">
            <h2 className="card-title">{tr('Limits you should know', 'Límites que debes conocer')}</h2>
            <ul className="assumptions" style={{ marginTop: 0 }}>
              <li>{NO_SYNC_NOTICE}</li>
              <li>{tr('Browsers can clear website data, for example when storage is low or, in Safari, when a site that isn\'t installed hasn\'t been used for about a week. Installing Clarity and keeping backups protects you.', 'Los navegadores pueden borrar datos de sitios web, por ejemplo cuando hay poco espacio o, en Safari, cuando un sitio que no está instalado lleva una semana sin usarse. Instalar Clarity y hacer copias de seguridad te protege.')}</li>
              <li>{tr('If you forget your passphrase and lose your recovery key, no one can recover your data.', 'Si olvidas tu frase de contraseña y pierdes tu clave de recuperación, nadie puede recuperar tus datos.')}</li>
              <li>{tr('While the app is unlocked, malicious browser extensions or software on your computer could read what is on screen. Lock the app when you step away.', 'Mientras la app está desbloqueada, extensiones maliciosas del navegador o software en tu computadora podrían leer lo que hay en pantalla. Bloquea la app cuando te alejes.')}</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
