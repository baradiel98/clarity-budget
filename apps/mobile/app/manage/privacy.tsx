import { NO_SYNC_NOTICE, TERMS, tr } from '@clarity/shared';
import { useSession } from '../../src/state/session';
import { Card } from '../../src/ui/Card';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';

export default function Privacy() {
  const s = useSession();
  const qa: [string, string][] = [
    [tr('What information is collected?', '¿Qué información se recopila?'), tr('Only what you enter or import: accounts, balances, transactions, categories, bills, income and settings. There is no sign-up, so we don’t have your name, email or bank details. The app contains no analytics, tracking or advertising code.', 'Solo lo que escribes o importas: cuentas, saldos, movimientos, categorías, facturas, ingresos y ajustes. No hay registro, así que no tenemos tu nombre, correo ni datos bancarios. La app no contiene código de analítica, rastreo ni publicidad.')],
    [tr('Where is my financial information stored?', '¿Dónde se guarda mi información financiera?'), tr('In an encrypted database inside this app’s private storage on this phone, and nowhere else. There is no Clarity server or cloud copy. Android system backups of the app are turned off.', 'En una base de datos cifrada dentro del almacenamiento privado de esta app en este teléfono, y en ningún otro lugar. No hay servidor de Clarity ni copia en la nube. Las copias de seguridad del sistema Android para la app están desactivadas.')],
    [tr('How are uploaded statements processed?', '¿Cómo se procesan los estados de cuenta que subo?'), tr('The file you pick is read by the app on this phone. It is never uploaded. The app’s temporary copy is deleted right after reading, and only the transactions you approve are saved, encrypted.', 'La app lee en este teléfono el archivo que eliges. Nunca se sube. La copia temporal de la app se elimina justo después de leerla, y solo se guardan, cifrados, los movimientos que apruebes.')],
    [tr('Does any AI service see my financial information?', '¿Algún servicio de IA ve mi información financiera?'), tr('No. Category suggestions come from fixed rules and your own past choices, computed on this phone. All numbers come from a deterministic calculation engine.', 'No. Las sugerencias de categoría vienen de reglas fijas y de tus propias elecciones anteriores, calculadas en este teléfono. Todas las cifras vienen de un motor de cálculo determinista.')],
    [tr('What happens to what I type in Clarity Capture?', '¿Qué pasa con lo que escribo en Clarity Capture?'), tr('It is read on this phone by Clarity’s own language rules. Nothing is sent to any server or AI provider, and it works offline. Drafts are kept only in memory and cleared when Clarity locks. Only the transactions you approve are saved, encrypted, with the sentence they came from.', 'Se lee en este teléfono con las reglas de lenguaje propias de Clarity. No se envía nada a ningún servidor ni proveedor de IA, y funciona sin conexión. Los borradores se guardan solo en memoria y se borran cuando Clarity se bloquea. Solo se guardan, cifrados, los movimientos que apruebes, con la frase de la que salieron.')],
    [tr('How is my information protected?', '¿Cómo se protege mi información?'), tr(`Every record is encrypted with AES-256-GCM using a random key. That key is protected by your passphrase (Argon2id) and, optionally, a recovery key.${s.biometric.enabled ? ` A copy is held in the phone’s secure hardware and released only after ${s.biometric.label}.` : ''} The app locks when you leave it and hides its content in the app switcher. On Android, screenshots of the app are blocked.`, `Cada registro se cifra con AES-256-GCM usando una clave aleatoria. Esa clave está protegida por tu frase de contraseña (Argon2id) y, opcionalmente, por una clave de recuperación.${s.biometric.enabled ? ` Una copia se guarda en el hardware seguro del teléfono y solo se usa después de ${s.biometric.label}.` : ''} La app se bloquea cuando la dejas y oculta su contenido en el selector de apps. En Android, se bloquean las capturas de pantalla de la app.`)],
    [tr('How do I export my data?', '¿Cómo exporto mis datos?'), tr('Settings → Backup & export. An encrypted backup restores on any phone or the web app. CSV export is readable in spreadsheets but is not encrypted, so the app warns you first.', 'Ajustes → Copia de seguridad y exportación. Una copia de seguridad cifrada se restaura en cualquier teléfono o en la app web. La exportación CSV se puede leer en hojas de cálculo pero no está cifrada, así que la app te avisa primero.')],
    [tr('How do I permanently delete everything?', '¿Cómo elimino todo para siempre?'), tr('Settings → Delete all data. The app destroys the encryption keys stored with your data, deletes the database, and then removes the key saved for biometric unlock. If the phone refuses to remove something, Clarity tells you and tries again each time it opens. Backup files you saved elsewhere are not affected.', 'Ajustes → Eliminar todos los datos. La app destruye las claves de cifrado guardadas con tus datos, elimina la base de datos y luego quita la clave guardada para el desbloqueo biométrico. Si el teléfono se niega a quitar algo, Clarity te avisa y lo intenta de nuevo cada vez que se abra. Las copias de seguridad que guardaste en otro lugar no se ven afectadas.')],
  ];
  return (
    <SubScreen title={TERMS.privacyCenter}>
      {qa.map(([q, a], i) => (
        <Card key={q}>
          <T variant="headline">{i + 1}. {q}</T>
          <T color="textSecondary" style={{ marginTop: 6 }}>{a}</T>
        </Card>
      ))}
      <Card title={tr('Limits you should know', 'Límites que debes conocer')}>
        <T color="textSecondary">• {NO_SYNC_NOTICE}</T>
        <T color="textSecondary">{tr('• If you forget your passphrase and lose your recovery key, no one can recover your data.', '• Si olvidas tu frase de contraseña y pierdes tu clave de recuperación, nadie puede recuperar tus datos.')}</T>
        <T color="textSecondary">{tr('• Deleting the app deletes its data. Keep an encrypted backup.', '• Eliminar la app elimina sus datos. Guarda una copia de seguridad cifrada.')}</T>
      </Card>
    </SubScreen>
  );
}
