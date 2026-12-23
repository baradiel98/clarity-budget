/// <reference lib="webworker" />
import { readBudgetPdf, type BudgetPdf, type PdfText } from '@clarity/import';
import type { CurrencyCode } from '@clarity/shared';
// The build for older browsers. Its two halves run together in this one worker: no second file to load, nothing on the page's thread.
import * as pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import { getDocument, Util } from 'pdfjs-dist/legacy/build/pdf.mjs';

/**
 * Phase 43: reads the words of a budget PDF, on this device. PDF.js gets the file's bytes and no address of any kind; it
 * is asked for words and form fields only, so it never draws, runs a script in the file or follows a link.
 */
export type BudgetPdfProblem = 'password' | 'no-text' | 'no-amounts' | 'too-long' | 'broken';
export type BudgetPdfReply = { ready: true } | { ok: true; budget: BudgetPdf } | { ok: false; problem: BudgetPdfProblem };
const MAX_PAGES = 40, MAX_TEXTS = 60_000;

(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = pdfWorker;
const reply = (m: BudgetPdfReply) => self.postMessage(m);

async function texts(bytes: ArrayBuffer): Promise<PdfText[] | BudgetPdfProblem> {
  const task = getDocument({ data: new Uint8Array(bytes), verbosity: 0, useWorkerFetch: false, disableFontFace: true, stopAtErrors: false, enableXfa: false });
  try {
    const doc = await task.promise;
    if (doc.numPages > MAX_PAGES) return 'too-long';
    const out: PdfText[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n), view = page.getViewport({ scale: 1 });
      for (const item of (await page.getTextContent()).items) {
        if (!('str' in item) || !item.str.trim()) continue;
        const t = Util.transform(view.transform, item.transform) as number[];
        out.push({ s: item.str, x: t[4]!, y: t[5]!, w: item.width, h: Math.hypot(t[2]!, t[3]!), page: n });
      }
      // a worksheet filled in on the computer keeps its amounts in form fields, not in the page's words
      for (const a of (await page.getAnnotations()) as { subtype?: string; hidden?: boolean; fieldValue?: unknown; rect?: number[] }[]) {
        if (a.subtype !== 'Widget' || a.hidden || typeof a.fieldValue !== 'string' || !a.fieldValue.trim() || !a.rect) continue;
        const [x1, y1] = view.convertToViewportPoint(a.rect[0]!, a.rect[1]!) as [number, number], [x2, y2] = view.convertToViewportPoint(a.rect[2]!, a.rect[3]!) as [number, number];
        const h = Math.min(12, Math.abs(y2 - y1));
        out.push({ s: a.fieldValue, x: Math.min(x1, x2) + 2, y: (y1 + y2) / 2 + h * 0.35, w: Math.min(Math.abs(x2 - x1), a.fieldValue.length * h * 0.55), h, page: n });
      }
      if (out.length > MAX_TEXTS) return 'too-long';
    }
    return out;
  } finally {
    void task.destroy();
  }
}

self.onmessage = async (e: MessageEvent<{ bytes: ArrayBuffer; currency: CurrencyCode }>) => {
  try {
    const items = await texts(e.data.bytes);
    if (typeof items === 'string') return reply({ ok: false, problem: items });
    if (!items.some((i) => /\p{L}{2}/u.test(i.s))) return reply({ ok: false, problem: 'no-text' });
    const budget = readBudgetPdf(items, e.data.currency);
    reply(budget.lines.some((l) => l.kind !== 'total') ? { ok: true, budget } : { ok: false, problem: 'no-amounts' });
  } catch (err) {
    reply({ ok: false, problem: (err as Error | null)?.name === 'PasswordException' ? 'password' : 'broken' });
  }
};
reply({ ready: true });
