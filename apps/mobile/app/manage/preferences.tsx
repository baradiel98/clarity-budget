import { useState } from 'react';
import { View } from 'react-native';
import { BAR_STYLE_UI, barStyleOf, LOOK_UI, lookOf, updateSettings } from '@clarity/data';
import { centsToDecimalString, LANGUAGE_UI, parseAmountInput, TERMS, tr } from '@clarity/shared';
import { useLanguage } from '../../src/state/language';
import { useSave } from '../../src/state/changes';
import { useData, useRun } from '../../src/state/session';
import { Card } from '../../src/ui/Card';
import { Field, Input } from '../../src/ui/Field';
import { LookPicker } from '../../src/ui/LookPicker';
import { Segmented } from '../../src/ui/Segmented';
import { SubScreen } from '../../src/ui/SubScreen';
import { Chip } from '../add';
import { AmountNote } from '../../src/ui/AmountNote';

export default function Preferences() {
  const data = useData();
  const saveNow = useSave();
  const cur = data.settings.baseCurrency;
  const language = useLanguage();
  const run = useRun();
  const [reserve, setReserve] = useState(centsToDecimalString(data.settings.minReserveCents));
  // Phase 12B: a change that couldn't be saved stays in the field, with the reason, instead of looking saved
  const [reserveError, setReserveError] = useState<string | null>(null);
  const saveReserve = async () => {
    const v = parseAmountInput(reserve, cur);
    if (v === null) return;
    const r = await run((ctx) => updateSettings(ctx, { minReserveCents: v }));
    setReserveError(r.ok ? null : r.errors.map((e) => e.message).join(' '));
  };
  return (
    <SubScreen title={tr('Preferences', 'Preferencias')}>
      <Card>
        <View style={{ gap: 18 }}>
          <Field label={TERMS.minReserve} hint={tr('Safe to Spend keeps this much aside.', 'Disponible para gastar aparta esta cantidad.')} error={reserveError}>
            <Input value={reserve} onChangeText={(t) => setReserve(t.replace(/[^\d.,\-\u2212]/g, ''))} keyboardType="decimal-pad" onEndEditing={() => void saveReserve()} />
            <AmountNote text={reserve} currency={cur} />
          </Field>
          {/* Phase 20: kept on this phone (not in the budget), so it applies before unlocking too; comes back here after the change */}
          <Field label={LANGUAGE_UI.label()} hint={LANGUAGE_UI.hint()}>
            <Segmented label={LANGUAGE_UI.label()} value={language.pref} onChange={(v) => language.setPref(v, '/manage/preferences')} options={LANGUAGE_UI.options()} />
          </Field>
          {/* Phase 27: the app's colour; Daybreak until another is chosen */}
          <Field label={LOOK_UI.label} hint={LOOK_UI.hint}>
            <LookPicker value={lookOf(data.settings)} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { look: v }))} />
          </Field>
          <Field label={tr('Appearance', 'Apariencia')}>
            <Segmented label={tr('Theme', 'Tema')} value={data.settings.theme} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { theme: v }))} options={[{ value: 'system', label: tr('System', 'Sistema') }, { value: 'light', label: tr('Light', 'Claro') }, { value: 'dark', label: tr('Dark', 'Oscuro') }]} />
          </Field>
          {/* Phase 11A: which dark palette applies whenever Clarity is dark (Dim unless OLED is chosen) */}
          <Field label={tr('Dark style', 'Estilo oscuro')} hint={tr('Used whenever Clarity is dark. OLED is true black.', 'Se usa cuando Clarity está en modo oscuro. OLED es negro puro.')}>
            <Segmented label={tr('Dark style', 'Estilo oscuro')} value={data.settings.darkStyle ?? 'dim'} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { darkStyle: v }))} options={[{ value: 'dim', label: tr('Dim', 'Atenuado') }, { value: 'oled', label: 'OLED' }]} />
          </Field>
          {/* Phase 19d: Liquid (default) or Classic top and bottom bars */}
          <Field label={BAR_STYLE_UI.label} hint={BAR_STYLE_UI.hint}>
            <Segmented label={BAR_STYLE_UI.label} value={barStyleOf(data.settings)} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { barStyle: v }))} options={BAR_STYLE_UI.options} />
          </Field>
          <Field label={tr('Lock automatically after', 'Bloquear automáticamente después de')} hint={tr('Locks after this long with no touch or typing while Clarity is open. After you leave the app it always locks within 5 minutes, even if a longer time is chosen.', 'Se bloquea tras este tiempo sin tocar ni escribir mientras Clarity está abierta. Al salir de la app siempre se bloquea en menos de 5 minutos, aunque elijas un tiempo mayor.')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {[1, 5, 15].map((m) => <Chip key={m} label={`${m} min`} on={data.settings.autoLockMinutes === m} onPress={() => void saveNow((ctx) => updateSettings(ctx, { autoLockMinutes: m }))} />)}
            </View>
          </Field>
          <Field label={tr('Default account', 'Cuenta predeterminada')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {data.accounts.filter((a) => !a.archived).map((a) => <Chip key={a.id} label={a.name} on={data.settings.defaultAccountId === a.id} onPress={() => void saveNow((ctx) => updateSettings(ctx, { defaultAccountId: a.id }))} />)}
            </View>
          </Field>
        </View>
      </Card>
    </SubScreen>
  );
}
