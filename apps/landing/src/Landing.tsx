import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion, useInView, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowRight, ChevronDown, CloudOff, FileSpreadsheet, KeyRound, Languages, Lock, ShieldCheck, Smartphone, Sparkles, UserX } from 'lucide-react';
import { COPY, LANGUAGE_KEY, initialLocale, type Copy } from './copy';
import type { Locale } from '../../../packages/shared/src/i18n';
import { attachLiquidGlass } from '../../web/src/ui/liquidGlass';

/**
 * Clarity landing page. Every claim here is taken from the app itself (Privacy Center answers, real screens, real
 * button names); screenshots are the web app with its built-in sample data. Nothing here promises features the app
 * does not have (no bank connection, no sync, no store apps yet, no pricing).
 */
/** Public files resolve against Vite's base, so the page also works from a sub-path. */
const BASE = import.meta.env.BASE_URL;

export const APP_URL = 'https://clarity-budget-vzhu.onrender.com/';

/** The app's motion curve (tokens --ease-out) and a soft spring for presses. */
const EASE = [0.16, 1, 0.3, 1] as const;
const PRESS = { whileHover: { y: -2 }, whileTap: { scale: 0.97 }, transition: { type: 'spring' as const, stiffness: 400, damping: 28 } };

/** Liquid Glass refraction on a surface (Chromium only; elsewhere the stylesheet's frosted glass stays). */
function useGlass<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => (ref.current ? attachLiquidGlass(ref.current) : undefined), []);
  return ref;
}

function Shot({ name, alt, dark, className, eager }: { name: string; alt: string; dark?: boolean; className?: string; eager?: boolean }) {
  return (
    <picture className={`shot ${className ?? ''}`}>
      {dark && <source srcSet={`${BASE}shots/${name}-dark.webp`} media="(prefers-color-scheme: dark)" />}
      <img src={`${BASE}shots/${name}-light.webp`} alt={alt} width={780} height={1688} loading={eager ? 'eager' : 'lazy'} decoding="async" />
    </picture>
  );
}

const CopyContext = createContext<Copy>(COPY.en);
const useCopy = () => useContext(CopyContext);

function readStored(): string | null {
  try { return localStorage.getItem(LANGUAGE_KEY); } catch { return null; }
}

function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.7, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

function Nav({ onSwitch }: { onSwitch: () => void }) {
  const glass = useGlass<HTMLDivElement>();
  const t = useCopy().nav;
  return (
    <header className="nav-wrap">
      <div ref={glass} className="nav glass">
        <a className="brand" href="#top" aria-label={t.home}><img src={`${BASE}favicon.svg`} alt="" width={28} height={28} /> Clarity</a>
        <nav aria-label={t.sections} className="nav-links">
          <a href="#how">{t.how}</a>
          <a href="#privacy">{t.privacy}</a>
          <a href="#questions">{t.questions}</a>
        </nav>
        <button type="button" className="lang-switch" onClick={onSwitch} aria-label={t.switchLabel} lang={t.switchTo === 'Español' ? 'es' : 'en'}>
          <Languages size={16} aria-hidden /><span className="lang-long">{t.switchTo}</span><span className="lang-short" aria-hidden>{t.switchShort}</span>
        </button>
        <motion.a className="btn btn-primary btn-sm" href={APP_URL} {...PRESS}>{t.open}</motion.a>
      </div>
    </header>
  );
}

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const front = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : -60]);
  const back = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 40]);
  const t = useCopy().hero;
  const item = (i: number) => ({ initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, delay: 0.1 + i * 0.08, ease: EASE } });
  return (
    <section ref={ref} className="hero" id="top">
      <div className="hero-copy">
        <motion.h1 {...item(0)}>{t.h1}</motion.h1>
        <motion.p className="lede" {...item(1)}>{t.lede}</motion.p>
        <motion.div className="cta-row" {...item(2)}>
          <motion.a className="btn btn-primary" href={APP_URL} {...PRESS}>{t.open} <ArrowRight size={18} aria-hidden /></motion.a>
          <motion.a className="btn btn-glass" href="#how" {...PRESS}>{t.how}</motion.a>
        </motion.div>
      </div>
      <div className="hero-visual" aria-label={t.visual}>
        <motion.div className="phone phone-back" style={{ y: back }} initial={{ opacity: 0, x: 40, rotate: 6 }} animate={{ opacity: 1, x: 0, rotate: 6 }}
          transition={{ duration: 1, delay: 0.35, ease: EASE }}>
          <Shot name="why" alt={t.whyAlt} />
        </motion.div>
        <motion.div className="phone phone-front" style={{ y: front }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: EASE }}>
          <Shot name="home" dark eager alt={t.homeAlt} />
        </motion.div>
      </div>
    </section>
  );
}

type Step = Copy['story']['steps'][number];

function StoryStep({ step, index, onActive }: { step: Step; index: number; onActive: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.6 });
  useEffect(() => { if (inView) onActive(index); }, [inView, index, onActive]);
  return (
    <div ref={ref} className="story-step">
      <h3>{step.title}</h3>
      <p>{step.body}</p>
      {/* on phones the picture sits with its text */}
      <div className="phone phone-inline"><Shot name={step.shot} alt={step.alt} /></div>
    </div>
  );
}

