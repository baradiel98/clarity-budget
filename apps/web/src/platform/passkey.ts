import { tr } from '@clarity/shared';
/**
 * Passkey unlock for the web app (owner: "a better way to login instead of always use a passphrase").
 *
 * How it works:
 * - Setting it up (while unlocked) creates a passkey for this site with the browser's WebAuthn API and asks the
 *   authenticator (Face ID, Touch ID, Windows Hello, a fingerprint, the device's screen lock, or a security key) for
 *   its "PRF" secret: 32 bytes that the authenticator only releases after verifying the user, for this site only,
 *   and always the same for the same passkey and salt.
 * - That secret, through HKDF, becomes a NON-EXTRACTABLE AES-256-GCM key that encrypts a copy of the vault's master
 *   key. The associated data binds the vault id and the passkey's id. Only the passkey id, the salt and the encrypted
 *   master key are stored (IndexedDB "clarity-passkey", this browser profile only). The secret itself is never stored.
 * - Unlocking asks the authenticator for the secret again, rebuilds the key and decrypts the master key.
 * - Nothing is sent anywhere: there is no server. Records, backups and the passphrase are not changed; the passphrase
 *   and recovery key keep working and remain the way back in.
 *
 * Limits (also in docs/security.md): the passkey and its secret are only as safe as the device's own lock; someone who
 * can pass the device's verification (its PIN included) can open Clarity. Needs a browser with the WebAuthn PRF
 * extension; elsewhere setup reports that it is not available.
 */

const DB = 'clarity-passkey';
const STORE = 'passkey';
const ID = 'passkey';
const VERSION = 1;

interface PasskeyRecord {
  id: typeof ID;
  v: typeof VERSION;
  credentialId: Uint8Array<ArrayBuffer>;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ct: ArrayBuffer; // master key, encrypted with the key derived from the passkey's secret
  vaultId: string;
  createdAt: number;
}

/** What the rest of the app may know (no key material). */
export interface PasskeyInfo {
  vaultId: string;
  createdAt: number;
}

export type PasskeyFailure = 'unsupported' | 'cancelled' | 'none' | 'invalid';

export class PasskeyError extends Error {
  constructor(readonly code: PasskeyFailure) {
    super(PASSKEY_MESSAGES[code]);
    this.name = 'PasskeyError';
  }
}

export const PASSKEY_MESSAGES: Record<PasskeyFailure, string> = {
  get unsupported() { return tr('This browser or device can’t unlock Clarity with a passkey. Your passphrase still works.', 'Este navegador o dispositivo no puede desbloquear Clarity con una llave de acceso. Tu frase de contraseña sigue funcionando.'); },
  get cancelled() { return tr('The passkey wasn’t used. Try again, or use your passphrase.', 'No se usó la llave de acceso. Inténtalo de nuevo o usa tu frase de contraseña.'); },
  get none() { return tr('Passkey unlock isn’t set up on this browser. Use your passphrase.', 'El desbloqueo con llave de acceso no está configurado en este navegador. Usa tu frase de contraseña.'); },
  get invalid() { return tr('This passkey no longer opens Clarity on this browser, so it was turned off. Use your passphrase, then set it up again in Settings.', 'Esta llave de acceso ya no abre Clarity en este navegador, así que se desactivó. Usa tu frase de contraseña y vuelve a configurarla en Ajustes.'); },
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

async function read(): Promise<PasskeyRecord | null> {
  try {
    const r = (await tx<PasskeyRecord>('readonly', (s) => s.get(ID))) ?? null;
    return r && r.v === VERSION ? r : null;
  } catch {
    return null;
  }
}

const enc = new TextEncoder();
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const aad = (vaultId: string, credentialId: Uint8Array) => enc.encode(`clarity-passkey-v${VERSION}|${vaultId}|${b64(credentialId)}`);
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** The passkey's PRF secret → a non-extractable AES-GCM key. Exported for tests. */
export async function wrapKeyFromSecret(secret: BufferSource, vaultId: string): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode(`clarity-passkey-v${VERSION}`), info: enc.encode(`vault:${vaultId}`) },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Whether this browser says it can do passkey unlock. 'unknown': it can't tell before trying. */
export async function passkeySupport(): Promise<'yes' | 'no' | 'unknown'> {
  if (typeof window === 'undefined' || !window.isSecureContext || !window.PublicKeyCredential || !navigator.credentials) return 'no';
  const pkc = window.PublicKeyCredential as typeof PublicKeyCredential & { getClientCapabilities?: () => Promise<Record<string, boolean>> };
  if (!pkc.getClientCapabilities) return 'unknown';
  try {
    const caps = await pkc.getClientCapabilities();
    return caps['extension:prf'] === true ? 'yes' : caps['extension:prf'] === false ? 'no' : 'unknown';
  } catch {
    return 'unknown';
  }
}

