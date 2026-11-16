import type { ScenarioEdit } from '@clarity/data';

/**
 * Phase 5B.2 (D1): hand-off from "Can I afford this?" to the What-if screen. In memory only: never written to storage,
 * the URL or history, and taken (cleared) by the What-if screen when it opens.
 */
let seed: ScenarioEdit | null = null;
export const setWhatIfSeed = (e: ScenarioEdit | null) => { seed = e; };
export const takeWhatIfSeed = () => { const s = seed; seed = null; return s; };
