import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildSkyDays, buildStarterFilm, safeToSpendPerDay, type FilmMode } from '@clarity/data';
import { formatCents, formatShortDate, localISODate, TERMS, tr } from '@clarity/shared';
import { Money } from '../ui/Money';
import { reduceMotion } from '../ui/motion';
import { SunArc } from '../ui/SunArc';
import { T } from '../ui/Text';
import { useTheme } from '../ui/theme';
import { StarterFilm } from './StarterFilm';

/** The figures Home would show for the sample data today, from the same engine; nothing is saved. */
function sample() {
  const today = localISODate(new Date());
  const data = buildDemoWorkspace(today, Date.now());
  const cur = data.settings.baseCurrency;
  const { dashboard: d, show } = buildHomeView(data, today);
  const sts = d.safeToSpend;
  return { cur, sts, perDay: safeToSpendPerDay(sts, today), line: buildHomeTimeline(d, today, cur), days: buildSkyDays(data, d, today), showLow: show.stsLow, film: buildStarterFilm(data, d, today) };
}

/** Phase 29 (the web's features/WelcomePreview.tsx): Home's Safe to Spend and its sun on the sample data, labelled so. Phase 34: on the open sky, and Play under it starts a short tour of the other cards (not under Reduce Motion). Made after the first frame. */
export function WelcomePreview({ low }: { /** a short phone: every line counts */ low: boolean }) {
  const { well } = useTheme();
  const [s, setS] = useState<ReturnType<typeof sample> | null>(null);
  const [mode, setMode] = useState<FilmMode>('still');
  const [still, setStill] = useState(true);
  useEffect(() => {
    let live = true;
    const id = setTimeout(() => void reduceMotion().then((r) => { if (live) { setStill(r); setS(sample()); } }), 60);
    return () => { live = false; clearTimeout(id); };
  }, []);
  if (!s) return <View style={{ minHeight: 340 }} />;
  const short = s.sts.cents < 0;
  const picture = (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', columnGap: 8, rowGap: 2 }}>
        <T accessibilityRole="header" style={{ fontSize: 15, lineHeight: 20, fontFamily: 'Inter_600SemiBold' }}>{TERMS.safeToSpend}</T>
        <View style={{ paddingHorizontal: 9, borderRadius: 10, backgroundColor: well }}><T variant="footnote" color="textSecondary" style={{ lineHeight: 20 }}>{tr('Sample data', 'Datos de ejemplo')}</T></View>
      </View>
      {short && <T variant="footnote" color="negative" style={{ textAlign: 'center' }}>{TERMS.shortBy}</T>}
      <Money cents={short ? s.sts.shortfallCents : s.sts.cents} currency={s.cur} variant="hero" color={short ? 'negative' : 'text'} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 38, lineHeight: 42, letterSpacing: -1.4, textAlign: 'center', fontFamily: 'Inter_700Bold' }} />
      <T variant="callout" color="textSecondary" style={{ fontSize: 14, lineHeight: 19, textAlign: 'center' }}>{s.perDay && !short ? `${formatCents(s.perDay.cents, s.cur)} ${tr('a day', 'al día')} ` : ''}{tr(`through ${formatShortDate(s.sts.horizonEnd)}`, `hasta el ${formatShortDate(s.sts.horizonEnd)}`)}</T>
      <SunArc line={s.line} days={s.days} end={s.sts.horizonEnd} currency={s.cur} showLow={s.showLow} tour={mode} low={low} />
    </View>
  );
  return (
    <View testID="welcome-preview" style={{ minHeight: 340 }}>
      {s.film && !still ? <StarterFilm film={s.film} currency={s.cur} mode={mode} onMode={setMode}>{picture}</StarterFilm> : picture}
    </View>
  );
}
