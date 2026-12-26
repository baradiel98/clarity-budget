import { useRef, type RefObject } from 'react';
import { getLocale, tr } from '@clarity/shared';

/** Real screens of the app on its sample data (scripts/starter-shots.mjs makes them), by day and by night, in both languages. */
const shots = () => [
  { id: 'planning', title: tr('What is coming, day by day', 'Lo que viene, día por día'), text: tr('Paydays and bills in order, with the balance each one leaves.', 'Días de pago y cuentas en orden, con el saldo que deja cada uno.'), alt: tr('Planning, with the lowest balance ahead and each day’s bills and paychecks', 'Planificación, con el saldo más bajo que viene y los pagos y sueldos de cada día') },
  { id: 'afford', title: tr('An answer before you buy', 'Una respuesta antes de comprar'), text: tr('Enter a price. Clarity checks it against everything already scheduled.', 'Escribe un precio. Clarity lo compara con todo lo que ya está programado.'), alt: tr('Can I afford this? answering yes for a $120.00 purchase, with the lowest balance it leaves', '¿Me alcanza para esto? responde que sí para una compra de $120.00, con el saldo más bajo que deja') },
  { id: 'budget', title: tr('What is left in each budget', 'Lo que queda en cada presupuesto'), text: tr('One tile for each category. It empties as you spend.', 'Un recuadro por categoría. Se vacía a medida que gastas.'), alt: tr('Budget, with what is left this month in each category', 'Presupuesto, con lo que queda este mes en cada categoría') },
];

const facts = (): { id: string; k: string; v: string }[] => [
  { id: 'price', k: tr('What it costs', 'Cuánto cuesta'), v: tr('Free while in beta. There is nothing to pay and no card to enter.', 'Gratis durante la beta. No hay nada que pagar ni tarjeta que ingresar.') },
  { id: 'where', k: tr('Where your data is', 'Dónde están tus datos'), v: tr('Only in this browser, on this device, encrypted. There is no account and no server holding your finances, so we can’t see them. Clearing this browser’s data erases them, so keep a backup.', 'Solo en este navegador, en este dispositivo, cifrados. No hay cuenta ni servidor que guarde tus finanzas, así que no podemos verlas. Si borras los datos de este navegador, se eliminan: guarda una copia de seguridad.') },
  { id: 'forgot', k: tr('If you forget your passphrase', 'Si olvidas tu frase de contraseña'), v: tr('Your recovery key opens your data. If you lose both, nobody can open it, and that includes us. Keep the key somewhere safe, away from this device.', 'Tu clave de recuperación abre tus datos. Si pierdes las dos, nadie puede abrirlos, tampoco nosotros. Guarda la clave en un lugar seguro, lejos de este dispositivo.') },
  { id: 'devices', k: tr('Using another device', 'Usar otro dispositivo'), v: tr('Your devices don’t sync. To move your data, save an encrypted backup file in Settings and restore it on the other device.', 'Tus dispositivos no se sincronizan. Para pasar tus datos, guarda una copia de seguridad cifrada en Ajustes y restáurala en el otro dispositivo.') },
  { id: 'import', k: tr('Files you can bring in', 'Archivos que puedes traer'), v: tr('Statements from your bank as CSV, TSV or TXT, and a budget as PDF. OFX, QFX, Excel files and photos don’t work yet. You check everything before it is saved.', 'Estados de cuenta de tu banco en CSV, TSV o TXT, y un presupuesto en PDF. Los archivos OFX, QFX, de Excel y las fotos todavía no funcionan. Revisas todo antes de que se guarde.') },
  { id: 'leave', k: tr('Taking it out, or deleting it', 'Sacarlos o eliminarlos'), v: tr('Settings lets you export your transactions to a spreadsheet file (CSV, not encrypted), or delete everything for good.', 'En Ajustes puedes exportar tus movimientos a un archivo para hoja de cálculo (CSV, sin cifrar) o eliminar todo para siempre.') },
  { id: 'beta', k: tr('This is a beta', 'Esto es una beta'), v: tr('Clarity is still being tested and doesn’t have its own web address yet. If the address changes, your data won’t follow by itself: move it with a backup.', 'Clarity todavía está en pruebas y aún no tiene su propia dirección web. Si la dirección cambia, tus datos no se pasan solos: llévalos con una copia de seguridad.') },
];

/** Takes the reader to the facts below the first screen; the heading takes the focus, so the keyboard and screen readers follow. */
export function useFacts() {
  const head = useRef<HTMLHeadingElement>(null);
  const show = () => { head.current?.focus({ preventScroll: true }); head.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); };
  return { head, show };
}

/** The QA review (D2, D6): below the starter page's first screen, what Clarity looks like and the facts to decide on. */
export function WelcomeFacts({ head, onStart }: { head: RefObject<HTMLHeadingElement | null>; onStart: () => void }) {
  return (
    <>
      <section className="wl-look" aria-labelledby="wl-look-h" data-testid="welcome-screens">
        <h2 id="wl-look-h">{tr('A look inside', 'Un vistazo por dentro')}</h2>
        <p className="wl-look-sub">{tr('Real screens of Clarity, showing sample data.', 'Pantallas reales de Clarity, con datos de ejemplo.')}</p>
        <div className="wl-shots">
          {shots().map((s) => (
            <figure key={s.id}>
              <picture>
                <source media="(prefers-color-scheme: dark)" srcSet={`/shots/${s.id}-${getLocale()}-dark.webp`} />
                <img src={`/shots/${s.id}-${getLocale()}-light.webp`} alt={s.alt} width={390} height={520} loading="lazy" decoding="async" />
              </picture>
              <figcaption><b>{s.title}</b><span>{s.text}</span></figcaption>
            </figure>
          ))}
        </div>
      </section>
      <section className="wl-facts" aria-labelledby="wl-facts-h" data-testid="welcome-facts">
        <h2 id="wl-facts-h" ref={head} tabIndex={-1}>{tr('Before you start', 'Antes de comenzar')}</h2>
        <dl>{facts().map((f) => <div key={f.id} data-fact={f.id}><dt>{f.k}</dt><dd>{f.v}</dd></div>)}</dl>
        <button className="btn btn-lg wl-start" onClick={onStart}>{tr('Create my passphrase', 'Crear mi frase de contraseña')}</button>
      </section>
    </>
  );
}
