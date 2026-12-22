import { getLocale, tr } from '@clarity/shared';
import type { ImportPreview, ImportSettings, MappingGuess, PreviewContext } from '@clarity/import';
import type { Account, SignConvention } from '@clarity/shared';

export interface Analysis {
  guess: MappingGuess;
  sample: string[][];
  rowCount: number;
  /** Rows with any content (blank lines excluded). */
  nonBlankRows: number;
  delimiter: string;
}

/**
 * Phase 11B: the statement reader (its own file) could not be loaded or stopped. Typical cause: another tab switched to a
 * new version of Clarity, so the file this tab asks for no longer exists.
 */
export class ReaderUnavailableError extends Error {
  constructor() {
    super(tr('Clarity couldn’t open its statement reader.', 'Clarity no pudo abrir su lector de estados de cuenta.'));
    this.name = 'ReaderUnavailableError';
  }
}
/** How long the reader may take to load. Reading itself has no limit: a large file is slow, not broken. */
const LOAD_TIMEOUT_MS = 15_000;

/** Promise wrapper around the import worker. If the worker fails, every waiting call is refused; make a new client. */
export class ImportClient {
  private w = new Worker(new URL('./import.worker.ts', import.meta.url), { type: 'module' });
  private failed = false;
  private timer = setTimeout(() => this.fail(), LOAD_TIMEOUT_MS);
  private seq = 0;
  private waiting = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
  constructor() {
    this.w.onerror = () => this.fail();
    this.w.onmessageerror = () => this.fail();
    this.w.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
      clearTimeout(this.timer); // the first message (id 0) says it has loaded
      const p = this.waiting.get(e.data.id);
      if (!p) return;
      this.waiting.delete(e.data.id);
      if (e.data.ok) p.resolve(e.data.result);
      else p.reject(new Error(e.data.error));
    };
  }
  get unavailable(): boolean {
    return this.failed;
  }
  private fail(): void {
    this.failed = true;
    this.dispose();
    for (const p of this.waiting.values()) p.reject(new ReaderUnavailableError());
    this.waiting.clear();
  }
  private call<T>(msg: object): Promise<T> {
    if (this.failed) return Promise.reject(new ReaderUnavailableError());
    const id = ++this.seq;
    return new Promise<T>((resolve, reject) => {
      this.waiting.set(id, { resolve: resolve as (v: unknown) => void, reject });
      // Phase 20b: the worker has its own copy of the language setting; every message carries the current one
      this.w.postMessage({ ...msg, id, locale: getLocale() });
    });
  }
  analyze(text: string) {
    return this.call<Analysis>({ type: 'analyze', text });
  }
  suggestSign(settings: Omit<ImportSettings, 'signConvention'>, account: Account) {
    return this.call<{ convention: SignConvention; reason: string }>({ type: 'sign', settings, account });
  }
  preview(settings: ImportSettings, ctx: PreviewContext) {
    return this.call<ImportPreview>({ type: 'preview', settings, ctx });
  }
  dispose() {
    clearTimeout(this.timer);
    this.w.terminate();
  }
}
