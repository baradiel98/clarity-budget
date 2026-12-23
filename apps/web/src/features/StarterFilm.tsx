import { FILM_BACK_MS, FILM_BEATS, FILM_EASE, FILM_FILL, FILM_MS, FILM_PLACE, FILM_SHOTS, FILM_UI, HOME_UI, ringColors, type FilmCard, type FilmMode, type StarterFilm as Film } from '@clarity/data';
import { formatShortDate, monthNameLong, tr } from '@clarity/shared';
import { Play, Square } from 'lucide-react';
import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Money } from '../ui/Money';

const R = 78, C = 2 * Math.PI * R;
const WAVE = 'M0 6Q12.5 0 25 6T50 6T75 6T100 6T125 6T150 6T175 6T200 6V12H0Z';
/** The whole board (two cards by two) fits the picture at this size. */
const WIDE = 0.46;
/** The board's place for a shot. Percentages are of the picture, which every card fills: no measuring, right at any width. */
const place = (to: FilmCard | 'board') => {
  if (to === 'board') return `translate(calc(${(100 - 200 * WIDE) / 2}% - var(--gx) * ${WIDE / 2}), calc(${(100 - 200 * WIDE) / 2}% - var(--gy) * ${WIDE / 2})) scale(${WIDE})`;
  const { col, row } = FILM_PLACE[to];
  return `translate(calc(${-100 * col}% - var(--gx) * ${col}), calc(${-100 * row}% - var(--gy) * ${row})) scale(1)`;
};
const EASE = `cubic-bezier(${FILM_EASE.join(', ')})`;
type Filled = keyof typeof FILM_FILL;

/**
 * Phase 34: the starter page's tour (packages/data starterFilm.ts holds its cards and times; the phone app plays the same).
 * `children` is the live Safe to Spend: it is the board's first card, so the camera leaves it and comes back to it. The
 * other cards are pictures of the app, hidden from screen readers and there only while it plays. Stop, or a tap anywhere on
 * it, takes the camera straight back from wherever it is.
 */
