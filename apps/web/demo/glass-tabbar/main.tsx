import { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import { GlassTabBar, type GlassTab } from './GlassTabBar';
import { listBehind, photoBehind } from './behind';
import photo from './photo.jpg';
import './demo.css';

const TABS: GlassTab[] = [{ id: 'home', label: 'Home', icon: 'home' }, { id: 'budget', label: 'Budget', icon: 'budget' }, { id: 'reports', label: 'Reports', icon: 'reports' }];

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