function Story() {
  const t = useCopy().story;
  const [active, setActive] = useState(0);
  const step = t.steps[active] ?? t.steps[0]!;
  return (
    <section className="story" id="how">
      <Reveal className="section-head">
        <h2>{t.h2}</h2>
        <p className="muted">{t.sub}</p>
      </Reveal>
      <div className="story-grid">
        <div className="story-stage" aria-hidden>
          <div className="phone phone-stage">
            <AnimatePresence initial={false}>
              <motion.div key={step.shot} className="stage-shot" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 1.02 }} transition={{ duration: 0.5, ease: EASE }}>
                <Shot name={step.shot} alt="" />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        <div className="story-steps">
          {t.steps.map((s, i) => <StoryStep key={s.shot} step={s} index={i} onActive={setActive} />)}
        </div>
      </div>
    </section>
  );
}

function Bento() {
  const glass = useGlass<HTMLDivElement>();
  const t = useCopy().bento;
  return (
    <section className="bento-section" aria-labelledby="bento-title">
      <Reveal className="section-head">
        <h2 id="bento-title">{t.h2}</h2>
      </Reveal>
      <div className="bento">
        <Reveal className="tile tile-budget">
          <div className="tile-copy">
            <h3>{t.budget.title}</h3>
            <p>{t.budget.body}</p>
          </div>
          <div className="tile-crop"><Shot name="budget" alt={t.budget.alt} /></div>
        </Reveal>
        <Reveal className="tile tile-capture" delay={0.06}>
          <div className="tile-copy">
            <Sparkles size={22} aria-hidden />
            <h3>{t.capture.title}</h3>
            <p>{t.capture.body}</p>
          </div>
          <div className="tile-crop tile-crop-top"><Shot name="capture" alt={t.capture.alt} /></div>
        </Reveal>
        <Reveal className="tile tile-import" delay={0.12}>
          <FileSpreadsheet size={26} aria-hidden />
          <h3>{t.import.title}</h3>
          <p>{t.import.body}</p>
        </Reveal>
        <Reveal className="tile tile-glass" delay={0.06}>
          <div ref={glass} className="glass glass-card">
            <Smartphone size={26} aria-hidden />
            <h3>{t.phone.title}</h3>
            <p>{t.phone.body}</p>
          </div>
        </Reveal>
        <Reveal className="tile tile-tx" delay={0.12}>
          <div className="tile-copy">
            <h3>{t.tx.title}</h3>
            <p>{t.tx.body}</p>
          </div>
          <div className="tile-crop tile-crop-top"><Shot name="transactions" alt={t.tx.alt} /></div>
        </Reveal>
      </div>
    </section>
  );
}

const PRIVACY_ICONS = [UserX, Lock, CloudOff, ShieldCheck] as const;

function Privacy() {
  const t = useCopy().privacy;
  return (
    <section className="privacy" id="privacy" aria-labelledby="privacy-title">
      <div className="privacy-inner">
        <Reveal className="privacy-head">
          <p className="eyebrow">{t.eyebrow}</p>
          <h2 id="privacy-title">{t.h2}</h2>
        </Reveal>
        <div className="privacy-grid">
          {t.items.map((p, i) => {
            const Icon = PRIVACY_ICONS[i] ?? ShieldCheck;
            return (
            <Reveal key={i} delay={i * 0.06} className="privacy-item">
              <Icon size={24} aria-hidden />
              <h3>{p.title}</h3>
              <p>{p.body}</p>
            </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}


function Questions() {
  const [open, setOpen] = useState<number | null>(0);
  const glass = useGlass<HTMLDivElement>();
  const t = useCopy().faq;
  return (
    <section className="faq" id="questions" aria-labelledby="faq-title">
      <Reveal className="faq-head">
        <h2 id="faq-title">{t.h2}</h2>
        <p className="muted">{t.sub}</p>
      </Reveal>
      <div ref={glass} className="glass faq-list">
        {t.items.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <div key={i} className="faq-item">
              <h3>
                <button type="button" aria-expanded={isOpen} aria-controls={`faq-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(isOpen ? null : i)}>
                  <span>{q}</span>
                  <motion.span className="chev" animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: 0.3, ease: EASE }} aria-hidden><ChevronDown size={20} /></motion.span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div id={`faq-${i}`} role="region" aria-labelledby={`faq-q-${i}`} className="faq-a" initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.35, ease: EASE }}>
                    <p>{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Closing() {
  const t = useCopy().closing;
  return (
    <section className="closing">
      <Reveal className="closing-inner">
        <KeyRound size={28} aria-hidden />
        <h2>{t.h2}</h2>
        <p className="muted">{t.body}</p>
        <motion.a className="btn btn-primary" href={APP_URL} {...PRESS}>{t.open} <ArrowRight size={18} aria-hidden /></motion.a>
      </Reveal>
    </section>
  );
}

export function Landing() {
  const [locale, setLocale] = useState<Locale>(() =>
    initialLocale(window.location.search, readStored(), navigator.languages?.length ? navigator.languages : [navigator.language]));
  const copy = COPY[locale];
  useEffect(() => {
    document.documentElement.lang = copy.htmlLang;
    document.title = copy.title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', copy.description);
  }, [copy]);
  const onSwitch = () => {
    const next: Locale = locale === 'es' ? 'en' : 'es';
    try { localStorage.setItem(LANGUAGE_KEY, next); } catch { /* private mode: the choice lasts for this visit */ }
    setLocale(next);
  };
  return (
    <CopyContext.Provider value={copy}>
    <MotionConfig reducedMotion="user">
      <div className="backdrop" aria-hidden />
      <Nav onSwitch={onSwitch} />
      <main>
        <Hero />
        <Story />
        <Bento />
        <Privacy />
        <Questions />
        <Closing />
      </main>
      <footer className="footer">
        <span className="brand"><img src={`${BASE}favicon.svg`} alt="" width={22} height={22} /> Clarity</span>
        <span className="muted">{copy.footer}</span>
      </footer>
    </MotionConfig>
    </CopyContext.Provider>
  );
}
