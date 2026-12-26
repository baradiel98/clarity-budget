import { addDays, centsToDecimalString, tr, type ISODate } from '@clarity/shared';

/**
 * Phase 64 (review L16): a made-up bank statement for trying Import Statement in the sample. Two of its rows are purchases
 * the sample already has (demo.ts, Everyday Checking), so the duplicate check has something to find; the rest are new.
 */
export const SAMPLE_STATEMENT_FILE = 'sample-statement.csv';

export function sampleStatementCsv(today: ISODate): string {
  const rows: [number, string, number][] = [
    [6, 'Trader Joe’s', -5233],
    [4, tr('Corner Market', 'Mercado de la esquina'), -3175],
    [3, 'Shell', -4820],
    [2, tr('City Library fine', 'Multa de la biblioteca'), -250],
    [1, tr('Interest paid', 'Intereses pagados'), 112],
  ];
  return ['Date,Description,Amount', ...rows.map(([back, name, cents]) => `${addDays(today, -back)},${name},${centsToDecimalString(cents)}`)].join('\n') + '\n';
}

export const SAMPLE_STATEMENT_UI = {
  get title() { return tr('No statement at hand?', '¿No tienes un estado de cuenta a la mano?'); },
  get text() { return tr('Try it with a made-up one. Two of its five rows are already in the sample data, so you can see how duplicates are caught.', 'Prueba con uno inventado. Dos de sus cinco filas ya están en los datos de ejemplo, para que veas cómo se detectan los duplicados.'); },
  get use() { return tr('Use the sample statement', 'Usar el estado de cuenta de ejemplo'); },
  get download() { return tr('Download it as CSV', 'Descargarlo como CSV'); },
};
