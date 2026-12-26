import { tr } from '@clarity/shared';
import { Alert, Share } from 'react-native';

/** Phase 65: hands the recovery key to the phone's share sheet. When the sheet can't open, it says so, and what to do instead. */
export async function shareKey(recoveryKey: string) {
  try {
    await Share.share({ message: tr(`Clarity recovery key: ${recoveryKey}`, `Clave de recuperación de Clarity: ${recoveryKey}`) });
  } catch {
    Alert.alert(tr('The key was not saved', 'La clave no se guardó'), tr('Your phone could not open the share sheet. Copy the key yourself: press and hold it, then choose Copy. You can also write it down.', 'Tu teléfono no pudo abrir el menú para compartir. Cópiala tú: mantenla presionada y elige Copiar. También puedes escribirla en papel.'));
  }
}
