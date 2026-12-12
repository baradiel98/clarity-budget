import { resolveLanguage, type Locale } from '../../../packages/shared/src/i18n';

/**
 * Landing page text in English and Spanish (es-419, Phase 20a). Every claim comes from the app itself; Spanish names of
 * app buttons match the app's Spanish wording (Settings → Privacidad y datos → Eliminar todos los datos, ¿Por qué?,
 * ¿Me alcanza para esto?, Disponible para gastar). Spanish needs a native-speaker review before release.
 * The screenshots stay in English (the app's sample data is English), and the Spanish footer says so.
 */
const EN = {
  htmlLang: 'en',
  title: 'Clarity: know what you can spend today',
  description: 'Clarity shows what you can safely spend today, after the bills already on their way. Private and encrypted on your device. No bank login.',
  nav: { home: 'Clarity, back to top', sections: 'Sections', how: 'How it works', privacy: 'Privacy', questions: 'Questions', open: 'Open Clarity', switchTo: 'Español', switchShort: 'ES', switchLabel: 'Ver esta página en español' },
  hero: {
    h1: 'Know what you can spend today.',
    lede: 'Clarity sets aside the bills and payments already on their way, so the number you see is money you can actually use.',
    open: 'Open Clarity', how: 'See how it works',
    visual: 'Clarity on a phone, showing Safe to Spend and the explanation behind it',
    whyAlt: 'Why this number? Safe to Spend explained line by line',
    homeAlt: 'Clarity Home: Safe to Spend $2,421.42, with budgets below',
  },
  story: {
    h2: 'Built around the question you actually ask.',
    sub: 'Not where did it go, but what is left for this week.',
    steps: [
      { shot: 'why', title: 'One number, explained', body: 'Safe to Spend counts your balances, the bills and paychecks scheduled ahead, and the reserve you choose. Tap Why? to see every line.', alt: 'Why this number? with the balance, paycheck and each bill listed' },
      { shot: 'afford', title: 'Ask before you buy', body: 'Can I afford this? checks a purchase against everything scheduled, and shows your new lowest point before you commit.', alt: 'Can I afford this? for $120 concert tickets: Yes, through Dec 31' },
      { shot: 'planning', title: 'See the low point coming', body: 'Planning lays out paydays and bills over the coming weeks, so a tight week is no surprise.', alt: 'Planning: lowest projected balance $2,621.42 on Dec 1, with paydays and bills over time' },
    ],
  },
  bento: {
    h2: 'Everything else stays simple.',
    budget: { title: 'Budgets that show the pace', body: 'See what is left this month and whether you are ahead of an even pace.', alt: 'Budget: $720.75 left to spend of $960.00, $176.75 under an even pace' },
    capture: { title: 'Say what you spent', body: 'Type “I spent $45 at Walmart” and Clarity Capture drafts it. You approve before anything is saved.', alt: 'Clarity Capture with example sentences' },
    import: { title: 'Import a statement', body: 'Bring in a CSV from your bank. It is read on your device and you approve every row.' },
    phone: { title: 'On your phone', body: 'Add Clarity to your Home Screen from the browser. It works offline.' },
    tx: { title: 'Every transaction, sorted', body: 'Income and spending side by side, searchable, with categories you can trust.', alt: 'Transactions: income $1,860.00, spending $1,723.73, and a list of purchases' },
  },
  privacy: {
    eyebrow: 'Privacy', h2: 'Your money stays on your device.',
    items: [
      { title: 'No account, no bank login', body: 'There is no sign-up, so Clarity never has your name, email or bank details.' },
      { title: 'Encrypted on your device', body: 'Every record is encrypted with AES-256-GCM and unlocked by your passphrase.' },
      { title: 'No cloud copy', body: 'Your data lives in this browser on this device, and nowhere else.' },
      { title: 'No tracking, no outside AI', body: 'No analytics or ads. Numbers come from a fixed calculation engine on your device.' },
    ],
  },
  faq: {
    h2: 'Questions, answered plainly.', sub: 'Clarity is honest about what it does not do, too.',
    items: [
      ['Does Clarity connect to my bank?', 'No. You add transactions yourself, type them into Clarity Capture, or import a CSV statement from your bank. Nothing is uploaded.'],
      ['Can I try it without entering my own data?', 'Yes. Choose Explore sample data on the first screen. Nothing is saved, and Exit demo takes you back.'],
      ['Can I use it on my phone?', 'Yes. Open Clarity in your phone’s browser and add it to your Home Screen. Apps for iPhone and Android are in development.'],
      ['Do my devices stay in sync?', 'Not automatically. Move your data between devices with an encrypted backup file from Settings.'],
      ['What if I forget my passphrase?', 'If you saved a recovery key during setup, use it to unlock Clarity. Without the passphrase or the recovery key, no one can open your data.'],
      ['Is Clarity available in Spanish?', 'Yes. Clarity follows your device’s language, or choose English or Español in Settings. The whole app is in Spanish, including the sample data. Clarity Capture and Ask Clarity understand simple Spanish sentences, like the examples they show.'],
      ['How do I delete everything?', 'Settings, then Privacy & data, then Delete all data. Clarity destroys its encryption keys first, so what remains cannot be read.'],
    ] as [string, string][],
  },
  closing: { h2: 'Start with today’s number.', body: 'Open it in your browser. Your data never leaves your device.', open: 'Open Clarity' },
  footer: 'Screens show Clarity’s built-in sample data.',
};

