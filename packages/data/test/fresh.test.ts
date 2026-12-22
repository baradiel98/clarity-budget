import { expect, it } from 'vitest';
import { freshAt, isFresh, markFresh, markFreshOps } from '../src';

it('a saved row counts as fresh for 2.5 seconds, and only transactions that were put', () => {
  markFresh(['a'], 1000);
  expect([isFresh('a', 1000), isFresh('a', 3500), isFresh('a', 3501), isFresh('b', 1000)]).toEqual([true, true, false, false]);
  expect(freshAt('a', 2000)).toBe(1000);
  markFreshOps([{ t: 'put', table: 'transactions', value: { id: 't1' } }, { t: 'put', table: 'accounts', value: { id: 'acc' } }, { t: 'del', table: 'transactions' }]);
  expect([isFresh('t1'), isFresh('acc')]).toEqual([true, false]);
});
