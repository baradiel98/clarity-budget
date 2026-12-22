# Device test script

Nothing below could be tested in the development container: it has no iPhone or Android simulator, and no Safari or Edge. A platform is **not** considered supported until this script passes on it. Record results in the table at the end. Use a test passphrase and fictional numbers.

## QA status at a glance (updated 2026-12-22)
Only what is listed as done has evidence. Everything else has **not been performed**. Browser automation is not device testing.

| Kind of testing | Status | Evidence / where |
|---|---|---|
| Browser automation (Chromium, Playwright) | **Done**: web app, desktop and phone widths | `apps/web/e2e/*.spec.ts`, including `phase5a.spec.ts`, `phase5a1.spec.ts` and `whatif.spec.ts` (Phase 5B.2) |
| Component tests of the mobile app (Node, Jest) | **Done**: logic and screens in a test renderer | `apps/mobile/test/*.test.tsx` |
| Mobile app rendered through React Native for Web in Chromium | **Done, Phase 4B.5 only**: a layout approximation | `docs/implementation-report.md` §7af |
| Real iPhone (native app) | **NOT PERFORMED** | §1, §2, §2b, §2c, §2d |
| Real Android phone (native app) | **NOT PERFORMED** | §1, §2, §2b, §2c, §2d |
| Safari (macOS and iOS) | **NOT PERFORMED** for any listed step | §2c "Safari", §2d WS1–WS4, §3 D3. The owner only confirmed the hosted web app loads on iPhone Safari (Results table) |
| VoiceOver (iPhone) | **NOT PERFORMED** | §2 M10, §2b M23, §2c A1–A3, §2d WA1–WA4 |
| TalkBack (Android) | **NOT PERFORMED** | §2 M10, §2b M23, §2c A1–A3, §2d WA1–WA4 |

**How to record a result:** write PASS or FAIL in the Status column (or the Results table), with the device, OS version, date and tester. For a FAIL, note what you saw. Never mark a step PASS from a browser test.

## Release check: start here (Phase 11D; NOT RUN on any device)
The shortest set of steps that must pass before relying on Clarity. The numbered sections further down are the full tests.

**Before you start**
- Use only a **test vault** with made-up numbers. Never use your real vault, and never do these steps in a browser or app that holds your
  only copy of real data (R8 and H7 delete everything there). A Private tab is not a substitute: it forgets everything when closed.
- Test vault: passphrase `river otter lantern`, one checking account with $1,200.00, next payday, one bill.
- Note the version: website, Settings → Privacy & data → App version. Phases 11B to 12B are on the website only after they are pushed.
- After each step write PASS or FAIL with the device, system version and date. **Any "Fail if" is a FAIL**, even if a retry works; write down what you saw.
- **Stop and don't use real data** if S4, S6, S7, H4, H6, A4 or A6 fails: those protect your data.

### iPhone, Safari
| # | Do | Expected | Fail if | Status |
|---|---|---|---|---|
| S1 | Open the site in Safari → Get started; create the test vault with a recovery key | Recovery key shown, then Home with your figures | The page stays blank, or a figure differs from what you typed | NOT RUN |
| S2 | Tap Lock, then unlock with the passphrase | "Unlocking…", then Home at once | A blank page for more than about a second, or wrong figures even briefly | NOT RUN |
| S3 | Close the tab, swipe Safari away, reopen the site, unlock | Same accounts and Safe to Spend | The welcome screen appears, or anything is missing | NOT RUN |
| S4 | Add Transaction: $6.50, "Coffee", Save. Close Safari fully, reopen, unlock | Coffee is there once; Safe to Spend is $6.50 lower than before | It is missing, there twice, or the figure is off | NOT RUN |
| S5 | Settings → Encrypted backup → Download backup | "Check that you have the file"; Last backup has **not** changed | It says the backup is saved or recorded before you answer | NOT RUN |
| S6 | Files app → Downloads: find `clarity-<date>.claritybackup`; its size is more than 0. In Clarity tap I have the file | Last backup shows the time the file was made | No file, an empty file, or a page of text opened instead | NOT RUN |
| S7 | Write down Safe to Spend. Add another $10.00 expense. Settings → Restore a backup: choose the file, passphrase, restore | Figures equal the ones you wrote down; the $10.00 expense is gone | The file can't be picked (greyed out), it doesn't open, or a figure differs | NOT RUN |
| S8 | Download backup again but cancel Safari's question. Tap It didn’t save | "Nothing was recorded"; Last backup unchanged | Last backup changes | NOT RUN |
| S9 | Two tabs, both unlocked. Add $5.00 in tab 1, go to tab 2 | Tab 2 shows the new Safe to Spend within a moment | The old figure stays without a message | NOT RUN |
| S10 | Tab 2: Add Transaction, type an amount and merchant, don't save. Tab 1: add $1.00. Back to tab 2 | "These numbers are out of date…" under the form's title; your typing is still there; nothing is covered, also with the keyboard open | Typing lost, a field or button covered, or no message | NOT RUN |
| S11 | In that form tap Save | It is refused with a message, and tab 1's $1.00 is still there | Tab 1's change disappears | NOT RUN |
| S12 | Settings → Lock automatically after: 1 minute of inactivity. Switch to another app for longer than that, return | The lock screen, with no figures visible first | Figures are visible before or instead of the lock screen | NOT RUN |
| S13 | Start Add Transaction, switch apps for 10 seconds, return | The form and typing are still there | The form is gone | NOT RUN |
| S14 | Import Statement with a small CSV file: read, review, import | The rows appear once | "Reading…" never ends, or rows appear twice | NOT RUN |
| S15 | When "A new version of Clarity is ready." appears: Later. Next time, with a half-filled Add Transaction open: Reload | Later hides it for this visit. Reload first warns that you would lose what you haven't saved | It reloads by itself, or the typing goes without a warning | NOT RUN |
| S16 | Settings → Preferences: type 500 in Minimum cash reserve and, without closing the keyboard, tap Dark. Close the tab, reopen, unlock | Both are kept: reserve 500.00 and Dark | Either one is back to its old value | NOT RUN |
| S17 | Two tabs, both unlocked, Settings open in both. Tab 1: change Minimum cash reserve. Go to tab 2 and at once tap Light | Tab 1's reserve is kept; Light is applied, or a message says it was not saved | Tab 1's reserve goes back with no message | NOT RUN |
| S18 | Planning → What if: add a change, then tap Budget | A question before the change is discarded; staying keeps it | The change is gone without a question | NOT RUN |

