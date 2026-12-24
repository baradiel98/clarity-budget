import { tr } from '@clarity/shared';
import { Eye, EyeOff, Fingerprint, ScanFace } from 'lucide-react-native';
import { RECOVERY_RESET_UI } from '@clarity/data';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Animated, KeyboardAvoidingView, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useSession, type Session } from '../state/session';
import { Button } from '../ui/Button';
import { Input } from '../ui/Field';
import { useDrawIn } from '../ui/motion';
import { NightStars, Picture } from '../ui/Orb';
import { Sky } from '../ui/Sky';
import { useSystemBack } from '../ui/systemBack';
import { T } from '../ui/Text';
import { FONT, useTheme } from '../ui/theme';
import { useGutter } from './EntryStep';

/** Where the sky ends on the unlock page: enough for the sun below the phone's own bar, never more than a fifth of a tall screen. */
export const lockSkyHeight = (screen: number, top: number) => Math.round(Math.max(top + 118, Math.min(180, Math.max(132, screen * 0.214))));

/** Daybreak's sun with its rays coming up over the ground; a full moon, with stars around it, where the phone is dark. */
function LockSky({ h }: { h: number }) {
  const { scheme } = useTheme(), dark = scheme === 'dark';
  const up = useDrawIn({ duration: 900, native: true }); // it rises once; under Reduce Motion it is simply there
  const wide = h * 1.8;
  return (
    <View testID="lock-sky" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height: h, overflow: 'hidden', alignItems: 'center' }}>
      <NightStars />
      <Animated.View style={{ position: 'absolute', top: h * ((dark ? 0.63 : 0.872) - 0.9), width: wide, height: wide, opacity: up, transform: [{ translateY: up.interpolate({ inputRange: [0, 1], outputRange: [h * 0.42, 0] }) }] }}>
        {dark ? (
          <>
            <Svg width={wide} height={wide}>
              <Defs><RadialGradient id="moonHalo" cx="50%" cy="50%" r="50%"><Stop offset="0.33" stopColor="#FFF3D6" stopOpacity={0.3} /><Stop offset="0.44" stopColor="#E3DDF0" stopOpacity={0.18} /><Stop offset="0.62" stopColor="#C9CCFF" stopOpacity={0.07} /><Stop offset="0.86" stopColor="#C9CCFF" stopOpacity={0} /></RadialGradient></Defs>
              <Rect width={wide} height={wide} fill="url(#moonHalo)" />
            </Svg>
            <Picture testID="lock-moon" source={require('../../assets/moon.png')} size={wide * 0.356} at={wide * 0.322} />
          </>
        ) : <Picture testID="lock-sun" source={require('../../assets/sun.png')} size={wide} at={0} />}
      </Animated.View>
    </View>
  );
}

/** The light the sun or the moon throws on the ground just under it. */
function Shine({ dark }: { dark: boolean }) {
  const col = dark ? '#FFF3D6' : '#FFE3A8';
  return (
    <Svg width={240} height={65} viewBox="0 65 240 65" style={{ position: 'absolute', top: 0, alignSelf: 'center' }} pointerEvents="none">
      <Defs><RadialGradient id="shine" cx="50%" cy="50%" rx="50%" ry="50%"><Stop offset="0" stopColor={col} stopOpacity={dark ? 0.12 : 0.65} /><Stop offset="1" stopColor={col} stopOpacity={0} /></RadialGradient></Defs>
      <Rect width={240} height={130} fill="url(#shine)" />
    </Svg>
  );
}

