# Security, privacy and recovery design

## Threat model (what this protects against, and what it doesn't)
**Protects:**
- Someone reading the app's storage on a lost or shared device: IndexedDB on web, the SQLite file on mobile, or a copied backup file. Every financial record is AES-256-GCM ciphertext.
- Offline guessing of the passphrase. It is memory-hard (Argon2id), and short PINs are rejected.
- Tampering, or moving rows between records or vaults. GCM authentication covers the vault, table, record ID and key version.
- Our own servers. There are none: no account, no sync, no analytics, no network calls with financial data.

**Does not protect against:**
- Malware or a malicious browser extension running while the app is unlocked. Decrypted data is in memory then.
- Someone who knows the passphrase or holds the recovery key.
- Loss of both the passphrase and the recovery key. The data is then unrecoverable by design.

## Keys
```
master key (MK) — 32 random bytes, generated once per workspace
   │  AES-256-GCM, fresh 96-bit IV per write, AAD = vault|table|id|keyVersion
   ▼
every record  {table, id, keyVersion, iv, ct, updatedAt, deviceId, deleted}

passphrase ──Argon2id(m=19 MiB, t=2, p=1, 16-byte salt)──► KEK₁ ──AES-GCM wrap──► slot "passphrase"
recovery key (160-bit) ──HKDF-SHA256(salt, "clarity/recovery-kek/v1")──► KEK₂ ──wrap──► slot "recovery"
```
- Changing the passphrase only re-wraps the MK. Records are not re-encrypted. Tested.
- Regenerating the recovery key replaces its slot. The old key stops working. Tested.
- Each slot stores its KDF id and parameters, so stronger parameters can be adopted later without breaking old data or backups.
- Passphrases are Unicode-normalized (NFKC), so the same text typed on different keyboards derives the same key.
- `keyVersion` on every record is reserved for future master-key rotation.

### New passphrase after a recovery-key unlock (Phase 8B)
Someone who forgot the passphrase unlocks with the recovery key, then sets a new passphrase in Settings › Security ("Forgot your passphrase?"), without the old one:
- **Only in a recovery-key session.** `WorkspaceStore` records how it was unlocked, set only by its own constructors from the secret it verified: `unlock({ recoveryKey })` or `restoreBackup(…, { recoveryKey })` → recovery session. Passphrase, remembered-device and biometric (master key) unlocks and newly created workspaces are not. A lock ends it; a reload or restart starts locked. Once a new passphrase is set, the session counts as a passphrase session.
- **The recovery key is entered again** and checked exactly as unlocking checks it (`unlockWithRecoveryKey`: HKDF → unwrap the recovery slot), against the key slots as stored now; the unwrapped key must equal the master key this session holds. The new passphrase must pass `checkPassphrase`.
- **Re-wrap only.** `changePassphrase` wraps the same master key in a new passphrase slot (Argon2id, new salt and IV); the recovery slot, every record, remembered-device and biometric copies of the master key are unchanged. No format change.
- **Atomic.** The only write is the vault record (one row). Since Phase 9I it is a compare-and-write in ONE storage transaction (IndexedDB read-write transaction / SQLite exclusive transaction): it is written only if the stored record is still exactly the one this reset read (the key slots as stored now) and the workspace generation is unchanged; otherwise nothing is written and the session is told the data changed in another tab. Before the write, the old passphrase works; after it, only the new one. If it fails, nothing changed (tested with a failing adapter) and the session can retry. (Before Phase 9I this was a plain IndexedDB put / SQLite `INSERT OR REPLACE`.)
- **Backups made earlier** still restore with the old passphrase or the recovery key (they carry their own key slots); later backups use the new passphrase.
- The recovery key and the new passphrase live only in the form's state (cleared on success, on a wrong key and on cancel); never stored, logged, put in a URL or a backup.

### Saved Safe to Spend figures (Phase 8E)
A daily Safe to Spend figure with its inputs (table `stsSnapshots`) is stored like every other record: encrypted under the workspace master key, included in backups and restored with them, removed by a wipe. It holds ids, dates and integer cents only (no payee, description or account name). Added without a schema-version or backup-format change: an older app skips the table on load and keeps its rows, as with `insightStates`. Nothing is sent anywhere.

