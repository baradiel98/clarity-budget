import type { CSSProperties } from 'react';

const DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
/** Phase 27: an amount whose digits turn like a counter as the sun moves. Decorative: the exact text is said elsewhere. */
export function RollDigits({ text }: { text: string }) {
  const chars = [...text];
  return (
    <span className="rd" aria-hidden>
      {chars.map((c, i) => <span key={chars.length - i}>{/\d/.test(c) ? <i style={{ '--d': c } as CSSProperties}>{DIGITS.map((n) => <em key={n}>{n}</em>)}</i> : c}</span>)}
    </span>
  );
}
