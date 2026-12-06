import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion, useInView, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { ArrowRight, ChevronDown, CloudOff, FileSpreadsheet, KeyRound, Lock, ShieldCheck, Smartphone, Sparkles, UserX } from 'lucide-react';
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

function Reveal({ children, delay = 0, className }: { children: ReactNode; delay?: number; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 28 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, amount: 0.25 }}
      transition={{ duration: 0.7, delay, ease: EASE }}>
      {children}
    </motion.div>
  );
}

function Nav() {
  const glass = useGlass<HTMLDivElement>();
  return (
    <header className="nav-wrap">
      <div ref={glass} className="nav glass">
        <a className="brand" href="#top" aria-label="Clarity, back to top"><img src={`${BASE}favicon.svg`} alt="" width={28} height={28} /> Clarity</a>
        <nav aria-label="Sections" className="nav-links">
          <a href="#how">How it works</a>
          <a href="#privacy">Privacy</a>
          <a href="#questions">Questions</a>
        </nav>
        <motion.a className="btn btn-primary btn-sm" href={APP_URL} {...PRESS}>Open Clarity</motion.a>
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
  const item = (i: number) => ({ initial: { opacity: 0, y: 24 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.8, delay: 0.1 + i * 0.08, ease: EASE } });
  return (
    <section ref={ref} className="hero" id="top">
      <div className="hero-copy">
        <motion.h1 {...item(0)}>Know what you can spend today.</motion.h1>
        <motion.p className="lede" {...item(1)}>
          Clarity sets aside the bills and payments already on their way, so the number you see is money you can actually use.
        </motion.p>
        <motion.div className="cta-row" {...item(2)}>
          <motion.a className="btn btn-primary" href={APP_URL} {...PRESS}>Open Clarity <ArrowRight size={18} aria-hidden /></motion.a>
          <motion.a className="btn btn-glass" href="#how" {...PRESS}>See how it works</motion.a>
        </motion.div>
      </div>
      <div className="hero-visual" aria-label="Clarity on a phone, showing Safe to Spend and the explanation behind it">
        <motion.div className="phone phone-back" style={{ y: back }} initial={{ opacity: 0, x: 40, rotate: 6 }} animate={{ opacity: 1, x: 0, rotate: 6 }}
          transition={{ duration: 1, delay: 0.35, ease: EASE }}>
          <Shot name="why" alt="Why this number? Safe to Spend explained line by line" />
        </motion.div>
        <motion.div className="phone phone-front" style={{ y: front }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 0.2, ease: EASE }}>
          <Shot name="home" dark eager alt="Clarity Home: Safe to Spend $2,421.42, with budgets below" />
        </motion.div>
      </div>
    </section>
  );
}

const STEPS = [
  {
    shot: 'why', title: 'One number, explained',
    body: 'Safe to Spend counts your balances, the bills and paychecks scheduled ahead, and the reserve you choose. Tap Why? to see every line.',
    alt: 'Why this number? with the balance, paycheck and each bill listed',
  },
  {
    shot: 'afford', title: 'Ask before you buy',
    body: 'Can I afford this? checks a purchase against everything scheduled, and shows your new lowest point before you commit.',
    alt: 'Can I afford this? for $120 concert tickets: Yes, through Dec 31',
  },
  {
    shot: 'planning', title: 'See the low point coming',
    body: 'Planning lays out paydays and bills over the coming weeks, so a tight week is no surprise.',
    alt: 'Planning: lowest projected balance $2,621.42 on Dec 1, with paydays and bills over time',
  },
] as const;

function StoryStep({ step, index, onActive }: { step: (typeof STEPS)[number]; index: number; onActive: (i: number) => void }) {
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
  const [active, setActive] = useState(0);
  const step = STEPS[active] ?? STEPS[0];
  return (
    <section className="story" id="how">
      <Reveal className="section-head">
        <h2>Built around the question you actually ask.</h2>
        <p className="muted">Not where did it go, but what is left for this week.</p>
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
          {STEPS.map((s, i) => <StoryStep key={s.shot} step={s} index={i} onActive={setActive} />)}
        </div>
      </div>
    </section>
  );
}

