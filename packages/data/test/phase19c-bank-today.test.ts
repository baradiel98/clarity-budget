import { describe, expect, it } from 'vitest';
import { BANK_TODAY_UI } from '../src';

/** Phase 19c: the Home card's pending line (shared by web and mobile). */
describe('BANK_TODAY_UI.pending', () => {
  it('says nothing when nothing is pending or the balance is not known', () => {
    expect(BANK_TODAY_UI.pending(0, 'USD')).toBe('');
    expect(BANK_TODAY_UI.pending(null, 'USD')).toBe('');
  });
  it('shows the signed amount', () => {
    expect(BANK_TODAY_UI.pending(-4820, 'USD')).toBe('−$48.20 still pending');
    expect(BANK_TODAY_UI.pending(30000, 'USD')).toBe('+$300.00 still pending');
  });
});
