# Ask Clarity (Phase 7A: deterministic core; 7B: web; 7C: mobile; 7D: handoffs)

Ask Clarity answers a **fixed set of questions** about the user's own records, schedule and forecast, using the same
calculations as the rest of the app. It is a rule-based assistant, not a language model. It understands the phrasings
listed below and close variations of them. Anything else gets an honest "can't answer that yet" with examples, or a
clarifying question. It never guesses.

`packages/ask` is pure TypeScript (no React, DOM or React Native). The web screen is `/ask` (Phase 7B) and the mobile screen is `/ask` (Phase 7C), both described below.

## Pipeline
```
interpret (text → AskRequest: which question type, by a fixed rule table)
  → parseQuery (validates the request as untrusted: known question types and fields only)
  → resolve (dates, amounts and names read on the device against the user's own records → Query, or a clarification)
  → execute (existing engine / reports / insights / simulation functions → Response)
  → validateResponse (an answer that fails is never shown; an honest message replaces it)
```
- **Entry points:** `ask(text, ctx)`, and `answer(query, ctx)` for a clarification option the user picked.
- **Context:** `ctx = { data, today, now, revision, demo? }`.
- **No hidden state:** Ask keeps no history, writes nothing and makes no network request. The UI phase will keep the conversation in memory for the session only (approved decision).

## Response model (`packages/ask/src/types.ts`)
- **Response types:**
  - `answer`: a headline, lines, Facts, Evidence, Reconciliations, caveats and suggested actions;
  - `clarify`: a question, each option a complete `Query`;
  - `unsupported`: a message and examples;
  - `capture_handoff`: "I spent $45 at Walmart" opens Capture; Ask never records anything.
