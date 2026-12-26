import { router } from 'expo-router';
import { Activity, Database, FileUp, KeyRound, Landmark, Layers, Lightbulb, Lock, MessageSquareText, ShieldCheck, SlidersHorizontal, Sparkles, Tags, Trash2, Users, Wallet } from 'lucide-react-native';
import { householdPeople, HOUSEHOLD_UI } from '@clarity/data';
import { DESTINATIONS, NO_SYNC_NOTICE, TERMS, tr, NOT_IN_SAMPLE } from '@clarity/shared';
import { confirmWipe } from '../../src/features/Lock';
import { useData, useSession, useStore } from '../../src/state/session';
import { Card } from '../../src/ui/Card';
import { IconBubble, ListRow } from '../../src/ui/ListRow';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { useTheme } from '../../src/ui/theme';

export default function SettingsTab() {
  const s = useSession();
  const data = useData();
  const { demo } = useStore();
  const { c } = useTheme();
  const ic = (I: typeof Wallet, color = c.textSecondary) => <IconBubble><I size={17} color={color} /></IconBubble>;
  const go = (p: string) => () => router.push(p as never);
  return (
    <Screen title={TERMS.tabs.more}>
      {/* Phase 8F: the screens that aren't tabs, by name, before the settings */}
      <Card>
        <ListRow icon={ic(Landmark, c.accent)} title={DESTINATIONS.netWorth.title} subtitle={DESTINATIONS.netWorth.subtitle} onPress={go('/net-worth')} chevron testID="more-net-worth" />
        <ListRow icon={ic(MessageSquareText, c.accent)} title={DESTINATIONS.ask.title} subtitle={DESTINATIONS.ask.subtitle} onPress={go('/ask')} chevron testID="more-ask" />
        <ListRow icon={ic(Lightbulb, c.accent)} title={DESTINATIONS.insights.title} subtitle={DESTINATIONS.insights.subtitle} onPress={go('/insights')} chevron testID="settings-insights" />
        {/* Phase 10L: Budget is a tab; Phase 11A: Reports is a tab too (owner), so More keeps Ask, Insights and Capture */}
        <ListRow icon={ic(Sparkles, c.accent)} title={DESTINATIONS.capture.title} subtitle={DESTINATIONS.capture.subtitle} onPress={go('/capture')} chevron last testID="more-capture" />
      </Card>
      <T variant="headline" accessibilityRole="header" style={{ marginBottom: -6 }}>{TERMS.tabs.settings}</T>
      <T variant="footnote" color="textSecondary">{NO_SYNC_NOTICE}</T>
      <Card>
        <ListRow icon={ic(Wallet)} title={tr('Accounts', 'Cuentas')} onPress={go('/manage/accounts')} chevron />
        <ListRow icon={ic(Users)} title={HOUSEHOLD_UI.title} subtitle={data.people.length ? householdPeople(data).map((p) => p.name).join(', ') : tr('Who owns what, for net worth', 'Quién es dueño de qué, para el patrimonio neto')} onPress={go('/manage/household')} chevron testID="more-household" />
        <ListRow icon={ic(Tags)} title={tr('Categories', 'Categorías')} onPress={go('/manage/categories')} chevron />
        <ListRow icon={ic(SlidersHorizontal)} title={tr('Preferences', 'Preferencias')} subtitle={tr('Language, reserve, appearance, auto-lock', 'Idioma, reserva, apariencia, bloqueo automático')} onPress={go('/manage/preferences')} chevron last />
      </Card>
      <Card>
        <ListRow icon={ic(KeyRound)} title={tr('Security', 'Seguridad')} subtitle={demo ? NOT_IN_SAMPLE() : s.biometric.enabled ? tr(`${s.biometric.label} unlock on`, `Desbloqueo con ${s.biometric.label} activado`) : tr('Passphrase, recovery key, biometrics', 'Frase de contraseña, clave de recuperación, biometría')} onPress={demo ? undefined : go('/manage/security')} chevron={!demo} />
        <ListRow icon={ic(Database)} title={tr('Backup & export', 'Copia de seguridad y exportación')} subtitle={tr('Encrypted backup, restore, CSV', 'Copia cifrada, restaurar, CSV')} onPress={go('/manage/backup')} chevron />
        <ListRow icon={ic(FileUp)} title={TERMS.importStatement} onPress={go('/import')} chevron />
        <ListRow icon={ic(Layers)} title={tr('Import history', 'Historial de importaciones')} onPress={go('/manage/imports')} chevron last />
      </Card>
      <Card>
        <ListRow icon={ic(ShieldCheck, c.accent)} title={TERMS.privacyCenter} onPress={go('/manage/privacy')} chevron />
        <ListRow icon={ic(Activity)} title={tr('Self-test', 'Autoprueba')} subtitle={tr('Check calculations and encryption on this phone', 'Comprueba los cálculos y el cifrado en este teléfono')} onPress={go('/manage/selftest')} chevron />
        {!demo && <ListRow icon={ic(Lock)} title={tr('Lock now', 'Bloquear ahora')} onPress={s.lock} />}
        {!demo && <ListRow icon={<IconBubble><Trash2 size={17} color={c.negative} /></IconBubble>} title={tr('Delete all data', 'Eliminar todos los datos')} onPress={() => confirmWipe(s.wipe)} last />}
      </Card>
    </Screen>
  );
}