Phase 22 ("To review") adds one word (`memory`, `rule` or `none`) to an imported transaction's own record while its category waits for the user. It is encrypted, backed up and wiped with that record, and it holds nothing about the payee.

## KDF choice and benchmark
WebCrypto has no Argon2, and React Native has no WebCrypto. Implementations:
- **Web:** `hash-wasm` (WASM).
- **Mobile:** `@noble/hashes` (audited, pure JS).

Both reproduce the same known-answer vectors (`packages/security/src/vectors.ts`), and `security.test.ts` checks them against each other.

Measured in this development container (Node 22 / V8, server CPU, `node scripts/kdf-benchmark.mjs`):

| KDF | noble (pure JS) | hash-wasm (WASM) |
|---|---|---|
| Argon2id 19 MiB, t=2 (**chosen**) | ~250 ms | ~70 ms |
| Argon2id 64 MiB, t=3 | ~990 ms | ~260 ms |
| scrypt N=2^17, r=8 | ~545 ms | – |
| PBKDF2-SHA256 600k | ~720 ms | – |

**Rationale:**
- Argon2id is memory-hard, which makes GPU guessing far more expensive than PBKDF2. 19 MiB with t=2 is the OWASP-listed minimum Argon2id configuration.
- 64 MiB would be stronger, but the pure-JS implementation on phones (Hermes has no JIT) is estimated to take many seconds, and every slot must be computable on both platforms so backups can move between them.

**Needs device verification:** the mobile self-test screen shows the measured Argon2id time on the actual phone. If it is unacceptably slow on older devices, the planned fix is a native Argon2 module (development build). That needs no format change, because parameters are stored per slot.

On mobile, everyday unlock uses biometrics, so the KDF runs only:
- at setup;
- at recovery;
- when the user unlocks with the passphrase;
- when restoring a backup.

## Passphrase policy
- At least 10 characters.
- Number-only PINs, common passwords and single repeated characters are rejected.
- A strength meter encourages several words.

## Platform storage
| | Web | iOS / Android |
|---|---|---|
| Records | IndexedDB (Dexie), ciphertext only | expo-sqlite table, ciphertext only |
| Key slots | IndexedDB (wrapped keys) | SQLite (wrapped keys) |
| Biometric unlock | not in Phase 1 (WebAuthn PRF support is uneven) | MK copy in Keychain/Keystore via `expo-secure-store` with `requireAuthentication`; falls back to the passphrase if biometrics change or fail |
| Auto-lock | after inactivity (default 15 min) and when the tab is hidden for that long | after the Auto-lock time with no touch or typing while the app is open (Phase 9E), and on return from the background after the Auto-lock time or 5 minutes, whichever is shorter; content hidden in the app switcher |
| Persistence | `navigator.storage.persist()` requested; result shown in the Privacy Center | app sandbox |

### Mobile foreground idle lock (Phase 9E, audit M4)
- **Input:** a touch starting or moving anywhere in the app (one capture-phase handler on the root view in `SessionProvider`, which never takes the touch) and text typed into the shared `Input` (covers hardware keyboards). Rendering, data changes, automatic saves, the daily date tick and lifecycle events are not input. Returning to the app is not input either: time away counts as idle.
- **Timeout:** exactly the Auto-lock setting (1–240 minutes; the phone offers 1, 5 or 15). The 5-minute cap applies only to time in the background. There is no "never" option. Off in the sample-data demo, as before (and as on the web).
- **One timer** per unlocked session while the app is active (`src/state/activity.ts`, `session.tsx`); re-timed when the setting changes, stopped on background, lock and unmount. The unlock starts a fresh period: input made before it never counts.
- **Late input:** if the timeout has already passed when input arrives (timers held back while the phone slept), the app locks and the touch is held back instead of reopening the session. The return-to-app check includes foreground idle time and locks in the same update that removes the app-switcher cover.
- **Uses the existing lock:** the session `lock()` (capture drafts and session-only state cleared, lock screen shown), which since Phase 9F is save-safe (below). Unlock methods, encryption and key handling are unchanged.
- **Needs a device:** whether every touch reaches the root capture handler inside native modals, sheets and scroll views; VoiceOver/TalkBack activations (which may not produce touches; a screen-reader user may be locked while navigating without activating); the exact AppState sequence for screen-off and wake on each OS.

