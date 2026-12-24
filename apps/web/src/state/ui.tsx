import { createContext, useContext } from 'react';
import type { Explanation } from '@clarity/engine';
import type { TxInput } from '@clarity/data';

export interface AddPrefill extends Partial<TxInput> {
  editId?: string;
  occurrenceName?: string;
  /** Where an edit starts: Split and Notes on the transaction's page go straight there. */
  start?: 'split' | 'notes';
}

export interface UiApi {
  openAdd(prefill?: AddPrefill): void;
  /** Phase 47: a transaction opens as a page to read first; Edit is on it. `from`: the button tapped (Safari does not focus it). */
  openTx(id: string, from?: HTMLElement): void;
  openAfford(): void;
  explain(ex: Explanation): void;
}

export const UiCtx = createContext<UiApi>({ openAdd: () => {}, openTx: () => {}, openAfford: () => {}, explain: () => {} });
export const useUi = () => useContext(UiCtx);