function Bento() {
  const glass = useGlass<HTMLDivElement>();
  return (
    <section className="bento-section" aria-labelledby="bento-title">
      <Reveal className="section-head">
        <h2 id="bento-title">Everything else stays simple.</h2>
      </Reveal>
      <div className="bento">
        <Reveal className="tile tile-budget">
          <div className="tile-copy">
            <h3>Budgets that show the pace</h3>
            <p>See what is left this month and whether you are ahead of an even pace.</p>
          </div>
          <div className="tile-crop"><Shot name="budget" alt="Budget: $720.75 left to spend of $960.00, $176.75 under an even pace" /></div>
        </Reveal>
        <Reveal className="tile tile-capture" delay={0.06}>
          <div className="tile-copy">
            <Sparkles size={22} aria-hidden />
            <h3>Say what you spent</h3>
            <p>Type “I spent $45 at Walmart” and Clarity Capture drafts it. You approve before anything is saved.</p>
          </div>
          <div className="tile-crop tile-crop-top"><Shot name="capture" alt="Clarity Capture with example sentences" /></div>
        </Reveal>
        <Reveal className="tile tile-import" delay={0.12}>
          <FileSpreadsheet size={26} aria-hidden />
          <h3>Import a statement</h3>
          <p>Bring in a CSV from your bank. It is read on your device and you approve every row.</p>
        </Reveal>
        <Reveal className="tile tile-glass" delay={0.06}>
          <div ref={glass} className="glass glass-card">
            <Smartphone size={26} aria-hidden />
            <h3>On your phone</h3>
            <p>Add Clarity to your Home Screen from the browser. It works offline.</p>
          </div>
        </Reveal>
        <Reveal className="tile tile-tx" delay={0.12}>
          <div className="tile-copy">
            <h3>Every transaction, sorted</h3>
            <p>Income and spending side by side, searchable, with categories you can trust.</p>
          </div>
          <div className="tile-crop tile-crop-top"><Shot name="transactions" alt="Transactions: income $1,860.00, spending $1,723.73, and a list of purchases" /></div>
        </Reveal>
      </div>
    </section>
  );
}

const PRIVACY = [
  { icon: UserX, title: 'No account, no bank login', body: 'There is no sign-up, so Clarity never has your name, email or bank details.' },
  { icon: Lock, title: 'Encrypted on your device', body: 'Every record is encrypted with AES-256-GCM and unlocked by your passphrase.' },
  { icon: CloudOff, title: 'No cloud copy', body: 'Your data lives in this browser on this device, and nowhere else.' },
  { icon: ShieldCheck, title: 'No tracking, no outside AI', body: 'No analytics or ads. Numbers come from a fixed calculation engine on your device.' },
] as const;

function Privacy() {
  return (
    <section className="privacy" id="privacy" aria-labelledby="privacy-title">
      <div className="privacy-inner">
        <Reveal className="privacy-head">
          <p className="eyebrow">Privacy</p>
          <h2 id="privacy-title">Your money stays on your device.</h2>
        </Reveal>
        <div className="privacy-grid">
          {PRIVACY.map((p, i) => (
            <Reveal key={p.title} delay={i * 0.06} className="privacy-item">
              <p.icon size={24} aria-hidden />
              <h3>{p.title}</h3>
              <p>{p.body}</p>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}

const FAQ: [string, string][] = [
  ['Does Clarity connect to my bank?', 'No. You add transactions yourself, type them into Clarity Capture, or import a CSV statement from your bank. Nothing is uploaded.'],
  ['Can I try it without entering my own data?', 'Yes. Choose Explore sample data on the first screen. Nothing is saved, and Exit demo takes you back.'],
  ['Can I use it on my phone?', 'Yes. Open Clarity in your phone’s browser and add it to your Home Screen. Apps for iPhone and Android are in development.'],
  ['Do my devices stay in sync?', 'Not automatically. Move your data between devices with an encrypted backup file from Settings.'],
  ['What if I forget my passphrase?', 'If you saved a recovery key during setup, use it to unlock Clarity. Without the passphrase or the recovery key, no one can open your data.'],
  ['How do I delete everything?', 'Settings, then Privacy & data, then Delete all data. Clarity destroys its encryption keys first, so what remains cannot be read.'],
];

function Questions() {
  const [open, setOpen] = useState<number | null>(0);
  const glass = useGlass<HTMLDivElement>();
  return (
    <section className="faq" id="questions" aria-labelledby="faq-title">
      <Reveal className="faq-head">
        <h2 id="faq-title">Questions, answered plainly.</h2>
        <p className="muted">Clarity is honest about what it does not do, too.</p>
      </Reveal>
      <div ref={glass} className="glass faq-list">
        {FAQ.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <div key={q} className="faq-item">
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
  return (
    <section className="closing">
      <Reveal className="closing-inner">
        <KeyRound size={28} aria-hidden />
        <h2>Start with today’s number.</h2>
        <p className="muted">Open it in your browser. Your data never leaves your device.</p>
        <motion.a className="btn btn-primary" href={APP_URL} {...PRESS}>Open Clarity <ArrowRight size={18} aria-hidden /></motion.a>
      </Reveal>
    </section>
  );
}

export function Landing() {
  return (
    <MotionConfig reducedMotion="user">
      <div className="backdrop" aria-hidden />
      <Nav />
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
        <span className="muted">Screens show Clarity’s built-in sample data.</span>
      </footer>
    </MotionConfig>
  );
}
