import { WrongSecretError } from '@clarity/security';
import { PassphrasePolicyError, RecoveryResetNotAllowedError } from './store';

/**
 * Phase 8B: wording shared by the web and mobile "Set a new passphrase" flow (after unlocking with the recovery key).
 * The rules live in `WorkspaceStore.resetPassphraseWithRecoveryKey`; this is presentation only.
 */
export const RECOVERY_RESET_UI = {
  rowTitle: 'Forgot your passphrase?',
  rowHint: 'You unlocked with your recovery key, so you can set a new passphrase without the old one.',
  action: 'Set new passphrase',
  title: 'Set a new passphrase',
  intro: 'You unlocked Clarity with your recovery key. Enter it again to confirm it’s you, then choose a new passphrase. You don’t need the old one.',
  note: 'Your data isn’t re-encrypted and your recovery key keeps working. Backups made before today still open with the old passphrase or your recovery key.',
  keyLabel: 'Recovery key',
  keyMissing: 'Enter your recovery key.',
  submit: 'Set new passphrase',
  success: 'New passphrase set. Use it the next time you unlock. Your recovery key still works.',
  /** On the unlock screen's recovery-key view. */
  lockHint: 'Forgot your passphrase? Once you’re in, you can set a new one in Settings, under Security.',
} as const;

/** The message for a failed attempt. Nothing was changed in every case (the store writes the new key slot last, once). */
export function recoveryResetError(e: unknown): { field: 'key' | 'passphrase' | 'form'; message: string } {
  if (e instanceof PassphrasePolicyError) return { field: 'passphrase', message: e.message };
  if (e instanceof WrongSecretError) return { field: 'key', message: `${e.message} Nothing was changed.` };
  if (e instanceof RecoveryResetNotAllowedError) return { field: 'form', message: e.message };
  return { field: 'form', message: 'The new passphrase wasn’t saved. Your old passphrase and your recovery key still work. Try again.' };
}
