import { tr } from '@clarity/shared';
import { View } from 'react-native';
import { checkPassphrase } from '@clarity/security';
import { Field, Input } from '../ui/Field';
import { useTheme } from '../ui/theme';

export function PassphraseFields({ pass, confirm, setPass, setConfirm, showErrors, autoFocus = true }: { pass: string; confirm: string; setPass: (v: string) => void; setConfirm: (v: string) => void; showErrors: boolean; autoFocus?: boolean }) {
  const { c } = useTheme();
  const check = checkPassphrase(pass);
  const mismatch = (confirm.length > 0 || showErrors) && confirm !== pass;
  return (
    <View style={{ gap: 16 }}>
      <Field label={tr('Passphrase', 'Frase de contraseña')} hint={pass ? check.message : tr('At least 10 characters. A few unrelated words work well.', 'Al menos 10 caracteres. Unas cuantas palabras sin relación funcionan bien.')} error={showErrors && !check.ok ? check.message : null}>
        <Input value={pass} onChangeText={setPass} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" autoComplete="new-password" invalid={showErrors && !check.ok} autoFocus={autoFocus} accessibilityLabel={tr('Passphrase', 'Frase de contraseña')} />
        <View style={{ flexDirection: 'row', gap: 4 }} accessibilityElementsHidden>
          {[1, 2, 3, 4].map((i) => (
            <View key={i} style={{ flex: 1, height: 4, borderRadius: 3, backgroundColor: pass && check.ok && check.score >= i ? (check.score < 2 ? c.warning : c.positive) : c.surfaceMuted }} />
          ))}
        </View>
      </Field>
      <Field label={tr('Confirm passphrase', 'Confirmar frase de contraseña')} error={mismatch ? tr('Passphrases do not match.', 'Las frases de contraseña no coinciden.') : null}>
        <Input value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" invalid={mismatch} accessibilityLabel={tr('Confirm passphrase', 'Confirmar frase de contraseña')} />
      </Field>
    </View>
  );
}

export const passphraseValid = (pass: string, confirm: string) => checkPassphrase(pass).ok && pass === confirm;
