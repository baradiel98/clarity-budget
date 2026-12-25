import { formatCents, type Cents } from '@clarity/shared';
import { Rolling } from './Rolling';

interface Props {
  cents: Cents;
  currency: string;
  sign?: 'auto' | 'always' | 'never';
  tone?: 'auto' | 'none';
  compact?: boolean;
  className?: string;
  /** Phase 10F: headline figures show the cents smaller and lighter ("$2,421.42" stays one text node sequence for readers). */
  splitCents?: boolean;
}

/** Splits "$2,421.42" into "$2,421" and ".42"; amounts without minor units (or other formats) stay whole. */
function split(text: string): [string, string] | null {
  const m = /^(.*\d)([.,]\d{2})(\D*)$/.exec(text);
  return m ? [m[1]!, m[2]! + m[3]!] : null;
}

/** All money on screen goes through this component: tabular numerals, true minus sign. A new amount rolls in (`Rolling`). */
export function Money({ cents, currency, sign = 'auto', tone = 'none', compact, className = '', splitCents }: Props) {
  const toneClass = tone === 'auto' && cents > 0 ? 'pos' : '';
  const text = formatCents(cents, currency, { sign, ...(compact !== undefined ? { compact } : {}) });
  const parts = splitCents ? split(text) : null;
  return <span className={`money ${toneClass} ${className}`.trim()}><Rolling text={text} small={!!parts}>{parts ? <>{parts[0]}<span className="cents">{parts[1]}</span></> : text}</Rolling></span>;
}
