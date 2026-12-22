import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildSkyDays, safeToSpendPerDay } from '@clarity/data';
import { formatCents, formatShortDate, localISODate, TERMS, tr } from '@clarity/shared';
import { Card } from '../ui/Card';
import { Money } from '../ui/Money';
import { SunArc } from '../ui/SunArc';
import { T } from '../ui/Text';

/** The figures Home would show for the sample data today, from the same engine; nothing is saved. */
function sample() {
  const today = localISODate(new Date());
  const data = buildDemoWorkspace(today, Date.now());
  const cur = data.settings.baseCurrency;
  const { dashboard: d, show } = buildHomeView(data, today);
  const sts = d.safeToSpend;
  return { cur, sts, perDay: safeToSpendPerDay(sts, today), line: buildHomeTimeline(d, today, cur), days: buildSkyDays(data, d, today), showLow: show.stsLow };
}

/** Phase 29 (the web's features/WelcomePreview.tsx): Home's Safe to Spend and its sun on the sample data, labelled so. Made after the first frame. */
export function WelcomePreview() {
  const [s, setS] = useState<ReturnType<typeof sample> | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setS(sample()), 60);
    return () => clearTimeout(id);
  }, []);
  if (!s) return <View style={{ minHeight: 360 }} />;
  const short = s.sts.cents < 0;
  return (
    <Card testID="welcome-preview" style={{ marginBottom: 32, minHeight: 360 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', columnGap: 12 }}>
        <T accessibilityRole="header" style={{ fontSize: 17, lineHeight: 24, fontFamily: 'Inter_600SemiBold' }}>{TERMS.safeToSpend}</T>
        <T variant="footnote" color="textSecondary">{tr('Sample data', 'Datos de ejemplo')}</T>
      </View>
      {short && <T variant="footnote" color="negative">{TERMS.shortBy}</T>}
      <Money cents={short ? s.sts.shortfallCents : s.sts.cents} currency={s.cur} variant="hero" color={short ? 'negative' : 'text'} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 42, lineHeight: 50, letterSpacing: -1.4, fontFamily: 'Inter_700Bold' }} />
      <T variant="callout" color="textSecondary">{s.perDay && !short ? `${formatCents(s.perDay.cents, s.cur)} ${tr('a day', 'al día')} ` : ''}{tr(`through ${formatShortDate(s.sts.horizonEnd)}`, `hasta el ${formatShortDate(s.sts.horizonEnd)}`)}</T>
      <SunArc line={s.line} days={s.days} end={s.sts.horizonEnd} currency={s.cur} showLow={s.showLow} />
    </Card>
  );
}