type PrfResults = { prf?: { enabled?: boolean; results?: { first?: BufferSource } } };

const failureOf = (e: unknown): PasskeyFailure => {
  const name = (e as { name?: string })?.name;
  if (name === 'NotSupportedError' || name === 'SecurityError') return 'unsupported';
  return 'cancelled'; // NotAllowedError (cancelled or timed out), AbortError, InvalidStateError, anything else
};

async function secretFrom(credentialId: Uint8Array<ArrayBuffer>, salt: Uint8Array<ArrayBuffer>): Promise<BufferSource> {
  let cred: Credential | null;
  try {
    cred = await navigator.credentials.get({
      publicKey: {
        challenge: random(32), // no server: the secret below, not a signature, is what opens the vault
        allowCredentials: [{ type: 'public-key', id: credentialId }],
        userVerification: 'required',
        timeout: 120_000,
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    });
  } catch (e) {
    throw new PasskeyError(failureOf(e));
  }
  const first = ((cred as PublicKeyCredential | null)?.getClientExtensionResults() as PrfResults | undefined)?.prf?.results?.first;
  if (!first) throw new PasskeyError('unsupported');
  return first;
}

/** Create a passkey for this browser and use it to protect a copy of the master key. Replaces any earlier one. */
export async function setUpPasskey(masterKey: Uint8Array, vaultId: string, now = Date.now()): Promise<PasskeyInfo> {
  if ((await passkeySupport()) === 'no') throw new PasskeyError('unsupported');
  const salt = random(32);
  let cred: PublicKeyCredential;
  try {
    const c = await navigator.credentials.create({
      publicKey: {
        rp: { name: 'Clarity' }, // this site only
        user: { id: random(16), name: 'Clarity unlock', displayName: 'Clarity unlock' }, // nothing personal
        challenge: random(32),
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { userVerification: 'required', residentKey: 'preferred' },
        timeout: 120_000,
        extensions: { prf: { eval: { first: salt } } } as AuthenticationExtensionsClientInputs,
      },
    });
    if (!c) throw new PasskeyError('cancelled');
    cred = c as PublicKeyCredential;
  } catch (e) {
    throw e instanceof PasskeyError ? e : new PasskeyError(failureOf(e));
  }
  const created = cred.getClientExtensionResults() as PrfResults;
  if (created.prf?.enabled === false) throw new PasskeyError('unsupported');
  const credentialId = new Uint8Array(cred.rawId);
  // Some authenticators give the secret when the passkey is made; others only when it is used (a second prompt).
  const secret = created.prf?.results?.first ?? (await secretFrom(credentialId, salt));
  const key = await wrapKeyFromSecret(secret, vaultId);
  const iv = random(12);
  const plain = new Uint8Array(masterKey); // own copy, zeroed below
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(vaultId, credentialId) }, key, plain);
  plain.fill(0);
  const rec: PasskeyRecord = { id: ID, v: VERSION, credentialId, salt, iv, ct, vaultId, createdAt: now };
  await tx('readwrite', (s) => s.put(rec));
  return { vaultId, createdAt: now };
}

/** Ask the passkey for its secret and return the master key. A record for another vault, or one that no longer decrypts, is removed. */
export async function unlockWithPasskey(vaultId: string): Promise<Uint8Array> {
  const r = await read();
  if (!r) throw new PasskeyError('none');
  if (r.vaultId !== vaultId) {
    await forgetPasskey();
    throw new PasskeyError('none');
  }
  const secret = await secretFrom(r.credentialId, r.salt);
  try {
    const key = await wrapKeyFromSecret(secret, r.vaultId);
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: r.iv, additionalData: aad(r.vaultId, r.credentialId) }, key, r.ct));
  } catch {
    await forgetPasskey();
    throw new PasskeyError('invalid');
  }
}

/** Passkey unlock for `vaultId` on this browser, if set up. */
export async function passkeyInfo(vaultId: string): Promise<PasskeyInfo | null> {
  const r = await read();
  if (r && r.vaultId !== vaultId) await forgetPasskey(); // Phase 13A: left from replaced data (its removal had failed)
  return r && r.vaultId === vaultId ? { vaultId: r.vaultId, createdAt: r.createdAt } : null;
}

/** Turn passkey unlock off on this browser (the passkey itself stays in the device's password manager). */
export async function forgetPasskey(): Promise<boolean> {
  try {
    await tx('readwrite', (s) => s.delete(ID));
    return true;
  } catch {
    return false; // Phase 13A: the caller says so
  }
}
