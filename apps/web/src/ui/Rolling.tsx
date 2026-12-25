import NumberFlow, { NumberFlowGroup, type Format } from '@number-flow/react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from '../lib/motion';
import { NUMBER_MS, SPRING_CSS } from '../lib/springs';

/** Elements of their own: older styles colour and size every `span` inside some captions, and these must look like their text. */
const Roll = 'roll-box' as unknown as 'span', RollText = 'roll-text' as unknown as 'span', RollDigits = 'roll-digits' as unknown as 'span';

/** "−$2,421.42" → "−$", 2421.42, "": one number with the text around it. Anything else (two numbers, a date) is not rolled. */
export function rollable(text: string): { prefix: string; value: number; decimals: number; suffix: string } | null {
  const m = /^(\D*)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(\D*)$/.exec(text);
  if (!m) return null;
  return { prefix: m[1]!, value: Number(m[2]!.replace(/,/g, '') + (m[3] ? `.${m[3]}` : '')), decimals: m[3]?.length ?? 0, suffix: m[4]! };
}

/**
 * Phase 57 (owner): a number that changes while it is on screen rolls digit by digit (NumberFlow). At rest it is the plain
 * exact text; while it rolls that text is still there, unseen: it keeps the place, so nothing around it moves, and readers
 * hear the new amount and no other. Changed again on the way, it turns to the newer one from where it is. Never on first
 * render. With reduced motion, or for a text that isn't one number, the new one is simply there.
 */
export function Rolling({ text, small, children = text }: { text: string; /** the cents are smaller */ small?: boolean; children?: ReactNode }) {
  const before = useRef(text);
  const [from, setFrom] = useState<string | null>(null); // what it started from
  const [step, setStep] = useState<'look' | 'ready' | 'going'>('look');
  useLayoutEffect(() => {
    const was = before.current;
    before.current = text;
    if (was === text) return;
    const a = rollable(was), b = rollable(text);
    if (!a || !b || prefersReducedMotion() || document.visibilityState !== 'visible') { setFrom(null); return; }
    setFrom((f) => f ?? was);
  }, [text]);
  const box = useRef<HTMLSpanElement>(null);
  /** Both parts of a figure with smaller cents have to be there. */
  const done = () => { if (![...(box.current?.querySelectorAll('number-flow-react') ?? [])].some((f) => f.shadowRoot?.getAnimations().some((a) => a.playState === 'running'))) setFrom(null); };
  const place = useRef<HTMLSpanElement>(null);
  // Looked for on the screen first (only what can be seen rolls: measuring them all cost a dropped frame on every save), then
  // drawn as it was, then given the new number: all before the next frame.
  useLayoutEffect(() => {
    if (from === null) { setStep('look'); return; }
    if (step === 'ready') setStep('going');
    if (step !== 'look') return;
    const r = place.current?.getBoundingClientRect();
    if (r?.height && r.bottom > 0 && r.top < window.innerHeight) setStep('ready'); else setFrom(null);
  }, [from, step]);
  // NumberFlow says when it is done; should that ever get lost, the text still comes back
  useEffect(() => {
    if (from === null) return;
    const t = setTimeout(() => setFrom(null), NUMBER_MS * 2 + 200);
    return () => clearTimeout(t);
  }, [from, text]);
  const n = from === null ? null : rollable(step === 'going' ? text : from);
  if (!n) return <>{children}</>;
  // smaller cents roll as a number of their own, in their own size: digits are masked by the height of their own line
  const whole = small ? Math.trunc(n.value) : n.value, cents = Math.round((n.value - Math.trunc(n.value)) * 10 ** n.decimals);
  const up = Math.sign(n.value - (rollable(from!)?.value ?? n.value));
  const digits = (value: number, prefix: string, suffix: string, format: Intl.NumberFormatOptions) => (
    <NumberFlow value={value} prefix={prefix} suffix={suffix} locales="en-US" format={format as Format} trend={up} willChange
      transformTiming={{ duration: NUMBER_MS, easing: SPRING_CSS }} spinTiming={{ duration: NUMBER_MS, easing: SPRING_CSS }} opacityTiming={{ duration: 200, easing: 'ease-out' }} onAnimationsFinish={done} />
  );
  return (
    <Roll ref={place} data-rolling={step !== 'look' || undefined}>
      <RollText>{children}</RollText>
      {step !== 'look' && <RollDigits ref={box} aria-hidden="true">
        {small ? (
          <NumberFlowGroup>
            {digits(whole, n.prefix, '', { maximumFractionDigits: 0 })}
            <span className="cents">{digits(cents, '.', n.suffix, { minimumIntegerDigits: n.decimals, useGrouping: false })}</span>
          </NumberFlowGroup>
        ) : digits(whole, n.prefix, n.suffix, { minimumFractionDigits: n.decimals, maximumFractionDigits: n.decimals })}
      </RollDigits>}
    </Roll>
  );
}

/** A sentence with one amount in it: only the amount rolls, the words stay as they are and may wrap. */
export function RollIn({ text, amount }: { text: string; amount: string }) {
  const at = text.indexOf(amount);
  return at < 0 ? <>{text}</> : <>{text.slice(0, at)}<Rolling text={amount} />{text.slice(at + amount.length)}</>;
}