### Save-safe locking on mobile (Phase 9F)
Every mobile lock path goes through one session `lock()`, which calls `WorkspaceStore.lockWhenSettled()`:
- **Paths:** the manual Lock button, the foreground idle lock, the return-from-background lock (5-minute cap and Auto-lock rule unchanged), leaving the demo, and Delete data (`store.wipe()`, which waits the same way).
- **Nothing running:** the key is cleared and the lock screen shown at once, in the same update as before.
- **A write or key operation running:** from the moment the lock is requested, no new one can start; calls are refused at once with "Locked" (nothing written), including operations already queued behind the running one. The workspace is covered (the app-switcher cover, which also takes every touch). The key is zeroed and the lock screen shown straight after the running operation settles, whether it saved or failed. Repeated requests share one wait; the key is cleared once.
- **One queue for everything that uses the key across awaits:** record saves, reload, passphrase change, recovery-key reset, create/remove recovery key and backup export all run one at a time in the store's write queue, so none can be cut off by a lock. Before Phase 9F the key operations ran outside the queue, and a lock during them could have re-wrapped a zeroed key.
- **Waiting:** bounded by the storage write itself (it completes or throws); nothing else is awaited. If storage never answered, the workspace would stay covered and the key would not be cleared.
- **Web:** since Phase 9G the web lock paths wait the same way (below).

