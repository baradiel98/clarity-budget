import { buildDemoWorkspace, buildHomeTimeline, buildHomeView, buildSkyDays, safeToSpendPerDay } from '@clarity/data';
import { formatShortDate, localISODate, TERMS, tr } from '@clarity/shared';
import { useEffect, useState } from 'react';
import { Money } from '../ui/Money';
import { SunArc } from '../ui/SunArc';

/** The figures Home would show for the sample data today, from the same engine; nothing is saved. */
function sample() {
  const today = localISODate(new Date());
  const data = buildDemoWorkspace(today, Date.now());
  const cur = data.settings.baseCurrency;
  const { dashboard: d, show } = buildHomeView(data, today);
  const sts = d.safeToSpend;
  return { today, cur, sts, perDay: safeToSpendPerDay(sts, today), line: buildHomeTimeline(d, today, cur), days: buildSkyDays(data, d, today), showLow: show.stsLow };
}

/**
 * Phase 29: the starter page shows a working piece of Clarity rather than a description: Home's Safe to Spend and its sun,
 * on the sample data and labelled so. Made after the page has been drawn, so the words and buttons never wait for it.
 */
export function WelcomePreview() {
  const [s, setS] = useState<ReturnType<typeof sample> | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setS(sample()), 60);
    return () => clearTimeout(id);
  }, []);
  return (
    <section className="wl-pre home11" aria-labelledby="wl-pre-h" data-testid="welcome-preview">
      {s && (
        <div className="wl-pre-in h11-sts">
          <div className="wl-pre-top"><h2 id="wl-pre-h">{TERMS.safeToSpend}</h2><span className="wl-tag">{tr('Sample data', 'Datos de ejemplo')}</span></div>
          <div className={`wl-pre-amt num ${s.sts.cents < 0 ? 'neg' : ''}`}>{s.sts.cents < 0 && <>{TERMS.shortBy} </>}<Money cents={s.sts.cents < 0 ? s.sts.shortfallCents : s.sts.cents} currency={s.cur} /></div>
          <p className="wl-pre-sub">{s.perDay && <><Money cents={s.perDay.cents} currency={s.cur} /> {tr('a day', 'al día')} </>}{tr(`through ${formatShortDate(s.sts.horizonEnd)}`, `hasta el ${formatShortDate(s.sts.horizonEnd)}`)}</p>
          <SunArc line={s.line} days={s.days} end={s.sts.horizonEnd} today={s.today} currency={s.cur} showLow={s.showLow} />
        </div>
      )}
    </section>
  );
}
