import { useEffect, useRef } from 'react';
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

/** All money on screen goes through this component: tabular numerals, true minus sign. */
export function Money({ cents, currency, sign = 'auto', tone = 'none', compact, className = '', animate, splitCents }: Props) {
  const toneClass = tone === 'auto' ? (cents > 0 ? 'pos' : cents < 0 ? '' : '') : '';
  const text = formatCents(cents, currency, { sign, ...(compact !== undefined ? { compact } : {}) });
  const changed = useChanged(text);
  const parts = splitCents ? split(text) : null;
  const body = parts ? <>{parts[0]}<span className="cents">{parts[1]}</span></> : text;
  return <span className={`money ${toneClass} ${className}`.trim()}>{animate ? <span key={text} className={changed ? 'value-in' : undefined}>{body}</span> : body}</span>;
}
