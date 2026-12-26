import { tr } from '@clarity/shared';
import { Eye, EyeOff } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { checkPassphrase } from '@clarity/security';
import { Field, Input } from '../ui/Field';
import { useTheme } from '../ui/theme';
import { PaneInput, Row, Trouble, Words } from './EntryStep';

export function PassphraseFields({ pass, confirm, setPass, setConfirm, showErrors, autoFocus = true, entry }: { pass: string; confirm: string; setPass: (v: string) => void; setConfirm: (v: string) => void; showErrors: boolean; autoFocus?: boolean; /** Phase 45: as two rows of the setup page's pane, with a button that shows what was typed; the sun there says how strong it is. */ entry?: boolean }) {
  const { c } = useTheme();
  const check = checkPassphrase(pass);
  const [shown, setShown] = useState(false);
  const mismatch = (confirm.length > 0 || showErrors) && confirm !== pass;
  const eye = shown ? tr('Hide passphrase', 'Ocultar frase de contraseña') : tr('Show passphrase', 'Mostrar frase de contraseña');
  const eyeButton = <Pressable accessibilityRole="button" accessibilityLabel={eye} onPress={() => setShown((v) => !v)} testID="passphrase-eye" style={{ position: 'absolute', right: 0, top: entry ? 0 : 2, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>{shown ? <EyeOff size={20} color={c.text} /> : <Eye size={20} color={c.text} />}</Pressable>;
  if (entry) {
    const typed = { secureTextEntry: !shown, autoCapitalize: 'none', autoCorrect: false, textContentType: 'newPassword' } as const;
    const bad = showErrors && !check.ok;
    return (
      <>
        <Row first style={{ paddingVertical: 12 }}>
          <Words soft>{tr('Passphrase', 'Frase de contraseña')}</Words>
          <View>
            <PaneInput {...typed} value={pass} onChangeText={setPass} autoComplete="new-password" invalid={bad} autoFocus={autoFocus} accessibilityLabel={tr('Passphrase', 'Frase de contraseña')} style={{ paddingRight: 48 }} />
            {eyeButton}
          </View>
          {bad ? <Trouble>{check.message}</Trouble> : !check.ok && <Words soft>{pass ? check.message : tr('At least 10 characters. A few unrelated words work well.', 'Al menos 10 caracteres. Unas cuantas palabras sin relación funcionan bien.')}</Words>}
        </Row>
        <Row style={{ paddingVertical: 12 }}>
          <Words soft>{tr('Confirm passphrase', 'Confirmar frase de contraseña')}</Words>
          <PaneInput {...typed} value={confirm} onChangeText={setConfirm} invalid={mismatch} accessibilityLabel={tr('Confirm passphrase', 'Confirmar frase de contraseña')} />
          {mismatch && <Trouble quiet={!showErrors}>{tr('Passphrases do not match.', 'Las frases de contraseña no coinciden.')}</Trouble>}
        </Row>
      </>
    );
  }
  return (
    <View style={{ gap: 16 }}>
      <Field label={tr('Passphrase', 'Frase de contraseña')} hint={pass ? check.message : tr('At least 10 characters. A few unrelated words work well.', 'Al menos 10 caracteres. Unas cuantas palabras sin relación funcionan bien.')} error={showErrors && !check.ok ? check.message : null}>
        <View>
          <Input value={pass} onChangeText={setPass} secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} textContentType="newPassword" autoComplete="new-password" invalid={showErrors && !check.ok} autoFocus={autoFocus} style={{ paddingRight: 48 }} accessibilityLabel={tr('Passphrase', 'Frase de contraseña')} />
          {eyeButton}
        </View>
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden>
          {[1, 2, 3, 4].map((i) => (
            <View key={i} style={{ flex: 1, height: 4, borderRadius: 3, backgroundColor: pass && check.ok && check.score >= i ? (check.score < 2 ? c.warning : c.positive) : c.surfaceMuted }} />
          ))}
        </View>
      </Field>
      <Field label={tr('Confirm passphrase', 'Confirmar frase de contraseña')} error={mismatch ? tr('Passphrases do not match.', 'Las frases de contraseña no coinciden.') : null}>
        <Input value={confirm} onChangeText={setConfirm} secureTextEntry={!shown} autoCapitalize="none" autoCorrect={false} textContentType="newPassword" invalid={mismatch} accessibilityLabel={tr('Confirm passphrase', 'Confirmar frase de contraseña')} />
      </Field>
    </View>
  );
}

export const passphraseValid = (pass: string, confirm: string) => checkPassphrase(pass).ok && pass === confirm;