/** Phase 51 (the website's Phase 48): the unlock page under Daybreak's sky, with the sample data one tap away. */
export function LockScreen() {
  const s = useSession();
  const { c, scheme } = useTheme(), dark = scheme === 'dark';
  const insets = useSafeAreaInsets(), { height } = useWindowDimensions(), pad = useGutter();
  const [mode, setMode] = useState<'passphrase' | 'recovery'>('passphrase');
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'unlock' | 'sample' | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => { if (error) AccessibilityInfo.announceForAccessibility(error); }, [error]);
  const inFlight = useRef(false); // one way in at a time: the sample data must never open over data that is being unlocked
  const isPass = mode === 'passphrase';

  const tryBiometric = async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const r = await s.unlockWithBiometric();
      if (r === 'unavailable') setError(tr(`${s.biometric.label} unlock is no longer available. Use your passphrase, then turn it on again in Settings.`, `El desbloqueo con ${s.biometric.label} ya no está disponible. Usa tu frase de contraseña y luego vuelve a activarlo en Ajustes.`));
    } finally {
      inFlight.current = false;
    }
  };
  useEffect(() => {
    if (s.biometric.enabled) void tryBiometric();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Opens the user's data, or the sample data; on a failure the reason is shown here. */
  const open = async (what: 'unlock' | 'sample', go: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(what);
    setError(null);
    try {
      await go();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError((e as Error).message);
      setSecret('');
      setBusy(null);
    } finally {
      inFlight.current = false;
    }
  };
  const unlock = () => {
    if (!secret.trim()) {
      if (!error) setError(isPass ? tr('Enter your passphrase to unlock.', 'Escribe tu frase de contraseña para desbloquear.') : tr('Enter your recovery key to unlock.', 'Escribe tu clave de recuperación para desbloquear.'));
      return;
    }
    void open('unlock', () => s.unlock(isPass ? { passphrase: secret } : { recoveryKey: secret }));
  };
  const BioIcon = s.biometric.label === 'Face ID' || s.biometric.label === 'face unlock' ? ScanFace : Fingerprint;
  const other = () => { setMode(isPass ? 'recovery' : 'passphrase'); setSecret(''); setShown(false); setError(null); };
  useSystemBack(isPass ? undefined : other, !!busy);
  const eye = shown ? tr('Hide passphrase', 'Ocultar frase de contraseña') : tr('Show passphrase', 'Mostrar frase de contraseña');
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.bg }} behavior="padding">
      <Sky stars={false} />
      <ScrollView keyboardShouldPersistTaps="handled" alwaysBounceVertical={false} contentContainerStyle={{ flexGrow: 1 }}>
        <LockSky h={lockSkyHeight(height, insets.top)} />
        <View style={{ flexGrow: 1, borderTopWidth: 1, borderTopColor: dark ? 'rgba(255, 243, 214, 0.28)' : 'rgba(255, 255, 255, 0.9)', backgroundColor: dark ? 'rgba(8, 9, 24, 0.52)' : 'rgba(255, 255, 255, 0.44)' }}>
          <Shine dark={dark} />
          <View style={{ flexGrow: 1, width: '100%', maxWidth: 468, alignSelf: 'center', paddingHorizontal: pad, paddingTop: 26, paddingBottom: insets.bottom + 10 }}>
            <T accessibilityRole="header" style={{ fontSize: 29, lineHeight: 34, letterSpacing: -1, fontFamily: FONT.bold }}>{tr('Welcome back', 'Hola de nuevo')}</T>
            <T color="textSecondary" style={{ fontSize: 16, lineHeight: 22, marginTop: 6 }}>{tr(`Your data is encrypted on this phone. Enter your ${isPass ? 'passphrase' : 'recovery key'} to unlock it.`, `Tus datos están cifrados en este teléfono. Escribe tu ${isPass ? 'frase de contraseña' : 'clave de recuperación'} para desbloquearlos.`)}</T>
            {!isPass && <T testID="recovery-reset-hint" style={{ fontSize: 15, lineHeight: 21, marginTop: 10 }}>{RECOVERY_RESET_UI.lockHint}</T>}

            <T color="textSecondary" style={{ fontSize: 15, lineHeight: 20, marginTop: 18, marginBottom: 6, fontFamily: FONT.semibold }}>{isPass ? tr('Passphrase', 'Frase de contraseña') : tr('Recovery key', 'Clave de recuperación')}</T>
            <View>
              <Input value={secret} onChangeText={(v) => { setSecret(v); if (error) setError(null); }} accessibilityLabel={isPass ? tr('Passphrase', 'Frase de contraseña') : tr('Recovery key', 'Clave de recuperación')} secureTextEntry={isPass && !shown} autoCapitalize={isPass ? 'none' : 'characters'} autoCorrect={false} textContentType={isPass ? 'password' : 'none'} onSubmitEditing={unlock} returnKeyType="go" invalid={!!error} editable={!busy}
                style={{ minHeight: 56, borderRadius: 28, paddingLeft: 20, paddingRight: isPass ? 56 : 20, fontSize: 17 }} />
              {isPass && (
                <Pressable accessibilityRole="button" accessibilityLabel={eye} testID="lock-eye" onPress={() => setShown((v) => !v)} style={{ position: 'absolute', right: 6, top: 6, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
                  {shown ? <EyeOff size={20} color={c.textSecondary} /> : <Eye size={20} color={c.textSecondary} />}
                </Pressable>
              )}
            </View>
            {!!error && <T color="negative" accessibilityRole="alert" style={{ fontSize: 15, lineHeight: 21, marginTop: 8 }}>{error}</T>}

            <View style={{ gap: 10, marginTop: 14 }}>
              <Button title={busy === 'unlock' ? tr('Unlocking…', 'Desbloqueando…') : tr('Unlock', 'Desbloquear')} busy={busy === 'unlock'} disabled={busy === 'sample'} onPress={unlock} style={{ minHeight: 56, borderRadius: 28 }} />
              {s.biometric.enabled && <Button title={tr(`Use ${s.biometric.label}`, `Usar ${s.biometric.label}`)} kind="secondary" disabled={!!busy} icon={<BioIcon size={20} color={c.text} />} onPress={() => void tryBiometric()} style={{ minHeight: 56, borderRadius: 28 }} />}
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, marginTop: 8 }}>
              <Quiet title={isPass ? tr('Use recovery key instead', 'Usar la clave de recuperación') : tr('Use passphrase instead', 'Usar la frase de contraseña')} disabled={!!busy} onPress={other} />
              <Quiet
                title={tr('Lost both?', '¿Perdiste ambas?')}
                disabled={!!busy}
                onPress={() =>
                  Alert.alert(
                    tr('If you lost your passphrase and recovery key', 'Si perdiste tu frase de contraseña y tu clave de recuperación'),
                    tr('Your data is encrypted with keys only you hold. Without them, no one, including us, can unlock it. If you have a backup file and remember the passphrase used to make it, delete this data and restore the backup.', 'Tus datos están cifrados con claves que solo tú tienes. Sin ellas, nadie, ni siquiera nosotros, puede desbloquearlos. Si tienes un archivo de copia de seguridad y recuerdas la frase de contraseña con que se hizo, elimina estos datos y restaura la copia.'),
                    [{ text: tr('Back', 'Atrás'), style: 'cancel' }, { text: tr('Delete data and start over', 'Eliminar datos y empezar de nuevo'), style: 'destructive', onPress: () => confirmWipe(s.wipe) }],
                  )
                }
              />
            </View>

            {/* The sample data again, after setup. It lives in memory only; what is stored on this phone stays locked. */}
            {isPass && (
              <View style={{ flexGrow: 1, justifyContent: 'flex-end', alignItems: 'center', paddingTop: 8 }}>
                <Quiet title={busy === 'sample' ? tr('Opening…', 'Abriendo…') : tr('Explore sample data', 'Explorar datos de ejemplo')} testID="lock-demo" disabled={!!busy} onPress={() => void open('sample', () => s.startDemo())} />
              </View>
            )}
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Quiet({ title, onPress, disabled, testID }: { title: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} testID={testID} onPress={onPress} style={({ pressed }) => ({ minHeight: 44, maxWidth: '100%', justifyContent: 'center', opacity: pressed || disabled ? 0.6 : 1 })}>
      <T style={{ fontSize: 16, lineHeight: 22, fontFamily: FONT.semibold }}>{title}</T>
    </Pressable>
  );
}

