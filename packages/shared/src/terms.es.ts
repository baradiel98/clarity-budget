/**
 * Phase 20: Spanish (es-419, "tú") for every text in terms.ts. Typed against the English list (TermsDict), so a missing
 * or misnamed entry fails the typecheck. Draft wording: needs review by a native speaker before release (see
 * PROJECT_MEMORY, Phase 20 glossary). Amounts keep "$" and the decimal point.
 */
import type { TermsDict } from './terms';
import type { TransferSettlementChoice } from './terms';

const pl = (n: number, one: string, many: string) => (n === 1 ? one : many);
const verbEs = (v: 'Select' | 'Tap') => (v === 'Tap' ? 'Toca' : 'Selecciona');

const TRANSFER_STATUS_OPTIONS_ES: readonly { value: TransferSettlementChoice; label: string }[] = [
  { value: 'both', label: 'Procesada por ambos bancos' },
  { value: 'sent', label: 'Enviada · esperando el depósito' },
  { value: 'received', label: 'Recibida · aún no procesada por el banco que envía' },
  { value: 'none', label: 'Aún no procesada por ningún banco' },
];

export const TERMS_ES: TermsDict = {
  TERMS: {
    appName: 'Clarity',
    projectedMonthEnd: 'Saldo proyectado a fin de mes',
    recordedBalance: 'Saldo registrado actual',
    availableCash: 'Efectivo disponible',
    safeToSpend: 'Disponible para gastar',
    lowestBalance: 'Saldo más bajo este mes',
    lowestBeforeIncome: 'Más bajo antes del próximo ingreso',
    endOfDay: 'Proyección al final de hoy',
    canIAfford: '¿Me alcanza para esto?',
    whyThisNumber: '¿Por qué este número?',
    upcoming: 'Próximos',
    addTransaction: 'Agregar movimiento',
    importStatement: 'Importar estado de cuenta',
    privacyCenter: 'Centro de privacidad',
    minReserve: 'Reserva mínima de efectivo',
    cardOwed: 'Deuda en tarjetas',
    shortBy: 'Faltan',
    tabs: { home: 'Inicio', transactions: 'Movimientos', planning: 'Planificación', settings: 'Ajustes', more: 'Más' },
  },
  TX_PLANNED_NOT_INCLUDED: (n) =>
    n === 1
      ? '1 movimiento planificado con fecha posterior a hoy aparece en la lista, pero no se incluye en estos totales.'
      : `${n} movimientos planificados con fecha posterior a hoy aparecen en la lista, pero no se incluyen en estos totales.`,
  DESTINATIONS: {
    ask: { title: 'Pregúntale a Clarity', subtitle: 'Preguntas sobre tus registros, tu calendario y tu proyección' },
    insights: { title: 'Análisis', subtitle: 'Pagos repetidos, cambios en tus gastos y actividad inusual' },
    capture: { title: 'Clarity Capture', subtitle: 'Dile a Clarity en qué gastaste' },
    budget: { title: 'Presupuesto', subtitle: 'Montos mensuales por categoría y lo que has gastado' },
    reports: { title: 'Reportes', subtitle: 'Ingresos y gastos registrados por mes y categoría' },
    netWorth: { title: 'Patrimonio neto', subtitle: 'Todo lo que tienes menos todo lo que debes' },
  },
  HOLDING_KIND_LABEL: {
    home: 'Casa o propiedad',
    vehicle: 'Vehículo',
    investment: 'Inversiones',
    retirement: 'Jubilación',
    other_asset: 'Otro activo',
    mortgage: 'Hipoteca',
    loan: 'Préstamo',
    other_debt: 'Otra deuda',
  },
  OCCURRENCE_STATUS_LABEL: {
    confirmed: 'Pagado',
    expected: 'Programado',
    estimated: 'Estimado',
    unknown: 'Monto desconocido',
    skipped: 'Omitido',
    overdue: 'Vencido',
    scheduled_tx: 'Planificado',
  },
  INCOME_STATUS_LABEL: {
    confirmed: 'Recibido',
    expected: 'Esperado',
    estimated: 'Estimado',
    unknown: 'Monto desconocido',
    skipped: 'Omitido',
    overdue: 'Sin registrar',
    scheduled_tx: 'Planificado',
  },
  NO_SYNC_NOTICE:
    'Tus datos se guardan solo en este dispositivo. Los cambios que hagas aquí no aparecen en tus otros dispositivos hasta que los pases con una copia de seguridad cifrada.',
  STATUS_HELP: {
    expected: (i) => (i ? 'Monto fijo, aún no recibido. Se cuenta en las proyecciones.' : 'Monto fijo, aún no pagado. Se cuenta en las proyecciones.'),
    estimated: () => 'El monto es un estimado. Se cuenta en las proyecciones; registra el monto real cuando ocurra.',
    unknown: () => 'Todavía no tiene monto, así que no se cuenta. Agrega el monto para incluirlo.',
    overdue: (i) => (i ? 'Aún no está registrado, así que no se cuenta.' : 'La fecha ya pasó y no hay un pago registrado. Se cuenta como si venciera hoy.'),
    scheduled_tx: () => 'Un movimiento con fecha futura que ingresaste. Se cuenta en su fecha.',
    confirmed: (i) => (i ? 'Registrado como recibido.' : 'Registrado como pagado.'),
    skipped: () => 'Omitido. No se cuenta.',
  },
  UPCOMING_NOTE: 'Elige un elemento para marcarlo como pagado o registrarlo. Nada de esto queda registrado hasta que lo hagas. Los montos estimados (≈) pueden cambiar.',
  UPCOMING_LATER_TITLE: 'Más adelante · también se cuenta en Disponible para gastar',
  BALANCE_ENTRY_HINT:
    'Ingresa el saldo procesado (confirmado) que muestra tu banco ahora mismo, sin movimientos pendientes. Si la cuenta está sobregirada, escribe un signo menos (por ejemplo -50.00). Todo lo que registres después con fecha de hoy o posterior se suma a ese saldo; si algo con fecha de hoy ya está en este saldo, marca “Ya incluido” al registrarlo.',
  LOWEST_THROUGH: (date) => `Más bajo hasta el ${date}`,
  LOWEST_MONTH_SUB: (date, monthEnd) => `${date} · hasta el ${monthEnd}`,
  PAST_DUE_TITLE: 'Vencidos',
  CATCHUP_TITLE: 'Ponte al día',
  CATCHUP_COUNT: (n) => `${n} ${pl(n, 'vencido', 'vencidos')}`,
  PAST_DUE_SUMMARY: (n, oldest, onlyName) =>
    n === 1 ? `${onlyName ?? '1 elemento'}, con vencimiento el ${oldest}, necesita una decisión` : `${n} elementos desde el ${oldest} necesitan una decisión`,
  CATCHUP_HINT:
    'Todavía no hay nada registrado para estos, así que Clarity no puede saber si se pagaron. Para cada uno: si ya lo pagaste, usa Marcar como pagado y elige ese pago (nada se agrega dos veces); si ya no aplica, omítelo; si no, déjalo aquí. Las facturas sin pagar se siguen contando como vencidas hoy; los ingresos no se cuentan hasta que los registres.',
  CATCHUP_DONE: 'Todo al día. No hay nada vencido.',
  CATCHUP_ACTION_LABEL: (verb, name, due) => `${verb}: ${name}, vence el ${due}`,
  PAID_TITLE: 'Pagado este mes',
  PAID_HINT: (month, open) => `Elementos programados registrados como pagados o recibidos en ${month}, según la fecha del movimiento. ${verbEs(open)} uno para abrirlo.`,
  PAID_EMPTY: (month) => `Todavía no se ha registrado nada programado como pagado en ${month}. Cuando uses Marcar como pagado (o vincules un pago), aparecerá aquí.`,
  PAID_DUE: (date) => `vence el ${date}`,
  BALANCE_ENTRY_SHORT: 'El saldo procesado que muestra tu banco ahora mismo.',
  BALANCE_ENTRY_MORE: 'Más sobre este saldo',
  CARD_BALANCE_ENTRY_HINT:
    'Ingresa el saldo procesado (confirmado) de tu tarjeta ahora mismo, sin movimientos pendientes. Elige “A favor” si la tarjeta te debe dinero (por ejemplo, después de un reembolso).',
  UPDATE_BALANCE_HINT:
    'Ingresa el saldo procesado (confirmado) que muestra tu banco ahora mismo, sin movimientos pendientes (escribe un signo menos si está sobregirada). Clarity lo compara con su propio saldo procesado y registra la diferencia como un ajuste con tu motivo; el historial no cambia y los movimientos pendientes siguen pendientes. Los movimientos procesados que registres después con fecha anterior a hoy se consideran ya incluidos en este saldo.',
  UPDATE_BALANCE_PENDING_NOTE:
    'Estos siguen pendientes en Clarity. Si alguno ya se procesó en tu banco, márcalo como procesado primero para que no se cuente dos veces.',
  SIGNED_BALANCE_ERROR: 'Ingresa un saldo como 1250.00, o -50.00 si la cuenta está sobregirada.',
  CARD_BALANCE_ERROR: 'Ingresa el monto sin signo y luego elige Adeudado o A favor.',
  ALREADY_INCLUDED_LABEL: (date, account) => (account ? `Ya incluido en el saldo de ${account} al ${date}` : `Ya incluido en el saldo de esta cuenta al ${date}`),
  ALREADY_INCLUDED_HINT: 'Se guarda en tu historial, pero no se vuelve a sumar al saldo de la cuenta.',
  HISTORY_ONLY_BADGE: 'Ya en el saldo',
  HISTORY_ONLY_REASON: (date) => `Ya incluido en el saldo al ${date}. Se guarda en el historial, no se vuelve a sumar.`,
  BEFORE_OPENING_BADGE: 'Antes de agregar la cuenta',
  BEFORE_OPENING_REASON: (date) =>
    `Tiene fecha anterior al ${date}, cuando se agregó esta cuenta, y ya se había procesado, así que ya está en el saldo inicial (procesado). Se guarda en el historial, no se vuelve a sumar. (Un movimiento que en ese momento seguía pendiente no está incluido y sí se cuenta.)`,
  PENDING_MATCH_TITLE: 'Esta diferencia coincide con movimientos pendientes',
  PENDING_MATCH_NOTE:
    'Si alguno ya se procesó en tu banco, márcalo como procesado y Clarity volverá a calcular. Si registras la diferencia como ajuste, se contaría dos veces cuando el movimiento se procese.',
  PENDING_PARTIAL_TITLE: 'Los movimientos pendientes podrían explicar parte o toda esta diferencia',
  PENDING_PARTIAL_NOTE: (difference) =>
    `Si uno o más ya se procesaron en tu banco (quizá por otro monto), márcalos como procesados y Clarity volverá a calcular. Clarity solo revisa combinaciones exactas de hasta 3 movimientos, así que varios de estos juntos también podrían sumar toda la diferencia. Si ahora registras ${difference} y después se procesan, la parte que se superpone se cuenta dos veces.`,
  MATCH_CHOICE_TITLE: '¿Esta fila es uno de estos movimientos que ya están en Clarity?',
  MATCH_NONE_LABEL: (n) => (n === 1 ? 'Es otro movimiento, no este. Importarlo como nuevo' : `Es otro movimiento, ninguno de estos ${n}. Importarlo como nuevo`),
  MATCH_SKIP_LABEL: 'Dejarla fuera',
  MATCH_PENDING_NOTE: 'Se marcará como procesado y se vinculará con esta fila. No se agrega nada nuevo.',
  MATCH_POSTED_NOTE: 'Ya está procesado en Clarity: esta fila se vinculará con él. No se agrega nada nuevo.',
  MATCH_AMOUNT_NOTE: (clarity, statement, difference) =>
    `Clarity tiene ${clarity}; el estado de cuenta muestra ${statement} (diferencia de ${difference}). Si son el mismo movimiento (una propina, una comisión, un depósito parcial), Clarity conserva el monto original; la revisión de saldo de abajo muestra los ${difference} para que los registres o edites el movimiento.`,
  MATCH_TAKEN: (row) => `ya elegido para la fila ${row}`,
  MATCH_STALE_TITLE: (days) => `Movimientos pendientes más antiguos (fuera del periodo normal de ${days} días para buscar coincidencias)`,
  MATCH_TRANSFER_NOTE: (other) =>
    `Solo se vincula el lado de esta cuenta en la transferencia. El lado de ${other} queda como está hasta que aparezca en su propio estado de cuenta (o lo marques como procesado).`,
  MATCH_FEE_LABEL: (fee, account) => `Es este, y el banco cobró una comisión de transferencia de ${fee} (registrada como gasto en ${account})`,
  MATCH_FEE_NOTE: (fee, principal, account) =>
    `Clarity registra la transferencia por ${principal} y la comisión de ${fee} como un gasto aparte en ${account}. No se cambia nada más. Si no estás seguro de que la diferencia sea una comisión, deja la fila fuera y consulta con tu banco.`,
  MATCH_RETURN_LABEL: 'Es la devolución de este pago de tarjeta',
  MATCH_RETURN_NOTE: (paying, card) =>
    `Clarity registra el dinero que regresa a ${paying} y marca el pago como devuelto: ya no cuenta como pago de ${card}, así que la deuda de ${card} vuelve a contarse completa. No se cuenta como ingreso. El pago se conserva (con su historial); al deshacer se elimina la devolución.`,
  MATCH_PARTIAL_RETURN_LABEL: 'Es una devolución parcial de este pago de tarjeta',
  MATCH_PARTIAL_RETURN_NOTE: (returned, payment, left, card) => `Solo regresaron ${returned} del pago de ${payment}; los otros ${left} siguen contando como pago de ${card}.`,
  RETURN_ROW_BADGE: 'Pago de tarjeta devuelto',
  RETURN_ROW_TEXT: (amount, payment, date, card) => `Vinculado como la devolución de ${amount} del pago de ${payment} a ${card} del ${date}; no se importa como ingreso.`,
  STATEMENT_RETURN_LABEL: (row, date, description, amount) => `Es la devolución del pago de tarjeta de la fila ${row}: ${date} · ${description} · ${amount}`,
  STATEMENT_RETURN_NOTE: (row) =>
    `Clarity importa la fila ${row} como un pago a tu tarjeta de crédito y registra esta fila como su devolución: el dinero que regresa no se cuenta como ingreso y el pago ya no cuenta como pago de la tarjeta. La fila ${row} debe importarse como una transferencia a la tarjeta de crédito que pagó.`,
  STATEMENT_RETURN_TITLE: '¿Es la devolución de un pago de tarjeta de este estado de cuenta?',
  STATEMENT_RETURN_NONE_LABEL: 'No, es otro movimiento. Importarlo como nuevo',
  STATEMENT_RETURN_NEEDS_PAYMENT: (row) => `Para registrar esta devolución, importa la fila ${row} como una transferencia a tu tarjeta de crédito (Tipo: Transferencia y luego la tarjeta).`,
  STATEMENT_RETURN_ROW_TEXT: (amount, payment, row, date) =>
    `Vinculado como la devolución de ${amount} del pago de tarjeta de ${payment} en la fila ${row} (${date}) de este estado de cuenta; no se importa como ingreso.`,
  FEE_BLOCKED_BY_RETURNS: (returned, statement) =>
    `No se puede vincular: ya se devolvieron ${returned} de este pago, así que no puede convertirse en ${statement} con una comisión de transferencia (las devoluciones no pueden superar el pago). Primero elimina la devolución o deja la fila fuera.`,
  MARK_PAID_EXISTING_TITLE: '¿Ya está registrado? Si uno de estos movimientos lo pagó, vincúlalo en lugar de agregar uno nuevo.',
  MARK_PAID_NEW: 'No, registrar un pago nuevo',
  MARK_PAID_CHOOSE: 'Elige el movimiento que lo pagó, o “No, registrar un pago nuevo”.',
  MARK_PAID_LINK_NOTE: 'No se agrega nada nuevo: el movimiento conserva su monto, fecha y estado, y este pago programado deja de contarse en tu proyección.',
  MARK_PAID_SCHEDULED: (name, date, amount, account) => `${name} · vence el ${date} · ${amount} · ${account}`,
  MARK_PAID_SHOW_OLDER: 'Mostrar movimientos anteriores',
  MARK_PAID_OLDER_HINT: (days) => `Este pago está vencido: también se muestran los movimientos de hasta ${days} días después del vencimiento. No se selecciona nada por ti.`,
  MARK_PAID_NO_OLDER: (days) =>
    `Ningún movimiento anterior coincide (misma cuenta y tipo, hasta ${days} días después del vencimiento, con un monto que coincida o el nombre del elemento).`,
  MARK_PAID_NOT_LISTED: (name) =>
    `¿No aparece? Si ${name} ya se pagó de otra forma, usa Omitir para esta fecha en Planificación en lugar de registrarlo otra vez. Registra un pago nuevo solo si lo estás pagando ahora.`,
  LINK_ITEM_MISSING: 'Vinculado a un pago programado cuyo elemento programado se eliminó. Desvincúlalo para quitar el vínculo (no se pasa a ningún otro elemento).',
  LINK_OCCURRENCE_MISSING: (name, date) =>
    `Vinculado a ${name} con vencimiento el ${date}, que ya no está en el calendario (se cambió, se pausó o terminó). Desvincúlalo y luego usa Marcar como pagado en la fecha actual si este es ese pago.`,
  LINK_INVALID: (name, date) => `Vinculado a ${name} con vencimiento el ${date}, pero ya no le corresponde (cambió su cuenta o su tipo). Desvincúlalo.`,
  LINKED_TO_OCCURRENCE: (name, date) => `Registra el pago programado ${name} con vencimiento el ${date}.`,
  OCCURRENCE_WEAK_HINT: 'Solo el monto y la fecha se parecen; la descripción no lo menciona. Márcalo solo si es ese pago.',
  OCCURRENCE_WEAK_ROW: (name, date) => `Podría ser ${name} (vence el ${date}): solo el monto y la fecha se parecen. No se vincula a menos que lo marques.`,
  OCCURRENCE_WEAK_BADGE: (name) => `¿${name}?`,
  RETURN_CHECK_TITLE: '¿Este dinero es un pago de tarjeta devuelto?',
  RETURN_SEPARATE_LABEL: 'No, es un ingreso aparte',
  RETURN_DECIDE_HINT: '¿Todavía no sabes? Cierra sin guardar y decide después; no se registra nada hasta que elijas.',
  RETURN_ASK_LINK: 'Es un pago de tarjeta devuelto…',
  RETURN_NEEDS_DECISION: 'Elige si es un pago de tarjeta devuelto, o cierra para decidir después.',
  OPENING_POSTED_LABEL: (account) => `Ya se había procesado cuando agregué ${account}`,
  OPENING_POSTED_HINT: (account, date) =>
    `Los movimientos pendientes con fecha anterior a cuando se agregó ${account} (${date}) se cuentan, porque el saldo que ingresaste era el saldo procesado. Si este ya se había procesado para entonces, ya está en ese saldo: márcalo así y deja de contarse.`,
  MATCH_NOT_FEE: (difference) =>
    `No se puede vincular: el estado de cuenta difiere de esta transferencia por ${difference}, lo cual no puede ser una comisión de transferencia (llegó más, o salió menos, de lo que se transfirió). Deja la fila fuera y revisa la transferencia.`,
  IMPORT_BUTTON: (added, linked, returns = 0) =>
    [
      added || (!linked && !returns) ? `Importar ${added} ${pl(added, 'movimiento', 'movimientos')}` : '',
      linked ? `${added ? 'vincular' : 'Vincular'} ${linked} con existentes` : '',
      returns ? `${added || linked ? 'registrar' : 'Registrar'} ${returns} ${pl(returns, 'pago devuelto', 'pagos devueltos')}` : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/, ([^,]*)$/, ' y $1'),
  PENDING_MATCH_UNRELATED: 'La diferencia no tiene que ver con estos movimientos pendientes; registrar el ajuste y dejarlos pendientes',
  RECONCILED_MESSAGE: (account, date) => `${account} coincide con el saldo procesado de tu banco al ${date}. No hace falta ningún ajuste.`,
  TRANSFER_STATUS_LABEL: 'Estado',
  TRANSFER_STATUS_OPTIONS: TRANSFER_STATUS_OPTIONS_ES,
  transferStatusOptions: (toCard) =>
    toCard
      ? TRANSFER_STATUS_OPTIONS_ES.map((o) =>
          o.value === 'sent'
            ? { ...o, label: 'Enviada · esperando que el emisor de la tarjeta la procese' }
            : o.value === 'received'
              ? { ...o, label: 'Procesada por el emisor de la tarjeta · aún no por el banco que paga' }
              : o,
        )
      : TRANSFER_STATUS_OPTIONS_ES,
  TRANSFER_STATUS_HINT:
    'Cada lado de una transferencia se procesa por separado. El dinero que está por llegar no se cuenta como disponible hasta que el banco que lo recibe lo procese; el dinero que sale se cuenta de inmediato.',
  LEDGER_ALL_CASH: 'Todo el efectivo para gastar',
  LEDGER_SHOW: 'Mostrar',
  LEDGER_DAY_DETAILS: 'Detalle del día',
  LEDGER_DAY_LABEL: (date, scope) => `Detalle del día: ${date}, ${scope}`,
  LEDGER_BASIS: {
    recorded: 'Registrado',
    pending: 'Registrado · pendiente',
    planned: 'Planificado',
    scheduled: 'Programado',
    estimated: 'Estimado',
    overdue: 'Vencido, contado hoy',
    hypothetical: 'Simulación',
    overdrawn: 'Saldo sobregirado, aún adeudado',
  },
  LEDGER_START_OF_DAY: 'Inicio del día',
  LEDGER_DAY_HINT: (verb) => `${verbEs(verb)} una fecha para ver el Detalle del día: cómo se calcula el saldo de ese día.`,
  LEDGER_START_SHORT: 'Inicio',
  LEDGER_LOWEST_SHORT: 'Mínimo',
  LEDGER_OWED_START_SHORT: 'Adeudado al inicio',
  LEDGER_START_INCLUDES_RECORDED: 'El inicio ya incluye todos los movimientos que registraste hasta hoy.',
  LEDGER_PENDING_IN_LATER: 'El dinero pendiente por entrar se cuenta cuando se procese.',
  LEDGER_RECORDED_ACTIVITY_NOTE: 'Incluye todos los movimientos que registraste hasta hoy en tus cuentas para gastar. Para verlos uno por uno, abre Movimientos.',
  LEDGER_VIEW_TRANSACTIONS: 'Ver movimientos',
  LEDGER_END_OF_DAY: 'Fin del día',
  LEDGER_LOWEST: 'Mínimo durante el día',
  LEDGER_BALANCE_AFTER: 'Saldo después',
  LEDGER_OWED_AFTER: 'Adeudado después',
  LEDGER_SUMMARY:
    'Cómo se calcula el saldo al final del día: el saldo al inicio del día, luego el dinero que sale ese día (de mayor a menor) y después el dinero que entra. La proyección cuenta todo el dinero que sale en un día antes que cualquier dinero que entra, así que el orden de las salidas no cambia el punto más bajo del día ni su cierre. Son los mismos números que usan Disponible para gastar y Planificación.',
  LEDGER_SUMMARY_ACCOUNT:
    'Cómo se calcula el saldo de esta cuenta al final del día: el saldo al inicio del día y luego cada movimiento en el orden en que la proyección lo aplica a esta cuenta. Es la misma proyección que usan Disponible para gastar y Planificación.',
  LEDGER_COVER_PAYMENT: (account, canCover, total, rest, own) =>
    own
      ? `${account} puede cubrir ${canCover} de este pago de ${total}. Los otros ${rest} son un faltante: Disponible para gastar los cuenta contra tus cuentas para gastar, y Clarity no ha elegido cuál lo cubre. El saldo que se muestra aquí supone que los ${total} completos salen de ${account} sin que antes entre dinero. Lo que haría tu banco en realidad (pagarlo y sobregirar la cuenta, rechazarlo o cobrar una comisión) depende de tu banco; Clarity no puede saberlo.`
      : `${account} puede cubrir ${canCover} de este pago de ${total}. Los otros ${rest} son un faltante que aquí se cuenta contra tus cuentas para gastar; Clarity no ha elegido cuál lo cubre.`,
  FULL_BALANCE_COVERED: 'Cubierto por un pago anterior del saldo total',
  LEDGER_COVER_OVERDRAWN: (account, amount, own) =>
    `${account} tiene un sobregiro de ${amount}. Disponible para gastar lo cuenta contra tus cuentas para gastar (Clarity no ha elegido cuál).${own ? ' Sigue en el saldo de esta cuenta hasta que entre dinero.' : ''}`,
  LEDGER_COVER_BADGE: (amount, overdrawn = false) => `${amount} ${overdrawn ? 'de sobregiro' : 'de faltante'} · contado contra cuentas para gastar`,
  LEDGER_SHORTFALL_HINT: (account) =>
    `Algunos pagos aquí superan lo que ${account} puede cubrir. Sus saldos suponen que el pago completo sale de ${account}; el faltante se cuenta contra tus cuentas para gastar (Clarity no ha elegido cuál). No se puede saber lo que haría tu banco en realidad.`,
  LEDGER_ANCHOR: {
    opening: (d) => `Saldo inicial (${d})`,
    confirmed: (d) => `Saldo confirmado (${d})`,
    confirmed_from_records: (d) => `Saldo al ${d}, reconstruido`,
    posted_in_records: (d) => `Saldo procesado al ${d}, según los registros actuales`,
  },
  LEDGER_ANCHOR_NOTE: {
    opening: 'el saldo procesado que ingresaste al agregar la cuenta',
    confirmed: 'el saldo procesado que ingresaste con Actualizar saldo',
    confirmed_from_records:
      'calculado a partir de tus registros tal como estaban cuando se registró un ajuste de saldo en esta fecha (desde Actualizar saldo o al importar un estado de cuenta). La cifra que se ingresó entonces no se guarda, así que puede ser distinta: aquí se incluyen las ediciones o eliminaciones posteriores de movimientos con fecha igual o anterior a esta, y no se pueden mostrar por separado',
    posted_in_records:
      'el saldo se confirmó en esta fecha sin un ajuste, y Clarity no tiene la hora ni la cifra de esa confirmación, así que no puede saber cuáles de estos movimientos se registraron o cambiaron después',
  },
  LEDGER_RECORDED_AFTER: 'registrado después de que confirmaste el saldo',
  LEDGER_RECORDED_AFTER_ADJUSTMENT: 'registrado después de ese ajuste de saldo',
  LEDGER_NOT_POSTED_BY: (d) => `no procesado al ${d}, así que no está en ese saldo`,
  LEDGER_ALREADY_INCLUDED: 'Ya está en este saldo, no se vuelve a contar',
  LEDGER_EARLIER_INCLUDED: (n) =>
    n === 1 ? '1 movimiento anterior forma parte de este saldo y no se vuelve a contar.' : `${n} movimientos anteriores forman parte de este saldo y no se vuelven a contar.`,
  LEDGER_CHANGES_SINCE: (d) => `Cambios, desde que lo confirmaste, en movimientos con fecha igual o anterior al ${d}`,
  LEDGER_CHANGES_NAMED:
    'Clarity no guarda versiones anteriores de un movimiento, así que no puede mostrar cuánto cambió cada uno de los de abajo. Un movimiento eliminado no se puede listar.',
  LEDGER_CHANGES_UNNAMED:
    'Ningún movimiento con fecha igual o anterior a esa se editó después de que lo confirmaste, así que probablemente se trata de un movimiento eliminado. Clarity no guarda los movimientos eliminados, así que no puede nombrarlo.',
  LEDGER_SAME_TIME: {
    in_confirmed: 'registrado en el mismo momento que la confirmación; la cifra confirmada muestra que ya estaba incluido, así que no se vuelve a contar',
    after: 'registrado en el mismo momento que la confirmación; la cifra confirmada muestra que no estaba incluido',
    unknown: 'registrado en el mismo momento que la confirmación, así que Clarity no puede saber si ya estaba en la cifra confirmada; aquí se cuenta',
  },
  LEDGER_CHANGES_SAME_TIME:
    'Algunos movimientos se registraron en el mismo momento que esta confirmación y Clarity no puede saber si ya estaban incluidos, así que parte o toda esta diferencia podría deberse a ellos y no a una edición o eliminación posterior.',
  LEDGER_CHANGED_AFTER: (now, counted) => `cambió después de que confirmaste este saldo; ahora ${now}${counted ? '' : ', no se cuenta'}`,
  LEDGER_RECORDED_TODAY: 'Saldo registrado hoy',
  LEDGER_PENDING_HELD: 'Créditos pendientes aún no disponibles',
  LEDGER_AVAILABLE_TODAY: 'Disponible al inicio de hoy',
  LEDGER_CUTOFF_RULE:
    'Un saldo confirmado es el saldo procesado del banco: lo que todavía estaba pendiente entonces no está incluido y se cuenta aparte; un movimiento con fecha igual o anterior a esa que marcaste como “Ya incluido” nunca se vuelve a contar; todo lo demás que se registre después se cuenta una vez.',
  LEDGER_CARD_NOTE:
    'Los saldos proyectados de las tarjetas solo incluyen los cargos, pagos y reembolsos que registraste o programaste. No se incluyen los intereses ni las comisiones que no hayas registrado.',
  LEDGER_ESTIMATED_INCOME: 'Incluye ingresos estimados (≈), que pueden variar. Disponible para gastar solo cuenta los ingresos con monto fijo.',
  LEDGER_COVERED: 'Contado contra tus cuentas para gastar',
  WHATIF_TITLE: '¿Y si…?',
  WHATIF_BANNER: 'Simulación: no se guarda nada aquí. Tus movimientos reales y tu plan no cambian.',
  WHATIF_BADGE: 'Simulación',
  WHATIF_RECORD_LABEL: (label) => `Simulación: ${label}`,
  WHATIF_INVOLVES: 'Incluye un cambio simulado',
  WHATIF_REAL_TX: 'Esto registra un movimiento real. No forma parte de la simulación.',
  WHATIF_ENTRY: 'Probar una simulación',
  WHATIF_ENTRY_HINT: 'Mira cómo una compra, un ingreso, una transferencia o un cambio en un elemento programado afectaría a Disponible para gastar. No se guarda nada.',
  WHATIF_FROM_AFFORD: 'Probar más cambios en ¿Y si…?',
  WHATIF_EMPTY: 'Agrega un cambio para ver qué pasaría. No se guarda nada y tu plan real sigue igual.',
  WHATIF_ADD: 'Agregar un cambio',
  WHATIF_START_OVER: 'Empezar de nuevo',
  WHATIF_START_OVER_CONFIRM: '¿Quitar todos los cambios de esta simulación? No se guardó nada.',
  WHATIF_DISCARD_CONFIRM: '¿Descartar esta simulación? No se guardó nada.',
  WHATIF_CALCULATING: 'Calculando…',
  WHATIF_INVALID: (n) =>
    n === 1
      ? 'No se puede calcular esta simulación: 1 cambio necesita atención. Edítalo o quítalo.'
      : `No se puede calcular esta simulación: ${n} cambios necesitan atención. Edítalos o quítalos.`,
  WHATIF_INVALID_WHY: 'Tus datos reales o la fecha cambiaron desde que se agregó este cambio.',
  WHATIF_STATUS_POSTED: 'Procesado hoy',
  WHATIF_STATUS_PENDING: 'Pendiente',
  WHATIF_STATUS_PLANNED: (d) => `Planificado para el ${d}`,
  WHATIF_STATUS_SCHEDULED: 'Elemento programado',
  WHATIF_PLANNED_HINT: (d) => `Planificado para el ${d}. Procesado o pendiente solo se puede elegir para un cambio con fecha de hoy.`,
  WHATIF_PENDING_INCOME: 'El dinero pendiente por entrar no se puede gastar hasta que se procese, así que todavía no aumenta Disponible para gastar.',
  WHATIF_TODAY_START: 'Inicio de hoy',
  WHATIF_TODAY_START_NOTE: (n) => (n === 1 ? 'Incluye 1 cambio simulado registrado hoy.' : `Incluye ${n} cambios simulados registrados hoy.`),
  WHATIF_OUTSIDE: 'Fuera de la proyección de esta versión',
  WHATIF_NO_CHANGED_DAYS: 'No cambia el saldo de cierre de ningún día.',
  WHATIF_BEFORE: 'Ahora',
  WHATIF_AFTER: 'Con estos cambios',
  WHATIF_KIND_LABELS: {
    purchase: 'Compra',
    income: 'Ingreso',
    transfer: 'Transferencia o pago extra de tarjeta',
    skip: 'Omitir un elemento programado',
    move: 'Mover un elemento programado',
    setAmount: 'Cambiar un monto programado',
  },
};
