import type { CaptureDraft } from '@clarity/capture';
import type { CapturedBatch } from '@clarity/data';

/**
 * Clarity Capture drafts. Kept in memory only (never in browser storage, never in the encrypted
 * records): drafts are not financial data until approved. Survives moving between pages, cleared on lock.
 */
export interface CaptureState {
  text: string;
  drafts: CaptureDraft[];
  notUnderstood: string[];
  error: string | null;
  /** What was saved in this session. The "saved" note counts what is still recorded (`capturedStill`), never what was once approved. */
  saved: CapturedBatch<CaptureDraft>[];
}

const empty = (): CaptureState => ({ text: '', drafts: [], notUnderstood: [], error: null, saved: [] });
let state: CaptureState = empty();
const listeners = new Set<() => void>();

export const captureStore = {
  get: (): CaptureState => state,
  set(patch: Partial<CaptureState> | ((s: CaptureState) => Partial<CaptureState>)) {
    state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
    listeners.forEach((l) => l());
  },
  clear() {
    state = empty();
    listeners.forEach((l) => l());
  },
  /** Phase 63: the approval was undone, so its drafts are drafts again, where they were. */
  back(batch: CapturedBatch<CaptureDraft>) {
    if (state.saved.includes(batch)) captureStore.set((s) => ({ drafts: [...batch.drafts, ...s.drafts], saved: s.saved.filter((b) => b !== batch) }));
  },
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};