export type Copy = typeof EN;

const ES: Copy = {
  htmlLang: 'es-419',
  title: 'Clarity: sabe cuánto puedes gastar hoy',
  description: 'Clarity te muestra cuánto puedes gastar hoy sin riesgo, después de las cuentas que ya vienen en camino. Privado y cifrado en tu dispositivo. Sin iniciar sesión en tu banco.',
  nav: { home: 'Clarity, volver al inicio', sections: 'Secciones', how: 'Cómo funciona', privacy: 'Privacidad', questions: 'Preguntas', open: 'Abrir Clarity', switchTo: 'English', switchShort: 'EN', switchLabel: 'View this page in English' },
  hero: {
    h1: 'Sabe cuánto puedes gastar hoy.',
    lede: 'Clarity aparta las cuentas y los pagos que ya vienen en camino, para que el número que ves sea dinero que de verdad puedes usar.',
    open: 'Abrir Clarity', how: 'Ver cómo funciona',
    visual: 'Clarity en un teléfono, con Disponible para gastar y la explicación detrás',
    whyAlt: '¿Por qué este número? Disponible para gastar explicado línea por línea (pantalla en inglés)',
    homeAlt: 'Inicio de Clarity: Disponible para gastar $2,421.42, con los presupuestos debajo (pantalla en inglés)',
  },
  story: {
    h2: 'Pensado para la pregunta que de verdad te haces.',
    sub: 'No en qué se fue, sino cuánto queda para esta semana.',
    steps: [
      { shot: 'why', title: 'Un número, explicado', body: 'Disponible para gastar toma en cuenta tus saldos, las cuentas y los sueldos programados, y la reserva que elijas. Toca ¿Por qué? para ver cada línea.', alt: '¿Por qué este número? con el saldo, el sueldo y cada cuenta (pantalla en inglés)' },
      { shot: 'afford', title: 'Pregunta antes de comprar', body: '¿Me alcanza para esto? revisa una compra contra todo lo programado y te muestra tu nuevo punto más bajo antes de decidir.', alt: '¿Me alcanza para esto? para boletos de concierto de $120: Sí, hasta el 31 de diciembre (pantalla en inglés)' },
      { shot: 'planning', title: 'Ve venir el punto más bajo', body: 'Planificación muestra los días de pago y las cuentas de las próximas semanas, para que una semana justa no te tome por sorpresa.', alt: 'Planificación: saldo más bajo previsto $2,621.42 el 1 de diciembre, con días de pago y cuentas (pantalla en inglés)' },
    ],
  },
  bento: {
    h2: 'Todo lo demás sigue siendo simple.',
    budget: { title: 'Presupuestos que muestran el ritmo', body: 'Ve cuánto te queda este mes y si vas por debajo de un ritmo parejo.', alt: 'Presupuesto: quedan $720.75 de $960.00, $176.75 por debajo de un ritmo parejo (pantalla en inglés)' },
    capture: { title: 'Di en qué gastaste', body: 'Escribe “Gasté $45 en Walmart” y Clarity Capture prepara el movimiento. Tú lo apruebas antes de que se guarde.', alt: 'Clarity Capture con frases de ejemplo (pantalla en inglés)' },
    import: { title: 'Importa un estado de cuenta', body: 'Trae un CSV de tu banco. Se lee en tu dispositivo y tú apruebas cada fila.' },
    phone: { title: 'En tu teléfono', body: 'Agrega Clarity a tu pantalla de inicio desde el navegador. Funciona sin conexión.' },
    tx: { title: 'Cada movimiento, en orden', body: 'Ingresos y gastos lado a lado, con búsqueda y categorías en las que puedes confiar.', alt: 'Movimientos: ingresos $1,860.00, gastos $1,723.73 y una lista de compras (pantalla en inglés)' },
  },
  privacy: {
    eyebrow: 'Privacidad', h2: 'Tu dinero se queda en tu dispositivo.',
    items: [
      { title: 'Sin cuenta, sin acceso a tu banco', body: 'No hay registro, así que Clarity nunca tiene tu nombre, tu correo ni tus datos bancarios.' },
      { title: 'Cifrado en tu dispositivo', body: 'Cada registro se cifra con AES-256-GCM y se desbloquea con tu frase de contraseña.' },
      { title: 'Sin copia en la nube', body: 'Tus datos viven en este navegador, en este dispositivo, y en ningún otro lugar.' },
      { title: 'Sin rastreo, sin IA externa', body: 'Sin analítica ni anuncios. Los números salen de un motor de cálculo fijo en tu dispositivo.' },
    ],
  },
  faq: {
    h2: 'Preguntas, respondidas sin rodeos.', sub: 'Clarity también es honesto sobre lo que no hace.',
    items: [
      ['¿Clarity se conecta a mi banco?', 'No. Agregas los movimientos tú mismo, los escribes en Clarity Capture o importas un estado de cuenta en CSV de tu banco. No se sube nada.'],
      ['¿Puedo probarlo sin ingresar mis propios datos?', 'Sí. En la primera pantalla elige Explorar datos de ejemplo. No se guarda nada, y Salir del ejemplo te regresa al inicio.'],
      ['¿Puedo usarlo en mi teléfono?', 'Sí. Abre Clarity en el navegador de tu teléfono y agrégalo a tu pantalla de inicio. Las apps para iPhone y Android están en desarrollo.'],
      ['¿Mis dispositivos se mantienen sincronizados?', 'No automáticamente. Pasa tus datos de un dispositivo a otro con un archivo de copia de seguridad cifrada desde Ajustes.'],
      ['¿Y si olvido mi frase de contraseña?', 'Si guardaste una clave de recuperación al configurar Clarity, úsala para desbloquearlo. Sin la frase de contraseña ni la clave de recuperación, nadie puede abrir tus datos.'],
      ['¿Clarity está en español?', 'Sí. Clarity sigue el idioma de tu dispositivo, o elige English o Español en Ajustes. Toda la app está en español, incluidos los datos de ejemplo. Clarity Capture y Pregúntale a Clarity entienden frases sencillas en español, como los ejemplos que muestran.'],
      ['¿Cómo borro todo?', 'Ajustes, luego Privacidad y datos, luego Eliminar todos los datos. Clarity destruye primero sus claves de cifrado, así que lo que queda no se puede leer.'],
    ],
  },
  closing: { h2: 'Empieza con el número de hoy.', body: 'Ábrelo en tu navegador. Tus datos nunca salen de tu dispositivo.', open: 'Abrir Clarity' },
  footer: 'Las pantallas muestran los datos de ejemplo de Clarity, en inglés.',
};

export const COPY: Record<Locale, Copy> = { en: EN, es: ES };

/** Same key and rule as the app: a stored 'en' or 'es' wins, otherwise the browser's language ('es…' → Spanish). */
export const LANGUAGE_KEY = 'clarity.language';

export function initialLocale(search: string, stored: string | null, browserTags: readonly string[]): Locale {
  const q = new URLSearchParams(search).get('lang');
  if (q === 'en' || q === 'es') return q;
  const pref = stored === 'en' || stored === 'es' ? stored : 'system';
  return resolveLanguage(pref, browserTags[0]);
}
