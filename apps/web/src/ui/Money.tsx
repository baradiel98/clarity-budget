import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'motion/react';
import { SlidingNumber } from '@animate-ui/react/primitives/texts/sliding-number';
import { formatCents, type Cents } from '@clarity/shared';

interface Props {
  cents: Cents;
  currency: string;
  sign?: 'auto' | 'always' | 'never';
  tone?: 'auto' | 'none';
  compact?: boolean;
  className?: string;
  /**
   * Headline numbers: when the value CHANGES, the new (exact) value settles in (opacity + a few px). Never on first
   * render, never counting through other values: the figure on screen is always the real one (Phase 10A).
   */
  animate?: boolean;
  /** Phase 10F: headline figures show the cents smaller and lighter ("$2,421.42" stays one text node sequence for readers). */
  splitCents?: boolean;
  /**
   * Phase 16 (owner's choice, Safe to Spend only): when the value changes, the digits roll from the old value to the
   * new one with Animate UI's SlidingNumber for about a second, then the plain exact text returns. This deliberately
   * departs from the 10A "never counting through other values" rule for this one figure. While rolling, readers get
   * the exact new value (the rolling digits are aria-hidden). Never on first render; reduced motion shows it at once;
   * a sign or format change (e.g. to "Short by") shows at once.
   */
  roll?: boolean;
}

/** Splits "$2,421.42" into "$2,421" and ".42"; amounts without minor units (or other formats) stay whole. */
function split(text: string): [string, string] | null {
  const m = /^(.*\d)([.,]\d{2})(\D*)$/.exec(text);
  return m ? [m[1]!, m[2]! + m[3]!] : null;
}

/**
 * True for a value that replaced an earlier one in this component (not for the first value shown). It stays true while
 * that value is on screen, so a quick re-render cannot cut the settle-in short; the keyed element never replays it.
 */
function useChanged(text: string): boolean {
  const prev = useRef<string | null>(null);
  const changedTo = useRef<string | null>(null);
  if (prev.current !== null && prev.current !== text) changedTo.current = text;
  useEffect(() => { prev.current = text; }, [text]);
  return changedTo.current === text;
}

/** "−$2,421.42" → prefix "−$", value 2421.42, suffix ""; only the plain 1,234.56 shape rolls. */
function rollable(text: string): { prefix: string; value: number; suffix: string } | null {
  const m = /^([^\d]*)(\d{1,3}(?:,\d{3})*\.\d{2})([^\d]*)$/.exec(text);
  return m ? { prefix: m[1]!, value: Number(m[2]!.replace(/,/g, '')), suffix: m[3]! } : null;
}

const ROLL_MS = 1100;

/** The value this figure is rolling FROM, set for ROLL_MS after a rollable change. */
function useRoll(text: string, enabled: boolean): number | null {
  const reduce = useReducedMotion();
  const prev = useRef<string | null>(null);
  const [from, setFrom] = useState<{ value: number; to: string } | null>(null);
  useEffect(() => {
    const before = prev.current;
    prev.current = text;
    if (!enabled || reduce || before === null || before === text) return;
    const a = rollable(before), b = rollable(text);
    if (!a || !b || a.prefix !== b.prefix || a.suffix !== b.suffix) return;
    setFrom({ value: a.value, to: text });
    const t = setTimeout(() => setFrom(null), ROLL_MS);
    return () => clearTimeout(t);
  }, [text, enabled, reduce]);
  return from && from.to === text ? from.value : null;
}

/** All money on screen goes through this component: tabular numerals, true minus sign. */
export function Money({ cents, currency, sign = 'auto', tone = 'none', compact, className = '', animate, splitCents, roll }: Props) {
  const toneClass = tone === 'auto' ? (cents > 0 ? 'pos' : cents < 0 ? '' : '') : '';
  const text = formatCents(cents, currency, { sign, ...(compact !== undefined ? { compact } : {}) });
  const changed = useChanged(text);
  const rollFrom = useRoll(text, !!roll);
  const r = rollFrom !== null ? rollable(text) : null;
  if (r && rollFrom !== null) {
    return (
      <span className={`money ${toneClass} ${className}`.trim()} data-rolling="true">
        <span className="sr-only">{text}</span>
        <span aria-hidden="true" className="money-roll">{r.prefix}<SlidingNumber number={r.value} fromNumber={rollFrom} decimalPlaces={2} thousandSeparator="," />{r.suffix}</span>
      </span>
    );
  }
  const parts = splitCents ? split(text) : null;
  const body = parts ? <>{parts[0]}<span className="cents">{parts[1]}</span></> : text;
  return <span className={`money ${toneClass} ${className}`.trim()}>{animate ? <span key={text} className={changed ? 'value-in' : undefined}>{body}</span> : body}</span>;
}
