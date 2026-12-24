import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildSkyDays, buildStarterFilm, safeToSpendPerDay, type FilmMode } from '@clarity/data';
import { formatShortDate, localISODate, TERMS, tr } from '@clarity/shared';
import { useEffect, useState } from 'react';
import { Money } from '../ui/Money';
import { SunArc } from '../ui/SunArc';
import { StarterFilm } from './StarterFilm';

/** The figures Home would show for the sample data today, from the same engine; nothing is saved. */
function sample() {
  const today = localISODate(new Date());
  const data = buildDemoWorkspace(today, Date.now());
  const cur = data.settings.baseCurrency;
  const { dashboard: d, show } = buildHomeView(data, today);
  const sts = d.safeToSpend;
  return { today, cur, sts, perDay: safeToSpendPerDay(sts, today), line: buildHomeTimeline(d, today, cur), days: buildSkyDays(data, d, today), showLow: show.stsLow, film: buildStarterFilm(data, d, today) };
}

/**
 * Phase 29: the starter page shows a working piece of Clarity rather than a description: Home's Safe to Spend and its sun,
 * on the sample data and labelled so. Phase 34: on the page's own sky, not in a card, and Play under it starts a
 * short tour of the other cards (not under Reduce Motion). Made after the page has been drawn, so the words and buttons
 * never wait for it.
 */
export function WelcomePreview() {
  const [s, setS] = useState<ReturnType<typeof sample> | null>(null);
  const [mode, setMode] = useState<FilmMode>('still');
  const [run, setRun] = useState(0);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const id = setTimeout(() => setS(sample()), 60);
    return () => clearTimeout(id);
  }, []);
  if (!s) return <section className="wl-pre home11" aria-label={TERMS.safeToSpend} data-testid="welcome-preview" />;
  const live = (
    <div className="wl-pre-in h11-sts">
      <div className="wl-pre-top"><h2 id="wl-pre-h">{TERMS.safeToSpend}</h2><span className="wl-tag">{tr('Sample data', 'Datos de ejemplo')}</span></div>
      <div className={`wl-pre-amt num ${s.sts.cents < 0 ? 'neg' : ''}`}>
        {s.sts.cents < 0 && <>{TERMS.shortBy} </>}<Money cents={s.sts.cents < 0 ? s.sts.shortfallCents : s.sts.cents} currency={s.cur} /></div>
      <p className="wl-pre-sub">{s.perDay && <><Money cents={s.perDay.cents} currency={s.cur} /> {tr('a day', 'al día')} </>}{tr(`through ${formatShortDate(s.sts.horizonEnd)}`, `hasta el ${formatShortDate(s.sts.horizonEnd)}`)}</p>
      <SunArc line={s.line} days={s.days} end={s.sts.horizonEnd} today={s.today} currency={s.cur} showLow={s.showLow} tour={mode} />
    </div>
  );
  return (
    <section className="wl-pre home11" aria-labelledby="wl-pre-h" data-testid="welcome-preview">
      {s.film && !still
        ? <StarterFilm film={s.film} currency={s.cur} mode={mode} run={run} onMode={(m) => { if (m === 'playing') setRun((n) => n + 1); setMode(m); }}>{live}</StarterFilm>
        : live}
    </section>
  );
}
