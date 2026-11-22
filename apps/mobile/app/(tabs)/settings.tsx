import { router } from 'expo-router';
import { Activity, BarChart3, Database, FileUp, KeyRound, Layers, Lightbulb, Lock, MessageSquareText, PieChart, ShieldCheck, SlidersHorizontal, Sparkles, Tags, Trash2, Wallet } from 'lucide-react-native';
import { DESTINATIONS, NO_SYNC_NOTICE, TERMS } from '@clarity/shared';
import { confirmWipe } from '../../src/features/Lock';
import { useSession, useStore } from '../../src/state/session';
import { Card } from '../../src/ui/Card';
import { IconBubble, ListRow } from '../../src/ui/ListRow';
import { Screen } from '../../src/ui/Screen';
import { T } from '../../src/ui/Text';
import { useTheme } from '../../src/ui/theme';

export default function SettingsTab() {
  const s = useSession();
  const { demo } = useStore();
  const { c } = useTheme();
  const ic = (I: typeof Wallet, color = c.textSecondary) => <IconBubble><I size={17} color={color} /></IconBubble>;
  const go = (p: string) => () => router.push(p as never);
  return (
    <Screen title={TERMS.tabs.more}>
      {/* Phase 8F: the screens that aren't tabs, by name, before the settings */}
      <Card>
        <ListRow icon={ic(MessageSquareText, c.accent)} title={DESTINATIONS.ask.title} subtitle={DESTINATIONS.ask.subtitle} onPress={go('/ask')} chevron testID="more-ask" />
        <ListRow icon={ic(Lightbulb, c.accent)} title={DESTINATIONS.insights.title} subtitle={DESTINATIONS.insights.subtitle} onPress={go('/insights')} chevron testID="settings-insights" />
        <ListRow icon={ic(Sparkles, c.accent)} title={DESTINATIONS.capture.title} subtitle={DESTINATIONS.capture.subtitle} onPress={go('/capture')} chevron testID="more-capture" />
        {/* Phase 8G: Budget and Reports, in the same order as the web's More dialog */}
        <ListRow icon={ic(PieChart, c.accent)} title={DESTINATIONS.budget.title} subtitle={DESTINATIONS.budget.subtitle} onPress={go('/budget')} chevron testID="more-budget" />
        <ListRow icon={ic(BarChart3, c.accent)} title={DESTINATIONS.reports.title} subtitle={DESTINATIONS.reports.subtitle} onPress={go('/reports')} chevron last testID="more-reports" />
      </Card>
      <T variant="headline" accessibilityRole="header" style={{ marginBottom: -6 }}>{TERMS.tabs.settings}</T>
      <T variant="footnote" color="textSecondary">{NO_SYNC_NOTICE}</T>
      <Card>
        <ListRow icon={ic(Wallet)} title="Accounts" onPress={go('/manage/accounts')} chevron />
        <ListRow icon={ic(Tags)} title="Categories" onPress={go('/manage/categories')} chevron />
        <ListRow icon={ic(SlidersHorizontal)} title="Preferences" subtitle="Reserve, appearance, auto-lock" onPress={go('/manage/preferences')} chevron last />
      </Card>
      <Card>
        <ListRow icon={ic(KeyRound)} title="Security" subtitle={s.biometric.enabled ? `${s.biometric.label} unlock on` : 'Passphrase, recovery key, biometrics'} onPress={demo ? undefined : go('/manage/security')} chevron={!demo} />
        <ListRow icon={ic(Database)} title="Backup & export" subtitle="Encrypted backup, restore, CSV" onPress={go('/manage/backup')} chevron />
        <ListRow icon={ic(FileUp)} title={TERMS.importStatement} onPress={go('/import')} chevron />
        <ListRow icon={ic(Layers)} title="Import history" onPress={go('/manage/imports')} chevron last />
      </Card>
      <Card>
        <ListRow icon={ic(ShieldCheck, c.accent)} title={TERMS.privacyCenter} onPress={go('/manage/privacy')} chevron />
        <ListRow icon={ic(Activity)} title="Self-test" subtitle="Check calculations and encryption on this phone" onPress={go('/manage/selftest')} chevron />
        {!demo && <ListRow icon={ic(Lock)} title="Lock now" onPress={s.lock} />}
        {!demo && <ListRow icon={<IconBubble><Trash2 size={17} color={c.negative} /></IconBubble>} title="Delete all data" onPress={() => confirmWipe(s.wipe)} last />}
      </Card>
    </Screen>
  );
}
