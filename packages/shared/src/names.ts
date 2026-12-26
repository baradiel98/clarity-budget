import { tr } from './i18n';

/** The longest merchant name that can be typed. What a bank wrote in a statement is kept whole, whatever its length. */
export const MERCHANT_MAX = 100;

/** Why a typed name can't be saved, or null. A longer one that was already there (`was`) can stay as it is. */
export function merchantProblem(name: string, was = ''): string | null {
  const n = [...name.trim()].length;
  if (n <= MERCHANT_MAX || name.trim() === was.trim()) return null;
  return tr(`This name has ${n} characters. The most is ${MERCHANT_MAX}: shorten it by ${n - MERCHANT_MAX}.`, `Este nombre tiene ${n} caracteres. El máximo es ${MERCHANT_MAX}: acórtalo en ${n - MERCHANT_MAX}.`);
}

/** A name inside a sentence or a message, where the amount beside it has to stay in view. */
export function shortName(name: string, max = 24): string {
  const c = [...name.trim()];
  return c.length <= max ? c.join('') : `${c.slice(0, max - 1).join('').trimEnd()}…`;
}
