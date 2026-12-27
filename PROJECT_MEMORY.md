# Project memory — Clarity (working name)

Durable decisions and facts. Keep concise. Labels: **[Decision]** confirmed by the owner · **[Verified]** implemented and tested · **[Assumption]** working assumption · **[Open]** unresolved · **[Superseded]**.

## Purpose and users
- **[Decision]** Privacy-first personal finance app for ordinary people. It answers:
  - How much do I have?
  - How much can I safely spend?
  - What's coming up?
  - Where will I be at month-end?
  - Am I on track?
- **[Decision]** It must feel calm and effortless ("two minutes a day"), never like accounting.

## Platforms and architecture
- **[Decision]** Two primary products, one monorepo (npm workspaces):
  - `apps/mobile`: Expo / React Native for iOS and Android.
  - `apps/web`: React + Vite for desktop browsers.
  - Shared `packages/*`: shared, engine, import, security, data, design-system.
- **[Superseded]** v1/v2 plan "web PWA only" was replaced by the dual-platform requirement.
- **[Decision]** Local-first. No bank connections, no Plaid, no server, no external AI. All statement processing happens on the device.
- **[Decision]** No sync in Phase 1. The data model supports a future end-to-end-encrypted sync: IDs, updatedAt, deviceId, tombstones.
- **[Decision]** Build order: shared packages → web → mobile → cross-platform QA. Web goes first because it can be verified in the dev container.

## Financial rules (details in docs/calculation-rules.md)
- **[Verified]** Integer cents, ISO date strings. Every amount is its signed effect on its account. Cards are negative when owed.
- **[Verified]** Card payment = transfer (never spending). Transfers are atomic pairs. Savings are counted only as scheduled transfers, never deducted twice.
- **[Verified]** Safe to Spend = lowest daily low through the horizon − reserve.
  - Horizon = later of month-end and next fixed paycheck.
  - Negative results are shown as "Short by".
  - Estimated and unknown income are excluded.
- **[Verified]** Each day applies outflows before inflows. Overdue bills are counted today; overdue income is not counted.
- **[Decision]** Phase 1 uses a single currency per workspace. Other currencies are excluded from totals, never mixed.

## Security (details in docs/security.md)
- **[Verified]** Random master key. Passphrase slot uses Argon2id (19 MiB, t=2, p=1); recovery-key slot uses HKDF. AES-256-GCM per record with AAD.
- **[Verified]** Web provider (WebCrypto + hash-wasm) and mobile provider (noble) are byte-compatible; backups cross platforms.
- **[Open]** Argon2id timing on real phones, to be measured on the self-test screen. If too slow, add a native module (format already supports it).

## Terminology (exact UI strings in packages/shared/src/terms.ts)
Safe to Spend · Projected month-end balance · Current recorded balance · Available cash · Lowest projected balance · Lowest before next income · Projected end of today · Can I afford this? · Why this number? · Privacy Center · Import Statement · Add Transaction.

## Design
- **Current look: Phase 24 "Soft cards" (below), on Phase 23's layout; docs/design-language.md, last section.**
- **[Decision]** Apple-inspired, restrained Liquid Glass. Glass is used only on floating chrome (navigation, sheets, toasts); data sits on solid surfaces.
- Palette: one accent (blue), no purple gradients, no emoji, Lucide icons, Inter with tabular numerals.
- **[Verified]** All text and semantic colors meet WCAG AA in light and dark (test).
- **[Decision]** Reference images 2–3 (large orange/teal 3D gradient blobs) contradict the spec's "no excessive gradients". We borrow their layout, not the blobs.

## Commands
- `npm test`: all package tests (Vitest).
- `npm run typecheck`: strict TS for packages, DOM provider and tests.
- `node scripts/kdf-benchmark.mjs`: KDF timings.
- `GEN_GOLDEN=1 npx vitest run packages/engine/test/golden.gen.test.ts`: regenerate golden outputs. Review the diff before committing.

## Implementation status (2026-11-13, branch phase-1)
- **[Verified]** Web app is complete for Phase 1. Unit, end-to-end (Chromium) and network-audit tests pass.
- **[Verified]** The mobile app type-checks, passes its Jest tests and bundles for iOS and Android. It has **not** been run on a device.
- **[Decision]** Mobile split editing is deferred to the web app; mobile preserves splits when editing.
- **[Decision]** Mobile background auto-lock is capped at 5 minutes. (Phase 9E: the foreground idle lock uses the Auto-lock setting uncapped.)
- **[Verified]** One React version (19.3.0) is pinned via root `overrides`. Expo SDK 58 requires it, and two copies break hooks.

## Web redesign (2026-11-13)
- **[Decision]** The owner asked for a product-wide redesign of the web app (Apple-inspired; Copilot Money and YNAB as quality references, not templates).
- **[Decision]** Budget and Reports pages were added because the redesign brief describes them and lists budgeting in its definition of done. Savings goals were **not** built (no data model for them yet).
- **[Verified]** Web navigation: Home, Transactions, Budget, Planning, Reports, Settings (keys 1–6), plus Import Statement. Phone width uses a bottom tab bar: Home, Transactions, Add, Planning, More.
- **[Superseded]** Warm neutral backgrounds with a deep teal accent. The user rejected this as "brownish, ugly" (Nov 2026).
- **[Decision, user]** Visual reference is copilot.money: cool blue-tinted light background, white cards, navy text, a clear blue accent, soft blue shadows, pill buttons. Borrow the feel only, not their branding, logo, emoji, font (Matter, licensed) or layouts. The site is light-only, so Clarity's dark mode is our own cool navy version.
- **[Verified]** Tokens now: bg #F2F6FC, text #12263F, accent #2559DB (Copilot's #437CEF fails AA for text, so it is deliberately deeper), dark bg #0A0F19 / accent #79A6FF. Radii 8/12/20/26, buttons and segmented controls are pills. `chartPositive` is a brighter green for fills only (never text). Spending bars use the accent blue. Category hues are saturated (blue, pink, teal, violet, orange, green, sky, rose). App icons regenerated in blue from `packages/design-system/icon.svg`.
- **[Lesson]** Avoid warm/beige neutrals and earthy category hues: the user reads them as brown.
- **[Decision, user]** Home has a stronger blue glow: an ambient blue light behind the overview, and a layered blue shadow plus light blue tint on the two headline cards (Projected month-end and Safe to Spend until 4B.2; since 4B.2 Current recorded balance and Safe to Spend). Other cards stay plain. Tints are capped (Safe to Spend top at 10% accent) so all text stays ≥4.5:1.
- **[Lesson]** Decorative layers must not extend past the content width (a -24px inset caused 8px of horizontal scroll on phones). `redesign.spec.ts` phone test catches this.
- **[Verified]** Mobile Home has the same glow (`glowStyle`/`ambientGlow` in `apps/mobile/src/ui/theme.tsx`, using RN 0.88 `boxShadow` and `backgroundImage`; a contrast test covers the tints). Device rendering not yet verified; colored shadows need Android 9+.
- **[Lesson]** The user saw no change on the live site after deploys: the PWA service worker serves the cached version until the page reloads, and iPhones keep tabs alive. Fix: Settings shows `App version` (git commit) with **Check for updates**, the app re-checks when it returns to the foreground, and a "new version is ready" banner offers Reload (never auto-reload: it would lock the app and could lose typing). **[Verified by user, 2026-11-13]** iPhone picked up the new version (3910f60) after the steps in `docs/device-test-script.md`; PC updated on its own.
- **[Verified]** The root `npm run typecheck` does not cover `apps/web/src`; the web app is type-checked by `npm run typecheck -w @clarity/web` (also part of its build). Run both.
- **[Verified]** `Category.budgetCents` (optional) stores a monthly budget. No migration needed. ~~The mobile app ignores it for now.~~ **[Superseded by 8G]** mobile Budget shows and edits it.
- **[Decision]** The dashboard chart marks the lowest point of the plotted projection (which includes estimated income). The "Lowest projected balance" tile stays conservative (fixed income only). They differ only when estimated income exists.
- **[Superseded by 8G]** ~~The native mobile app has the new colors (shared tokens) but not the new Budget and Reports screens or the new dashboard layout.~~ Mobile has Budget and Reports since Phase 8G.

## Known limitations / not yet verified
- **[Open]** No device testing has been possible from the dev container. Not yet verified:
  - iOS and Android;
  - Safari and Edge;
  - Face ID and fingerprint;
  - haptics.
- **[Decision]** Out of scope for Phase 1:
  - PDF, OFX, QFX, XLSX and OCR import;
  - insights;
  - AI recommendations;
  - goals and debt;
  - advanced reports;
  - sync;
  - web biometrics.

## Lessons
- **[Verified]** iPhone Safari stuck on "Loading Clarity…" (2026-11-13) was caused by the AdGuard content blocker blocking the site's scripts. Allow-listing the site fixed it. When the loading screen shows the version line but nothing else happens, suspect a content blocker first.
- Bank CSV dates like 09/12/2026 are genuinely ambiguous. The app must ask, never guess (e2e covers this).
- Playwright: wait for the dialog to close after Save. Saves are async (encryption), so shortcuts pressed earlier go to the dialog.
- Testing Library 14 for React Native has an async `render`/`fireEvent`. Jest mock factories may only reference `mock*` variables.
- Secure storage can throw on some devices or environments. Startup must never depend on it succeeding.
- A test expecting the next paycheck after month-end exposed a horizon bug: the forecast only looked to month-end. Fixed by looking ahead 62 days for the next income.
- In test fixtures, `trackFrom` must be set deliberately. Past occurrences after it are (correctly) overdue.
- **[Lesson, 2026-11-17; recorded locally in Phase 9P]** Any Jest test that runs Argon2id (pure-JS noble: `WorkspaceStore.create`/unlock, `runCryptoSelfTest`) needs an explicit timeout: the crypto self-test takes about 4 s alone (default limit 5 s) and about 15 s under CPU load. Reproduce such flakes with a CPU load loop, not isolated reruns.

## Unlock screen (Nov 2026)
- **[Decision, user]** The unlock screen is always dark (deep navy #070B14, one blue light), brand = logo + "Clarity" wordmark, heading "Unlock Clarity", subtitle "Your financial world, securely stored on this device." (checked as accurate). No lock icon.
- **[Decision]** Help link is "Forgot your passphrase?" not "Having trouble accessing your account?": Clarity has no account. Help is an in-panel view; erasing still needs the type-DELETE dialog.
- **[Verified]** Redesign is UI-only: no diff in packages/security or packages/data. Tests: `e2e/lock.spec.ts` (10).
- **[Lesson]** A grid with `place-items: center` sizes its column from content, so a child's `width: min(400px, 100%)` can overflow a phone. Use `grid-template-columns: minmax(0, 1fr)`.
- **[Lesson]** Playwright `getByLabel('Passphrase')` also matches "Show passphrase"; use `{ exact: true }`.
- **[Superseded by Phase 8B]** ~~After unlocking with the recovery key, the passphrase cannot be changed.~~ Fixed in 8B (see below).
- **[Open]** The native mobile lock screen has not been redesigned to match.

## Accounts and motion (Nov 2026)
- **[Decision, user]** Wants email + password accounts with a server ("Real accounts + server"). This round shipped only a labelled, unconnected preview (`/preview/sign-in`) plus the plan in `docs/accounts-architecture.md` (zero-knowledge: client derives authKey/accountKEK from the password via Argon2id + HKDF; the server stores ciphertext only; existing data is migrated by adding an account key slot, with no re-encryption).
- **[Verified]** The passphrase is the encryption secret (it wraps the master key); it is not a login. It must not be removed until the account slot exists. The unlock screen is unchanged and still the only way in.
- **[Open, owner]** Optional vs required accounts; one password vs two secrets; own API vs managed auth; hosting and email budget; external security review.
- **[Decision]** The motion system is CSS-only (no animation library). Numbers never count up; changed values fade in already correct. Reduced motion makes everything instant, including delays. Tests: `e2e/motion.spec.ts`, `e2e/account-preview.spec.ts`.
- **[Lesson]** The reduced-motion rule must also zero `animation-delay`, or staggered items stay invisible during their delay.
- **[Superseded, investigated 2026-11-17; recorded locally in Phase 9P]** ~~Mobile jest failed twice in this session when run right after other heavy suites, and could not be reproduced in 11 isolated runs. Not investigated further; mobile code was unchanged in that round.~~ Cause: the Argon2id crypto self-test in `logic.test.tsx` exceeded Jest's default 5 s timeout under CPU load (about 4 s alone, about 15 s under load). The committed code already gives every Argon2 test an explicit 60–120 s timeout. Source: a note on remote branch `claude/compassionate-volta-umntsp` (442145e, another session); the fact was copied here by hand, the branch was not merged, fetched or changed.

## Onboarding pay step (Nov 2026)
- **[Fixed, verified]** The five pay-frequency options were a single segmented control that overflowed on phones ("Irregular" outside the box, 54px of horizontal scroll at 390px). They are now a wrapping grid of radio choices; tested at 320/390/1440px.
- **[Decision, user]** Several paychecks can go into the same account (for example a shared account with a partner): "Add another paycheck" (up to 4), each with its own name, schedule and amount. `OnboardingInput.pays` in `packages/data` (the old `pay` field still works; the mobile app uses it).
- **[Added]** An "Upcoming paydays" preview shows the next three dates, worked out by the engine's `scheduleDates`. Date fields get consistent styling (`appearance: none`) because iOS Safari centres and resizes them; this is unverified on a real iPhone.
- **[Open]** The native mobile app's onboarding still has the old single-paycheck segmented control (likely the same overflow). Not changed.

## Remember this device and test mode (Nov 2026)
- **[Decision, user]** No passphrase on every visit. A web "Remember this device" option (7 or 30 days): a non-extractable WebCrypto AES-GCM device key in IndexedDB `clarity-device` wraps a copy of the master key; the passphrase is never stored. Details, state rules and limits are in `docs/security.md` → "Remembered devices".
- **[Decision]** Manual Lock and the automatic inactivity lock PAUSE remembered access (passphrase once, then it continues). Otherwise a lock could be bypassed by refreshing. This is open to the user's preference.
- **[Lesson]** A lock must take effect even if the tab is closed immediately after it. The IndexedDB write is asynchronous, so a synchronous `localStorage` "locked" flag backs it up (found by a test).
- **[Decision]** Test mode is a compile-time flag (`__CLARITY_TEST_MODE__`): on in `vite` dev and in builds with `CLARITY_TEST_MODE=1`; compiled out of production (tested by grepping the bundle). It uses a separate `clarity-test` database with sample data and the passphrase "clarity sample data". The `clarity-budget-test` service in render.yaml is the test site; the owner must sync the Blueprint in Render.
- **[Verified]** `WorkspaceStore.copyMasterKey()` and `vaultId` were added; no change to encryption or the record format.
- Tests: `e2e/remember.spec.ts` (11, production build) and `e2e/test-mode.spec.ts` (3, test build on port 4174; Playwright projects "production" and "test-mode").

## Clarity Capture (Nov 2026)
- **[Decision, user]** On-device interpretation only ("On-device first"). No external AI; the Privacy Center says so. A cloud model would need consent plus the server from the accounts plan. Design and rules: `docs/capture.md`.
- **[Verified]** `packages/capture` (pure TypeScript, shared with mobile): the interpreter, `parseDrafts` (validates untrusted output), `reviewDraft` (deterministic issues), `toTxInput`. `addTransactions` in data is atomic. Provenance source `'capture'` keeps the user's words.
- **[Decision]** Dates that weren't mentioned are filled with today but block approval until confirmed. Approximate amounts and possible duplicates must be confirmed. Card payments and savings are transfers. Categories are never invented.
- **[Lesson]** Transactions dated before an account's opening date are history (no balance change). Capture now says so, because users backfilling recent purchases would otherwise be confused.
- **[Verified]** Mobile app Capture screen (modal; Home card and Transactions button). Logic tests pass and the iOS/Android bundles build. Not yet tried on a device.
- **[Open]** Voice and receipt input; a cloud interpreter.

## Phase 1 audit (2026-11-14)
- **[Verified]** AdGuard cause: the Tracking Protection rule `/clarity-*.js` (aimed at Microsoft Clarity) matches every script URL on the `clarity-budget-…` hostname. It was reproduced with AdGuard's tsurlfilter engine on the current filter sources (`docs/implementation-report.md` §7). The code-side change only improves the static loading hint.
- **[Recommendation, owner]** Use a hostname without `clarity-` (hosting change; not done).
- **[Lesson]** When testing against AdGuard lists, exclude `$app=` rules: they never apply in Safari and otherwise make everything look allowed.
- **[Lesson]** Pushing `phase-1` deploys to Render. When the owner says "don't deploy", commit locally only.
- **[Verified]** Capture audit fixed 11 silently-wrong readings (regressions in `packages/capture/test/audit.test.ts`). Engine audit: 14 new edge-case tests passed unchanged.
- **[Open]** A card paid beyond what is owed shows a negative owed amount; the UI has no "credit" wording.

## Phase 2 (2026-11-14)
- **[Verified]** The "$250 discrepancy" was not an engine error: a $250 savings transfer on Nov 30 was counted in the month-end but hidden by Upcoming's 14-day window. Rule: Upcoming covers at least through month-end (`upcomingUntil`); identity test in `packages/data/test/dashboard-reconcile.test.ts`.
- **[Decision]** Safe to Spend explanations list the items after the low point (`afterLow`, engine text). The UI shows the engine's text verbatim.
- **[Decision]** Transactions totals cover recorded transactions only (date ≤ today), like Reports. Planned items are shown separately.
- **[Decision]** One content width: `--content-max: 1440px` on `.main-inner`.
- **[Superseded by Phase 3]** On phones, long Upcoming names could truncate when an estimate marker and a button shared the row. Fixed in Phase 3.

## Phase 3 (2026-11-14): mobile refinement, chart, cross-platform
- **[Verified, Chromium]** Web Upcoming rows: names wrap in full. On ≤560px the amount and button move to a second line on the right. Tested at 320/360/390/430 with 60+ character names and −$1,234,567.89 (`apps/web/e2e/phase3.spec.ts`).
- **[Verified, Chromium]** Large headline amounts were overflowing the hero card on phones (found by the Phase 3 test).
  - Fix: `.overview` uses `minmax(0,1fr)` when single-column.
  - Hero and Safe to Spend sizes are now `min(design size, 100cqi / (chars × 0.62))`, via the `fitChars()` style var.
- **[Decision]** Chart y-labels sit in a gutter sized from the widest label, never inside the plot.
  - The "Lowest …" label tries 12 positions around the dot and takes the first that misses the line.
  - If none fits (narrow phones), it becomes a caption above the chart ("Lowest $X · date"), and the dot stays.
  - The test uses `isPointInStroke` against the drawn lines.
- **[Decision]** Home presentation facts come from one shared view model, `buildHomeView` / `recentRow` in `packages/data/src/homeView.ts`:
  - same-low / quiet-today flags, recent transactions, Safe to Spend breakdown sums.
  - Status help wording (`STATUS_HELP`, `UPCOMING_NOTE`) is in `packages/shared/src/terms.ts`.
  - Both apps use it; the dashboard numbers are the engine's, unchanged.
- **[Decision]** Native Home (`apps/mobile/src/features/Home.tsx`, a testable `HomeView`) now has the same information as web:
  - month-end with delta;
  - Safe to Spend with the after-low note;
  - ~~a "Key balances" 2×2 grid (recorded, lowest, lowest before income, end of today)~~ **[Superseded in 4B.2]**: the recorded balance is the headline card and the other figures appear only when they are not repeats;
  - Upcoming with ≈, full names, card note, and a "What do these labels mean?" toggle;
  - Recent transactions.

  The previous "lowest window" toggle and duplicate figures under the chart were removed.
- **[Verified]** Cross-platform contract: `packages/data/test/fixtures/home-sample-nov13.ts` is checked against the engine (vitest), the native Home (jest) and the web Home (Playwright).
- **[Not verified]** Native rendering on a device or simulator: `adjustsFontSizeToFit`, wrapping and touch targets are unit-tested only.
- **[Lesson]** Playwright `fullPage` screenshots resize the viewport mid-capture, and can show the hero figures or chart blank. Use a tall viewport with `clip` for visual checks.


## Phase 3A (2026-11-14, commit 828adbf, tags phase3a-checkpoint-before / phase3a-complete)
- **[Verified, Chromium]** Planning timeline rows fit their card on phones; amounts and balances are never cut. Phone layout: amount top-right, ··· under it.
- **[Verified, Chromium]** Transactions renders a stacked list below 760px instead of the table (`useMedia(NARROW)`). Selection and bulk actions work on phones.
- **[Lesson]** In `Transactions.tsx` the helpers sit after the component's `return`. Only function *declarations* exist there; a `const` arrow is never initialised, and calling it throws in the event handler. This silently broke row selection.
- **[Lesson]** Never define components inside a component's render (`function Row()` used as `<Row/>`). It remounts every row on each render and loses focus. Call them as plain render functions.
- **[Decision]** Variable bills show the forecast amount (engine `historyEstimate`) with ≈, plus "your usual: $X", via `recurringAmountView` in `packages/data`. $88.00 is the user's usual amount; $91.40 is the average of the last 3 payments.
- **[Decision]** Settings section nav is a wrapped grid on narrow screens, not a hidden horizontal scroll.
- **[Decision]** A CSV with headers but no rows is rejected (`NO_DATA_ROWS_MESSAGE`). Prepare in Capture is disabled for blank text.
- **[Decision]** Sample data includes 7 fictional budgets ($960/month).

## Phase 3C (2026-11-14): accessibility, interaction polish, test reliability
- **[Decision]** One name for the spendable-accounts total on the dashboard: **"Current recorded balance"** (`TERMS.recordedBalance`). This covers the Safe to Spend breakdown, Key balances and the engine's "Why this number?" lines. Wording only; no figure changed.
- **[Decision]** Dialogs restore focus to the opener captured at first render; an `autoFocus` field had already taken focus by the time effects ran.
- **[Decision]** `Field` links its error (or hint) to the control with `aria-describedby` and sets `aria-invalid`. Errors keep `role="alert"`.
- **[Decision]** The Planning actions menu follows the menu-button pattern: focus moves in, arrows/Home/End, Escape returns to ···, Tab or an outside click closes. Choosing an item refocuses ··· first, so a dialog it opens can restore focus there.
- **[Decision]** Phone sheets: the footer is sticky at the bottom (negative offset equal to the sheet padding, so nothing shows below it).
- **[Decision]** The phone tab bar is opaque. Dark-mode `.btn-danger` uses dark text (#FF8A80 with white text was 2.3:1). `kbd` shortcut hints are `aria-hidden`.
- **[Lesson]** Sticky-footer checks must wait for the sheet's opening slide to finish; measuring right after the click reads a 40px-shifted position.
- **[Lesson, test]** `storage.test.ts` scanned ciphertext JSON for "650". It matched real-clock timestamps (`1794650…`, an ~11-day window) and could match random base64. The test now uses a fixed clock, seeded test-only random bytes, and checks decoded ciphertext for ≥8-byte plaintext fragments, with a positive control.
- **[Not verified]** VoiceOver/TalkBack. Screen-reader behaviour is checked through the accessibility tree in Chromium only.

## Phase 4A (2026-11-14): Safe to Spend horizon (financial correctness)
- **[Verified defect, fixed]** Safe to Spend's horizon was "the later of this month-end and the first fixed paycheck on/after today". When a paycheck fell before month-end, a bill due just after month-end (rent on the 1st) was dropped from the forecast. Safe to Spend could then report money needed days later.
  - Engine-reproduced: Nov 28, $1,850.25, no income, rent $1,400 on Dec 1 → reported $1,850.25.
  - The sample data had the same defect: $2,579.83 ignored the Dec 1 rent.
- **[Decision]** The horizon is the **later of the end of next month and the first dependable paycheck after this month** (`horizonFor`, documented in `docs/calculation-rules.md`).
  - Only fixed-amount income counts, on its date. Outflows are applied before inflows on the same day.
  - Rejected: "through the first paycheck after month-end" alone (a small paycheck just before a large bill hides a shortfall), and a pure rolling window (doesn't fit the month-based product).
- **[Decision]** Everything Safe to Spend counts must be findable:
  - `Dashboard.upcomingLater` / `upcomingLaterUntil` power the "Later · also counted in Safe to Spend" list (first 4 + "N more through <date>");
  - Planning's timeline runs to `planningWindowEnd` (≥ horizon);
  - the onboarding overview lists the counted outflows.

  The dashboard chart (`Dashboard.forecast`) stays on the Upcoming window.
- **[Verified]** Sample Nov 13: Safe to Spend **$2,427.17** (low $2,627.17 on Dec 1, $200 reserve). The cross-platform fixture is updated; golden data was regenerated and each change reviewed.
- **[Lesson]** The engine test builder defaults `trackFrom` to 2026-09-01. A recurring item must get `startDate`/`trackFrom` at its first real date, or earlier months show up as overdue and distort the result.
- **[Limitation]** Anything after the horizon is not counted. "Why this number?" says so and Planning shows it.

## Phase 4A.2 (2026-11-14): account-level integrity and Safe to Spend disclosure
- **[Verified defect, fixed] D1:** the forecast applied every transfer leg without checking the sending account, so a scheduled transfer from an empty savings account created money in checking.
  - Audited case (rent $1,200): old +$100 → now **short by $900**. With rent $1,400: old −$100 → now −$1,100.
  - My Phase 4A.1 report stated rent as $1,400 while its test used $1,200; both versions are now tested.
- **[Decision]** Transfers out of non-spendable asset accounts are capped at the account's projected balance at that moment, after its own outflows that day; the unfunded part is flagged and never counted.
  - Transfers out of spendable accounts count in full.
  - Credit cards are not capped (borrowing; limits not tracked).
- **[Decision] R2:** Safe to Spend stays combined across spendable accounts, but `Forecast.accountShortfalls` + the warning "X would go to −$… on …; move $… into X" make the assumption explicit. No automatic transfers.
- **[Decision]** Disclosure text comes from the engine (`SafeToSpend.caption`, `nextAfterNote`, `AffordResult.headline/scope`), so both apps say the same thing.
  - "Lowest projected balance" is renamed "Lowest balance this month" (`TERMS.lowestBalance`).
- **[Finding]** Add Transaction already links a matching planned entry to the bill ("This pays Rent due Dec 1…"), so the audit's duplicate only arises from unlinked data. The engine flags it ("Possible duplicate"), and both stay counted.
- **[Lesson]** Safe to Spend is the minimum over every day *including today*; hand-derived expectations must include today's balance (one of my own test expectations missed it).

## Phase 4A.4 (2026-11-14): financial integrity corrections (audit F1–F8)
- **[Verified defect, fixed] F1:** a bill paid from savings or another non-spendable account was never counted against spendable cash. Now savings pays what it holds; the rest is counted against the spendable accounts (`coverCents` / `Forecast.coveredPayments`).
  - Audit case (Checking $1,000, Savings $0, tuition $500): $1,000 → **$500**.
  - Applies to card payments from savings too.
- **[Verified defect, fixed] F2:** planned cash advances raised Safe to Spend. Now Safe to Spend subtracts advance money still owed.
  - A card payment reduces what is owed, never below what the card owes after it, so it pays purchases first.
  - Audit case: +$100 → **−$900**, whatever the repayment date or amount.
- **[Verified defect, fixed] F3:** "Can I afford this?" now has two more answers:
  - `unverified`: the date is after the horizon;
  - `move_first`: the account it's paid from can't cover it.

  Neither is ever shown as "Yes". Bills with no amount are named.
- **[Verified defect, fixed] F4:** every account-shortfall day is recorded. One warning per account lists them all, and the amount to move is the deepest.
- **[Decision] Same-day order** (docs/calculation-rules.md):
  1. morning: moves out of spendable accounts, then payments;
  2. account check;
  3. afternoon: income and advances;
  4. evening: transfers out of savings, capped by then, repeated for chains.

  The combined low is unchanged (money in after money out).
  - Competing transfers from one source: card payments, then moves that stay outside spendable cash, then moves into it, pro rata. Never by name.
  - Fixes F5 (same-day top-up) and F6 (paycheck-and-sweep).
- **[Decision, conservative]** Money moved in from savings, paychecks and advances still arrive after the same day's bills. Not changed, because it would raise Safe to Spend on timing the app can't know.
- **[Fixed] F7:** a duplicate is matched by name when amounts tie; ambiguous cases list the candidates.
- **[Fixed] F8:** warnings show the actual (possibly negative) balance.
- **[Limitations]** Interest, fees and card limits are not modelled.
  - An advance into savings is still counted as owed (conservative).
  - Foreign-currency or archived non-spendable accounts are not covered by F1.
- **[Lesson]** Probe the audit scenarios before and after with the same script. Every 4A.3 example is now a named test in `packages/engine/test/financial-integrity.test.ts`.

## Phase 4A.4.2 (2026-11-14): archived accounts, complete warnings, currency safeguards
- **[Verified defect, fixed]** Bills on archived accounts were dropped from Safe to Spend. Archived base-currency accounts now follow the savings rule: pay from what they hold, cover the rest from spendable cash.
  - Audit case: $1,000 → **$200**.
  - An archived account's balance is never spendable.
  - The warning "N scheduled items still use X, which is archived" lists each item.
- **[Decision] Archiving workflow.** `accountUsage` and `archiveAccount(ctx, id, { reassign, pause })` live in packages/data, with `describeUsage` and `archiveTargets` shared by web and mobile.
  - The web dialog (Settings) and mobile screen (`app/manage/archive.tsx`) offer keep / move / pause per item. Nothing changes unless chosen.
- **[Verified defect, fixed]** "N more in Planning" led to a page with no warnings. Planning (web and mobile) now shows the complete engine list, grouped by severity.
  - `Warning.items` and `Warning.accountId` were added.
  - The engine sorts warnings critical → warning → info.
  - Account-shortfall text always states the lowest amount and date.
- **[Transparency]** An unfunded transfer that competed with others names them, with requested / counted / not-counted amounts, and says the order is a cautious assumption. The priority is unchanged.
- **[Defensive]** Transfers between currencies count only the sender's debit. A cross-currency full-balance card payment is not counted and is warned about. "Can I afford this?" from a foreign-currency account is `unverified`.
- **[Limitations]**
  - The mobile archive screen and mobile Planning list are tested at component/data level, not by rendering the routed screens.
  - Planned future transactions on an archived account are listed but not reassigned (edit them in Transactions).

## Phase 4A.4.4 (2026-11-14): archived liabilities, card-debt integrity, currency accuracy
- **[Verified defect, fixed]** Archiving an overdrawn spendable account hid the debt ($500 → $1,000). Now:
  - an `archived_balance` forecast item counts the debt against spendable cash today;
  - the account is brought to $0 in the projection (counted once);
  - archived non-spendable accounts keep their pre-archive treatment.
- **[Verified defect, fixed]** An archived card's "no payment scheduled" warning disappeared. `balanceSummary` now keeps archived accounts that owe money, and lists accounts in another currency (archived too) before anything else.
- **[Verified defect, fixed]** The archived account warning claimed foreign-currency items were counted. Currency is now checked first.
- **[Verified defect, fixed]** A planned advance from a foreign-currency card was subtracted from base-currency Safe to Spend. Borrowed money now counts only for base-currency cards.
- **[Finding / decision open]** Cash advance $90 → Safe to Spend $190 is consistent with the card model: the payment repaid the advance, and the later purchases are uncounted purchase debt (same without the advance).
  - Fixed the disclosure with the `card-projected:` warning.
  - Whether to deduct projected uncovered card balances is an owner decision.
- **[Verified defect, fixed]** Foreign amounts were shown with $. Warnings, items, Upcoming and the Planning timeline now use the account currency.
- **[Fixed]** Repeated dates of one schedule are one warning with every date.
- **[Documented, tested]** The existing pause/resume rule is stated in both archive reviews (`PAUSE_NOTE`).
- **[Decision open]** Archiving caps the archived account's own scheduled transfers out. This is the only remaining way archiving raises Safe to Spend (600 generated scenarios).

## Phase 4A.5 (2026-11-14): card liability and archived transfers (owner decisions)
- **[Owner decision, implemented]** Card debt counts without a scheduled payment.
  - At the horizon, what each base-currency card still owes (all activity on its date; archived cards included) is set aside from the end-of-horizon cash.
  - Safe to Spend = min(daily own-money low, end cash − card debt) − reserve.
  - Assumption: the debt must be covered by the end of the forecast, so in-horizon income can cover it. This makes paying on Dec 31 and paying after the horizon give the same result.
- **[Owner decision, kept]** Transfers out of archived accounts are capped at their balance; the unfunded part is flagged. Regression tests were added.
- **[Changed tests, by decision]** Five existing tests and one e2e comment encoded the old rule, "card debt only through a scheduled payment"; updated with hand-derived values.
  - Sample data is unchanged ($2,427.17): its card is paid in full on Dec 31.
- **[New]** Unreliable cards (another currency, or unknown amounts) are warned about, and "Can I afford this?" is qualified "— not counting X".

## Phase 4A.5.2 (2026-11-14): Policy B for card debt (owner decision after audit 4A.5.1)
- **[Owner decision, implemented]** Card debt that no scheduled payment or refund covers is owed now; a scheduled payment sets when the debt it covers is counted.
  - The rule runs per day, per base-currency card, at the low point: uncovered = owed − later credits (through the horizon + 62 days), oldest debt first.
  - Reserve per card: max(uncovered, advance still owed).
  - The end-of-horizon check is kept for payments planned after the horizon.
  - `ForecastDay.cards`, `SafeToSpend.cardDebtToday` and `LowPoint.cardReserves` were added.
- **[Verified]** It fixes the audit's overstatements:
  - scenario 1: $500 → $100;
  - partial payment: $400 → $100;
  - two cards: $400 → $100;
  - forecast end moving from Dec 31 to Feb 1: $100 / $500 → $100 / $100.
- **[Presentation fixed]** "Why this number?" always names the card debt at the low point, and planned dates are marked as user-entered.
- **[Changed tests, by decision]** Five unit tests, one e2e assertion and one mobile assertion that encoded the Phase 4A.5 timing were updated with hand-derived values. Sample data is still $2,427.17.
- **[Limitation]** Statement due dates, interest, fees and card limits are not modelled. A user-entered payment date is trusted as the expected date.

## Phase 4A.5.4 (2026-11-14): card credits are not payments (audit 4A.5.3)
- **[Verified defect, fixed]** Every positive amount reaching a card counted as "covering" its debt, so future refunds, fixed cashback and refunds after the horizon raised today's Safe to Spend. Examples:
  - $200 refund Dec 10: $300 → $100;
  - $600 refund: $500 → $100;
  - refund Jan 20: $500 → $100.
- **[Fix]** `apply(..., isPayment)` in forecast.ts. Only transfer legs into a card (payments) count as coverage (`paymentsCents`). Refunds and credits lower the balance on their day (`otherCreditsCents`).
- **[Fix]** Pending non-transfer credits on base cards (`Forecast.pendingCardCredits`) are added back to card debt until they post. The recorded balance is unchanged.
- **[Fix]** The warning amount equals what is reserved. Refunds are never called payments. "Why this number?" names pending credits and the next expected credit. A payment after the horizon says "set aside on Dec 31".
- **[Changed tests]** Two tests that encoded the defect are now $100 and $300.
  - The owner's table value "$400 debt, $200 posted refund, later $200 payment → $100" is $300 by arithmetic. $100 would count the refunded $200 twice; tested at $300 and reported.
- **[Verified]** 500 random scenarios now equal an independent reference model (250 with refunds).
- **[Kept]** The 62-day lookahead is unchanged and documented.

## Phase 4A.5.6 (2026-11-14): pending cash credits and starting-balance integrity (audit 4A.5.5)
- **[Verified defect, fixed]** Pending credits into checking, savings, cash and archived accounts were spendable. `accountBalance` includes pending items and the forecast started from it. Examples: $500 + $300 pending refund → $800 (now $500); pending + $700 bill → $100 (now −$200); pending into savings funded a transfer and a savings bill.
- **[Fix]** `forecast.ts` starts non-card accounts at recorded − pending credits (`isPendingCredit`, `pendingCreditTotal`) and excludes future-dated pending credits (`'pending_credit'`). Recorded balances are unchanged. "Why this number?" starts from the recorded balance and takes out "<account>: pending credit not yet available". Non-spendable accounts get an info line. The recorded-balance explanation notes the pending amount.
- **[Verified defect, fixed]** Update balance compared the bank figure with the recorded balance, so a pending deposit was absorbed (O4 gave $200). It now compares posted with posted (`postedBalance`).
- **[Confirmed decision: convention]** Entered balances are the bank's posted balance without pending items. Later records are added, including today's. "Already included in the balance I entered on {date}" (`Transaction.includedInBalance`) records an item as history only. Only the user knows whether the bank figure already includes an item, so it's an explicit control, not a guess.
- **[Known limitation]**
  - A pending credit is treated as never arriving within the forecast until marked posted.
  - Reconciling while a cleared item is still pending in Clarity double counts unless it's marked posted first; the dialog warns.
  - Old adjustments are not rewritten.
- **[Lesson]** In a randomized reference test, generate only dates that the rule under test covers. A past unrecorded one-off is a separate rule, and one seed failed for that reason; the reference was wrong, not the engine.
- **[Verified]** Engine tests `pending-credits.test.ts` (33, including 300 invariant scenarios and 200 against an independent model); data `balance-convention.test.ts` (5); web e2e `phase4a56.spec.ts` (4); mobile `pending-credits.test.tsx` (2).

## Phase 4A.5.8 (2026-11-14): balance reconciliation and inclusion safeguards (audit 4A.5.7, D1–D9)
- **[Fixed] D1** Minus signs were stripped from balance inputs (−$100 saved as +$100). Balances are signed now (`parseSignedAmountInput`, `parseBalanceEntry`, `AmountInput signed`, mobile minus-capable keyboard, onboarding "overdrawn" choice).
- **[Fixed] D4** Cards used `abs()`; a card in credit couldn't be represented or reconciled. Now entered as Owed / In credit; the data layer takes the signed amount owed (`0 - x`, never −0).
- **[Fixed] D3/D9** "Already included" is valid only on posted items dated from the opening date through the confirmed date; the data layer refuses otherwise (`inclusionProblem`), the engine ignores invalid legacy flags (`isHistoryOnly`), the UI hides the box for pending items.
- **[Fixed] D2** Update balance refuses a difference equal to pending items (sets of ≤3, `pendingMatches`) until the item is marked posted (`markTransactionPosted`) or the user confirms it's unrelated (recorded with a note). Never posts automatically.
- **[Fixed] D5** Transfer legs are decided per account (`includedInBalance` / `toIncludedInBalance`).
- **[Fixed] D6** **[Confirmed decision, owner, 2026-11-14: "strictly before"]** Posted items dated BEFORE the latest confirmed date are history only by default; ones ON that date count by default (box offered unticked). The literal "on or before" version was implemented first and changed 10 first-day browser flows (a coffee after onboarding wasn't counted), so the owner chose "strictly before". Applies to Add, Capture, mark-paid and import.
- **[Fixed] D7** History-only labels on web and mobile; **[Fixed] D8** a matching Update balance stores `Account.balanceConfirmedDate`, no $0 transaction.
- **[Fixed, found while testing]** Editing a balance adjustment turned it into an expense with the opposite sign; adjustments can't be edited now (delete, or Update balance again). A spendable account overdrawn today with nothing paid out wasn't warned about; now "X is overdrawn: −$50.00 today".
- **[Kept, owner decision open]** A non-spendable account below zero (savings at −$50) isn't counted in Safe to Spend (Phase 4A.4.4 rule). I tried counting it and reverted it: it contradicted that documented rule.
- **[Lesson]** Reproduce a decision's consequences across existing flows before committing to it: the D6 default looked local but changed every same-day entry.
- **[Verified]** `packages/data/test/reconciliation-safeguards.test.ts` (40), `reconciliation-ledger.test.ts` (300 random sequences vs an independent ledger after every step), import test; web `e2e/phase4a58.spec.ts` (7); mobile `test/reconciliation.test.tsx` (4, component tests, not a device).

## Phase 4A.5.9 (2026-11-14): final reconciliation integrity audit
- **[Confirmed decision, owner]** Negative savings (any account not counted as spendable, active or archived, base currency) reduce Safe to Spend by the amount owed; positive/zero add nothing. Supersedes the Phase 4A.4.4 "not counted" rule for non-spendable accounts; 4 older tests updated to the new rule.
- **[Implementation]** Counted once: debt counted today and the account zeroed in the projection (existing archived mechanism); money arriving later repays it first (`repay()`, `ForecastEvent.repaidCents`), so a transfer into overdrawn savings isn't counted on top of the debt. Verified against an independent day-by-day model (300 random scenarios).
- **[Verified defect, fixed]** Statement-import reconciliation compared the statement (posted) with the recorded balance (pending included): a pending deposit not on the statement → −$300 adjustment (spendable $990 → $690); a pending purchase → +$120 (overstated). Now posted vs posted; rows that look like a pending item clearing are flagged and left out by default; pending matches block the adjustment until resolved or confirmed unrelated; statements ending before the confirmed date don't adjust.
- **[Fixed]** Partial matches: same-direction pending items that could explain part of an Update balance or import difference are named and need confirmation (linear check; exact combinations still ≤3 items).
- **[Verified, no change]** Transfers with different confirmed dates: each leg decided per account; edit keeps each leg's state; delete removes both; pending legs never history; posting counts both once.
- **[Known limitation]** If the user includes a statement row flagged as a pending item clearing AND later marks that pending item posted, it is counted twice; the row's note warns against exactly that.
- **[Lesson]** Check the fixture before doubting the code: two "failures" this phase were my own inconsistent test data (a statement's running balance; an afford boundary that the per-account rule answers "move first").

## Phase 4A.5.10 (2026-11-14): statement-import duplicate protection
- **[Verified defect, fixed]** Including a statement row flagged as a pending transaction clearing, then marking the pending one posted, counted the deposit twice ($1,590 vs $1,290). Cause: the flag lived only in the transient import preview; `commitImport` wrote an independent transaction with no link, so nothing connected the two records afterwards.
- **[Fix]** A flagged row needs an explicit `pendingResolution` (data layer refuses otherwise). "Same": no new transaction; the pending one (id kept) is posted once and records `Transaction.statementMatch` (undo restores it; edits keep it; re-import says "Already matched"). "Different": imported with `provenance.separateFrom`. Never automatic. Web and mobile review offer Same / Different / Leave out; matched transactions are labelled "Matched to statement".
- **[Fixed]** Partial-match wording no longer implies an exhaustive search ("some or all … exact combinations of up to 3 items only"); every same-direction item is listed (no cap). Proof that 4+ item combinations can't pass silently is in calculation-rules.md.
- **[Known limitation]** Statements imported before Phase 4A.5.10 that already contain such a duplicate are not detected retroactively.

## Phase 4A.5.12 (2026-11-14): statement matching, duplicate prevention, transfer integrity (audit 4A.5.11 F1–F6)
- **[Verified defects, fixed]**
  - F1/F2: only the first same-amount pending item was offered, in file order, and could not be changed; truthful answers still double-counted ($1,600 vs $1,300; $1,900 vs $1,600).
  - F3/F6: an item clearing for a different amount was never detected ($1,590 vs $1,290; $890 vs $940).
  - F4/F5: the other account's statement row became new income or a second transfer ($700 vs $600 savings; $800/$700 vs $900/$600).
- **[Fix]** `packages/import/src/matching.ts`: `findMatchCandidates` + `MATCH_WINDOWS` (pending −3/+10 days, any amount, same direction; posted transfer legs −3/+7 days, exact amount; earlier candidates kept). The review lists all (closest first), pre-selects nothing; `ImportDecision.match` = { txId } | { none, seen }; the data layer re-checks against current data. Different amounts are never merged or changed automatically. A posted transfer leg is linked, never duplicated.
- **[Fix]** One workflow: rows decide; the balance check points to the row; live candidates (status changes show at once); undo message (`describeImportUndo`); button "Link N to existing".
- **[Found while testing, fixed]** The same review committed twice imported the row as new once its candidate was linked; now refused.
- **[Verified]** 380 randomized runs vs a bank ledger with a truthful user: 380 correct, 0 incorrect (421 rows with several candidates, 477 with different-amount candidates, 146 with transfer candidates).
- **[Known limitations]**
  - Different-amount candidates can list several unrelated pending items in the same direction (no tolerance by design); the user rules them out.
  - A statement whose rows all share one date is read oldest-first (pre-existing).
  - Duplicates created by imports before Phase 4A.5.10 aren't detected retroactively.


## Phase 4A.5.14 (2026-11-15): independent transfer settlement and reconciliation integrity (audit 4A.5.13 D1–D9)
- **[Confirmed decisions, owner]** Each transfer leg settles independently. An incoming pending transfer is not spendable until that account's leg posts; an outgoing pending transfer reduces the sender at once. Transfer neutrality holds once both legs posted, not in transit. Undo reverses only its own leg and its own changes. Fees are explicit; a transfer amount is never altered silently. Stale pending items stay discoverable. Several tabs may be open, but stale/conflicting commits are refused.
- **[Verified defects, fixed]**
  - D1: linking, "Mark posted" and Update balance posted BOTH legs; now one leg only (`commitImport`, `markTransactionPosted`, `reconcilePreview`).
  - D2: `isPendingCredit` excluded transfer legs, so money in transit was spendable; it now includes the receiving leg (engine; archived/negative accounts use the same rule).
  - D3: undo restored both legs to the matched leg's old status, over other imports' links. Now per leg, only `setStatus`; refused when a later import is linked to something it created.
  - D4: pending items more than 10 days old were never candidates (a check cashed 15 days later was counted twice). Now listed as 'stale' candidates.
  - D5: editing a linked/imported transaction let the same row in again. Exact-duplicate detection now uses the row's own amount/date (`statementMatch.amountCents`, `provenance.rowDate/rowAmountCents`); a linked item can't be made pending by editing.
  - D6: posted transfer legs with a different amount weren't listed. Now any amount, with a fee option.
  - D7: the web form kept a hidden pending flag when switching to Transfer. Transfers now have a visible Status choice (both posted / sent · awaiting deposit / received / neither), on web and mobile.
  - D8: the done screen said "Imported N transactions" for linked rows. Now `describeImportResult`.
  - D9: commits weren't protected across tabs. Now there are snapshots on decisions, an exact-duplicate re-check at commit, and a storage revision compare-and-write (`StorageAdapter.writeRowsIfRevision`, `StaleDataError`, store reload).
- **[Data model, no migration]** New optional fields:
  - On transactions: `postedDate`, `transferFeeOf`.
  - On `StatementMatch`: `amountCents`, `setStatus`, `previousPostedDate`, `fee`, `postedFeeTxId`.
  - On provenance: `rowDate`, `rowAmountCents`.
  - On `ImportBatch.counts`: `markedPosted`, `fees`, `awaiting`.
  - Old data stays valid (legs had equal statuses).
- **[Decision, mine; documented]**
  - Posted, unlinked transfer legs match over −3/+10 days (was +7), plus as stale when the amount is exact. This covers a leg the user marked posted by hand before an 8–11-day settlement.
  - A posting date is recorded only from a statement row. When marked posted by hand, the transaction counts from its own date.
- **[Superseded by 4A.5.15]** A card payment pending at the card issuer was counted against checking AND the card debt (twice). Corrected in Phase 4A.5.15 (owner decision).
- **[Lesson]** In web `Transactions.tsx`, helpers after the component's `return` must be function declarations: a `const` there crashed the page ("settlement is not defined"), found by the browser suite.
- **[Known limitations]**
  - A fee can be confirmed only for a sender-charged difference: less arrived, or more left. A receiving-bank fee isn't modelled.
  - A leg marked posted by hand whose statement arrives more than 10 days later with a different amount isn't listed.
  - A toast "Undo" from an out-of-date tab is refused without a message (data is reloaded).
  - Cross-tab safety relies on IndexedDB read-write transactions being serialized per store, which is browser behaviour. It was tested in Chromium only.

## Phase 4A.5.15 (2026-11-15): card payments in transit counted once
- **[Confirmed decision, owner]** An initiated card payment not yet fully settled counts exactly once against Safe to Spend: from the paying account (its sending leg, pending or posted), never again as card debt. It is a forecast-reservation rule only: no status, posted balance, id or link changes. 4A.5.14 independent settlement stays; incoming pending transfers to cash accounts stay unspendable.
- **[Root cause, verified]**
  - `pendingCreditTotal` adds a card's pending credits back to its debt (Phase 4A.5.4, for pending refunds).
  - Since 4A.5.14 the card leg of a pending payment was one of them, while checking's pending debit also counted it.
  - Future-dated pending payments were also excluded from the forecast (`isPendingCredit` in step 1).
- **[Fix]** `isCardPaymentInTransit` (engine/balances.ts): the pending card side of a recorded transfer whose sending leg exists.
  - It is excluded from card pending credits and from the forecast exclusion.
  - `Forecast.cardPaymentsInTransit` feeds a "Why this number?" line.
  - Same engine path for Safe to Spend, afford, warnings, forecast, explanations; web and mobile render the same lines.
- **[Verified]** 20 data tests (both settlement orders, every transition, partial/multiple/multi-card, overpayment, card in credit, savings source, refunds, scheduled payments, failed payments, edit, statement links and undo, archived, same day, past/future dates, shortfall/afford/explanation) including a 300-run randomized model (3,600 steps; Safe to Spend never moved when a leg posted). Plus 1 browser test and 1 mobile component test.
- **[Known limitations]**
  - A failed or reversed payment counts as on its way until the user deletes it or undoes its import.
  - The card leg dated before the card's opening date is history and doesn't offset (the usual opening-date rule).

## Phase 4A.5.17 (2026-11-15): pending opening-balance items and returned card payments (audit 4A.5.16 F1–F4)
- **[Confirmed decision, owner]** The opening balance is the bank's posted balance on the opening date, so it excludes pending items, whatever their date.
- **[Fixed] F2:**
  - What was wrong: `affectsBalance` ignored everything dated before the opening date. A pending $200 debit gave $1,000 instead of $800, and with a card payment E2 gave $700 instead of $500 and E1 $300 instead of $500.
  - Fix: `inOpeningBalance` treats a pre-opening item as history only if it posted by the opening date.
  - A pending item counts, and keeps counting after it posts. A `postedDate` is now recorded when a pre-opening item is marked posted by hand (today) or linked (row date).
  - The "Before account added" reason now says it was posted by then.
- **[Fixed] F1, returned card payments:**
  - A statement row of exactly the opposite amount, in an account the payment touched, within 0–30 days, is a 'return' candidate. It is never included by default.
  - Confirming it creates a transfer back (`returnOf`): this side is the posted row, the other side is pending.
  - The payment is no longer in transit. If the issuer never posted it, both card-side legs are pending and cancel (`isVoidedReturnLeg`).
  - A link and a return of the same payment may be in one statement; two of the same kind may not.
  - Undo and re-import are safe. `describeImportResult` adds "N returned card payment(s) recorded".
- **[Fixed] F3:** the "Why this number?" line for a payment in transit now says what to do if it is returned or rejected.
- **[Fixed] F4:** card payments say "Sent · awaiting posting by Visa". The Add form's card options say "awaiting posting by the card issuer"; bank transfers still say "awaiting deposit".
- **[Lesson]** My first randomized model assumed a returned payment that was already inside the card's opening balance wouldn't restore the debt. That was wrong: the issuer reverses it, so the card owes it again. The engine was right, and I fixed the model.
- **[Known limitations]**
  - A return typed in by hand as income (not imported) isn't detected.
  - A partial return (a different amount) isn't offered.
  - The review still shows the Type/Category pickers on a return row, although they are ignored for a return.
  - A pending item from before an account was added that later turns out to have been in the entered balance must be marked posted with a statement row dated before the opening date (or deleted).

## Phase 4A.5.18 (2026-11-15): returned-payment safeguards (manual entry, partial, older; opening correction)
- **[Data model, verified safe]** Partial returns use the existing transfer-back representation (`returnOf`); no new state.
  - Engine: while the issuer has posted neither side, the returned part leaves the in-transit amount and the card's recorded/pending totals (`returnedWhileUnposted`, `effectiveAmount`). Afterwards each return's card side is a pending debit.
  - The 4A.5.17 full-return behaviour is unchanged (same numbers).
- **[Fixed / added]**
  - Manual-entry detection (`returnOptionsForEntry`, web and mobile Add/Edit). An explicit decision is required: return, separate income, or close to decide later.
  - `recordPaymentReturn`, including correcting an existing income transaction (`replaceTxId`).
  - Partial and multiple returns, capped at the payment total (`paymentReturnStatus`).
  - Older-than-30-day returns: suggested with description evidence, and always selectable by the user.
  - Review rows confirmed as returns hide type/category and say what is recorded. The button reads "Record N returned payment(s)".
  - ~~Deleting a payment deletes its returns.~~ **Superseded (4A.7):** deleting a payment with returns is refused.
  - Opening correction `markPostedBeforeOpening`, with a button in the Edit form.
- **[Decisions, mine; documented]**
  - Partial amounts and older payments are suggested only with description evidence; otherwise the user picks them via "This is a returned card payment…".
  - "Decide later" means closing the form without saving.
- **[Lesson]** The first engine generalisation kept the returned share in the card's recorded balance (−$300 instead of −$500); Safe to Spend was right but the account figure misleading. `effectiveAmount` fixes it.
- **[Known limitations]**
  - ~~A return typed in as income through other paths (Clarity Capture, recurring confirmation) isn't checked.~~ **Superseded (4A.6/4A.7):** recurring confirmation already used the Add form's check; Capture now checks too.
  - Partial returns of transfer fees aren't modelled.
  - The opening correction is offered for non-transfer items only; a transfer leg uses the statement-link route.

## Phase 4A.7 (2026-11-15): transaction lifecycle integrity (audit 4A.6 H1, H2, H3, M1, M2)
- **[Confirmed policy, owner-specified in the phase brief]** A card payment and its returns stay linked. Unsafe actions are refused, never auto-resolved:
  - undoing the import that created a payment with recorded returns is refused (no partial undo, no return deleted to make it work);
  - deleting such a payment is refused (supersedes 4A.5.18's cascade delete);
  - editing it below the returned total, to another account or card, to a non-transfer, or after its first return date is refused;
  - Capture asks the same return question as the Add form, and saves confirmed returns through `recordPaymentReturn`.
- **[Verified implementation]**
  - `packages/data/src/commands.ts`: `paymentReturns`, `deleteProblem`, `deleteTransactions` (bulk; returns first), `returnEditProblem` (in `updateTransaction`, which now also keeps `returnOf` on an edited return), the dependent-return check in `importUndoProblem`, `CaptureItem` and `saveCaptured` (with a data-layer check for undecided captured income), and `recordPaymentReturn({ provenance })`.
  - `packages/capture`: `draftReturnOptions`, `chosenReturnOf`, `toCaptureItem`, the `possible_return`/`return_unavailable` issues, and the draft fields `returnChoice`/`askReturn` (never copied from interpreter output).
  - Web and mobile Capture show the decision. Web and mobile delete paths explain refusals: the web Edit form error, the list toast "Nothing was deleted: …", the mobile Edit form message, and the list alert "Can't delete this payment".
- **[Data model]** No schema change and no migration. Only optional draft fields (in memory, never stored) and an optional `provenance` input.
- **[Decisions, mine; documented]**
  - Resolving a dependency means deleting the return, or undoing the import that recorded it.
  - Undoing an import that only linked (posted) a payment stays allowed.
  - A card payment captured in the same entry doesn't trigger the check on a deposit.
  - A captured return is named after the merchant the user wrote, or "Returned payment".
- **[Lesson]** Sample-data (demo) mode turns Capture approval off, so browser tests of Capture saving must use a fresh workspace.
- **[Lesson]** A guard in one entry path (the Add form) doesn't protect the books: every entry, edit, delete and undo command needs the same rule at the data layer.
- **[Known limitations]**
  - If the user deletes an imported return and then its payment (both explicit), re-importing the return's statement offers the row as ordinary income (no payment left to match). The file is flagged as already imported, but the row isn't.
  - Partial returns of transfer fees aren't modelled.
  - Not verified on simulators, devices, Safari or with a screen reader.

## Phase 4A.8 (2026-11-15): same-statement card returns and import integrity (audit 4A.7.1 N1–N4)
- **[Confirmed policy, from the phase brief]**
  - A payment row and its return row in one statement are paired only as a user-confirmed proposal. The return row stays unselected until decided; rejecting it imports the money as new.
  - `commitImport` re-derives and re-validates the pairing and is atomic.
  - Fees never reduce a payment below its returned total, checked in both the matching layer and the data command.
  - Capture hides Category once a return is chosen.
- **[Verified implementation]**
  - **Import package:**
    - `packages/import/src/statementReturns.ts`: `statementReturnOptions`.
    - `categorize.ts`: `cardPaymentEvidence`.
    - The pipeline adds `statementReturnOf` and `suggestedOtherAccountId` to candidates.
    - `matching.ts`: `RETURN_RE` (now exported), `returnedBlocksFee`, and the candidate field `feeBlockedByReturnsCents`.
  - **Data (`commands.ts`):**
    - `ImportDecision.pairing`, plus the `commitImport` pairing pass (after all rows), the fee check, and the final "returns ≤ payment" check.
    - `rowChoiceDecision`, `STATEMENT_RETURN_CHOICE` / `isStatementReturnChoice`, and `statementReturnRowText`.
    - `isLinkChoice` ignores `row:N` choices.
  - **Web and mobile review:**
    - pairing options ("row:N" choices) and the "payment row must be a card transfer" check;
    - the suggested card prefilled, with rows still unselected.
- **[Data model]** No schema change and no migration: only optional fields on review candidates and decisions, which are never stored.
- **[Decisions, mine; documented]**
  - A payment row that only says "payment" (no card evidence) is still offered as a weaker proposal, because the return wording is strong evidence.
  - A payment row that could also be an existing transaction is still offered. If the user links it instead, the pairing is refused and the return must be recorded against the existing payment.
  - Partial returns of up to the payment's amount are offered.
- **[Lesson]**
  - Excluding payment rows with any existing match candidate silently disabled pairing whenever a pending outgoing item existed. The randomized model caught it (0 pairings), and the rule was refined.
  - A new same-statement return initially double-counted earlier returns from the same import. The several-returns test caught it.
- **[New finding, fixed in 4A.9]** The import review pre-ticked a suggested scheduled-item link (`occurrenceMatch`) by amount and date even when the row is a card payment and the item is a bill: in the sample data, "PAYMENT TO STORE CARD −$100" was matched to the Electricity bill, overstating Safe to Spend by $91.40. This existed before 4A.8 (the row was then an expense, with the same pre-ticked link). Recommended next.
- **[Known limitations]**
  - Same-statement pairing covers non-card statements. On a card statement, a payment row and its reversal row aren't paired: that remains the existing matching against payments already in Clarity.
  - Re-importing only the return's statement after the user deleted both the payment and the return (the two in separate files) still offers the row as new money. Pairing needs both rows in one review, and no row-level deletion history is kept (deliberately not added: it would need a stored schema change).

## Phase 4A.9 (2026-11-15): scheduled-item matching integrity
- **[Root cause, verified]** `suggestOccurrenceMatch` accepted any unpaid occurrence in the same account and direction within ±7 days whose amount fit (25% for estimates). The description only ranked candidates. The import review (web and mobile) and the Add form (web and mobile) ticked the link by default. A link marks the occurrence confirmed and drops it from the forecast: sample-data Electricity ($91.40 estimate) linked to "PAYMENT TO STORE CARD −$100" gave Safe to Spend $2,268.57 instead of $2,177.17.
- **[Confirmed policy, from the phase brief]**
  - Amount and date alone never link: weak or ambiguous suggestions are shown unticked; the user can reject any suggestion.
  - The import commit validates every link against current data.
  - No forced selection.
- **[Verified implementation]**
  - **Engine (`packages/engine/src/matching.ts`):** `occurrenceEligible` (adds kind fit), `occurrenceEvidence` (name or history), `suggestOccurrenceLink` (strong / ambiguous); `suggestOccurrenceMatch` kept as a wrapper.
  - **Import:** the pipeline passes the row's likely kind and card. `occurrenceMatch` gains `strong`, `evidence`, `ambiguous` and `date`.
  - **Data:** the `commitImport` link checks and `occurrenceRefProblem` (in `addTransaction` / `updateTransaction`).
  - **UI:** the review (web and mobile) and the Add form (web and mobile) tick only strong suggestions and explain weak ones.
- **[Data model]** No schema change and no migration. The new candidate fields are optional (reviews built before 4A.9 lack them and so default to unticked).
- **[Decisions, mine; documented]**
  - Evidence means: all distinctive name words appear in the description; or token similarity ≥ 0.5; or the same payee was linked to the item before.
  - A link chosen in the Add form or by Mark paid may have a different amount or date (it records what was paid).
  - A data-command caller sending `linkOccurrence: true` for a row with no suggestion is ignored, as before.
- **[Lesson]** The engine only generates occurrences from the day an item was added (`trackFrom`): tests needing past occurrences must create the item earlier.
- **[Known limitations]**
  - ~~"Mark paid" on an occurrence already paid by an unlinked transaction creates a second transaction.~~ **Fixed in 4A.10.**
  - Evidence is word-based: a payee whose statement name shares no word with the item's name ("OAKWOOD MGMT" for "Rent") is strong only after the user links it once (history).

## Phase 4A.10 (2026-11-15): link existing transactions to scheduled items
- **[Defect, verified]** Mark paid always added a new transaction. With a $300 rent already imported unlinked (checking $1,000, Rent $300 Sep 15 and Oct 15), checking went to $400 (truth $700), spending to $600 (truth $300), and Safe to Spend stayed $100 (truth $400).
- **[Confirmed policy, from the phase brief]**
  - The user explicitly picks an existing transaction or "No, record a new payment"; nothing is preselected.
  - Linking adds no transaction and changes no amount, status or statement identity.
  - One transaction ↔ one occurrence.
  - The 4A.9 matching rules are unchanged.
- **[Verified implementation]**
  - **Engine:** `occurrenceLinkProblem` and `LINK_WINDOW_DAYS` (31).
  - **Data:**
    - `findOccurrence`, `linkCandidatesForOccurrence` (structural fit plus an amount fit or evidence), `linkCandidateLabel`;
    - `linkTransactionToOccurrence` (with `replace`) and `unlinkTransactionFromOccurrence`;
    - `occurrenceRefProblem` now also checks type and direction;
    - `updateTransaction` refuses an edit that no longer fits a kept link (unlink first).
  - **UI:** web `AddTransaction` and mobile `app/add.tsx`:
    - the Mark paid choice, with the form hidden while linking and a "Link transaction" button;
    - "Records the scheduled payment … · Unlink" in the Edit form.
- **[Decisions, mine; documented]**
  - The link window is 31 days around the due date.
  - The candidate list needs an amount fit or name/history evidence, so a month of unrelated purchases isn't offered (found in the first browser run: Shell, groceries…). The link command accepts any amount, because the link is the user's explicit choice.
  - Amount and date edits keep a link.
  - Reassigning a link is explicit (`replace`), or Unlink and link again.
- **[Data model]** No schema change and no migration: the existing `occurrenceRef` field.
- **[Known limitations]**
  - There is no "link to a scheduled item" action starting from a transaction: linking starts from the scheduled item (Mark paid). The Edit form only unlinks.
  - ~~A payment more than 31 days from its due date can't be linked.~~ **Fixed in 4A.11** for overdue occurrences (up to 62 days after, on request).

## Phase 4A.11 (2026-11-15): overdue payment linking and orphaned-link recovery (audit of 4A.10, D1 and D2)
- **[Confirmed policy, from the phase brief]**
  - The 31-day list stays the default. For an overdue occurrence only, a deliberate "Show older transactions" lists payments up to 62 days after the due date, with days shown and nothing selected.
  - When no transaction is selected, the dialog explains Skip vs a new payment; nothing is automatic.
  - The Edit form always offers Unlink and explains a missing or changed item. Links are never moved silently.
- **[Verified implementation]**
  - **Engine:** `OVERDUE_LINK_WINDOW_DAYS`, and the `older` option of `occurrenceLinkProblem` (overdue occurrences only, re-checked on the current data).
  - **Data:**
    - `linkCandidatesForOccurrence(…, { older })`, with candidates gaining a `daysAfterDue` field;
    - `linkCandidateLabel(…, { showDays })`;
    - `linkTransactionToOccurrence(…, { older })`;
    - `linkedOccurrenceState` (ok / item_missing / occurrence_missing / invalid).
  - **UI:** web `AddTransaction`, mobile `app/add.tsx`.
- **[Data model]** No schema change and no migration.
- **[Decisions, mine; documented]**
  - The early side (before the due date) keeps the 31-day limit.
  - "invalid" checks type, account and direction only; a kept link's date may have been edited on purpose.
  - The Skip explanation points to Planning rather than adding a Skip button to the dialog (not requested).
- **[Lesson]** In demo (sample-data) mode the idle lock is off, so browser tests can move the clock forward (plus a focus event) to make sample bills overdue.
- **[Known limitations]**
  - An overdue occurrence is shown only up to 62 days back, so a payment for an older bill can't be linked. Its occurrence no longer counts either.
  - An "invalid" link (the bill moved to another account) is reported but still counts as paid until the user unlinks it.


## Phase 4A final check (2026-11-15, read-only): stale and legacy links
- **[Verified by probe]** No path through the apps makes Safe to Spend too high:
  - moving a bill to another account, or changing a transfer's destination: no effect;
  - changing a schedule: the forecast is too cautious (flagged in the Edit form);
  - changing an item's type would overstate it, but neither app lets an existing item's type change.
- **[Open, low]** After a bill moves to another account, the Edit form flags a correct link as "no longer fits… Unlink it" and refuses other edits. Unlinking lowers Safe to Spend by the bill amount and can't be undone by re-linking.
- **[Open, low]** Data written before 4A.9 can hold two transactions linked to one due date (two rows of one statement). Balances are unaffected and the forecast counts it once; variable-bill estimates are skewed slightly. Editing either transaction is refused until one is unlinked (the message says so). No repair is needed.
- **[Decision]** Phase 4A financial engine declared complete at f7bcb82.

## Phase 4B audit (2026-11-15, read-only): product experience priorities
- **[Open]** In priority order:
  1. wording and clutter fixes (done in 4B.1);
  2. Home hierarchy and repeated figures (owner to decide whether Safe to Spend becomes the headline);
  3. a "Paid this month" section in Planning;
  4. a catch-up review for overdue and unrecorded items;
  5. a mobile device test before any mobile redesign.
- **[Keep]**
  - onboarding flow;
  - Capture's review-before-approval model and field-source labels;
  - the Add dialog;
  - "Why this number?";
  - exact terms;
  - the restrained visual style.

## Phase 4B.1 (2026-11-15): small product experience improvements
- **[Verified implementation]** Web and mobile:
  1. The Safe to Spend "after the low point" sentence agrees in number: "Rent ($1,200.00) comes … so it doesn't lower Safe to Spend". Wording only (`packages/engine/src/plan.ts`).
  2. The web "Next after …" caption has an 8px gap below the explanation (`.sts-note`). Mobile already had one.
  3. Web Home no longer has its own header Add Transaction button. Entry stays in the sidebar (desktop), the tab bar "+" (narrow windows), the `N` shortcut and the empty-state button. Mobile Home had none (tab bar "+").
  4. Capture says "No account was mentioned in N drafts, so X is used for them." once per batch when 2 or more drafts use the same default account (`batchAccountNote`, `draftCardIssues` in `packages/capture`). A single draft keeps its own note. Review issues, readiness, approval and field-source labels are unchanged.
  5. The first onboarding question shows `BALANCE_ENTRY_SHORT` ("The posted balance your bank shows right now.") with a "More about this balance" disclosure (web: `aria-expanded`/`aria-controls`; mobile: `accessibilityState.expanded`). It reveals the unchanged `BALANCE_ENTRY_HINT`. Account dialogs and Update balance still show the full hint.
- **[Data model]** No change. No calculation changed.
- **[Tests changed on purpose]**
  - `phase3c.spec.ts` now uses the sidebar button (the Home header button is gone).
  - `phase4a56.spec.ts` opens the disclosure before checking the hint text.

## Phase 4B.2 (2026-11-15): Home hierarchy and clarity
- **[Superseded by V2, 2026-11-16]** The order below was replaced: Safe to Spend is now the headline (see "Visual V2").
- **[Decision, user]** Home's order of importance:
  1. Current recorded balance (How much do I have?);
  2. Safe to Spend (How much can I safely spend?), prominent and never below the forecast;
  3. Projected month-end balance (Where am I heading?), as a supporting figure.
- **[Verified implementation]** Web and mobile, from the shared view model:
  - **Web:**
    - A hero card shows the recorded balance (`available-cash`).
    - Safe to Spend sits beside it.
    - A forecast card holds month-end, any non-repeated low point and the chart.
    - Grid areas put Safe to Spend right after the balance on one column (≤1080px).
    - The separate "Key balances" row is gone.
  - **Mobile:** recorded-balance card (`recorded-balance`), then Safe to Spend, then a Projected month-end card with the supporting figures and the chart. The "Key balances" card and the duplicate "Lowest … on …" chart caption are gone.
  - **`buildHomeView().show`** (`packages/data/src/homeView.ts`): a figure is hidden only when it is the very same amount on the very same date as one already shown.
    - `stsLow` is hidden when it equals today's balance, or equals Safe to Spend itself (no reserve).
    - `monthLow` is hidden when it is Safe to Spend's low, or today's balance.
    - `lowBeforeIncome` is hidden when it is either of those points, or there is none. Mobile still shows "—, No income with a known amount is scheduled", because mobile Home has no Next income card.
    - `endOfDay` is hidden when `quietToday`, or when it equals today's low already shown.
  - **Distinct labels** (`LOWEST_THROUGH`, `LOWEST_MONTH_SUB` in terms.ts):
    - Safe to Spend's card: "Lowest through Dec 31 · Dec 1  $2,627.17".
    - The forecast card: "Lowest balance this month · Nov 18 · through Nov 30  $2,779.83".
  - **Safe to Spend card** keeps the amount (or Short by), caption, its low, "Next after …", the not-counted income note, Can I afford this? and Why this number?. The breakdown and the "after the low point" sentence moved into Why this number? (`view.stsExplanation`: the engine's explanation, with that sentence added to the summary; lines and assumptions unchanged).
- **[Verified]** No calculation changed. Every Home amount in the cross-platform fixture is unchanged; the fixture now also records which figures are hidden and why.
- **[Kept]** The user-approved blue glow, now on the two headline cards (balance and Safe to Spend). No new gradients.
- **[Lesson]** Full-page Playwright screenshots can show the forecast chart empty (the viewport is resized during capture); viewport screenshots show it. Not an app defect.
- **[Lesson]** Keyboard shortcuts are ignored while a dialog is still closing (`anyOpen`), so a test that presses a shortcut right after Escape must wait or click instead.

## Phase 4B.3 (2026-11-15): Paid history in Planning
- **[Verified implementation]**
  - **Shared:** `paidThisMonth(data, today)` (`packages/data/src/paidHistory.ts`). It returns the occurrences the engine already treats as paid ("confirmed", with `matchedTxId`) whose transaction is dated in today's month, oldest first. No new record and no new calculation.
  - **Fields shown:** item name; paid or received date (the transaction's date); due date when different; signed amount in the account's currency; account (→ other account for a transfer); status.
  - **Status wording:**
    - "Posted" or "Pending" from the transaction;
    - for transfers, the existing `transferSettlement` wording (e.g. "Sent · awaiting posting by Visa Card").
  - **Web:** Planning's right column, above "Balance on a date"; after the schedule on one column. A heading-with-button disclosure, collapsed by default, showing a count. Each row is a button that opens the normal Edit form (`openAdd({ editId })`).
  - **Mobile:** a card after the schedule, with an expandable header (`accessibilityState.expanded`). Rows open `/add` with `editId`.
  - **Terms:** `PAID_TITLE`, `PAID_HINT`, `PAID_EMPTY`, `PAID_DUE`.
- **[Rules]** Every item is listed with its outcome:
  - Each occurrence is shown once. A transfer is shown by its sending side; both legs carry the link.
  - A legacy duplicate link shows once, with the engine's chosen transaction.
  - The month is that of the transaction's date: an overdue bill paid this month is listed; a bill due this month but paid last month is not.
  - A skipped occurrence is never listed, even with a link left in the data.
  - Deleted or unlinked transactions, and an undone import, drop out.
  - **[Limitation]** An occurrence the schedule no longer has (item deleted or paused, schedule changed) isn't listed. Its transaction's Edit form explains the link (4A.11).
- **[Data model]** No change. Viewing the history changes no data and no figure (tested).

## Phase 4B.4 (2026-11-15): overdue-item catch-up
- **[Verified implementation]** Web and mobile.
  - **Shared helpers** (`packages/data/src/homeView.ts`):
    - `catchUp(dashboard)`: the engine's own Upcoming items with status "overdue" (bills not recorded as paid; income not recorded), grouped by scheduled item, oldest first, with counts;
    - `currentUpcoming(dashboard)`: Upcoming without them;
    - `warningsBesideCatchUp(warnings)`: the warning list without the per-item `overdue:` warnings, which the review lists itself.
  - **Home:** one "Past due" line at the top of Upcoming. It reads "Electricity, due Wed, Nov 18, needs a decision", or "16 items since Nov 18 need a decision", with a Review action (web: `/planning#catch-up`; mobile: the Planning tab). Upcoming lists only what is still ahead, and Needs attention no longer repeats each past-due item.
  - **Planning:** a "Catch up · N past due" card at the top. It shows a short explanation, then groups per item. Each row shows the due date, amount (≈ for estimates), the existing status label ("Overdue" / "Not recorded", neutral badge style there) and "Charged to a card" where relevant. Actions:
    - the existing Mark paid / Record flow, which offers to link an existing payment, including "Show older transactions";
    - the existing Skip, with Undo.
  - After the last item is resolved in Planning, the card says "All caught up. Nothing is past due."; it isn't shown when nothing was past due.
- **[Rules kept]**
  - Nothing is marked paid or skipped automatically, and an unlinked matching payment is not assumed to be the bill.
  - Each occurrence is resolved on its own; the next one is untouched (tested).
  - Pending stays pending; transfers and card payments keep their treatment.
  - The 62-day overdue window is unchanged: older items age out as before.
- **[Data model]** No change. Reviewing changes no data and no figure (tested).
- **[Kept on purpose]** Planning's schedule still lists past-due items under today, because they explain today's projected balance.
- **[Lesson]** Mobile component tests with a mocked `useData` don't re-render on data changes; mount the screen again after an action.

## Phase 4B.5 (2026-11-15): native mobile usability verification (incomplete: no simulator or device)
- **[Environment]** The dev container has none of the following:
  - Xcode / iOS Simulator;
  - Android SDK, emulator or `adb`;
  - `/dev/kvm`;
  - a connected computer or physical device.
  Native iOS/Android testing, VoiceOver/TalkBack and native keyboard behaviour were **not** performed.
- **[What was possible]** The real mobile app rendered through React Native for Web (`expo export -p web` into the scratchpad; `react-native-web` was already installed), driven in Chromium at 360×640, 375×667, 390×844 and 393×851. That's a layout approximation, not native.
  - **Limitations of this rendering:**
    - `expo-sqlite`'s `withExclusiveTransactionAsync` isn't supported on web, so a real workspace (onboarding beyond the passphrase) can't be created there; sample data works.
    - RN-web 0.21 doesn't map `accessibilityState` (expanded, checked) to `aria-*` or apply `hitSlop`.
- **[Fixed]**
  1. `Segmented` (mobile) gave each option an equal quarter, so "This month" showed as "This mo…" on Transactions at 360pt. Options are now at least as wide as their label (`flexGrow 1, flexShrink 0, flexBasis auto`).
  2. Add/Mark paid: "Notes or pending" opened fields below the visible area, under the fixed keypad. Opening it now scrolls the form to its end.
  Both have regression tests in `apps/mobile/test/phase4b5.test.tsx`, mutation-checked.
- **[Open, unverified on device]**
  - At 360×640 the fixed keypad takes about 45% of the Add screen, so the account, date and notes need scrolling in a small area. Needs a design decision; not a quick fix.
  - The draft-remove icon's touch area is about 38pt (18pt + hitSlop 10), below the 44pt/48dp guidance.
  - "Restore backup" wraps to two lines on the Welcome screen at 375–390pt (web rendering).
  - The demo banner overlaps list content above the tab bar (sample data only).
  - A toast raised on one screen stays over the next.
- **[Manual tests]** `docs/device-test-script.md` §2b (M13–M25).
- **[Decision, mine]** Not tagged `phase4b5-complete`: the phase's objective (native verification) can't be met in this environment.

## Phase 5A (2026-11-15): daily balance ledger
- **[Decision, owner]** Direction: Balance Forecast first, then simulation (5B), debt data (5C), payoff calculator (5D), plan to schedule (5E). Only 5A is authorised so far.
  - Loans will count in Safe to Spend only through scheduled instalments; card rule unchanged.
  - The forecast stays interest-free (option b); the Debt Planner will calculate interest separately.
  - Minimum payments are user-entered only. Keep required minimum, planned payment and existing scheduled payment distinct; never double count.
- **[Decision, owner]** No separate cash-flow engine. Simulations stay in memory and are never saved automatically.
- **[Verified]** The ledger is a read-only view of `buildForecast` (`ForecastEvent.applied`, `ForecastDay.accountStartCents/accountEndCents`; `packages/engine/src/ledger.ts`). Invariant tests tie it to the forecast every day for every account.
- **[Verified]** Cutoff for today's starting balance: see docs/calculation-rules.md "Daily ledger". `Account.balanceConfirmation` (optional) stores the figure entered with Update balance; it is never used in calculations.
- **[Verified]** All spendable cash ≠ sum of accounts when savings can't cover a payment (the covered part is counted against the total only). This is intended and documented.
- **[Assumption]** One-account views list items in the forecast's application order; the combined view sorts money out largest first. The end of the day is the same; intermediate running figures can differ.
- **[Open]** Pre-5A exact-match confirmations have no stored time, so their trail starts from the posted balance as now recorded, with a note.
- **[Lesson]** Listing today in the schedule changed the first row; tests should target a day by its content, not by position.

## Phase 5A.1 (2026-11-15): daily ledger display corrections
- **[Verified]** Account views show the account's OWN balance: forecast working balance − (covered − repaid) for that account (`ForecastEvent.coverAccountId/repaidAccountId`). Only non-spendable accounts are ever adjusted; combined view, Safe to Spend and all financial outputs are identical to before (differential test on 67 workspaces).
- **[Decision, owner]** Never move an unallocated shortfall into a spendable account; say Clarity hasn't chosen which account covers it.
- **[Verified]** Older confirmations are labelled reconstructed / as recorded now. Changes after a stored confirmation are named only via each transaction's own `updatedAt`; amounts per change and deleted transactions can't be known (no version history; tombstones live only in encrypted storage).
- **[Lesson]** A JSON comparison of engine outputs must ignore read-only ledger fields that appear inside events (applied, account snapshots, cover/repaid attribution).
- **[Open]** Device, Safari and screen-reader QA for 5A/5A.1: `docs/device-test-script.md` §2c, NOT RUN. Phase 4B.5 remains incomplete and untagged.

## Phase 5A.2 (2026-11-15): shortfall wording and QA preparation
- **[Decision, owner]** Keep the conservative negative projection in a non-spendable account's own view. The wording must separate: the projection (whole payment taken from the account), the unallocated shortfall (counted against spendable accounts, no account chosen) and the bank's actual response (unknown).
- **[Lesson]** For notes on covered payments, use `ForecastEvent.applied` for what the account pays: card payments from savings have rewritten legs, so the scheduled legs give wrong amounts.
- **[Lesson]** Sample data follows the device's date, so manual QA steps must not quote fixed dates or figures from test runs (they used Nov 13, 2026).

## Release: Phase 5A to production (2026-11-16)
- **[Verified]** Production (`clarity-budget-vzhu.onrender.com`, branch `phase-1`) went from `316a147` to `d1c3cd5`. It was a fast-forward push (`316a147..d1c3cd5`), with no tags pushed and none moved. The live page reported build `d1c3cd5` about 80 s after the push (02:07:57 UTC). Release contents: `f11ee21`, `1ea3d1a`, `98d1e9b`, `d1c3cd5` (Phase 5A only; Phase 4B.5's code was already live in `316a147`).
- **[Decision, owner]** Deploy first, then test on real devices with Xcode. The owner confirmed the Render dashboard settings; I couldn't access the dashboard or the deploy logs.
- **[Verified]** Pre-release, in a browser on this machine (fictional data, isolated profiles, both builds served at one address):
  - a `316a147` workspace upgraded in place to `d1c3cd5` with identical Safe to Spend, balances and transactions;
  - a `316a147` backup restored in `d1c3cd5`, by passphrase and by recovery key;
  - wrong-passphrase and tampered backups were refused;
  - rollback works: a `d1c3cd5` backup restores in `316a147` with identical figures.
- **[Verified]** After the release, on the live site (fresh empty contexts, fictional data):
  - sample data at Nov 13: Safe to Spend $2,427.17, Nov 18 Day details $2,779.83, Savings shortfall −$800.00 with its badge;
  - Catch up and Paid this month work;
  - onboarding works, and lock/unlock works (a wrong passphrase is refused);
  - a `316a147` backup restores to Safe to Spend $1,165.00;
  - no console errors or failed requests.
- **[Lesson]** In automation, a tab already open on the old build kept running it through reloads; a closed and reopened browser got the new build. The update mechanism is unchanged from earlier releases, so users may need Settings → Check for updates, or to close and reopen the app.
- **[Lesson]** The order of accounts and scheduled items can differ after data is reloaded from storage (records are read back in storage order). This is pre-existing and not a data change.
- **[Open]** Real iPhone, Android, Safari, VoiceOver and TalkBack QA for Phase 5A (§2c) and Phase 4B.5 (§2b) is NOT RUN. Phase 4B.5 is still untagged.
- **[Open]** Not confirmed: whether the `clarity-budget-test` Render service exists (it would also deploy from `phase-1`).

## Phase 5A.3 (2026-11-16): production QA fixes F1–F3
- **[Verified]** F1: the Transactions keyboard row takes real focus with a focus-colour ring (≥ 3:1, tested light and dark). `aria-selected` was removed from plain table rows; the row checkbox conveys selection.
- **[Verified]** F2: with one account, Planning shows that account's view (no chooser), so the confirmed-balance trail is reachable. QA step P5 is fixed.
- **[Decision/Verified]** F3: same-time records are never ordered by time. A placement is used only when exactly one combination makes the stored figure add up and nothing was edited after the confirmation; otherwise the trail says "can't tell".
- **[Lesson]** The data test helper (`Book`) moves its clock only when an id is created, so a confirmation with no new record shares its time with the next record. Tests that need distinct times must advance it (`b.ctx().newId(...)`).
- **[Lesson]** Browser QA with a frozen clock gives every record the same time; real-clock checks are needed for anything that is decided by time.

## Release: Phase 5A.3 to production (2026-11-16)
- **[Verified]** Production went from `d1c3cd5` to `a0f115a` by a fast-forward push (`d1c3cd5..a0f115a`). No tags were pushed and none moved. The live page reported build `a0f115a` about 80 s after the push (03:09:03 UTC). Commits released: `8d2423c` (docs), `3db4824` (F1–F3 fixes), `a0f115a` (F3 tests only).
- **[Verified]** The F3 tests detect the change: 7 of 8 fail against the `d1c3cd5` engine. Boundary mutants at limits of 11 and 13 are each caught. A scratchpad comparison over 40 workspaces with 245 same-moment records showed identical Safe to Spend, dashboard, ledgers and trail figures; only the trail wording changed.
- **[Verified]** After the release, on the live site (fresh browsers, fictional data):
  - sample figures: Safe to Spend $2,427.17, Nov 18 Day details $2,779.83, Savings shortfall −$800.00 with its badge;
  - Catch up and Paid this month work;
  - F1: ↓ focuses the table row, which shows a ring in the focus colour;
  - F2: one-account view, no chooser, the trail starts at the confirmed balance;
  - login and lock work;
  - backups made on `316a147`, `d1c3cd5` and `a0f115a` restore with identical figures;
  - no console errors or failed requests.
- **[Lesson]** A comparison only tests a code path its inputs actually reach. The first 67-workspace comparison held no same-moment records, so it said nothing about F3. Check what the inputs actually cover before citing a comparison as evidence.
- **[Open]** Real Safari (S1–S3, D3, plus F1 and F2), VoiceOver/TalkBack (including the focused Transactions row) and native device QA (P1–P8, A1–A4, M13–M25) are NOT RUN. Native iOS testing is postponed: the owner's 2019 MacBook Air can't run Xcode 26.4+ (needed for Expo SDK 58), and no Apple Developer membership or EAS setup for now.

## Phase 5B.1 (2026-11-16): simulation core (no UI)
- **[Decision, owner]** A what-if edit runs the same command as recording it (`addTransaction`, `setOccurrenceException`) on a temporary copy (`applyOps`). The unchanged engine calculates both versions. Owner choices:
  - all-or-nothing validation;
  - dates from today through the Planning window;
  - today's changes are posted unless marked pending;
  - warnings from what-if records are shown and flagged;
  - full-balance card bills follow web Planning (Change amount allowed);
  - no lint change.
  - **Excluded:** saved scenarios, refunds, loans, restoring skips, early payment.
- **[Verified]** No saving: the input is unchanged (frozen and compared); the store's records, revision, undo and backup are unchanged after 50 simulations; no `sim_` id is ever stored. A simulation equals applying the same commands through a real store, and a purchase gives the same Safe to Spend as "Can I afford this?".
- **[Verified]** Mobile Planning offers only Mark paid and Skip (no Move date or Change amount); web Planning offers all four, and its Move date dialog has no minimum date.
- **[Superseded by 5B.1a]** Engine cost grew with (unposted card payments × transactions): about 13 s for one evaluation at 20,000 transactions with 2,000 unposted card payments, versus about 0.2 s with 20.
- **[Lesson]** A mutation test can survive when test data is too small (an empty list) or a change cancels itself out (reversing an even number of times). Use data that would show the change.

## Phase 5B.1a (2026-11-16): card-payment lookup index (performance only)
- **[Decision, owner]** Per-call index of transfer groups and returns (`buildTransferIndex` in `balances.ts`), passed through the balance helpers, `balanceTrail` and `buildForecast`. No WeakMap or persistent cache (a cache could outlive an in-place change to the array). Callers without an index keep the scan, through the same lookup (`legsOf`): one copy of the matching rule.
- **[Verified]** No result changed: 380,498 whole-engine comparisons against ef62618 and the frozen-reference test (`transfer-index.test.ts`), with and without an index. One evaluation at 20,000 transactions and 2,000 unposted card payments: about 12 s → 0.09 s. Numbers in implementation-report §7al.
- **[Rule for future code]** Any new lookup of a payment's legs or returns goes through `legsOf` with the caller's index, never a fresh scan of all transactions per item. `transfer-index.test.ts` and the scaling check in `simulation-perf.test.ts` guard this.
- **[Lesson]** An index built eagerly on every pass cost about 28 ms per evaluation even with no card payments. Build it at the first lookup, and benchmark the zero case too.
- **[Open]** The web e2e "F1 (dark)" focus-ring test is flaky (contrast 1.2047), also before this change; queued separately. Not phone-measured.

## Phase 5B.2 (2026-11-16): What-if simulation UI
- **[Decision, owner]** D1 Afford → What-if link (in memory); D2 all six edit types on web and mobile (mobile What-if offers Move and Change amount although mobile Planning doesn't); D3 posted/pending only for today, default posted, later = planned; D4 read-only `Outcome.input`/`Outcome.forecast` for Day details; D5 no "make this real"; D6 formatted dates in validation messages, "Involves a what-if change". No saved scenarios.
- **[Verified]** Every figure on the What-if screens is a field of `simulate()`; the UI shows a "Change" only where the engine gives one. A result is shown only while it matches the current data, date and changes. On a real web workspace the encrypted records and revision are byte-identical after a what-if session.
- **[Rule]** Hypothetical records carry the label "What-if: <name>" in the temporary copy, so the engine's own texts name them. Any new What-if figure must come from the API; present.ts only selects and formats.
- **[Lesson]** Locking opens the device-trust database (`clarity-device`); a storage snapshot taken across a lock must compare the workspace records, not the list of databases.
- **[Lesson]** Adding the What-if button to Planning's header made 320–390px pages scroll sideways (caught by the existing phone-width specs, fixed by letting the row wrap). Run the phone-width specs after any header change.
- **[Open]** Device, Safari and screen-reader checks for What-if are NOT RUN (device-test-script §2d). Phone calculation time is unmeasured.

## Phase 5B.2 review corrections (2026-11-16)
- **[Verified]** F1–F8 from the adversarial review fixed (implementation-report §7an). The What-if Lowest point is Safe to Spend's low (through its horizon); explain it only with Safe to Spend's explanation, never the month-end low.
- **[Lesson]** A figure and its "Why" must come from the same engine object; test the explanation's own line against the row, including a low after month-end.
- **[Lesson]** Update a list in state the moment the user acts; deferring the update until a calculation finishes lets a quick second action start from a stale list.
- **[Open]** F8 (iOS swipe, Android back) and card display on phones are NOT RUN (device-test-script W13–W15).

## Visual V1 (2026-11-16): tokens and type foundation
- **[Decision, owner]** Type scale 12/13/15/17/22/34 px, 44 px for the hero figure only; weights 400/500/600; radius roles control 6, card 10, dialog 14, badge full; three distinct text greys; no gradients or glows on content; no em dashes in copy. Engine explanation wording with em dashes is deferred (owner).
- **[Rule]** New styles use `--fs-*` and `--radius-control/card/dialog/badge` (web) or `fontSize`/`radius.control|card|dialog` (mobile), never literal sizes or radii. Buttons are rounded rectangles; only small status badges are fully rounded.
- **[Lesson]** A 1 px larger text size can re-wrap tight headers: compare page heights before and after and check 320/390 px. A frozen test clock stops the Home figures animating in on a second visit, so capture Home on the first visit.
- **[Correction]** The audit's Settings "copy error" was a misread screenshot; the text uses a colon.

## Visual V2 (2026-11-16): Home hierarchy
- **[Decision, owner]** Home's order (supersedes Phase 4B.2): 1. Safe to Spend (headline, 44 px); 2. current recorded balance (supporting, 22 px); 3. projected month-end (22 px); 4. the low point through the Safe to Spend horizon (on Safe to Spend's card); 5. Upcoming and the rest. Same on web and mobile.
- **[Verified implementation]** Web: Safe to Spend card left, recorded balance and next income on the right (top and bottom aligned with it), the forecast card beside Upcoming (moved up into the overview), then Needs attention and Recent transactions in an auto-fitting row. Two columns from 768 px (tablets keep two columns; equal widths below 1080 px), one column below. Mobile: Safe to Spend card first (hero), then the recorded balance (title1), then month-end.
- **[Decision, owner]** No repeated dates: "Your balance is lowest on <date>." was removed from Safe to Spend's caption; the date appears once, on the "Lowest through <horizon> · <date>" row. Engine texts (caption, next-after note) are unchanged.
- **[Lesson]** Full-page screenshots resize the page and restart entrance animations (figures and the chart look empty); capture with a tall viewport instead.

## Visual V3 (2026-11-16): Planning readability
- **[Decision, owner]** Planning reads as a ledger: each day's date is the control that opens Day details (no separate "Day details" link per day); the end-of-day balance is the day's main figure; item amounts are quieter. Web and mobile.
- **[Verified implementation]** Each day shows "Start <amount>" and, only where Day details shows one (entries, lowest below both start and end, not a card), "Lowest <amount>"; cards show "Owed at start". Figures are the ledger's own `startCents`/`lowCents`/`endCents`; no new figure. An item's basis (Scheduled/Expected, Estimated, Planned, Skipped, Amount unknown, Not recorded…) is quiet text under its name; a row with no schedule behind it (e.g. an overdrawn balance) shows no status, as before.
- **[Verified implementation]** Web phones (≤560 px): no direction icon, so name, amount and ··· stay on one row; the menu opens under its own button. Header: Planned expense + Add bill side by side (stacked below 380 px). What if… is a small secondary button on the forecast card (web and mobile), no longer in the page header.
- **[Known trade-off]** On tablet and desktop each day is taller than before (the start line and the status line), so the schedule is longer to scroll; on phones about the same height, since ··· no longer takes its own line.
- **[Lesson]** Measure popup positions after their entrance animation finishes (`el.getAnimations()`), or the test is flaky.

## Visual V4 (2026-11-16): What-if layout
- **[Verified]** Read-only check before V4: V3 did not change which rows Planning lists; recorded transactions were never Planning rows. They stay traceable: an account's today Day details lists every recorded transaction since its opening or confirmed balance ("Recorded", balance after; e2e `phase5a.spec.ts`), and Transactions lists them all. The combined view's today Day details shows only "Current recorded balance" (no per-transaction list), and Planning's "Start" label doesn't itself say it includes recorded transactions. **[Open, owner]** whether today's row should say so (a wording change to Planning, not made in V4).
- **[Decision, owner]** What-if keeps every behaviour; layout only. One what-if marker: a solid accent rule (banner, change cards) and a light accent tint on the "With these changes" column; the words "What-if" stay everywhere. No dashed outlines. The 5B.2 "dashed outline as a second cue" is **[Superseded by V4]**.
- **[Verified implementation]** "Add a change" is on the Changes card (web and mobile); the header keeps Start over and Close. Results order: summary, warnings, then days that change. Negative figures in red. Phones (web ≤767 px): no repeated column headings; each figure is one block (Now, With these changes, Change; Change on its own line ≤440 px); each day is two lines (date with its Now / With changes Day details links, then the balances).
- **[Lesson]** "No sideways scroll" doesn't prove text isn't cut off inside a cell; check each figure's box stays inside its own cell.

## Visual V5 (2026-11-16): recorded-balance clarity, tablets, cleanup
- **[Decision, owner]** Combined "All spendable cash" view: today's row says "Start already includes every transaction you've recorded through today." (plus "Pending money in counts once it clears." when there are pending credits) with a link to Transactions; today's Day details notes the same on the "Current recorded balance" line and offers "View transactions". No combined transaction list. One account's view is unchanged (its today Day details lists each recorded transaction).
- **[Verified implementation]** Presentation only: `withRecordedActivity` (packages/data `dayDetails.ts`) adds the note to that one line and a `link` field (`ExplanationView`); engine lines and amounts are untouched (unit test compares them). Web and mobile Day details render `link` as a button.
- **[Verified implementation]** Tablets (768 to 1080 px): Home's balance card fills the height beside Safe to Spend (no gap); Planning's side cards flow in two columns under the schedule; Budget category names wrap instead of being cut; Settings' section list moves above the content below 1180 px (was 1000), so 1024 px isn't three columns; What-if's figure column keeps both "Why" links on one line (768 to 1280 px). Phone and desktop layouts unchanged.
- **[Verified implementation]** Cleanup: radius aliases sm/md/lg/xl/pill removed from the tokens (their five uses moved to control/card/badge, same values; tokens.css regenerated); duplicate `.icon-btn` rule merged; five 6 px control radii use `--radius-control`. Left as is (no matching token, would change pixels): other literal radii (8, 4, 3, 12, 16 px…) and inline styles in components.
- **[Superseded, 2026-11-16]** ~~Desktop Home gap left open~~: fixed in the desktop Home spacing correction below.

## Desktop Home spacing correction (2026-11-16)
- **[Verified]** Cause: on desktop the right column has two rows beside Safe to Spend (which spans both); Safe to Spend is taller than the two cards plus the gap, the grid split that extra height between both rows, and the balance card (top-aligned) and next income (bottom-aligned) left it as a 106 to 124 px hole.
- **[Verified implementation]** `@media (min-width: 1081px) { .overview { grid-template-rows: 1fr auto auto; } .overview > .balance-card { align-self: stretch; } }`: the extra height goes to the balance row and the card fills it (gap 16 px at 1081, 1280, 1440). Same approach as the tablet rule (which has four rows). Safe to Spend's size, card order, content and figures unchanged; tablet and phone identical.
- **[Lesson]** Measure Home only after its figures' entrance animations finish; the fit-to-width hero can still be settling.

## Phase 6A (2026-11-16): repeated-payment detection core (no UI)
- **[Decision, owner]** Intelligence lives in `packages/insights` (pure TypeScript; depends only on shared and engine). It reads records and engine utilities, never calculates balances, Safe to Spend or forecasts, never creates or changes a record, and never calls a payment a bill or subscription ("repeated payment").
- **[Verified implementation]** `detectRecurringPayments({ transactions, accounts, recurring, today })` → `{ patterns, suppressed }`. Rules: recorded expenses only (no income, refund, transfer, adjustment, transfer leg, positive or future-dated amount); grouped by account currency + engine `merchantKey`; cadences weekly (6–8 days), every two weeks (13–15), monthly (25–35 days and the day of the month within ±3, wrapping at month end); the most recent unbroken run counts (an extra payment, a same-day pair or a missed cycle ends it); ≥3 occurrences, 4+ Likely, 3 Possible; active when the last one is within 1.5 cycles (7/14/30 days); fixed when spread ≤ 10% of the median (integer cents). Suppressed when any of the payee's payments is linked to a scheduled item, or engine `occurrenceEvidence` finds a name match with a bill/subscription in the same currency; same category + amount within 10% + same rhythm/day but another name → kept, Possible, `possibly_scheduled`. Ids `recurring:<currency>:<merchantKey>:<cadence>`; order Likely, active, id.
- **[Verified]** Sample data (Nov 13, 2026): no new patterns; Rent (6), Streaming (6), Electricity (5) suppressed as linked; Blue Bottle Coffee (4th and 15th) not a pattern; Phone is a missed cycle (no Sep 22). 20,000 transactions: about 37–42 ms median on Node (5 runs).
- **[Superseded, 2026-11-16: fixed, see "Sample-data id fix" below]** Sample-data defect found (not fixed at the time): the sample builder's ID generator (`demo.ts`, a linear congruential generator keeping only the low byte) repeats ids, so later sample transactions overwrite earlier ones (e.g. Phone Sep 22, Shell Sep 26 are missing). Only the sample is affected (real workspaces use the platform's secure random bytes, `store.ts`). Fixing it changes sample figures that many tests assert, so it needs its own change.
- **[Lesson]** Vitest hides `console.log` here; write probe output to a file.

## Sample-data id fix (2026-11-16)
- **[Verified]** Root cause: `buildDemoWorkspace` (packages/data/src/demo.ts) built ids from a byte generator computing `s * 1103515245` in floating point; the product exceeds 2^53, so its low bits were rounded away and `s & 0xff` barely varied. Ids repeated and three sample transactions were silently replaced: Phone Sep 22 (−$65.00), Shell Sep 26 (−$39.90), Blue Bottle Coffee Nov 11 (−$5.75, Visa). Accounts, scheduled items and categories (fixed ids) were not affected. Real workspaces were never affected (secure random bytes in `store.ts`).
- **[Verified implementation]** Sample ids are now a counter (`<prefix>_<base-36, 16 chars>`, the real shape), deterministic for a given seed, unique by construction; the builder throws if a sample transaction would reuse an id. 100 transactions (was 97). `packages/data/test/demo-ids.test.ts`.
- **[Verified] Sample figures that changed (Fri, Nov 13, 2026)**, all from the restored Nov 11 coffee on the card unless noted: Visa owed $253.41 (was $247.66); Nov 25 card payment ≈ $253.41; Safe to Spend $2,421.42 (was $2,427.17); its Dec 1 low $2,621.42; month-end $4,071.42 ($1,200.19 more than today); every day from Nov 25 $5.75 lower; Jan 10, 2027 shortfall $1,548.39 (two overdue card payments, each $5.75 more; existing engine behaviour; **superseded**: that was a defect, now $1,294.98, see "Full-balance card payments on the same day" below). Unchanged: recorded balance $2,871.23, this month's low $2,779.83 (Nov 18). Reports: Sep spending $2,098.74 (was $1,993.84; Phone and Shell restored), Nov $1,723.73 (was $1,717.98). Budget: Coffee spent $11.50 (was $5.75). Recurring detection: Phone now suppressed as linked (5 payments). Earlier sections quote the old figures as they were at the time.


## Full-balance card payments on the same day (2026-11-16)
- **Defect (confirmed, fixed):** every full-balance card payment counted on a day was sized from the card's start-of-day balance, so two or more on the same day for one card (overdue ones counted today, or an overdue one plus one due today) each paid the whole debt and the card went into credit. Sample, viewed Jan 10, 2027: Short by $1,548.39 → **$1,294.98**; low −$1,348.39 → **−$1,094.98**. Viewed Dec 25–31: Safe to Spend −$98.39 → **$155.02**. Before Dec 25 nothing changes.
- **Rule (verified implementation):** `buildForecast` tracks, per card and per day, what full-balance payments already pay; each later one pays `max(0, owed at start of day − already paid)`. Oldest first (occurrences are in date order). A payment from an account in another currency takes none of it (it isn't counted). Start-of-day sizing and same-day order are unchanged: charges counted the same day still apply after payments, so they stay owed and the next payment pays them.
- **$0 item:** kept for traceability with `coveredByEarlierPayment` (ForecastEvent, LedgerEntry, UpcomingItem) and the note `FULL_BALANCE_COVERED` = "Covered by an earlier full-balance payment" (Planning ledger, catch-up, Home Upcoming, Day details; web and mobile). Shown as $0.00, never −$0.00 and not as "Charged to a card" or "Not counted". The engine applies no change for it; the ledger's account view places it right after the payment that covered it.
- **Verified:** old vs new engine on the sample for 111 dates: identical through Dec 24; with the card payment as a fixed $100, identical on all 111 dates. Regression tests: `packages/engine/test/card-full-balance-allocation.test.ts`, `apps/mobile/test/card-full-balance.test.tsx`, `apps/web/e2e/card-full-balance.spec.ts`.

## Phase 6B (2026-11-17): Insights screen (repeated payments)
- **[Verified implementation]** `packages/insights/src/present.ts`: `buildInsightsView(input, dismissed, detection?)` turns the unchanged Phase 6A detector output into Likely and Possible cards (payee, "Repeated payment", amount — one figure, or "min–max, typically median", frequency, fixed/varies, last payment, count, why, supporting payments, Transactions filter) and the states `insufficient_history` (no payee with ≥ 3 recorded purchases, counted the detector's way) / `none` / `all_dismissed` / `ready`. Suppressed (already scheduled) payees are only counted, never shown. Currency per card; a non-base currency is labelled "Amounts in EUR"; nothing is summed or converted. All wording lives there (shared by web and mobile).
- **[Decision]** Dismissal is session-only: `createSessionDismissals()` held by a provider inside the unlocked app (web `Unlocked`, mobile `Unlocked` around the Stack), so it is gone on lock, reload or close. No storage, schema, backup or sync change; persistent acknowledgement is Phase 6F.
- **[Superseded by 8F]** ~~Navigation: web sidebar (after Reports, no keyboard shortcut) and the phone-width More dialog (≤ 900px). Native app: a row at the top of the Settings tab (no "More" tab). Home: one quiet line at the foot of Recent transactions only when an insight is listed.~~ See Phase 8F.
- **[Verified]** Opening supporting transactions: web — each payment opens the existing edit dialog; "View in Transactions" uses the existing `/transactions` filter, which now also accepts `q` (payee text) next to `from`/`to`. Mobile — each payment opens the existing edit screen; the mobile Transactions tab has no URL filters, so there is no "View in Transactions" there.
- **[Config, authorized by the 6B scope]** `@clarity/insights` added as a workspace dependency of apps/web and apps/mobile (lockfile +2 lines; no third-party package).
- **[Lesson]** `.num` is `white-space: nowrap`; a long amount range in a grid cell overflowed into the next column at every width. The e2e now fails if any Insights figure overflows its cell.
- **[Limit]** The web UI can't create a non-base-currency account, so web currency separation is covered by the shared and mobile tests, not the browser.

## Phase 6C (2026-11-17): what leads to the lowest point (Planning)
- **[Verified implementation]** `packages/insights/src/lowPoint.ts` `buildLowPointExplanation(ledger, scopeName)` explains the daily ledger Planning already builds (`buildDailyLedger`, Planning's forecast: estimated income counted and marked). Every figure shown is the ledger's own (today's start, the day's low, each entry's change and balance after); nothing is summed or recalculated. Low = the first day with the smallest low (the engine's `lowestBetween` rule); on that day, entries up to the one whose balance-after is the low. Contributors carry their source (transaction id, or scheduled item id/name/due date) and the existing `LEDGER_BASIS` label (Scheduled, Estimated, Planned, Past due…). Largest items are named individually (up to 3 out, 2 in), never totalled, never given a cause.
- **[Verified]** For all spendable cash the date and amount equal `lowestBetween` and its contributors are exactly its obligations + income before (tested). Sample: $2,621.42 on Tue, Dec 1 (6 items); viewed Jan 10, 2027: −$1,094.98 today.
- **[Decision]** States: `card` (a card shows what is owed; no low to explain), `nothing_scheduled`, `no_drop` (nothing takes the balance below today's start), `ready`. Placement: a panel at the top of Planning's forecast card on web and mobile; it follows the ledger scope and currency; items are collapsed by default; dates open the existing Day details; transactions open the existing edit view. Home unchanged. No storage.
- **[Lesson]** A minus sign and "$" may wrap apart in running text; the sentences use a word joiner (U+2060) after "−". Tests that compare those sentences strip it.
- **[Note]** This explains Planning's low, which counts estimated income; Safe to Spend's low leaves it out, so the two can differ (the panel says so when estimated income is among the items).

## Phase 6D (2026-11-17): spending changes (Insights)
- **[Verified implementation]** `packages/insights/src/spending.ts` `buildSpendingView`. Amounts are the engine's reports semantics only: `periodTotals` (all spending; payees) and `spendingByCategory` (categories, split parts in their own category), run on one currency's accounts at a time. Expenses minus refunds; transfers, card payments and adjustments never count. A refund with `refundOfId` counts against the refunded purchase's payee.
- **[Confirmed rules]** `SPENDING_RULES` (one place): change must be ≥ 25% of the median AND ≥ $50.00 (both inclusive; a rise from a $0 median passes the % test); 3 to 6 earlier complete months (the most recent); this month only from day 7, and never on its last day; at most 6 listed per currency. Median of integer cents, even count → lower-rounded mean of the middle two.
- **[Superseded 2026-11-17, see "Phase 6D coverage fix"]** A month is complete and on record only if records in that currency cover all of it (first record on or before its 1st). Comparisons: (1) the last complete month vs the median of the complete months before it; (2) this month day 1–today vs the median of the same days (1–today, capped at each month's length) of the complete months before it, never whole months. Fewer than 3 earlier complete months → no claim for that comparison. Negative amounts (refunds larger than purchases) are skipped.
- **[Decision]** Groups: all spending, each category (incl. Uncategorized), each payee. A payee or category with the same figures as a broader listed change (same currency and period) isn't listed twice. Ordering is per currency (base first) then by size; currencies are never ranked against each other.
- **[Verified]** States: insufficient history (states how many complete months are on record) vs none (lists what was compared) vs ready. Sample data (Nov 13, 2026): none; October vs Jun–Sep and Nov 1–13 vs Jun–Oct both run.
- **[Verified]** UI: a "Spending changes" section on the Insights screen (web and mobile) below the repeated payments; cards show period, recorded amount, usual (median), change, a sentence, each earlier month's recorded amount and the period's transactions (each opens the existing edit view); web "View in Transactions" uses the existing `from`/`to`/`category`/`q` filter. Session-only dismissal shares the 6B provider; each section's "Show dismissed" restores only its own (`restoreMatching`).

## Phase 6D coverage fix (2026-11-17): months with recorded transactions, account by account
- **[Audit finding, confirmed]** The first version treated every month after a currency's first transaction as complete, so a month with no records counted as $0: records ending Oct 31 gave −100% cards for Nov 1–13; records ending Sep 30 gave October −100%; empty Jul/Aug halved the median (+100%); a new account's purchases looked like new spending; a first record on the 1st made a partial month count.
- **[Verified implementation]** `packages/insights/src/spending.ts`: accounts are judged one by one (only accounts with spending; transfer-only accounts never limit a comparison). An account counts in a period only if it has ≥ 1 recorded transaction of any kind in it, and never in its first month of records. Each comparison looks at the 6 calendar months before the period, uses ONE account set for the period and every month used (accounts added oldest first while ≥ 3 months remain in which all of them have records), names skipped months and left-out accounts, and takes the median over the months used from those accounts only. No account qualifies → "not compared"; none in any comparison → insufficient history.
- **[Decision]** Only increases are claimed for a month in progress, and for a period in which a left-out account has spending (spending may have moved there, e.g. a new card). Wording: "earlier months with recorded transactions", never "complete"; the intro says Clarity can't tell a quiet month from one that wasn't recorded and may miss spending never entered.
- **[Verified]** Sample (Nov 13): October compared with Jul–Sep on Everyday Checking only (Visa's first month is October; it has October spending, so increases only) → no change. Cases B–F produce no cards (B, E: none; C, D, F: insufficient history).
- **[Limit, open]** Conservative, not proof: a month with some records can still be partly recorded (e.g. one manual entry, statement not imported). Real coverage needs stored statement date ranges (the import pipeline computes `dateRange` but `ImportBatch` doesn't keep it): a separate design and schema decision.

## Phase 6E (2026-11-17): unusual activity (Insights)
- **[Verified implementation]** `packages/insights/src/unusual.ts` `buildUnusualView`, thresholds in `UNUSUAL_RULES`. Not fraud detection: wording says what stands out from the user's own recorded history, never that anything is wrong, unauthorized or suspicious. Deterministic (input order doesn't matter), local, read-only.
- **[Confirmed rules]** Purchases = kind 'expense', not a transfer leg; amount net of refunds that point to it (`refundOfId`); payees by engine `merchantKey`; one currency at a time. Only the last 60 days are checked for large / first / duplicate.
  - Unusually large: ≥ 5 purchases from the payee on earlier days; modified z-score 0.6745 × (amount − median) / scale ≥ 3.5 with scale = max(MAD, 5% of median, $1.00), AND ≥ $50.00 above the median. Purchases linked to a scheduled item are not checked.
  - Large first purchase: no earlier purchase from the payee; ≥ 30 earlier purchases over ≥ 3 months; ≥ their 95th percentile (nearest rank) AND ≥ $100.00. Linked purchases excluded.
  - More often than usual: last calendar month only (never the current month), months and accounts chosen by the Phase 6D rules (exported `compare`, `spendingAccountRecords`); median monthly count ≥ 1, count ≥ median + 3 AND ≥ 2 × median. Payees already scheduled (6A suppressed) or with linked purchases, and linked purchases in categories, excluded; a category made of one payee isn't repeated; a split purchase counts once per category.
  - Possible duplicate: the engine's existing `findPossibleDuplicates` (same account, date, amount, normalized payee), unchanged; not listed when either record says it's separate (`separateFrom`) or both have different bank ids (`externalId`).
- **[Verified]** States: insufficient history (none of the baselines exists; duplicates still checked) / nothing unusual / findings (max 8 per currency, duplicates first). Sample data (Nov 13): nothing unusual. Dismissal: session-only, `unusual:` ids, own "Show dismissed".
- **[Limit]** Baselines come only from what was recorded; a payee recorded under very different names isn't joined beyond `merchantKey`; refunds without `refundOfId` don't reduce a purchase.

## Phase 6F (2026-11-17): saved insight dismissals and acknowledgements
- **[Confirmed decisions]** Additive logical table `insightStates` (no SCHEMA_VERSION bump, no backup format change); dismissal lasts until the finding's evidence changes (no permanent dismissal); acknowledged = listed with "Reviewed", not counted on Home; month-so-far spending bands of 25 percentage points (25–49 → 1, 50–74 → 2, …, decreases by absolute %); period state kept 13 calendar months including the current one.
- **[Verified implementation]** `InsightState` (shared types): random `id` via `ctx.newId('ins')`; `insightKey`, `status`, `fingerprint`, `evidenceTxIds`, `period?`, timestamps only inside the encrypted value. Commands `setInsightState` / `clearInsightStates` (packages/data/src/insightStates.ts) return ops for `store.apply` with undo labels; stale records (all evidence transactions gone — an empty list never counts — or a period older than the 13-month window) are deleted in the same write as the next dismiss/acknowledge, never by opening Insights. Settings (backup reminder count) are never touched; `engineInput`, CSV export, budgets and What-if never read the table.
- **[Verified]** Older readers: `decryptAll` skips unknown tables, writes are per-row upserts, backups include every row, restore keeps them (test with a synthetic unknown table). Backup round trips web↔mobile (WebCrypto/noble, Memory/SQLite adapters) keep the state; restore replaces it; wipe removes it.
- **[Verified implementation]** Keys: spending `spending:<cur>:month|mtd:<YYYY-MM>:<group>:<key>`; frequency `unusual:<cur>:frequency:<YYYY-MM>:<kind>:<key>`; others unchanged. Fingerprints: repeated payment `confidence|qualification|fixed/variable|cadence`; spending month `direction`, month so far `direction|band` (`mtdBand`, 'new' for a $0 median); large / first purchase: amount after linked refunds (cents); duplicate: the records' ids; frequency: the month's count. A different fingerprint shows the finding again, unacknowledged, with "Shown again: its evidence changed…" / "No longer marked Reviewed…".
- **[Decision]** Demo mode stays session-only (in-memory `createSessionDismissals`, now also holding acknowledgements and fingerprints). The 6B/6D/6E mobile component tests mock demo mode; the saved path is tested with a real encrypted store (mobile) and the test-mode build (web: reload, lock → unlock, two tabs).
- **[Limit]** Real-device storage (iOS/Android SQLite, Safari IndexedDB) not verified; only the fake SQLite and Chromium.

## Phase 7A (2026-11-17): Ask Clarity deterministic core (no UI)
- **[Confirmed decisions]**
  - Local, deterministic assistant with a fixed set of question types; English only; no LLM, server or network.
  - Conversation history will be session-only in the future UI. Ask stays separate from Capture.
  - Budget questions work through Ask on both platforms, although mobile has no Budget screen (**superseded by 8G**: it has one).
  - Evidence comes from a mapper inside packages/ask; `ExplainLine` and the engine are unchanged.
  - The shared transaction search is extracted without changing behaviour.
- **[Verified implementation]** `packages/ask`, pipeline interpret → parseQuery → resolve → execute → validateResponse (`ask`, `answer`). Design and phrasings: docs/ask.md.
  - Every amount is a Fact: integer cents, currency, basis (Recorded / Pending / Scheduled / Estimated / Projection / What-if / Detected pattern / Set by you), and the source function.
  - Text is built from fixed templates; money never appears in template text.
  - Responses carry `asOf { today, revision }`, and `isStale` compares them.
  - Reconciliations appear only for totals with a complete component list, and each component is re-derived from its record by the validator.
  - An answer that fails validation is replaced by an honest "couldn't verify" message.
- **[Verified implementation]** New deterministic functions:
  - `parsePeriod`: independent of Capture. Weeks run Monday to Sunday; "last N months" means the full months before this one; dates without a year lean by question; numeric dates that read both ways and vague words go to clarification.
  - `resolveEntities`: matches the user's records only, with plural folding and word starts of 5+ letters; type words (checking/savings/card) are used only when no name matches.
  - `matchIntent` (rule table `INTENT_RULES` with documented examples).
  - `spendingFor`, `comparePeriods`, `balanceHistoryOn`, `findScheduled`, `averageCents`, `payeeKeyOf`, `scopedTransactions`.
  - Evidence mappers.
  - `validateResponse`, `isStale`.
- **[Verified implementation]** `packages/data/src/transactionQuery.ts` `queryTransactions`, now used by both Transactions screens.
  - Option `searchRawDescription` keeps the web screen searching the bank's raw description; mobile still doesn't.
  - Mobile's newest-first order is the default sort.
  - Regression test against frozen copies of both screens' old code: 4,608 web filter combinations and every mobile combination.
- **[Confirmed rules]**
  - **Balances:** a past date never uses `balanceOnDate` (it returns today's projection); it uses `cashHistory` / `accountBalance`.
  - **Spending:** spending and income count recorded transactions only, through today. Planned ones are left out and counted; pending ones are counted and mentioned.
  - **Currencies:** never combined. With more than one currency, Ask asks, unless an account, a written currency, or a payee/category used in only one currency settles it.
  - **Budget:** follows the Budget screen's whole month on base-currency accounts only.
  - **Next income:** includes estimated income, labelled (the dashboard's `nextIncome` leaves it out).
- **[Verified]** Boundaries: `boundary.test.ts`.
  - From @clarity/data, packages/ask may import only `engineInput`, `simulate`, `backupDue`, `queryTransactions` and `recurringAmountView`. From @clarity/capture, only `findAmounts`.
  - The source contains no network, storage, logging, timer or UI code.
  - Every question also runs on deeply frozen data.
  - Suggested actions only navigate or pre-fill.
- **[Verified]** Performance with 20,000 extra transactions (median of 3, this container): most query types took 3–95 ms and What-if took 160 ms. Spending by payee went from 2.6 s to 29 ms after grouping payees in one pass.
- **[Mistakes corrected during 7A]**
  - Two fixture values I first worked out were wrong, because overdue unpaid bills and both past-due Gym dates count.
  - The validator caught answers carrying an unshown figure (Afford "no", Safe to Spend when short), example amounts inside clarification text, and an over-broad "was added" completion rule.
- **[Open]**
  - The UI (7B/7C) needs the store's revision, which is private in `WorkspaceStore` today.
  - Follow-up questions, multi-change What-ifs and transfers are not supported.
  - The existing currency-total concern in Budget, Reports and Transactions (they pass all transactions to `budgetSummary` / `periodTotals`) remains a separately tracked audit item, not changed here.

## Phase 7B (2026-11-17): Ask Clarity web interface
- **[Verified implementation]** `/ask` page (`apps/web/src/features/Ask.tsx`), opened from a quiet "Ask Clarity" line on Home under Clarity Capture (no sidebar item; first placed in the page header, which broke the Phase 4B.1 rule that the Home header has no buttons, so moved). **[Superseded by 8F]** Ask is now in the sidebar, the More dialog and the Home header (see Phase 8F). Styles in the "Phase 7B: Ask Clarity" section of base.css, existing tokens only. Design and behaviour: docs/ask.md.
- **[Decision]** Workspace revision: `WorkspaceStore.currentRevision` (a read-only getter, opaque string) plus the web hook `useWorkspaceRevision()`, which returns only that string. The Ask UI never receives the store.
  - `useSyncExternalStore` on `store.subscribe`.
  - The revision changes on every apply, undo and reload (unit test `packages/data/test/current-revision.test.ts`).
- **[Verified]** Session-only history: `AskProvider` (React state) inside `Unlocked`, keyed per store instance (`workspaceKey`). Lock (manual or idle), demo exit, restore and reload clear it.
  - Browser tests check reload and lock → unlock (test-mode build).
  - They also check that there are no network requests and no change to local/session storage or the IndexedDB database list.
- **[Verified]** Out-of-date answers (`isStale` with the revision and today) are marked, dimmed and struck through, never recalculated. "Ask again" adds a new entry. Browser tests change the data and roll the date over.
- **[Decision]** Only working actions are shown:
  - an explanation, only when the answer's own evidence names it and the answer is current;
  - Planning, Insights and Settings (backup);
  - Transactions, only without an account filter, since the screen has no account link.
  - The What-if, Can I afford this? and Capture handoffs stay hidden (Phase 7D). A Capture handoff shows a plain link to Capture, and the sentence is not carried.
- **[Verified]** Browser QA (Chromium): light and dark at 320, 390, 834, 1080 and 1440 px, with no sideways scrolling and no element past the viewport edge (all details opened).
  - **Fix from QA:** at phone width the figures table's date sat alone on a third row; amount, basis and date now share one row.
  - **Not verified:** Safari, real devices and screen readers.
- **[Open]** Mobile Ask (7C) and handoffs (7D). Each question stands alone, so follow-up references ("and the month before?") are not answered.

## Phase 7C (2026-11-18): Ask Clarity mobile interface
- **[Verified implementation]** The `ask` stack screen (`apps/mobile/app/ask.tsx`) is pushed from a quiet "Ask Clarity" line on mobile Home, under Clarity Capture. There is no new tab. Design and behaviour: docs/ask.md.
  - `SubScreen` gained `backLabel` (default 'Settings'); Ask uses 'Home'.
- **[Decision]** Shared presentation helpers (`packages/ask/src/present.ts`, additions only; 7A logic unchanged): `ASK_UI` wording, `lineText`, `askAnnouncement`, `evidenceRecords`, `explanationFor`, `workingActions`.
  - The web `Ask.tsx` now uses them, with the same strings and behaviour; the web Ask specs still pass.
  - Mobile shows no Transactions action, because the mobile Transactions tab has no filter link.
- **[Decision]** Revision on mobile: the same read-only `currentRevision` getter, exposed only as a string by the mobile `useWorkspaceRevision()`.
- **[Verified]** Session-only history: `AskSession` (React state) sits inside `Unlocked` around the Stack and is keyed per store (`workspaceKey`). Lock, demo exit, restore, demo start and app restart all start empty. Component tests cover:
  - lock, simulated as the Gate swapping the tree;
  - a replaced store;
  - the layout placement (source check);
  - no SecureStore or `fetch` calls;
  - no storage, network or logging APIs in the screen's code.
- **[Verified]** Cross-platform equivalence: mobile renders exactly the facts `ask()` returns (21 question types). On the shared Nov 13 sample fixture, the Safe to Spend headline equals Home's and the web e2e figure ($2,421.42).
- **[Verified]** Mobile web preview QA (`expo export -p web`, Chromium):
  - 320, 390, 430 and 834 px in light and dark, with no sideways overflow and no request outside the local preview while asking.
  - **Fix from QA:** the Home line wrapped badly (icon alone on one row); it is now an icon beside a text-and-link column.
  - **Not verified:** devices, simulators, the native keyboard, VoiceOver and TalkBack.
- **[Open]** Phase 7D handoffs. Follow-up questions stay unsupported.

## Phase 7D (2026-11-19): Ask Clarity handoffs
- **[Audit, then owner approval]** Before 7D:
  - Capture accepted text safely through its in-memory store.
  - What-if's seed (5B.2 D1) added and calculated the change on opening and treated every seed as a purchase.
  - Can I afford? had no prefill at all.
  - Approved: a separate Ask-only What-if handoff that opens the existing form; optional starting values for Can I afford?; checks before and on opening.
- **[Verified implementation]** `packages/ask/src/handoff.ts`: `handoffOf`, `checkHandoff`, `HANDOFF_UI` (labels "Open Capture", "Open What-if", "Open Can I afford?"), `HANDOFF_FILLED`, `captureTextWith`.
  - The boundary test now also allows `occurrenceChoices` and `validateScenario` (both read-only).
- **[Verified implementation]** Destinations read the handoff with `useHandoffOnce` (web and mobile `state/ask.tsx`):
  - Capture puts the sentence in its text box; nothing is read or saved.
  - What-if opens the existing `EditForm` with a new `isNew` flag ("Add: …" / "Add change"); no change is added and no simulation runs until Add change. A mobile test counts `simulate` calls to check this.
  - Can I afford? uses the values as its starting state; its calculation is unchanged and a test compares the verdict with typing the same values.
  - The 5B.2 D1 path is unchanged and tested.
- **[Verified]** Pending handoff:
  - one at most, in the workspace-keyed Ask provider, used once;
  - dropped on revision or day change, lock, workspace replacement, Ask reopening and navigation failure;
  - never in URLs or route parameters, storage, logs or the network.
- **[Verified]** Tests:
  - shared (13): resolved values only, stale and invalid rejection;
  - mobile (14): the full flow with a real store; lock and replacement clearing; no mutation;
  - web (9 + 1 test-mode): every handoff in Chromium; lock clearing; nothing in URL or storage; no requests.
- **[Fix during 7D]** My first Can I afford? browser test expected "on Friday" to mean Nov 20, but the sample date (Nov 13, 2026) is a Friday, so Ask correctly resolved today. The tests now use an explicit date.
- **[Open]** Native device checks of these flows.

## Phase 8 audit (2026-11-19, read-only) and Phase 8A (2026-11-19): currency-safe Budget, Reports and Transactions
- **[Audit, verified in code]** Budget, Reports, web Transactions and mobile Transactions passed every transaction to `periodTotals` / `spendingByCategory` / `monthlySeries` / `budgetSummary` (no currency filter) and showed totals and every row with the base-currency symbol. Latent: no app path creates a non-base account (`createAccount` uses the base currency; onboarding never passes one; restore takes Clarity backups). Ask and Insights already scoped records to one currency.
- **[Verified implementation]** Engine `reports.ts`: optional `accountIds` on `spendingByCategory`, `monthlySeries` and `budgetSummary` (`periodTotals` already had it); `currencyAccountIds(accounts, currency)`; `excludedCurrencyAccounts(…, 'spending' | 'income_spending')`; `excludedCurrencyNote`. The id filter is a sufficient currency boundary because a transaction's currency is only its account's (no currency field), provided the ids come from `currencyAccountIds`.
- **[Verified implementation]** Screens: Budget and Reports use the base currency's accounts and show `currency-note`; web Transactions totals use the chosen account's currency or the base currency ("· in EUR" in the scope line), `tx-currency-note`, rows in `account.currency`; mobile Transactions: base-currency totals, the note, rows in `account.currency`. USD-only workspaces: identical figures (tested with sample data: filtered = unfiltered for all four functions), no note.
- **[Verified]** Tests: `packages/data/test/fixtures/mixed-currency.ts` (USD + EUR, refunds, splits, transfers, pending, empty accounts; hand-calculated) used by `packages/data/test/currency-reports.test.ts` (11), `apps/mobile/test/currency-transactions.test.tsx` (5, mutation-checked: 4 fail without the filter / row currency), `apps/web/e2e/currency.spec.ts` (5, the workspace restored from a real encrypted backup in Chromium).
- **[Lesson]** My first budget expectation left out the planned Nov 25 purchase; Budget counts the whole month (planned purchases included), unlike Reports (through today). The fixture now says so.
- **[Open, not changed in 8A]** Home's recent-transactions rows (web and mobile) still show amounts with the base-currency symbol; mobile Transactions totals include the period's planned rows while web excludes them (pre-existing difference); the web scope line counts every recorded row (transfers and other currencies too). No base-currency choice exists.

## Phase 8B (2026-11-19): new passphrase after a recovery-key unlock
- **[Verified implementation]** `WorkspaceStore`: private `unlockMethod` set only by `create` / `unlock` / `restoreBackup` (recovery only when the recovery key was the verified secret), `unlockedWithRecoveryKey`, `resetPassphraseWithRecoveryKey(recoveryKey, next)`: refuses non-recovery sessions (`RecoveryResetNotAllowedError`), checks the policy (`PassphrasePolicyError`), re-verifies the recovery key against the stored slots (`WrongSecretError`), requires the same master key, re-wraps with `changePassphrase`, one `saveVaultMeta`. Records, recovery slot, backups and formats unchanged. Design: docs/security.md.
- **[Verified implementation]** `packages/data/src/recoveryReset.ts`: `RECOVERY_RESET_UI` wording and `recoveryResetError` (shared by web and mobile). Web: Settings › Security row + "Set a new passphrase" dialog; unlock screen's recovery view hint. Mobile: Settings › Security card; lock screen recovery hint. `PassphraseFields` gained an optional `autoFocus` (default unchanged).
- **[Verified]** Tests: data (10: both providers, wrong key, policy, interrupted write, other-tab change, session kinds, lock, restore, backups), mobile (4, real store + noble), web e2e (2, real vault in Chromium).
- **[Lesson]** After unlocking, the web app returns to the screen that was open (not Home).
- **[Open]** Native device check of the mobile flow (Keychain/biometric copy is untouched by design, not device-verified).

## Phase 8C (2026-11-20): Ask Clarity routing, coverage and accuracy
- **[Verified defects, fixed]** "biggest expense category" was answered with the largest purchases ('largest' rule matched first); "subscriptions" listed only unscheduled repeated payments; "Why did my Safe to Spend change?" returned the current breakdown.
- **[Verified implementation]** `packages/ask`: rules `history_change`, `run_out`, `card_owed`, `subscriptions`, `top_category` (order matters: tested); queries `subscriptions`, `run_out`, `card_owed`, `spending_by.top`; wording `HISTORY_CHANGE`, `RUN_OUT`, `CARD`, `SUBSCRIPTIONS`, `NO_CARD`. All figures from existing engine/insights/data functions; validated by `validateResponse`. Details: docs/ask.md "Phase 8C".
- **[Superseded by 8E]** ~~Historical change questions are explicitly unsupported.~~ Phase 8E compares with saved daily figures.
- **[Verified]** Tests: `packages/ask/test/phase8c.test.ts` (21, hand-worked), mobile `ask.test.tsx` (same answers as `ask()`), web `e2e/ask-8c.spec.ts`.
- **[Lesson]** Positive amounts render without a "+" sign (formatCents 'auto'); my first card test expected "+$10.00".
- **[Open]** Follow-up questions remain unsupported; the subscription answer lists only items scheduled with kind `subscription` (a subscription scheduled as a bill is counted among "other scheduled bills").

## Phase 8D (2026-11-21): Add a detected repeated payment to Planning
- **[Verified implementation]** `packages/insights/src/schedule.ts`: `proposalFromPattern` / `scheduleProposal`, `checkScheduleProposal`, `nameRecognized`, `cadenceSchedule`, `proposedNextDate`, `SCHEDULE_PROPOSAL_UI`. Rules: docs/calculation-rules.md "Add to Planning from Insights".
- **[Decision, mine]** Recognition after saving uses the detector's EXISTING name rule (`occurrenceEvidence` 'name'); no new detection rule, no data-model field, no transaction linking. Consequence: a renamed item leaves the payee listed in Insights (the form says so).
- **[Verified implementation]** Web: Insights card "Add to Planning" → the exported Planning `RecurringDialog` with `proposal` (intro, notes, rename note, confirmation tick, save-time check, Open Planning on "already planned"); `AccountSelect` shows "Choose…" when no account is set. Mobile: Insights card button → `setRecurringEdit({ proposal })` (now taken once) → `/recurring` with the same behaviour. `INSIGHTS_BOUNDARY` reworded (nothing is added unless the user chooses Add to Planning and saves).
- **[Verified]** Tests: `packages/data/test/insight-schedule.test.ts` (15, fixture `fixtures/insight-schedule.ts`), mobile `insight-schedule.test.tsx` (4, one mounted tree with a route store), web `e2e/insight-schedule.spec.ts` (3, sample data on Nov 19).
- **[Lesson]** The sample data has no repeated payment detected on Nov 13 (only from Nov 19). Its Bookshop payments come from two accounts, so no account is proposed.
- **[Lesson]** RNTL 14: rendering and unmounting several roots in one test lost updates (overlapping act warnings); keep one mounted tree with a route store, as the 7D tests do.

## Phase 8E (2026-11-21): what changed in Safe to Spend
- **[Verified finding]** No reliable history existed: edits overwrite, deletions are empty tombstones, the revision is random, balance confirmations prove one account's posted balance only.
- **[Verified implementation]** `StsSnapshot` (shared types) in an additive encrypted table `stsSnapshots` (like `insightStates`: no schema/backup format change). `packages/data/src/stsHistory.ts`: `stsSnapshotValue`, `dailySnapshotOps` (once a day, kept 35 days), `compareSafeToSpend` (previous day / a week; same currency; traced transactions, forecast items, reserve, card set-aside; exactness proved by arithmetic). Apps: `DailySnapshot` (web `App.tsx`, mobile `src/state/dailySnapshot.tsx`) saves on open, never in demo. Ask `sts_change` (`execute.ts` `stsChangeAnswer`, `savedAtText`); no-figure replies `HISTORY_NONE`, `HISTORY_NONE_WEEK`, `HISTORY_NOT_COMPARABLE`. Rules: docs/calculation-rules.md "What changed in Safe to Spend".
- **[Verified]** Tests: data `sts-history.test.ts` (13, hand-worked on the Ask fixture: +/− 40.00, 20.00, 30.00, 50.00, 90.00, 60.00, reserve, scope, card payment, balance confirmation, rollover, encryption, lock, backup web↔mobile, wipe), Ask `phase8e.test.ts` (7), mobile `sts-change.test.tsx` (2), web `e2e/sts-change.spec.ts` (1, real vault, next day).
- **[Known limitation]** Two tabs open across midnight may both try to save the day's figure; one write wins, the other is skipped (a later save in that tab can then see "changed in another tab"). Edits to transactions older than 62 days are reported as "not traced". Sample data never saves figures.
- **[Lesson]** RNTL 14: `render`, `fireEvent` and `unmount` are async; an unawaited `unmount()` left later renders empty (this also explains the 8D test trouble).

## Phase 8F (2026-11-22): Home hierarchy and navigation
- **[Verified implementation] Web Home** (`apps/web/src/features/Home.tsx`): Safe to Spend is the first card. "Ask Clarity" and "Clarity Capture" are two small secondary buttons beside the date (`.home-actions`; 44px tall on phones), keeping testids `home-ask` and `capture-launch`. The large `CaptureLauncher` card (deleted from `Capture.tsx`, with its CSS) and the small Ask line (`home-ask-line`) are gone. Insights: one compact row after the overview (`home-insights`, only when `useInsightCount() > 0`; wording unchanged: it counts repeated payments only).
- **[Verified implementation] Balance card:** `balanceRows(balances)` in `packages/data/src/homeView.ts` lists the engine's own balance lines: spendable accounts (they add up to the recorded balance), then credit cards (owed, or "in credit"; an archived card that still owes is kept), each with its pending amount when not zero. Shown only when there are 2+ rows; at most 5, then "N more accounts in Settings". Non-spendable assets and other currencies are not listed (they're in neither total). No new calculation. Web only; mobile's balance card is unchanged.
- **[Verified implementation] Web navigation** (`App.tsx`): the sidebar has "Ask Clarity" above "Clarity Capture" (no keyboard shortcut; keys 1–6 unchanged); Insights stays in the first group. The compact More dialog lists Ask Clarity, Insights, Clarity Capture, Budget, Reports, Import, Settings, Privacy, Lock; More is marked current on `/ask`. The sidebar scrolls (`overflow-y: auto`) instead of clipping on short windows.
- **[Verified implementation] Mobile:** the fourth tab is labelled "More" (Ellipsis icon; route file still `(tabs)/settings.tsx`). Its first card is Ask Clarity, Insights, Clarity Capture with one-line descriptions, then a "Settings" heading and every former row. Home: the same two actions above Safe to Spend and the same Insights entry before Recent transactions. `SubScreen` defaults to "Back to More"; Ask, Insights, Import and Backup (reached from several places) say just "Back".
- **[Verified implementation] Shared labels:** `TERMS.tabs.more` and `DESTINATIONS` (ask / insights / capture: title and subtitle) in `packages/shared/src/terms.ts`, used by both apps. Insights' description is now "Repeated payments, spending changes and unusual activity" (was "Repeated payments in your records").
- **[Decision]** The Phase 7B reading "the Home header has no buttons" is superseded: 4B.1 removed only a header Add Transaction that duplicated the sidebar; 8F asked for Ask to be a clear action. Ask and Capture now appear both in navigation and on Home, as requested.
- **[Verified]** Tests: data `home-balance-rows.test.ts` (5, hand-worked); mobile `navigation-8f.test.tsx` (5); web `e2e/phase8f.spec.ts` (20: Home at 320/390/768/834/1080/1280/1440 in light and dark, sidebar, More dialog, deep links, Home actions, keyboard order and focus ring, short window). Changed on purpose: `ask.spec.ts` expects the sidebar Ask item (was: none); `phase4b1.spec.ts` expects exactly Ask Clarity and Clarity Capture in the Home header (was: no buttons; still no Add Transaction there); `motion.spec.ts` checks Home's two staggered sections (was three: the Capture card and Ask line are gone). Full run: 337 passed, 10 skipped, 1 known F1 (dark) failure before those three updates; the updated specs pass.
- **[Lesson]** A card's balance is entered as the amount owed (positive = owed); my first balance-row test used negative inputs.
- **[Open]** Not device-verified (iOS/Android, VoiceOver/TalkBack). Web/mobile differences: account rows on the web balance card only; the web keeps a sidebar on wide windows while mobile always uses tabs.

## Phase 8G (2026-11-22): Budget and Reports on mobile
- **[Verified implementation] Shared views** (`packages/data/src/reportsView.ts`): `buildBudgetView(data, today, month)` and `buildReportsView(data, today, spanMonths, picked)` wrap the engine's `budgetSummary`, `monthlySeries` and `spendingByCategory` over `currencyAccountIds(base)` and add only presentation facts (groups, whole-number bar percentages, the month mark, category shares, 6/12-month totals, the chosen month). Also `budgetRowPct`, `shiftMonth`, `categoryColorIndex`, wording `BUDGET_UI` / `REPORTS_UI`. The web Budget and Reports pages were refactored onto these (same figures and DOM), so the two apps cannot drift.
- **[Verified implementation] Mobile screens:** `apps/mobile/app/budget.tsx` (month back/forward, Next disabled on the current month; Left to spend / Over budget, status, meter with the month mark, Budgeted / Spent; rows by category group with "spent of budget", left / over, bar; uncategorized spending; Phase 8A note) and `apps/mobile/app/reports.tsx` (6 / 12 months; "Amounts in <base currency>"; the note; income/spending bars, choosable per month; the chosen month's income, spending, net; spending by category with shares; month-by-month list with a total). Helpers `src/ui/Meter.tsx`, `src/ui/Note.tsx`.
- **[Verified implementation] Budget editing on mobile:** tap a category to set, change or remove its monthly amount with the same command as the web Budget column (`updateCategory(…, { budgetCents })`, `parseAmountInput`); an unparseable amount is refused and nothing is saved.
- **[Verified implementation] Navigation:** More tab rows Budget and Reports after Clarity Capture (same order as the web's More dialog), `DESTINATIONS.budget` / `.reports` (also used for the web sidebar and More labels). Back says "Back to More". No tab added.
- **[Decision]** The refund rule is now stated in the Reports intro on both apps ("Spending is purchases minus refunds."): it was already how `periodTotals` counts; no separate refund figure exists in the engine and none was invented.
- **[Verified]** Tests: data `reports-view.test.ts` (10, mixed-currency fixture, hand-worked percentages and totals); mobile `budget-reports.test.tsx` (12: navigation and Back, current and past month, editing incl. a refused amount, over budget, no budgets, Reports 6/12 months, choosing a month from the chart and the list, empty and EUR-only states, dark theme). Browser preview (`expo export -p web`, Chromium, sample data, Nov 19): Budget, budget editing and Reports (6 and 12 months) at 320, 360, 390, 430, 768 px in light and dark — no horizontal overflow, no console errors. A layout approximation, not a device.
- **[Verified]** Full web Playwright after the web refactor: 340 passed, 10 skipped, 1 failed (the known intermittent F1 dark focus-ring test, untouched) — identical to the 8F baseline.
- **[Fix during 8G]** At 320 px the first month label "Jun ’26" was clipped; bar labels are now centred on their columns with the year on its own line, and the 12-month view labels every third month.
- **[Known limitations / differences from web]** Mobile has no drill-down from a category or month to its transactions (mobile Transactions has no category or custom-month filter; not invented). The web Budget table shows all columns at once; mobile shows "spent of budget" and left/over per row. The SubScreen Back button is 24 px tall on web previews (native uses a 12 px hit slop; unchanged).

## Phase 9 audit (2026-11-22, read-only) and Phase 9A (2026-11-22): financial clarity
- **[Audit, confirmed]** H1 Capture double-counted scheduled payments; M1 four screens disagreed on whether planned (future-dated) purchases are spent; M2 Reports dropped categories with a net ≤ 0. Other audit findings (H2 Insights performance, H3 comma decimals, H4 deployment, M3–M5, L/I items) are open and out of 9A's scope.
- **[Verified implementation] H1** `occurrenceSuggestionFor` (packages/data/commands.ts): the Add forms' window and `suggestOccurrenceLink` rule, now shared by the web and mobile Add forms and Capture. Capture: `CaptureContext.recurring/exceptions`, `CaptureDraft.occurrenceChoice` (key | 'none' | unset), `draftOccurrenceSuggestion`, `draftOccurrenceLink` (strong pre-ticked, weak never), issue `occurrence_unavailable` (stale, blocking), `toTxInput` adds `occurrenceRef`; UI `OccurrenceCheck` (web and mobile). `saveCaptured` refuses links to occurrences no longer open (`occurrenceStillOpenProblem`); duplicate links refused as before (`occurrenceRefProblem`).
- **[Owner rule, 9A] M1** Spent = recorded transactions dated today or earlier (posted and pending). Dated later = Planned: shown separately, never in Spent, Left or Over. `budgetSplit` (packages/data/reportsView.ts) → `buildBudgetView` (Budget web and mobile: "$X planned" per row, "Planned later this month: …" in the summary) and Ask's budget answer (planned as its own "Scheduled" fact, `ASK.budgetSpentRule`). Mobile Transactions totals now count recorded rows only, like the web (`TX_PLANNED_NOT_INCLUDED`). Forecast and Safe to Spend unchanged.
- **[Verified implementation] M2** `buildReportsView` categories: net, `purchasesCents`, `refundsCents`, share of purchases (`pct`, null without purchases), bars by purchases; `categoryTotals` reconciles with the month's spending. Web and mobile Reports show "Purchases $X · refunds $Y" per refunded category and "Purchases $X − refunds $Y = spending $Z".
- **[Tests changed on purpose]** Old expectations that encoded the defects were updated with hand-worked values: Ask `answers.test.ts` budget ($190 → $90 spent + $100 planned), Ask `boundary.test.ts` (allows the read-only `budgetSplit`), data `reports-view.test.ts` (Budget $305/$195 → $235/$265; shares of net → of purchases), mobile `budget-reports.test.tsx`, mobile `currency-transactions.test.tsx` ($305 → $235 + planned note), web `e2e/currency.spec.ts`.
- **[Verified]** New tests: capture `phase9a-occurrence.test.ts` (10: audit case, rejection, weak, two bills, no match, refund, already paid, stale at review and at save, duplicate in a batch), data `phase9a-spent-reports.test.ts` (7), mobile `capture-occurrence.test.tsx` (4, real encrypted store), web `e2e/phase9a.spec.ts` (2, real vault, linked vs unticked).
- **[Verified]** Full runs after the final change: shared 1,252 passed (1 skipped); mobile 202 passed; web Playwright 342 passed, 10 skipped, 1 failed (the known intermittent F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Lesson]** `-(x ?? 0)` produces −0 for a missing entry; use `0 - x` (as elsewhere in the codebase).
- **[Known limitation]** Linking needs the occurrence within the Add form's window (40 days before to 10 after the payment's date) and the existing eligibility rules (same account, amount equal for fixed bills, within 7 days or 20 days late when overdue). A payment outside them is not offered; Mark paid can still link it.

## Phase 9B (2026-11-22): Insights spending-changes performance (audit H2)
- **[Verified root cause]** `buildSpendingView` (packages/insights/src/spending.ts): (1) `spendingAccountRecords` copied each account's growing date list for every transaction (quadratic); (2) every payee group re-filtered all spending transactions, normalising each payee name each time (payees × transactions; the dominant cost: 5.7 s of 8.2 s at 20,100); (3) every category group re-scanned all transactions for each of up to 7 periods.
- **[Verified implementation]** One pass for the account records (append, same lists and order); payee keys computed once per transaction; one pass that buckets each spending transaction into the (non-overlapping) compared periods and adds −amount to the total, its category (split parts to theirs) and its payee: the same integer additions `periodTotals` / `spendingByCategory` made, so sums are exact. Groups are still built from the whole history in first-appearance order (same tie-breaks, same output for any rules). Evidence lists come from the target period's transactions. Detection rules untouched.
- **[Verified]** Exact equality with the Phase 6D–9A implementation, frozen verbatim as `packages/insights/test/fixtures/spending-reference.ts` (test-only), via deep equality of the whole view: Phase 6D fixture at 5 dates, sample data, two-currency workspace, empty workspace, generated histories (`fixtures/large-history.ts`: 5 accounts incl. archived and EUR, a card with a missing month, ~300 skewed payees, splits, refunds incl. later-month, transfers, income, adjustments, pending) at 300 / 2,100 (5 dates) / 10,000 / 20,100, session and saved states (matching, '*' and changed fingerprints), and rule variants (thresholds off, 1 month of history, few shown, 12 months). `spendingAccountRecords` identical (also used by Unusual activity).
- **[Measured, Node, this container; `npm run bench:insights`]** before → after: 2,100: 787 → 12 ms; 10,000: 4,365 → 40 ms; 20,100: 8,186 → 63 ms (×66, ×110, ×129). Account records at 20,100: 224 → 1.3 ms. Chromium (scratch bundle): 2,100: 587 → 6.4 ms; 10,000: 2,950 → 27 ms; 20,100: 6,172 → 51 ms.
- **[Decision] No Web Worker:** copying 20,100 transactions to a worker (`structuredClone`) costs 35 ms in Chromium (64 ms Node), most of the 51 ms it would move off the main thread, plus protocol, cancellation and stale-result handling. The existing deferral (computed just after the screen paints) is kept. **Mobile:** React Native has no Web Workers; background JS threads need native modules (e.g. worklet runtimes) and a development build: not introduced. Hermes is slower than V8 (unmeasured here: needs a device).
- **[Verified implementation]** `spendingViewCached` (identity-keyed WeakMap on the transactions array + accounts, categories, today, base currency, states object, rules; ≤4 entries per array): used by the web and mobile Insights hooks and Ask's spending-change answer, so Ask reuses the screen's result for the same records; any saved change makes new arrays, so a cached view never outlives its records and workspaces never share entries.
- **[Tests]** `spending-equivalence.test.ts` (6), `spending-cache.test.ts` (4, incl. Ask answers equal to the reference and updated after a change). Benchmark: `packages/insights/bench/spending.bench.ts` with `vitest.bench.config.ts` (`npm run bench:insights`; not part of `npm test`; asserts nothing about time).
- **[Verified]** Full runs after the final change: shared 1,262 passed (1 skipped); mobile 202 passed; web Playwright 342 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Superseded by 9C]** ~~Unusual activity (`buildUnusualView`) is now the slow part of the Insights screen on very large histories: ~2.1 s at 20,100 generated transactions (Node). Same patterns: growing-array copies per payee/category (unusual.ts lines building `payees` and `cats`), `findPossibleDuplicates` and `purchases.filter` per recent purchase. A follow-up phase can apply the 9B approach with the same frozen-reference equivalence method.~~ Done in Phase 9C.

## Phase 9C (2026-11-22): Unusual activity performance
- **[Verified root cause]** `buildUnusualView` (packages/insights/src/unusual.ts): (1) duplicates: the engine's `findPossibleDuplicates` scanned every transaction of the currency for each recent purchase, normalising each payee with regexes per comparison (≈300–400 ms of the cost at 20,100); (2) large: each recent purchase filtered every purchase for its payee and sorted that history twice (median, MAD); (3) new payee: each recent purchase filtered every earlier purchase and built a month set; (4) frequency: growing-array copies when grouping by payee and category.
- **[Verified implementation, performance only]** Per currency: each purchase's position and a per-payee list (one pass); duplicates answered from an index by account + date + amount (kept in `txs` order, as the filter returned them) with each payee normalized once; large: the payee's list only, and its earlier amounts kept sorted as recent purchases are taken in date order, with `isLargeOutlierSorted` (median read from the sorted list; absolute deviations merged from both sides of the median instead of sorted again) and no statistics when fewer than `minHistory` earlier purchases (the rule can't flag those; "enough history" set exactly as before); new payee: earlier purchases = the prefix before the purchase's position (purchases are sorted by date and id, ids unique), "new" = the payee's first purchase is this one, distinct months before each position counted once, the earlier list built only for a new payee; frequency: lists appended, not copied. Rules, thresholds, texts, evidence, ids, fingerprints and ordering unchanged; `isLargeOutlier` unchanged (still exported).
- **[Verified]** Exact equality with the Phase 6E–9B implementation frozen verbatim (`test/fixtures/unusual-reference.ts`, using the frozen Phase 6D helpers): Phase 6E fixture at 5 dates, sample data, two-currency and empty workspaces, generated histories (`fixtures/unusual-large.ts`: the 9B generator plus injected duplicates incl. different/same bank ids and "separate" marks, large first purchases, outliers, a last-month burst, scheduled items linked and named-like, a split purchase) at 300 / 2,100 (5 dates, several seeds) / 10,000 / 20,100, reversed input order, session and saved states (matching, '*', changed fingerprints); all four kinds of finding are present in the data; `isLargeOutlierSorted` = `isLargeOutlier` on 3,000+ random and edge-case histories.
- **[Measured]** Node (`npm run bench:insights`; noisy, 3 runs): 2,100: ~35 → ~13 ms; 10,000: ~430–625 → ~55–63 ms; 20,100: ~2,100–2,900 → ~145–205 ms. Chromium (scratch bundle): 2,100: 32 → 11 ms; 10,000: 393 → 44 ms; 20,100: 2,965 → 114 ms. Remaining cost at 20,100 (Node, per section): payee normalisation for purchases ~33 ms (regex, once per purchase), the Phase 6A recurring detection Unusual calls internally ~24 ms, the first-purchase percentile sorts ~22 ms, sorting by date and id ~13 ms, duplicates ~12 ms, large ~14 ms; nothing quadratic left.
- **[Measured] The Insights screen** runs three separate main-thread tasks after it paints (repeated payments, spending changes, unusual activity). Chromium at 20,100: ~20 ms, ~50 ms, ~114 ms (the longest single pause ≈114 ms, down from ~3 s); at 10,000: ~9, ~22, ~44 ms. Phones (Hermes) not measured.
- **[Verified]** Full runs after the final change: shared 1,269 passed (1 skipped); mobile 202 passed; web Playwright 342 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Open]** Unusual activity calls `detectRecurringPayments` itself although the screen has just computed it (≈20–24 ms at 20,100): a shared identity cache, like `spendingViewCached`, could remove that duplicate; not done (Phase 6A detection out of scope).

## Phase 9D (2026-11-22): locale-safe amount input (audit H3)
- **[Verified root cause]** `parseAmountInput` removed every comma (and every space) before parsing, so "12,50" (what a comma-decimal system keyboard produces) was saved as $1,250.00 and "12 50" as $1,250.00. Seven mobile fields use the system decimal pad; every web amount field and the shared balance parsing used the same function.
- **[Decision]** No locale detection: Clarity has no locale module on mobile (no expo-localization; Hermes `Intl` unverified without a device) and formats amounts the same everywhere. Instead an explicit rule (docs/calculation-rules.md "Typed amounts"): accept a separator only when it has one reading; refuse ambiguous ("1,250") and malformed input with a message; never guess. No dependency added.
- **[Verified implementation]** packages/shared/src/money.ts: `parseAmountDetailed` / `parseSignedAmountDetailed` (cents or a reason: empty, invalid, ambiguous, with `AMOUNT_INVALID` / `AMOUNT_AMBIGUOUS`), `parseAmountInput` / `parseSignedAmountInput` delegate (same API, null when refused), `amountInputNote` ("Read as $12.50" / the reason / nothing). `parseBalanceEntry` returns the ambiguity message for unclear balances. Web: `AmountInput` shows the note (with `aria-describedby`; role alert for errors); the web Budget field shows the reason in a toast. Mobile: `src/ui/AmountNote.tsx` under Add account and Update balance, reserve, scheduled amount, Budget editor (reason in its error line), What-if amount and new amount, Capture draft amount, onboarding pay and bill. The mobile Add Transaction keypad and Afford keypad only produce "." and are unchanged.
- **[Verified]** Tests: shared `amount-input.test.ts` (9: the brief's cases, ambiguity messages, malformed, negatives, safe-integer limit, notes; the old parser frozen in the test proves every plain/dot-decimal and US-grouped input keeps its meaning; the only changed readings listed), mobile `amount-locale.test.tsx` (6: note; Add account, Update balance, reserve, Budget and Capture save behaviour), web `e2e/phase9d.spec.ts` (2: Add Transaction, Budget). Existing tests unchanged and passing.
- **[Changed meaning, deliberate]** "1,250" (one comma, three digits) is now refused as unclear instead of read as $1,250.00; "1.250,00" and "12,50" are now accepted.
- **[Verified]** Full runs after the final change: shared 1,278 passed (1 skipped); mobile 208 passed; web Playwright 344 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Needs a device]** Which decimal key the iOS/Android `decimal-pad` shows in a comma locale, and how pasted text arrives, can't be verified here; the parser accepts either key.

## Phase 9E (2026-11-22): mobile foreground idle lock (audit M4)
- **[Verified root cause]** Mobile only locked on return from the background (`shouldLockOnResume`); while the app stayed open nothing timed inactivity, so an unattended open phone stayed unlocked indefinitely. The web already had an idle timer.
- **[Verified implementation]** `apps/mobile/src/state/activity.ts` (last-input time, guard, pure `idleTimeoutMs` / `idleRemainingMs` / `idleExpired`); `session.tsx`: root `View` capture handlers (touch start/move) mark input, one `setTimeout` per unlocked non-demo session while active, re-timed on setting change, cleared on background/lock/unmount; the resume check also locks when foreground idle time has run out; input after the timeout locks and is held back. `Field.tsx` `Input` marks typing. `WorkspaceStore.whenSettled()` (packages/data) lets the idle lock wait for a save already under way. Preferences wording changed to the web's label, "Lock automatically after", with a hint naming both rules.
- **[Decision]** Returning to the app is not input (time away counts as idle). Timeout = the Auto-lock minutes exactly (setting validated 1–240; invalid values fall back to 1 minute). Demo: no idle lock (unchanged behaviour, matches web). No new dependency, no native module.
- **[Verified]** `apps/mobile/test/idle-lock.test.tsx` (18 tests on the real SessionProvider and encrypted store, Jest fake timers): exact timeout, reset by touch/typing, non-input changes, setting change, single timer and cleanup, late input after sleep, unlock starts fresh, background/return (existing 5-minute and setting rules, idle-plus-away, iOS inactive), repeated events lock once, key and data cleared, saved rows unchanged, in-flight save waited for, passphrase, recovery-key and biometric unlocks, demo. Mutation checks: removing the timer, the save wait, the resume idle check or the touch guard each fails at least one test.
- **[Verified]** Full runs after the final change: shared 1,278 passed (1 skipped); mobile 226 passed; web Playwright 344 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Lesson]** RNTL 14: `render`, `unmount` and `fireEvent` are async; await them. An un-awaited `act()` left later renders unflushed and made following tests read a stale tree.
- **[Superseded by Phase 9F]** ~~The manual lock and the return-from-background lock call `store.lock()` without waiting for a save in progress.~~ Fixed in 9F for every mobile lock path.
- **[Needs a device]** Touch capture inside native modals, sheets and scroll views; VoiceOver/TalkBack activations; screen-off/wake AppState sequences.

## Phase 9F (2026-11-22): save-safe locking across all mobile lock paths
- **[Verified audit]** Mobile lock paths before 9F: manual Lock (session `lock()` → `store.lock()` inside a `setPhase` updater, immediate); return from background (same `lock()`, immediate); idle (9E: `whenSettled()` then `store.lock()`; a write could start in the gap); leaving the demo (`store.lock()` directly); Delete data (`store.wipe()`: adapter wipe then `lock()`, no wait). Restore and unlock only run while no workspace is open. Also found: passphrase change, recovery-key reset, create/remove recovery key and backup export used the master key across awaits **outside** the write queue, so even a waiting lock could not see them, and a lock mid-way could re-wrap a zeroed key.
- **[Verified implementation]** `WorkspaceStore`: `serialize()` runs every write and key operation one at a time (counted while running); `lockWhenSettled()` sets `closing` at once (new and already-queued-but-not-started operations refused with "Locked", `exportMasterKey`/`copyMasterKey` refused), locks synchronously when nothing runs, otherwise locks right after the running one settles; same promise for repeat calls; never rejects. `wipe()` waits the same way. `exportBackup` is one queued operation (inner `applyNow`, no self-wait). Mobile session: one save-safe `lock()` for manual, idle and return; `locking` state keeps the app-switcher cover up while waiting (`_layout.tsx`); `exitDemo` uses `lockWhenSettled`. `store.lock()` (immediate) is unchanged and still used by the web.
- **[Decision]** Waiting is bounded only by the storage write itself; no artificial timeout (a timeout would mean clearing the key mid-write or showing the lock screen while the key is still held). Operations requested after a lock starts fail rather than run.
- **[Verified]** `packages/data/test/save-safe-lock.test.ts` (8): immediate lock when idle; regression proof that plain `lock()` mid-save encrypts with a zeroed key while `lockWhenSettled` never does (key bytes checked at every encryption); new writes and key ops refused; queued-not-started refused; repeat requests lock once; failed save; passphrase change waited for (new passphrase and recovery key work); backup export no deadlock; wipe waits. `apps/mobile/test/save-safe-lock.test.tsx` (7): manual lock immediate when idle; manual, return-from-background and idle lock during a held write (covered, key kept, then locked, save kept, drafts and data cleared); several triggers lock once; failed save; demo. 9E idle tests (18) unchanged and passing. Mutation checks: an immediate key clear in the session lock fails 9 mobile tests; removing the store's `closing` block fails or hangs the store tests.
- **[Verified]** Full runs after the final change: shared 1,286 passed (1 skipped); mobile 233 passed; web Playwright 344 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.

## Phase 9G (2026-11-22): save-safe locking across all web lock paths
- **[Verified audit]** Web paths that cleared the key before 9G: session `lock('manual')` (Lock button ×2 in App.tsx) and `lock('idle')` (15 s interval + `visibilitychange` check), both `store.lock()` inside a `setPhase` updater; `exitDemo` (`store.lock()`); test-mode `resetTestData` (`store.lock()` then adapter wipe); `wipe` (`store.wipe()`, already waiting since 9F). Settings › Restore while unlocked replaced the store without closing the old one. No `beforeunload`/`pagehide` handler exists; none added.
- **[Verified implementation]** `apps/web/src/state/session.tsx`: one save-safe `lock()` (same shape as mobile 9F: `lockWhenSettled`, immediate when idle, `locking` state otherwise, one lock per operation, lock reason kept); while `locking`, the provider renders a "Locking Clarity…" status (loading-screen classes) instead of the app; `exitDemo` and the replaced store after a restore use `lockWhenSettled`; `resetTestData` uses `store.wipe()`. No web code calls `store.lock()` now. Store and mobile unchanged.
- **[Decision]** Unmount the workspace while waiting (rather than an overlay): nothing decrypted stays in the DOM and keyboard shortcuts and focus can't reach it. No cross-tab coordination: each tab holds its own key; revision check already guards concurrent writes.
- **[Verified]** `apps/web/e2e/phase9g.spec.ts` (7, production build, real vault): the test wraps the page's `SubtleCrypto.encrypt` to hold or fail an encryption and checks every imported AES key for all zeros. Covers Lock idle (no waiting screen), Lock during a save, idle lock during a save (reason shown), tab hidden + repeated visibility events + return while waiting, passphrase change during a pending lock (new passphrase works, old refused), failed save, two tabs. Mutation check: an immediate `store.lock()` in the web lock fails 5 of 7. Store-level behaviour is covered by the 9F `packages/data/test/save-safe-lock.test.ts` (not duplicated).
- **[Verified]** Full runs after the final change: shared 1,286 passed (1 skipped); mobile 233 passed; web Playwright 351 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Limit]** Closing/reloading a tab: no lock runs and `beforeunload` can't wait; the key dies with the page and an IndexedDB transaction commits or aborts whole.

## Phase 9H (2026-11-22, read-only audit): multi-tab session security — FAIL
- **[Verified defects]** (scratch probes: two stores over one storage, plus Chromium two-tab): (1) a stale tab's key operation wrote its old vault record back, reverting another tab's passphrase change (reproduced in the browser); (2) the same revived a removed or replaced recovery key; (3) a key operation in a stale tab after a restore elsewhere made the device's data unopenable with any secret; (4) after Delete data, Dexie silently reopened (recreating an empty database), a stale tab could write its vault record back or leave records encrypted with the old key that broke the next new workspace; (5) stale tabs kept showing decrypted data after a delete or restore elsewhere. Record saves were already safe (revision check). No cross-tab mechanism existed.
- **[Decision]** Fix in storage (atomic checks), with messages only as an early warning; manual-lock propagation left as a separate decision.

## Phase 9I (2026-11-22): cross-tab key-slot and workspace integrity
- **[Verified implementation]** `packages/data/src/adapter.ts`: `WorkspaceIdentity` (exact vault record + generation), `WorkspaceChangedError` (`deleted` / `replaced` / `changed`), `workspaceChange`, `canonicalJSON`, `slotsFingerprint`; adapter calls `loadGeneration`, `createWorkspace`, `ensureGeneration`, `saveVaultMetaIf`, guarded `writeRowsIfRevision(…, workspace)`, `replaceAll(…, generation)`. Implemented in MemoryAdapter, DexieAdapter (one rw transaction each; `versionchange` → adapter refuses all later calls, no silent reopen) and SQLiteAdapter (exclusive transactions). `WorkspaceStore`: generation per store (new on create/restore; legacy workspaces get one at unlock); all key-slot writes via `saveKeySlots` (compare-and-write); record saves, reload (before and after reading) and `wipe` check identity; `invalidate` → save-safe `lockWhenSettled` + one `invalidated` event; queued `revalidate()`; `workspaceRef`; `key-slots-changed` event with the replaced slots' fingerprint.
- **[Verified implementation]** Web session: on `invalidated` → `lock('elsewhere')` (lock screen reason, or welcome notice if no workspace is left; a closed adapter is replaced); BroadcastChannel `clarity-workspace:<db>` messages `{v, kind, vaultId, generation, slots}` sent after key-slot changes, restore and delete; a tab locks only on an exact match (non-demo); re-check on visibilitychange/focus/pageshow/resume. Mobile session: locks on `invalidated` (its 9F lock now tracks "already waiting for this store" instead of `isClosing`, so a self-invalidated store still reaches the lock screen).
- **[Decision, conflict noted]** The 9I brief asked that every key operation in a stale tab be refused; the existing 8B decision and test (`recovery-reset.test.ts`, "uses the key slots as stored now") let a recovery-key reset in an older tab replace a passphrase set elsewhere. Kept 8B: the reset reads the stored slots, needs the current recovery key, and is compare-and-write in the same generation, so it cannot revive anything revoked. Owner may revisit.
- **[Verified]** Tests: `packages/data/test/cross-tab.test.ts` (22), `apps/web/e2e/phase9i.spec.ts` (9, production build, two real tabs; "no message" tabs have BroadcastChannel removed), `apps/mobile/test/sqlite-identity.test.ts` (2). Mutation checks: no key-slot compare (MemoryAdapter) 8 store tests fail; no identity check on record saves 4 fail; generation ignored 3 fail; no reload identity check 1 fails; no key-slot compare in DexieAdapter fails the browser reversion test; generation ignored fails the browser restore test.
- **[Verified]** Full runs after the final change: shared 1,308 passed (1 skipped); mobile 235 passed; web Playwright 360 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Limit, superseded by Phase 9K]** ~~Delete from an unlocked store: identity check then delete is not one transaction (IndexedDB deletion can't be).~~ Phase 9J reproduced the resulting races; Phase 9K made deletion one conditional transaction (`wipeIf`) and removed the web database deletion. The other 9I limits still apply: Manual/idle lock still per tab. A hidden or frozen tab shows its last data until shown again or idle-locked.

## Phase 9J (2026-11-22, read-only audit): cross-tab delete race — FAIL (web)
- **[Verified defects]** Web Delete data checked identity (two read transactions) and then deleted unconditionally: overwrote the slots of whatever vault was stored, deleted it, then `Dexie.delete`. Reproduced: C1 (Chromium) a restore in tab B during A's delete was destroyed; R1/R2 (store level) a restore, or a new workspace after a third tab's delete, landing between A's check and deletion was destroyed; C3 (Chromium, no race) a stale lock-screen erase destroyed a workspace restored elsewhere (lock-screen erase had no identity at all); C4 (Chromium) an interrupted delete left 29 records + generation + revision with no vault record, and the next new workspace could not be unlocked. Mobile: no race (single process); the two-statement delete had the same interrupted-delete exposure in theory.

## Phase 9K (2026-11-22): atomic conditional deletion and interrupted-delete recovery
- **[Verified implementation]** `StorageAdapter.wipe()` replaced by `wipeIf({ vaultId, generation })` (`WipeExpectation`, `wipeMismatch`, `storedWipeExpectation` in packages/data/src/adapter.ts): one transaction checks the stored vault id and generation and removes key slots (overwritten first), vault record, generation, revision and all records, or throws `WorkspaceChangedError` and changes nothing. MemoryAdapter (one synchronous step), DexieAdapter (one rw transaction over meta + rows; **no `Dexie.delete()`**; the emptied database stays), SQLiteAdapter (one exclusive transaction; the file is removed only after the commit). `createWorkspace` clears leftover records/generation/revision in its own transaction when no vault exists. `WorkspaceStore.wipe()`: 9F wait, then `wipeIf` with its own identity; refusal invalidates the store (save-safe); concurrent calls share one promise.
- **[Verified implementation]** Sessions: the `locked` phase carries `workspace` (vault id + generation captured when the lock screen was entered: from storage at startup/exit demo/after "changed elsewhere", from the store on a lock). `session.wipe()` returns `'deleted' | 'changed'`; ready → `store.wipe()`; locked → `adapter.wipeIf(phase.workspace)`; on refusal the lock screen shows reason `erase-refused` ("Nothing was erased: … This is what is on the device now.") for what is there now, or the welcome screen with "Nothing was erased here: the data … had already been deleted …". Mobile moves the biometric-key removal after a successful delete. Test-mode reset uses the stored identity. Web UI texts (lock-screen erase, Privacy Center) now say "deletes all of its data from this browser" instead of "deletes the database".
- **[Changed test, by requirement]** `apps/web/e2e/app.spec.ts` "delete all data crypto-shreds and returns to welcome" asserted the `clarity` database no longer exists; the brief requires removing `Dexie.delete()`, so it now asserts no meta keys except the device id and no records remain (stricter about content).
- **[Verified]** Tests: `packages/data/test/conditional-delete.test.ts` (14), `apps/mobile/test/sqlite-identity.test.ts` (+4: refusal, rollback on a failed write, delete + onboarding, leftover cleanup), `apps/web/e2e/phase9k.spec.ts` (8: C1, restore right after a delete with a held-deleteDatabase trap, C3, stale lock screen vs created / already-deleted workspace, normal lock-screen erase, C4 debris, failed transaction). `test/fakeSqlite.ts` now honours `DELETE FROM meta [WHERE key = …]` in `runAsync` (as real SQLite does). Mutation checks: no identity check in MemoryAdapter `wipeIf` → 8/14 store tests fail; no debris cleanup at create → 1 fails; no identity check in DexieAdapter `wipeIf` → C1, C3 and the created-after test fail; unconditional `Dexie.delete()` restored → the restore-right-after test fails on data loss (the restored workspace is gone).
- **[Verified]** Full runs after the final change: shared 1,322 passed (1 skipped); mobile 239 passed; web Playwright 368 passed, 10 skipped, 1 failed (the known F1 dark focus-ring test, untouched); lint, typechecks, web build and mobile bundle export pass.
- **[Limit]** Logical deletion + crypto-shred, not forensic erasure; old bytes may remain in storage files until reused or compacted. The lock-screen identity is read as generation, vault record, generation (retried until both generation reads agree), so it is a consistent pair; if the workspace vanishes in that instant the startup fallback records `generation: null`, which makes a later erase refuse rather than delete another workspace.

## Phase 9L (2026-11-23, read-only consolidated audit, 8B–9K): PASS WITH LIMITATIONS
- **[Verified]** No critical/high finding. 8B recovery-key reset judged safe (needs a recovery session, the current recovery key checked against the stored slots, compare-and-write in the same generation; refused after removal, rotation or restore elsewhere). Scratch probes N1–N12 (store) and Chromium probes; full suites unchanged.
- **[Verified finding M1]** Own Settings › Restore while the old store was found replaced (e.g. a visibility recheck) could leave the tab on "Locking Clarity…" over the restored workspace (1 run in 5 in Chromium). Fails closed.
- **[Verified finding F1]** The F1 dark focus-ring failure was test timing: it measured the row's box-shadow before its style applied (transparent, parsed as black). Settled ring: 3.5:1 light, 6.8:1 dark. The light pass was an accident (transparent-as-black on white).
- **[Findings]** L1 erase dialog stuck busy after a non-identity failure; L2 legacy lock-screen erase refused after another tab unlocks (fails safe); L3 post-restore rewrite for older schemas not atomic (unreachable at schema 1); D1/D2 stale documentation.

## Phase 9M (2026-11-23): restore lifecycle race, focus-ring test timing, documentation
- **[Verified implementation]** M1: the web session's waiting cover is tied to a store (`lockingFor`); it shows only while that store is the current workspace. A lock of a store that is no longer current still completes (key cleared after its operation, 9F) but cannot cover, replace or explain anything about the current workspace (`stillCurrent` checks before showing a lock screen or a notice). `pendingLock` is a set (one lock per store; one store's completion no longer clears another's marker).
- **[Verified]** M1 regression `apps/web/e2e/phase9m.spec.ts`: deterministic (old store's save held via WebCrypto encrypt, the restore held via decrypt before anything is replaced, a real cross-tab message from tab B): (1) own restore with the old store locking → restored workspace shown, not covered, unaffected when the old lock completes, the old save not written; (2) a genuine replacement by tab B during A's restore → A's later restore wins and is shown; B locks on its next recheck. Both FAIL on the pre-9M session code (stuck cover), PASS after.
- **[Limit]** A restore's "replaced" message names the workspace that was stored when the restore started; a tab that restored something else in the meantime is caught by its next recheck or write (storage check), not by the message.
- **[Verified]** F1 test (`phase5a3.spec.ts`) now waits until the ring's computed colour is non-transparent and stable across two animation frames, and composites the ring's own alpha (a transparent ring measures ~1:1, not 21:1). Measured 3.50 light, 6.80 dark; threshold 3:1 unchanged. Mutations: ring rules removed → light and dark fail; dark focus token #2A3A5C → 1.24 → fails.
- **[Verified]** L1: the erase dialog shows "Nothing was deleted: … Your data is unchanged. Try again …" (role alert) and re-enables its button after a non-identity failure; no automatic retry; identity mismatches keep the 9K explanation. Tests (Settings and lock screen, plus mismatch) fail on the pre-9M dialog, pass after.
- **[Verified]** Full runs after the final change: shared 1,322 passed (1 skipped); mobile 239 passed; web Playwright 374 passed, 10 skipped, 0 failed (F1 light and dark now pass); lint, typechecks, web build and mobile bundle export pass.
- **[Docs]** D1 (this file, 9I limit) marked superseded by 9K; D2 (`docs/security.md` 8B "Atomic") now describes the compare-and-write transaction.

## Phase 9N (2026-11-24, read-only release-readiness audit)
- **[Verified, production fetch]** Production (`clarity-budget-vzhu.onrender.com`) runs build stamp `a0f115a` (Phase 5A.3), 45 commits behind e68fb64: every 5B–9M change, including all 9E–9M security fixes, is undeployed (H4 open). Served headers: Render's HSTS (`max-age=315360000; includeSubdomains; preload`), nosniff, Referrer-Policy, X-Frame-Options DENY, COOP; no CSP header (meta CSP only) and no Permissions-Policy, because Render does not read `public/_headers`.
- **[Verified]** Open: M3 touch targets (186 distinct sub-24 px controls), M5 mobile Transactions (search only; no account/category filters; categories can't be renamed), L1 Home recent rows use the base currency, L3 README stale ("Phase 1"), L4. No public Privacy Policy/Terms page, no support contact, no custom domain; native bundle ids are `app.clarity.budget.dev`, no `eas.json`. Resolved and re-checked: H1, H2 (Insights ≈333 ms at 20k transactions, Node), H3, M1, M2, M4 (Node tests only), F1.
- **[Verdict]** Controlled web release after deploying e68fb64 and adding the missing headers; public web release needs Privacy/Terms, support contact, domain, name review; native unverified.

## Phase 9O (2026-11-25): production security headers (config) and unknown remote branch
- **[Verified implementation]** `render.yaml` (both sites): `Content-Security-Policy` = the build's meta CSP plus `frame-ancestors 'none'` (identical to `_headers`), quoted in YAML because the value contains ": "; `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`. Existing headers kept. HSTS deliberately not added (Render already sends a stronger one). The meta CSP stays (other hosts; both policies apply, they are identical apart from frame-ancestors).
- **[Verified]** `apps/web/e2e/headers-config.spec.ts` (5): configuration (both sites, existing headers, same as `_headers`, header CSP = meta CSP + frame-ancestors only, no `'unsafe-inline'`/`'unsafe-eval'`/wildcards/network sources) and the app run with that exact policy served as response headers (route interception on the local preview): vault creation (Argon2id wasm), onboarding, CSV import (worker), Insights, What-if, Ask, Reports, Settings, backup download, demo, service worker: no CSP violations, no console errors; another page cannot frame the app. Mutations: removing `'wasm-unsafe-eval'` fails the app test; removing `frame-ancestors` fails the config and framing tests. Removing `data:`/`blob:` from img-src broke none of the exercised flows (left unchanged: existing policy).
- **[Not verified]** The live headers: they take effect only after an authorized Render deployment, then must be fetched and checked.
- **[Verified, GitHub API]** Remote branch `claude/compassionate-volta-umntsp` (442145e): one commit by another Claude Code session (`session_01M9ew4nm1XqzrCJykYeB15U`), 2026-11-17, parent a0f115a (1 ahead of remote phase-1, 0 behind), no pull request, changes only PROJECT_MEMORY.md: records that the old intermittent mobile Jest failure was the Argon2 crypto self-test exceeding Jest's 5 s default (all Argon2 tests already set 60–120 s), and marks the "[Open] Mobile jest failed twice" note superseded. That note is not in local phase-1 (it still says "[Open]"). Left untouched; owner decision whether to bring the note over and delete the branch.

## Phase 9P (2026-11-26): multi-currency Home recent rows (L1) and target size (M3)
- **[Verified implementation] L1** `recentRowCurrency(t, accounts, base)` (packages/data/homeView.ts): a recent transaction's amount is shown in its own account's currency, never converted, the same rule as Transactions (`accounts.get(t.accountId)?.currency ?? base`); a missing account record falls back to the base currency; archived accounts keep theirs; a transfer is listed once from the sending account, in its currency. Used by web and mobile Home. Integer cents unchanged.
- **[Verified] L1 tests** `packages/data/test/home-recent-currency.test.ts` (3), `apps/mobile/test/home-recent-currency.test.tsx` (1), `apps/web/e2e/phase9p.spec.ts` (2, 390/1440). Mixed fixture, hand-written: −€25.00, −$45.00, €400.00, $500.00, +€50.00, +$20.00. Mutation (always base currency) fails the shared and mobile tests.
- **[Verified] M3 audit method** Each sub-24 px control measured by its EFFECTIVE hit area (element + positioned ::after/::before, or its wrapping <label>), excluding content inside closed <details> (Chrome keeps layout boxes for it), and accepted only under a verified exception: spacing (24 px circle test) or inline. The 9N figure (186 distinct) counted raw boxes: most were already ≥24 px effective (phone ::after hit areas, `label.check-hit`) or spaced.
- **[Verified] M3 fixes** (real failures, mostly at 768 px, where the phone hit areas no longer apply): `.btn-link` min-height 24 px (Transactions payee buttons, Low point date links); Budget category-name buttons min-height 24 px; Settings Rename/Archive 22→24 px boxes (icons unchanged); `.insight-why summary` line-height 24 px (Low point "Show the N items in date order", 205×22 at 390 px).
- **[Verified] Remaining undersized, each under a verified exception** `.paid-toggle` "Paid this month" (≥250×22, spacing); `.why` icon buttons 22×22 above 760 px (spacing; on phones a 40×40 hit area); Transactions header sort buttons 43–56×22 (spacing); "View transactions" link 104×15 (inline in a sentence, and spaced). Automated check at 320–1440 px, light and dark, details closed and open; not a full WCAG conformance claim.
- **[Verified]** Full runs after the final change: shared 1,325 passed (1 skipped); mobile 240 passed; web Playwright 384 passed, 10 skipped, 0 failed; lint, typechecks, web build and mobile bundle export pass. `render.yaml` and `_headers` (9O) unchanged.
- **[Verified]** `e2e/phase9p.spec.ts` M3 tests: no undersized control without a verified exception and no horizontal overflow on 12 pages at 390/768/1440, both themes, details closed and open; the disclosure is 24 px tall and opens with the keyboard with a visible focus ring.


## Phase 9 follow-up audit (2026-11-27, read-only): real IndexedDB compatibility and old-tab transition
- **[Verified, Chromium, isolated scratch profiles]** a0f115a → a3c9272 → a0f115a on the same origin and the same real IndexedDB: the candidate opens a production vault with every record byte-identical and the same figures; adds the `generation` meta key, one `stsSnapshots` row per day and `insightStates` rows; production keeps those byte-identical, includes them in its backups, and the candidate reopens without locking out. A candidate backup restores in a separate profile. IndexedDB schema `version(1)` unchanged; SCHEMA_VERSION 1 on both.
- **[Verified] Service worker (production config, vite-plugin-pwa `autoUpdate` + `injectRegister: 'script'`)**: the generated worker calls `skipWaiting()` only on a `SKIP_WAITING` message, which the app never sends. A deployed version waits until EVERY tab/window of the origin is closed; reloading the only tab keeps the old version; the "A new version is ready" banner never appears in practice (`update.spec.ts` only simulates `controllerchange`). Consequence: within one profile, tabs are all-old or all-new (mixed only for tabs not controlled by the worker, e.g. a hard reload).
- **[Verified] Old-tab hazard (pre-existing in a0f115a, identical with two production tabs)**: an a0f115a tab saves the vault record without any check (`saveVaultMeta`); after another tab replaces the workspace (restore, or delete + create), a passphrase change in the stale tab overwrites the new workspace's key slots and makes it unrecoverable. a3c9272 tabs are protected (9I) and lock themselves; no candidate-side change can fence a0f115a tabs short of an IndexedDB version bump (breaks rollback). Mitigation was operational: close every Clarity tab before and after the deploy.
- **[Superseded 2026-12-22: approved and built, see "Web updates switch on"]** ~~Make updates activate (send `SKIP_WAITING` on Reload) with a test of a real version switch.~~

## Controlled production deployment (2026-11-27)
- **[Verified]** Authorized fast-forward push a0f115a..a3c9272 to remote `phase-1` (no force, branch only, no tags pushed). Render (via GitHub deployments) 8111909784 `clarity-budget` and 8111909800 `clarity-budget-test`: success. Production serves build a3c9272 with CSP (incl. `frame-ancestors 'none'`), Permissions-Policy, nosniff, X-Frame-Options DENY, Referrer-Policy, COOP and Render's HSTS. Live checks: same-origin requests only, no financial text in requests, no CSP violations, cannot be framed. 97/102 repository specs passed against production; the 5 failures were environmental (a localhost-only host assertion; Node-side fetches blocked by the session proxy). Rollback reference a0f115a (deployments 7814503352/7814503357).
- **[Not verified]** The test site (`clarity-budget-test.onrender.com`; hostname blocked by this session's proxy), real devices, Safari.

## Phase 10A (2026-11-27): visual foundation — readability, identity, motion (local only)
- **[Confirmed decision]** Readability first; one design system (tokens in packages/design-system, shared with native); no new dependencies (the existing CSS motion system was extended; no animation library). Rules in `docs/design-language.md`. Phase "10A" here is this visual phase; the service-worker activation work is paused.
- **[Verified implementation] Tokens** fontSize xs 13, sm 14, md 16, lg 18, xl 24, title 26, xxl 34, heroCompact 44, hero 48; matching lineHeight (18/20/24/24/30/32/40/48/52); body line-height ratio 1.5. Text tertiary #4E5C71 (light, was #5E6C80) and #9AA7BC (dark, was #8593A9): every text grey ≥ 5.5:1 on bg, bgElevated, surface, surfaceMuted and surfacePressed (tests). Native `type` follows (hero 44/48, title1 26/32, body 16/24, footnote 14/20, caption 13/18).
- **[Verified implementation] Components** cards: hairline, no resting shadow, 24 px padding (20 ≤ 900 px, 16 ≤ 360 px); 24 px between cards, 32 px after the page heading; card titles 18/24; figure labels 14 px/500 (no 12 px bold labels); key figures 24/30; list rows ≥ 56 px; table headers 13 px secondary, Reports total row 16 px (`tr.group.total`); hints and callouts 14/20; Budget phones: "left" leads (16/600), the budget input is a quiet filled field; primary buttons lose the coloured glow; empty-state titles 18 px; Transactions totals stay on one line on phones.
- **[Verified implementation] Motion** `Money animate` fades a value in only when it CHANGES (never on first render, never counting); page change 220 ms / 4 px; stagger capped at 135 ms; press feedback 80 ms on `.btn`, list rows and transaction rows; `<details>` open/close with natural height where `::details-content` is supported; reduced motion keeps everything instant.
- **[Lesson]** Larger type exposed two layout margins the tests guard: the phone unlock button sat 0.7 px into the keyboard area (fixed by tightening `.auth-sub` spacing on phones), and the What-if phone layout had never applied its `padding: 0` because `table.data td` was more specific (fixed with `table.whatif-stack td`). When raising type sizes, run the full layout suites at 320–390 px.
- **[Not verified]** Native app screens on devices (unit tests and bundle export only); Safari's disclosure animation; screen-level redesigns (Home figure consolidation, Planning, Insights, Reports chart axis, navigation) are later phases.

## Phase 10B (2026-11-27): Home hierarchy and navigation (web, local only)
- **[Confirmed decision]** Presentation and navigation only: no calculation, data, route, shortcut or storage change. Rules in `docs/design-language.md` (Home, Navigation).
- **[Verified implementation] Home** reading order = DOM order on every width: Safe to Spend (the only hero figure; caption, low point, "not included", Can I afford this?, Why this number?) → Accounts (each spendable account and card, then the Current recorded balance at 18 px and the card total owed; the engine's `currency` warning shown beside them when accounts in another currency exist) → What happens next (a sentence relating its period to Safe to Spend's: "Through {month end}, the end of this month. Safe to Spend looks further, through {horizon}" or "…the same period…"; month-end and month low at 24 px with Why; next income as a line, not a card; the chart) → Upcoming → Insights / Needs attention / Recent. ≥ 1081 px: Safe to Spend and What happens next form one panel (grid areas 'sts bal' 'sts up' 'fore up'; the forecast is pulled up by the gap and shares the outline); tablets 'sts bal' 'fore fore' 'up up'; phones one column. The separate Next income card is gone (it repeated the Upcoming paycheck); the section is named "Accounts" (its heading), the figure keeps its name.
- **[Verified implementation] Navigation** Sidebar: Add Transaction first; Home, Transactions, Budget, Planning, Reports; a labelled "Tools" group (Insights, Ask Clarity, Clarity Capture, Import Statement); Settings, privacy chip and Lock at the foot; an accent bar grows in beside the current item. Phones: Home, Transactions, +, Budget, Planning, More (slots sized to their 13 px labels, each ≥ 44 × 44; below 350 px icons only with names kept); More = Reports, Insights, Ask Clarity, Clarity Capture, Import Statement | Settings, Privacy Center, Lock.
- **[Lesson]** Measuring two boxes with separate `boundingBox()` calls right after load can straddle the entrance animation's first frame (sections are offset 4–12 px for one frame even with reduced motion): measure in one `evaluate`, or wait for `document.getAnimations()` to finish.
- **[Updated tests, same strength]** Expectations that encoded the old structure were updated to the new one: phase8f (More order), redesign (Budget is a tab), v5tablet (Accounts fills the height beside Safe to Spend; desktop panel arrangement), phase3/phase4b2 (Accounts beside Safe to Spend), phase3c/phase4b2 (region "Accounts"), phase10a (key 24 px figure checked on month-end; the recorded balance is 18 px, checked in phase10b).
- **[Not verified]** Native app (unchanged), real devices, Safari.

## Phase 10C (2026-11-27): visual-first direction — brand surface, Budget, Transactions (web, local only)
- **[Confirmed decision, owner]** New direction from an owner-supplied reference (a third-party finance UI used for inspiration only; nothing copied): communicate with numbers, bars and short labels; a confident brand blue; light content surfaces; far fewer words. Staged: 10C = shell + Budget + Transactions; the other screens follow in later phases. Rules in `docs/design-language.md` ("Phase 10C").
- **[Verified implementation] Tokens** `brand` #1E47B5 / dark #17337A, `onBrand`, `onBrandMuted` (#D2DAF0 / #C3CDE1), `onBrandNegative` #FFA39A; tests: on-brand text ≥ 7:1, muted ≥ 4.5:1, negative fill ≥ 3:1 (both themes). Added to the shared ColorScheme (native unaffected apart from the type).
- **[Verified implementation] Shell** desktop sidebar on the brand surface (white text, lighter current item with a white marker, white Add button, white focus ring). `PageHero` (`ui/PageHero.tsx`, `.hero-band`): a screen's title, controls and its one headline figure (34/40) on the brand blue; full-bleed on phones (≤ 900 px), a panel on wider screens. Green/red text is not used on blue; meaning stays in labels and signs.
- **[Verified implementation] Budget** header: Left to spend / Over budget, "$X spent · of $Y", a bar with a labelled Today mark, the engine status. Cards: Budgets (budgeted only), Not budgeted (every category with spending + its total), then categories with no budget and no spending in one disclosure. Removed from the screen: the intro sentence, the "small mark" sentence, "per month", group headings; the planned rule moved behind "How spending is counted" (the planned total line stays). `BUDGET_UI` strings unchanged (shared with native).
- **[Verified implementation] Transactions** header: Spending (headline), Income, Net and one scope line ("N recorded transactions · period", plus filtered / planned not included / in CUR). Phones: Search, Filters (sheet; count of active filters) and Select (checkboxes only in select mode) on one row; rows gain the category icon. Desktop: sortable table, filters inline. Removed: the duplicate "N transactions in Month" subtitle and "Totals for".
- **[Process lesson]** Never rebuild `apps/web/dist` while a Playwright run is in progress: both use the same build folder and the reused preview server, which silently mixes versions. The first 10C baseline attempt was invalidated this way and stopped; the baseline is the Phase 10B final run on 24cd3f5 (409 passed).
- **[Updated tests, same strength]** phase2 (shorter scope text), phase3a (enter select mode first), phase10a (title measured as `main h1`), redesign (exact heading "Budget"). Product fix found by motion.spec: only one `.month-body` per screen (the header uses `.hero-month`).
- **[Open, next phase]** Home, Planning, Insights, Reports, Settings, Ask and Capture still use the light page header (inconsistent with Budget/Transactions on phones); Planning and Insights remain text-heavy; Transactions filters wrap to two rows at 768–1080 px; the native app is unchanged.

## Phase 10D (2026-11-27): direction B "Statement" across the web app + dash-free copy (local only)
- **[Confirmed decision, owner]** After the owner judged 10C "still ugly and AI-made", I ran the `design-taste-frontend` skill's audit (it is scoped to landing pages, so only its type/colour/card/"AI tell" rules applied) and built two working prototypes on the real Home screen in the scratchpad: A "Ink" (Geist, monochrome, no cards) and B "Statement" (Manrope, one blue statement panel, white groups on a neutral ground). The owner chose **B**; this supersedes the 10C blue sidebar and full-width header band. Rules: `docs/design-language.md` ("Phase 10D").
- **[Verified] Audit tells found in 10C**: system/Inter type; 51 card containers all alike; icons on tinted tiles; outlined status chips; dot separators; a few visible em/en dashes; the blue-slab-plus-white-cards template look (the owner's own reference image is that genre).
- **[Verified implementation]** Manrope (`@fontsource-variable/manrope` 5.3.0, approved with direction B; faces declared in `styles/fonts.css`, Cyrillic Extended left out because the build inlines it as `data:` and the CSP `font-src 'self'` blocks it). Tokens: bg #EDF0F4 / #0A0D13, surface #FFFFFF / #141922, radius control 10 / card 16 / dialog 20; web font stack Manrope first. Body weight 500, figures and titles 700. White sidebar (accent marks the current page). `PageHero` = neutral page head + `.statement` blue panel; Home's Safe to Spend card is the statement; separate from What happens next. Lists: glyph icons without tiles, inset dividers. Status words as plain coloured text.
- **[Verified implementation] Copy**: visible em/en dashes removed in engine/Ask/Insights/web/native strings ("…on Jan 1, not included", "Tight: it dips…", "…, not counting …", "(no date)", "No date", ranges "Nov 1-13" and "Oct 1 to Nov 13", "$10.00 to $20.00, typically …"). Parsers still accept dashes in typed input. Tests updated with the same rewrites (incl. the frozen Insights reference copy, which must mirror the source's labels).
- **[Lesson]** A typeface change moves layout: two tests caught it (a 20 px line box too small for Manrope; chart label boxes computed with Inter constants). The chart now measures its labels with canvas in the page font (`ForecastChart.textWidth`, line box from `--fs-xs`).
- **[Open]** Planning and Insights remain text-heavy; Reports chart has no amount axis; the native app keeps its own look (tokens shared, screens unchanged); Inter is still listed in apps/web/package.json though unused (removal is a separate dependency change).

## Phase 10E (2026-11-27): Planning and Insights in direction B (local only)
- **[Confirmed decision, owner]** "Redesign Planning and Insights the same way" as Budget/Transactions in 10D: neutral page head, one blue statement with the headline figure, white groups, fewer words. Rules: `docs/design-language.md` ("Phase 10E"). Supersedes the 10D [Open] note that these two screens were text-heavy.
- **[Verified implementation] Planning**: the statement is the low point of the chosen scope (`buildLowPointExplanation`, computed once in Planning and passed to `LowPointPanel` as `v`): `plan-low`, `plan-low-date`, `plan-today`, Through. Below zero → "Projected below zero" and `onBrandNegative`. A card scope has no statement (no lowest balance; signed card balances on the blue would mislead). The panel dropped its duplicated headline and `LOW_SOURCE` line. Visible: scope chooser, card/shortfall notes, `timeline-scope` (incl. "Next after …, not included"). In *About this forecast*: `tl-what`, `LOW_SOURCE`.
- **[Verified implementation] Insights**: statement counts = likely + possible repeated payments, spending cards, unusual cards (dismissed not counted); "None" and no zero row when empty; one qualification on the blue. Intro/boundary in *How Insights works*; `spending-intro` / `unusual-intro` in *How this is compared*.
- **[Lesson]** Don't move real qualifications (scope chooser, card note, "not included") into a disclosure just to shorten a screen; only explanations of method go there. And `PageHero` actions must keep a screen's own action wrapper (`plan-actions`), or phone layout tests (equal-width buttons) fail.
- **[Verified] Checks**: lint, typecheck (root, web, mobile), shared tests 1,331 passed, full Playwright 422 passed / 0 failed / 10 skipped (new `e2e/phase10e.spec.ts`; `low-point.spec.ts` now asserts the statement), mobile jest 240 passed, mobile export OK, web build OK. Before/after sheets (a85edbf vs 10E) in the session scratchpad only. Not verified: Safari, physical devices.

## Phase 10F (2026-11-30): "Tiles and Glass" (local only)
- **[Confirmed decision, owner]** "Take ideas from this [two Dribbble-style finance shots]; the app still looks AI created; use Apple Liquid Glass." Rules: `docs/design-language.md` ("Phase 10F"). Supersedes the 10D colours, radii and Home layout; the one-statement-per-screen rule and copy rules stay.
- **[Verified implementation]** Tokens: neutral greys (bg #EEEEF1, text #111216, tertiary #565A64 / dark #A8ABB5), electric blue brand #1F28C9 / #2A33C7, radius control 14 / card 24 / dialog 28. CSS layer "Phase 10F" at the end of `base.css`: glass material (web approximation, solid fallback for `prefers-contrast: more`, `prefers-reduced-transparency`, no backdrop-filter), pills, ink primary, 34 px titles, `.group/.group-head/.tile`. `Money splitCents` (smaller cents, text unchanged). Home: titles above tiles, account tiles, metric tiles, Upcoming tucked stack (`.up-stack`, `.up-card.front`), round glass Ask/Capture on phones.
- **[Confirmed rule kept]** Phase 3C finding 9: the phone tab bar stays ≥ 90 % opaque (glass blur and edge on top). Supporting figures in Accounts/Upcoming stay ≤ 18 px (phase10b). Content width unchanged (sidebar floats inside its 232 px column).
- **[Rejected from the references]** savings targets, streaks, motivational claims, card freeze/Add Money: not features of Clarity, or they'd remove qualifications.
- **[Lesson]** Shrinking cents (0.62 em) can go under the 13 px floor when a figure is fitted to a narrow tile: floor is `max(13px, 0.62em)`. A class named `card` on an inner element picks up the global tile style (use `is-card`).
- **[Open]** Native app: no glass yet (`expo-glass-effect` needs dependency approval + device testing). Reports and What-if still need screen-level rework. Safari rendering of `backdrop-filter` not verified here.

## Phase 10G (2026-11-30): the owner's Moonsight look + iOS conventions (local only)
- **[Confirmed decision, owner]** Moonsight (moonsight2026.pages.dev) is the owner's own app; use its look with the Apple conventions. Approved: Schibsted Grotesk package, Today/Tomorrow date buttons, More moved from the tab bar to the phone top bar. Owner disliked the numbers font: numbers now use Apple's system face (SF Pro on Apple devices) with Inter elsewhere. Rules: `docs/design-language.md` ("Phase 10G"). Supersedes 10F.
- **[Verified implementation]** Tokens = Moonsight palette (accent darkened to #2F57D9 / lightened to #8EA6F2 for contrast), radii 12/20/28, web font stack Schibsted Grotesk; `--font-num` for figures. CSS layer "Phase 10G" at the end of base.css. App: phone `.appbar` (wordmark, Ask, Capture, More), `nav.tabnav` holding `.tabbar` (4 tabs) + `.fab` Add. Home: statement without a box, chips, small-caps group titles, account and Upcoming lists with icon squares (`CategoryIcon` sets `data-cat`). Settings nav: icon squares. AddTransaction: `.date-chips` (Today, Tomorrow, the date input). `ui/fit.ts` `fitChars` for headline length buckets.
- **[Lesson]** In Chromium, a page-wide custom property switched by a media query (e.g. `:root { --fs-headline }`), and also `container-type` on the headline panel, briefly kept desktop styles after a resize, so overflow tests failed intermittently. Sizes are now set on the elements per media query, long amounts use length buckets (`[style*="--chars: 13"]`), and the headline row has `overflow-x: clip` for the resize moment; phase10g.spec checks that no headline is cut off once settled.
- **[Lesson]** Schibsted Grotesk's tabular figures widen commas and points badly ("$2 , 421"); numbers therefore use a different face, not tnum in Schibsted.
- **[Open]** Category grid in Add Transaction (shown in the prototype) not built: Clarity has more categories than a 9-tile grid and many tests use the Category select; proposal for a later phase. Native app unchanged (tokens shared). SF Pro rendering verified only by design (no Apple device here).

## Phase 10H (2026-11-30): native iOS look, Inter throughout (local only)
- **[Confirmed decision, owner]** After rejecting the Moonsight build ("does not convince": too much on screen, templated, fonts, colours/icons) and an over-simplified prototype ("too vague and empty"), the owner said the fuller native iOS prototype "looks better"; for type the owner chose Inter (option 6 of six free fonts; Essonnes Headline needs a paid self-hosting licence, Adobe Fonts would break the local-only promise and CSP). Rules: `docs/design-language.md` ("Phase 10H"). Supersedes 10G.
- **[Verified implementation]** Tokens: iOS palette with greys/blue adjusted to keep the contrast tests (≥ 5.5:1 greys, ≥ 4.5:1 accent); radius card 22; web font stack Inter first; `--font-num` Inter; Schibsted package uninstalled. Home: new order (sts, outlook, upcoming, accounts, budget glance via `buildBudgetView`); `.up-date` blocks; account icons removed. CSS layer "Phase 10H" at the end of base.css.
- **[Lesson]** Hiding the phone wordmark with the 1 px clip technique left a focusable 1×1 link, which failed the WCAG 2.2 target-size check (phase9p). Hide non-essential links with `display: none`, never clip them.
- **[Lesson]** A blanket `.card { box-shadow: none !important }` also removed the Capture box's focus ring (it is a card); focus styles must be restated after such rules.
- **[Lesson]** Converging on taste: big swings between "too much" and "too empty" came from guessing; side-by-side options (fonts) and asking what exactly is off worked better.
- **[Open]** Native app unchanged (tokens shared). Reports/What-if not reworked. Category grid in Add Transaction still a proposal.

## Phase 10I (2026-11-30): the "runway" direction and the glass tab bar (local only)
- **[Confirmed decision, owner]** After Copilot and Rocket Money screenshots, the owner rejected a version that looked "too much like Copilot" and approved the "runway" prototype ("looks a lot better"), then asked for a better tab bar that hides on scroll down, keeps Add visible, is liquid glass and can be dragged left/right to choose a tab; "Go ahead" to build it. Rules: `docs/design-language.md` ("Phase 10I"). Supersedes 10H.
- **[Confirmed decision, owner]** Avoid Copilot's signatures: no centred title in a saturated band, no pill tabs in the header, no raised $ sign, no uppercase tinted category pills, no TOTAL SPENT/INCOME/NET strip.
- **[Verified implementation]** `ui/Runway.tsx` (marks from `upcoming` + `upcomingLater`, cash and not skipped, within Safe to Spend's period; low point = `sts.lowPoint`; aria sentence), `ui/TabBar.tsx` (lens, pointer drag after 8 px, release picks the nearest tab and suppresses the click, hide on scroll with rAF, show on focus/path change), Transactions split-bar summary, Home order sts → upcoming → accounts → budget → outlook (phones), Recent category dots. Tokens: runway palette. CSS layer "Phase 10I" at the end of base.css. Tests: `e2e/phase10i.spec.ts`.
- **[Superseded decision]** Phase 3C finding 9 ("tab bar at least 90 % opaque") is replaced by a contrast rule of equal intent: every tab label ≥ 4.5:1 against the bar fill composited over the background, a card, the accent and body text (`tabLabelWorstContrast` in `e2e/helpers.ts`). The fill is 86 % in both themes to meet it.
- **[Lesson]** Tab links start a native link drag on mouse/pen press-and-move, which cancels the pointer; the bar prevents `dragstart` and sets `-webkit-user-drag: none`.
- **[Lesson]** `box-shadow: ring, var(--x)` is void when `--x` is `none` (dark mode), dropping the whole declaration; don't compose shadow lists from a variable that can be `none`.
- **[Lesson]** Headline panels became padded cards again (36 px narrower on phones), so phone headline sizes dropped to min(50 px, 12 vw) with 34/28 px length steps (fits 252 px).
- **[Open]** Native app: tokens are shared, so its colours changed with the palette; its layout and tab bar were not reworked and were not visually checked. The drag and hide-on-scroll were tested in Chromium with a mouse only; touch on real iOS/Android and Safari not verified.

## Phase 10J (2026-12-01): colour and charts (local only)
- **[Confirmed decision, owner]** From three reference apps the owner shared, the owner chose "All" of: coloured category circles, a "Where it went" ring, budget progress rings, and last-7-days bars; after the prototype: "That looks way better". Not taken: the solid blue header band (conflicts with the 10I rejection of a coloured band), pastel goal cards (Clarity has no goals feature). Rules: `docs/design-language.md` ("Phase 10J").
- **[Verified implementation]** `buildWeekSpending` and `buildSpendingShare` in `packages/data/src/reportsView.ts` (engine `spendingByCategory` only; base currency; bars/shares are purchases, totals are spending = purchases − refunds, matching Reports; unit tests `packages/data/test/phase10j-charts.test.ts` incl. a refund case and agreement with `buildReportsView`). Web: `ui/WeekBars.tsx`, `ui/SpendingRing.tsx`, `.cat-icon.cc` circles (Transactions, Recent, Budget, ring list), Budget row ring (`.bring`, phones only; the bar stays for assistive technology). CSS layer "Phase 10J". E2E `e2e/phase10j.spec.ts`.
- **[Superseded]** 10I Recent category dots → circles; 10H/10I "plain grey glyph" category icons → coloured circles (tests updated).
- **[Lesson]** The phone budget-row layout first set the category button to 24 px, failing the Phase 3A 40 px phone touch-target test; keep 40 px.
- **[Lesson]** `.ring-mid span` also matched the Money component's inner span and shrank the figure; scope label rules with `>`.
- **[Confirmed decision, owner]** "Do not share colours": `categorical` now has 24 per theme and `categoryColorFor(i, scheme)` generates unique colours past that; `categoryColorIndex` no longer cycles (`i`, was `i % 8`). Tests: design-system uniqueness/contrast incl. generated colours; e2e checks all 22 default categories differ in both themes. Mobile Reports uses `categoryColorFor`.
- **[Confirmed decision, owner]** "Keep budget first": "Where it went" sits after the Budgets and Not budgeted lists.
- **[Open]** Colours follow category position (reordering changes them). Mobile app layout not reworked for 10J.

## Phase 10K (2026-12-01): 12 default categories (local only)
- **[Confirmed decision, owner]** "Do not record too many categories, take the most famous" → asked: fewer default categories for new setups (chosen over "fewer in the charts only"). New workspaces get 12 spending categories: Groceries, Dining out, Transport, Shopping, Entertainment, Health, Rent & mortgage, Utilities, Internet & phone, Insurance, Subscriptions, Other (+ Paycheck, Other income). Dropped from the defaults: Coffee, Fuel, Personal care, Gifts, Travel, Loan payments, Fees & interest, Education, Kids & family, Pets. Ids and names of the kept ones unchanged (exact terminology).
- **[Verified implementation]** Existing workspaces are untouched (no migration; their categories stay). Import (`KEYWORD_RULES`) and Capture (`CATEGORY_WORDS`) rules list ids in preference order and use the first the user has (coffee → Coffee else Dining out; fuel → Fuel else Transport); a rule matching only missing categories suggests nothing. `PreviewContext.categories` is now required so import never suggests a category the user lacks (before 10K it could, with ids not in the user's list). Transfer fees still file under "Fees & interest" only if it exists.
- **[Verified implementation]** Sample data: coffee purchases → Dining out, fuel → Transport; budgets merged (dining 180, transport 180; total still 960.00, left still $720.75). Hand-checked test values updated (Where it went: Dining out 50.10 = 3%, Transport 48.20 = 3%; 4 idle categories; 5 budgets).
- **[Open]** Existing workspaces still show their older categories; trimming them is a separate decision (not requested).
- **[Confirmed decision, owner]** (after reviewing screenshots) Fix 2: Health was green like income → the palette now has no greens/teals (≥ ΔE 30 from `positive`; test in design-system), vivid colours first for the 12 defaults, greys last (Rent had become a dull grey ring). Fix 3: on phones the low-point date goes on its own line (the "·" separator hidden there; text unchanged for tests and screen readers). E2E in `phase10j.spec.ts`.

## Phase 10L (2026-12-01): the mobile app in the new design (local only)
- **[Confirmed decision, owner]** "Update the mobile app to match the new design." Rules: `docs/design-language.md` ("Phase 10L").
- **[Verified implementation]** `apps/mobile`: `src/ui/Screen.tsx` (Wash, TopActions, kicker/title), `Card` restyle (+ `cardShadow`, `SectionTitle`), `src/ui/CatCircle.tsx` (`useCategoryColors`), `src/ui/Charts.tsx` (Runway, WeekBars, SpendingRing, BudgetRing), `src/state/tabBar.ts` (`nextHidden`, `nearestTab`, store), `app/(tabs)/_layout.tsx` (glass capsule, lens, PanResponder drag, hide on scroll, Add), Home reordered, Transactions summary, Budget moved to `app/(tabs)/budget.tsx` (a tab; removed from More). Tests: `test/phase10l.test.tsx` (8 new, hand-checked values) and updated home/navigation/budget tests; 248 pass.
- **[Verified, browser preview]** The Expo app renders on the web (`expo export --platform web`, react-native-web already a dev dependency) for screenshots. Touch-emulated (CDP) checks in Chromium: finger scroll hides the tabs and Add stays; scroll up brings them back; dragging the lens from Home to Budget and letting go opens Budget.
- **[Lesson]** react-native-web's `AccessibilityInfo.isScreenReaderEnabled()` always resolves `true`, so in the browser preview the tabs never hide (by the screen-reader rule); preview checks patched the exported bundle only, never the app.
- **[Lesson]** `p.clock.setFixedTime` in Playwright freezes JS animations (Animated uses time); don't fix the clock when checking animation.
- **[Lesson]** Hiding a chart from screen readers must not hide its words: the ring's centre total was first hidden with the drawing (caught by a test).
- **[Open]** Not run on a real iPhone or Android device: Liquid Glass/blur rendering, PanResponder drag feel, haptics and safe areas need device checks. Add Transaction sheet, Planning, Insights and Settings screens only inherited the new cards and wash (not reworked).
- **[Confirmed decision, owner]** (after screenshots) "Fix both": the mobile sample-data note is now a banner at the top of each page with Exit demo (`DemoBanner`, `state/demo.ts`; as the web), replacing the pill that floated over content above the tab bar; headline figures show smaller grey cents (`Money splitCents`: Safe to Spend, Budget left, Transactions income/spending, as the web). 2 tests added (250 pass).

## Phase 10M (2026-12-01): Balance by day, two paychecks, table-card look (local only)
- **[Confirmed decision, owner]** "Show me how much my bank account should have" on any day, from the transactions entered (e.g. open on Dec 15 → that day's balance). "Add 2 different paychecks (mine and my wife's), let me choose when each comes; the app calculates all future paychecks." The EveryDollar screenshot is for **UI only, not features**. Weekend default: "Keep the date, the customer can change that if he needs later."
- **[Verified implementation]** `packages/data`: `buildBalanceDay` (`balanceDay.ts`), `nextPaydays` and `previewScheduleDates` (`paydays.ts`), `budgetRingSlices` (`reportsView.ts`); all reuse engine results (accountBalance, postedBalance, cashHistory, buildDailyLedger, expandOccurrences, applyWeekendRule). Web: `/balance` (`features/BalanceDay.tsx`), Home "See by day", Planning "Balance by day" + "Next paydays" + "Add paycheck", schedule preview in the scheduled-item dialog, Budget month dropdown and Planned/Spent/Left ring tabs. Mobile: `app/balance.tsx`, the same entries, `DayChips` (any two days for twice a month), onboarding "Add another paycheck" (`pays` list), ring tabs.
- **[Confirmed rule]** A balance before an account's opening date is "Not known", never estimated (same rule as cashHistory). Future days are projections from Planning (estimates labelled) and only through the Planning window; past and today are recorded balances, posted and pending apart.
- **[Verified]** Tests with hand-checked values: data 15 (`phase10m-*.test.ts`), web e2e 5 (`e2e/phase10m.spec.ts`), mobile 8 (`test/phase10m.test.tsx`). Mobile browser-preview screenshots at 390 px.
- **[Lesson]** In Playwright, `page.goto('/balance')` loses the demo session; navigate inside the app. After a viewport resize, poll the layout width (Chromium briefly keeps the old one).
- **[Lesson]** Phone card titles must stay short when a column label sits at the right; long titles wrapped both (fixed: "The days before" / "Until then", the account name at the right).
- **[Open]** Not checked on a real iPhone/Android or in Safari. Paydays are shown for income items only; a paycheck going to a different account is supported by the schedule but the Balance by day "cash" headline counts spendable accounts only.
- **[Confirmed decision, owner]** "The introduction should ask how much is in the bank account today." Onboarding's first question is now "How much is in your checking account today?" with "Today, <weekday, date>" above it and "Balance by day starts from this amount." (web and mobile). **[Verified]** onboarding opens the account on today (`createAccount` → `openingDate: ctx.today`), so the question matches what is saved; the field label "Current checking balance" is unchanged.
- **[Decision]** Web Planning: "Balance by day" is a link on the forecast summary card, not a third header button (a third button broke the header's designed two-button layout at 390 px; caught by `v3planning.spec.ts`).
- **[Confirmed decision, owner]** (asked what the Visa Card was) Credit cards are **not** listed on Balance by day: a card balance is money owed, not money in the bank. Paying the card shows as the payment leaving the account it is paid from (e.g. Nov 25 "Card payment −$253.41" in checking). Cards stay in the app only so card purchases and the card payment are forecast correctly; the app has **no debt-management features** (still out of scope). `buildBalanceDay` lists checking, savings and cash only; a card id passed as the focus falls back to the first spendable account.

## Phase 11 (2026-12-01): Budget First redesign (owner-approved spec; local only)
- **[Confirmed decision, owner]** Direction B "Budget First" for every screen; spec: https://claude.ai/artifact/1hJr4MnFF8uWWmVxAqnMFL (prototype + every screen). Two earlier rounds rejected: A/B/C "Minimal / Financial Control / Balance Timeline" ("too generic, too focused on charts, too much like other apps"), then "Everyday / Budget First / Complete Picture" (owner picked Budget First).
- **[Confirmed decisions, owner]**
  - Tab order Home · Transactions · Budget · Planning · Reports.
  - Move off Home: runway → Planning; "This week" → Reports; "What happens next" → the bills and income checklist.
  - Keep the 10I liquid-glass tab bar exactly ("remember it was restyled"), with Add as the separate glass button beside it.
  - Dark styles "Dim" (default) and "OLED" ("easy on the eyes" and "very dark").
  - Headline cents smaller but the same colour ("same color smaller size").
  - Every interface word in English, using the existing terms.
- **[Verified implementation] 11A:**
  - Tokens: Light, Dim (the `dark` export), `oled`, `darkScheme()`, `iconMuted`; `radius.card` 18.
  - Optional `settings.darkStyle` ('dim' | 'oled'; missing = Dim, so no migration), validated in `updateSettings` (theme validated too).
  - Preferences "Dark style" control on web and native; web `data-dark-style`; native `ThemeProvider darkStyle` and `useTheme().oled`.
  - No wash, no group shadow, OLED hairline; same-colour cents in both Money components.
  - Reports is a tab (native `app/(tabs)/reports.tsx`; web phone bar shows 5) and is removed from More.
  - Tests: tokens (+OLED, iconMuted, CSS), data `phase11a-dark-style.test.ts`, mobile `phase11a.test.tsx`, web `e2e/phase11a.spec.ts`; existing navigation and cents tests updated to the new rules with equal strictness.
- **[Lesson]** The spec draft's secondary grey (#6C6F77, about 5.0:1) failed the existing 10A rule (≥ 5.5:1 on pressed rows). The tests won; the greys are slightly darker. Check spec colours against the token tests before showing them.
- **[Lesson]** Five labelled tabs plus Add don't fit with equal widths at 375 to 390 px ("Transactions" clipped); size each tab to its label, as 10I did.
- **[Open]** Not checked on a device: OLED true black, the native Liquid Glass with five tabs, Dynamic Type at large sizes in the bar.
- **[Open, for 11D]** Web phones: on Reports the long description sits above the title (an older page-head rule puts `.sub` above `h1`, meant for the date line); fix when Reports is redesigned.
- **[Verified]** Web tab labels stay ≥ 13 px from 370 px (Phase 10A floor) with five tabs; a first try at 11 px was caught by `phase10a.spec.ts`. Native labels stay 12 pt as in 10L (may shrink to about 11 pt to fit; check on device).
- **[Verified implementation] 11B (Home, web and native):**
  - Order: Safe to Spend (+ Needs attention, first 2) · Budgets (pace bar + rows) · Bills and income · <Month> (checklist) · Accounts (+ recorded, month-end, lows, Balance by day) · Insights · Recent (3).
  - `buildMonthChecklist` (packages/data/src/monthChecklist.ts): done = Paid/Received/Skipped occurrences in the calendar month, expanded **through month end** (a bill paid early is "done", not lost); to come = `Dashboard.upcoming` up to month end. `recentTransactions(data, today, n)`; `RECENT_COUNT` 3.
  - Moved, unchanged: runway + cash chart → Planning "Cash over time" (web `CashOutlook.tsx` with the range control and next income; native card `cash-outlook`); "This week" → Reports (`report-week`, first).
  - Tests: data `phase11b-checklist.test.ts`; mobile `phase11b.test.tsx` (hand values: $720.75 left, 25% spent, 43% of November gone, 3 of 8 done, chart low $2,779.83 Nov 18); older Home tests moved to the new places with equal strictness (runway/week now asserted on Planning/Reports; warnings 2 + "5 more"; Recent 3, the other 3 currency rows checked on Nov 12).
- **[Lesson]** The Home rewrite first dropped the UPCOMING_NOTE qualification ("Nothing here is recorded until…"); caught while updating tests and restored on both apps. When moving or folding content, list every qualification string the old screen showed and check each still appears.
- **[Lesson]** Old global classes (`.up-wd`, `.sts-low::before`, `.acct-tile`, `.bal-rows`) leak into new markup; new Home uses `h11-*` names.
- **[Open]** Native Home not checked on a device (fold animation, tick hit areas, auto-fit of seven-figure balances).
- **[Lesson]** Never start a second Playwright run while one is still running (a "wait until the output file is non-empty" check fired early). Two runs share the CPU, run 4× slower and fail motion and timing tests that pass alone. Check `pgrep -f "playwright test"` first.
- **[Lesson]** The first web Home rewrite broke established type rules (hero 34 px on phones, 12.5 px legends, a 28 px tap target, no press feedback, no stagger). The older Phase 10A/10H tests caught each one. Keep those rules when restyling; change a rule only with a reason recorded here.

## Phase 12 (2026-12-01/02): combined design (owner-approved; Home, Reports, Edit history, rounded type)
- **[Confirmed decisions, owner]**
  - The combined direction: blue Safe to Spend card, pace chart with flag, budget rings, "In N days", category pills,
    Reports by week, merchant history.
  - The new figures: a day, budget pace, weekly spending with last-month comparison, merchant history.
  - A rounded font: Nunito on the web (new dependency `@fontsource-variable/nunito`, approved); system rounded on
    iPhone; Android keeps Inter (only iPhone was asked).
  - Pushing the four Phase 10M–11B commits (done: `phase-1` at 05b4573). Tag pushes were refused (403) by the
    session's GitHub access; tags are local only.
- **[Verified implementation]**
  - Data, `packages/data/src/paceView.ts`: `safeToSpendPerDay` (floor), `budgetPace` (Budget's own `budgetSummary`
    per day), `paceWords`, `weeklySpending`, `weeklyWords`, `merchantHistory`.
  - Shared: `relativeDay`.
  - UI: web `ui/PaceChart.tsx`, `ui/WeeklyBars.tsx`, `ui/MerchantHistory.tsx`; native twins in `apps/mobile/src/ui/`.
  - iPhone font: `font()` and `withFont()` in `src/ui/theme.tsx`, applied in `T`. React Native maps `ui-rounded` to
    `UIFontDescriptorSystemDesignRounded` (checked in RN source); never seen on a device.
  - Tests: data `phase12a-pace` (13), shared `phase12c-relative-day`; mobile `phase12b-font`, `phase12c`, `phase12d`;
    web `phase12c.spec`, `phase12d.spec`, and older Home tests moved to the new look with equal strictness.
- **[Lesson]** A comment claimed Inter renders ≈. Inter's bundled faces don't contain it; ≈ falls back to the system
  font. The font test caught it. Check glyph coverage before writing a fallback claim.
- **[Lesson]** Testids must be unique per screen: `report-month` already existed on mobile Reports; the new section
  is `report-by-week`.
- **[Lesson]** On the web, the sample data is rebuilt for "today", so a later clock date doesn't create a shortfall.
  Shortfall e2e tests use the onboarding setup (phase10b: $1,200 balance, $1,400 rent before payday).
- **[Lesson]** A "Why" component defined inside Home remounted on every render and lost focus return (11B). Keep
  components at module level.
- **[Lesson]** Native `Money` with `splitCents` coloured the cents from its `color` key only. A white `style` left the
  cents dark on the blue card. The native preview screenshot caught it (no test did). Cents now follow a `style`
  colour too, with a test that fails without the fix. Screenshot the native preview after colour changes.
- **[Open]** Not checked on a device: SF Pro Rounded rendering and weights, the pace chart and rings on iPhone,
  Nunito on Safari.
- **[Open]** "Without bills" for spending by week (the rent dominates week 1); ~~a "to review" queue for imported
  transactions~~ (done in Phase 22; captured ones are not included); Transactions desktop list with a detail panel (11C idea). All are proposals, not requirements.

## Phase 13 (2026-12-02): Budget and Transactions in the combined design (owner: "Push and do the budget and transactions")
- **[Verified implementation]**
  - Budget pace card on web and iPhone (current month only), with testids `budget-pace`, `budget-pace-chart` and
    `budget-pace-line`. The pace CSS is now shared via `:is(.home11, .h13-pace)`.
  - Category pills in Transactions: web phone rows and the desktop table (`.h12-pill` is global now); iPhone uses
    the shared `src/ui/CatPill.tsx`.
  - Tests: mobile `phase13.test.tsx`, web `phase13.spec.ts`.
- **[Confirmed]** The five Phase 12 commits were pushed with the owner's OK (`phase-1` at 0a14d27).
- **[Open]** Transactions desktop list with a detail panel: a proposal only. ("To review" was built in Phase 22.)

## Phase 14 (2026-12-03): Planning in the combined design (owner: "Now do Planning in the same style")
- **[Verified implementation]** Web and iPhone Planning: category-coloured tiles on scheduled items and timeline
  items (web small tiles use `.tl-cc`, not `.cc`, which is 40 px and broke the timeline grid); "In N days" after next
  dates (`item-next-when`), paydays (`payday-when`) and timeline day headers (`tl-day-when`). The old
  `.cat-icon { background: transparent !important }` rule needs `!important` overrides for new tile styles.
- Tests: mobile `phase14.test.tsx`, web `phase14.spec.ts` (390 and 1280 px, no sideways scroll).
- **[Needs verification]** iPhone look on a device (unit tests and bundle export only).
- **[Fixed bug, owner-reported]** Desktop Transactions' month row ("November 2026") was squeezed into the checkbox
  column: the global `.group` flex rule (Home sections) also matched `tr.group`. Now `.group:not(tr)`; Reports'
  total row had the same fault. Lesson: don't reuse generic class names across layout contexts. Test in `phase14.spec.ts`.

## Phase 16 (2026-12-04): BoardUI look + Animate UI motion, web (owner: "use BoardUi for a complete restyle", "I want you to use Animate UI", core slice)
- **[Confirmed decision]** Web gets BoardUI's look as a CSS layer (`apps/web/src/styles/boardui.css`, after `base.css`)
  and Animate UI motion (`@animate-ui/react`, `motion`, `radix-ui`; owner-authorised). Clarity's accent, meaning
  colours and category colours stay. Spec: `docs/design-language.md` "Phase 16".
- **[Verified implementation]** Highlight in **parent** mode for segmented controls and Budget tabs (children mode +
  asChild nests a copy of the button inside the button: rejected). Zoom/Slide wrap Clarity's own Dialog (Radix Dialog's
  scroll lock injects `<style>`, blocked by the CSP). Collapsible for Home folds and "About this forecast" (closed
  content is NOT in the DOM). `MotionConfig reducedMotion="user"` wraps the app.
- **[Superseded, for one figure]** 10A "never counting through other values": Safe to Spend now rolls (SlidingNumber,
  `Money roll`) at the owner's choice; exact value in `.sr-only` while rolling; all other figures unchanged.
- **[Superseded by Phase 16, web only]** Nunito (12B) → Inter; frosted-glass tab bar and dialogs (10F/11A) → solid
  white; blue Safe to Spend card (12C) → white card; 18 px groups → 12 px panels with one faint shadow; 34/41 page
  titles → 24/34; body 16 → 14 px; light ground #F2F2F7 → #F7F7F7; Dim #18191C/#232428 → #121212/#171717.
- **[Kept on purpose]** red Safe to Spend card on a shortfall (12C alarm); smaller headline cents (10F/11A); 13 px
  minimum text (10A; a first 11 px tab-label attempt failed the sweep and was reverted); Safe to Spend 64/50 px.
- **[Lessons]** Vite's CSS minifier drops an unprefixed `backdrop-filter` written after `-webkit-backdrop-filter`
  in the same rule: write only the unprefixed one. `html body .x` loses to base `.tabnav .tabbar` (0,2,0) when both
  are `!important`. A panel rule with `border … !important` kills `:focus-within` borders: re-add them.
- **[Verified implementation, 16b]** Phone bottom bar redone (owner: "looks cramped"): docked full-width BoardUI bar,
  Add floats above it (52 px, 14 px corners). Cause of the cramping: the floating capsule shared one row with Add, so
  five 13 px labels had ~4 px between them. CSS only (boardui.css); TabBar.tsx behaviour unchanged.
- **[Superseded by 16c]** the 16b docked white bar's look (owner: "It looks too basic").
- **[Verified implementation, 16c]** Owner chose option A + "Liquid Glass from Apple": floating glass dock (10 px inset,
  24 px corners, blur 24 px + saturate, 86 % fill; Dim 86 % #171717), glass lens pill, 56 px / 18 px Add. Solid under
  more contrast / reduced transparency (own `html body` rule, since base's fallback loses to boardui's !important).
  Fill opacity is a contrast decision, not taste: lower than ~86 % fails 4.5:1 for labels over black/white content.
  Verified in Chromium only (tests + screenshots 390/370/320, light and dark); real iOS Safari glass not verified.
- **[Verified implementation, 16c, current]** Reference = owner's screenshot of the iOS 26 App Store tab bar (not
  Reddit's: its screenshots could not be fetched here). Glass pill, gradient rim, light blur (12 px light / 8 px dark),
  veils 86 % white / 68 % ground, lighter lens pill, white current label + accent icon in dark, Add a glass circle.
  Superseded within 16c: 24 px-corner dock, 70 % dark veil, pale-accent current label. Lessons: contrast must include the
  lens under the current label (helper now layers it); `color-mix()` computes to color(srgb …), so measured label colours
  are written as rgb().
- **[Verified implementation, 16c plugin]** Liquid-glass plugin applied per owner ("go with your recommendation"):
  refraction ported (src/ui/liquidGlass.ts, MIT notice of liquid-glass-js kept) on the tab bar and Add; plugin rim
  recipe; our tint kept. **[Rejected]** plugin 6 % tint (fails 4.5:1) and app-wide coloured glow (changes every screen).
  Facts: inline backdrop-filter must be set with !important (boardui.css uses !important); engine-gated (Safari parses
  url() and paints nothing); detached under more contrast / reduced transparency. Bug fixed: in dark, the glass rules
  (`:root:not([data-theme='light']) …`) outranked the more-contrast solid fallback since 84ff4b3; fallback now uses
  `:root:not(#lg-solid)` and the dark test checks it. Refraction verified in Chromium only; Android device untested.
- **[Rejected]** Installing `@base-ui/react` (refused); `@animate-ui/cli animate all` (no-op for this codebase).
- **[Not done]** iPhone app keeps the Phase 12–14 look. **[Needs verification]** real devices / Safari.

## Phase 17 (2026-12-04): full UI pass, "Statement" direction (owner brief: Liquid Glass + boardUI + Animation; web)
- **[Confirmed decision]** Direction A "Statement" chosen after prototyping A and B on real screens: blue only on the
  Safe to Spend hero plus brand touches; other panels stay white so red/green status text keeps 4.5:1. Spec:
  `docs/design-language.md` "Phase 17". **Supersedes** the Phase 16 white Safe to Spend card (the red shortfall card stays).
- **[Verified implementation]** No logic, schema, security or shared-package changes; web CSS/TSX and copy only. No new
  dependencies (uses the already-approved motion / @animate-ui/react).
- **[Confirmed decision]** Qualifying text is never trimmed (Reports, Ask, Insights, Settings sync notice, forecast notes).
- **[Lesson]** Never `pkill -f "vite preview"` broadly: it killed a running Playwright suite's servers. Kill only your
  own port (`pkill -f "port 4180"`). Run the baseline in a clean worktree of the checkpoint tag.
- **[Lesson]** Gallery screenshots taken < 1 s after load can catch the Safe to Spend roll mid-way (looks smaller);
  the figure is 50 px in both themes. Wait ≥ 1.5 s.
- **[Resolved, see below]** `app.spec.ts` "keyboard: navigate, edit and delete in the table" failed in the baseline
  at the checkpoint (shortcut "2" did not reach Transactions in time).
- **[Verified fix]** Keyboard shortcuts could be dropped right after a dialog closed: `App.tsx`'s listener read
  `anyOpen` from a closure only replaced in an effect (after paint). It now reads a ref set during render. This was the cause of
  the flaky `app.spec.ts` keyboard and backup tests (shortcut "2"/"6"); 16/16 repeated runs pass after the fix.

## Phase 17b (2026-12-05): phone tab bar (web)
- **[Confirmed decision, owner]** "The bottom bar still doesn't convince me, also the words are not nicely inside the
  circle when chosen" → chose **B: icons + current name** (over A: all labels, wider tabs). Only the current tab shows its
  name, beside the icon, inside the lens. **Supersedes** the all-labels phone bar (10G/11A "labels ≥ 13 px from 370 px").
  Spec: `docs/design-language.md` "Phase 17b".
- **[Verified fix]** The lens could sit up to 1 px off its tab: `TabBar.tsx` used rounded `offsetLeft/offsetWidth` and
  only re-measured when the bar resized. Now sub-pixel rects, and every tab is observed (a font-weight face loading
  after first measure widened the current tab by ~0.5 px).
- **[Verified implementation]** Tests updated with equal strictness (`phase10b`, `phase11a`: the current name ≥ 13 px,
  unclipped; the others present as text) plus `phase17` "≥ 12 px clearance either side of icon+name in the lens".
- **[Open]** Native app tab bar unchanged; not device-tested.

## Phase 18 (2026-12-05): native app in the Phase 17 look
- **[Confirmed decision, owner]** "Go ahead with 1": bring the native app to the web's Phase 17 + 17b look. Spec:
  `docs/design-language.md` "Phase 18". **Supersedes** the native Phase 10L/11A tab bar (labels on every tab, Add
  beside the bar), the 18 pt / no-shadow groups, uppercase section titles and the long sample-data note.
- **[Confirmed decision]** The Phase 17 palette now lives in the shared tokens (was web-only CSS overrides). Shared
  token tests pin the new grounds (#F3F5F9 / #0C0F15 / #000) and check white on both hero ends ≥ 4.5:1.
- **[Verified fix]** Three Phase 17 web values broke existing token rules (third grey 5.3:1 on pressed rows, icon grey
  2.4:1, Dim second = third grey). Replaced on both apps with #545D6F, #808999 and #9AA2B1 (hand-checked: 5.6:1,
  ≥ 3.2:1, 5.5:1). Web test `phase10a` updated to the new exact colours.
- **[Verified implementation]** Mobile: 294 jest tests (new `phase18.test.tsx`: 11), typecheck clean (fixed 5
  pre-existing type errors in `phase15.test.tsx`: helper typed as the Promise), iOS/Android export OK. Browser preview
  (react-native-web, Chromium 390 px, light and dark): Home, Transactions, Budget render, no page errors. **Not**
  checked on a device or simulator.
- **[Open]** Native motion (screen fade, chart draw-in) and a menu-tier glass More screen are not done.


## Phase 18b (2026-12-05): web tab bar, full name and smooth motion
- **Owner feedback (confirmed, phone check V2–V4):** wants the full name inside the pill and smooth motion; V3/V4
  worked but felt "sloppy" / "not smooth". Owner suggested a smaller font: **declined, 13 px floor kept**; the
  widths are computed so the name fits instead.
- **Owner follow-up (confirmed):** "I want the whole name to appear always": the current tab's name is never hidden or
  clipped at any width (supersedes "names hidden under 370 px" for the current tab). At narrow widths the pill's side
  space shrinks to 6 px and, under 350 px, the bar's margins/padding shrink; other tabs stay ≥ 44 px down to 320 px.
- **Mistake not to repeat:** a measuring script that only checked "clipped" missed tabs overflowing the bar at 320 px;
  always check that the tabs stay inside the bar too (now in phase18b spec).
- **Verified implementation:** `apps/web/src/ui/TabBar.tsx` computes tab widths (current = 16+24+6+name+16, others
  share the rest, ≥ 44 px); the lens equals the current tab. One curve cubic-bezier(0.32, 0.72, 0, 1) for lens,
  widths, name, bar hide and Add; no overshoot anywhere in the bar (tested). **Supersedes** 17b lens behaviour.
- **Lesson:** an overshooting curve and mismatched durations read as "sloppy" on a phone even when tests pass; check
  frame-by-frame motion (phase18b spec), not only end states.
- **Needs verification:** owner re-check of V2–V4 on the iPhone (Safari). Native bar not changed yet.

## Phase 18c (2026-12-05): web tab bar shows every name
- **Owner decision (confirmed):** "I want the name to always appear, on All of them, not when choosing it". Supersedes
  17b option B (icons only) and 18b's current-name-only layout. My earlier reading ("always" = at every screen width,
  current tab only) was wrong; when the owner says "always", check whether they mean every tab.
- **Verified implementation:** icon above name on all five tabs (12 px, below); widths from each name (+8 px a side, ≥ 44 px,
  shrinking to 2 px a side at 320 px); tabs no longer clip (overflow visible) so glyph edges are never trimmed.
- **Owner decision (confirmed):** "maybe make the font smaller it some words are out of the bubble": tab bar names are
  **12 px**, the only exception to the 13 px floor (named in `phase10a`). The real cause was the lens's rounded ends:
  the current tab now always has ≥ 12 px either side of its name (tested against the capsule shape).
- **Needs verification:** owner's iPhone re-check (V2–V4). Native bar not changed (still the Phase 18 current-name look).

## Phase 18d (2026-12-05): sample-data note on phones
- **Owner feedback (confirmed):** on the iPhone the pinned "Sample data" note overlapped the pinned top-bar buttons when
  scrolling. **Verified implementation:** on phones the note scrolls away with the page; the buttons stay pinned;
  desktop unchanged (`boardui.css`, `e2e/phase18d.spec.ts`: no overlap at 0–800 px of scroll, 375/440 px, both themes).
- **Lesson:** two `position: sticky; top: 0` layers at the same edge always collide; check scrolled states in screenshots.

## Landing page (2026-12-06): `apps/landing`
- **Owner request (confirmed):** "prepare a landing page for our app, using frontend skill, liquid glass plugin, BoardUI and
  animation". **Verified implementation:** a separate Vite + React app (`@clarity/landing`), not part of the web app's
  bundle. Uses the app's tokens (`tokensCss()`), Nunito, Motion (`motion/react`, `MotionConfig reducedMotion="user"`),
  lucide icons and `apps/web/src/ui/liquidGlass.ts` (imported, not copied). No new npm packages; `package-lock.json`
  gained only the workspace link (without it Render's `npm ci` fails: any new workspace needs the lockfile synced).
- **Content rule:** every claim is from the app (Privacy Center answers, real button names); screenshots are the web
  app with its sample data. No pricing, testimonials, user counts or store badges. "Free" was removed (pricing not decided).
- **CSP:** strict (`style-src 'self'`). `AnimatePresence mode="popLayout"` injects a `<style>` tag and is blocked: do not use it.
- **Verified (Chromium):** typecheck, build, 1440/390 px in light and dark, no console errors, no horizontal overflow,
  no text under 13 px. **Not verified:** Safari/iPhone, real hosting.
- **Open decisions (owner):** hosting (not deployed; needs its own Render static site, publish `apps/landing/dist`);
  final app URL (`APP_URL` in `Landing.tsx`); product name ("Clarity" is a working name, trademark not checked);
  dark screenshots exist only for Home (other shots are light in both themes).
- **Commands:** `npm run build -w @clarity/landing`; `npm run preview -w @clarity/landing` (port 4190).

## Phase 19a (2026-12-06): Net worth (web + native)
- **Owner request (confirmed):** "Start with net worth, then the household owners" (after reviewing dumplingmoney.com).
  No login and no bank connections (owner); a server login was questioned (it breaks "No account / no cloud copy").
  Optional end-to-end-encrypted sync was proposed; **not decided**.
- **Decision:** net worth is a separate `holdings` table (home, vehicle, investment, retirement, other asset, mortgage,
  loan, other debt; dated values entered by hand). Nothing in the engine, Safe to Spend, forecasts, budgets or import
  reads it (tested). Accounts are not reused for this: account type and spendable logic appear in ~124 places.
- **Business rules (verified, `packages/data/src/netWorth.ts`):** net = `balanceSummary(accounts).netCents` (same
  archived-debt rule as the app) + holding assets − holding debts; base currency only, other currencies named, never
  converted. Values older than 90 days are flagged "Worth updating". Sold/Paid off writes $0 on that date and archives
  (history stays); Remove deletes all history (undoable). Trend starts at the latest first-known date of the counted
  items; weekly points if ≤ 62 days, else month ends (max 24) plus today. No new table version: missing tables read as `[]`.
- **Wording:** shared in `NET_WORTH_UI` and `netWorthChangeLine` (both apps). Group labels and kinds in `@clarity/shared`.
- **Verified implementation:** web `/net-worth` (Tools in the sidebar, More on phones), one **Update** button per row;
  the dialog holds value, date, history, Rename, Sold/Paid off, Remove. Native: More → Net worth (`app/net-worth.tsx`)
  and a modal `app/holding.tsx`. Sold/Paid off and Remove show an Undo toast on both.
- **Verified (automated):** `phase19a-net-worth.test.ts` (17, hand-calculated), mobile `net-worth.test.tsx` (11),
  `e2e/phase19a.spec.ts` (5: sample totals, add asset/debt by exact amounts, Safe to Spend unchanged, update, paid off,
  restore, remove + undo, phone rows). Chromium screenshots at 1440/390 px, light and dark. **Not verified:** devices, Safari.
- **Lessons:** the e2e test caught a promise in the copy ("You can undo this right after") that the web didn't keep; web
  Ctrl+Z works only on Transactions, everywhere else Undo is the toast. A full-page screenshot can catch the 700 ms
  draw-in line mid-animation: wait or screenshot the element before judging a chart. Generic `.kv` rows stack below
  560 px; rows with an amount need `.nw-item` (two columns) on phones.
- **Full Playwright run:** 505 passed, 10 skipped, 4 failed; the 4 were navigation tests listing exact menu items
  (phase10b, phase8f). Updated to include Net worth with the same exact-order strictness; both files re-run: 35/35 pass.
- **[Open]** `data.test.ts` "lock → unlock restores identical data" failed once in a full parallel `npm test` and passed
  on rerun and alone; likely the known KDF-under-load timing (see the 9P lesson). Not changed.
- **Not done:** Ask's "net worth" intent still answers with balances only (possible follow-up). Next: 19b household owners.

## Phase 19p (2026-12-06): Passkey unlock (web)
- **Owner request (confirmed):** "Tell me a better way to login instead of always use a passphrase" → recommended passkeys
  (WebAuthn PRF), owner: "Build passkey unlock first, then household owners". Rejected (and why): short app PIN
  (offline brute force), server login (still needs the key; adds an account system), longer "Remember".
- **Verified implementation:** `apps/web/src/platform/passkey.ts` (separate IndexedDB `clarity-passkey`; HKDF of the PRF
  output → non-extractable AES-GCM key wraps a copy of the master key; AAD = vault id + passkey id). Session:
  `passkey`, `setUpPasskey`, `unlockWithPasskey`, `turnOffPasskey`; Delete all data, restore and test reset forget it.
  Lock screen: **Unlock with passkey** first (focused), "or use your passphrase", passphrase Unlock becomes the quiet
  style. Settings → Security → "Unlock with passkey" (Set up / Turn off). Privacy Center text updated. No new
  dependency; no CSP or header change (Permissions-Policy doesn't restrict WebAuthn). Details: `docs/security.md`.
- **Decision:** a lock does NOT pause passkey unlock (each unlock is a fresh device verification), unlike "Remember".
  Passkey unlock never opens Clarity by itself on load (one tap; Safari needs a user gesture anyway).
- **Verified (Chromium virtual authenticator with PRF):** `e2e/passkey.spec.ts` (8): set up → lock → unlock → reload →
  unlock with data intact; stored fields only (48-byte ciphertext); declined check; deleted passkey; turn off; no PRF;
  unchanged lock screen without a passkey; passphrase change keeps it working; Delete all data removes it.
- **Needs verification (devices):** real Face ID / Touch ID (Safari macOS + iOS 18+), Android Chrome fingerprint,
  Windows Hello. Native app is unchanged (it already has biometric unlock via SecureStore).
- **Lesson:** unlocking returns to the page that was open when locking; e2e tests that check Home figures after an
  unlock must lock from Home.

## Phase 19c (2026-12-06): "Your bank should show today" on Home (web + native)
- **Owner request:** "a way for the app to tell me how much money I am supposed to have the day I login".
- **Verified implementation:** a card right after Safe to Spend on Home (web `bank-today`, mobile `bank-today`), listing each
  bank/cash account's **posted** balance for today from `buildBalanceDay(data, today, today)` (the same figures as Balance
  by day, Phase 10M; nothing new is calculated). A pending amount shows under the name ("−$48.20 still pending"); credit
  cards are left out (10M owner decision). "Check against my bank" opens Balance by day. Strings: `BANK_TODAY_UI`
  (packages/data/src/balanceDay.ts), shared by both apps. Hidden only when there is no bank or cash account.
- **Decision (mine, reversible):** no total row. The rows are posted balances while Home's "Current recorded balance"
  includes pending, so a total here would be a third, confusing number.
- **Tradeoff (open for the owner):** with ONE bank account and nothing pending, the card repeats the "Current recorded
  balance" figure (Phase 4B.2 had cut repeats; `phase4b2.spec.ts` now counts 3 instead of 2, each place named). Kept
  because the owner asked to see it on every visit. Option if it feels repetitive: hide the card in that one case.
- **Also fixed:** `.btn-link` gets `min-width: 24px` (the "Edit" link was 23.6 px wide; the WCAG 2.5.8 check flagged it
  once the new card moved it under the floating Add button at 768 px).
- **Updated layout tests (same strictness):** phase10a (first section title), phase10b and v5tablet (Home order and
  24 px gaps now include the card).
- **[Open] flaky:** `phase10b` "selection motion" (two-frame timing) failed once in a targeted run, passed alone 3/3 and
  in the full run. Not changed.
- **Tests:** e2e `phase19c.spec.ts` (3), mobile `home-bank-today.test.tsx` (2), unit `phase19c-bank-today.test.ts` (2).
  Device checks: docs/device-test-script.md 2h (NOT RUN).

## Phase 19b (2026-12-06): Household owners (web + native)
- **Owner request:** "Start with net worth, then the household owners" (19a done first).
- **Verified implementation:**
  - New `people` table (`Person`: id, name). Added like `holdings`: no schema version change, so older apps skip it.
  - Optional `ownerId` on `Account` and `Holding`; absent = **Shared**. Commands in `packages/data/src/household.ts`:
    addPerson, renamePerson, removePerson (their things become Shared, one undoable step), setAccountOwner,
    setHoldingOwner; `updateAccount`, `createAccount` and `createHolding` take `ownerId` (null = shared).
  - Rules: names trimmed, unique (any case), not "Shared", up to 40 characters, at most 8 people; an owner that isn't a
    person is refused. People sort by when they were added.
  - `netWorthView(data, today, owner)`: 'all' (default, unchanged), 'shared' or a person's id. Totals, groups, trend,
    closed list and currency note all follow the filter. Each person + Shared always adds up to Everyone.
  - Web: Settings → Household (add, rename, remove with Undo); "Belongs to" in the account dialog and the asset
    add/update dialogs (update saves at once); a filter (Everyone · each person · Shared) between the Net worth title
    and its panel; " · Alex" / " · Shared" on each item when viewing Everyone. Nothing shows until someone is added.
  - Mobile: More → Household; "Belongs to…" in an account's menu; owner chips in the new-account form and the
    asset modal; filter chips on Net worth.
- **Decisions (mine, reversible):** owners are labels only: Safe to Spend, budgets, forecasts and Home include
  everything (tested: unchanged). No splitting of shared items (as agreed). Up to 8 people.
- **Tests:** unit `phase19b-household.test.ts` (11), e2e `phase19b.spec.ts` (5), mobile `household.test.tsx` (8), all
  hand-worked. Device checks: docs/device-test-script.md 2i (NOT RUN).
- **Not done:** Ask doesn't answer "Alex's net worth"; transactions have no owner (not requested).

## Phase 19d (2026-12-06): Bar style, Liquid or Classic (web phones + native)
- **Owner request:** "in mobile I want the bottom bar and the top bar to look like this, very liquid, maybe we can give
  the customer a way to choose which one they want" (iOS 26 screenshots: a round glass menu button top left, a glass
  pill top right, a floating glass tab capsule with a lighter lens on the current tab). **Owner answers:** both apps
  (web first); Settings → Preferences → "Bar style": Liquid / Classic, **Liquid default**.
- **Verified implementation:**
  - `Settings.barStyle?: 'liquid' | 'classic'`; missing = Liquid (no migration). `barStyleOf`, `BAR_STYLE_UI`
    (`packages/data/src/barStyle.ts`); `updateSettings` refuses anything else.
  - Web (phones / ≤ 900 px only; wide screens unchanged): Liquid = More as a 46 px glass circle on the left (menu icon),
    Ask + Capture inside one 46 px glass pill on the right; tab bar 62 % white (was 86 %), blur 16 px, sheen, brighter
    rim; tab names in ink (that is what keeps ≥ 4.5:1 with the clearer glass; hand check in boardui.css). Dark keeps its
    68 % veil. Classic = `data-bars="classic"` on the root: solid surface top bar with "Clarity", plain icon buttons, tab
    bar docked edge to edge with a hairline, no blur and no refraction. More contrast / reduced transparency: solid.
  - Native: `TopActions` (Screen.tsx) and the tab bar (`app/(tabs)/_layout.tsx`) follow the same two arrangements;
    Liquid uses `Glass` (Apple's Liquid Glass via expo-glass-effect on iOS 26, blur before that, translucent on Android).
- **Honest limits:** the web can only approximate Liquid Glass (Safari: blur, sheen and rim; Chromium adds refraction).
  Real Liquid Glass shows only in an iOS 26 development build of the native app; not seen here.
- **Tests:** unit `phase19d-bar-style.test.ts` (4), e2e `phase19d.spec.ts` (7), mobile `bar-style.test.tsx` (3); older
  glass tests updated to the Liquid values (phase10f, 10h, 16, 17; mobile navigation-8f order: More first).
  Device checks: docs/device-test-script.md 2j (NOT RUN).
- **[Open]** Add stays a floating accent circle above the bar (not moved into the top pill as in the screenshot, which
  would put it out of thumb reach). Ask the owner if they want it in the pill.

## Phase 19e (2026-12-06): Net worth change chip (web + native)
- **Owner request:** reviewed https://dribbble.com/lazyinterface (concept shots, most titled "Ai … app design"); owner
  said "Before Spanish" to my two picks: (1) a change chip under the net worth total, (2) three stat tiles on Home's
  Budget card.
- **Verified implementation (1):** the existing change line ("Up $3,667.82 since Oct 14") is now a pill with an arrow:
  green up, red down, grey flat; no trend yet = the plain line as before. Same words (`netWorthChangeLine`), plus
  `netWorthDirection` (packages/data/src/netWorth.ts). No percentage (misleads when the start is negative or near 0).
  Light green text is the positive token mixed 10 % toward black: the plain token on its tint was only 4.43:1.
- **Not built (2), my call after inspecting:** the Budget card already shows "left" (headline) and the pace amount
  twice (chart flag and sentence); tiles would repeat them a third time. Only "Spent" would be new.
- **Tests:** unit `phase19e-net-worth-change.test.ts` (4), mobile net-worth.test.tsx (+1), e2e `phase19e.spec.ts` (2).
- **[Open] Found while testing (19a rule, unchanged):** the trend starts on the latest date every item has a value
  for, so adding a new asset valued only today removes the trend and the chip until a later day. Deliberate in 19a
  (no jumps from things added later), but surprising. Alternative to propose: start each item's contribution when
  it was first valued. Needs the owner's approval (calculation change).

## Phase 19f (2026-12-06): Clear bar style (web + native)
- **Owner request (iOS 26 screenshot of a very see-through tab bar):** "The Liquid Glass I showed you is not the one I
  want … is very glass, the one you have is matte, you can add it as an extra option."
- **Confirmed decision:** a third Bar style, **Clear** (options in order: Liquid, Clear, Classic). Liquid (the frosted
  one) stays, and stays the default, because the owner asked for an extra option. [Open] whether Clear should become the default.
- **Verified implementation:** `BarStyle` gains `'clear'`; `updateSettings` refuses other values with "Choose Liquid,
  Clear or Classic.". Web: root `data-bars="clear"`; same shapes as Liquid; 16 % white (dark 20 % black) fill, blur
  2 px, brighter rim; Chromium refraction kept. Names and icons get a halo in the opposite tone (white around ink,
  black around white), because with this little fill the page itself is behind the names. Native: `Glass clear` →
  expo-glass-effect `glassEffectStyle="clear"` on iOS 26, ultra-thin blur on older iOS, 80 % surface on Android.
- **Honest limit:** legibility on Clear rests on the halo, a softer guarantee than Liquid's fill over very busy
  content. Checked as name against halo (≥ 4.5:1 in e2e), not as fill over the page. More contrast / Reduce
  transparency make it solid like the others. Apple's real clear glass is only seen on an iOS 26 device (not tested).
- **Dark revised (owner's second screenshot, Reddit in iOS dark: "doesn't look the same at all"):** smoky 42 % grey
  instead of 20 % black, blur 1 px, glossy rim lit top-left/bottom-right, a dark lens (50 % black) instead of a light
  one, and stronger rim refraction for Clear (`CLEAR_GLASS` in liquidGlass.ts, both themes). Native: dark lens in Clear.
- **Second revision (owner: "still doesn't look the same", sent the liquidglassdesign.com Liquid Glass prompt guide;
  the page itself could not be fetched here, the owner pasted it):** applied its material rules to the web Clear style:
  no blur at all (sharp page, bent only near the rims), stronger edge bend reaching further in, ripple off (it doubled
  the page), a 1.5 px specular ring lit from the top left (`::after` gradient), and a 2 % chromatic split in the SVG
  filter (`dispersion`; 14 % drew rainbow outlines, the guide's named failure). Safari: no refraction, so the clear
  tinted panel with the rim, unbent. Browser-checked in Chromium only.
- **Third revision (owner, Reddit dark again: "the circle on the darkmode the outside I want it like this"):** dark
  Clear's edge is now a thick 3 px glossy bevel (softened 0.6 px), brightest on the left curve, with a faint dark line
  inside it; the dark lens gets the same bright left curve. Light Clear unchanged (1.5 px rim).
- **Fourth revision ("there is still a matte around it"):** dark Clear removed every matte layer: drop shadow, sheen,
  inner glow, dark inner line, heavy name halo; fill 16 % neutral grey. Only the bevel, the dark lens and the bend
  remain. Trade-off (honest): over bright bold text the tab names now sit on that text with only a light halo; More
  contrast / Reduce transparency still give solid bars.
- **Fifth revision ("the outside bar has a glossy white line which is what I don't like"):** the bright ring is gone
  in dark Clear; the edge is a faint 1 px hairline (10 % white). Superseded: the 3 px bevel of the third revision.
  The current-tab pill keeps its subtle bright left curve (inside the bar). Light Clear still has its 1.5 px rim.
- **Sixth revision, the current look (owner's screen recording of Reddit on iOS 26, dark; supersedes revisions 2–5):**
  at rest the reference bar is a smooth grey glass capsule that softly blurs the page, no shadow, no glossy ring, no
  colour fringe; the current tab sits on a darker grey pill; names and the current icon are light grey. Clear now:
  dark fill rgb(110 110 116 / 0.32), blur 6 px saturate 140 %, 1 px 12 % white hairline, lens rgb(18 18 20 / 0.62);
  light fill 40 % near-white, blur 6 px, a faint grey pill. Refraction kept mild (no fringe, no ripple).
- **Seventh revision, CONFIRMED by the owner (picked from four options rendered on the real app):** "B: fully clear":
  no blur, 14 % tint (dark grey / light white), page bends near the rims, dark pill (45 % black) on the current tab,
  no sheen, shadow or glossy ring. Owner also confirmed: keep the app colours (the pasted prompt's "yellow and black"
  described the reference image, not a palette change). Supersedes revision 6 (frosted from the recording).
- **Lesson (do not repeat):** stills and a prompt guide for AI image models misled the material (no-blur, fringe,
  glossy rim); the moving recording showed the real resting state. Ask for a recording early when matching a material, and
  when feedback keeps flipping, render 3–4 labelled options on the real screen and let the owner pick.
  The bright rim and fringe in the recording belong to the drag bubble (not built; possible follow-up).
- **Tests:** data test (+1, list updated), mobile bar-style (+1, Preferences now three choices), e2e `phase19f.spec.ts` (3).
  Full browser run before the dark revision: 536 passed, 1 failure in phase16 Budget tabs (desktop, 4 px y while the
  layout settled; passed on rerun with the final build, along with 19d/19f/17).

## Phase 19g (2026-12-07): Clear by default, drag bubble (web + native)
- **Owner request (CONFIRMED):** "Make Clear the default and build the drag bubble".
- **Default (verified implementation fact):** `barStyleOf` returns 'clear' when no style is saved, so new budgets and
  budgets that never chose a style now show Clear. A saved 'liquid' or 'classic' is kept. Web root gets `data-bars="clear"`.
- **Drag bubble (phone width, Clear only):** while dragging along the tab bar the lens grows (scale 1.28), turns almost
  clear (5 % white), gets a 1.5 px white rim with a violet top edge and a blue bottom edge, and sits above the names.
  The tab under it is magnified (scale 1.14), marked by TabBar with `data-under-lens`. Release opens the tab; the lens
  returns to the resting pill. Liquid keeps its own drag lens (1.08). Native: same bubble on the lens (1.28, 5 % white,
  white rim, raised); the tab under it is not magnified natively (proposal if wanted).
- **Why the tab is scaled instead of refracting the page:** a lens inside a backdrop-filtered bar cannot see the page
  (backdrop root), so magnification is done by scaling the tab under it.
- **Tests:** data default test updated; mobile default-Clear test added (Liquid test now picks Liquid explicitly);
  e2e `phase19g.spec.ts` (3: default, bubble, Liquid unchanged); e2e suites that assumed Liquid as default now pick Liquid first.
- **Needs device verification:** the bubble feel on iPhone and Android (device script L8).
- **Re-confirmed (2026-12-07):** after a second image-model prompt ("frosted glass buttons… green and blue… landscape"),
  the owner chose to keep B as is and keep the app colours. Treat such prompts as references, not change requests; ask.
- **Bug fixed (verified in the browser):** the CSS `scale` on the lens also scaled its slide distance, so the 1.28 bubble
  sat ~46 px right of the finger (over Planning when held on Budget; Liquid's 1.08 lens was ~13 px off). TabBar now sets
  `transform-origin` to the lens's centre after the slide. e2e checks the lens centre is within 1 px of the tab's.
- **Regression caught by phase18b (fixed):** the first Clear tab rule replaced the tabs' Phase 18b width transition; it now
  keeps `width var(--tab-dur) var(--tab-ease)` and adds the scale. Liquid-specific e2e tests use the `useLiquid` helper.
- **Owner decision (2026-12-07), after WWDC25 "Meet Liquid Glass" (session 219) and a rendered comparison:** keep Clear as
  built (A). Declined: a scroll-edge fade behind the bar (B) and a fingertip glow in the bubble (C). Known and accepted:
  page figures show through the tab names when they scroll under the bar (Apple advises Clear only over media with dimming).

## Phase 19h (2026-12-07): the bar's glass on every glass control (web phone width + native toast)
- **Owner request (CONFIRMED):** "use the same liquid glass you used for the bottom bar on the whole app where buttons or
  pills are liquid".
- **Implemented (web, phone width ≤ 900 px):** controls that were already glass now use the bar's --lq tokens, so they
  follow the Bar style: segmented controls (track = bar, selected thumb = tab lens, pill-shaped), `.btn-glass`, toasts,
  the update banner and the Capture summary bar (floating ones also get the bar shadow and, in Clear, the halo).
  Classic keeps the old solid controls; More contrast / Reduce transparency make them solid.
- **Native:** the toast's Glass follows the Bar style (clear glass in Clear). Native segmented controls were never glass
  and are unchanged (working decision: Apple advises against glass in the content layer; proposal if the owner wants it).
- **Deliberately not changed:** Add (blue call to action, branded tint) and the chips on the blue Safe to Spend card
  (white text; the Liquid 62 % white fill would make it unreadable). Desktop widths: no Bar style there, unchanged.
- **Tests:** e2e `phase19h.spec.ts` (Period control equals the bar and lens in Clear and Liquid, light and dark; Classic
  differs; more contrast solid); mobile bar-style +1 (toast glass style).
- **Owner decision (2026-12-07):** after "use the liquid glass you have here in Claude" (the liquid-glass plugin), the
  plugin recipe was rendered exactly (6 % tint, 3 px frost, glossy rim, shadow) and with its coloured glow. Owner kept
  Clear as built. Note: the plugin's refraction has been in the app since 16c; its tint/rim/glow are now rejected twice.

## Phase 19i (2026-12-07): smoother, matte drag lens (web + native)
- **Owner request (CONFIRMED):** "The slider doesn't look too good yet, make it smoother and I don't want it to look
  glossy when moving it" (read as the tab-bar lens dragged between tabs).
- **Supersedes the 19g bubble:** while dragging, the lens keeps its resting fill and shadow (no clear bubble, white ring,
  violet/blue edges, glow or raise), grows to 1.12 (Clear) / 1.08 (Liquid web) / 1.06 (Liquid native), the tab under it
  to 1.06 (web). Web: the lens glides behind the finger (transform and origin 140 ms, ease-out) and grows eased (240 ms);
  reduced motion: instant. Native: the scale is an eased spring (no bounce) instead of jumping.
- **Tests:** phase19g e2e rewritten to the matte look (same fill/shadow as at rest; 1.12; tab 1.06; centred) + a motion
  test (transition timings, Clear and Liquid). Native drag is not covered by a test (PanResponder); device step L8.

## Phase 19j (2026-12-07): the chosen tab is a visible pill (web + native, Clear)
- **Owner request (CONFIRMED):** two iOS screenshots (a blue page and a black page): "make it like this, the chosen one
  to be seen at least a bit". Read as: the current tab sits on a pill clearly darker than the bar.
- **Clear only (the default); Liquid and Classic unchanged.** Light: the lens is the accent at 14 % with an 18 % accent
  hairline (was a 7 % grey, nearly invisible), the same family as the desktop sidebar marker (accent 10 %). Dark: a 72 %
  black pill (was 45 %) on a slightly lighter grey bar, 24 % grey fill (was 14 %). **The bar fill change revises the
  owner's earlier 19f pick ("B: fully clear", 14 %)**: at 14 % over a dark page no darker pill could show; still no blur.
- The same lens token drives the selected segment of segmented controls on phones (19h), so they changed with it.
- Native: Clear lens rgba(accent, 0.14) / rgba(0,0,0,0.72), no shadow; the bar itself is the system clear glass (not tunable).
- **Tests:** phase19f/19g pinned values updated; new native test (light/dark Clear, Liquid unchanged). Device: not seen.
- **Solid icon for the chosen tab: REJECTED by the owner** ("Nevermind leave it unfilled", after it was built as 19k and
  shown). Tab icons stay outlined; do not propose it again.
- **Open issue found (pre-existing, owner decision needed):** `tabLabelWorstContrast` (e2e/helpers.ts, used by phase3c
  test 9) resolves all four backdrops (--c-bg, --c-surface, --c-accent, --c-text) through one probe element, and the
  probe returns the page background for every token (dark: rgb(12,15,21) four times), so in practice only the page
  background is checked. In one full run it read a backdrop correctly and failed at 1.01. Measured properly, a Clear bar
  can never give 4.5:1 for a light name over light text in dark (≈1.0 at 24 %, ≈1.1 at the old 14 %); Clear relies on
  the name halo there (19f "honest limit"). Fixing the helper needs a decision: hold Clear to the halo-aware rule, or
  make the bar denser where text passes under it. Not changed; the test passes when run alone and in phase3c (17/17).

## Phase 19l (2026-12-07): OLED + Clear, the chosen tab shows (web)
- **Owner report (CONFIRMED):** "in OLED you cannot see which one is chosen when you use Clear liquid glass".
- **Root cause (verified):** the Phase 16 OLED veil rule (`… [data-dark-style='oled'] body .tabnav .tabbar`, 68 % black,
  !important) outranked Clear's `var(--lq-fill)`, so since 19f Clear on OLED was a black bar and the 72 % black pill sat
  on black (both ≈ rgb(0)). Dim was never affected.
- **Fix:** OLED + Clear only: bar fill 36 % grey (≈ rgb(43) over black), pill keeps 72 % black plus a 10 % white
  hairline; a one-id rule puts the Clear fill back over the veil. Dim, light, Liquid (keeps its 68 % veil) and Classic
  unchanged; more contrast / reduced transparency still solid (its two-id rule wins).
- **Tests:** new e2e/phase19l.spec.ts (OLED + Clear values, Dim 24 % unchanged, Liquid OLED 68 % unchanged). Browser
  screenshot checked. **Native OLED not changed or verified:** the native Clear bar is system glass; needs a device look.

## Phase 20a (2026-12-07): Spanish (es-419), part 1: infrastructure, language setting, shell, Home, Settings, landing
- **Owner request (CONFIRMED):** "available in 2 languages … EVERYTHING the landing page too". Owner decisions: es-419;
  "Safe to Spend" = "Disponible para gastar"; decimal point and "$" kept. Working defaults (applied, not separately
  confirmed): System / English / Español setting, stored per device; Spanish dates; typed dictionaries, no new dependency.
- **NEEDS NATIVE-SPEAKER REVIEW before release.** All Spanish text was written by me; none has been reviewed.
- **How it works (verified by tests):** `packages/shared/src/i18n.ts` (`getLocale`/`setLocale`/`onLocale`, `tr(en, es)`,
  `resolveLanguage(pref, deviceTag)`: any `es…` tag → Spanish, `LANGUAGE_UI`). Shared texts in `terms.ts` are `export let`
  live bindings swapped by `onLocale` to `TERMS_ES` (`terms.es.ts`, typed `TermsDict`, so a missing Spanish text fails the
  typecheck). Module-level UI objects use getters so they read the current language. A language change remounts the app
  under the session (keyed Fragment), so it never locks. Calculations, parsing, schemas and stored data are unchanged.
- **Web:** localStorage `clarity.language`, `<html lang>` = `es-419`/`en`, follows `languagechange`. **Native:** SecureStore
  `clarity.language`, device tag from `Intl…resolvedOptions().locale` (no expo-localization), re-checked on app
  foreground; `takeReturnPath()` returns to Preferences after the navigators are re-created.
- **Landing (`apps/landing/src/copy.ts`):** EN/ES copy, `?lang=en|es`, else the stored `clarity.language` (same key; only
  shared if served from the app's origin), else the browser language. Nav button "Español"/"English" (EN/ES at ≤420 px).
  Screenshots stay English; the Spanish footer and alt texts say so. Added a FAQ "Is Clarity available in Spanish?"
  (proposal-level copy; true as of 20a: "still being completed screen by screen"). The Spanish FAQ avoids naming the
  Welcome button "Explore sample data" until Welcome is translated.
- **Glossary (use consistently):** Home Inicio · Transactions Movimientos · Planning Planificación · Settings Ajustes ·
  More Más · Safe to Spend Disponible para gastar · Why? ¿Por qué? · Why this number? ¿Por qué este número? · Can I afford
  this? ¿Me alcanza para esto? · What if? ¿Y si…? (badge Simulación) · Import statement Importar estado de cuenta ·
  Privacy Center Centro de privacidad · Privacy & data Privacidad y datos · Delete all data Eliminar todos los datos ·
  passphrase frase de contraseña · recovery key clave de recuperación · backup copia de seguridad · Exit demo Salir del
  ejemplo · Language Idioma / System Sistema · tú form; "Tap" → "Toca"; lower-case months ("15 sept", "septiembre de 2025").
- **Translated in 20a:** shared terms + dates + amount messages; web shell (nav, banners, shortcuts, update banner, error
  screen), Home, Settings main page, pace words, bank-today card; native tabs, Home, Settings, Preferences, demo banner;
  the landing page.
- **SUPERSEDED by Phase 20b (everything below is now translated):** ~~NOT yet translated~~ engine sentences (STS caption, "Next after…", explanations, warnings),
  sample-data names, `boot.js`/`index.html` boot text, Welcome, Lock, Onboarding, every other screen and dialog (incl.
  Settings dialogs). A Spanish user currently sees these in English.
- **Tests:** shared `phase20-i18n.test.ts` (7), web `e2e/phase20a.spec.ts` (4), native `test/language.test.tsx` (3).
  Landing: checked in Chromium at 1280/390/375/320 px (lang, title, switch + persistence, no sideways scroll); no automated test.
- **Test fix (not a weakening):** phase10b "selection motion" failed ~1 run in 3 (also with the Phase 20 web changes
  stashed, so pre-existing timing): it measured two frames after the click, which included React's route commit. It now
  samples the thumb every frame and requires every position to be on Home or on Budget (never between) and on Budget
  by the 3rd frame after the route changes. Passes 25/25; a 140 ms slide would still fail it.

## Phase 20b (2026-12-12): Spanish everywhere (web, mobile, shared packages) + Spanish input for Ask and Capture
- **Owner request (CONFIRMED):** "check everything is running ok and make sure every single part is spanish, I saw some
  parts in spanglish". **NEEDS NATIVE-SPEAKER REVIEW before release** (all Spanish written by me, unreviewed).
- **Done (verified by tests):** every web screen and dialog, every mobile screen, boot screen (`public/boot.js` reads
  `clarity.language`, else the browser language) and `<noscript>`, engine/insights/data/import/simulation sentences,
  validation and conflict messages, Ask answers, Capture review notes, sample data (built in the current language),
  explanations ("¿Por qué este número?", Detalles del día), import-undo text. The import worker gets the locale with each
  message (it has its own module state).
- **Category names: display-only localization** (`localizeWorkspace` in `packages/data/src/localize.ts`, applied in both
  apps' `useData()`): default category names show in the current language; stored data is unchanged. User-typed names
  (merchants, accounts, own categories) are never translated. CSV export headers stay English (a file format, not UI).
- **Spanish input (limited coverage, say so if asked):** Ask (`packages/ask/src/spanish.ts`) and Capture
  (`packages/capture/src/spanish.ts`) rewrite Spanish grammar words with fixed phrase tables into the English the existing
  rules know; names and amounts pass through untouched; answers/drafts show the user's original Spanish text. It covers
  the suggested questions/examples and common variants (dates "15 de diciembre", "el mes pasado", "gasté $45 en Walmart",
  "me pagaron", splits "$70 de supermercado"), not free-form Spanish. No AI, no network. The intent-rule example lists in
  `intents.ts` (not shown in the UI) stay English. Spanish done-claim check in `validate.ts` mirrors the English strictness.
- **Glossary additions:** Left to spend → "Queda por gastar" (NOT "Disponible para gastar", which is Safe to Spend only) ·
  Posted → Procesado · Pending → Pendiente · transaction → movimiento · Insights → Análisis · What-if badge → Simulación ·
  Paycheck → Sueldo · Net worth → Patrimonio neto · in credit → a favor · Owed → Adeudado · Done → Listo · Income (kind)
  → Ingreso, Income/Spending (totals) → Ingresos/Gastos · biometric labels: Face ID/Touch ID kept, "reconocimiento
  facial", "huella digital".
- **Left English on purpose:** product names (Clarity, Clarity Capture), Face ID/Touch ID, file formats, the passkey's OS
  credential name "Clarity unlock" (web), date-format option values (MM/DD/YYYY), SQL/IDs.
- **Detectors (keep them; extend when adding screens):** web `e2e/phase20b.spec.ts` crawls every route in Spanish at
  1280 and 390 px (FOUND 0); word list in `e2e/spanishWords.ts` (DOM-free, shared). Mobile `test/spanish-scan.test.tsx`
  renders 30 screens + archive review + recovery key + every "¿Por qué este número?" on Home/Planning + Day details in
  Spanish (34 tests) and has a control test proving the scan finds English on the English Home.
- **Tooling lesson:** module-level strings must be live (`let X = X__(); onLocale(...)`) or getters, or they freeze in
  the language at import time. In RNTL here `fireEvent.press` is async: await it inside `act`, or later renders go blank.
  In `it.each`, a 3rd parameter without a default makes jest wait for a `done` callback (30 s timeouts).
- **Tests added/changed:** ask `spanish.test.ts` (6) + Spanish claims in `integrity.test.ts`; capture `spanish.test.ts`
  (5); data Spanish undo text in `statement-matching`/`transfer-settlement`; mobile `spanish-scan.test.tsx` (34);
  mobile `reconciliation.test.tsx` reads the preview as one string or pieces (same expected text).
- **[Verified] Full runs (2026-12-12):** vitest 1,459 passed (1 skipped); mobile jest 66 suites / 360 tests; root and
  web typechecks, lint, landing typecheck clean; web Playwright 549 passed, 10 skipped, 2 failed → both reran green:
  phase4b4 (a real regression, fixed: see below) and phase3c test 9 (the known `tabLabelWorstContrast` issue recorded
  under Phase 19l, 1 in 6 alone; not caused by 20b). Mobile `expo export` not run for 20b. Commits e29b24b + the
  catch-up space fix; local tag `p20b-complete`.
- **[Mistake, do not repeat] Web typecheck skipped:** I ran only the root `npm run typecheck`, which does NOT cover
  `apps/web/src` (already recorded above). A live-constant conversion turned `KINDS` (Add Transaction type options) into a
  function while the JSX still passed `KINDS`: Vite built it, and pressing N crashed with "t.map is not a function".
  Always run `npm run typecheck -w @clarity/web` too.
- **[Mistake, do not repeat] Lost JSX spaces:** the string-extraction tool trimmed JSX text, so `<span> · N past due`
  became `{tr('· N past due')}` ("Electricity· 2 past due"). Keep a leading space inside both strings (or as JSX text
  before `{tr(`). A whole-diff scan found no other case.

## Phase 21 (2026-12-12): references refresh (web + native), no new dependency
- **Owner request:** make the UI look better using two reference images (pastel dashboards; neutral iOS Budget/Spending
  screens) and Copilot Money as examples, with readable layouts and nice animations. Research used: Copilot Money help
  (dashboard tab), 9to5mac and moneywithkatie reviews, Toptal on microinteractions. No calculation, STS, currency,
  schema or security change; owner decisions kept (Clear bar default, outlined tab icons, Safe to Spend = blue card).
- **[Confirmed by owner request, design choices mine] What changed:**
  - Budget hero is a dark "ink" card (web `.statement.ink` via `PageHero tone="ink"`; native hero Card + `Meter tone="ink"`):
    Wallet chip, "Left to spend" in white, a 10 px meter with a Today mark, spent/budgeted legend, "% of the budget spent".
    Ink is deliberately not blue, so Safe to Spend stays the one blue card.
  - Budget rows on phones (≤760 px web) read "$X spent of $Y" (`.row-word`); the budget input is a muted pill.
  - Reports: pill bars, the chosen month lit (gradient) and the others dimmed, with a dashed guide plus a pill label at
    its spending; the month equation list became three 270° gauges (Income, Spending, Net; share of the larger side).
  - Rings ("Where it went", Home budget rings): rounded segment caps with 3 px gaps, a sweep-in animation, and the This week
    columns grow in with a stagger. Reduced motion draws everything at once (global 1 ms rule); `prefers-contrast: more`
    drops the Home hero sheen.
  - Web CSS lives in the new `apps/web/src/styles/refresh.css`, loaded after boardui.css.
- **[Verified] Checks:** web tsc, mobile tsc, eslint (changed web files) clean; mobile jest 66 suites / 360 tests; new
  `e2e/phase21.spec.ts` (5 tests, hand-calculated sample amounts: left $720.75, spent $239.25, budget $960.00, 25 %;
  Nov income $1,860.00, spending $1,723.73, net +$136.27, arc lengths proportional); full web Playwright 555 passed, 10
  skipped, 1 failed → phase10f "shape and colour" still expected a white Budget statement; updated to assert the exact
  ink gradient and that it is not the blue (equal strictness); phase10c/10f/21 then 18/18. phase10c Budget/sidebar checks
  were updated the same way (sidebar check now polls, it raced the theme switch).
- **[Needs verification]** Native visuals were checked only in the Expo web preview (screenshots), not on a device; native
  has no new animations yet (web only). Device steps: `docs/device-test-script.md` §2l (NOT RUN). The known phase3c
  test 9 contrast issue (Phase 19l) is unchanged.
- **Proposals, not requirements:** rounding the native This week bars to match web. ~~native sweep/grow animations~~ (done in 21b).
- **[Verified] Deployed (2026-12-12):** owner said "Push"; fast-forward `bba3d6f..5e028a4` to `phase-1` (no tags pushed). Production
  (`clarity-budget-vzhu.onrender.com`) served build `5e028a4` about 2 minutes later; with sample data the ink Budget hero
  and the three Reports gauges rendered, with no page errors (phone width, Chromium).

## Phase 21b (2026-12-12): the web's animations in the native app
- **Owner request:** "Add the animations to the mobile app too". No new dependency (React Native `Animated`).
- **[Verified implementation]** `apps/mobile/src/ui/motion.ts` (`useDrawIn`, `useFollow`, `AnimatedCircle`, `EASE_OUT`,
  cached Reduce Motion); used by `Gauge`, `SpendingRing`, `GrowUp` (This week columns) in `src/ui/Charts.tsx`, `Meter`,
  Home `Ring`, and Reports `MonthBars`/`Guide`. Timings match the web (see docs/design-language.md, Phase 21 native motion).
- **[Decision]** Final geometry always stays in the props; only dash offsets / scales / opacity / translate move, so screen
  readers and figures never change. Where it went segments now rotate to their own start angle (was: one rotation plus a
  negative dash offset); same drawing, hand-checked in `test/motion.test.tsx`.
- **[Decision] Tests:** `test/setup-motion.ts` (jest `setupFiles`) marks motion reduced so screens render final drawings and
  frame ticks do not re-render outside act() (without it the animation added 42 act warnings in 3 suites).
  `test/motion.test.tsx` (8) turns motion on with fake timers; it runs native-driver timings on the JS thread because jest
  cannot run the native driver, and separately checks which animations ask for it.
- **[Verified] Checks:** mobile tsc clean; jest 67 suites / 368 tests (17 act warnings remain, all from session/store
  code, none from animation); `expo export` iOS + Android bundles OK; Expo web preview: with motion on, at ~0.5 s the
  Income gauge was part drawn (offset 25.0 of 122.5) and month bars at 87 % height, complete by 1.2 s; with reduced
  motion complete at once; the final Where it went ring looks as before.
- **[Needs verification]** Real iOS/Android: smoothness (SVG offsets run on the JS thread), and that react-native-svg
  updates animated dash offsets on device. docs/device-test-script.md §2l steps 5–6 (NOT RUN).
- **SUPERSEDED by Phase 21c:** ~~animations play when a screen opens; charts below the fold finish before you scroll to them~~.

## Phase 21c (2026-12-12): chart animations start when the chart scrolls into view (web + native)
- **Owner request:** "Start the animations when charts scroll into view". Once per chart; no new dependency.
- **[Verified implementation] Native:** `motion.ts` adds `RevealContext`/`createReveal`/`useReveal`/`onScreen`
  (`TAB_BAR_ROOM` 60 pt); `Screen` provides the context and pings it on scroll and momentum end; `useDrawIn` takes
  `start`. Wired into Gauge, SpendingRing, WeekBars (via `GrowUp start`), Meter, Home `Ring`, Reports month bars.
  `reduceMotion()` now shares one pending question (two charts appearing together asked twice; caught by a test).
- **[Superseded by Phase 57] Web:** `src/ui/reveal.ts` (`installReveal()` in main.tsx): MutationObserver +
  IntersectionObserver over `.gauges, .ring-wrap, .wk-col, .bars, .h12-ring-pic, .meter, .hero-meter, .hbar`;
  `data-reveal="wait"` → `animation: none !important` (refresh.css, no-preference only).
- **[Decision, rejected approach] Web pause:** pausing animations until in view was rejected: a paused animation never
  finishes, and several e2e helpers (helpers.ts `tabLabelWorstContrast`, phase10b `settled`, v5tablet, v3planning) wait for
  every animation to finish. Waiting charts therefore have no animation at all and sit complete; they start 10 % of the
  viewport before the bottom edge so the complete drawing is not seen before the sweep.
- **[Verified] Checks:** mobile tsc; jest 67 suites / 372 tests (motion.test.tsx 12, incl. hand-worked `onScreen` edges
  for a 844-pt window: top 783 in, 784 out); `expo export` iOS + Android OK; Expo web preview: Reports gauge still undrawn
  (offset 122.52) 2.5 s after opening, drawn 0.15 s / 0.4 s / 1.3 s after scrolling to it (41.31 / 5.73 / 0). Web tsc,
  eslint; phase21 7/7 (2 new: waits with no animation below the fold, runs `g-sweep` once scrolled to, stays finished;
  on-screen hero meter animates at once; reduced motion marks nothing).
- **[Verified] Full web Playwright (2026-12-12):** 558 passed, 10 skipped, 0 failed (the known flaky phase3c test 9 passed
  this run). Deployed at the owner's "Push" (`eefb365..4461ccb`) while that run was a quarter done; production served
  `4461ccb` ~1.5 min later, and on it the Reports gauges waited with no animation below the fold and ran `g-sweep` once
  scrolled to (phone width, sample data, no page errors).
- **[Needs verification]** Real devices (measureInWindow timing during fast flings on iOS/Android); Safari.

## Phase 22 (2026-12-21): "To review" (web + native)
- **Owner request:** "Start on to review" (accepting the proposal: imported transactions wait until you confirm their category).
- **[Decision] Storage:** one optional word on the imported transaction, `provenance.categoryReview` (`memory` | `rule` |
  `none`: where the category came from). Present = waiting; removed once settled. Additive: no `SCHEMA_VERSION` bump, no
  backup format change, no new table. **Nothing calculates from it:** a waiting transaction counts in balances, Safe to
  Spend, budgets and reports exactly as before (tested by hand-worked figures before and after confirming).
- **[Decision] Existing data:** imports made before Phase 22 have no mark and never appear, so nobody's list starts full.
- **[Verified implementation] What settles a row:** picking its category in the import review (it never waits), Confirm /
  Leave uncategorized / Confirm all in To review, saving the edit form with a category, or Transactions' bulk change (now
  the shared `recategorize`). Undoing the import removes the rows. Transfers, adjustments, splits and hand-entered or
  captured transactions never wait. Logic and words: `packages/data/src/toReview.ts` (`TO_REVIEW_UI`).
- **[Decision] Choosing is not saving:** changing the drop-down only prepares the choice, Confirm saves it, because arrow keys
  in a closed drop-down change it at every press. "Confirm all" covers only the suggested rows on screen (50 at a time),
  never one without a category.
- **Screens:** web `/transactions/review` (`features/ToReview.tsx`), native `/to-review`. Ways in, shown only while something
  waits: a line on Home above Budgets, a banner on Transactions, "Review categories" when an import finishes.
- **Fixed on the way:** the native import review showed row types as raw English words in Spanish (`expense` → "gasto", …).
- **Terminology:** "To review" = "Por revisar". Insights keeps its own "Reviewed" / "Revisado"; the two are unrelated.
- **Proposal, not a requirement:** "apply to the others from this payee" when changing one row.
- **[Verified] Checks (2026-12-21):** typechecks (root, web, mobile), eslint; vitest 1,468 (9 new, hand-worked); mobile jest 68
  suites / 378 (6 new); full web Playwright 562 passed, 10 skipped, 1 failed: the known phase3c test 9 (it read 1.01 in
  dark), which passed when its file was run alone. New `phase22.spec.ts` (5: whole journey, reload and unlock, 1280 / 390 /
  320 px in both languages). iOS and Android bundles export; native import → review → confirm driven in the Expo web preview.
- **[Tip]** The full Playwright run takes 7.5 min with `--workers=3` (4 CPUs) instead of 20+; re-run any failing file alone.
- **[Tip]** The Expo web preview can't read a picked file (`expo-file-system` `File` is native only); patch the exported
  bundle's copy, never the source, to test imports there.
- **[Needs verification]** Real iPhone and Android, Safari, screen readers: docs/device-test-script.md §2m (NOT RUN).

## Phase 23 (2026-12-21): "Timeline" redesign (web + native)
- **Owner request:** "I want you to revisit the design of this app"; of two directions on a canvas, the owner chose
  **"Build A Timeline"**. Rules and sizes: docs/design-language.md, last section. Presentation only: no change to
  calculations, schema, backup format or security.
- **[Confirmed decision] The design:** white ground, sections without boxes, Safe to Spend the one blue card with the days ahead
  as a line. Home order: Safe to Spend, Next up, budgets, Your bank should show.
- **[Decision] Bar style:** Classic (solid) is the default (supersedes Clear by default, 19g). A stored choice is kept.
- **[Decision] Add** is in the phone top bar; the floating button is gone. Home no longer has recent transactions, the budget
  rings, the pace chart or "3 of 8 done".
- **[Correction]** The recorded, month-end and lowest balances were first said to exist elsewhere; they exist only on Home, so
  they are kept there under **Balance details** (closed).
- **[Implementation]** Marks, Next up's "leaves you with" and the words: `packages/data/src/homeTimeline.ts`
  (`buildHomeTimeline`, `nextUp`, `HOME_UI`). Web `ui/Timeline.tsx` and `styles/timeline.css` (last CSS layer); native
  `src/ui/Timeline.tsx`, `src/ui/DayBlock.tsx`.
- **[Mistake, fixed]** A blanket `background: transparent !important` on table cells hid the hover, selected, new-row and
  What-if tints and left the sticky heading unpainted. Scope such resets.
- **[Mistake, fixed]** `innerText` of a figure inside the closed Balance details is empty, so a before/after comparison passes on
  nothing. In e2e tests call `openDetails(page)` or read `textContent` and check its value.
- **[Superseded by Phase 25]** Planning was still long on phones (5,784 px).
- **[Verified] Checks (2026-12-21):** typechecks (root, web, mobile), lint; vitest 1,475; mobile jest 68 suites / 378; full web
  Playwright 569 passed, 10 skipped, 8 failed: 7 tests that still expected the old layout or raced a closing dialog, and one
  real overflow (long Spanish welcome buttons at 320 px). All fixed and those files re-run green; the full run was not
  repeated after that. iOS and Android bundles export. About 50 web specs and 14 mobile suites were moved to the new layout.
- **[Needs verification]** Real iPhone and Android, Safari, screen readers: docs/device-test-script.md §2n (NOT RUN).

## Phase 24 (2026-12-22): "Soft cards" look (web + native)
- **Owner request:** pointed to copilot.money ("The app"), saw a web preview, then "Finish the new look". Layout, order and
  words stay Phase 23's. Presentation only: no change to calculations, schema, backup format or security.
- **[Confirmed decision]** Pale ground #F5F7FB; sections are white 20 px cards with a soft shadow (Dim/OLED: the surface colour and
  a hairline, no shadow). Safe to Spend is a white card on a blue top; the blue top is on Home only. Category icons in their
  colour on a light tint; Home's budgets are rings. **Supersedes** Phase 23's "white ground, no boxes" and "Safe to Spend the
  one blue card", and the coloured dot for categories in Transactions on phones.
- **[Decision] Not copied from Copilot:** its emojis and artwork.
- **[Implementation]** Web: `styles/soft.css` (last CSS layer), `ui/BudgetRing.tsx`. Native: `useBox()` in `src/ui/Card.tsx`,
  `HeroTop` in `src/ui/Screen.tsx` (`hero` prop), `src/ui/BudgetRing.tsx`. In a phone Transactions row the account is no longer
  drawn on native; it is still read out and is in the form.
- **[Fact]** `tokens.css` is written by the web build (`apps/web/vite.config.ts`) from `packages/design-system/src/tokens.ts`.
- **[Mistake, fixed]** Card padding squeezed 320 px phones: figures ran into each other in Next up and left their cells in What-if.
  A box inside a box gets no padding of its own, and phones up to 340 px use tighter padding.
- **[Mistake, fixed]** `:is(...)` takes the specificity of its strongest item, which kept "Short by" black instead of red.
- **[Verified] Checks (2026-12-22):** typechecks (root, web, mobile), lint; vitest 1,475; mobile jest 68 suites / 378; full web
  Playwright 583 passed, 10 skipped, 0 failed; iOS and Android bundles export. New: `e2e/phase24.spec.ts`.
- **[Needs verification]** Real iPhone and Android, Safari, screen readers: docs/device-test-script.md §2o (NOT RUN).

## Phase 25 (2026-12-22): shorter Planning on phones (web + native)
- **Owner request:** "Shorten Planning", then "Finish Planning" after a web preview. Display only: no change to calculations,
  schema, backup format or security.
- **[Confirmed decision]** Up to 760 px wide: the next 3 days and 3 paydays show, then "11 more days through Dec 31" / "3 more
  paydays"; Income, Bills & subscriptions and Transfers & savings start closed with their item count and monthly total; "What
  leads to the lowest point" starts closed but opens at once on a projected shortfall. An empty list stays open (its text says
  what the forecast assumes). Wider screens show everything. Trade-off accepted: one more tap to edit a bill from Planning.
- **[Implementation]** Counts and words: `packages/data/src/planningPhone.ts`. In tests, `openPlanning` (web `e2e/helpers.ts`,
  native `test/openPlanning.ts`) opens every fold.
- **[Verified fact]** Sample data at 390 px: web 5,784 → 2,754 px; native 5,105 (all open) → 2,279 px.
- **[Mistake, fixed]** A component defined inside another component is rebuilt on every state change (a screen reader can lose
  its place). Planning's lists are now a plain function.
- **[Needs verification]** Real phones, Safari, screen readers: docs/device-test-script.md §2p (NOT RUN).

## Phase 25b (2026-12-22): Clear is the default bar style again (web phones + native)
- **[Confirmed decision, owner]** "I want the Clear Liquid glass to be default." No `barStyle` stored means Clear, so it is also
  what the app starts in after its data was erased. Supersedes Phase 23's Classic default. A stored choice is kept.
- **[Implementation]** Only `barStyleOf` and the option order (Clear, Liquid, Classic) in `packages/data/src/barStyle.ts`; no
  schema change. Phase 23's phone header with the screen's title in it exists only in Classic; in Clear the title is on the page.
- **[Known limitation]** Clear has no blur by the owner's choice (19f), so page text can show through behind the tab names.
- **[Lesson]** Tests about one bar style must choose it (`useBars` in web `e2e/helpers.ts`), never rely on the default.

## Phone builds (2026-12-22)
- **Owner request:** "Set up phone builds". Supersedes "no EAS setup for now" (Phase 5A notes). Guide: `docs/phone-builds.md`.
- **[Implementation]** `apps/mobile/eas.json`: `preview` (internal; Android APK) and `production` (store; build number counts up on
  Expo). No new dependency; no `development` profile, because expo-dev-client is not installed.
- **[Verified fact]** Expo's own checker accepts eas.json; `expo prebuild` generates both native projects; expo-doctor 18/20 (the
  other two could not reach Expo's servers from here).
- **[Verified fact, Expo docs]** On an iPhone, Expo Go, development builds and ad hoc builds all need the paid Apple Developer Program.
- **[Needs verification]** No cloud build has run: it needs the owner's Expo login.
- **[Open question]** Permanent app ID before any store upload (now `app.clarity.budget.dev`). Apple's encryption answer is the
  owner's to give.

## Phase 26 (2026-12-22): Reports › Month by month (web)
- **Owner report:** "The month to month area in reports look off." Confirmed on the live site: Net cut off on phones and at
  1280 px, text on the card's edge, months wrapping. Figures were right; no calculation changed.
- **[Implementation]** The web now uses the phone app's rows at every width (net on the right, income and spending under the
  month); each month is a real button. The table is gone. Import's two tables, which had the same edge problem, are inset.
- **[Mistake, fixed]** Phase 23's rule dropping the outer columns' side padding also hit tables inside unpadded cards
  (`.card.flush`), and Phase 24 made those cards visible boxes. After a global table or card rule, look at every table, and
  test that content stays inside its card (page-level sideways-scroll checks miss a table that scrolls inside its card).
- **[Owner preference]** Wants a notification when longer work finishes.
- **[Owner preference]** Wants the full report every time the tests finish, without having to ask.

## Phase 27 (2026-12-22): "Daybreak" and the six colours (web + native)
- **Owner:** "I want it more fresh and nice UI with animations"; chose "daybreak with liquid budget tiles", the sun to be
  movable "with a swipe"; then "Daybreak as default, and add all six in Preferences".
- **[Confirmed decision]** Daybreak is the default. Preferences → **Color**: Daybreak, Lagoon, Blurple, Clear sky, Citrus, Pearl
  (Amanecer, Laguna, Violeta, Cielo despejado, Cítrico, Perla). Clear stays the default bar style; the font is unchanged;
  no new dependency; no calculation changed. **[Superseded]** Phase 24's blue top and white cards; Phase 23's timeline line.
- **[Implementation]** Colours: `packages/design-system/src/looks.ts` (`palettes`, `lookScheme`); saved as `settings.look`
  (optional; missing or unknown = Daybreak: `packages/data/src/look.ts`). Sun days: `packages/data/src/skyDays.ts`, from the
  existing timeline and forecast. Web: `data-look` on `<html>`, `styles/daybreak.css` (last layer), `ui/{Sky,SunArc,RollDigits,LookPicker}.tsx`.
  Native: the same names in `apps/mobile/src/ui`, plus `Liquid.tsx`; `ThemeProvider look`; `cta`, `well`, `solid` in the theme.
- **[Business rule]** The sun shows the projected end-of-day balance of a day through the end of Safe to Spend's window, says so,
  and marks estimates with ≈. A tile's liquid is as high as the share of its budget spent; over budget it is red and says "Over by".
- **[Implementation]** Reduce Motion: no sky, sun or liquid movement. Reduce Transparency (iOS; `prefers-reduced-transparency`
  on the web): solid panels.
- **[Lesson]** Colours chosen by the system and by hand are separate CSS cases: Light chosen by hand first fell back to the old look.
- **[Lesson]** Text can sit on the bare sky, so every text colour is tested against every sky colour, not only the panels.
- **[Lesson]** "No sideways scroll" misses text clipped inside a tile. At 320 px in Spanish an amount was cut; phase27.spec.ts
  now checks each text against its tile's edge and that no name breaks inside a word. An amount is never cut.
- **[Lesson, tests]** React Native Testing Library's `fireEvent(view, 'layout')` is skipped on a view with swipe handlers: call
  `props.onLayout`. The browser preview of the phone app needs a running clock (`clock.install`), or animations never end.
- **[Lesson, speed]** Every full-window sky layer adds work to each frame while a page changes. The web's sky is two layers (four
  colours), drawn at a quarter size and enlarged, moving 10 steps a second. Do not add layers. Measured in Chromium **without a
  graphics card**: phone size, as fast as before the redesign; 1440 px, about 100 ms of late frames per switch (before: 15–20).
- **[Known limitation, tests]** phase10b.spec.ts:276 ("on Budget by the 3rd frame") fails about 1 run in 24 on such a machine;
  the highlight still goes straight to its place. Its limit was not loosened.
- **[Needs verification]** Real phones, Safari, screen readers, speed on an older phone. At 320 pt in Spanish the phone app's last
  tab name reaches the bar's edge.

## Phase 28 (2026-12-22): Insights made easier to read (web + native)
- **[Confirmed decision]** Owner approved: one plain sentence per finding, one main button with the rest under "More", what it
  was compared with a tap away, empty sections as one line. Findings, thresholds and calculations unchanged.
- **[Implementation]** `packages/insights/src/plain.ts` (`repeatedLine`, `spendingLine`, `unusualLine`, `INSIGHTS_PAGE`): words made
  only from a card's existing fields. `Finding` in each app's `features/InsightControls.tsx` lays out every kind of finding.
- **[Business rule]** Cautions stay in view (possibly already scheduled, may have stopped, changed since reviewed, "doesn't mean
  anything is wrong"). Only background goes under "More" or "How this is compared".
- **[Known difference]** A spending change on the phone app has no main button: its Transactions screen has no filter to open.

## Queued owner requests (2026-12-06)
- **"Your bank should show today":** done in Phase 19c (below).
- **Spanish (confirmed request):** "available in 2 languages … EVERYTHING the landing page too". **Owner decisions:**
  Latin America / US Spanish (es-419, decimals typed with a point); "Safe to Spend" = **"Disponible para gastar"**.
  Working defaults (not yet confirmed): follow device language with an English/Español setting; "$" kept; Spanish dates;
  typed dictionaries (no new dependency) so missing Spanish fails the typecheck; native-speaker review before release.
- **Order:** passkey commit → bank-today card → 19b household owners (done) → 19d bar style (done) → 19e net worth chip (done) → 19f Clear bar style (done) → 19g Clear default + drag bubble (done) → 19h bar glass on controls (done) → Spanish (infra + landing + shell/Home done in 20a; everything else in 20b).

## Phase 29 (2026-12-22): Reports weeks, Budget ring, starter page (web + native)

- **Confirmed request (owner):** fix three visual problems only; the current blue identity on the starter page; no change to
  calculations, definitions, storage or the onboarding order.
- **Verified:** `WeeklyBars` is one list (chart and figures together; `WeeklyList` removed). `packages/data/src/ringParts.ts`
  groups and colours the ring; amounts and shares are still `buildSpendingShare` / `budgetRingSlices`. From seven categories the
  smallest are one grey part: their sum, and that sum's own rounded share (so it can differ from adding the rounded shares).
- **Verified:** `WelcomePreview` builds the sample workspace in memory after first paint; it writes nothing.
- **Terminology:** Reports' first chart is "{Month Year} so far": this month against LAST MONTH by week. It is not planned against
  actual; the owner called it "Planned so far" because last month was a dashed outline.
- **Native (owner: "Add these to the mobile app too"):** `ui/WeeklyBars`, `SpendingRing` in `ui/Charts`, `features/Welcome` +
  `WelcomePreview`, `BrandTheme` in `ui/theme`. Colours in `ui/viz.ts`; `test/phase29.test.tsx` fails if they differ from the website's.
  The welcome buttons now read as on the website ("Explore sample data", "Restore a backup"). Not run on a device.
- **Known limitation:** a category under about 1% is a hairline in the ring.
- **Lesson:** after a window resize the Budget pace chart is too wide for under 0.1 s until it measures itself; poll in tests.

## Web updates switch on (2026-12-22)
- **[Verified] Cause:** the new service worker waited until every Clarity tab was closed; the app never sent `SKIP_WAITING`, so the
  "A new version of Clarity is ready." banner never appeared and Check for updates kept saying "downloading". Reproduced with real
  builds: b881702 and 24cd3f5 stayed old through 4 reloads, then opened 27bdff7 once all tabs were closed, vault intact.
- **[Confirmed decision]** The person decides: Reload sends `SKIP_WAITING`, waits for the switch, then reloads that tab only. Other tabs
  are offered the same button. "Later" hides it until the next visit or Check for updates. `platform/update.ts`, `ui/UpdateBanner.tsx`.
- **[Rejected]** Taking over automatically (`skipWaiting` + `clientsClaim`): it deletes files an open old tab still loads later (the
  statement import worker) and mixes versions without anyone choosing it.
- **[Lesson]** `update.spec.ts` only simulated the event. `e2e/update-switch.spec.ts` serves two versions on one address with the real
  worker; it fails 4/4 on 27bdff7.
- **[Known limitation]** Versions up to 27bdff7 can't be fixed from the server: each device must close every Clarity tab (and the
  installed app) once more to get this fix. Later updates use the button.
- **[Needs verification]** Safari and the installed iPhone app (tests use Chromium only).

## Phase 11B (2026-12-22): four reliability defects and iPhone guidance (web)
No change to calculations, encryption, vault/backup format, passphrase, recovery key or import rules.
- **[Confirmed decision] A started download is not a backup.** A web page is never told whether a download was saved. `makeBackupFile`
  records nothing; "I have the file" calls `confirmBackup`, which sets Last backup (the time the file was made) and lowers the change
  count by what the file holds. "It didn’t save", or leaving Settings, records nothing and Home keeps reminding.
- **Backups read storage, not the tab's copy:** the file includes other tabs' saves, every record is opened first, and a tab whose
  workspace was replaced makes no file (its keys could not open those rows).
- **Another tab's save is shown.** The saving tab sends a `saved` message (older versions ignore it); focus, visibility and a 15 s check
  cover missed messages. `refreshIfChanged` loads the new data only if nothing is being filled in: no dialog, no `[data-draft]` page
  (Import from reading to review, Capture with drafts), no focused field. Otherwise the numbers are marked out of date (`BehindBanner`).
- **[Rule] Never load new data under an open form.** The revision would become current and the form's old values would pass the write
  check. A new page that keeps its own copy of saved values needs `data-draft`, a dialog, or an effect that follows the saved value (as
  Minimum cash reserve now does).
- **Import reader:** `ImportClient` handles worker load failure and a 15 s load limit (the worker says when it has loaded; reading itself
  has no limit). The page offers Reload Clarity or Try again. Nothing is saved before the review is committed.
- **[Lesson] Faking a second version:** rename every script, not only the changed one. The service worker cache is keyed by name, so a
  script that changes but keeps its name stays old. Real builds rename them (checked by changing only the worker).
- **Tests:** `e2e/phase11b.spec.ts` (19; 18 fail on 9e06865), `packages/data/test/phase11b-backup-refresh.test.ts` (11).
- **[Superseded by 11C]** The phone app still recorded the backup before the share sheet opened.
- **[Needs verification]** All of it on a real iPhone (Safari and Home Screen): docs/device-test-script.md, "Phase 11B".
- **Older two-tab tests:** `phase4a514` and `whatif` now fill tab B's form before tab A saves, and `insights-persist` turns off the message
  and the 15 s check in tab B. Without that, tab B is already up to date and there is nothing to refuse. The refusal checks are the same.
- **[Superseded by 11C]** "The page stays blank for 2 s after unlocking" was wrong (a test artifact); the Clear bar's contrast is fixed.

## Phase 11C (2026-12-22): reliability and accessibility closure (web + phone)
No change to calculations, transactions, encryption, vault or backup format. No new dependency.
- **[Verified] The blank page after unlocking was not real.** Playwright's `clock.setFixedTime` covers the whole browser context and moves
  `performance.now()` away from `document.timeline` by the time since it was first set; Motion starts its fades at the first, the browser
  plays them on the second. Same stored data without the fake clock: fully visible in about 0.25 s (0.73 s with the processor 6x slower).
- **[Lesson]** Measure animation timing only in a browser context where the fake clock was never used (e.g. a second persistent context on the
  same profile). Dialogs still enter with Motion's Zoom, so under the fake clock a new page's dialog can be invisible for a while.
- **[Implementation]** The page fade is CSS only (`page-in`, 220 ms, 8 px). It had been doubled by Motion since Phase 17.
- **[Confirmed decision] Phone backup asks, as the web does.** `expo-sharing` 58 resolves the same way for saved, sent and cancelled (iOS drops
  `completed`; Android ignores the result). The written copy is checked, and it outlives the sheet, because on
  Android the chosen app may still be reading it (lifetime: see 11D). `exportBackup` (records at once) is used only by tests.
- **[Implementation] Clear bar:** light tint 64 % (was 52 %); dark keeps 52 % and dims only what shows through (`brightness(0.5)`).
- **[Rule] Contrast on see-through surfaces is measured from the screen** (`tabLabelContrast`, e2e/helpers.ts): backdrop painted behind, names
  hidden, worst pixel of each name's box. Lowest now 4.66:1 (Lagoon, light, over black); before 2.50:1 (Lagoon, dark, over white).
- **[Implementation] Out-of-date message:** `NoticeSlot` in the page and in every Dialog; `BehindBanner` goes to the newest one, in the layout,
  so it covers no field and is inside the dialog's focus order. The update banner waits while it shows.
- **CSV:** "Your browser was asked to download …", never "saved".
- **Tests:** `e2e/phase11c.spec.ts` (12; 9 fail on d53e282), `apps/mobile/test/phase11c-backup.test.tsx` (5; 4 fail on d53e282).
- **[Superseded by 11D]** The phone's CSV export deleted its copy when the sheet closed.
- **[Known limitation]** Phone tab names on Apple's glass can't be measured without a device.
- **[Proposal]** `Directory.pickDirectoryAsync` (already in `expo-file-system`) could save straight to a chosen folder and check the file.

## Phase 11D (2026-12-22): reliability verification and phone export safety
No change to calculations, encryption, vault, backup or CSV format. No new dependency.
- **[Verified in the installed source] Sharing tells nothing.** `expo-sharing` 58 resolves when the sheet or chooser closes, the same for saved,
  sent and cancelled; on Android that can be before the chosen app has opened the file. Only a failure to open the sheet is reported.
- **[Confirmed rule] Shared copies are removed by age, never because the sheet closed or the person answered** (`platform/sharedFiles.ts`): each in
  its own folder `cache/shared/<time>/`, kept one hour after the sheet closes, removed at start, on return, each minute while open (also
  locked) and before the next share; all at once by Delete all data. CSV and backup use the same path.
- **[Known limitation]** An app still reading after an hour loses the file. The CSV copy is not encrypted: it stays in the app's private storage
  for that hour, or until Clarity next opens.
- **[Verified] Reduced motion:** the `*` rule gives every element a 1 ms transition, also ones without any. The sidebar highlight slid for a frame
  because of it, and `phase10b` "selection motion" failed under load (38 of 60 on 11C, 6 of 60 on 11B). `.nav-thumb` now has none; the
  unchanged test passed 150 of 150. The same rule shortens animations to 1 ms, so a new page started see-through; `.main-inner` now has
  `animation-name: none` with reduced motion (`phase17` failed once in a full run because of it).
- **[Rule]** Something that must be instant with reduced motion needs `none`, not the 1 ms default.
- **[Lesson]** Don't explain a failing test by "timing" until a frame trace shows the cause. Two explanations here (fake clock, sampling) were incomplete.
- **[Lesson]** A test that fails something "twice, then works" depends on order. `phase11b` "a temporary failure" now switches the reader back on itself.
- **[Implementation] Reload with unsaved work** (open dialog or `[data-draft]`) asks first: "Reloading loses what you haven’t saved here."
- **[Verified] Restore** is all or nothing in both apps, also when storage fails part way (tests stop it at several writes).
- **Tests:** `e2e/phase11d.spec.ts` (6), `apps/mobile/test/phase11d-export.test.tsx` (11), one more in `sqlite-identity`.
- **Device checklist:** docs/device-test-script.md, "Release check: start here". NOT RUN.

## Phase 12B (2026-12-22): lost changes, unsaved-work warnings, temporary copies (web + phone)
No change to calculations, encryption, vault, backup or CSV format. No new dependency. Local only until the owner says "Push".
- **[Verified] Cause of lost changes:** `useRun` worked a change out from what was on screen, then waited for its turn to save. If an earlier change
  or another tab's data finished in between, whole old records (often all of Settings) were written under the new revision, so the stale check passed.
- **[Rule] A change is worked out at its turn:** `store.apply(() => ops)`. Never `store.apply(ops)` with ops made from `store.data` in an app. The store
  refuses (StaleDataError) if newer data was loaded from storage since the person acted, and refuses ready-made ops if anything changed since.
- **[Rule] Undo** (`ops.ts` `undoOps`) puts back only what its change set; newer values in the same record stay; if that is impossible it throws
  UndoError and changes nothing. An Undo button belongs to its own change: `const undoLast = useUndo()`, `run: undoLast()`. Never `store.undo()` in a screen.
- **[Rule] No ignored save results:** `useSave()` (`state/changes.ts`, both apps) shows a refusal; forms use `useRun` and show it themselves.
- **[Rule] Unsaved work (web, `lib/unsaved.ts`):** `data-unsaved="page" | "dialog" | "reload"`, set only while something would be lost. `data-draft` is different: it
  also holds back another tab's changes. Phone: `useLeaveGuard` (statement import, To review); What if has its own.
- **[Rule] Temporary copies (phone):** `removeAllCopies()` covers `cache/shared`, `cache/expo-sharing-tmp` (expo-sharing's own iPhone copy of a backup) and
  `cache/DocumentPicker`. Used by Delete all data, a successful restore, and a start with no data. The one-hour rule is unchanged.
- **[Implementation] Delete all data** returns `deleted`, `incomplete`, `changed` or `failed`, and each but the first is said.
- **[Known limitations]** The reload question is the browser's own and does not appear in Safari on iPhone. Locking (by hand or idle) still discards an open form or What if.
  The reload question needs the person to have touched the page first. `disableBiometric` ignores a keychain failure.
- **Tests:** `packages/data/test/phase12b-stale-writes.test.ts` (17), `apps/mobile/test/phase12b.test.tsx` (17, the phone's SQLiteAdapter on a real SQLite engine, `test/realSqlite.ts`),
  `apps/web/e2e/phase12b.spec.ts` (16). Overlaps are made by holding storage or encryption, never by waiting.

## Phase 13A (2026-12-22): the four defects of the 12C audit (web + phone, local)
- **[Verified]** An open edit form follows its saved record (`packages/data/src/formMerge.ts`, `state/formSync.ts` in both apps, `ui/FormChanges`). Newer data loaded under it: untouched fields take the new value, a field changed on both sides must be decided before Save, and a record deleted elsewhere closes the form instead of being added again. Used by the transaction and scheduled-item forms (both apps) and the web account form. New edit forms that send several fields at once must use `useFormSync`; dialogs that save only the one value being set need not.
- **[Decision]** Before this, a second Save after "The latest data is now shown" silently put the form's old values back. A refusal is not enough: the form has to change too.
- **[Verified]** Restore is one storage step: `replaceAll` also stores the revision, an older backup's upgraded rows are prepared first, and the device id is read first. Nothing after it can make a finished restore look failed. Don't add a step that can throw after `replaceAll`.
- **[Verified]** `disableBiometric`, `forgetDevice` and `forgetPasskey` return false when the device refuses. Delete all data, restore and the switches say so, and startup tries again (phone: no data here, or the flag marked `remove`; web: no data here, or a record of another workspace). On iOS, deleting the app does not remove its Keychain items, so never advise that for a leftover key.
- **[Verified]** The phone's scheduled-item form no longer removes an end date set on the web (found while fixing M1).
- **[Open]** Not checked on real devices: Keychain/Keystore refusal, Face ID, Safari. Low findings of 12C (Ctrl+Z skipping newer changes, Undo leaving a return or an owner without its record, an exception outliving its deleted item, a change dropped by a lock) were fixed in Phase 54.
- **[Decision]** Before a Playwright run, ports 4173 and 4174 must be free: the config reuses a running server, which can hold an older build.

## Phase 30 (2026-12-22): Quick add and the spending pace line (web + phone, owner-approved, local)
- **[Decision]** A plain Add (the + button, N) opens Quick add: amount, category, Save. Anything prefilled (Edit, Mark paid, Can I afford this?), "More options", another type
  (Income, Transfer, Refund), What-if (web) and a workspace without accounts open the full form, with everything typed carried over.
- **[Implementation]** Every rule is in `packages/data/src/quickAdd.ts` (`quickAddView`, `quickToFull`, `quickCategories`, `paceHeadline`), used by both apps: remembered place, possible
  duplicate, scheduled payment, history before the confirmed balance. Change it there, never in one app.
- **[Business rule]** A blank "Where?" saves the category's name as the merchant. A known place brings its account unless one was chosen. Categories are ordered by use in the last 90 days.
- **[Business rule]** Pace line on Home: "a day from here" = left in the budgets ÷ days left, today included, rounded down. Fast or Room to spare = more than 5% of the month's budgets
  away from an even pace (working assumption, chosen by the assistant). It counts budgeted categories only and says so; it says when Safe to Spend allows less a day.
- **[Implementation]** Web `Dialog`: when one dialog replaces another, closing the last returns focus to the first opener, and typed work carried over still counts as unsaved.
- **Tests:** `packages/data/test/quick-add.test.ts`, `apps/mobile/test/quick-add.test.tsx`, `apps/web/e2e/quick-add.spec.ts`. Browser tests that need the full form use `openFullForm()` in
  `e2e/helpers.ts`; phone tests call `setAddPrefill({ kind: 'expense' })`.
- **[Open]** Not checked on a real phone: the keyboard over "Where?" and notes, the date picker opening by itself, VoiceOver and TalkBack.
- **[Lesson]** The phone's web export (screenshots only) needs `validatePath` and `listAsRecords` stubbed in the exported copy since Phase 11D; expo-file-system has no web version.

## Phase 31 (2026-12-22): the week card, and one way for things to move (web + phone, owner-approved, local)
- **[Decision]** Tapping a week of spending (Home's pace line, Reports) opens what made it up: categories that add up to its bar, a comparison with the same days last month, refunds and the
  largest purchases. All figures come from `packages/data/src/weekDetail.ts`; the phone's card has no "See this week in Transactions" (its Transactions tab takes no filter from another screen).
- **[Decision]** One shared movement, not an effect per screen: a part opened by a button uses `ui/Unfold.tsx` (one file in each app), web `<details>` use the rule in `base.css`. Content is
  complete from the first frame, closed content is not there, and Reduce Motion makes it instant. Also shared: rows of To review close up when dealt with, a saved row glows (`packages/data/src/fresh.ts`),
  the phone's choice slides, its toast slides (never fades: glass loses its blur on iOS) and a month comes in from its side.
- **[Non-goal]** Money counting up from zero, rebuilding a page at each visit, animation or video libraries on the phone (React Native `Animated` only).
- **[Lesson]** Never declare a component inside a component and use it as `<Part />`: it is a new one at every render, so nothing inside can open, focus is lost and animations restart. This was so for
  Planning's paid list (web) and the Budget tiles (the phone refilled every tile at each tap). Call it as a plain function, with a key.
- **[Lesson]** `overflow: hidden` keeps a child's margins inside and `visible` lets them out; the web Unfold is `flow-root` so its end is not a small jump.
- **Tests:** `packages/data/test/{week-detail,fresh}.test.ts`, `apps/mobile/test/unfold.test.tsx` (fake clock), `apps/web/e2e/{week-card,phase31}.spec.ts` (heights read frame by frame).
- **[Open]** Smoothness on a real phone is not checked.

## Phase 32 (2026-12-22): what the live check of 24ef17a found (web + phone, local)
- **[Verified]** Live check: no lost, reverted or half-restored data. Four small faults, all fixed here.
- **[Business rule]** A total in a sentence keeps its minus sign (more refunds than purchases); only a difference ("$51.00 less") is written without one (`weeklyWords`).
- **[Implementation]** Never show the crypto layer's own words: `DecryptionError` has text in both languages, and a restore of a file with unreadable records says the backup is damaged and nothing was changed.
- **[Lesson]** `{rows.length > 0 && <group with AnimatePresence inside>}` removes the last row without its movement. A group that can empty is itself a leaving thing: `LeavingPart` (web), `LeavingRows` of
  groups with `gap` and `empty` (phone). "All caught up" comes after the last row has closed.
- **[Implementation]** Under 360 pt the phone's floating tab bar is 4 pt from the screen edges with 6 pt inside its ends: its round corners cut "Reportes". Measured in the web preview only, not on a phone.

## Phase 33 (2026-12-22): the sun on a fast swipe (web + phone, local)
- **[Owner]** "When you move it too fast it jumps, I want it to still move in the same direction."
- **[Verified] Causes:** left and top were animated separately, so a big change of day cut straight across the sky (up to 107 px off its path); and a flick whose movement came only with the release was read as a tap, which could send it backwards.
- **[Lesson]** React Native's PanResponder starts `dx` at 0 when it takes the touch, so a fast swipe lost what the finger had already moved. SunArc.tsx keeps that part (`from.dx`).
- **[Rule]** One value moves, its place along the path (web: the registered `--sun-at` in daybreak.css; phone: `along` in SunArc.tsx), and both coordinates come from it. The curve is written in SunArc.tsx and daybreak.css: change both. It stops at the finger's day; it does not coast on after the finger lifts.

## Phase 33b (2026-12-22): the bottom bar's slider (web + phone)
- **[Owner]** "The bottom bar slider seems buggy when we move it around."
- **[Verified] Causes, web:** after a slide by touch the next tap was ignored (a flag waited for a click that touch never sends), a slide that started a little up or down before going sideways was given to the page and dropped (`touch-action` is now `none` on the bar), and a finger that came down away from the slider made it leap (95 px in one frame; now 37 at most).
  **Phone:** it jerked backwards where two tabs of different width meet, leapt to the finger, stayed between tabs when let go over the open one, and read the bar style of its first render.
- **[Implementation]** Both apps use `packages/data/src/tabLens.ts`: centred under the finger, its width going over from tab to tab, and a first distance that eases away in 260 ms. **[Superseded]** Phase 19i's 140 ms glide behind the finger and the fixed 64 px width.
- **[Implementation]** Phone: the lens is two views, one that travels (native driver) and one whose width changes (JS). One view can't have both.
- **[Lesson]** Place it in the move handler itself; waiting for the next animation frame left it a step or two behind the finger about 1 time in 24 (caught by `phase19g`).
- **[Open]** Not checked on a real phone.

## Phase 34 (2026-12-23): the starter page and its tour (web + phone, local)
- **[Owner]** "Can you make it better?", and an animation like a recording of a dashboard that builds itself under a moving camera. Decided: it plays **on a tap**, on the current blue sky, with the sample data unchanged.
- **[Rejected by the owner]** The separate Apple-style preview's look ("its enough with the animated video"); Play beside the figure and Stop over the cards ("placed strangely"). It is one button, centred under the picture, that changes between "Play a short tour" and "Stop the tour" and never moves.
- **[Implementation]** Order: name and Restore a backup, the words, Safe to Spend with its sun on the open sky, the tour's button, Get started, Explore sample data, privacy. **[Superseded]** Phase 29's card layout and its tab order.
- **[Implementation]** Cards, places and every time are in `packages/data/src/starterFilm.ts`; figures come from the same builders as Home, Budget and Reports. Web: `features/StarterFilm.tsx` (WAAPI camera, CSS pieces). Phone: the same file name, one clock on
  the animation thread, the ring's drawing on JS. React Native `Animated` only. The sun rises (`skyRiseDay`) only after a tour that played to its end.
- **[Rule]** The page opens still. Stop, or a tap on the picture, goes back from where the camera is; from the keyboard at once. No tour under Reduce Motion. The other three cards are hidden from screen readers.
- **[Business rule]** On the first days of a month there is too little spent for a ring: the month before is shown and named ("spent in November").
- **[Layout]** 390 × 664 is full: Explore sample data ends at 661. Anything added above it pushes it off the first screen.
- **[Lesson]** React Native's jest setup ends every native animation after 16 ms; `realAnimationThread()` in `test/phase29.test.tsx` keeps its real length.
- **[Lesson]** A paused WAAPI animation past its end is not in `getAnimations()`; to record the page frame by frame, finish it first.
- **[Open]** Not checked on a real phone or in Safari.

## Phase 35 (2026-12-23): the spending ring answers a tap (web + phone, local)
- **[Owner]** Approved after the Scrolltide review: tap a colour of "Where it went" and see that category in the centre.
- **[Implementation]** A tap on a colour or on a category's row puts its name, amount and share in the centre and fades the other pieces; the same again, or the centre, brings the total back. The choice stays on Planned, Spent and Left where the category is there too. Web: a mouse shows it on the way over. The rows are buttons, for the keyboard and screen readers; the drawing stays hidden from them.
- **[Implementation]** `ringPick` and `ringHit` in `packages/data/src/ringParts.ts` serve both apps. One surface takes the taps, and a piece narrower than 16° counts as hit within 8° of its middle, or a 1% category could not be tapped. No calculation changed.
- **[Lesson]** A press in React Native's browser preview has `offsetX`, not `locationX`; without a place it was read as the last piece. A press without a place now changes nothing.
- **[Licence]** scrolltide.co is a paid library whose terms forbid recreating its components with AI without a plan. Nothing in Clarity comes from it; do not imitate its components.
- **[Open]** Not checked on a real phone or in Safari.

## Phase 37 (2026-12-23): Settings redesigned (web only)
- **[Owner]** "Redesign the settings area, make it better."
- **[Implementation]** A list in three groups (Your money, This app, Your data), each row with its state ("3 accounts", "No backup yet"), and one section at a time. Below 1180 px the list and the section take turns, with a "Settings" way back; from 1180 px they are side by side. `features/Settings.tsx`, `ui/SettingsRow.tsx`, `styles/settings.css`.
- **[Implementation]** The section is in the address (`/settings#backup`). All eight stay mounted, so half-typed text and a backup waiting to be confirmed survive a look elsewhere. Back asks before closing a dialog with changes (`mayLeaveDialog`).
- **[Implementation]** Renaming a category is a dialog with its name and icon, not the browser's prompt. "Update balance" is a visible button on each account.
- **[Unchanged]** What each setting does, its wording, storage and calculations.
- **[Superseded]** Every section on one long page with a link grid on top (Phase 3a, 10G); "no icon squares in the Settings list" (Phase 10H).
- **[Lesson]** Look at Spanish at every width: "Copia de seguridad y exportación" wrapped and ran into the next row, which no English picture showed. `phase37-settings.spec.ts` checks it at 320, 390, 768 and 1280 px.
- **[Tests]** `SETTINGS` and `section()` in `e2e/helpers.ts`: every-screen checks cover the list and all eight sections.
- **[Implementation]** Since Phase 42 it wears Daybreak's own cards and wells (`--glass`, `--glass-well`), not the rejected glass; the six-colour picker and the check boxes are the live ones.
- **[Fixed]** A section slides in 14 px, less than the page's margin: with 22 px the page was wider than the phone meanwhile.
- **[Open]** Website only. Not checked in Safari, on a real phone or with a screen reader.

## Phase 58 (2026-12-25): the demo's lens in the app's own bar (web, live since `7941017`)
- **[Implementation]** `ui/glassBar.ts`, `ui/TabBar.tsx`; tests in `e2e/glass-lens.spec.ts`. The bar at rest is untouched. **A tap** keeps the lens up at least 380 ms from touch-down (`SHOWN`; it was up 50 to 220 ms), also on the tab one is on; the keyboard and screen readers only slide the pill. **The name under the lens** takes the look's accent by day and stays white by night (owner, asked "Why does it change colour to cream?": "Keep names white"), stretches and splits into colours at the rim (softer by day), and grows by 23 %, long ones (from 72 px) by 10 %; the lens is as wide as that needs.
- **[Rule]** The accent under the lens gives way to the names' own colour where the glass behind it asks for it (a dark button by day, a white one by night), worked out per point in the shader (`accent()`). Lowest measured, all six looks by day, night and OLED: 4.74:1.
- **[Fixed]** (1) After a slide by touch, the next tab chosen with a screen reader was ignored: only a click within 100 ms of the slide's end is dropped now. (2) When the browser takes the drawing away it is made anew (waits 0.4 s and longer each time, five tries). (3) A mouse that leaps off the bar and is let go outside left the lens standing.
- **[Lesson]** Measuring on the bar: photograph the whole bar and crop. A screenshot clipped to one name makes Chromium work out the frost behind it differently (125 instead of 108) and gives false contrast.
- **[Lesson]** Check Spanish on the lens too: its names are all long, and the first version bent their ends or did not enlarge them at all.
- **[Verified]** Frame times while sliding are as before (software graphics, 3x); works in WebKitGTK 2.52.6. **[Needs verification]** A real iPhone or Android.
- **[Owner]** "Can you make a bit more smoother?" (2026-12-25). **[Implementation]** The lens has its own, calmer springs (`SLIDE`, `RISE`, `SINK`, `STRETCH` in `glassBar.ts`, about the demo's; longer for a far tab), no longer the app's `SLIDE`. A late frame no longer makes it leap: it goes on at the usual pace (`pace`).
- **[Verified]** Largest step between two drawings after a tap: 14 to 19 px before, 8 to 11 px now; Reports to Home 72 before, 25 now. While a finger slides, frames were even already (16.7 ms).
- **[Open]** On a processor slowed 4 times, one frame of 70 to 100 ms remains in a tap: the browser lays out the new page. The lens waits there. Only lighter pages would remove it.

## Phase 59 (2026-12-25): the glass lens in the phone app's bar (on GitHub since `54d0ae2`; needs a new phone build)
- **[Owner]** "Add the new glass bar to the phone app too". Bar style **Clear** only; Liquid, Classic and the More tab are unchanged, and at rest the bar looks as before.
- **[Implementation]** `src/state/tabGlass.ts` (sizes, springs, pure) and `src/ui/TabGlass.tsx`; the gestures are in `app/(tabs)/_layout.tsx`. The phone app has no WebGL, so the lens is made of views: a larger second copy of the names inside a clipping pill, and the first copy cut away beside it. React Native `Animated` only, no new package.
- **[Implementation]** iOS 26: Apple's `GlassView` inside the pill (switched 'none' to 'clear', never faded by opacity). Elsewhere: a drawn fill and rim. With Reduce Motion or a screen reader: the plain pill.
- **[Owner, 2026-12-25]** "Remember to keep the bottom bar logos white, they change colour". By night every icon in the bar is white in Clear and Liquid, at rest and under the lens, in both apps (the chosen one was the accent on the phone and in the website's Liquid). By day the bar is light, so icons stay dark and the chosen one keeps its colour. Classic is unchanged.
- **[Known limit]** Names are enlarged but not bent or split into colours at the rim, unlike the website. That needs a drawing library (Skia, for example), which is not installed or approved.
- **[Rule]** Hide the plain names on a view *inside* the Pressable: iOS gives no touches to a view with opacity 0. Never mix native-driven and JS-driven values on one view (a test covers it).
- **[Rule]** Next to the screen's edge the lens is narrower, so that it stays on the screen. A neighbour's name fades out of the lens (Spanish names stand close together). The copies are clipped to the bar, or the page scrolls sideways.
- **[Lesson]** The browser preview always reports a screen reader (react-native-web), so it shows the plain pill until that answer is changed in the exported copy. The Budget page has tabs of its own: look for the bar's tabs inside `tab-capsule`.
- **[Verified]** `test/phase59-glass.test.tsx`; random gestures in the browser preview at 320, 360 and 390 px. **[Needs verification]** A real iPhone (Apple's glass above all) and a real Android phone; smoothness there.

## Phase 60 (2026-12-26): the independent QA review, tier by tier (website and shared code, local)
The owner pasted an independent QA/UX/design review of the sample data (day: Dec 26, 2026) as the work to do: reproduce first, then High, then the design fixes D1 to D6, then Medium, then Low. **[Owner's rule] Stop after each tier and wait for the go-ahead.** Calculations stay as they are; every fix is presentation, checking of entries, or interaction.
- **[Verified] High, reproduced on the live build and fixed locally:**
  - H1: a double-click on Save opened Edit on the row under the button (on a phone the second tap went to Reports). `lib/clickThrough.ts` stops a press within 600 ms and 24 px of one that was in something closed since. The keyboard is never stopped, and typing between two presses means they are not a double-click (**[Mistake, fixed]**: the first version stopped Save after an amount was corrected).
  - Found with it, not in the review: on a phone a double tap on Save skipped the "very similar transaction" question and saved it twice. Both forms ignore the second press of the double-click that brought the question up.
  - H2: Planning's card items say which payment holds them; a full-balance payment says what it is made of ($253.41 owed today + Streaming $15.49 = $268.90 on Jan 25). `cardPaymentNotes` in `packages/data/src/planningParts.ts` reads the forecast and leaves a line out when its parts would not add up.
  - H3: list totals use the amounts their rows show (`planTotals`): bills $1,621.89 a month, $19,462.68 a year (were $1,618.49 and $19,421.88, from the usual $88.00). What a total leaves out or averages is named under it.
  - H4: a typed merchant name can have 100 characters (`MERCHANT_MAX`), with a counter in the field and the reason when it is longer. A longer name already saved or imported stays whole. Lists show two lines, messages 24 characters.
- **[Rule]** The tests that answer the duplicate question wait 900 ms first (600 ms after it has been drawn, Phase 61): sooner is the same double-click.
- **[Rule]** The phone app shares H2, H3 and H4's limit through `packages/data`; its field has no counter yet.
- **[Owner, decided 2026-12-26]** Where the review meets earlier decisions: the glass stays behind amounts and is made more solid only where contrast fails; the sky and water keep moving; Inter stays; the starter page keeps its blue look; it says "Free while in beta"; no support contact until the owner gives a public address; it says plainly that this is a beta without its own web address. **[Owner, 2026-12-26]** No support contact yet and no placeholder for one: **raise it again before any public launch**. No domain yet: the beta note covers it.
- **[Implementation] Design tier (website, local):**
  - D1: the mark is a C with the sun rising inside it, white and #FFB340 on the app's blue #2559DB, no gradient. `favicon.svg` and the three PNG icons; the separate landing page has the same file. The phone app still has the old icon. **[Mistake, corrected]** "Amounts on glass have at least 5.0:1" was measured with the sky held still. Through the whole cycle (`sky-drift`, 10 points, every scroll position, 390 px) the worst amounts at night are 3.82:1 (Reports, "Compared with last month", $2,058.08), 4.32:1 (Planning's "Lowest $1,171.23" on the chart) and 4.36:1 (Reports, +$1,661.92); by day 4.93:1. Other texts under 4.5:1: "Play a short tour" (4.44 day, 4.30 night), Home's note under Next up (4.16 day), Budget's "Not budgeted" names (3.09 day, 3.87 night), Planning's "What if…" (4.31 night), small percentages in Reports (4.03 night). They were there before this tier. **[Rule]** Measure contrast through the sky's cycle, by area (a star pixel reads as 1.06:1). **[Open]** Making those panes more solid; not measured: the sun dragged to another day, the other colours and glass settings.
  - D2, D6: `features/WelcomeFacts.tsx`, below the starter page's first screen: three real pictures labelled as sample data, then seven facts. Everything there must stay true: change it with the import formats, the price, the address or sync.
  - **[Command]** The pictures come from `node scripts/starter-shots.mjs <address of a running build>` (English and Spanish, day and night). Run it again when Planning, Can I afford this? or Budget change. They are not in the offline copy (`globIgnores`).
  - D3: each way in has a line of its own. On a phone 720 px high or less the subtitle is left out so all three fit with the tour button.
  - D4: under Safe to Spend one line says what it means. On phones "Can I afford this?" is under Next up, so the first upcoming item is on the first screen at 360, 390 and 440 px.
  - D5: from three rows on (`lib/sameBadges.ts`) a repeated badge is one line above the list: "16 of these 17 are from before you added Everyday Checking". Opened, it explains and marks the rows. Planning says once what ≈ marks; each row keeps its ≈ and its spoken explanation.
- **[Verified]** Full browser suite 872 passed, 10 skipped; unit tests 1,681 passed; lint and types clean.
- **[Partly done]** D4: Home still repeats figures (budget rings, "Balance details"). **[Owner, 2026-12-26]** Both stay for now; the owner decides after seeing the live Home on a phone.
- **[Verified live, `ab1d2e0`]** Sample screens, price line, badge line by tap and keyboard, no sideways scroll at 390 px. A double-click on Save adds one row and opens nothing on a computer.
- **[Superseded by Phase 61]** H1 with real touches: the 600 ms were counted from the first press, so on a slow phone the second tap opened Reports.
- **[Known inconsistency, accepted by the owner]** The phone app still has the old logo and the old Home, Transactions and Planning layout. Bring it in line later.

## Phase 61 (2026-12-26): the double tap on slow phones, contrast over the moving sky, the starter pictures (website and shared colours, live since `cdf16cd`)
- **[Owner]** Both close out before Medium: the double tap must not depend on timing and must be tested with real touches on simulated slow phones; every text at least 4.5:1 at the sky's worst moment, amounts and labels; picture and caption must match exactly. "Known failures get fixed in this pass, not carried."
- **[Mistake, fixed] Cause of the double tap:** the guard counted 600 ms from the first press. A phone six times slower had not even closed the form by then, so the guard had run out when the page came back. Mouse tests on a fast computer could not show it.
- **[Implementation]** `lib/clickThrough.ts` follows the page, not the clock: from the moment the pressed form leaves the page, nothing under it can be pressed until the leaving picture is gone and the page has been drawn twice on time (`settle`); no click counts until a new press was let through. Moments are `event.timeStamp`, when the finger touched, not when the phone got round to it. Only then does a 600 ms rest begin, in the same place (44 px) alone. Scrolling, the keyboard and assistive technology are never stopped. "Save anyway" uses the same (`beforeSeen`).
- **[Known limit]** A tap in the same place more than 0.6 s after the page has settled is a tap on what the person sees, and works.
- **[Test]** `e2e/qa-touch.spec.ts`: real touch events by the finger's own clock, at normal speed and 6 times slower. Its four double-tap tests fail on the version before.
- **[Decision, permitted by the owner] By night:** panes are the sky's own dark at 30 to 40 % instead of white (`SMOKE`), stars behind words are dimmer (`STAR`), the bright ones are beside the moon where there are no words. OLED keeps white panes. The sky, stars and water still move. Never put a white tint under light text on the coloured sky.
- **[Test]** `looks.test.ts` checks every text colour on the sky, a pane and a field in it, over every sky colour and with a star behind, in six colours.
- **[Rule]** The day's worst case is 4.5 to 4.6 in Clear Sky: a lighter label or a deeper sky colour there needs measuring again.
- **[Rule]** Starter captions say only what the picture shows. Pictures are remade with `node scripts/starter-shots.mjs <url>` after any change of colour; it now frames a payday, and the price with its answer.
- **[Mistake, fixed before release]** The first rewrite ignored a press right after typing in what had just opened (What-if: choose, type, Save). Typing or a key ends the watch (`qa-touch.spec.ts`).
- **[Rule for tests]** A robot that presses within about 0.2 s of a form closing is stopped, as a person's second tap is. Use `breath(page)` in `helpers.ts`; never shorten the guard for a test.
- **[Verified] Worst contrast, all six colours, day, Dim and black, 390 px:** 4.53 (starter by day; Insights in Clear Sky). Amounts: 4.55 (Home and Budget, Clear Sky by day). At 1280 px only Daybreak's main pages.
- **[Not measured]** The phone app's own sky; a real iPhone or Android; text while something moves in or out; the Clear and Classic bars outside Daybreak on pages other than Home and Reports; pages that exist only with a person's own unusual data; tablets.

## Phase 62 (2026-12-26): the review's Medium tier, M5 to M12 (website, some shared with the phone app; live since `e1b0a34`)
- **[Owner]** "Yes, start the Medium tier". Low waits for a word of its own.
- **[Rule] Amounts (M5, M6):** a sign is never dropped and every refusal gives its own reason: negative, zero, more than 2 decimal places, unclear separator, over the maximum. Words live in `packages/shared/src/money.ts` (`amountProblem`). Fields keep a typed minus sign in both apps.
- **[Decision, new, entry only]** The most that can be typed is $999,999,999.99 (`MAX_AMOUNT_CENTS`). Stored or imported amounts are not checked against it.
- **[Implementation] M8:** `apps/web/src/lib/fieldErrors.ts`: an error leaves as soon as its field is right and does not come back before the next Save.
- **[Decision] M7, sample data and the start page only:** a reload keeps the sample open on the same page and says it started over (`sessionStorage`, `clarity-sample`). Opening the site's own address afresh, or Exit demo, gives the start page. Unknown addresses say "Page not found" there. A real vault is as before: an unknown address opens Home.
- **[Rule for tests]** Opening `/` again in the same tab is a reload to Chromium, so the sample stays. Call `startOver(page)` (`e2e/helpers.ts`) before opening the sample a second time.
- **[Implementation] M9:** part amounts in a Capture draft can be edited and are checked against the total as typed. **[Checked]** "Who was it with?" is not in the code or its history. The phone app's Capture parts still can't be edited.
- **[Implementation] M10:** recording a payment before its due date says so, offers the due date, and the button reads "Save as paid early" (both apps). A planned expense starts without a date and says it happens once.
- **[Rule] M11:** shares come from `wholePercents` (largest remainder, always 100 in all); a share that rounds to 0 is "<1%". The grey ring part shows the sum of its parts' shares. Bars have their figures under them; twelve months are two rows on one scale.
- **[Mistake, fixed]** The dashed line at the chosen month's spending was drawn about 14 px above its bar since Phase 21: a share of the box with its padding, not of the bars.
- **[Rule] M12, math unchanged:** every figure in the Safe to Spend sentence is the sum of lines listed under it. Income on the low day, after that day's payments, is a line too. A shortfall names what is below zero and what is the reserve.
- **[Also fixed on the screens changed]** Capture on phones: the account name was cut off, and the summary bar slid behind the round top buttons. Budget in Spanish: "Entretenimiento" broke in two (a tile with a word over 13 letters drops its icon on phones).
- **[Rule for tests]** `page.clock.setFixedTime` also hides how a page was opened (`performance` navigation type): test that without it. Undo pressed right after a page closes needs `breath(page)`; the guard ignores about one in four instant robot presses (measured the same on `cdf16cd`).
- **[Verified]** Full browser suite 892 passed, 10 skipped, none failed; unit tests 1,691; phone tests 512; lint and types clean.
- **[Owner, 2026-12-26] Known gaps accepted for now, not to be forgotten:** (1) phone app: split amounts in a Capture draft can't be edited; (2) phone app: the Reports bars have no figures; (3) a real vault still opens Home for an unknown address; (4) ~~Capture's Approve button is disabled in the sample without its own reason~~ (done in Phase 64).
- **[Verified live, 390 px, touch]** The owner's seven checks pass on `e1b0a34`. An undated planned expense can't be saved ("Choose a date."), so none is ever missing from a forecast.
- **[Fixed in Phase 63]** Two older faults found in the live check: a planned expense dated before today, and a second tap on Capture's Approve landing on Undo.
- **[Test]** `packages/data/test/phase62-medium.test.ts` (exact figures), `apps/web/e2e/phase62-medium.spec.ts`.

## Phase 63 (2026-12-26): nothing saved out of sight, nothing undone by a double tap (both apps; website live since `430f756`)
- **[Owner]** "A saved item must never be invisible and uncounted." "Guard by state, not timing." The message on the page must match what is saved. Low waits for a word of its own.
- **[Rule] Dates:** a one-time planned item (expense, income, bill, subscription, transfer) can't be saved on a day that has passed; nor an end date before the first day. The check is in the shared commands (`scheduleProblem`, `packages/data/src/paydays.ts`), so forms, setup, and the PDF budget all pass through it. Owner's words: "That date has passed. Choose today or a future date, or record it as a transaction instead." An overdue item keeps its day when something else is edited. A repeating item may start in the past: its next date counts.
- **[Rule]** Every Planning row says when it is next, or why it is not counted (`itemWhen`: "Dec 20 has passed: not counted", "ended Dec 1", "skipped on ..."). Items saved by earlier versions show this too. **[Mistake, corrected]** Phase 62 said such an expense was "shown nowhere": it was in the folded list, without a date and without a word that it is not counted.
- **[Fixed, changes a figure]** A moved bill or income could be left out of Safe to Spend on its new day (`occurrences.ts`). Exact test: $300.00. *Superseded wording:* this said "moved by more than 7 days"; the exact rule is in Phase 64.
- **[Fixed, phone app]** Editing an overdue one-time item moved it to a week from today without saying so.
- **[Rule] Double taps:** `apps/web/src/lib/clickThrough.ts`, class `Spot`: in the place last pressed, whatever was not there at the press (or says something else now) can't be pressed until that place has come to rest, and 600 ms more. The rest is watched, not assumed. Neighbours and the same button stay usable. Every button is covered without code of its own. Mouse: only the second click of a double click is judged; keyboard and assistive technology are never stopped.
- **[Found by the sweep, live until now]** A double tap on Delete in Planning deleted the next bill too, naming only the second one. Also Pause turned straight back into Resume, and Discard all pressed an example.
- **[Implementation] Capture:** Undo of an approval puts the drafts back; the note "Saved n transactions from Capture" counts what is still there (`capturedStill`) and goes when nothing is. Same in the phone app, whose message ignores a press begun before it came to rest.
- **[Implementation]** Setup shows its own date messages; the browser's own pop-up hid them (`noValidate`).
- **[Verified]** Unit tests 1,712; phone tests 515; browser suite 899 of 911 passed, 10 skipped, 2 failed: both tests corrected and passed 8 times each (the ring test pressed a row in the instant it opened; the budget liquid's test read its height while it rose, and failed the same way on `e1b0a34`). 31 named flows with a double touch, at normal speed and 6 times slower, gaps 250 to 600 ms: 11 went astray on `e1b0a34` (250 ms), none now.
- **[Verified live, 390 px, touch]** Expense dated Dec 20 and Dec 25 refused in the owner's words, 7 items and $971.23 before and after; Approve tapped once and twice (250 and 900 ms, normal and 6 times slower) saves exactly one; Undo gives the draft back and the note goes.
- **[Not changed]** A repeating item whose next date is far ahead (monthly from 2032) counts from the next matching day already; the form shows the dates.
- **[Test]** `packages/data/test/phase63-dates.test.ts` (20 of 21 fail on the code before), `apps/web/e2e/phase63-safety.spec.ts` (real touches, normal speed and 6 times slower), `apps/mobile/test/phase63.test.tsx`. `onboard(page, { realClock: true })` for tests by the browser's own day.

## Phase 64 (2026-12-26): three loose ends and the review's Low tier, L13 to L17 (website, most of it on the phone app too; local)
- **[Owner]** Close the loose ends first, then Low: reproduce first, smallest fix, stop before pushing. "A correct figure that changes silently reads as a bug." Findings from the owner's iPhone check come back as their own findings, not folded into Low.
- **[Corrected fact] Moved items:** earlier versions left a moved item out only when its *usual* day was more than 7 days outside the period looked at (before today − 69 days, or after the forecast's end + 7). Not every move of more than 7 days.
- **[Rule]** Someone whose figure changed because of that is told so, by how much and which item: under Safe to Spend on Home, and in Why this number? (`movedItemsNotice`, `packages/data/src/homeView.ts`). Planning rows say "moved from Feb 9". Only for moves made before 2026-12-27 (`MOVES_COUNTED_SINCE`), and only while the item is ahead. There is no release-notes page.
- **[Fixed]** The second half of a double tap on a button that opens a form landed on the dimmed area and closed the form (Add account, Add Transaction). `clickThrough.ts` now treats the dimmed area (`AROUND`) like a button that was not there at the press. A later, deliberate tap there still closes it.
- **[Rule] Sizes:** `styles/plain.css` (loaded last) gives every control a finger presses 44 px at 900 px and below or with a touch screen; a computer with a mouse keeps its sizes. Delete and Archive stand 14 px or more apart. Deleting a planned item asks first; its Undo stays.
- **[Rule] Explanations** are never only a hover title: "What do these labels mean?" (`LabelHelp`) on Home and Planning, and sentences under rows in Import and on the transaction page.
- **[Rule] Off in the sample:** a control that is off says "Not available in sample data." beside it (`NotInSample`, tied with `aria-describedby`). Import works in the sample with a made-up statement (`sampleStatement.ts`: five rows, two already in the sample).
- **[Rule] Words:** the app never says "Available now". Technical names (AES, Argon2, IndexedDB, the browser's own description) appear only under Technical details. The check of the browser is under Settings › Privacy & data › Advanced.
- **[Mistake, corrected]** Making small buttons bigger moved what was beside or under them ("Exit demo" pushed all of Home down 10 px and the first bill under the bar, against rule D4; "···" in Planning; the menu's ✕). Those keep their size and answer a finger past their edge (`::after`). The reserve is explained where it is set, not in a longer sentence on Home.
- **[Rule]** A help line that has been shown stays while the page is open (`LabelHelp`): when it went with the last label, what was under it jumped.
- **[Tests that failed only in a busy whole run]** `glass-lens` photographed the name while its ink was still changing; `phase63-safety` pressed Undo 100 ms after the guard allows it. `v5tablet` read two links' places one after the other while their card was still coming in (level in every frame; it failed 5 of 12 on the live build too), and `phase46-menu` tapped ☰ before the sample had opened. All four now wait for the state itself, with the same limits.
- **[Rule, tests]** Specs import `test`/`expect` from `apps/web/e2e/test.ts`, never from `@playwright/test`: after a form closes, its clicks wait until the page answers (rule 1 of `clickThrough.ts` ignores a press for about two pictures; Playwright hit that gap at random, so each whole run failed somewhere else). Found with a stress copy of the app whose gap was 150 ms longer: 79 failures before, 1 after. After opening the sample, wait for `.shell` (or something only the app has: the first page's film also has a `timeline`) before `page.evaluate`.
- **[Mistake, corrected]** A browser test run reused servers left on ports 4173 and 4174 by an older copy, so it tested the old build. Stop those two before a run in this folder.
- **[Test helper]** `uncovered(page)`: wait for a closing form to be gone before pressing under it. The guard ignores such a press on purpose.
- **[Done in Phase 65]** The owner's three queued findings: Copy of a recovery key, controls off without a reason, Download twice (allowed).
- **[Owner, 2026-12-26] Accepted as they are:** mouse-sized buttons on a computer; Home's repeated figures until their phone check; the phone app has most of Phase 64, not all.
- **[Verified 2026-12-26]** Whole browser suite on the final code: 911 passed, 0 failed, 10 skipped (picture makers, only with `SCREENSHOTS=1`). Logic 1,724 passed, phone app 522 passed, lint and types clean. Not tested on a real iPhone, Safari or Android.
- **[Verified on the live site, 2026-12-26, `57e7268`]** Lowest contrast while the sky moves, Daybreak, 390 px, folds open: day 4.62 (Balance, "· today"), then Categories 4.65, Budget 4.79, Settings 4.81; night 5.11 (Budget). The moved-bill message: day 8.74, night 8.59 at the lowest. These replace the still-sky figures (4.66). A lighter small label or a deeper sky needs measuring again. The other five colours were not measured again.
- **[Mistake, corrected] Measuring:** a still sky (`reducedMotion`) hides the worst moment: the two sky layers run at 17 s and 26 s, so measure their combinations. Leave out words in closed folds, then open the folds and measure those too. `page.clock.setFixedTime` freezes closing animations: move only `Date` instead.
- **[Test]** `packages/data/test/phase64-moved.test.ts`, `phase64-sample-statement.test.ts`, `apps/web/e2e/phase64-low.spec.ts`, `apps/mobile/test/phase64.test.tsx`.

## Phase 65 (2026-12-26): recovery key copy, reasons beside every control that is off, contrast in the other colours (website and phone app)
- **[Owner, 2026-12-26]** The original review (High, design, Medium, Low, data-loss fixes) is closed: accepted, live and verified.
- **[Owner decision, 2026-12-26] Download pressed twice saves two files: allowed on purpose.** Not an open question; don't guard it. Follows the tap guard's rule "the same button again" (`lib/clickThrough.ts`); test in `phase65-reasons.spec.ts`.
- **[Fixed]** Copy of a recovery key (`RecoveryKey.tsx`, setup and Settings) said "Copied" even when the browser refused or had no clipboard. It says so only when it worked; otherwise "Not copied", what to do, and the key is already selected. Phone app: the share sheet failing to open says so (`shareKey.ts`). A sheet the person closes is their own choice, so nothing is claimed.
- **[Rule, no exceptions]** A control that is off has its reason in sight, tied with `aria-describedby`: `OffNote` (both apps), wording in `WHY_OFF` (`packages/shared/src/terms.ts`). `keep` holds the line's room so nothing jumps while typing. A test visits every screen, sample and real, and fails on any control without one. Beyond the three the owner named, it covers: Approve with no draft ready, both Restore forms, Update balance, Import's two steps, the budget PDF's Save, the last group of the key; phone app: also Can I afford this? and Security in the sample. Busy buttons (a spinner) are not "off".
- **[Measured]** Lowest contrast at 390 px, sky moving, folds open, fine scroll steps on the lowest screens: day: Clear sky 4.55, Daybreak 4.65, Blurple 4.68, Pearl 5.25, Citrus 5.27, Lagoon 5.31; night: 5.11 in all six (Budget, "left"). Read on the live site, `ff210e8`; nothing below 4.5 in 72 runs. Balance's "· today" now has the main ink.
- **[Found while testing, fixed]** Errors on the setup pages were 4.45 over the day sky: `#860D08`, the app's own red.
- **[Verified 2026-12-26]** Whole browser suite on the final code: 927 passed, 0 failed, 10 skipped (picture makers). Logic 1,724, phone app 525, lint and types clean. Not a real iPhone, Safari or Android.
- **[Verified on the live site, 2026-12-26, `ff210e8`]** The 16 tests of `phase65-reasons.spec.ts` run against it: all passed. The phone app's part is not deployed.
- **[Owner decision, 2026-12-27]** Clear sky by day: the quietest text (`textTertiary`) is the secondary shade, `#243D5B`, because 4.55 passed with too little room. Aim for about 5:1 at the worst moment, not a bare 4.5. Only Clear sky; a test holds it at 5:1 or more over its deepest blue. The worst spot went from 4.55 to 5.05 on the live site (`5b902b4`, 72 runs, nothing below 4.5). Lowest by day now: Daybreak 4.65, Blurple 4.68, Clear sky 4.77, Pearl 5.25, Citrus 5.27, Lagoon 5.31; night 5.11 in all six. These replace the figures of Phase 65.
- **[Owner decision, 2026-12-27]** Daybreak and Blurple get the same quiet shade (`ROOMIER` in `looks.ts`; the test holds all three at 5:1 or more over every colour of their day sky). "Daybreak is the default theme, so its being the tightest figure in the app is backwards." Home's "Why?" is the main text colour in Clear sky only (both apps): "A link that explains the headline number should never be the faintest text on the screen." Accepted: about 4.8 where other text is the limit.
- **[Verified on the live site, 2026-12-27, `e3074d7`]** Lowest by day: Blurple 4.77 (Home, "Why?"), Clear sky 4.77 (Home, "Check" beside Your bank should show), Daybreak 4.81 (Settings, "This app"), Pearl 5.25, Citrus 5.27, Lagoon 5.31; night 5.11 in all six (Budget, "left"). These replace the earlier figures.
- **[Mistake, corrected]** The measuring list kept only the lowest text of each screen, so "Why?" hid "Check" (same link colour, also 4.77) and Clear sky was promised 5.05. List every text under the target before saying what a change will give. "Check" is the only one left under 5:1 there.
- **[Owner decision, 2026-12-27]** Clear sky's link colour by day is `#09377F` (was `#0A3C89`): "fix the colour, not the instances". "Check" 4.77 to 5.17; no link-coloured text there is under 5.1; a test holds the colour at 5:1 or more over its whole sky. "Why?" keeps the main text colour. Contrast is closed after this unless a measurement says otherwise.
- **[Verified on the live site, 2026-12-27, `c5eec7f`]** 76 runs, nothing below 4.5. Lowest by day: Blurple 4.77 (Home, "Why?" and "Check"), Daybreak 4.81 (Settings, "This app"), Clear sky 5.05 (Budget, the count "5", quiet text), Pearl 5.25, Citrus 5.27, Lagoon 5.31; night 5.11 in all six (Budget, "left"). Clear sky: 0 of 45 link-coloured texts under 5.1; its quiet text reads 5.05 to 5.10. These replace the earlier figures.
- **[Known and transient, not a failure]** Citrus by day: the bottom bar's names read **4.34 while the bar fades back in** (at a page's end or on scrolling up; about 0.2 s) and **11.02 at rest** (by night at rest: 5.35 at the lowest, in Preferences). Any colour can show a low reading in that moment. Measure the bar only when its opacity is 1.
- **[Owner decision, 2026-12-27]** The bottom bar is solid 80 ms after it starts back (was 260); its slide (360 ms) and its leaving (260 ms) are unchanged. One value, `--bar-fade` on `.tabnav` (boardui.css), read by both rules that set the bar's transition.
- **[Measured]** Names during the return, whole sky, Citrus and Daybreak, day and night. Before (live): on the screen from about 63 ms at 2.4:1 to 2.6:1, over 4.5 at about 100 ms, so about 35 ms too faint. After: 7.3:1 or more from the first moment any part of them is on the screen, never under 4.5 there. So the 4.34 of Citrus should not come back; if it does, it is new.
- **[Mistake, corrected]** The fade was reported as 200 ms and the slide as 280 (the values in base.css); a later rule makes them 260 and 360, and the clear glass bar (clearglass.css) has a third, stronger rule, so the first edit did nothing. Ask the browser which transition runs (`getAnimations`), don't read it from one stylesheet; the test in `phase10i.spec.ts` does.
- **[Owner, 2026-12-27]** The phone app's fixes stay undeployed until a release.
- **[Closed, 2026-12-27, root cause]** `phase55.spec.ts` "through the heights between" read 5 heights where it wants more than 5, in two full runs. Cause: the test, not the app. It opens the "repeated" card and at once measures how the card closes; if the clock was stopped before the opening had drawn its first steps, the app rightly turned round from there (277 to 271 px instead of 1005 to 271). Caught in 1 of 200 logged measurements; forced, 4 of 16 before and 0 of 16 after. The measurement now waits until nothing is moving; the limit (more than 5) is unchanged.
- **[Lesson, tests]** Before measuring a movement, wait until the one before it has rested (`[data-layout]` gone).
- **[Owner's, still open]** Real iPhone/Safari check in sample data; Home's repeated figures; support contact and custom domain before any public launch.

## Glass tab bar demo (2026-12-25): a page of its own, `apps/web/demo/` (local; the app does not use it)
- **[Owner]** Asked for a tab bar like glass-pi-blue.vercel.app/tabbar with a written specification, a plan first, then "Yes" to: a separate demo page, the app's own bar unchanged.
- **[Decision]** Path B, WebGL2 with our own renderer. The reference is WebGL too and has no licence: measured, nothing copied. Not the Liquid Glass kit (needs Tailwind and two beta packages). No new packages.
- **[Verified]** WebKit says `CSS.supports('backdrop-filter', 'url(#x)')` is true and draws nothing: never decide by it.
- **[Owner]** "It doesnt look the same as the link I provided" about the first version, a dark frosted bar with a white-rimmed lens.
- **[Mistake, fixed]** The two had been compared on different backgrounds. Compare a copy with its model on the same picture, in the same place, state by state, and measure it: plain greys, plain colours and a grid put behind the model gave its tone, richness and bend.
- **[Verified, measured]** The model is clear glass at rest too: a third of the sharp page over a wide glow of it, a tone curve that lifts dark and lowers bright places, a bend in the last 13 px, light along the top and bottom edges and dark at the sides. Held, the whole bar swells 5 %, the tab under the lens grows to 1.23 (nothing grows between two tabs), names are drawn out to the lens's rim and split into colours there.
- **[Implementation]** `lens.ts` now draws the whole bar, at rest only when something changed; the real tabs stay for touch, keyboard and screen readers. The stylesheet's frosted bar shows until the picture behind has loaded, without WebGL2, and with less transparency. WebGL cannot see a live page, so whoever uses the bar passes `backdrop` (`behind.ts`: the photo, or a strip of the list painted once and moved while scrolling). Sizes, springs and thresholds are in `feel.ts`.
- **[Difference kept]** Over a bright page the glass is darker than the model's: there white names had about 2.4:1; ours have 4.5:1 or more over the list (tested). The model also dims its own page.
- **[Difference kept]** The tabs are Home, Search, Profile with filled icons drawn for this page, to compare like with like. The app keeps its own outlined icons.
- **[Mistake, fixed]** The glow was worked out for every dot of every frame (50 ms a frame at 3 dots per px). It is drawn once, small, when the page moves: 16.7 ms, with graphics drawn on the processor (no graphics chip here).
- **[Verified]** WebKitGTK 2.52.6 draws the same, and the halo of the first version is gone. **[Open]** Not checked on a real iPhone; when scrolling fast the glass may follow the page a frame late there.
- **[Owner]** "It looks good now but check for bugs on it make sure its polished". Each fault below has a test that was seen to fail on the old code, except the overshoot and the shadow.
- **[Mistake, fixed]** A press of 140 ms or more, or one that slipped 6 px, chose the wrong tab: the choice was read from where the lens was, still on its way. It is read from where the lens is going (`aim`). Test taps that are slow and slip, not only clean ones.
- **[Fixed]** After a drag that ended outside the bar, the first click from a screen reader was swallowed. When a phone took the drawing away, the glass never came back. After changing what is behind it, the bar could stay frosted. On a 375 or 393 px wide screen the bar stood on half a px, so names were soft: `round(down, …)`. The pill went 4 px past its place after a tap (now 1). The lens's shadow ended in a straight line at the sides.
- **[Mistake, fixed]** More room for that shadow on all sides halved the frames at 3 dots per px. `ROOM` is 44 at the sides, 26 above and below. Measure the speed again after any change to the size of the drawing.
- **[Owner]** "In the demo it only opens up ir has an animation when holding it". **[Decision]** A tap raises the lens too: it travels as glass, lands full and sinks (`HOP_MS` 320, about 0.55 s in all); on the chosen tab it swells in place. This replaces the written brief's "Tap: the dark pill slides, no lens". Filmed frame by frame, the model does the same. The keyboard, screen readers and less motion still raise nothing.
- **[Lesson]** Where a written brief and its model differ, say so and ask; do not follow the words silently.
- **[Owner, decided]** The tap "feels right now", and the thin dark line round the raised lens stays as in the model (a softened one was shown): "Its fine dont change it".
- **[Verified]** The app's bar (`ui/glassBar.ts`) already has this lens and makes its own picture of the page behind it. So the demo's component does not go into the app: only what differs is brought over.
- **[Owner, 2026-12-25]** "Yes" to building that into the app's bar, after a plan with a film of old and new. Web only; the phone app's bar is a separate step.
- **[Commands]** Build: `npx vite build --config demo/vite.demo.config.ts` in `apps/web`. Checks: `npx playwright test --config apps/web/demo/playwright.config.ts --trace off`. Photo: Moraine Lake, by Wikimedia Commons user Gorgo, public domain.

## Phase 57 (2026-12-25): the website answers like a phone app (website, live since `7941017`)
- **[Owner]** "Make this app feel interactive at the level of a polished iOS app": eight interactions, with rules (springs, interruptible, only `transform` and `opacity`, nothing loops, reduced motion becomes short fades). Website only; the phone app would be a step of its own.
- **[Owner, exception]** "I still want the sky sub rays and water to move": the sky, stars, sun rays and the budget water keep moving. Loading spinners keep turning.
- **[Owner-approved packages]** `@number-flow/react`, `sonner`, `@base-ui/react`. `motion` was there already. The shadcn drawer command needs Tailwind, so its base, the Base UI Drawer, is used directly. Never vaul.
- **[Rule]** The CSP stays. `libraryStyles()` in `vite.config.ts` moves the `<style>` that NumberFlow and Sonner would inject into the app's own stylesheet. `AnimatePresence mode="popLayout"` injects one too: not used.
- **[Values]** `lib/springs.ts`, stiffness/damping: SLIDE 400/30 (marks, bottom bar), SETTLE 420/40 (lists, sheets as `--spring` in CSS), FILL 170/26 (rings, bars), POP 600/22 (icons); numbers 450 ms; what leaves fades in 160 ms.
- **[Implementation] Numbers:** `ui/Rolling.tsx`, used by `Money` and counts. The exact text stays in the page while it rolls, for its room and for readers.
- **[Implementation] Marks:** `ui/SlideMark.tsx` (`layoutId`). The bottom bar keeps its own drawing (`ui/glassBar.ts`) with the same spring.
- **[Implementation] Sheets:** `ui/Sheet.tsx`, up to 560 px wide; `Dialog` chooses. Pages to read rest half-way (`snapPoints` 0.55 and 1) when taller than 72 % of the screen; forms do not, or a flick would not close them. Wider screens and ☰ are as before. `ui/usePullDown.ts` (Phase 47) is gone.
- **[Implementation] Lists:** `Listed` (a list or table body), `Rows`, `MovingRow`, `Unfold` in `ui/Unfold.tsx`; `lib/moves.ts` finds what is around a change and moves it with Motion's `animateLayout`. Every `<details>` too.
- **[Rule]** An element drawn by a React `motion.*` has a layout node that knows nothing of the plain cards around or in it: `hold()` replaces that node, or the words are stretched. What leaves is lifted out of the flow inside a parent with `position: relative`.
- **[Implementation] Messages:** `ui/Toast.tsx` (Sonner). An action that returns a message turns the same toast into it: "Deleted" becomes "Undone: …". There is no "synced" state, because nothing syncs.
- **[Rule]** One message at a time: a new one takes the old one's place. A pile covered the buttons under it.
- **[Implementation] Press:** `ui/press.ts`, one listener for everything that can be tapped (`scale` 0.97 on a spring), not `whileTap` on some 300 elements. The bottom bar has its own.
- **[Rule]** A sheet is drawn outside `.main-inner`. What Back would lose is found through `data-of-page` on it (`lib/unsaved.ts`); without that a half-filled form was closed without asking.
- **[Rule]** For speed: read all sizes first, then write (`hold()` takes the whole list), only numbers on the screen roll, and no `isolate` on NumberFlow (it measures one number at a time). Saving a bill went from a 167 ms freeze to 83 ms here; it was 33 ms before Phase 57.
- **[Superseded]** Phase 20b "charts start when scrolled into view" (`ui/reveal.ts` is gone): a chart moves only when its figures change.
- **[Rule]** Two things must look exactly as before a motion change: compare pictures of the resting pages (it found round checkboxes, a tighter Home figure and squarer bars).
- **[Lesson]** `useReducedMotion()` keeps the answer it had when the part appeared: ask `prefersReducedMotion()` at the moment of the change.
- **[Lesson]** Tests: with `setFixedTime` nothing is ever fast, so a flick needs the real clock; to see a list close up where it has no card, follow what lies under it.
- **[Open]** How it feels, and 60 frames a second, need a real phone.

## Phase 56 (2026-12-25): a budget PDF beside Planning (website, live since `7941017`)
- **[Owner]** "What if the budget has all the incomes and I already setup my planning, how will it know or add anything?" The PDF page now has "Compared with Planning": different amount, not in Planning, already in Planning. Nothing in Planning changes unless the person chooses it; all of it is saved with the budgets, with one Undo.
- **[Implementation]** Rules in `packages/capture/src/budgetPlanning.ts` (pure, tested), page in `apps/web/src/features/PdfPlanning.tsx`, saving in `applyPlanningChanges` (`packages/data`). `RecurringDialog` takes a `draft` and hands back what was written instead of saving it.
- **[Business rules]** Matched by name or by a word for the same thing (rent/mortgage, electricity/power, EN and ES), never by category alone. Same = equal at the same rhythm, equal per month, 2 or 3 payments of an every-2-weeks item, or whole-dollar rounding. A month of pay is never split into paychecks by guessing: the person writes the amount of each payment. A date is filled in only when the PDF names the day without doubt ("due 5th", never "4/5"). Items whose amount varies follow the average of real payments, so the PDF does not compete with it.
- **[Tests]** `packages/capture/test/budget-planning.test.ts`, `apps/web/e2e/phase56-pdf-planning.spec.ts`. The Phase 43 hint "Add it in Planning" was replaced by this section.
- **[Not on the phone app]** The PDF reader is website only.

## Phase 55 (2026-12-24): the moments between (both apps, pushed in `d1c18b6`)
- **[Owner]** "I want more animations throughout the app". Daybreak, layouts, words and figures stay; only what used to snap now moves: short, once, as the answer to something the person did. With reduced motion everything is there at once.
- **[Implementation]** Six kinds, the same in both apps. (1) Finished: the ring closes, then the tick is drawn (`DoneTick`; import, Capture). (2) A row that goes closes up, one that comes opens (web `MovingRow` inside `AnimatePresence`, phone `LeavingRows`): Next up, Insights, Ask, What if, Capture. (3) An answer opens in its place: "Can I afford this?". (4) Import steps come from the side they lie on. (5) Phone: buttons ease under the finger (`Press`), headline amounts settle when they change (`Settle`), tiles and bars move to a changed share (`useCatchUp`). (6) A new colour, or light and dark, blends in (web `blend()`: View Transition; phone `Sky` layers). A message leaves the way it came, also when its button is pressed.
- **[Confirmed non-goals]** Not animated on purpose: transaction rows and their presses, the keypad's amount, fields appearing in Add transaction (used many times a day), sections staggering in on tabs, money counting up.
- **[Lesson]** A closing row can take its list's gap with it (`marginBottom: -gap`) only in a flex column. A grid keeps the gap to the end and then snaps: such lists are flex columns.
- **[Lesson]** An inner `AnimatePresence initial={false}` also stops the rows of a list that has just come back; the list itself has to be a `MovingRow` then.
- **[Lesson, phone]** Final geometry stays in the props and only a transform runs, so tests and screen readers see the end at once. A level changed again on the way goes on from where it is (`useCatchUp` works the running value out itself; the native driver does not report it).
- **[Rule, from Phase 31, kept]** "All caught up" waits until the list above it is shut. In Insights the "all dismissed" line is a row of the list, so the card shrinks once instead of dipping.
- **[Open]** Smoothness on a real phone. Seen on the way, not from this phase: keyboard focus falls back to the page after a finding is dismissed (website); rows of the import table are very tall at phone width.
- **[Lesson, tests]** Never count animation frames on a real clock: a busy machine skips them. Step the page's clock (`clock.pauseAt` + `runFor(16)`). After a pause the browser's own (WAAPI) animations no longer follow it, so test how something rests on an unpaused page.
- **[Tests]** `apps/web/e2e/phase55.spec.ts`, `apps/mobile/test/phase55.test.tsx`.

## Phase 54 (2026-12-24): undo, lock and two lists that did not save (shared code, both apps; pushed in `d1c18b6`)
- **[Owner]** "Fix the four data problems" (the low findings of 12C). All four were reproduced with failing tests first.
- **[Rule] Ctrl+Z means the person's newest change.** If that one offers no Undo (an import, a setting), it is refused with a reason; it never reaches the older one (`UndoEntry.covered`). An Undo *button* still undoes its own change. What the app saves by itself (daily record, backup date) passes `{ own: true }` and does not count.
- **[Rule] An undo never leaves a record without the one it belongs to** (`looseEnds` in `ops.ts`: returns, fees, imports, owners, accounts, categories, changed dates). Refused, nothing changed. What was already so before is left out, so old data never blocks an undo. A new kind of link between records belongs in `looseEnds`.
- **[Rule]** A deleted scheduled item can't be skipped, moved or given another amount (`setOccurrenceException`).
- **[Rule, replaces 9F's]** A change asked for before a lock is saved, also when it was still waiting; then the key is cleared. Nothing asked for after the lock is taken, and nothing is written if another window replaced the workspace.
- **[Verified defect, fixed]** Settings, website: "Lock automatically after" and "Default account for new transactions" had not saved since 12B (`c5694c3`): the save read `e.target.value` at its turn, after React had put the old choice back. **[Lesson]** Read an event's value before `run`/`saveNow`, never inside the function given to them.
- **[Lesson]** The Playwright config rebuilds the site itself; to see a test fail on old code, run it in a clean copy of the old commit.
- **[Tests]** `packages/data/test/phase54-undo-lock.test.ts`, `apps/web/e2e/phase54.spec.ts`, `phase9g.spec.ts`. Four older expectations that asked for the old behaviour were changed (`phase12b-stale-writes`, `save-safe-lock`).

## Phase 53 (2026-12-24): where "A new version of Clarity is ready." stands (website, pushed in `dfdf363`)
- **[Owner]** "The reload notice looks off" (screenshot of the unlock page). It lay over the moon, which showed through its glass as a grey smudge, with the bright outline the owner had turned down before; in the app it covered the menu, the date and Add.
- **[Rule]** The message covers nothing that is needed, and it is not glass. Unlock page: in the page, above "Encrypted on this device". App: over the tabs, where messages are (those move up above it). Form: under its title (`NoticeSlot`). Over the menu and a transaction's page it waits. Starter and setup pages: at the top, because their buttons are at the bottom.
- **[Implementation]** `ui/UpdateBanner.tsx`, `useTopSlot` in `ui/BehindBanner.tsx`, `.update-note` in `base.css`. Words, order of buttons and the question about unsaved work are unchanged. Test: `e2e/update.spec.ts`.
- **[Limit]** On a small phone (375 by 667) it is partly below the edge of the unlock page; after unlocking it is offered over the tabs.

## Phase 52 (2026-12-24): design reviews of the phone app's setup, unlock and transaction pages (phone only, pushed in `040c9cf`)
- **[Owner]** "Run the design reviews on the phone screens". impeccable native audit and no-slop-ui, in one context, without Simulator pictures; Daybreak kept. Audit score, own judgement: 12 of 20 before, 15 after.
- **[Rule]** `KeyboardAvoidingView` takes `behavior="padding"` on both systems: Expo's Android apps are edge to edge, so the window no longer makes room for the keyboard by itself. Do not add `softwareKeyboardLayoutMode: pan`.
- **[Rule]** A screen with steps of its own calls `useSystemBack(onBack, busy)` (`ui/systemBack.ts`), or Android's Back leaves the app.
- **[Rule]** An iPhone does not read alerts by itself: `Trouble`, the transaction page's error and the message bar are announced; a new setup page moves the screen reader to its question.
- **[Rule]** Large text in the phone's settings (`useLargeText`, above 1.3): name and value go under each other. The recovery key always breaks after four groups (`keySize`). Setup's error stands over the button (`error` of `EntryPage`): step 5's was hidden below it.
- **[Implementation]** Tablets: setup is a column of 560 (`useSide`).
- **[Open]** On tablets the balance page's sun floats whole instead of standing on the horizon. Setup's switch is drawn, Security uses the system's. Close button colours are fixed values. Targets are 44, Android advises 48. The sky keeps moving on covered screens.
- **[Verified]** 491 phone tests, types, lint, iOS and Android bundles; the web export at 320, 375, 390 and 440 px, at 1.8 times text, and at tablet size. **[Needs verification]** Real phones: the Android keyboard and Back, VoiceOver, TalkBack.

## Phase 51 (2026-12-24): the phone app gets the real sun and moon, the unlock page and the transaction page (phone only, pushed in `06da254`)
- **[Owner]** "Update the phone app too": what Phases 47, 48 and 49 gave the website.
- **[Implementation]** Art as PNG in `apps/mobile/assets/` (`sun`, `sun-setup`, `moon`, `moon-setup`, 740 KB together), made from the website's pictures; `sun-setup` has its upper rays faded in the picture, so nothing is masked live. `ui/Orb.tsx` (`Orb`, `NightStars`, `Picture`); `Sky stars={false}` on setup, unlock and transaction pages.
- **[Implementation]** `features/Lock.tsx`: sky, sun or moon, ground; Face ID, wording and the deletion flow are unchanged. "Explore sample data" opens the sample from there. An empty Unlock says what is missing, as on the website.
- **[Rule]** Real data can lie behind the sample data: there, `setBiometric`, `restore` and `wipe` refuse, and `lock` and `exitDemo` lead to the unlock page. **[Found]** Turning Face ID on inside the sample would have replaced the real key.
- **[Rule]** One way in at a time on the unlock page (`inFlight`): the sample never opens while Face ID or a passphrase is being checked.
- **[Implementation]** `app/transaction.tsx`, opened with `openTx(id)` from every place that lists a transaction; `ui/txView.tsx` names and marks it the same in the list and on the page. Edit and Notes open the form with `fromPage`; saving or deleting there closes both (`router.dismiss(2)`), Cancel goes back to the page.
- **[Limit]** No Split button: the phone's form cannot change a split (it says to use the web app). Splits are shown. **[Proposal]** Editing splits on the phone.
- **[Mistake, fixed]** A hand-off that is cleared while it is read (`useState(takeX)`) was gone when React started the first drawing over: the page went to Home. Read it while drawing, clear it in an effect (`readTx`, `readAddPrefill`). The Add form had the same weakness.
- **[Rule]** Words on the moon: ink `#171C36`; "Change date" on a light pill. Measured, every text on these screens has 4.5 to 1 (3 to 1 when large). In Spanish on a small iPhone the balance page's sun is 16 px higher and its amount smaller, or the ground cuts the amount.
- **[Verified]** 482 phone tests, types, lint, iOS and Android bundles; the app's web export at 320, 375, 390 and 440 px, light and dark, English and Spanish. **[Lesson]** In that export gradients vanish when a hidden tab has the same ids: rename the ids before a picture. **[Needs verification]** A real iPhone and Android phone: Face ID, the sheet's pull-down, the glass, VoiceOver and TalkBack.

## Phase 50 (2026-12-24): design review skills
- **[Owner]** "Skills, keep Daybreak": of a pasted design-tooling setup, only the review skills are installed. Its look (true black, one blue accent, solid cards, no glow, no pills) does not replace Daybreak.
- **[Rule]** What fits Daybreak applies to all UI work: nothing clipped, 44 pt targets, short interruptible motion that respects Reduce Motion, real content only (sample data labelled), no emoji icons. For every screen: say its direction in 2-3 sentences first, look at it at 390 and 440 pt, then report what the reviews flagged and what changed.
- **[Verified]** `no-slop-ui` is in `.claude/skills` (MIT, pinned in `skills-lock.json`); for dashboards, forms and tables. Where it flags glass, gradients, glow or pills, Daybreak wins and the conflict is reported.
- **[Verified]** Impeccable 4.13.20 is in `.claude/skills/impeccable`, with five helper agents in `.claude/agents` and no hooks (the owner allowed `impeccable.style`). `.claude/skills/impeccable/scripts/impeccable detect apps/web/src` only reads; first run: 9 findings (4 bouncy easings, 2 side stripes of which one marks keyboard focus, Inter twice, 1 accent border on a rounded card). None acted on.
- **[Rule]** Its critique wants two helper agents; helpers are started only when the owner asks, so it runs inline and the report says so. `init` (PRODUCT.md) was not run: this file already holds the product's facts.
- **[Rejected]** Tailwind and shadcn (a second styling system beside about 4,600 lines of CSS); Sonner (it injects a `<style>`, which the CSP blocks). **[Owner's do-not-install list]** react-bits, magicui, animate-ui, hallmark, taste-skill, ui-ux-pro-max, any MCP server. `@animate-ui/react` was approved in Phase 16 and is still used by 8 files; removing it was not asked for.

## Phase 49 (2026-12-24): nothing moves under the open menu; the menu and the setup pages have a real sun and moon (website, live since `47390f9`)
- **[Owner]** "I dont like that you can scroll down when on the menu" (☰).
- **[Rule]** The ☰ menu fits on the screen and does not scroll, upright and on its side, in both languages; the sun gives way first, then the tiles get lower. Only where it cannot fit (large text on a very small screen) can it be scrolled, so that Lock stays reachable.
- **[Rule]** On touch screens the page behind any open panel or menu stays put: `html:has(.overlay, .skymenu) { overflow: hidden }` for `pointer: coarse` in base.css.
- **[Implementation]** `ui/useStill.ts` refuses the finger's movement on the menu when nothing in it is longer than its room: Safari ignores `overscroll-behavior` there and pulls the page behind along. `.sm-scroll` is a size container (`menu`).
- **[Found]** Quick add let the page behind it scroll; on its side the menu was 134 px longer than the screen, and 6 px on an iPhone SE in Spanish.
- **[Owner]** "This menu page also a vague sun or moon": the menu has the unlock page's sun (rays from `unlock-sun.webp`, a crisp disc in CSS) and moon (`assets/menu-moon.webp`, 21 KB: the same moon, its seas paler and craters flatter where the words are). The sun is golden in every colour, as on the unlock page. "Do the six setup pages too": the same there. `.orb` in entry.css draws both; `ui/Orb` is one disc with the rays behind it.
- **[Fixed]** On the setup pages in dark, stars lay behind the headings and read as stray full stops; stars are only around the moon now.
- **[Rule]** Words on the sun and moon keep at least 4.5 to 1 against every point under them (tested).
- **[Fixed]** In Safari's engine the sun's rays gave the menu something to scroll sideways to; Chrome did not show it. The test now measures sideways too.
- **[Tests]** Unit 1,638 passed; full browser suite 798 passed, 10 skipped, 1 failed: phase31 "Paid this month … rests unclipped", which also fails now and then on `4523811` (2 of 24).
- **[Fixed after it]** `ui/Unfold.tsx`: about 1 opening in 9 under test stayed `overflow: hidden` for good, because Motion's `transitionEnd` got lost. **[Rule]** Clip from `onAnimationStart` / `onAnimationComplete`, which always came, not from `transitionEnd`. Full browser suite after it: 799 passed, 10 skipped, 1 failed (phase9p Low point: the test helper `openPlanning` looked before the sample data was open; it now waits, and all 58 tests that use it pass).
- **[Needs verification]** The drag itself on a real iPhone: Safari's touch behaviour cannot be tried here.

## Phase 48 (2026-12-24): the unlock page, and the sample data from it (website, live since `4523811`)
- **[Owner decision]** "Yes, build the unlock page with the sample data link". Daybreak's sky; the sun comes up over the horizon in light, a full moon with seas and craters stands among stars in dark. "Explore sample data" is a quiet link under "Forgot your passphrase?".
- **[Rejected by the owner]** A plain circle for the sun or the moon here ("doesnt look like a moon or sun just circles"). The setup pages and the ☰ menu followed in Phase 49.
- **[Superseded]** The unlock page was always dark. It now follows the device on a fresh page, because the appearance chosen in Settings is inside the encrypted data; a tab that was already open keeps the chosen appearance and colour.
- **[Implementation]** `styles/unlock.css` (`.auth.lk`), `features/Lock.tsx`, `assets/unlock-sun.webp` (71 KB) and `assets/unlock-moon.webp` (17 KB), drawn by code for Clarity, not photos and not copied. `webp` is in the offline list (`vite.config.ts`). The rise is one CSS animation of 900 ms; Reduce Motion shows it in place.
- **[Kept]** `features/AccountPreview.tsx` still has the old dark `.auth` look and `useForcedDark`.
- **[Rule]** The sample data lives in memory only. Restore, delete and change passphrase are disabled in its Settings, and `restore()` and `wipe()` also refuse underneath, because real data may lie behind it. Leaving it goes through `startup()`: the unlock page if there is data on the device, otherwise the starter page. Capture drafts are cleared on leaving.
- **[Fixed]** A message such as "Added My own shop −$12.34", with its Undo, stayed on the screen for up to 7 seconds after Lock. Messages now go with the data they were made in (`ui/Toast.tsx`); one created together with the new data stays (the warning after a restore).
- **[Fixed]** Keyboard shortcuts (N, ?, 1 to 5) worked behind an open transaction page (a slip of Phase 47).
- **[Lesson]** `.auth` has `place-items: center`; newer browsers apply `justify-items` to block children too, which shrank the sky to nothing. A new layout on an old class must reset it.
- **[Lesson]** Stars behind words look like accents and full stops, and lower the contrast. They stay above the horizon and scroll with it.
- **[Verified]** Full Playwright suite: 795 passed, 10 skipped; unit: 1,638 passed, 1 skipped.
- **[Verified]** Contrast at least 6.6 in all six colours, light and dark. WebKitGTK on Linux: sun, moon, sample data and back, unlock. **[Needs verification]** A real iPhone.
- **[Superseded by Phase 51]** The phone app had its own unlock page.

## Phase 47 (2026-12-24): a transaction opens as a page to read first (website, live since `4523811`)
- **[Owner decision]** "Yes" to building the approved drawing. A tap on a transaction, anywhere in the website, opens a page to read; Edit, Split, Notes and Delete are on it. Superseded: a tap opened the form at once.
- **[Rule]** The keyboard (Enter, E) and a double-click in the computer's table still go straight to the form.
- **[Implementation]** `features/TransactionPage.tsx`, `styles/txpage.css`, `variant="page"` in `ui/Dialog.tsx`, `ui/usePullDown.ts` (native touch listeners; it follows the finger only from the top of the page and downwards). `ui/Liquid.tsx` and `ui/txView.tsx` are shared with Budget and Transactions, so figures, colours and marks cannot differ.
- **[Rule]** What is left in the budget comes from `buildBudgetView`, never worked out a second time. Only spending and refunds in the main currency, in a category with a budget, show it.
- **[Rule]** Open it with the button that was tapped: `ui.openTx(id, e.currentTarget)` (Safari does not focus tapped buttons).
- **[Rule]** Cancel or Escape in the form goes back to the page; Save and Delete close both.
- **[Lesson]** "Here in November" for the only purchase of that month just repeated the amount: it now names the month before.
- **[Lesson]** In tests, wait for the page after the first Escape before pressing the second. `toEdit()` in `e2e/helpers.ts` goes from the page to the form.
- **[Superseded by Phase 48]** The unlock screen still had the old look (always dark) when the owner noticed it on 2026-12-24.
- The phone app has this page since Phase 51. **[Limit]** Not checked on a real iPhone.

## Phase 46 (2026-12-24): what ☰ opens on phones (website, live since `b74f991`)
- **[Owner decision]** The sheet at the bottom ("a square at the bottom of the app") is gone; the owner asked for a better design.
- **[Implementation]** `features/MoreMenu.tsx`, `styles/moremenu.css`, `variant="sky"` in `ui/Dialog.tsx`: the chosen colour's sky opens as a circle out of the button and closes back into it, with ✕ exactly where ☰ was. Net worth (the same total as its page) in the sun or moon; Insights, Ask Clarity, Clarity Capture and Import Statement as glass tiles; Settings, Privacy Center and Lock in one glass pill. Same places, names and order as before.
- **[Owner, 2026-12-24]** "Can you make it a bit more animated and nice? Not too much": one gesture of about 0.7 s. ☰ turns into ✕ (three small pictures, one line each, so the graphics chip turns them); the sun rises from behind the horizon and sets on closing; the tiles follow in one short wave (60 to 170 ms). Nothing loops, a tile can be tapped while it is still coming up, closing halfway turns round from there, and Reduce Motion only fades.
- **[Mistake not to repeat]** Safari does not focus a button when it is tapped, so what opens from a button is given the button (`from`), never `document.activeElement`.
- **[Kept]** `.more-list` still styles What-If's chooser. The phone app's More is a full page already and is unchanged.

## Phase 45 (2026-12-24): the six setup pages on the phone app (phone only, pushed in `b74f991`)
- **[Owner decision]** "Add the new setup pages to the mobile app too": the six pages of Phase 44 only. The phone's starter page and Restore a backup are unchanged.
- **[Implementation]** `src/features/EntryStep.tsx` (page, ground, panes, chips, switches), `src/ui/Orb.tsx` (sun / moon), `EntryTheme` and `SunTheme` in `ui/theme.tsx`; pages in `Welcome.tsx` (passphrase) and `Onboarding.tsx`. No new dependency; questions, order, saving, encryption and warnings are the same.
- **[Different from the website on purpose]** The main button stays at the bottom of the screen; the balance keeps the phone's keypad and its "overdrawn" switch (the keypad has no minus), so there the sun rises from behind the keypad; a day is changed with the phone's own picker (on iPhone the calendar takes the sun's place until Done); twice a month keeps any two days. New on the phone: Back on the paycheck and bill pages, a button that shows the passphrase, and the "amount unknown" notes on the first overview, all as the website has them.
- **[Owner decision, 2026-12-24]** Setup no longer says "2× month" / "2 al mes": it uses the words the rest of the app has, "Twice a month" / "Dos veces al mes" and "Every 2 weeks". Not "every 15th day", which the owner floated: any two days can be chosen, and they are not always 15 days apart.
- **[Fixed]** The day chips said "1st, 5th" in Spanish; they are plain numbers now (also in the recurring form).
- **[Picture of the phone app in a browser]** `expo export --platform web`, then in the exported copy only: stub `validatePath`, and let `withExclusiveTransactionAsync` run the task (expo-sqlite has none on the web). The system date picker does not draw there: check it on a device.

## Phase 44 (2026-12-23, corrected 2026-12-24): the six setup pages, one sun (web only, live since `4960c65`; the starter restored in the push of 2026-12-24)
- **[Owner]** "I dont like how it looks design wise" (the paycheck step), "Show me more design options for the starter screen", "And the pages for starter? Like the questions, can you also redesign?", then "Build the sun or moon style" (drawing E).
- **[Owner]** "Honestly I liked the old one, what I actually meant to change was the six setup pages" (2026-12-24, after seeing it live).
- **[Rejected by the owner]** The starter page with one big sun and an ink button. The starter page, its tour and Restore a backup are again the code of `062ef7f`; the screenshots are the same, pixel by pixel, at 320 to 1440.
- **[Lesson]** "Starter" had meant the starter screen and "the questions" the setup pages. When a request covers several screens, confirm which ones change before building, and leave a screen nobody asked about (Restore) alone.
- **[Implementation]** `styles/entry.css` holds the six setup pages: passphrase, recovery key, balance, paychecks, bill, first overview. They share the starter page's blue sky, one sun (the moon in dark, `ui/Orb`), and the ground with the button. `EntryTop` is the top row: Back, how far along (6), Skip.
- **[Unchanged]** The questions, their order, what is saved, validation and field labels. The lock screen and Settings' recovery key dialog keep their look.
- **[Decision]** The setup pages' main button is ink (white in dark), as inside the app; the starter page's is blue.
- **[Decision]** Words left out: "Your first overview", "Everything stays on this device" under each question, and the partner sentence on the paycheck page (Add another paycheck is there). Every security warning is whole.
- **[Implementation]** One paycheck: its next payday is the sun and the two after it are small ones. Two or more: a card each. Each page is seen from its top (`EntryTop` scrolls there), also after a scrolled one.
- **[Rule]** `light-dark()` is for colours only. Around a whole gradient Safari's engine refuses it (`CSS.supports` false in WebKitGTK 2.52) and nothing is drawn; put it inside the gradient, or choose dark as `tokens.css` does.
- **[Mistake, fixed]** Reduce Motion's global rule (`transition-duration: 1ms` on everything) makes every property a transition, font size included: a longer balance was drawn one frame in its old size, out over the sun. Text whose size follows typing needs `transition-property: none`. Found only because a test failed some of the time; repeat such a test before calling it noise.
- **[Mistake, fixed]** The first push of this (`bb74f0f`) did not go live: Render runs `npm run build -w @clarity/web`, which checks types first, and the PDF reader's worker module had no declaration. The message had been seen and called harmless, and `vite build` and the root `typecheck` both skip that check. Now `npm run typecheck` includes the website.
- **[Rule]** Before a push, run Render's own command in a clean clone: `npm ci && npm run build -w @clarity/web`.
- **[Open]** The phone app keeps its own setup pages. Not checked on a real iPhone or Android.

## Phase 43 (2026-12-23): a budget from a PDF (web only, owner-approved, live since `4960c65`)
- **Confirmed decision (owner):** build the PDF budget reader and add PDF.js. Budget → **Start from a PDF** → `/budget/pdf`. Every line is shown with a suggested category and monthly amount; only ticked lines are saved, together, with one Undo.
- **Rules, not AI. On the device:** `budgetPdf.worker.ts` holds both halves of `pdfjs-dist` (legacy build, for older browsers) and gets bytes only. It is loaded for the first file, and is left out of the offline cache (`globIgnores`), so it needs a connection the first time.
- **Where things are:** reading `packages/import/src/budgetPdf.ts` (words with positions in, lines and columns out; no PDF.js there); matching `packages/capture/src/budgetMatch.ts`; saving `applyBudgetPlan` in `packages/data/src/commands.ts`.
- **Rules worth keeping:** a column named budget/planned comes before actual; of twelve months, this month's. Weekly/yearly amounts become monthly. Income, savings and card payments are left out with the reason. A category the person does not have is never guessed. The PDF's own total is compared, and a difference is said.
- **Mistake not to repeat:** "the nearest heading" put amounts under the wrong month, because spreadsheets align words left and numbers right. Order when every column is filled; else the heading above; else the one before it.
- PDF.js posts its own messages on the worker's channel; the client ignores what is not `ready`/`ok`.
- **Does not do (known):** scans and photos (no text), password-protected files, bank *statements* in PDF (Import still says so), due dates into Planning, converting currencies. Not in the phone app.
- Never tested with a real person's PDF, only made-up ones. Ask for a made-up copy, never for the real file.

## Phase 42 (2026-12-23): one version of everything (web + phone, live since `062ef7f`)
- **[Owner]** "Yes, combine it with the 7 older commits", after being told: keep the new Settings, the own tab icons and the tappable ring, drop the rejected glass. The new bottom bar "feels right".
- **[Implementation]** Built from the live version plus Phase 41, with only those three taken over. `phase-1` keeps the seven older commits in its history; their glass is not in the files any more.
- **[Superseded, removed]** Phases 36, 38 (its glass) and 39: `glass.css`, `liquid.css`, `ui/Glass.tsx`, `ui/lensGlass.ts`, the pebble buttons, grooves and switches, and the Liquid Glass kit with Tailwind CSS, its packages, demo page and skill files. Nothing in the app used the kit any more. It can be brought back from commit `d8ae170`.
- **[Owner]** Tab icons: "the non filled". **[Implementation]** Five icons of our own in `packages/design-system/src/navIcons.ts`, for both apps through `NavIcon`: a house whose doorway is the rising sun, money out and in, a tile with its liquid, sunrise, three months.
- **[Lesson]** Tests that press something in Settings open its section first (`section()` and `SETTINGS` in `e2e/helpers.ts`).
- **[Fixed, live too]** In Spanish on a computer the plus of the sidebar's main button was squeezed to nothing (`.sidebar-add svg`).
- **[Fixed, live too]** "Fix the problem": a main button that is switched off was dark on dark, and the second kind was faded to 45 %. Both are now flat grey, unlike any button that works, with words at 4.5:1 or more in all six colours (`daybreak.css`, measured in `phase37-settings.spec.ts`).

## Phase 41 (2026-12-23): glass "A" on the Budget screen and the bottom bar (web, live since `062ef7f`)
- **[Owner]** "I like the A", chosen from a picture of two ideas on the real Budget screen: every pane and the whole bottom bar are glass, with **no white outlines**. Daybreak's layout, sky, liquid, type, colours and icons stay.
- **[Implementation]** Glass shows by what it does to the picture behind it: at a tile's edge a thin strip of its liquid along the top (`::before`, `--high`) and of the sky under the liquid (`--low`). `Budget.tsx` gives each tile `--f`, the share spent as a plain number, for those two.
- **[Rule]** The strips stay at 7 px or less and an empty tile has none: they must never read as money spent. The liquid's top stands exactly at the share spent; tests measure it from the tile's bottom edge.
- **[Mistake, fixed]** "It feels a bit laggy": the bar painted the page on a 2D canvas and handed it to the graphics chip at every frame, twice while sliding (85 % of its time). Now the chip draws the sky, panes, liquid and bars itself (`SCENE_*`); only the names are handed over, once, when they change. On a processor slowed 4 times, script per frame while sliding: 69 to 4 ms (Budget), 97 to 4 ms (Home).
- **[Rule]** Nothing is painted on a 2D canvas and handed over per frame, and no pane has a `backdrop-filter` (only the bar has one): it made Budget drop frames while scrolling. The richer colours inside the panes went with it (about 1 % of difference). By night Budget's stars are drawn soft instead.
- **[Owner]** "Check this bottom bar and make it like that, the one you have right now I dont like" (2026-12-23), with a recording of iOS's own glass bar (Reddit's app). It replaces the bar drawn whole by WebGL and its water-drop bubble. Local, waiting for the owner's look on a phone.
- **[Implementation] The bar at rest:** a frosted capsule (`backdrop-filter` in clearglass.css, `--bar-*`), the page soft behind it, a flat tinted pill 4 px inside it. **Touched:** the bar swells 3 % and the pill becomes a clear lens a fifth taller than the bar, which enlarges what is under it and bends it at the rim with a little rainbow; lower and wider on the move; let go, it sinks back. `ui/glassBar.ts` draws only the rim, the pill and the lens, on a canvas 20 px bigger than the bar (`PAD`).
- **[Rule]** The night frost's `brightness` stands in clearglass.css and in `BRIGHT`: change both. Names must keep 4.5:1 over solid black and white too (`phase11c.spec.ts`), in all six looks: a first, clearer glass gave 3.61 by day and 3.99 by night. Now the lowest is 4.70 by day (Lagoon's current tab over black) and 4.74 by night. The glass cannot be made clearer than this without changing the names' colours.
- **[Mistake, fixed]** The bar's drawing reached 10 px past the screen and the swollen bar was wider than a 320 px screen. The drawing now ends with the screen, and the bar swells 1.5 % below 360 px and from 600 px.
- **[Lesson]** Write `backdrop-filter` once. With `-webkit-backdrop-filter` beside it the build kept only the latter, and Chromium showed the old blur.
- **[Difference kept]** iOS fills the current tab's icon; ours stays outlined ("Use the non filled").
- **[Lesson]** The tiles' thin strips are left out of what the bar bends: bent a second time they became loose lines behind the names.
- **[Owner]** "Yes": the bar feels right from every tab in the working preview.
- **[Mistake, fixed]** The bar was glass on Budget only, so a slide that began on Home still had the old bar (owner: "scrolling to the right from Home doesnt have the same animation"). The bar is the same thing on every screen, so its glass is too: in the Clear style (the default). Liquid and Classic keep their own bars; without WebGL2 Clear is the frosted bar it was. The panes of the other screens are not changed: that is still the owner's to decide.
- **[Implementation]** Behind the bar on other screens: every glass panel (`PANES`, the same list as daybreak.css) and the plain colours on them (`SHAPES`: icons' discs, charts' bars, dark buttons). A new kind of coloured shape has to be added to `SHAPES`, or it vanishes under the bar.
- **[Verification]** After WebKitGTK checks, end `MiniBrowser`: one left open took two of four cores and made a test of Home time out.
- **[Lesson]** `data.test.ts` "storage holds only ciphertext" failed once because the clock contained 4321, the sample amount. Nothing readable was stored; the test now leaves times out.
- **[Owner]** "Its still a bit laggy … can the chosen bubble look more natural and liquid?" (2026-12-23).
- **[Mistake, fixed]** The rest of the lag was not the drawing: the bubble stood still until the whole next page was built. Now `TabBar` marks the tab as `picked` at once, and the page is built behind it (`navigate(to, { soft: true })`, a React transition; it goes to the top together with its page). On a processor slowed 4 times the bubble sets off after 34 to 77 ms (was 146 to 289).
- **[Rule]** A finger on the bar never renders React at each move: `put()` writes the slider's place directly and tells the drawing (`GlassBar.aim`).
- **[Rejected by the owner]** The bubble as a drop drawn out behind while it travels (`3aba0db`).
- **[Rule]** The tests of the Clear bar's CSS material (19f, 19g, 19h, 19l) run without WebGL2, where that material is the fallback; the drawn bar is checked by its pixels in `clear-glass.spec.ts`, black (OLED) included.
- **[Rejected by the owner]** The white-lined glass of Phase 40, below.

## Phase 40 (2026-12-23): clear glass on the Budget screen (web, local, **rejected by the owner**)
- **[Rejected by the owner]** "The glass is still not how I want it", after seeing it. **[Reasonable inference, not the owner's words]** It draws a white line around every pane; the Sketch reference has none (the glass shows by its bend and richer colour), and the uiNerd reference has no bar at all, only a lens. A picture of both ideas (A: glass bar, B: no bar) is with the owner; nothing of it is built.
- **[Owner]** "Keep daybreak", then "Yes" to a before/after picture in which only the glass of Budget changes. Built from the live version (`97ce55d`) on the branch `daybreak-glass`; `phase-1` has seven commits of its own to bring together with it later.
- **[Rule]** Never change the look of the app beyond what the owner has approved ("You completely changed the look of the app without asking, why?"). Show a picture and ask first.
- **[Rejected by the owner]** The glass of Phases 36 and 39 (on `phase-1`), the looks A–G, and the "Loupe" redesign.
- **[Verified] Why the old bar looked matte:** `attachLiquidGlass` writes a 12 px blur on the bar and the stylesheet lays 64 % of the surface colour on it.
- **[Implementation]** Cards and tiles are CSS alone (`styles/clearglass.css`), so they scroll exactly with their words. The phone's bottom bar is one small WebGL2 canvas (`ui/glassBar.ts`): it draws Daybreak's sky, the panes and the liquid where they are now, bends them at its rim, and the lens bends them again. While the lens moves it also draws the names and icons (`data-pictured` hides the real ones). It never draws the page's words or amounts.
- **[Implementation]** About 9 drawings a second at rest, every frame only on the move or while scrolling, none under Reduce Motion. The bar as it was stays with Classic bars, without WebGL2, and with less transparency, more contrast or forced colours.
- **[Implementation]** Leaving Budget: the glass stays 360 ms while the lens slides, then fades over the old bar (`.glass-bar.going`). The names must be the real ones by then, or they fade with it.
- **[Rule]** Names keep 4.5:1 because the shader limits how dark (day) or light (night) the glass may be: `readable()`. The bright line goes out by night where it would cross the current name (Spanish at 320 px measured 2.2 before).
- **[Rule]** By night the panes blur what is behind by 4 px: a sharp star beside an amount reads as a point or a minus sign.
- **[Lesson]** A pull upwards smears icons in a bar this low: the bend of the names is mostly sideways.
- **[Lesson]** The product's CSP blocks a test's injected style, and then a contrast probe compares words with themselves: use `bypassCSP` in the probe's browser only.
- **[Mistake, fixed]** The owner's preview "bugs out": the styles sat in `@media not ((prefers-reduced-transparency: reduce) or …)`. Safari does not know that setting, and an unknown one makes the whole condition false even after `not`, so every style was skipped, the canvas fell into the bar's flow and pushed it bigger until it covered the screen. Now `useClearPanes()` leaves the class out for those settings.
- **[Rule]** Never write `@media not (…)` around a setting some browser may not know. A comma list, as elsewhere, is safe.
- **[Verification]** Chromium alone is not enough for the look. WebKitGTK (Ubuntu `webkit2gtk-driver`, its MiniBrowser driven by `WebKitWebDriver`, on Xvfb) is close to Safari's engine and showed the fault at once. It is a tool of the test machine, not of the project.
- **[Open]** Not checked on a real iPhone; battery use not measured.