export function StarterFilm({ film, currency, mode, onMode, run, slot, children }: { film: Film; currency: string; mode: FilmMode; onMode: (m: FilmMode) => void; /** Which showing this is: each fills its cards anew. */ run: number; /** Where the page keeps the tour's button: with its other buttons. */ slot: HTMLElement | null; children: ReactNode }) {
  const board = useRef<HTMLDivElement>(null);
  const from = useRef('none');
  const set = useRef(onMode);
  set.current = onMode;
  /** The next move sets off from what is on screen now, also when the camera is on its way. */
  const go = (m: FilmMode) => { from.current = getComputedStyle(board.current!).transform; onMode(m); };
  const halt = (e: { detail: number }) => go(e.detail === 0 ? 'still' : 'back'); // from the keyboard: at once
  const moving = mode === 'playing' || mode === 'back';
  useLayoutEffect(() => {
    if (!moving) return;
    if (mode === 'back') {
      const back = board.current!.animate([{ transform: from.current }, { transform: 'none' }], { duration: FILM_BACK_MS, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' });
      back.onfinish = () => set.current('still');
      return () => back.cancel();
    }
    // each shot is held until the next one sets off
    const frames: Keyframe[] = [];
    FILM_SHOTS.forEach((s, i) => {
      const next = FILM_SHOTS[i + 1], there = s.at + s.ms, transform = i ? place(s.to) : from.current;
      frames.push({ offset: there / FILM_MS, transform, easing: next?.at === there ? EASE : 'linear' });
      if (next && next.at > there) frames.push({ offset: next.at / FILM_MS, transform, easing: EASE });
    });
    const camera = board.current!.animate(frames, { duration: FILM_MS });
    camera.onfinish = () => set.current('done');
    return () => camera.cancel();
  }, [mode, moving, run]);

  const at = (card: Filled, wait = 0) => ({ '--at': `${FILM_FILL[card] + wait}ms` }) as CSSProperties;
  const beat = (n: number) => FILM_BEATS[Math.min(n, FILM_BEATS.length - 1)]!;
  const month = monthNameLong(Number(film.month.slice(5, 7)));
  const ids = film.share.slices.map((s) => s.id), colors = ringColors(ids, ids);
  const card = (id: Filled, title: string, body: ReactNode) => (
    <div className={`film-card film-${id}`} style={{ ...at(id), '--col': FILM_PLACE[id].col, '--row': FILM_PLACE[id].row } as CSSProperties}>
      <div className="film-shapes"><i /><i /><i /><i /><i /></div>
      <b className="film-h fp" style={at(id)}>{title}</b>
      {body}
    </div>
  );
  let turn = 0;
  return (
    <div className={`film ${mode}`} data-testid="starter-film" data-mode={mode}>
      <div className="film-stage" onClick={mode === 'playing' ? halt : undefined}>
        <div className="film-board" ref={board}>
          <div className="film-live" inert={moving}>{moving && <div aria-hidden className="film-back" key={run} />}{children}</div>
          {moving && (
            <div aria-hidden className="film-rest" key={run}>
              {card('next', HOME_UI.nextUp, film.next.map((r, i) => (
                <div key={r.id} className="film-row fp" style={at('next', beat(i + 1))}>
                  <i className="film-tick" /><span><b>{r.name}</b><small>{formatShortDate(r.date)}</small></span>
                  <span className={`num ${r.cents > 0 ? 'pos' : ''}`}>{r.estimated && '≈ '}<Money cents={r.cents} currency={currency} sign="always" /></span>
                </div>
              )))}
              {card('ring', FILM_UI.where, <>
                <div className="film-round">
                  <svg viewBox="0 0 200 200">
                    <mask id="film-sweep"><circle className="film-sweep" style={at('ring', beat(1))} cx="100" cy="100" r={R} fill="none" stroke="#fff" strokeWidth="26" pathLength="1" strokeDasharray="1" transform="rotate(-90 100 100)" /></mask>
                    <g mask="url(#film-sweep)">
                      {film.parts.map((p) => {
                        const len = (p.cents / film.share.purchasesCents) * C, start = turn;
                        turn += len;
                        return <circle key={p.key} cx="100" cy="100" r={R} fill="none" stroke={p.rest ? 'var(--ring-rest)' : colors.get(p.id)} strokeWidth="24" strokeDasharray={`${Math.max(0.8, len - 3)} ${C}`} transform={`rotate(${(start / C) * 360 - 90} 100 100)`} />;
                      })}
                    </g>
                  </svg>
                  <span className="fp" style={at('ring', beat(3))}><b className="num"><Money cents={film.share.spendingCents} currency={currency} /></b><small>{tr(`spent in ${month}`, `gastado en ${month}`)}</small></span>
                </div>
                <div className="film-key">{film.share.slices.slice(0, 3).map((s, i) => <span key={s.id ?? 'none'} className="fp" style={at('ring', 300 + beat(i + 1))}><i style={{ background: colors.get(s.id) }} />{s.name}<b className="num">{s.pct}%</b></span>)}</div>
              </>)}
              {card('budgets', FILM_UI.budgets, (
                <div className="film-tiles">
                  {film.tiles.map((t, i) => (
                    <div key={t.id} className="fp" style={{ ...at('budgets', beat(i + 1)), '--lq': t.over ? 'var(--liquid-over)' : `var(--liquid-${i})`, '--fill': `${t.pct}%` } as CSSProperties}>
                      <span className="film-liquid" style={at('budgets', beat(i + 1) + 200)}>{t.pct > 0 && t.pct < 100 && <svg viewBox="0 0 200 12" preserveAspectRatio="none"><path d={WAVE} /></svg>}</span>
                      <span>{t.name}</span>
                      <b className="num"><Money cents={Math.abs(t.leftCents)} currency={currency} /> <small>{t.over ? tr('over', 'de más') : tr('left', 'restantes')}</small></b>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {/* one control in one place, among the page's buttons: it never covers a card, and keeps its focus as it changes */}
      {slot && createPortal(<button type="button" className="film-btn" onClick={(e) => (mode === 'playing' ? halt(e) : go('playing'))}>
        {mode === 'playing' ? <Square size={13} fill="currentColor" aria-hidden /> : <Play size={14} fill="currentColor" aria-hidden />}{mode === 'playing' ? FILM_UI.stop : FILM_UI.play}
      </button>, slot)}
    </div>
  );
}
