import { tr } from '@clarity/shared';

/** Planning on phones (web and native): how much of each long list shows before "more", and the words around it. */
export const PLAN_DAYS_FIRST = 3;
export const PLAN_PAYDAYS_FIRST = 3;

export const PLAN_FOLD = {
  days: (n: number, through: string) => tr(`${n} more day${n === 1 ? '' : 's'} through ${through}`, `${n} día${n === 1 ? '' : 's'} más hasta el ${through}`),
  paydays: (n: number) => tr(`${n} more payday${n === 1 ? '' : 's'}`, `${n} día${n === 1 ? '' : 's'} de pago más`),
  fewer: () => tr('Show fewer', 'Mostrar menos'),
  items: (n: number) => tr(`${n} item${n === 1 ? '' : 's'}`, `${n} elemento${n === 1 ? '' : 's'}`),
  monthly: (amount: string) => tr(`About ${amount} a month`, `Aprox. ${amount} al mes`),
};
