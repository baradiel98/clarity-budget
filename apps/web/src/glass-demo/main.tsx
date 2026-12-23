import '@fontsource-variable/manrope';
import { Plus } from 'lucide-react';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GlassButton, GlassTabs } from '@/components/liquid-glass';
import '../styles/tailwind.css';

/**
 * The Liquid Glass kit working in this project: one GlassButton and one GlassTabs, as installed, set only through props.
 * Not part of Clarity: `npm run dev` serves it at /glass.html, `npm run build:glass` builds it on its own.
 */
type Range = 'week' | 'month' | 'year';
const RANGES = [{ value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }] as const;

// Daybreak's sky (packages/design-system/src/looks.ts): clear glass needs something behind it to bend
const SKY = 'bg-[radial-gradient(60%_50%_at_12%_78%,#FFB48A,transparent),radial-gradient(55%_50%_at_88%_64%,#FF9FB4,transparent),radial-gradient(70%_55%_at_70%_6%,#8FC4FF,transparent),radial-gradient(50%_40%_at_40%_100%,#FFE2A3,transparent)] dark:bg-[radial-gradient(60%_50%_at_12%_78%,#6A2C62,transparent),radial-gradient(55%_50%_at_88%_64%,#8A3D43,transparent),radial-gradient(70%_55%_at_70%_6%,#2B2F86,transparent),radial-gradient(50%_40%_at_40%_100%,#0D4A63,transparent)]';

function Demo() {
  const [range, setRange] = useState<Range>('month');
  const [presses, setPresses] = useState(0);
  return (
    <main className={`flex min-h-dvh flex-col items-center justify-center gap-10 bg-[#CFE3FF] px-6 font-[Manrope_Variable,sans-serif] text-[#1C1930] dark:bg-[#0D1030] dark:text-white ${SKY}`}>
      <h1 className="m-0 text-3xl font-bold tracking-tight">Liquid Glass in Clarity</h1>
      <section className="flex flex-col items-center gap-3">
        <GlassTabs aria-label="Range" size="lg" value={range} onValueChange={setRange} options={RANGES} />
        <p className="m-0 text-sm" aria-live="polite">Showing: {RANGES.find((r) => r.value === range)?.label}</p>
      </section>
      <section className="flex flex-col items-center gap-3">
        <GlassButton size="xl" icon={<Plus />} iconPosition="start" onClick={() => setPresses((n) => n + 1)}>Add Transaction</GlassButton>
        <p className="m-0 text-sm" aria-live="polite">{presses === 0 ? 'Not pressed yet' : `Pressed ${presses} ${presses === 1 ? 'time' : 'times'}`}</p>
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Demo /></StrictMode>);