- **Calculation date:** every response carries `asOf: { today, revision }`. `isStale(response, { revision, today })` is true once the workspace revision or the day changes.
- **Facts:** every amount is a **Fact**: integer `cents`, `currency`, `basis` and `source` (the function it comes from).
- **Bases (shown as labels):** Recorded, Pending, Scheduled, Estimated, Projection, What-if, Detected pattern, Set by you.
- **Text:** built from fixed templates (`Segment` = template text | `{ fact }` | `{ name }`). Money never appears inside template text; the UI renders `{ fact }` with its money component.
- **Evidence:** transactions, scheduled occurrences (item + original date), scheduled items, insight keys, and the existing explanations (Safe to Spend, month-end, a day of Planning's ledger).
  - `ExplainLine` carries no record ids, so the evidence is mapped from forecast events, daily-ledger entries, Upcoming items, low-point contributors and Insights evidence.
  - No engine type was changed.
- **Reconciliations:** only for totals whose **complete** list of components is known (spending, income, category, payee and budget totals; single transactions). Balances and forecasts are never presented as reconciling to a partial list.
- **Suggested actions:** navigation or pre-filling only: open What-if (seed), Can I afford this? (prefill), Capture (text), Transactions (filter), an explanation, Planning, Insights, Backup. The destination screen validates, confirms and saves.

## Supported questions
The examples in `INTENT_RULES` (`packages/ask/src/intents.ts`) are the documented list; a test checks every one.

| Question type | Example phrasings | Source of the figures |
|---|---|---|
| Safe to Spend and why | "What is my Safe to Spend?", "How much can I spend?", "Why is Safe to Spend so low?" | `computeSafeToSpend` |
| Balances now (total, per account) | "What is my balance?", "What is in my Everyday Checking?" | `buildDashboard().balances` (`balanceSummary`); other-currency accounts by `accountBalance`, shown apart |
| Historical balance (past date) | "What was my balance on Nov 1?" | `cashHistory` / `accountBalance`; **never** `balanceOnDate` (it turns a past date into today) |
| Projected balance (future date) | "How much will I have on Dec 15?" | `balanceOnDate` (all spendable cash); an account: Planning's daily ledger |
| Month-end | "How much will I have at the end of the month?" | `buildDashboard().monthEnd` |
| Lowest point and next income | "What is my lowest projected balance?", "When is my next paycheck?" | 6C `buildLowPointExplanation` on `buildDailyLedger`; engine `nextIncome` (estimated income included and labelled) |
| Upcoming payments and income | "What bills are due this week?", "What income is coming up in the next 14 days?" | `buildDashboard().upcoming` + `upcomingLater` |
| Why a day is low | "Why is Dec 3 so low?", "What happens on Dec 1?" | `buildDailyLedger` + `ledgerDayExplanation` |
| Can I afford | "Can I afford $300 on Friday from Everyday Checking?" | `canIAfford` |
| Spending / income for a period | "How much did I spend last month?", "How much did I earn in October?" | `periodTotals` |
| By category / payee / account | "Spending by category last month", "Where did I spend the most last month?", "Spending by account this month" | `spendingByCategory`, `periodTotals` per payee/account |
| Monthly history | "Show my monthly spending for the last 6 months" | `monthlySeries` |
| Two periods compared | "Did I spend more in October than in September?", "Groceries this month vs last month" | `periodTotals` / `spendingByCategory` per period |
| Budget (month, one category) | "How is my budget this month?", "How much is left in my Groceries budget?" | `budgetSummary` |
| Find transactions | "Show transactions at Costco last month", "Find purchases in Groceries this month" | shared `queryTransactions` (web's rules, raw bank description included) |
| Largest purchases | "What were my largest purchases last month?" | the records themselves |
| Counts and averages | "How many times did I go to Costco last month?", "What is my average purchase at Costco?" | the records themselves (purchases only) |
| A scheduled item | "When is Rent due?", "How much is my Phone bill?" | `expandOccurrences`, `recurringAmountView` |
| Insights | repeated payments, spending changes, unusual activity, possible duplicates | `buildInsightsView`, `buildSpendingView`, `buildUnusualView` (saved dismissals applied) |
| What-if | "What if I skip Rent on Dec 1?", "What if I move Phone bill to Dec 20?", "What if Electricity is $150 on Dec 18?", "What if I spend $300 on Friday?" | `simulate` (in memory; "Nothing was saved") |
| Backup | "Do I need a backup?" | `backupDue` |

**Not answered:**
- **Advice** ("Should I…", "What should I invest in", "recommend") is declined.
- **Anything else outside the table** gets the examples instead of an answer.

## Phase 8C: routing fixes and new questions
- **Category vs purchases.** "Biggest/largest/top … category", "Which category … most" → rule `top_category` (checked before `largest`): the category breakdown (`spendingByCategory` on one currency's records, ranked), led by the largest; ties are said. "Largest purchases" stays single transactions; "How much did I spend on Groceries …" stays the category total (refunds, splits, pending and planned rules unchanged).
- **Subscriptions** (`subscriptions`): two lists, never added up. *Scheduled in Planning*: items whose kind is `subscription` (amount, schedule, next date, account, last linked payment). *Found in your records, not scheduled*: the Insights detector's repeated payments, which already leave out any payee linked to, or named like, a scheduled item. Bills are counted but not called subscriptions. "Repeated payments" alone stays the Insights question; "How much is my X subscription?" stays the scheduled-item question.
- **Change over time** (`history_change` → `sts_change`, Phase 8E): "Why did my Safe to Spend change?", "What changed since yesterday?", "Why is it lower than last week?". Compared only with a figure Clarity saved earlier (`compareSafeToSpend`, docs/calculation-rules.md "What changed in Safe to Spend"): then and now with the day and time it was saved, the difference, recorded changes (transactions added, edited, deleted or now recorded; accounts now counted or no longer counted) kept apart from forecast items up to the lowest point (added, removed, moved, amount changed; estimates marked), the reserve and card set-aside, and either "These changes add up to the difference" (proved by the arithmetic) or the part that can't be tied to a single change. With no saved figure (or none a week old for "last week"), or one in another currency, the answer says so; nothing is rebuilt from today's records. ("Why is Safe to Spend so low?" is still the current breakdown.)
- **Will I run out of money?** (`run_out`): Planning's daily ledger for the chosen view (all spendable cash, or a named account). Kept apart: an account overdrawn *now* (recorded balance), a *projected* shortfall (first day below zero, the lowest point and what leads there), and, for all spendable cash, any single account the forecast takes below zero on its own. Without a shortfall the answer gives the lowest point and the forecast's end date and says it isn't a guarantee. A card can't "run out".
- **How much do I owe?** (`card_owed`): the card's recorded balance (`accountBalance`, pending included), its posted part (`postedBalance`) and each pending item (`pendingItems`, purchase or payment), and the next scheduled payment to it, in the card's own currency. Several cards and none named, or a name matching several cards: asks which. No card: said. A named account that isn't a card: asks which card.

## Rules
- **Recorded only for spending:**
  - transactions dated after today are planned, not spending, and the answer says how many were left out;
  - pending transactions count and are mentioned;
  - transfers (card payments included) and adjustments never count;
  - a split purchase counts in each of its categories;
  - a refund counts against the payee of the purchase it refunds (the Phase 6D rule).
- **Budget** answers follow the Budget screen's month exactly (every transaction dated in the month), but only on base-currency accounts.
- **Currencies are never combined:**
  - spending questions use one currency;
  - with accounts in more than one currency, Ask asks which, unless an account, a written currency, or a payee/category used in only one currency settles it;
  - balances list other-currency accounts in their own currency, outside totals.
- **Historical balances:**
  - before an account's opening date: "not known", never zero;
  - when a transaction on or before that day is kept as history in a balance confirmed later, that account is "not shown", because the recorded figure for that day would be wrong.
- **Estimates:** they are labelled Estimated (variable bills, card balances, estimated income), and Safe to Spend's exclusion of estimated income is stated.

## Dates and periods (`parsePeriod`, independent of Capture's date reader)
- **Supported phrases:**
  - today, yesterday, tomorrow;
  - this / last / next week (Monday–Sunday);
  - this / last / next month; this / last year; named months, with or without a year;
  - last / past / next N days or weeks; "last N months" (the N full months before this one);
  - "from X to Y", "between X and Y", "since X", "until / through X", "before X" (stops the day before);
  - single dates such as ISO dates, "Dec 3" and "3 December";
  - numeric 3/4, flagged as ambiguous when both readings are valid;
  - "the 20th", "next/last Friday", "in 2 weeks", "3 days ago".
- **A date without a year:** this year. A question about the past moves a date still ahead to last year; a question about the future moves a date already gone to next year.
- **Clarification instead:** vague words ("recently", "lately", "soon") and impossible dates (Feb 30) are reported as unresolved, and Ask asks.

## Clarification
Ask asks instead of guessing when:
- more than one account, category, payee or scheduled item matches;
- the same words are both a category and a payee;
- a date can be read two ways;
- a required account, amount or currency is missing;
- a period is vague or missing;
- a capitalised name after "at/from/to" matches nothing in the records;
- a past date is given where only the future makes sense (or the reverse).

Options are complete queries (re-resolved with the choice made).

## Integrity (`validateResponse`)
- **Amounts are Facts:**
  - every amount shown is a Fact, and every Fact is shown;
  - template text, caveats, questions and action labels contain no money;
  - cents are integers, and the answer never mixes currencies.
- **References resolve:** evidence ids exist (transactions, scheduled items, scheduled dates, accounts).
- **Totals add up:** reconciled totals add up, and each component is re-derived from its record under its rule (a transfer can't count as spending; a euro purchase can't be in a dollar total). Derived differences and averages match.
- **No completion claims:** nothing says it saved, recorded, paid or moved anything, except the fixed "Nothing was saved".

## Read-only boundary
`packages/ask/test/boundary.test.ts` checks the source:
- **@clarity/data:** only `engineInput`, `simulate`, `backupDue`, `queryTransactions` and `recurringAmountView` (plus types) may be imported. The store, adapters and commands are excluded.
- **@clarity/capture:** only `findAmounts` may be imported.
- **Banned code:** there is no network, storage, logging, timer or UI code.

Every question is also run on deeply frozen data.

## Limitations (stated plainly)
- **Language:** English only. It understands the listed phrasings and close variants, not open-ended language.
  - It doesn't follow up on earlier questions ("and last month?").
  - It doesn't correct misspellings beyond plural folding and word starts of five or more letters.
- **Payee names:** payees are matched by the engine's `merchantKey`. A payee whose name is a common question word ("Rent", "Pay") is matched only after "at/to/from".
- **What-ifs:** one change per question (skip, move or change one scheduled payment; one purchase or income). Transfers are not offered.
- **Afford notes:** Can I afford this? notes that contain amounts are not repeated; the action opens the full screen.
- **Not built yet:** no saved history and no language model.

## Web interface (Phase 7B, `apps/web/src/features/Ask.tsx`, `apps/web/src/state/ask.tsx`)
- **Where:** `/ask`. Since Phase 8F: an "Ask Clarity" button beside the date on Home, an "Ask Clarity" sidebar item (with Clarity Capture), and the first entry in the compact More dialog. ~~A quiet line on Home under Clarity Capture, no sidebar item~~ (Phase 7B, superseded by 8F). On mobile: a Home action and the first row of the More tab.
- **Form:** a question box with an Ask button (Enter submits; focus stays in the box), and six suggested questions. Suggestions use only supported question types and are worded for any workspace.
- **Response types:** each is shown differently.
  - **Answer:** the kinds of figures it contains; the headline and lines with amounts taken from Facts; a "Figures in this answer" table (amount with its currency code, basis label, date); what the answer counts (caveats); "Show records" (collapsed) listing the transactions and scheduled dates behind it.
  - **What-if:** flagged "What-if · Hypothetical. Nothing was saved."
  - **Clarification:** "Needs more detail", with option buttons. Choosing one answers that complete question as a new entry.
  - **Unsupported:** "Not answered", with example questions.
  - **Capture handoff:** "Not a question", "Nothing was recorded…", and a plain link to Clarity Capture. The sentence is not carried over; that is Phase 7D.
- **Actions shown:** only actions that work now:
  - "Why this number?", only when the answer's own evidence names that explanation and the answer is current;
  - Open Planning, Insights or Backup (Settings);
  - Transactions, only when it can show the same filter (it has no account filter).
- **Out of date:** `isStale(response, { revision, today })` with the workspace revision (`useWorkspaceRevision`, below) and today.
  - An out-of-date answer is marked "may be out of date", dimmed with its amounts struck through, and never recalculated.
  - "Ask again" adds a new entry.
- **Session-only history:** React state in `AskProvider`, mounted inside the unlocked app and keyed to the open workspace. A lock (manual or idle), leaving demo mode, a restore or a reload unmounts it, so nothing remains. Nothing is written to local/session storage, IndexedDB, the URL or a log, and earlier questions are never passed to later ones.
- **Workspace revision:** `WorkspaceStore.currentRevision` is a read-only getter returning the opaque revision string. The web hook `useWorkspaceRevision()` exposes only that string; the Ask UI never receives the store.
- **Accessibility:**
  - the form is a labelled search landmark ("Your question");
  - answers are a list of articles, each headed by its question;
  - a polite live region announces each new answer, clarification or refusal;
  - native `<details>` controls are used for figures and records;
  - existing focus rings apply.

## Shared presentation (Phase 7C, `packages/ask/src/present.ts`)
Both screens use the same helpers, so the same answer reads the same way on web and mobile:
- `ASK_UI`: the screen wording;
- `lineText` and `askAnnouncement`: text and screen-reader announcements, with amounts taken from the Facts;
- `evidenceRecords`: the records behind an answer, as they are now (a deleted one is said to be gone);
- `explanationFor`: the engine's existing explanation for a target;
- `workingActions`: only the actions that work on that platform; never the 7D handoffs.

None of them calculates a figure.

## Mobile interface (Phase 7C, `apps/mobile/app/ask.tsx`, `apps/mobile/src/state/ask.tsx`)
- **Where:** the `ask` stack screen (pushed, not a tab), opened from a quiet "Ask Clarity" line on Home under Clarity Capture. Back returns to Home.
- **Form:**
  - a labelled question field (keyboard Send submits, and the field clears after asking);
  - an Ask button, disabled while the field is empty;
  - six suggested questions as buttons. A suggestion asks on its own and leaves a half-typed question in the field.
- **Keyboard:** the field is at the top of the existing `Screen` (KeyboardAvoidingView + ScrollView, `keyboardShouldPersistTaps="handled"`), so the keyboard doesn't cover it or the Ask button.
- **Answers:** each is a card headed by its question (accessibility header). It shows:
  - the kinds of figures it contains;
  - the headline and bullet lines, with amounts from Facts (estimated and What-if amounts dotted-underlined);
  - "Figures in this answer": each figure's amount, currency code, basis label and date; open by default up to 8 figures;
  - caveats;
  - "Show records" (collapsed; up to 100 rows, then a count);
  - working actions: "Why this number?" (opens the existing explanation screen), Planning, Insights and Backup.

  Mobile Transactions has no filter link, so it isn't offered.
- **Disclosures:** buttons with `accessibilityState.expanded`.
- **Other response types:**
  - **What-if:** "What-if · Hypothetical. Nothing was saved."
  - **Clarification:** full-width option buttons.
  - **Unsupported:** example questions as links.
  - **Capture:** "Not a question", "Nothing was recorded…" and "Go to Clarity Capture" (opens Capture empty; the sentence isn't carried over).
- **Announcements:** each new answer, and clearing the answers, is announced with `AccessibilityInfo.announceForAccessibility`.
- **Out of date:** `isStale` with the revision (`useWorkspaceRevision`) and today.
  - The answer is marked with an alert-role note, dimmed and struck through, and never recalculated.
  - "Ask again" adds a new entry.
  - Mobile has one copy of the data, so there is no cross-tab case. Changes on another device arrive only through a restore, which starts a new history.
- **Session-only history:** `AskSession` is mounted inside the unlocked app around the screens and keyed to the open store.
  - Lock (manual or after the app was in the background) and demo exit unmount it.
  - A restore or demo start creates a new store, which starts an empty history.
  - Restarting the app starts empty: nothing is written to AsyncStorage, SecureStore, SQLite, files, backups or logs.
- **Workspace revision:** `WorkspaceStore.currentRevision`, read only through the mobile hook `useWorkspaceRevision()`, which returns the string. The screen never receives the store.
- **Verified:**
  - jest component tests (`apps/mobile/test/ask.test.tsx`) with a real encrypted in-memory store;
  - the real app exported with `expo export -p web` and driven in Chromium at 320, 390, 430 and 834 px in light and dark: no sideways overflow, and no request outside the local preview while asking. This is a layout approximation, not a device.
- **Not verified:** iOS/Android devices or simulators, native keyboard behaviour, VoiceOver and TalkBack.

## Handoffs (Phase 7D, `packages/ask/src/handoff.ts`; web and mobile `state/ask.tsx`)
An answer can open an existing screen with its resolved details filled in for the user to review. The note says: "Opens with this information filled in for you to review. Nothing is saved automatically."

| Action | Offered for | What arrives | What the user still does |
|---|---|---|---|
| **Open Capture** | a sentence that records something ("I spent $45 at Walmart") | the sentence, unchanged, in Capture's text box (text already there is kept, above it) | presses Read (Prepare on mobile), reviews the drafts, approves |
| **Open What-if** | a resolved purchase, income, skip, move or change-of-amount question (never a transfer, never more than one change) | the existing change form, titled "Add: …", with that operation's fields (account, date, amount; or the scheduled payment and its new date or amount). Purchases and income get no label (the form's own default applies) | reviews and presses Add change; only then is the change added and calculated |
| **Open Can I afford?** | a resolved affordability question | the amount, date and account Ask resolved, as the screen's starting values | reads the screen's own verdict (calculated as the fields are filled, as always) |

- **Not offered:** for an out-of-date answer, a clarification, or a refusal. An ambiguous account or amount is asked about instead, never filled in.
- **One pending handoff at most:** it lives in the Ask provider (web `AskProvider`, mobile `AskSession`), which is scoped to the open workspace. Lock, demo exit, restore, demo start, reload or restart drop it with the provider.
  - It is also dropped when the workspace revision or the day changes, when Ask opens again, when navigation fails, and when the destination takes it (once).
  - Another destination can't take it, and a different workspace never sees it.
  - It never travels in the URL or route parameters, browser or device storage, a backup or a log.
- **Checked twice** (`checkHandoff`): when the button is pressed, and again when the destination opens. It is refused, with "Ask the question again", when:
  - the revision or day differs;
  - an account is deleted, archived or in another currency;
  - a scheduled payment is deleted, already recorded or otherwise not in the form's own list (`occurrenceChoices`);
  - a date falls outside the form's range, or an amount is not positive;
  - the What-if validation (`validateScenario`) fails.
- **What the destination screens do:** Capture, What-if and Can I afford? read the handoff with `useHandoffOnce` during their first render. Opened any other way, they behave exactly as before.
- **The existing Can I afford → What-if handoff (5B.2 D1) is unchanged:** that purchase is still added and calculated on opening.
