/// <reference lib="webworker" />
import { buildPreview, csvParser, guessMapping, nonBlankRowCount, suggestSignConvention, type ImportSettings, type PreviewContext, type RawTable } from '@clarity/import';
import { setLocale, tr, type Account, type Locale } from '@clarity/shared';

/** Statement parsing runs here, off the main thread. Nothing is sent over the network. */
let table: RawTable | null = null;

type Msg =
  | { id: number; type: 'analyze'; text: string }
  | { id: number; type: 'sign'; settings: Omit<ImportSettings, 'signConvention'>; account: Account }
  | { id: number; type: 'preview'; settings: ImportSettings; ctx: PreviewContext };

self.onmessage = (e: MessageEvent<Msg & { locale?: Locale }>) => {
  const m = e.data;
  if (m.locale === 'en' || m.locale === 'es') setLocale(m.locale);
  try {
    if (m.type === 'analyze') {
      table = csvParser.parse(m.text);
      const guess = guessMapping(table);
      self.postMessage({ id: m.id, ok: true, result: { guess, sample: table.rows.slice(0, 12), rowCount: table.rows.length, nonBlankRows: nonBlankRowCount(table.rows), delimiter: table.delimiter } });
    } else if (m.type === 'sign') {
      self.postMessage({ id: m.id, ok: true, result: suggestSignConvention(table!, m.settings, m.account) });
    } else {
      self.postMessage({ id: m.id, ok: true, result: buildPreview(table!, m.settings, m.ctx) });
    }
  } catch (err) {
    self.postMessage({ id: m.id, ok: false, error: err instanceof Error ? err.message : tr('Could not read this file.', 'No se pudo leer este archivo.') });
  }
};
self.postMessage({ id: 0, ok: true }); // Phase 11B: loaded (see ImportClient)
