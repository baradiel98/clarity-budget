import { tr } from '@clarity/shared';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { fromBase64, toBase64 } from '@clarity/security';
import { Platform } from 'react-native';

/**
 * Biometric unlock: a copy of the master key lives in the iOS Keychain / Android Keystore,
 * readable only after Face ID / Touch ID / fingerprint ("requireAuthentication").
 * If biometrics change or fail, the item becomes unreadable and the passphrase is used instead.
 */
const KEY = 'clarity.masterkey.v1';
const FLAG = 'clarity.biometric.enabled';
/** Phase 13A: the flag's value while a key that must go could not be removed. */
const REMOVE = 'remove';

export interface BiometricSupport {
  available: boolean;
  label: string;
}

export async function biometricSupport(): Promise<BiometricSupport> {
  try {
    const [hw, enrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const face = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
    const label = Platform.OS === 'ios' ? (face ? 'Face ID' : 'Touch ID') : face ? tr('face unlock', 'reconocimiento facial') : tr('fingerprint', 'huella digital');
    return { available: hw && enrolled && SecureStore.canUseBiometricAuthentication(), label };
  } catch {
    return { available: false, label: tr('biometrics', 'biometría') };
  }
}

export async function isBiometricEnabled(): Promise<boolean> {
  try {
    const flag = await SecureStore.getItemAsync(FLAG);
    if (flag === REMOVE) void disableBiometric({ discard: true }); // Phase 13A: a removal the phone refused is tried again
    return flag === '1';
  } catch {
    // Secure storage unavailable or failing: fall back to passphrase unlock, never block startup.
    return false;
  }
}

export async function enableBiometric(masterKey: Uint8Array): Promise<void> {
  await SecureStore.setItemAsync(KEY, toBase64(masterKey), {
    requireAuthentication: true,
    keychainAccessible: SecureStore.WHEN_PASSCODE_SET_THIS_DEVICE_ONLY,
    authenticationPrompt: tr('Turn on biometric unlock for Clarity', 'Activa el desbloqueo biométrico para Clarity'),
  });
  await SecureStore.setItemAsync(FLAG, '1');
}

export type BiometricResult = { ok: true; masterKey: Uint8Array } | { ok: false; reason: 'cancelled' | 'unavailable' };

export async function readBiometricKey(): Promise<BiometricResult> {
  try {
    const v = await SecureStore.getItemAsync(KEY, { requireAuthentication: true, authenticationPrompt: tr('Unlock Clarity', 'Desbloquear Clarity') });
    if (!v) {
      await disableBiometric({ discard: true });
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true, masterKey: fromBase64(v) };
  } catch (e) {
    const msg = String((e as Error)?.message ?? e).toLowerCase();
    // Invalidated keys (biometrics changed) can never be read again: remove them.
    if (msg.includes('invalidat') || msg.includes('not found') || msg.includes('could not decrypt')) {
      await disableBiometric({ discard: true });
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: false, reason: 'cancelled' };
  }
}

/**
 * Removes the saved key. Phase 13A: false when the phone refused, so the caller can say so (it used to look done). The
 * key is then still there: with `discard` (its data was deleted or replaced) it is marked, never offered for unlocking,
 * and removed at a later start; otherwise the setting stays on.
 */
export async function disableBiometric({ discard = false } = {}): Promise<boolean> {
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    if (discard) await SecureStore.setItemAsync(FLAG, REMOVE).catch(() => undefined);
    return false;
  }
  await SecureStore.deleteItemAsync(FLAG).catch(() => undefined); // only says "on"; without the key it turns itself off
  return true;
}
