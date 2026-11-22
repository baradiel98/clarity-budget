import { amountInputNote } from '@clarity/shared';
import { T } from './Text';

/**
 * Phase 9D (audit H3): under an amount typed on the system keyboard (which may offer "," as its decimal key): how a
 * separator was read ("Read as $12.50"), or why the amount can't be read ("1,250" is unclear). Nothing for plain input.
 */
export function AmountNote({ text, currency, signed }: { text: string; currency: string; signed?: boolean }) {
  const note = amountInputNote(text, currency, signed);
  if (!note) return null;
  return <T variant="footnote" color={note.tone === 'error' ? 'negative' : 'textSecondary'} accessibilityLiveRegion="polite" testID="amount-note">{note.text}</T>;
}
