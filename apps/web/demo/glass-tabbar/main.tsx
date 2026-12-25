import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { GlassTabBar, type GlassTab } from './GlassTabBar';
import { listBehind, photoBehind } from './behind';
import photo from './photo.jpg';
import './demo.css';

const icon = (shapes: { d: string; line?: number }[]) => (
  <svg viewBox="0 0 24 24" aria-hidden>{shapes.map(({ d, line }) => <path key={d} d={d} fill={line ? 'none' : 'currentColor'} fillRule="evenodd" stroke={line ? 'currentColor' : 'none'} strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" />)}</svg>
);
const disc = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
/** The same three tabs as the page this is compared with. Drawn for this page: solid shapes show best what the glass does. */
const TABS: GlassTab[] = [
  { id: 'home', label: 'Home', icon: icon([{ d: 'M1.3 11.9L12 2.7l10.7 9.2', line: 2 }, { d: 'M17 3.2h3v6.3l-3-2.6z' }, { d: 'M4.3 12.5L12 5.9l7.7 6.6V20.6a1.5 1.5 0 0 1-1.5 1.5H14.6V16.4a1 1 0 0 0-1-1h-3.2a1 1 0 0 0-1 1v5.7H5.8A1.5 1.5 0 0 1 4.3 20.6z' }]) },
  { id: 'search', label: 'Search', icon: icon([{ d: disc(10.4, 10.2, 7), line: 2.2 }, { d: 'M15.6 15.4L20.8 20.6', line: 2.5 }]) },
  { id: 'profile', label: 'Profile', icon: icon([{ d: disc(12, 12, 9.6), line: 1.9 }, { d: disc(12, 9.4, 3.4) }, { d: 'M5.4 18.3C6.6 15.6 9 14.3 12 14.3s5.4 1.3 6.6 4C16.9 20 14.6 21 12 21s-4.9-1-6.6-2.7z' }]) },
];

/** Made up for this page. */
const NAMES: [string, string, number][] = [['Groceries', 'Corner market', 64.2], ['Coffee', 'Morning stop', 4.75], ['Rent', 'Monthly', 1450], ['Transport', 'Bus pass', 45], ['Dining', 'Noodle place', 27.4], ['Health', 'Pharmacy', 18.9], ['Home', 'Hardware store', 36.15], ['Fun', 'Cinema', 24]];
const COLOURS = ['#e4572e', '#f2b134', '#2f7de1', '#17a398', '#8a4fff', '#e0447c', '#4c9f38', '#d97706'];
const ROWS = Array.from({ length: 48 }, (_, i) => ({ row: NAMES[i % NAMES.length]!, colour: COLOURS[(i * 3) % COLOURS.length]! }));

function Demo() {
  const [tab, setTab] = useState('home'), [scene, setScene] = useState<'photo' | 'list'>(location.hash === '#list' ? 'list' : 'photo');
  const img = useRef<HTMLImageElement>(null), list = useRef<HTMLUListElement>(null), [ready, setReady] = useState(false);
  const [behind] = useState(() => ({ photo: photoBehind(() => img.current), list: listBehind(() => list.current) }));
  const show = (to: 'photo' | 'list') => { setScene(to); window.scrollTo(0, 0); };
  return (
    <div className="demo" data-scene={scene}>
      <header>
        <h1>{TABS.find((t) => t.id === tab)!.label}</h1>
        <div role="group" aria-label="Background">
          <button type="button" aria-pressed={scene === 'photo'} onClick={() => show('photo')}>Photo</button>
          <button type="button" aria-pressed={scene === 'list'} onClick={() => show('list')}>List</button>
        </div>
      </header>
      <main id="panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)!.label}>
        {scene === 'photo'
          ? <img ref={img} className="photo" src={photo} alt="A mountain lake" draggable={false} onLoad={() => setReady(true)} />
          : <><p className="note">Sample data, made up for this page.</p><ul ref={list}>{ROWS.map(({ row: [name, where, sum], colour }, i) => (
              <li key={i} data-behind="box">
                <i data-behind="box" style={{ backgroundColor: colour }} />
                <span className="what"><b data-behind="text">{name}</b><small data-behind="text">{where}</small></span>
                <span className="sum" data-behind="text">{sum.toLocaleString('en-US', { style: 'currency', currency: 'USD' })}</span>
              </li>))}</ul></>}
      </main>
      <GlassTabBar key={`${scene}${ready}`} tabs={TABS} value={tab} onChange={setTab} label="Sections" panelId="panel" backdrop={behind[scene]} />
    </div>
  );
}
createRoot(document.getElementById('root')!).render(<Demo />);
