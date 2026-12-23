import { LensGlass } from './Glass';
import { Highlight, HighlightItem } from '@animate-ui/react/primitives/effects/highlight';

interface Props<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
}

/**
 * Segmented control. Phase 16 (owner-approved): Animate UI's Highlight slides the selection to the chosen option (a
 * spring; none with reduced motion). The buttons keep aria-pressed, so assistive tech hears the same control.
 */
export function Segmented<T extends string>({ value, options, onChange, label, block }: Props<T>) {
  return (
    <div className={`segmented has-thumb ${block ? 'block' : ''}`} role="group" aria-label={label}>
      <Highlight controlledItems value={value} hover={false} click={false} className="seg-thumb" containerClassName="seg-track" mode="parent">
        {options.map((o) => (
          <HighlightItem key={o.value} value={o.value} asChild>
            <button type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
              <span className="seg-label">{o.label}</span>
            </button>
          </HighlightItem>
        ))}
      </Highlight>
      <LensGlass items="button" lens=".seg-thumb" chosen="[aria-pressed='true']" />
    </div>
  );
}
