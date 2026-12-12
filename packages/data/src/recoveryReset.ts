import { tr } from '@clarity/shared';
import { WrongSecretError } from '@clarity/security';
import { PassphrasePolicyError, RecoveryResetNotAllowedError } from './store';

/**
 * Phase 8B: wording shared by the web and mobile "Set a new passphrase" flow (after unlocking with the recovery key).
 * The rules live in `WorkspaceStore.resetPassphraseWithRecoveryKey`; this is presentation only.
 */
export const RECOVERY_RESET_UI = {
  get rowTitle() { return tr('Forgot your passphrase?', '¿Olvidaste tu frase de contraseña?'); },
  get rowHint() { return tr('You unlocked with your recovery key, so you can set a new passphrase without the old one.', 'Desbloqueaste con tu clave de recuperación, así que puedes crear una frase de contraseña nueva sin la anterior.'); },
  get action() { return tr('Set new passphrase', 'Crear frase de contraseña nueva'); },
  get title() { return tr('Set a new passphrase', 'Crea una frase de contraseña nueva'); },
  get intro() { return tr('You unlocked Clarity with your recovery key. Enter it again to confirm it’s you, then choose a new passphrase. You don’t need the old one.', 'Desbloqueaste Clarity con tu clave de recuperación. Ingrésala de nuevo para confirmar que eres tú y luego elige una frase de contraseña nueva. No necesitas la anterior.'); },
  get note() { return tr('Your data isn’t re-encrypted and your recovery key keeps working. Backups made before today still open with the old passphrase or your recovery key.', 'Tus datos no se vuelven a cifrar y tu clave de recuperación sigue funcionando. Las copias de seguridad hechas antes de hoy se siguen abriendo con la frase de contraseña anterior o con tu clave de recuperación.'); },
  get keyLabel() { return tr('Recovery key', 'Clave de recuperación'); },
  get keyMissing() { return tr('Enter your recovery key.', 'Ingresa tu clave de recuperación.'); },
  get submit() { return tr('Set new passphrase', 'Crear frase de contraseña nueva'); },
  get success() { return tr('New passphrase set. Use it the next time you unlock. Your recovery key still works.', 'Frase de contraseña nueva creada. Úsala la próxima vez que desbloquees. Tu clave de recuperación sigue funcionando.'); },
  /** On the unlock screen's recovery-key view. */
  get lockHint() { return tr('Forgot your passphrase? Once you’re in, you can set a new one in Settings, under Security.', '¿Olvidaste tu frase de contraseña? Cuando entres, puedes crear una nueva en Ajustes, en Seguridad.'); },
} as const;

/** The message for a failed attempt. Nothing was changed in every case (the store writes the new key slot last, once). */
export function recoveryResetError(e: unknown): { field: 'key' | 'passphrase' | 'form'; message: string } {
  if (e instanceof PassphrasePolicyError) return { field: 'passphrase', message: e.message };
  if (e instanceof WrongSecretError) return { field: 'key', message: tr(`${e.message} Nothing was changed.`, `${e.message} No se cambió nada.`) };
  if (e instanceof RecoveryResetNotAllowedError) return { field: 'form', message: e.message };
  return { field: 'form', message: tr('The new passphrase wasn’t saved. Your old passphrase and your recovery key still work. Try again.', 'La frase de contraseña nueva no se guardó. Tu frase anterior y tu clave de recuperación siguen funcionando. Inténtalo de nuevo.') };
}
