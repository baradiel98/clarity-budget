# Architecture

```
clarity-budget/
  packages/
    shared/         types, money (integer cents), dates (ISO strings), default categories, exact UI terminology
    engine/         balances, recurrence, occurrences, forecast, Safe to Spend, Can I afford, explanations, validation, golden self-test
    import/         statement parsers (CSV now; OFX/QFX/XLSX/PDF slots), mapping/date/sign detection, categorization, duplicates, reconciliation
    security/       crypto provider interface, key slots, record encryption, backup format, vectors; providers: webcrypto (web), noble (mobile)
    data/           workspace store (encrypt → atomic write → memory), commands, undo, migrations, CSV export, demo data
    capture/        Clarity Capture: on-device, rule-based reading of plain-language text → draft transactions, validation, review rules (no AI model, no network)
    insights/       Insights: detection and the Insights screen's views (repeated payments, spending changes, unusual activity), keys and fingerprints for saved dismissals/acknowledgements (Phase 6F, table `insightStates` in data); read-only on financial data, no network
    ask/            Ask Clarity (Phase 7A, core only): fixed question types → deterministic queries over existing engine/insights/simulation results; structured facts with currency, basis and source; response validation; read-only, no network (docs/ask.md)
    design-system/  tokens (colors, type, spacing, radii, motion, glass) → CSS variables for web, objects for mobile
  apps/
    web/            React + Vite desktop app (Dexie storage adapter, WebCrypto provider)
    mobile/         Expo / React Native app (SQLite storage adapter, noble provider, SecureStore + biometrics)
  docs/             calculation rules, security, competitive analysis, device test script
```

## Shared vs platform-specific
| Concern | Shared package | Web | Mobile |
|---|---|---|---|
| Financial math | engine | — | — |
| Statement parsing | import | file input, `File.text()` | document picker, expo-file-system |
| Crypto format | security | `createWebCryptoProvider` | `createNobleProvider(expo-crypto)` |
| Storage | data (`StorageAdapter`) | `DexieAdapter` | `SQLiteAdapter` |
| Unlock | data (`WorkspaceStore`) | passphrase or recovery key; optional "remember this device" (non-extractable WebCrypto key wrapping the master key, 7/30 days) | biometrics (SecureStore) + passphrase |
| Plain-language entry | capture (interpreter, `parseDrafts`, `reviewDraft`, `toTxInput`) | `/capture` page | `capture` modal screen |
| Insights (Phase 6B) | insights (`detectRecurringPayments`, `buildInsightsView`, `createSessionDismissals`) | `/insights` page (sidebar; More on narrow windows); one entry on Home when there are findings (Phase 8F) | `insights` screen (More tab, Phase 8F); one entry on Home when there are findings |
| Low-point explanation (Phase 6C) | insights (`buildLowPointExplanation`, read from `buildDailyLedger`) | panel in Planning's forecast card, follows the ledger scope | panel in Planning's forecast card, follows the ledger scope |
| Spending changes (Phase 6D; Phase 9B: one-pass, identity-cached `spendingViewCached`, shared with Ask) | insights (`buildSpendingView`, `SPENDING_RULES`; amounts are the same integer sums as engine `periodTotals` / `spendingByCategory`, computed in one pass and proved equal to the Phase 6D implementation; only months in which every included account has recorded transactions) | section on the `/insights` page | section on the `insights` screen |
| Unusual activity (Phase 6E; Phase 9C: indexed, proved equal to the Phase 6E implementation) | insights (`buildUnusualView`, `UNUSUAL_RULES`; duplicates via engine `findPossibleDuplicates`; months/accounts via the Phase 6D rules) | section on the `/insights` page | section on the `insights` screen |
| Ask Clarity (Phase 7A core, 7B web, 7C mobile) | ask (`ask`, `answer`, `validateResponse`, `isStale`; figures from engine / insights / `simulate`; shared wording, records, actions and explanations in `present.ts`) | `/ask` page from the Home header action, the sidebar and the More dialog (Phase 8F) (session-only history in `AskProvider`; revision via `useWorkspaceRevision`) | `ask` stack screen from the Home action and the More tab (Phase 8F) (session-only history in `AskSession`, keyed to the store; revision via `useWorkspaceRevision`) |
| Budget and Reports (Phase 8G shared) | data (`buildBudgetView`, `buildReportsView` over engine `budgetSummary` / `monthlySeries` / `spendingByCategory`, base currency only) | `/budget` and `/reports` pages | `budget` and `reports` screens (More tab) |
| Transaction search (Phase 7A) | data (`queryTransactions`; options keep each screen's rules: web also searches the raw bank description) | Transactions page | Transactions tab |
| UI | design-system tokens, terms | React DOM components, sidebar layout | React Native components, tab layout |

## Data flow
1. The app obtains `today` (`localISODate(new Date())`) and the decrypted `WorkspaceData` from `WorkspaceStore`.
2. Screens call `engineInput(data, today)` → `buildDashboard`, `computeSafeToSpend`, `canIAfford`, `balanceOnDate`. Screens never compute money themselves.
3. User actions call pure commands (`addTransaction`, `commitImport`, …) that validate and return `Op[]`.
4. `store.apply(ops)` encrypts each changed row and writes them atomically through the adapter, then updates memory and notifies subscribers. Undo stores inverse ops.
5. **Clarity Capture** turns text into drafts before step 3:
   - `interpretLocal(text, context)` reads the text using only the user's categories, accounts and history, already in memory;
   - `parseDrafts` validates the output as untrusted;
   - `reviewDraft` lists deterministic issues; drafts with blocking issues cannot be approved;
   - approved drafts go through `toTxInput` → `addTransactions` (one atomic change).

   Drafts live only in memory and are cleared on lock. The engine computes every number; the interpreter never does.
6. **Ask Clarity** (Phase 7A, `packages/ask`) reads the same in-memory `WorkspaceData` and calls the same engine, insights and simulation functions as the screens. It never calls a command or the store. Each answer is validated (`validateResponse`) and records the workspace revision it was calculated from (`isStale`).

## Build variants (web)
- **Production** (`npm run build`): what Render serves.
- **Test mode** (`vite` dev server, or `CLARITY_TEST_MODE=1`): opens sample data in a separate `clarity-test` database. The flag is compiled out of production, and a test checks that.

## Package rules
- Packages are pure TypeScript with no DOM or React Native imports (tsconfig `lib: ES2022`; the web provider is type-checked separately with DOM).
- Packages are consumed as TypeScript source by Vite and Metro (no build step).