/** Phase 12B: says how the deletion ended, unless all of it is gone (the welcome screen shows that). */
async function runWipe(wipe: Session['wipe']) {
  const r = await wipe().catch(() => 'failed' as const);
  if (r === 'incomplete') {
    Alert.alert(
      tr('Deleted, except for a temporary file', 'Se eliminó, excepto un archivo temporal'),
      tr('Your data and its encryption keys were deleted from this phone. Clarity could not remove a temporary file it had made, such as an exported copy. It will try again each time it opens. To remove it now, delete the Clarity app from this phone.', 'Tus datos y sus claves de cifrado se eliminaron de este teléfono. Clarity no pudo quitar un archivo temporal que había creado, como una copia exportada. Lo intentará de nuevo cada vez que se abra. Para quitarlo ahora, elimina la app Clarity de este teléfono.'),
    );
  } else if (r === 'key_left') {
    Alert.alert(
      tr('Deleted, except for the biometric key', 'Se eliminó, excepto la clave biométrica'),
      tr('Your data was deleted from this phone, but the phone did not remove the key Clarity saved for biometric unlock. There is no data left on this phone for it to open. Clarity will try to remove it again each time it opens.', 'Tus datos se eliminaron de este teléfono, pero el teléfono no quitó la clave que Clarity guardó para el desbloqueo biométrico. Ya no quedan datos en este teléfono que pueda abrir. Clarity intentará quitarla de nuevo cada vez que se abra.'),
    );
  } else if (r === 'failed') {
    Alert.alert(tr('Nothing was deleted', 'No se eliminó nada'), tr('Clarity could not delete the data on this phone. Try again.', 'Clarity no pudo eliminar los datos de este teléfono. Inténtalo de nuevo.'));
  } else if (r === 'changed') {
    Alert.alert(tr('Nothing was deleted', 'No se eliminó nada'), tr('The data on this phone had changed. Check what is shown now, then try again if you still want to delete it.', 'Los datos de este teléfono habían cambiado. Revisa lo que se muestra ahora e inténtalo de nuevo si todavía quieres eliminarlos.'));
  }
}

export function confirmWipe(wipe: Session['wipe']) {
  Alert.alert(tr('Delete all data on this phone?', '¿Eliminar todos los datos de este teléfono?'), tr('This destroys the encryption keys stored with your data, deletes the database, and then removes the key saved for biometric unlock. The remaining data cannot be decrypted by anyone. Backup files you saved elsewhere are not affected.', 'Esto destruye las claves de cifrado guardadas con tus datos, elimina la base de datos y luego quita la clave guardada para el desbloqueo biométrico. Nadie podrá descifrar los datos restantes. Las copias de seguridad que guardaste en otro lugar no se ven afectadas.'), [
    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
    { text: tr('Delete permanently', 'Eliminar para siempre'), style: 'destructive', onPress: () => void runWipe(wipe) },
  ]);
}