### iPhone, Home Screen app
| # | Do | Expected | Fail if | Status |
|---|---|---|---|---|
| H1 | Safari: check that you have the backup from S6. Share → Add to Home Screen → Add. Open Clarity from its icon | It opens without Safari's bars | The icon is missing or it opens inside Safari | NOT RUN |
| H2 | Look at the first screen | **Write down which:** the welcome screen (separate data) or the lock screen (shared data). Both can be normal | An error or a blank page | NOT RUN |
| H3 | Add a $2.00 expense in one of the two, then look in the other | Separate: only in one. Shared: in both. Must match H2 | It doesn't match H2 | NOT RUN |
| H4 | If H2 was empty: Restore a backup with the S6 file and passphrase | Same figures as in Safari when that backup was made | The file can't be picked, or a figure differs | NOT RUN |
| H5 | Settings → Security → Unlock with passkey → Set up. Lock, unlock with Face ID. Lock again, cancel Face ID | Face ID opens the same data; after cancelling, the passphrase works | You can't get in with the passphrase | NOT RUN |
| H6 | Download backup in the Home Screen app, find it in Files, answer; restore it once | As S5 to S7 | As S5 to S7. Look closely: some iOS versions handle downloads differently in Home Screen apps | NOT RUN |
| H7 | Settings → Delete all data, then restore the H6 file. Set up Face ID again | Everything returns; the old passkey no longer opens it | Data missing, or the old passkey still opens it | NOT RUN |
| H8 | Add $3.00, swipe the app away, reopen, unlock. Repeat after restarting the phone and after a day | $3.00 is there each time | Anything is missing | NOT RUN |
| H9 | Lock automatically after: 1 minute. Leave the app for 2 minutes, return | The lock screen, no figures first | Figures visible first | NOT RUN |
| H10 | VoiceOver on: unlock, Home, Add Transaction, the message from S10 | Everything is read, and Show latest can be reached inside the form | A button has no name, or you can't leave a form | NOT RUN |

### Android phone app
Needs an installed build: docs/phone-builds.md. (For the website in Chrome on Android, repeat S1 to S15; files are in Downloads.)
"App info" is Android's Settings → Apps → Clarity → Storage & cache.

