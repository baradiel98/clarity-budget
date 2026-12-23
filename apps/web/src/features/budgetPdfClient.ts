import type { BudgetPdf } from '@clarity/import';
import { tr, type CurrencyCode } from '@clarity/shared';
import type { BudgetPdfProblem, BudgetPdfReply } from './budgetPdf.worker';

export const MAX_PDF_BYTES = 10 * 1024 * 1024;
const LOAD_TIMEOUT_MS = 30_000, READ_TIMEOUT_MS = 60_000;

/** `reader`: Clarity's own reader could not be loaded (offline, or replaced by an update); the file is not to blame. */
export class BudgetPdfError extends Error {
  constructor(readonly problem: BudgetPdfProblem | 'not-pdf' | 'too-big' | 'slow' | 'reader') {
    super({
      'not-pdf': () => tr('This isn’t a PDF. Choose a file that ends in .pdf.', 'Este archivo no es un PDF. Elige uno que termine en .pdf.'),
      'too-big': () => tr('This PDF is over 10 MB. Save a smaller copy with only the budget pages.', 'Este PDF pesa más de 10 MB. Guarda una copia más pequeña solo con las páginas del presupuesto.'),
      'too-long': () => tr('This PDF is too long. Save a copy with only the budget pages.', 'Este PDF es demasiado largo. Guarda una copia solo con las páginas del presupuesto.'),
      password: () => tr('This PDF has a password. Save a copy without one, then choose that copy.', 'Este PDF tiene contraseña. Guarda una copia sin contraseña y elígela.'),
      'no-text': () => tr('This PDF is a picture, such as a scan or a photo, so there are no words to read. Export it again from the app that made it, or type your amounts on the Budget screen.', 'Este PDF es una imagen, como un escaneo o una foto, así que no hay palabras que leer. Expórtalo otra vez desde la app donde lo hiciste o escribe tus montos en la pantalla Presupuesto.'),
      'no-amounts': () => tr('No budget lines found in this PDF. Clarity looks for a name and an amount on the same line, such as “Rent 1,450”.', 'No se encontraron líneas de presupuesto en este PDF. Clarity busca un nombre y un monto en la misma línea, como “Renta 1,450”.'),
      broken: () => tr('Clarity couldn’t read this PDF. Try saving a new copy of it.', 'Clarity no pudo leer este PDF. Prueba guardando una copia nueva.'),
      slow: () => tr('This PDF is taking too long to read. Save a copy with only the budget pages.', 'Este PDF tarda demasiado en leerse. Guarda una copia solo con las páginas del presupuesto.'),
      reader: () => tr('Clarity couldn’t open its PDF reader. Check your connection and try again; if Clarity was just updated, reload it first.', 'Clarity no pudo abrir su lector de PDF. Revisa tu conexión e inténtalo de nuevo; si Clarity se acaba de actualizar, recárgala primero.'),
    }[problem]());
    this.name = 'BudgetPdfError';
  }
}

/** Reads one file in its own worker, which ends with it. `signal`: the person left the screen. */
export async function readBudgetFile(file: File, currency: CurrencyCode, signal: AbortSignal): Promise<BudgetPdf> {
  if (file.size > MAX_PDF_BYTES) throw new BudgetPdfError('too-big');
  // the mark can stand a little after the start of the file
  if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw new BudgetPdfError('not-pdf');
  const bytes = await file.arrayBuffer();
  const w = new Worker(new URL('./budgetPdf.worker.ts', import.meta.url), { type: 'module' });
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<BudgetPdf>((resolve, reject) => {
      timer = setTimeout(() => reject(new BudgetPdfError('reader')), LOAD_TIMEOUT_MS);
      signal.addEventListener('abort', () => reject(new DOMException('', 'AbortError')));
      let ready = false;
      w.onerror = (e) => { e.preventDefault(); reject(new BudgetPdfError(ready ? 'broken' : 'reader')); };
      w.onmessage = (e: MessageEvent<BudgetPdfReply>) => {
        const m = e.data;
        if (!('ready' in m || 'ok' in m)) return; // PDF.js announces itself on the same channel
        if ('ready' in m) {
          ready = true;
          clearTimeout(timer);
          timer = setTimeout(() => reject(new BudgetPdfError('slow')), READ_TIMEOUT_MS);
          w.postMessage({ bytes, currency }, [bytes]);
        } else if (m.ok) resolve(m.budget);
        else reject(new BudgetPdfError(m.problem));
      };
    });
  } finally {
    clearTimeout(timer);
    w.terminate();
  }
}
