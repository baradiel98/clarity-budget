import { tr } from '@clarity/shared';
import { usePreventRemove } from 'expo-router';
import { useState } from 'react';
import { Alert } from 'react-native';

/** Phase 12B: Back, a swipe or a link asks first while this screen holds choices that would be lost (as What if does). */
export function useLeaveGuard(unsaved: boolean): void {
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(unsaved && !leaving, ({ repeat }) => {
    Alert.alert(tr('Leave this screen?', '¿Salir de esta pantalla?'), tr('What you haven’t saved here will be lost.', 'Se perderá lo que no guardaste aquí.'), [
      { text: tr('Stay', 'Quedarme'), style: 'cancel' },
      { text: tr('Leave', 'Salir'), style: 'destructive', onPress: () => { setLeaving(true); repeat(); } },
    ]);
  });
}
