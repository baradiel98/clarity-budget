import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildSkyDays, buildStarterFilm, safeToSpendPerDay, type FilmMode } from '@clarity/data';
import { formatCents, formatShortDate, localISODate, TERMS, tr } from '@clarity/shared';
import { useEffect, useState, type CSSProperties } from 'react';
import { Money } from '../ui/Money';
import { BigSun } from '../ui/BigSun';
import { StarterFilm } from './StarterFilm';

/** The figures Home would show for the sample data today, from the same engine; nothing is saved. */
function sample() {
  const today = localISODate(new Date());
  const data = buildDemoWorkspace(today, Date.now());
  const cur = data.settings.baseCurrency;
  const { dashboard: d } = buildHomeView(data, today);
  const sts = d.safeToSpend;
  return { today, cur, sts, perDay: safeToSpendPerDay(sts, today), line: buildHomeTimeline(d, today, cur), days: buildSkyDays(data, d, today), film: buildStarterFilm(data, d, today) };
}

/**
 * Phase 29: the starter page shows a working piece of Clarity rather than a description: Home's Safe to Spend, on the
 * sample data and labelled so. Phase 44: inside one big sun rising behind the buttons (BigSun). Phase 34: Play starts a
 * short tour of the other cards (not under Reduce Motion); its button is put in `slot`. Made after the page has been
 * drawn, so the words and buttons never wait for it.
 */
export function WelcomePreview({ slot }: { slot: HTMLElement | null }) {
  const [s, setS] = useState<ReturnType<typeof sample> | null>(null);
  const [mode, setMode] = useState<FilmMode>('still');
  const [run, setRun] = useState(0);
  const [still] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    const id = setTimeout(() => setS(sample()), 60);
    return () => clearTimeout(id);
  }, []);
  if (!s) return <section className="wl-pre" aria-label={TERMS.safeToSpend} data-testid="welcome-preview" />;
  const cents = s.sts.cents < 0 ? s.sts.shortfallCents : s.sts.cents;
  const live = (
    <BigSun line={s.line} days={s.days} currency={s.cur} tour={mode} tag={tr('Sample data', 'Datos de ejemplo')}>
      <h2 className="orb-k">{TERMS.safeToSpend}{s.sts.cents < 0 && <> · {TERMS.shortBy}</>}</h2>
      <b className="orb-v" style={{ '--len': formatCents(cents, s.cur).length } as CSSProperties}><Money cents={cents} currency={s.cur} /></b>
      <p className="orb-s">{s.perDay && <><Money cents={s.perDay.cents} currency={s.cur} /> {tr('a day', 'al día')} </>}{tr(`through ${formatShortDate(s.sts.horizonEnd)}`, `hasta el ${formatShortDate(s.sts.horizonEnd)}`)}</p>
    </BigSun>
  );
  return (
    <section className="wl-pre" aria-label={TERMS.safeToSpend} data-testid="welcome-preview">
      {s.film && !still
        ? <StarterFilm film={s.film} currency={s.cur} mode={mode} run={run} slot={slot} onMode={(m) => { if (m === 'playing') setRun((n) => n + 1); setMode(m); }}>{live}</StarterFilm>
        : live}
    </section>
  );
}
