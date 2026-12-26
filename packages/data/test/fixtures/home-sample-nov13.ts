/**
 * Cross-platform contract: what Home must show for the sample workspace on Fri, Nov 13, 2026.
 * Plain constants (no imports) so all three suites can read it:
 *   - packages/data/test/home-view.test.ts      checks these against the engine (the source of truth);
 *   - apps/mobile/test/home.test.tsx            checks the native Home renders them;
 *   - apps/web/e2e/phase3.spec.ts               checks the web Home renders them.
 * If the engine's numbers change on purpose, update this file once; never edit one app to match.
 */
export const SAMPLE_TODAY = '2026-11-13';
export const SAMPLE_NOW = Date.UTC(2026, 10, 13);

export const HOME_SAMPLE = {
  // Sample-data id fix (2026-11-16): the restored Nov 11 coffee ($5.75, Visa) raises the Nov 25 card payment, so month-end
  // and Safe to Spend are $5.75 lower than before (were $4,077.17, $1,205.94 and $2,427.17).
  monthEnd: '$4,071.42',
  monthEndDelta: '$1,200.19 more than you have today, by Nov 30.',
  // Phase 4A: includes the Dec 1 rent (horizon = end of next month); was $2,579.83 when the horizon stopped at Nov 30.
  safeToSpend: '$2,421.42',
  // Phase 4A.2: the card states the end date and the paycheck assumption (engine caption), and the next payment after it.
  // V2: the caption alone; the low point's date is on Safe to Spend's own low row (stsLow), not repeated in the sentence.
  safeToSpendLine: "Covers what's scheduled through Dec 31, if your paychecks arrive as scheduled.",
  // Phase 23: on Home the caption follows "$49.41 a day" and keeps its qualification
  safeToSpendThrough: 'through Dec 31, if your paychecks arrive as scheduled',
  safeToSpendNext: 'Next after Dec 31: Rent $1,450.00 on Jan 1, not included.',
  safeToSpendAfterLow: "After the Dec 1 low, $5,580.00 comes in (Paycheck on Dec 3, Dec 17 and Dec 31) and $421.89 goes out (Electricity, Phone, Card payment and Savings). Your balance stays at or above that low through Dec 31, so those payments don't lower Safe to Spend.",
  recordedBalance: '$2,871.23',
  lowest: '$2,779.83',
  // Phase 4B.2: named by its time span (was "Nov 18 · through month-end")
  lowestSub: 'Nov 18 · through Nov 30',
  // Phase 4B.2: Safe to Spend's own low point, on its card, named by its span (a different point from this month's low)
  stsLow: 'Lowest through Dec 31 · Dec 1',
  stsLowAmount: '$2,621.42',
  // Phase 4B.2: hidden on Home because they repeat a figure already shown (values kept here to prove it):
  // the lowest before next income IS this month's low (same date and amount); end of today IS the recorded balance.
  lowestBeforeIncome: '$2,779.83',
  endOfDay: '$2,871.23',
  upcomingUntil: 'Nov 30',
  /** [date, name, status label, amount as shown (≈ = estimated)] */
  upcoming: [
    ['Wed, Nov 18', 'Electricity', 'Estimated', '≈−$91.40'],
    ['Thu, Nov 19', 'Paycheck', 'Expected', '+$1,860.00'],
    ['Sun, Nov 22', 'Phone', 'Scheduled', '−$65.00'],
    ['Wed, Nov 25', 'Card payment', 'Estimated', '≈−$253.41'],
    ['Mon, Nov 30', 'Savings', 'Scheduled', '−$250.00'],
  ],
  /**
   * Phase 4A: after the Upcoming window, Home lists what Safe to Spend still counts through its horizon.
   * [date, name (+ " · card" when charged to a card), amount as shown] — the first 4, then "N more".
   */
  upcomingLater: [
    ['Dec 1', 'Rent', '−$1,450.00'],
    ['Dec 3', 'Paycheck', '+$1,860.00'],
    ['Dec 9', 'Streaming · card', '−$15.49'],
    ['Dec 17', 'Paycheck', '+$1,860.00'],
  ],
  upcomingLaterMore: '5 more through Dec 31.',
  /** [date, title, category, amount] newest first. Phase 11B (owner-approved spec): Home shows the 3 most recent, then All. */
  recent: [
    ['Nov 12', 'Whole Foods', 'Groceries', '−$64.12'],
    ['Nov 11', 'Blue Bottle Coffee', 'Dining out', '−$5.75'], // Phase 10K: coffee is Dining out
    ['Nov 10', 'Shell', 'Transport', '−$48.20'], // Phase 10K: fuel is Transport
  ],
} as const;
