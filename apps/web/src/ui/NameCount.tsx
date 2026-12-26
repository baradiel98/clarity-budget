import { MERCHANT_MAX, tr } from '@clarity/shared';

/** How long a typed name is and how long it can be, inside the end of its field (`.name-field` around both). */
export function NameCount({ value }: { value: string }) {
  const n = [...value.trim()].length;
  return <span className={`name-count num ${n > MERCHANT_MAX ? 'over' : ''}`} data-testid="name-count"><span aria-hidden>{n}/{MERCHANT_MAX}</span><span className="sr-only">{tr(`${n} of ${MERCHANT_MAX} characters`, `${n} de ${MERCHANT_MAX} caracteres`)}</span></span>;
}