### Save-safe locking on the web (Phase 9G)
- **Paths:** the Lock button (sidebar and mobile-width nav) and the idle check (every 15 s and on every tab visibility change, so a hidden tab is checked too) go through the one session `lock()`, which calls `lockWhenSettled()`. Leaving the demo uses `lockWhenSettled()`; Delete data and test-mode "Reset test data" use `store.wipe()` (waits too). Settings › Restore while unlocked: after a successful restore the replaced workspace is closed with `lockWhenSettled()` (before, its key was simply left in memory); a failed restore leaves the session open, as before. No web code calls the immediate `store.lock()` any more.
- **While waiting:** the workspace is unmounted (no decrypted data in the page, no buttons, fields, links or shortcuts) and a "Locking Clarity…" status in the loading-screen style is shown; then the lock screen with the usual reason. Nothing running: the lock screen at once, as before. Remembered access is suspended at the moment of the request, as before.
- **Browser limits (not solved, not solvable by waiting):** closing or reloading the tab ends the page immediately; `beforeunload` cannot wait for asynchronous storage, so no lock runs then. That is safe for the key (it exists only in that page's memory and disappears with it) and for the data (each save is one IndexedDB transaction, which the browser either commits or aborts as a whole; a save cut off this way is lost, never half-written). A browser that freezes a hidden tab also freezes its timers; the idle check runs again on the next visibility change.
- **Several tabs:** each tab unlocks its own copy of the key and data; a lock in one tab never waits for, or interrupts, an operation in another, and a manual or idle lock in one tab does not lock the others. Since Phase 9I, key-slot changes, restore and Delete data in one tab do lock the others (below).

### Cross-tab key-slot and workspace integrity (Phase 9I; defects found in the Phase 9H audit)
Before 9I, a tab kept its own copy of the vault record (key slots) and wrote it back on its next key operation, so a stale tab could revert a passphrase change, bring back a removed or replaced recovery key, make a restored workspace unopenable, or recreate a deleted one (and leave records that broke the next new workspace). Now:
- **Workspace identity:** a store proves on every write that storage still holds exactly the workspace it opened: the exact vault record (compared key-order-independently) plus a random **generation** stored beside it (not in the vault record, so never in a backup). A create and every restore (even of the same backup) make a new generation; Delete data removes it. A workspace made before 9I is given one at its first unlock (only if its stored record is unchanged).
- **Atomic checks:** every key-slot write (change passphrase, recovery-key reset, create/replace and remove recovery key) is compare-and-write in ONE storage transaction (IndexedDB read-write transaction; SQLite exclusive transaction; one synchronous step in memory). Every record save checks the identity in the same transaction as the revision check and the write. Two tabs changing key slots at once: exactly one succeeds. Reload checks the identity before and after reading the rows. Delete data is conditional in one transaction too (Phase 9K, below).
- **Recovery-key reset (8B decision kept):** it is based on the key slots as stored now, not the tab's copy, so it still works in a tab that was opened earlier; it needs the current recovery key and is compare-and-write in the same generation, so it can never revive a revoked secret.
- **Stale tab:** a refused write writes nothing and raises a distinct error ("Clarity was changed in another tab or window, so nothing was saved here. Unlock again to continue."). The store then locks itself save-safely (Phase 9F/9G: a running operation settles first; nothing new starts). The web session shows the lock screen ("Clarity was changed in another tab or window … Unlock again to continue."), or the welcome screen with "Clarity was deleted or replaced in another tab or window, so this tab was closed." when no workspace is left.
- **Deleted database:** since Phase 9K the web app no longer deletes the IndexedDB database (below). If something else deletes or upgrades it while a tab is open, Dexie would reopen it on the next call; the web adapter refuses every later call instead, and the next session uses a new adapter.
- **Early warning (web, best effort):** after a key-slot change, restore or Delete data, the tab sends `{vaultId, generation, key-slot fingerprint}` (no keys, secrets or data; the fingerprint is a non-secret hash of the old vault record) on a BroadcastChannel named after the database. A tab locks only if the message names the workspace, generation and (for key slots) exact slots it holds; demo tabs and the separate test database never match. Tabs also re-check storage when shown, focused, resumed or restored from the back/forward cache. Messages are not relied on: a lost message is caught by the storage checks or the next re-check.
- **Restore message (Phase 9M note):** a restore's "replaced" message names the workspace stored when the restore started; a tab that restored something else in the meantime is caught by its next recheck or write, not by the message. A tab's own restore can no longer be left behind a "Locking Clarity…" cover by a lock of the store it replaces (Phase 9M).
- **Showing another tab's save (Phase 11B):** after a save the tab sends the same reference with kind `saved` (still no keys, secrets or data). Another tab on the same workspace then checks storage and loads the newer data, but never under an open form: that form's save must still be judged against the data it was filled from, so the old revision is kept and the save is refused as before. The write checks are unchanged.
- **Overlapping changes (Phase 12B, both apps):** the revision check in storage compares against the revision the store holds at the moment of writing. A change worked out earlier, from older data, could therefore pass it after the store had loaded or saved something newer. A change is now worked out when its turn to save comes; if newer data was loaded from storage after the person acted, it is refused with the usual message and nothing is written. Undo is checked the same way and puts back only the fields its own change set.
- **Not changed:** manual and idle locks still apply to one tab only (a separate product decision). A frozen tab keeps showing its last data until it is shown again or its idle lock runs. Mobile runs one app process, so this does not arise there; its adapter has the same guards.

### Insight state (Phase 6F)
Dismissed and reviewed insights are rows of the logical table `insightStates`, encrypted like every other row. The row id is random (`ins_` + 16 base-36 characters); the finding's key (which can contain a payee name), its fingerprint and the transactions it rests on are only inside the ciphertext, never in the storage index or the backup file's plain JSON. Added without a schema version change: an older app skips the table and keeps its rows (verified by tests). The financial engine never reads it.

### Ask Clarity (Phase 7A)
`packages/ask` runs entirely on the device:
- **No network, model or storage:** it makes no network request, loads no model, keeps no history and writes nothing. The questions are not logged (the package contains no logging, enforced by a test).
- **Names stay local:** names, dates and amounts in a question are matched only against the user's records already in memory.
- **Read-only:** it may not import the store, adapters or data-changing commands (enforced by `packages/ask/test/boundary.test.ts`).
- **What-if:** What-if answers use the existing in-memory `simulate`.
- **Actions:** suggested actions only open or pre-fill existing screens.

Web screen (Phase 7B): the question history is React state only, cleared by lock, demo exit, restore and reload; it never reaches browser storage, the URL or a log. The UI reads the workspace revision through a read-only getter (`currentRevision`) exposed as a string, never the store. Browser tests check that asking makes no network request and leaves local/session storage and the IndexedDB database list unchanged.

Handoffs (Phase 7D): at most one pending handoff, held in the Ask provider (scoped to the open workspace, dropped on lock, workspace change, revision or day change, and after one use). It is checked against the current workspace before opening; it never goes into a URL or route parameter, storage, a backup or a log, and opening one never saves anything.

Mobile screen (Phase 7C): the same rules. History is React state in `AskSession`, inside the unlocked app and keyed to the open store. It is cleared by lock, demo exit, restore and app restart, and never written to AsyncStorage, SecureStore, SQLite, files, backups or logs. Component tests check that neither SecureStore nor `fetch` is called and scan the screen's code for storage, network and logging APIs.

The interpreter interface is shaped like Capture's (`runsOn`), with `parseQuery` validating its output as untrusted. Only the on-device interpreter exists. An external model would need an owner decision, consent, a server, a CSP change and new privacy wording.

## Passkey unlock (web)
**What it does.** Settings → Security → "Unlock with passkey" → Set up (while unlocked). The lock screen then offers **Unlock with passkey** (Face ID, Touch ID, Windows Hello, a fingerprint, the device's screen lock or a security key) above the passphrase. Every unlock asks the authenticator; nothing opens by itself.

**How it works** (`apps/web/src/platform/passkey.ts`):
1. `navigator.credentials.create` makes a passkey for this site (user verification required; user name "Clarity unlock", nothing personal) and requests the WebAuthn **PRF** extension with a random 32-byte salt.
2. The PRF output (32 bytes, released by the authenticator only after verifying the user, only for this site, always the same for the same passkey and salt) goes through HKDF-SHA-256 (salt `clarity-passkey-v1`, info `vault:<vaultId>`) into a **non-extractable** AES-256-GCM key.
3. That key encrypts a copy of the master key; associated data binds the vault id and the passkey id. Stored in IndexedDB `clarity-passkey`: passkey id, salt, IV, ciphertext, vault id, created date. The PRF output and the derived key are never stored.
4. Unlock: `navigator.credentials.get` with the same salt → same PRF output → decrypt → `WorkspaceStore.unlock({ masterKey })`.

There is no server, so there is no challenge to verify: the security rests on the PRF secret, not on a signature.

**State rules.**
| Event | Result |
|---|---|
| Authenticator without PRF (or browser without it) | Setup says it isn't available; nothing stored |
| Check declined, cancelled or timed out | Error shown; passphrase still works |
| Passkey deleted from the device | Unlock fails; passphrase still works |
| Stored record no longer decrypts | Record deleted, user told to set it up again |
| Passphrase changed | Still works (the master key is unchanged) |
| Turn off, Delete all data, restore a backup | Record deleted (the passkey itself stays in the device's password manager; the user can delete it there) |
| Lock or idle lock | Passkey still offered (each unlock is a fresh verification) |

**Limits.** Anyone who can pass the device's own verification (including its PIN or passcode) can open Clarity on this browser. A synced passkey (iCloud Keychain, Google Password Manager) carries the PRF secret to other devices, but the wrapped key exists only in this browser's storage, so it opens nothing elsewhere. Malicious code running in Clarity's page could ask for the passkey while the user approves a prompt. Not in backups. **Tested** with Chromium's virtual authenticator only; real Face ID / Touch ID / Windows Hello and Safari need device testing.

## Remembered devices (web, "Remember this device")
**What it does.** After a successful unlock with the passphrase or recovery key, the user can choose to remember this browser for 7 or 30 days. Until then, opening or refreshing Clarity in that browser does not ask for the passphrase.

**How it works** (`apps/web/src/platform/deviceTrust.ts`):
1. WebCrypto generates a random AES-256-GCM **device key** with `extractable: false`. Its raw bytes cannot be exported or read by any script, including Clarity's own (verified by a test: `exportKey` is rejected).
2. The device key encrypts a copy of the vault's **master key**. The associated data binds the vault id and the expiry time, so editing the stored expiry makes decryption fail. The plaintext copy is zeroed immediately.
3. The `CryptoKey` object and the encrypted master key are stored in a separate IndexedDB database, `clarity-device`. The browser keeps the key material; the page only holds a handle to it.
4. On the next visit, if the trust exists, has not expired and is not paused, the browser decrypts the master key and the vault opens with it (`WorkspaceStore.unlock({ masterKey })`). Records are not changed, re-encrypted or migrated.

**Where things are stored.**
| Item | Where |
|---|---|
| Passphrase | **Nowhere.** Never stored or logged; it only exists in memory while it is typed and checked |
| Device key | IndexedDB `clarity-device`, as a non-extractable `CryptoKey`, this browser profile only |
| Encrypted master key, IV, vault id, created/expiry dates, paused flag | Same record, not secret except the ciphertext |
| "Locked" flag | `localStorage['clarity-device-locked'] = '1'`, set synchronously by a lock so that closing the tab immediately cannot skip the lock. Not secret |
| Master key (plaintext) | Only in memory while Clarity is unlocked (as before) |

None of this is in backups, and nothing is sent anywhere.

**State rules.**
| Event | Result |
|---|---|
| First unlock on a device | Passphrase or recovery key; optional "Remember this device" (7 or 30 days) |
| Remembered and not expired | Opens directly |
| Trust period over | Record deleted; lock screen says remembered access ended |
| Lock button or automatic lock after inactivity | Locks at once and **pauses** remembered access. The passphrase is needed once, then remembered access continues if "Remember" stays checked |
| Unlock with "Remember" unchecked | Any earlier trust on this browser is deleted |
| Settings → Security → This device → "Forget this device" | Device key and wrapped master key deleted |
| Delete all data, or restore a backup (a different vault) | Trust deleted |
| A broken or mismatched record (other vault, tampered) | Deleted; the passphrase is asked |
| Wrong passphrase | Fails as before; nothing is remembered |

**Limits (stated honestly).**
- During the trust period, **anyone who can use this browser profile can open Clarity without the passphrase.** Only remember devices you don't share, and keep the device itself locked.
- Non-extractable means the key cannot be *copied*, not that it cannot be *used*. Malicious code running in Clarity's page (an XSS bug or a supply-chain compromise) or a malicious browser extension could ask the browser to decrypt the master key while the trust exists. CSP, no third-party scripts and no `eval` reduce this risk; they cannot remove it.
- Malware running as the same OS user, or someone with a copy of the browser profile and that machine's OS-level key protection, may be able to use the stored key. Browser storage is not a hardware security module.
- Expiry is enforced by the app on this device, using the device clock. Turning the clock back extends trust; deleting the record (or the clock moving past expiry) ends it.
- Clearing site data, private windows and some browsers' storage eviction (for example Safari's limits for sites that are not installed) remove the remembered state. The user then simply enters the passphrase.
- The mobile app uses the platform Keychain/Keystore with biometrics instead (see "Platform storage").

## Test mode (development and the separate test site only)
- It exists only when the code is built by the Vite dev server or with `CLARITY_TEST_MODE=1`. In the production build the flag is the constant `false` and the bundler removes the code. A test checks that the production bundle contains none of the test-mode strings and that URL parameters do nothing.
- It uses a separate IndexedDB database (`clarity-test`) filled with fictional sample data, still encrypted, with a published test passphrase. It never opens or touches the real `clarity` database.

## Deletion ("crypto-shredding")
Browsers and phones cannot guarantee that deleted bytes are physically overwritten: storage engines (IndexedDB's files, SQLite's file and journal) can keep old bytes on disk until they are reused or compacted, and deleting a file does not guarantee forensic erasure either. What Clarity guarantees is **logical deletion with cryptographic shredding**:
1. **One conditional transaction (Phase 9K):** only if storage still holds the workspace this tab (or this lock screen) loaded — the same vault id and generation — the key slots are overwritten and removed together with the vault record, generation, revision and every encrypted record. If another tab has restored, deleted or recreated the workspace in the meantime, nothing is changed and the delete is refused (the lock screen says "Nothing was erased …" and shows what is on the device now). A failure part-way changes nothing.
2. Without the key slots the remaining ciphertext, wherever its old bytes may linger, cannot be decrypted by anyone; the passphrase or recovery key alone is no longer enough.
3. **Web:** the emptied IndexedDB database is kept. Deleting the database can't be made conditional, so a workspace another tab restored or created between the delete and a database deletion would be lost (found in Phase 9J). **Mobile:** the database file is then removed (one app process owns it, so nothing can create a workspace in between); if the app stops first, an empty database remains, which reads as "no workspace". The Keychain/Keystore copy used for biometric unlock is removed after a successful delete.
4. **Interrupted deletes of older versions:** they could leave records, a generation and a revision without a vault record, which made the next new workspace fail to open. Creating a workspace now clears such leftovers in the same transaction that confirms no workspace exists (records without key slots can never be decrypted, so nothing recoverable is lost).

Nothing here clears the browser cache or service worker, which hold only the app's code. The UI describes deletion this way.

## Backups
`.claritybackup` is JSON holding the key slots as of export, the encrypted rows and the schema version.
- It restores on any platform with the passphrase current **at backup time**, or with the recovery key.
- Restore decrypts everything before replacing anything, so a damaged backup or wrong passphrase never destroys existing data. Tested.
- Plain CSV export is available behind an explicit "not encrypted" warning. Cells are escaped against spreadsheet formula injection.
- A backup counts only once the person says they have the file (web 11B, phone 11C).
- **Phone: copies given to the share sheet** (encrypted backup and CSV, Phase 11D) stay in the app's private cache for one hour after the sheet closes, because no platform says when the receiving app has finished reading. They are then removed the next time Clarity checks (at start, on return, each minute while open), and at once by Delete all data and by a successful restore (Phase 12B). The CSV copy is not encrypted, so for that hour, or until Clarity is next opened, it is readable to anyone who can read the app's private storage.
- **Phone: other temporary copies (Phase 12B).** On iPhone, expo-sharing makes its own copy of an encrypted backup in `cache/expo-sharing-tmp`, inside Clarity's private storage, and removes it only at the next share or start. A chosen statement or backup is copied to `cache/DocumentPicker` and deleted once read; a crash can leave it. Both are Clarity's, so Delete all data and a restore remove them as well.
- **Delete all data says when it is not complete.** The data and keys go first, in one transaction. If a temporary copy or the emptied database file then can't be removed, the app says so and tries again at each start. Files saved or sent elsewhere are outside Clarity and are not deleted.
- Reminders appear after 14 days or 50 new transactions without a backup.

## Web hardening
- **Content Security Policy** in `index.html`: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'`.
  - `frame-ancestors` cannot be set from a meta tag, so `apps/web/public/_headers` provides it plus HSTS, `X-Content-Type-Options` and `Referrer-Policy` for hosts that read that file (Netlify, Cloudflare Pages). Other hosts need equivalent configuration.
  - **Render (Phase 9O):** Render does not read `_headers`. `render.yaml` now sets the same policy as a response header (`Content-Security-Policy`, the meta policy plus `frame-ancestors 'none'`) and `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` on both sites, next to the existing `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options` and `Cross-Origin-Opener-Policy`. HSTS is left to Render, which already sends `max-age=315360000; includeSubdomains; preload`. These take effect only after the next Render deployment; `e2e/headers-config.spec.ts` checks the configuration and that the app runs under it, not the live site.
- No third-party scripts, fonts, CDNs, analytics or telemetry. Fonts are self-hosted.
- Statement files are read locally with `File.text()`. They are size-limited (10 MB, 20,000 rows) and content-sniffed (binary and other formats rejected). They are never uploaded or stored; only the parsed rows' raw descriptions are kept, encrypted.
- No financial data is written to `console` or logs (lint rule `no-console`).
- The automated network audit (Playwright) records every request during a full session and fails if any request leaves the origin or contains test merchant names or amounts.

## Mobile hardening
- No network calls are made by app code; no analytics SDK; Expo Updates is disabled.
- `expo-screen-capture` prevents screenshots and recording on Android (FLAG_SECURE). An overlay hides content in the iOS app switcher.
- Statement import uses the document picker. Files are read from the app's cache, then the cached copy is deleted.

## Language (Phase 20b)
- Spanish questions (Ask Clarity) and entries (Clarity Capture) are rewritten by fixed phrase tables in `packages/ask` and `packages/capture` on the device; nothing is sent anywhere and no AI service is involved, as for English. The Spanish "done" claim check in Ask's validator rejects answers that say something was saved, with the same strictness as English.
- The language choice (`clarity.language`) is stored unencrypted (localStorage / SecureStore) because it is needed before unlock; it is not financial data. `boot.js` reads it only to pick the boot-screen language.

## Limits stated to users
- Data lives only on the device. No sync. Changes on one device reach another only through a manual encrypted backup and restore.
- Browsers may clear site data (Safari can, for sites that aren't installed and haven't been used for about 7 days). Install the app and keep backups.
- If both the passphrase and the recovery key are lost, no one can recover the data.
