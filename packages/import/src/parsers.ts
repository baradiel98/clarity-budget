import { tr, onLocale } from '@clarity/shared';
import { parseCsv } from './csv';

/**
 * A statement parser turns file text into a table. CSV is implemented in Phase 1.
 * OFX/QFX, XLSX and PDF (and OCR for images) plug in here in later phases and feed the
 * same mapping → normalize → review pipeline.
 */
export interface RawTable {
  rows: string[][];
  delimiter: string;
}

export interface StatementParser {
  id: string;
  label: string;
  extensions: readonly string[];
  mimeTypes: readonly string[];
  /** 0..1 confidence that this parser handles the file. */
  detect(fileName: string, text: string): number;
  parse(text: string): RawTable;
}

export const csvParser: StatementParser = {
  id: 'csv',
  get label() { return tr('CSV (comma-separated values)', 'CSV (valores separados por comas)'); },
  extensions: ['.csv', '.txt', '.tsv'],
  mimeTypes: ['text/csv', 'text/plain', 'application/vnd.ms-excel', 'text/tab-separated-values', 'application/csv'],
  detect(fileName, text) {
    const ext = fileName.toLowerCase().slice(fileName.lastIndexOf('.'));
    if (!this.extensions.includes(ext)) return 0;
    // eslint-disable-next-line no-control-regex -- ZIP (XLSX) magic bytes
    if (/^\s*(<\?xml|OFXHEADER|<OFX|%PDF|PK\u0003\u0004)/.test(text)) return 0;
    return 1;
  },
  parse(text) {
    const r = parseCsv(text);
    return { rows: r.rows, delimiter: r.delimiter };
  },
};

export const PARSERS: readonly StatementParser[] = [csvParser];

/** Formats recognized but not yet supported, so the UI can say so honestly. */
export const PLANNED_FORMATS = ['.ofx', '.qfx', '.xlsx', '.xls', '.pdf', '.png', '.jpg', '.jpeg', '.heic'] as const;

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 20000;

export type FileCheck = { ok: true; parser: StatementParser } | { ok: false; reason: string };

/** Validate a file before parsing: size, extension, content sniffing (binary / other formats). */
export function checkImportFile(fileName: string, sizeBytes: number, head: string): FileCheck {
  const ext = fileName.toLowerCase().slice(fileName.lastIndexOf('.'));
  if (sizeBytes > MAX_IMPORT_BYTES) return { ok: false, reason: tr('This file is larger than 10 MB. Export a shorter date range from your bank.', 'Este archivo pesa más de 10 MB. Exporta un rango de fechas más corto desde tu banco.') };
  if (sizeBytes === 0) return { ok: false, reason: tr('This file is empty.', 'Este archivo está vacío.') };
  if ((PLANNED_FORMATS as readonly string[]).includes(ext)) {
    return { ok: false, reason: tr(`${ext.slice(1).toUpperCase()} statements are not supported yet. Download a CSV export from your bank instead.`, `Los estados de cuenta ${ext.slice(1).toUpperCase()} todavía no se admiten. Descarga una exportación CSV de tu banco.`) };
  }
  // Binary content (NUL bytes or many control characters) is rejected.
  // eslint-disable-next-line no-control-regex -- detecting binary content is the point
  const control = (head.match(/[\u0000-\u0008\u000e-\u001f]/g) ?? []).length;
  if (head.includes('\u0000') || control > head.length * 0.01) return { ok: false, reason: tr('This does not look like a text CSV file.', 'No parece un archivo CSV de texto.') };
  const parser = PARSERS.map((p) => ({ p, s: p.detect(fileName, head) })).sort((a, b) => b.s - a.s)[0];
  if (!parser || parser.s === 0) return { ok: false, reason: tr('Only CSV statements can be imported right now.', 'Por ahora solo se pueden importar estados de cuenta CSV.') };
  return { ok: true, parser: parser.p };
}

/** Rows that contain anything at all (blank lines and rows of empty cells don't count). */
export function nonBlankRowCount(rows: readonly (readonly string[])[]): number {
  return rows.filter((r) => r.some((c) => c.trim() !== '')).length;
}

/** How many rows could be transactions, given whether the first row holds column names. */
export function dataRowCount(nonBlankRows: number, hasHeader: boolean): number {
  return Math.max(0, nonBlankRows - (hasHeader ? 1 : 0));
}

const NO_DATA_ROWS_MESSAGE__ = () => (tr('This file has column names but no transactions in it. Check that the export from your bank covers the dates you want, then choose the file again.', 'Este archivo tiene nombres de columna pero ningún movimiento. Revisa que la exportación de tu banco cubra las fechas que quieres y vuelve a elegir el archivo.'));
export let NO_DATA_ROWS_MESSAGE = NO_DATA_ROWS_MESSAGE__();

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  NO_DATA_ROWS_MESSAGE = NO_DATA_ROWS_MESSAGE__();
});
