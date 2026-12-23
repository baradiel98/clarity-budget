# Dependencies and why each exists

Policy: as few as possible, no analytics/telemetry SDKs, nothing that sends data off the device. Run `npm audit --omit=dev` before releases.

## Shared packages (`packages/*`)
| Package | Used by | Why |
|---|---|---|
| `@noble/ciphers`, `@noble/hashes` | security (mobile provider, tests) | Audited pure-JS AES-GCM, Argon2id, HKDF. React Native has no WebCrypto |
| `hash-wasm` (optional peer) | security (web provider) | Argon2id in WASM for browsers. WebCrypto has no Argon2 |

## Web (`apps/web`)
| Package | Why |
|---|---|
| react, react-dom | UI |
| dexie | IndexedDB with atomic transactions |
| lucide-react | Icons (explicit imports; no emoji icons) |
| @fontsource-variable/inter | Self-hosted font (no Google Fonts requests) |
| vite, @vitejs/plugin-react, vite-plugin-pwa (dev) | Build, offline service worker |
| @playwright/test (dev) | End-to-end tests |

| @animate-ui/react, motion, radix-ui | Phase 16 (owner: "I want you to use Animate UI", core slice): Highlight (Budget tabs, segmented controls), Zoom/Slide (dialog, drawer entrance), Collapsible (Home folds, "About this forecast"), SlidingNumber (Safe to Spend only). `radix-ui` is Animate UI's peer for Collapsible. Radix **Dialog is not used**: its scroll lock injects a `<style>` tag, which the CSP (`style-src 'self'`) blocks; motion writes styles through the CSSOM, which the CSP allows. `@base-ui/react` was not installed (install was refused). |

| — | Phase 17 ("Statement" redesign): **no new dependencies**. Uses the already-approved `motion` (`useReducedMotion`, screen fade) and `@animate-ui/react` Highlight (sidebar). Liquid Glass refraction is our own `src/ui/liquidGlass.ts` (MIT port, header kept). `npm audit` still reports 23 findings (1 critical in `node-forge`) that predate this phase; no package or lockfile changed. |

No router, state or chart library: a small history router, `useSyncExternalStore` and an SVG chart are in the app. Animate UI supplies motion primitives only; the look is Clarity's own CSS (`src/styles/boardui.css`).

## Mobile (`apps/mobile`)
Expo SDK 58 modules at the versions Expo pins:
- expo-router;
- expo-sqlite (storage);
- expo-secure-store and expo-local-authentication (biometric unlock);
- expo-crypto (secure random);
- expo-document-picker, expo-file-system and expo-sharing (import / backup files);
- expo-haptics;
- expo-blur and expo-glass-effect (glass chrome);
- expo-screen-capture (Android FLAG_SECURE);
- expo-font with @expo-google-fonts/inter (4 weights);
- @react-native-community/datetimepicker;
- react-native-svg with lucide-react-native.

Dev only: jest-expo, @testing-library/react-native, and react-native-web (browser preview only).

## Audit status (2026-11-13)
- `npm audit --omit=dev` in the workspace reports moderate advisories in **build/test tooling only**:
  - `minimatch` through `@expo/fingerprint` (Expo CLI);
  - the Jest 29 chain (`babel-plugin-istanbul`, `glob`, `deepmerge`), pulled in by jest-expo.

  None of these packages is included in the shipped web bundle or the mobile JS bundle.
- typescript-eslint pulls a flagged `minimatch` (dev only).
- Revisit when Expo/jest-expo publish updates. Do not use `npm audit fix --force`: it would break Expo's pinned versions.

**Vendored code (no package):** `apps/web/src/ui/liquidGlass.ts`: a port of the liquid-glass plugin's refraction
directive, whose field formulas come from liquid-glass-js (dashersw/liquid-glass-js, MIT, © 2025 Armagan Amcalar).
The MIT notice is kept at the top of the file. No network use; runs only in Chromium; adds no npm dependency.

**Landing page (`apps/landing`):** no new packages. It uses the same versions the web app already depends on (react,
react-dom, motion, lucide-react, @fontsource-variable/nunito, vite, @vitejs/plugin-react) plus `@clarity/design-system`.

**Phase 19a (Net worth):** no new packages. The native chart uses `react-native-svg`, already a dependency.

## Phase 20a (Spanish)
No new dependency. Translations are typed TypeScript dictionaries (`packages/shared/src/i18n.ts`, `terms.es.ts`, `apps/landing/src/copy.ts`); the device language comes from `navigator.languages` (web) and `Intl.DateTimeFormat().resolvedOptions().locale` (native), so expo-localization is not needed.

## Phase 20b (Spanish everywhere)
No new dependency. Spanish input for Ask and Capture uses fixed phrase tables in TypeScript; the mobile Spanish scan reuses the web detector's word list (`apps/web/e2e/spanishWords.ts`).

## Phase 21 (references refresh)
No new dependency. Web: CSS only (`refresh.css`) plus lucide icons already installed. Native: `react-native-svg` (already installed) for the gauges and the dashed guide. Phase 21b native motion: React Native's built-in `Animated` only.

## Phase 43 (a budget from a PDF)
`pdfjs-dist` 6 (Mozilla, Apache-2.0), web only, owner-approved. Used for the words and form fields of a PDF, inside `apps/web/src/features/budgetPdf.worker.ts`: no drawing, no network, no scripts from the file. It is its own file (about 1.8 MB before compression), fetched when someone chooses a PDF and never part of the main bundle or the offline cache. Its licence is served at `/licenses/pdfjs-dist.txt`. `@napi-rs/canvas` comes along as its optional dependency for Node; nothing in the site uses it.