| # | Do | Expected | Fail if | Status |
|---|---|---|---|---|
| A1 | Create the test vault; add "Café Ñandú" $6.50. Backup & export → Export CSV → Export → Google Drive | The upload finishes; the file opens with the right names, accents and amounts | Empty, cut short, "file not found", or accents broken | NOT RUN |
| A2 | Repeat A1 with Gmail (leave the draft open 5 minutes before sending), with Files or your phone's file manager, and with a slow connection (Drive) | The whole file arrives every time | Any attachment is missing or empty | NOT RUN |
| A3 | Export CSV, then close the sheet without choosing. Then export again | "Clarity can’t see whether … was saved or sent"; the second export works | It says the file was saved, or the button stays disabled | NOT RUN |
| A4 | Save encrypted backup → Drive. Find it, tap I have the file. Restore that file on this phone, then on the website | Last backup changes only after the answer; the same figures in both places | It changes earlier, the file doesn't restore, or a figure differs | NOT RUN |
| A5 | Save encrypted backup, close the sheet, tap It didn’t save | "Nothing was recorded"; Last backup unchanged; Home still reminds | Last backup changes | NOT RUN |
| A5b | Settings → Preferences: type 500 in Minimum cash reserve, then tap Dark at once. Close the app fully, reopen | Both are kept | Either one is back to its old value | NOT RUN |
| A5c | Export CSV, close the sheet. Restore the A4 backup. App info: note Cache. Then Delete all data | No message after the deletion; the welcome screen | "Deleted, except for a temporary file" (write down when) | NOT RUN |
| A6 | Open the share sheet for a backup, then swipe Clarity away. Reopen and unlock | All data is there; Last backup unchanged; a new backup works | Data missing, or a backup is recorded | NOT RUN |
| A7 | Note the cache size in App info after A1 to A6. Leave Clarity closed for over an hour, open it (don't unlock), wait a minute, look again | The cache is smaller: the shared copies are gone. The files in Drive and Gmail still open | It grows with every export, or a file you sent stops opening | NOT RUN |
| A8 | Lock automatically after: 1 min. Leave for 2 minutes, return; also look at the app switcher | Locked; the switcher shows the logo, not figures | Figures visible | NOT RUN |
| A9 | Export a CSV, then Delete all data. Look at App info | The app is empty; no exported copy is left in the cache | Data is still shown | NOT RUN |

On an **iPhone with the phone app** repeat A1 to A9 with Save to Files, iCloud Drive and Mail (iPhone Storage replaces App info), and turn on
Face ID in Security. For the bars: Clear style, light and dark, scroll a large dark or white button behind the tabs; all five names stay easy to read.

## Which version am I running? (hosted web app)
The web app works offline, so a phone or browser can keep showing the version it saved earlier. After a deploy:
1. Open **Settings → Privacy & data → App version**. It shows `Version` plus the first 7 characters of the deployed git commit.
2. Compare it with the latest commit on the deployed branch (`phase-1`) on GitHub, or with the commit shown in Render's deploy log.
3. If it is older, tap **Check for updates**. When the new version has downloaded, a "A new version of Clarity is ready" banner appears; tap **Reload**. (Closing the tab completely and reopening also works.)

## Remember this device (iPhone Safari and desktop)
1. Lock Clarity. On the unlock screen, check **Remember this device**, choose 7 or 30 days, and enter the passphrase.
2. Refresh, close the tab and reopen the link: Clarity opens without the passphrase.
3. **Settings → Security → This device** shows the date until which it is remembered.
4. Tap **Lock**: the passphrase is asked again (also after a refresh). Unlock once and remembered access continues.
5. **Forget this device**, then refresh: the passphrase is asked.
6. Note whether Safari keeps the remembered state after several days without opening Clarity (Safari may clear data for sites that are not added to the Home Screen).

## 0. Run the apps
**Web (desktop):**

```bash
npm install
```

```bash
npm run build -w @clarity/web
```

```bash
npm run preview -w @clarity/web
```

Then open http://localhost:4173 in Chrome, Edge and Safari (macOS).

**Mobile, quick start (Expo Go app from the App Store / Play Store):**

```bash
cd apps/mobile && npx expo start
```

Scan the QR code. On an iPhone, installing Expo Go now needs a paid Apple Developer membership, and it can't do Face ID.

**Mobile, development build (needed for Face ID; recommended before release):**

```bash
cd apps/mobile && npx expo run:ios
```

This needs a Mac with Xcode. To install the app without one, follow docs/phone-builds.md (cloud builds).

## 1. Every platform
| # | Step | Expected |
|---|---|---|
| 1 | Settings → Self-test (web: `/dev/self-test`) | "All checks passed". **Write down the Argon2id time.** Over ~3 s on a phone means a native Argon2 module should be considered (see docs/security.md) |
| 2 | Welcome → Get started; passphrase `river otter lantern`; keep the recovery key on | Recovery key shown; Continue enabled only after typing its last group |
| 3 | Balance 1200 → paid every 2 weeks, next payday 9 days from today, $1,800 → bill "Rent" $1,400, 10 days from today, monthly | Overview shows a projected month-end equal to your hand calculation |
| 4 | Add a $6.50 expense "Coffee" | Saves in ≤ 5 taps/keys; Undo toast; Safe to Spend drops by $6.50 |
| 5 | Add the same again | Duplicate warning; second Save adds it |
| 6 | "Can I afford this?" with an amount larger than Safe to Spend | "Tight" or "No" with the shortfall; nothing saved |
| 7 | Planning → Rent → Skip this one | Month-end projection changes by $1,400 |
| 8 | Import Statement → `packages/import/test/fixtures/signed-newest-first.csv` | Asks for the date format (it's ambiguous); 7 rows; import works; Undo works |
| 9 | Settings → Backup → save the encrypted backup | File saved; contains no readable merchant names |
| 10 | Delete all data → restore that backup with the passphrase | Same numbers as before |
| 11 | Light / dark mode (system setting) | Every screen readable; no low-contrast text |
| 12 | Turn off the network (airplane mode / devtools offline), reload or relaunch | App works fully |

## 2. iPhone and Android only
| # | Step | Expected |
|---|---|---|
| M1 | Settings → Security → turn on Face ID / fingerprint | System prompt; toggle stays on |
| M2 | Leave the app for more than 1 minute (auto-lock 1 min), return | Lock screen; biometric prompt appears; unlocks |
| M3 | Cancel the biometric prompt | Passphrase field still works |
| M4 | Change enrolled fingerprints / Face ID in system settings, reopen | "unlock is no longer available" message; passphrase works; can turn it on again |
| M5 | Open the app switcher | App content hidden behind the logo |
| M6 | Android: take a screenshot | Blocked (black or refused) |
| M7 | Increase system text size to the maximum | Text scales; no overlapping or clipped amounts on Home and Add |
| M8 | Small phone (iPhone SE / 5-inch Android) and large phone | Tab bar, Add sheet and keypad fully visible; Save reachable with one hand |
| M9 | Rotate the phone | Stays in portrait (by design in Phase 1) |
| M10 | VoiceOver / TalkBack on Home | Amounts are read as "minus …"/"plus …"; buttons are labelled |
| M11 | Restore a backup made on the **web** app; make a backup on the phone and restore it on the **web** | Identical numbers both ways |
| M12 | Import a CSV from Files / Drive / Downloads | Picker opens; review screen works |

## 2b. Phase 4B.5: Phase 4B journeys on iPhone and Android (NOT RUN on any device)
Phase 4B.5 checked these only in the mobile app rendered through React Native for Web (Chromium at 360×640, 375×667, 390×844 and 393×851) and in component tests. Native keyboards, safe areas, modals, haptics, storage and screen readers were not available there.

Start with **Sample data** for M13–M20 (nothing is saved). Use a new test workspace for M21. Never use real data for these steps.

Status of every step M13–M25: **NOT RUN** on iPhone, Android, VoiceOver or TalkBack. Phase 4B.5 stays incomplete (no `phase4b5-complete` tag) until these are run.

| # | Step | Expected |
|---|---|---|
| M13 | Home on a small (iPhone SE / 360dp Android) and a large phone | Order (V2): Safe to Spend (the largest figure), recorded balance, projected month-end. No clipped amounts; nothing hidden behind the tab bar or home indicator |
| M14 | Home → Why this number? on each figure; close with Done | Explanation scrolls to the end; Done returns to Home |
| M15 | Change the phone date ~8 weeks ahead (or wait for bills to pass), reopen | Home shows one "Past due" line ("N items since … need a decision"); Upcoming lists only future items; Review opens Planning |
| M16 | Planning → Catch up: Mark paid on one item, choose an existing payment if offered, Save; Skip another; Undo the skip | Only those occurrences leave the list; the next month's occurrence stays; Undo restores the skipped one; no new transaction is created by linking |
| M17 | Mark paid → "Notes or pending" → tick Pending → Save | The Notes field and Pending checkbox scroll into view above the keypad; Paid this month shows the item as Pending |
| M18 | Type in the Notes field and in Merchant | The system keyboard does not cover the field being typed in or the Save button; tapping outside dismisses it |
| M19 | Planning → Paid this month: expand, collapse; tap a row | Expands and collapses; the row opens Edit transaction with "Records the scheduled payment …" and Unlink |
| M20 | Capture: type three purchases, Prepare | Three drafts; one "No account was mentioned in these 3 drafts" note; keyboard dismisses; drafts scroll; nothing saved until Approve |
| M21 | New workspace: Get started → passphrase → recovery key → balance (open "More about this balance") → payday → Skip bill → first overview | Each step fits the screen with the keyboard open; Skip works; the overview shows the entered numbers |
| M22 | Transactions on a 360dp-wide phone | "This month · Last month · 90 days · All" all readable (none cut short) |
| M23 | VoiceOver / TalkBack: Home past-due line, Catch up buttons, Paid this month header | Reads "Past due… Review in Planning"; "Mark paid: Rent, due Jan 1"; the header announces collapsed/expanded |
| M24 | Largest system text size: Home, Catch up, Add | Text scales (capped); buttons stay tappable; no overlapping text |
| M25 | Welcome screen on a 375–390pt phone | Since Phase 29 each action has its own full-width line; note any that wraps or is cut |

## 2c. Phase 5A: daily balance ledger on iPhone and Android (NOT RUN on any device)
This is separate from Phase 4B.5 (§2b). None of these steps has been run on a real iPhone, a real Android phone, a simulator, Safari, VoiceOver or TalkBack. The Chromium and Node tests listed at the top cover the calculations and the web layout only.

**Before you start**
- **Sample data:** on the first screen, tap **Sample data** (mobile) or **Explore sample data** (web). Nothing is saved, and a "Sample data" banner shows. Sample data is made fresh from the phone's own date, so dates and some figures differ from day to day. The steps below say what to compare rather than fixed figures.
- **Test workspace:** for P5 and P6 you need a test workspace with fictional numbers (Get started, any test passphrase). Delete it afterwards in Settings.
- **Where:** in the Planning tab, the schedule card has a **Show** button (mobile: a rounded chip under the card title; web: a "Show" drop-down). Each day's **date** (in blue, with a chevron) opens its **Day details**.
- **Adding a purchase:** the Add button (mobile: the round + in the tab bar; web: Add Transaction).

| # | Steps | Expected | Status |
|---|---|---|---|
| P1 | Sample data → Planning → tap **Show** → pick **Everyday Checking**. Repeat for **Savings**, **Visa Card** and **All spendable cash** | A list appears with All spendable cash, Everyday Checking, Savings, Visa Card and Cancel. After each choice the chip shows that name and the schedule changes (its amounts are that account's) | NOT RUN |
| P2 | Show → Everyday Checking. Find the first day that lists **Electricity**; tap its date | A screen titled "<that date> · Everyday Checking". The first line is "Start of day", then Electricity with "≈" (estimated) and its amount, with a smaller figure under the amount (the balance after it), then "End of day". Start of day minus the Electricity amount equals the figure under it and the End of day, and the End of day equals the amount shown for that day in the schedule. **Done** returns to Planning | NOT RUN |
| P3 | Show → Visa Card | Each day's amount reads "Owed $…". A note above the schedule says interest and fees you haven't recorded aren't included | NOT RUN |
| P4 | Show → Everyday Checking. Open today's Day details and write down "Recorded balance today". Close. Add an $85.00 purchase, account Everyday Checking, today's date. Open today's Day details again | The purchase appears once, marked "Recorded", and the figure under it is the noted amount minus $85.00. The End of day is $85.00 lower than before | NOT RUN |
| P5 | Test workspace with **one** checking account (fictional figures). Settings → **Accounts** → tap the account → **Update balance** (web: Settings → Accounts → the scale icon beside it), enter its current balance, save. Wait a few seconds, then add a $10.00 purchase on that account dated today. Planning → today's **Day details** (with only one account there is no Show chip or drop-down: the schedule is already that account's own view, and the date's Day details label names the account) | The schedule shows no Show control. The first line is "Confirmed balance (<today>)" with the amount you entered; the purchase line says "recorded after you confirmed the balance", and the figure under it is $10.00 lower. (If the purchase was recorded in the same instant as the confirmation, it may instead say "recorded at the same moment as the confirmation…", which is correct behaviour) | NOT RUN |
| P6 | In the P5 workspace: Settings → **Backup & export** → **Save encrypted backup** (sample data can't be backed up). On a computer, open the web app in a fresh browser profile, choose **Restore backup** on the first screen with that file and the passphrase. Open the same Day details. Then the reverse (web backup → phone) | Same lines and same amounts on both | NOT RUN |
| P7 | On the smallest phone available (iPhone SE / a 360dp-wide Android) with the largest system text size: Planning schedule with Show → Savings after P8, then a Day details screen | Date, end-of-day amount, "Start" line and each item's name, status and amount are fully readable and don't overlap. The highlighted badge wraps rather than being cut off. The date is easy to tap (at least about a fingertip, 44pt / 48dp) | NOT RUN |
| P8 | Sample data → Planning → Show → Savings; note the Savings amount on today's row (S). Add a purchase from **Savings** of S + $800.00 (for example $6,000.00 when S is $5,200.00), dated one week from today. Show → Savings again | (a) On that day the amount is −$800.00. (b) The purchase row has a highlighted badge "$800.00 shortfall · counted against spendable accounts". (c) A note above the schedule says the balances assume the full payment is taken from Savings, the shortfall is counted against your spendable accounts (Clarity hasn't chosen which), and what your bank would do can't be known. (d) That day's Day details says Savings can cover S of the payment, the other $800.00 is a shortfall, and your bank's actual response can't be known. (e) Show → All spendable cash: that day is $800.00 lower than before the purchase; Show → Everyday Checking: the purchase isn't listed | NOT RUN |
| P9 | Sample data → Planning → Show → All spendable cash. Look at today's row; then tap today's date | Today's row says "Start already includes every transaction you've recorded through today." with **View transactions**, which opens Transactions. Day details: the "Current recorded balance" line says it includes every recorded transaction and to open Transactions; **View transactions** under the lines opens Transactions. Show → Everyday Checking: no such note; today's Day details lists each recorded transaction | NOT RUN |

### Accessibility (VoiceOver on iPhone, TalkBack on Android): NOT RUN
Turn on VoiceOver (Settings → Accessibility → VoiceOver) or TalkBack (Settings → Accessibility → TalkBack). Swipe right to move to the next item; double-tap to activate. Write down exactly what is read.

| # | Steps | Expected | Status |
|---|---|---|---|
| A1 | Sample data → Planning → Show → Everyday Checking; swipe to a day's date | It reads "Day details: <weekday, month day>, Everyday Checking" (the date and the account), and double-tap opens it | NOT RUN |
| A2 | In Day details, swipe through each line | Each line reads its label, amount and the balance after it. Known risk: on mobile each line is one element, so the words "Balance after" may not be read, only the figure. Record what is read | NOT RUN |
| A3 | Swipe to the Show chip | It reads "Show: <account name>. Change" and double-tap opens the account list | NOT RUN |
| A4 | After P8, swipe to the Savings purchase row and its badge | The badge text ("$800.00 shortfall · counted against spendable accounts") is read | NOT RUN |

### Safari (macOS and iOS), web app: NOT RUN
| # | Steps | Expected | Status |
|---|---|---|---|
| S1 | Web app in Safari → Explore sample data → Planning → Show drop-down: pick each account | Same as P1 | NOT RUN |
| S2 | Day details on any day; close with the × or Esc (Mac) | The panel opens from the right (Mac) or fills the screen (iPhone); lines scroll; it closes | NOT RUN |
| S3 | P8 on the web app | Same as P8 | NOT RUN |

## 2d. Phase 5B.2: What-if on iPhone, Android and Safari (NOT RUN on any device)
None of these steps has been run on a real iPhone, a real Android phone, a simulator or emulator, Safari, VoiceOver or TalkBack. Chromium (`apps/web/e2e/whatif.spec.ts`, `whatif-test-mode.spec.ts`) and Node component tests (`apps/mobile/test/whatif.test.tsx`) cover the web layout, the calculations and the "nothing saved" checks only. Never mark a step PASS from those tests.

**Where each kind of check can run**
| Kind | Where | Notes |
|---|---|---|
| Functional (W1–W16) | Physical iPhone or Android phone; an Android emulator (Android Studio) is acceptable for Android | iOS Simulator is acceptable for iOS but is blocked on the owner's Mac (Xcode 26.4+ needed for Expo SDK 58) |
| Performance (WP1–WP2) | **Physical phones only** | Simulators and emulators don't reflect real speed |
| Screen readers (WA1–WA4) | **Physical phones**: VoiceOver (iPhone), TalkBack (Android) | An emulator with TalkBack can give a first look, but only a phone counts as PASS |
| Safari (WS1–WS4) | Safari on a Mac and on an iPhone, using a hosted build that includes What-if | The production site at a0f115a does not include What-if yet |

**Where:** Planning → **What if…** (on the schedule card, beside its "Through <date>" title, on mobile and web). Use **Sample data** unless a step says otherwise. Sample figures are made from the device's own date, so compare figures with each other rather than with fixed amounts. Nothing in What-if is ever saved; every step should leave your real data unchanged.

### Functional (iPhone, Android)
| # | Steps | Expected | Status |
|---|---|---|---|
| W1 | Planning → What if… | A banner with a blue rule on its left says "What-if: nothing here is saved…". "Changes (0)" with an **Add a change** button beside it, and your current Safe to Spend, Lowest point and Month-end are shown | NOT RUN |
| W2 | Add a change → Purchase → 100, today, Posted → **Add change** | The change card has a blue rule on its left and is labelled "What-if · Posted today". Safe to Spend: Now vs With changes, Change −$100.00 (when the low point is after today). "Start of today" shows both figures and "Includes 1 what-if change recorded today" | NOT RUN |
| W3 | Add a change → Income → 500, today, **Pending** | Labelled "What-if · Pending", with the note that pending money in isn't spendable; Safe to Spend change $0.00. The "Start of today" line also appears, with the same figure for Now and With changes, and "Includes 1 what-if change recorded today" | NOT RUN |
| W4 | Add a change → Purchase, date one week ahead | No Posted/Pending choice; the hint says it is planned; the card reads "What-if · Planned <date>". The date picker (iOS: inline; Android: a dialog) allows no date before today or after the end of the forecast | NOT RUN |
| W5 | Add a change → Skip, then Move (pick a new date), then Change amount on scheduled items | Each card reads "What-if · Scheduled item". An item already changed in this what-if is no longer offered. On mobile, Move and Change amount are offered here even though mobile Planning can't do them for real (decision D2) | NOT RUN |
| W6 | Edit a change (amount → **Save change**), then Remove one, then **Start over** (top right) | Edit replaces the same card; Remove recalculates; Start over asks first only when there are 2 or more changes, and leaves an empty what-if | NOT RUN |
| W7 | Add a change → Move a scheduled item to its own date. **Mobile:** the new date starts at the item's own date, so tap **Add change** without changing it. **Web:** pick the item's own date (an empty date gives "Enter a valid date." instead) | The form stays open with "Choose a different date."; nothing is added and the results don't change | NOT RUN |
| W8 | Days that change → "With changes" on any day | Day details titled "What-if: …"; a what-if purchase appears as "What-if: <name>" | NOT RUN |
| W9 | Can I afford this? → 80 → **Try more changes in What-if** | What-if opens with that purchase as a change. **Mobile** (no name field there): the card reads "Purchase". **Web**: "Purchase: <name>" when a name was entered. Transactions doesn't list it | NOT RUN |
| W10 | With changes: Close → choose to keep; then Close → choose to discard | **Mobile:** one prompt "Discard this what-if? Nothing was saved." with **Keep** and **Discard** (Close, swipe-down and Back all use this same single prompt). **Web:** the browser's own prompt with OK / Cancel. Keep/Cancel stays; Discard/OK leaves once; reopening What-if is empty. Planning, Home and Transactions are unchanged | NOT RUN |
| W11 | Test workspace (fictional numbers): add three what-if changes, then lock the app and unlock | What-if is empty after unlocking; Transactions and Planning show none of the changes | NOT RUN |
| W12 | Smallest phone, largest text size: W2 results | Every figure and its label ("Now", "With changes (What-if)", "Change") is readable, nothing cut off | NOT RUN |
| W13 | **iPhone only.** Add a change, then swipe the What-if sheet down. Then Start over and swipe down again with no changes | With changes: the sheet doesn't close; "Discard this what-if? Nothing was saved." appears once; Keep stays; Discard closes once (no second prompt). With no changes: the swipe closes it at once | NOT RUN |
| W14 | **Android only.** Add a change, then press the system Back button (or use the back gesture). Then Start over and press Back again with no changes | Same as W13 | NOT RUN |
| W15 | Add a change → Purchase 100, **Pay with: Visa Card**, today. Then in "Days that change" tap the **Visa Card** chip, then **All spendable cash**, then **Savings** | Visa Card: a "Start of today (owed)" line with "Now · owed" and "Owed with changes (What-if)"; both are positive amounts owed, and owed with changes = owed now + $100.00; each day row uses the same "owed" labels and positive amounts. All spendable cash and Savings: **no** Start of today line (a card isn't a spendable account) | NOT RUN |
| W16 | After W2: on the **"Lowest point through <date>"** row, tap **Why now?**, then **Why with changes?** | The row's label names the end of the Safe to Spend forecast. Why now? opens the Safe to Spend explanation; Why with changes? opens "What-if: Safe to Spend". In each, the line "Lowest point: <date>" shows the same amount and date as that column of the row. Neither is titled "Lowest balance this month" | NOT RUN |

### Performance (physical phones only)
| # | Steps | Expected | Status |
|---|---|---|---|
| WP1 | On each phone, Sample data: W2. Time from tapping **Add change** to the results appearing (a stopwatch or screen recording is enough) | "Calculating…" appears at once; results follow in under about 2 seconds; the screen keeps responding to scrolling meanwhile. **Record the time and the phone model** | NOT RUN |
| WP2 | Optional. Test workspace (fictional numbers only) with a large imported CSV (a few thousand rows), then W2 and a Remove | Same as WP1. Record both times; no phone timing has been measured so far | NOT RUN |

### Screen readers (VoiceOver on iPhone, TalkBack on Android; physical phones)
| # | Steps | Expected | Status |
|---|---|---|---|
| WA1 | After W2 | The result is announced once: "With these changes, Safe to Spend would be …, down $100.00." | NOT RUN |
| WA2 | Swipe through a change card | The badge "What-if · Posted today", the title, the detail, then "Edit <title>" and "Remove <title>" are read | NOT RUN |
| WA3 | W7 | The error is read when it appears. Known risk: on mobile the error is marked as an alert, and iOS VoiceOver may not read such alerts automatically; a FAIL here is a real finding | NOT RUN |
| WA4 | Add a change, then Remove one | Focus stays within the What-if screen (not lost and not trapped in a closed form). **Record where focus lands** after each: mobile does not move focus on purpose, so this is an observation step | NOT RUN |

### Safari (macOS and iOS), web app: needs a hosted build with What-if
| # | Steps | Expected | Status |
|---|---|---|---|
| WS1 | Mac Safari and iPhone Safari: W1–W10, W15 and W16 | Same as above; date fields allow only today through the end of the forecast; W10 uses the browser's OK / Cancel prompt | NOT RUN |
| WS2 | iPhone Safari, portrait: W2 | Results stack (Now / With changes / Change on separate lines); no sideways scrolling | NOT RUN |
| WS3 | Mac Safari, on the What-if screen: press **N**; close it; click **Add Transaction** in the sidebar. Then do the same on Planning | On What-if both forms show "This records a real transaction. It isn't part of the what-if." and save normally; on Planning the note is absent | NOT RUN |
| WS4 | Mac Safari with VoiceOver: W2, then with the keyboard Remove the first of two changes, then the last | The result is announced; after the first Remove, focus is on the remaining change's **Edit**; after the last, on **Add a change**. Safari moves to buttons with Tab only when Safari → Settings → Advanced → "Press Tab to highlight each item" is on; otherwise use Option-Tab | NOT RUN |

## 2e. Phases 17–18: new look on iPhone (about 15 minutes; NOT RUN)
Checks only the visual and touch changes of Phases 17, 17b and 18 (tab bar, Safe to Spend card, glass, panels). Use
**sample data** throughout (nothing is saved). Never use real data. The browser and component tests at the top of this
file do not cover any of these steps. Record PASS or FAIL and a screenshot of anything that looks wrong.

**Web app, iPhone Safari.** Open the hosted app → **Explore sample data**.

| # | Steps | Expected | Status |
|---|---|---|---|
| V1 | More (top right) → Settings → Privacy & data → **App version** | Shows `b55304f` or newer. If older, tap **Check for updates**, then **Reload** | 2026-12-05: PASS (b55304f) |
| V2 | Tap each of the 5 tabs at the bottom | Every tab shows its icon with its **whole** name under it; the current tab sits in a light pill. The pill glides to the tapped tab and changes size in one smooth movement, with no bounce | 2026-12-05 at b55304f: FAIL (owner wanted the full name in the pill). Phase 18b: RE-TEST |
| V3 | Press on the bar at Home and slide your finger to Budget; let go | The pill follows your finger smoothly; letting go opens Budget and the pill settles on it without a jump or bounce | 2026-12-05 at b55304f: FAIL ("sloppy"). Phase 18b: RE-TEST |
| V4 | Transactions: scroll down, then up a little | Scrolling down slides the tab bar away and the **+** drops lower but stays visible, both moving together smoothly; scrolling up brings the bar back | 2026-12-05 at b55304f: FAIL ("not smooth"). Phase 18b: RE-TEST |
| V5 | Scroll to the very bottom of Transactions and of Home | The last row is fully visible above the bar and **+**; the bar sits above the home indicator, not on it | NOT RUN |
| V6 | Scroll slowly so colourful rows (category circles) pass under the bar | Content shows through the bar as frosted glass; tab icons and the current name stay easy to read. (No bending of the background at the edge: that effect is Chrome-only, expected) | NOT RUN |
| V7 | Home: the blue Safe to Spend card. Tap **Why?**, close; tap **Can I afford this?**, go back | Blue gradient; all text white and readable; "a day" and "Why?" are translucent chips; both buttons open the right screen | NOT RUN |
| V8 | Switch the iPhone to Dark Mode (Control Centre); repeat V2, V6 and V7 quickly | Same, in dark: the bar is a dark veil, the current name is white with a blue icon | NOT RUN |
| V9 | iPhone Settings → Accessibility → Display & Text Size → **Increase Contrast** on; back to the app; then turn it off | The tab bar becomes a solid surface with a visible border | NOT RUN |

**Native app, iPhone (Expo Go).** On a computer with this repository: `cd apps/mobile && npx expo start`; scan the QR
code with the iPhone camera (Expo Go installed). If Expo Go says the project's SDK is not supported, stop and record
that. On the first screen tap **Sample data**.

| # | Steps | Expected | Status |
|---|---|---|---|
| N1 | Home | The Safe to Spend card is a blue gradient with white text; "a day" and "Why?" are translucent chips; "Can I afford this?" is a white button with deep-blue text | NOT RUN |
| N2 | Tap each tab | A rounded glass bar (on iOS 26, Apple's Liquid Glass). Icons only; the current tab's icon and name sit side by side inside the pill with room on both sides; a light tap is felt. A round blue **+** sits above the bar on the right | NOT RUN |
| N3 | Press on the bar and slide from Home to Budget; let go | The pill follows your finger; letting go opens Budget | NOT RUN |
| N4 | Transactions: scroll down, then up. Then scroll to the very bottom | Down: the bar slides away, **+** drops but stays. Up: the bar returns. At the bottom the last row is fully visible above the bar | NOT RUN |
| N5 | Add a purchase with **+**, save | The Undo message appears above the **+** and the bar, not behind them | NOT RUN |
| N6 | Dark Mode on; repeat N1 and N2. Then More (top right) → Preferences → **Dark style** → OLED | Cards have a thin outline instead of a shadow; text readable; OLED makes the background pure black | NOT RUN |
| N7 | iPhone Settings → Accessibility → Display & Text Size → **Larger Text** at the maximum; reopen Home and the tab bar | Text grows (the tab name is capped at 1.2×); the current tab name still fits inside its pill; no clipped amounts on Home | NOT RUN |
| N8 | VoiceOver on: swipe across the tab bar and the **+** | Each tab reads its name; the current one adds "selected"; **+** reads "Add Transaction" | NOT RUN |

## 2f. Phase 19a: Net worth on iPhone and Android (about 10 minutes; NOT RUN)
Use **sample data** (nothing is saved). Expected figures assume the sample data's own dates; amounts other than these
may differ on another day, but You own − You owe must always equal Net worth.

| # | Steps | Expected | Status |
|---|---|---|---|
| W1 | Web (iPhone Safari): More → **Net worth** | Net worth, a blue line chart, You own, You owe, Cash minus card debt; each row has the amount on the same line as the name and one **Update** button | NOT RUN |
| W2 | **Add asset or debt** → Vehicle, name "Test car", 1000, Add | Net worth rises by exactly $1,000.00; Home's Safe to Spend is unchanged | NOT RUN |
| W3 | Update "Test car" → **Remove** → OK, then **Undo** | It disappears, then comes back with the same net worth | NOT RUN |
| N1 | Native (Expo Go): More → **Net worth** | Same figures as the web for the same sample data; the chart draws; nothing is cut off at the largest text size | NOT RUN |
| N2 | **Add asset or debt** → Loan, "Test loan", 500, Add | Net worth falls by exactly $500.00 | NOT RUN |
| N3 | Tap "Test loan" → **Paid off** → confirm | It moves to "Sold or paid off (1)"; net worth rises by $500.00; Undo brings it back | NOT RUN |
| N4 | VoiceOver/TalkBack on the chart | Reads "Net worth from … to … today" | NOT RUN |

## 2g. Passkey unlock, web (about 10 minutes; NOT RUN)
Needs the hosted app (passkeys only work on https or localhost) and **your own** data on that browser (sample data can't
be locked). Do it on one phone and one computer.

| # | Steps | Expected | Status |
|---|---|---|---|
| P1 | Settings → Security → **Unlock with passkey** → Set up | The device asks for Face ID / Touch ID / fingerprint / Windows Hello; then "On for this browser since …". If it says the browser can't do this, record browser and version | NOT RUN |
| P2 | Lock (or close and reopen the tab) | Lock screen shows **Unlock with passkey** first; tapping it asks the device and opens Clarity with your data | NOT RUN |
| P3 | Lock, tap the passkey button, cancel the device prompt | "The passkey wasn’t used…"; the passphrase still unlocks | NOT RUN |
| P4 | Settings → **Turn off**, lock | No passkey button; passphrase works. (Optionally delete "Clarity unlock" in the device's passwords) | NOT RUN |
| P5 | iPhone only: with iCloud Keychain on, open the app on a second Apple device | No passkey button there (the protected key stays on the first browser) | NOT RUN |

## 2h. "Your bank should show" on Home (about 3 minutes; NOT RUN)
| # | Steps | Expected | Status |
|---|---|---|---|
| B1 | Open Home on the phone app and the web app | Below the budgets: each bank and cash account with the amount your bank app shows as posted today, then credit cards marked "owed" | NOT RUN |
| B2 | Compare with your real bank app | Each amount matches; if not, record which account and both amounts (a missing or pending transaction is the usual cause) | NOT RUN |
| B3 | Tap **Check** beside the title | Balance by day opens for today | NOT RUN |

## 2i. Household owners (about 5 minutes; NOT RUN)
| # | Steps | Expected | Status |
|---|---|---|---|
| H1 | Settings (web) or More → Household (phone): add two names | Both listed; the same name again is refused | NOT RUN |
| H2 | Mark one account as the first person's (web: edit the account; phone: tap it → Belongs to…) | The account row ends with that name | NOT RUN |
| H3 | Net worth → tap each name, then Shared | The amounts for each name plus Shared add up to Everyone | NOT RUN |
| H4 | Remove a person, then Undo | Their things become Shared; Undo brings the person and their things back | NOT RUN |
| H5 | Check Home | Safe to Spend is the same as before any owners were set | NOT RUN |

## 2j. Bar style (about 5 minutes; NOT RUN)
| # | Steps | Expected | Status |
|---|---|---|---|
| L1 | Settings → Bar style → Liquid (Clear is the default since Phase 25b) | Liquid: a round menu button top left, Ask and Capture in one glass pill top right, the tabs in a floating glass capsule; the page shows through, blurred | NOT RUN |
| L2 | Native app on iOS 26 (development build) | The bars are Apple's own Liquid Glass (they bend what is behind them at the edges) | NOT RUN |
| L3 | Scroll over the blue Safe to Spend card and over photos or dark content | Tab names stay easy to read | NOT RUN |
| L4 | Settings → Preferences → Bar style → Classic | Solid bars: the screen's title at the top left; the tabs across the bottom edge; nothing see-through | NOT RUN |
| L5 | Switch back to Liquid; turn on Reduce Transparency (iOS Settings → Accessibility) | Liquid returns; with Reduce Transparency the bars are solid | NOT RUN |
| L6 | Bar style → Clear (Phase 19f); scroll so text and the blue card pass under the bars | The bars are almost fully see-through (the page clearly visible, only slightly softened); on iOS 26 Apple's clear glass; names still readable over busy content | NOT RUN |
| L7 | Clear in dark mode | Slightly darkened see-through bars, white names | NOT RUN |
| L8 | Bar style → Clear, then drag a finger slowly along the tab bar and let go over Budget (Phase 19i) | While dragging the pill follows the finger smoothly, grows slightly, keeps its normal (not glossy) look; letting go opens Budget | NOT RUN |
| L9 | Phase 19h: Settings → Preferences (Theme, Bar style) and Reports → Period, in Clear then Liquid; delete a transaction to see the Undo toast | The option pills look like the tab bar (same glass) and the chosen option sits on the same pill as the current tab; the toast is the same glass | NOT RUN |

## 2k. Language (about 5 minutes; NOT RUN)
1. With the phone set to Spanish, open Clarity: tabs read Inicio, Movimientos, Planificación, Ajustes; Home shows "Disponible para gastar".
2. Ajustes → Preferencias → Idioma → English: the app redraws in English, stays unlocked, and returns to Preferences.
3. Choose Sistema, then change the phone language to English and come back to the app: it follows the phone.
4. Close and reopen the app: the chosen language is kept. Note any text cut off or overlapping (Spanish is longer).
5. (Phase 20b) In Español, open every tab and Más → each screen (Movimientos, Presupuesto, Planificación, Reportes, Análisis, Patrimonio neto, Importar, Ajustes and its pages, ¿Me alcanza para esto?, Simulación, Saldo por día) and the lock screen: no English words except Clarity, Clarity Capture, Face ID/Touch ID and file formats. Note any Spanglish with the screen name.
6. Clarity Capture in Español: type "Ayer gasté $45 en Walmart en supermercado" → one draft, $45, Walmart, Supermercado, yesterday's date; "Hoy recibí mi sueldo de $1,850" → income $1,850.
7. Pregúntale a Clarity in Español: tap each suggested question; each gets an answer (none says it can't answer). Type "¿Cuánto gasté en Supermercado el mes pasado?" → a total for last month.
8. Unlock prompt in Español: the biometric prompt reads "Desbloquear Clarity"; with fingerprint the Settings label says "huella digital".

## 2l. References refresh (about 4 minutes; NOT RUN)
1. Budget tab (changed in Phase 23): the headline is "Left to spend" on the plain ground, "$X spent of $Y" and a bar with a Today mark. Check it in light, Dim and OLED; note any text that is hard to read.
2. Budget rows read "$X of $Y" with the amount left on the right; the budget amount is still editable with one tap.
3. Reports tab: tap different months in "Income and spending": the tapped month lights up, a dashed line with its spending amount moves to its height, and the three rings (Income, Spending, Net) under it change.
4. Where it went (Budget): the ring has rounded segment ends with small gaps; no segment overlaps another.
5. Native (Phase 21b/c): open Home, Budget and Reports fresh, then scroll down slowly. Each chart starts only when it comes into view (not before: the Reports rings and Where it went should still be undrawn until you reach them), and plays once. The Where it went ring and the Reports rings sweep in; the budget bar grows from the left; This week's columns and the month bars rise one after another; tapping another month glides the dashed line and fades the bars. Note any stutter, flicker or a chart that stays empty.
6. Turn on Reduce Motion (iOS: Accessibility → Motion; Android: Remove animations), reopen the app: every chart appears complete at once, on web and native.

## 2m. To review (about 5 minutes; NOT RUN)
Use a test workspace with a small CSV statement (fictional payees).
1. Import the statement and leave the suggested categories alone. On "Import complete", tap **Review categories**.
2. Each row shows the payee, date, account, amount, category and why it was suggested. Rows with no category come first.
3. Tap a category, pick another, then **Confirm**. The row leaves the list; **Undo** in the message brings it back.
4. Tap **Confirm all**. Rows with no category stay. Tap **Leave uncategorized** on one.
5. When the list is empty, the line on Home and the banner on Transactions are gone.
6. VoiceOver / TalkBack: the category button reads the payee, category and reason, and says it is expanded or collapsed.
7. Switch to Español and repeat steps 2 and 3: no English words except your payees.

## 2n. Timeline design (about 8 minutes; NOT RUN)
1. Home (Phase 24: the card is white on a blue top): the figure, "$X a day", and a line from Today to the last day. The ring sits at the lowest point and its label can be read; no two labels touch. Check light, Dim and OLED, in English and Español.
2. Next up shows three items with what each leaves. Tap a row: Mark paid or Record opens for that item. Tap "N more this month": the rest appear.
3. Your bank should show: compare each amount with your bank's app. Open **Balance details**: recorded, month-end and lowest balances are there.
4. The top bar keeps the screen's title, Ask, More and Add on every tab, clear of the notch or Dynamic Island. Add is easy to reach with one hand; note it if not.
5. Settings → Bar style: Classic first. A phone that already used Clear or Liquid still has it after the update.
6. Set the largest text size in the phone's settings: the figure, the line's labels and the rows are not cut off.
7. VoiceOver / TalkBack on Home: the line is read as one sentence (today, paydays, lowest point); each Next up row says its name, date, amount and what it leaves.

## 2o. Soft cards look (about 6 minutes; NOT RUN)
1. Home in light, Dim and OLED: the top is blue and fades out behind the white (dark: dark) Safe to Spend card. The clock and battery at the top of the phone are white and readable. Scroll down: the bar with the date stays blue.
2. Go to Transactions, Budget, Planning and Reports: no blue top; the clock and battery are readable again (dark in light mode).
3. Home budgets: a ring for each budget with the amount left and the name. Nothing is cut off, in English and Español, also with the largest text size.
4. Transactions: each row has a coloured icon, the name, the date and category, and the amount. VoiceOver / TalkBack also says the account.
5. Scroll each tab quickly: no stutter from the card shadows (note the phone model if there is any).

## 2p. Planning, shorter (about 4 minutes; NOT RUN)
1. Planning shows the next three days on your schedule, then "N more days through …". Tap it: the rest appear; "Show fewer" closes them. The page does not jump.
2. Next paydays: three, then "N more paydays".
3. Income, Bills & subscriptions, Transfers & savings: one line each with a count and a monthly total. Open Bills, edit one, save: the list is still open.
4. What leads to the lowest point: closed; it opens on a tap. If your forecast goes below zero it is already open.
5. If you never chose a Bar style, the bars are Clear glass. Scroll Home and Transactions: the tab names stay readable over any content.
6. VoiceOver / TalkBack: each fold says its name, "collapsed" or "expanded", and keeps its place after a double tap.

## 3. Desktop web only
| # | Step | Expected |
|---|---|---|
| D1 | Keyboard only: `N` add, `/` search, `↑↓` rows, `E` edit, `Delete`, `?` help, `Esc` | All work; focus is always visible |
| D2 | Window widths 1280, 1440, 1920 and a narrow window | Layout adapts, with no overlap |
| D3 | Safari: Privacy Center → storage persistence | Note the status; install with File → Add to Dock |
| D4 | Edge / Chrome: Privacy Center → Install Clarity | Installs as an app |

## Results
| Platform / version | Device | Self-test (Argon2 ms) | Section 1 | Section 2/3 | Tester / date | Notes |
|---|---|---|---|---|---|---|
| iOS (Safari) | iPhone 18 Pro Max | | | | owner, 2026-11-13 | Web app loads after allow-listing the site in AdGuard (content blocker blocked scripts). Native app not yet tested |
| Android | | | | | | |
| Safari macOS | | | | | | |
| Chrome | ✅ automated (Playwright, Chromium 1243) | ✅ | ✅ (automated equivalents) | D1 partial (automated) | dev container, 2026-11-13 | |
| Edge | | | | | | |

## Phase 27: Daybreak and the six colours (NOT RUN on a device)

This replaces every earlier step that expects a blue top, a blue or white Safe to Spend card, or the straight timeline.

1. Home: the sky moves slowly behind the page; Safe to Spend stands on it. The clock and battery are readable in light and dark.
2. Swipe left and right over the sun: it follows the finger, the date and balance change, and the page does not scroll sideways.
   Swipe up starting on the sun: the page scrolls. Tap a dot: the sun goes to that day. Leave a day chosen and come back.
3. Budget: each tile fills to the share spent. Tap one, change the amount, Save: the liquid moves to its new height.
4. Preferences → Color: choose each of the six in light, Dim and OLED; check Home, Budget, Transactions, Planning, Reports.
   Close and reopen the app: the colour is kept. Restore a backup made before this version: Daybreak.
5. Reduce Motion on: nothing drifts, sways or nudges. Reduce Transparency on (iPhone): panels are solid and there is no sky.
6. VoiceOver or TalkBack: the sun is "Projected balance by day", adjustable; swiping up or down moves one day and reads its balance.
7. Largest text size, and Spanish: no amount is cut on Home or Budget.
8. An older phone: scrolling and swiping the sun stay smooth; note the model if not.

## Phase 28: Insights (NOT RUN on a device)

1. More › Insights with sample data: each empty section is one line; "How this is compared" opens and closes.
2. With findings: each shows one sentence; "More" opens the figures and payments and becomes "Less".
3. With VoiceOver or TalkBack: "More about [name]" is read, with expanded or collapsed. Dismiss, then Undo.

## Phase 29: charts and the starter page (NOT RUN on a device)

| # | Do | Expect |
|---|---|---|
| 29a | Open the app with no data, light and dark | Blue sky, headline, one blue button; Get started, Explore sample data and Restore a backup all visible without scrolling |
| 29b | Tap the "Encrypted on this phone" line; swipe the preview's sun | Four short facts open; the balance follows the sun; up and down still scrolls |
| 29c | Reports, first chart, at the usual and the largest text size | Two bars per started week, amounts beside them, nothing cut; VoiceOver reads a week as one sentence |
| 29d | Budget, Where it went: Planned, Spent, Left; open "more categories" | A category keeps its colour; amounts line up; the ring sweeps in once |
| 29e | Reduce Motion on, repeat 29c and 29d | Both charts are drawn at once |

## Phases 11B and 11C
Their steps are now in "Release check: start here" near the top.
