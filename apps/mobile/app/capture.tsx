import { tr } from '@clarity/shared';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { KeyboardAvoidingView, ScrollView, View } from 'react-native';
import { captureTextWith } from '@clarity/ask';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capturedStill, saveCaptured } from '@clarity/data';
import { CaptureView } from '../src/features/Capture';
import { useHandoffOnce } from '../src/state/ask';
import { captureStore } from '../src/state/capture';
import { useUndo } from '../src/state/changes';
import { useData, useRun, useSession, useStore } from '../src/state/session';
import { LinkButton } from '../src/ui/Button';
import { Sky } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { useToast } from '../src/ui/Toast';

/** Clarity Capture: describe what you spent; review; approve. */
export default function CaptureScreen() {
  // Phase 7D: a sentence handed over from Ask goes into the text box as it was written; nothing is read or saved until
  // the user taps Read and approves the drafts.
  const handoff = useHandoffOnce('capture');
  const handedOver = useRef(false);
  useEffect(() => {
    if (!handoff || handedOver.current) return;
    handedOver.current = true;
    captureStore.set((s) => ({ text: captureTextWith(s.text, handoff.text), error: null }));
  }, [handoff]);
  const data = useData();
  const { today } = useSession();
  const { demo, store } = useStore();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1, backgroundColor: c.bg }}>
      <Sky />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
        <LinkButton title={tr('Close', 'Cerrar')} color="textSecondary" onPress={() => router.back()} />
        <T variant="headline" accessibilityRole="header">{tr('Clarity Capture', 'Clarity Capture')}</T>
        <View style={{ width: 52 }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 14 }}>
        <T color="textSecondary">{tr('Tell Clarity what you spent. We’ll organize it for you.', 'Dile a Clarity lo que gastaste. Nosotros lo organizamos.')}</T>
        {demo && <T variant="footnote" color="textTertiary">{tr('Sample data: approving is turned off in demo mode.', 'Datos de ejemplo: aprobar está desactivado en el modo de ejemplo.')}</T>}
        <CaptureView
          data={data}
          today={today}
          disabled={demo}
          onAddManually={() => router.push('/add')}
          approve={async (inputs, batch) => {
            const r = await run((ctx) => { const x = saveCaptured(ctx, inputs); batch.ids = x.ids; return x; }, { undoLabel: tr(`Captured ${inputs.length}`, `Capturados: ${inputs.length}`) }); // Phase 4A.7: returns recorded as returns
            if (!r.ok) return r.errors.map((e) => e.message).join(' ');
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            const undo = undoLast();
            toast({ message: inputs.length === 1 ? tr('Saved 1 transaction', 'Se guardó 1 movimiento') : tr(`Saved ${inputs.length} transactions`, `Se guardaron ${inputs.length} movimientos`), action: { label: tr('Undo', 'Deshacer'), run: () => void undo().then(() => { if (!capturedStill([batch], store.data.transactions)) captureStore.back(batch); }) } });
            return null;
          }}
        />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
