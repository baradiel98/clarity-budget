import { router } from 'expo-router';
import type { ExplanationView, ScenarioEdit, TxInput } from '@clarity/data';

/** Hand-off for modal screens (values are in-memory only, never serialized into URLs). */
export interface AddPrefill extends Partial<TxInput> {
  editId?: string;
  occurrenceName?: string;
  /** Phase 51: opened from the transaction's own page: Cancel goes back to it, saving and deleting close both. */
  fromPage?: boolean;
  start?: 'notes';
}

let explain: ExplanationView | null = null;
let addPrefill: AddPrefill | null = null;

export const setExplain = (e: ExplanationView) => (explain = e);
export const takeExplain = () => explain;
export const setAddPrefill = (p: AddPrefill | null) => (addPrefill = p);
/**
 * Phase 51: a screen reads its hand-off while it is first drawn and clears it once it is on the screen. React may start a
 * first drawing over, and a hand-off cleared by reading it was then gone: the page went to Home, and Edit could open an empty form.
 */
export const readAddPrefill = () => addPrefill;
export const takeAddPrefill = () => {
  const p = addPrefill;
  addPrefill = null;
  return p;
};

/** Phase 51 (the website's Phase 47): a tap on a transaction, anywhere, opens its page to read; Edit is on it (app/transaction.tsx). */
let txId: string | null = null;
export const openTx = (id: string) => { txId = id; router.push('/transaction'); };
export const readTx = () => txId;
export const takeTx = () => {
  const id = txId;
  txId = null;
  return id;
};
/** The one being deleted here, so its page, which is closing too, does not say it was deleted somewhere else. */
export const deletingTx: { id: string | null } = { id: null };

/** Phase 5B.2 (D1): a purchase carried from "Can I afford this?" into What-if. In memory only; taken once. */
let whatIfSeed: ScenarioEdit | null = null;
export const setWhatIfSeed = (e: ScenarioEdit | null) => (whatIfSeed = e);
export const takeWhatIfSeed = () => {
  const s = whatIfSeed;
  whatIfSeed = null;
  return s;
};
