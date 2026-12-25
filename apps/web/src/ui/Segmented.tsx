import { motion } from 'motion/react';
import { useId } from 'react';
import { SlideMark } from './SlideMark';

interface Props<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  block?: boolean;
}

/** Segmented control: the selection slides to the chosen option (`SlideMark`). The buttons keep aria-pressed, so assistive tech hears the same control. */
export function Segmented<T extends string>({ value, options, onChange, label, block }: Props<T>) {
  const group = useId();
  const radius = document.documentElement.dataset.bars === 'classic' ? 10 : 999;
  return (
    // layoutScroll: a wide control can be scrolled sideways, and the mark is measured with that
    <motion.div layoutScroll className={`segmented has-thumb ${block ? 'block' : ''}`} role="group" aria-label={label}>
      <div className="seg-track">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
            {o.value === value && <SlideMark group={group} value={value} radius={radius} className="seg-thumb" />}
            <span className="seg-label">{o.label}</span>
          </button>
        ))}
      </div>
    </motion.div>
  );
}
