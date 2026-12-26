import { useId, type InputHTMLAttributes } from 'react';
import { amountInputNote } from '@clarity/shared';

const SYMBOL: Record<string, string> = { USD: '$', CAD: '$', AUD: '$', MXN: '$', EUR: '€', GBP: '£', JPY: '¥' };

/**
 * Text input for money: decimal keyboard, no number spinner, parsed with parseAmountInput (never parseFloat).
 * `signed` (Phase 4A.5.8, balances): a minus sign is kept, never silently dropped; parse with parseSignedAmountInput.
 * Phase 62 (review M5): every sign that is typed stays in the field; where only amounts above zero make sense the note says so.
 * `explained`: the form already shows the reason, so it is not said twice.
 * Phase 9D: shows how a typed separator was read, or why the amount can't be read (amountInputNote).
 */
export function AmountInput({ value, onChange, currency, large, signed, explained, ...rest }: { value: string; onChange: (v: string) => void; currency: string; large?: boolean; signed?: boolean; explained?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) {
  // Phase 9D (audit H3): what was typed is read without guessing the locale; when a separator had to be read the field
  // says how ("Read as $12.50"), and when it can't be read (e.g. "1,250") it says why, before anything is saved
  const read = amountInputNote(value, currency, signed);
  const note = explained && read?.tone === 'error' ? null : read;
  const noteId = useId();
  const describedBy = [rest['aria-describedby'], note ? noteId : null].filter(Boolean).join(' ') || undefined;
  return (
    <>
    <div className="amount-wrap">
      <span className="currency" aria-hidden style={large ? undefined : { fontSize: 'var(--fs-md)', left: 12 }}>{SYMBOL[currency] ?? currency}</span>
      <input
        {...rest}
        aria-describedby={describedBy}
        className={`input num ${large ? 'amount-input' : ''}`}
        style={large ? undefined : { paddingLeft: 26 }}
        inputMode={signed ? 'text' : 'decimal'}
        autoComplete="off"
        placeholder="0.00"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^\d.,\-\u2212]/g, ''))}
      />
    </div>
    {note && <span id={noteId} className={`amount-note ${note.tone === 'error' ? 'neg' : ''}`} role={note.tone === 'error' ? 'alert' : 'status'} data-testid="amount-note">{note.text}</span>}
    </>
  );
}
