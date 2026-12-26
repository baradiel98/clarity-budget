import { Drawer } from '@base-ui/react/drawer';
import { Menu, Landmark, Lightbulb, Lock, MessageSquareText, Plus, Settings as SettingsIcon, ShieldCheck, Sparkles, Upload } from 'lucide-react';
import type { NavIconName } from '@clarity/design-system';
import { NavIcon } from './ui/NavIcon';
import { blend } from './lib/motion';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Explanation } from '@clarity/engine';
import { DESTINATIONS, formatLongWeekdayDate, TERMS, tr, WHATIF_TITLE } from '@clarity/shared';
import { useToast } from './ui/Toast';
import { isPage, Link, RouterProvider, useRouter } from './lib/router';
import { TEST_MODE, useData, useSession, useStore } from './state/session';
import { Sky } from './ui/Sky';
import { barStyleOf, dailySnapshotOps, lookOf, TO_REVIEW_UI } from '@clarity/data';
import { InsightsProvider } from './state/insights';
import { AskProvider, workspaceKey } from './state/ask';
import { UiCtx, type AddPrefill, type UiApi } from './state/ui';
import { ExplainDialog } from './ui/Explain';
import { MoreMenu } from './features/MoreMenu';
import { Dialog } from './ui/Dialog';
import { attachLiquidGlass, CLEAR_GLASS } from './ui/liquidGlass';
import { SlideMark } from './ui/SlideMark';
import { TabBar } from './ui/TabBar';
import { NoticeSlot } from './ui/BehindBanner';
import { AccountPreview } from './features/AccountPreview';
import { Ask } from './features/Ask';
import { AddTransactionDialog } from './features/AddTransaction';
import { QuickAddDialog } from './features/QuickAdd';
import { TransactionPage } from './features/TransactionPage';
import { AffordDialog } from './features/Afford';
import { Budget } from './features/Budget';
import { BUDGET_PDF_TITLE, BudgetFromPdf } from './features/BudgetFromPdf';
import { CapturePage } from './features/Capture';
import { Home } from './features/Home';
import { ImportPage } from './features/Import';
import { Insights } from './features/Insights';
import { NetWorth } from './features/NetWorth';
import { LockScreen } from './features/Lock';
import { Onboarding } from './features/Onboarding';
import { BalanceDay } from './features/BalanceDay';
import { Planning } from './features/Planning';
import { PrivacyCenter } from './features/Privacy';
import { Reports } from './features/Reports';
import { SelfTest } from './features/SelfTest';
import { Settings } from './features/Settings';
import { Transactions } from './features/Transactions';
import { ToReview } from './features/ToReview';
import { Welcome } from './features/Welcome';
import { WhatIf } from './features/WhatIf';

export function App() {
  const session = useSession();
  const { phase } = session;
  if (phase.kind === 'loading') return <div className="boot" aria-busy="true"><img className="boot-logo" src="/favicon.svg" width={44} height={44} alt="" /><p className="boot-title">{tr('Loading Clarity…', 'Cargando Clarity…')}</p><div className="boot-bar" aria-hidden><span /></div></div>;
  if (phase.kind === 'error') return <StartupProblem message={phase.message} />;
  return (
    <RouterProvider>
      <Sky />
      <Gate kind={phase.kind} />
    </RouterProvider>
  );
}

/** The account sign-in preview is reachable in every state; everything else depends on the session. */
function Gate({ kind }: { kind: 'welcome' | 'locked' | 'ready' }) {
  const { path } = useRouter();
  if (path === '/preview/sign-in') return <AccountPreview />;
  if (kind === 'welcome') return <PublicRoutes />;
  if (kind === 'locked') return <LockScreen />;
  return <Unlocked />;
}

export function StartupProblem({ message }: { message: string }) {
  return (
    <div className="boot" role="alert">
      <p className="boot-title">{tr("Clarity couldn't start", 'Clarity no pudo iniciar')}</p>
      <p className="boot-hint now">{message}</p>
      <div className="row" style={{ marginTop: 12 }}>
        <button className="btn btn-primary" onClick={() => window.location.reload()}>{tr('Try again', 'Intentar de nuevo')}</button>
        <button className="btn btn-secondary" onClick={() => (window as unknown as { __clarityShowDiagnostics?: () => void }).__clarityShowDiagnostics?.()}>{tr('Show details', 'Ver detalles')}</button>
      </div>
    </div>
  );
}

function PublicRoutes() {
  const { path } = useRouter();
  if (path === '/dev/self-test') return <div className="main"><div className="main-inner"><SelfTest /></div></div>;
  return isPage(path) ? <Start /> : <main className="nf-start"><NotFound start /></main>;
}

/** Phase 62 (review M7): the start is one page, so its address is "/", whatever page was asked for. */
function Start() {
  const { path, toStart } = useRouter();
  useLayoutEffect(() => { if (path !== '/') toStart(); }, [path, toStart]);
  return <Welcome />;
}

/** Phase 62 (review M7): an address with no page of its own says so. */
function NotFound({ start }: { start?: boolean }) {
  const { navigate } = useRouter();
  return (
    <div className="card empty" data-testid="not-found">
      <h1 className="t-headline">{tr('Page not found', 'No encontramos esa página')}</h1>
      <p className="t-callout" style={{ margin: 0 }}>{tr('This address doesn’t lead to a page in Clarity. It may be mistyped or out of date.', 'Esta dirección no lleva a ninguna página de Clarity. Quizá esté mal escrita o ya no exista.')}</p>
      <button className="btn btn-primary" style={{ marginTop: 10 }} onClick={() => navigate('/')}>{start ? tr('Go to the start page', 'Ir a la página de inicio') : tr('Go to Home', 'Ir a Inicio')}</button>
    </div>
  );
}

function Unlocked() {
  const data = useData();
  const session = useSession();
  const theme = data.settings.theme;
  const darkStyle = data.settings.darkStyle ?? 'dim';
  const bars = barStyleOf(data.settings);
  const look = lookOf(data.settings);
  const worn = useRef(false);
  // Phase 19d: Classic bars (solid, docked) are an attribute on the root; Liquid needs none. Phase 19f: so is Clear
  useEffect(() => {
    const root = document.documentElement;
    if (bars !== 'liquid') root.dataset.bars = bars;
    else delete root.dataset.bars;
    return () => { delete root.dataset.bars; };
  }, [bars]);
  useEffect(() => {
    const root = document.documentElement;
    const dark = matchMedia('(prefers-color-scheme: dark)');
    // the browser's own bar takes the sky's base colour
    const paint = () => { const bg = getComputedStyle(root).getPropertyValue('--c-bg').trim(); document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => { m.content = bg; }); };
    let live = true;
    const wear = () => {
      if (theme === 'system') delete root.dataset.theme;
      else root.dataset.theme = theme;
      // Phase 11A: OLED swaps in wherever the app is dark (tokens.css); Dim needs no attribute
      if (darkStyle === 'oled') root.dataset.darkStyle = 'oled';
      else delete root.dataset.darkStyle;
      // Phase 27: the colour. It stays on the lock screen of an open tab; a fresh page starts in Daybreak (index.html).
      root.dataset.look = look;
      paint();
    };
    // Phase 55: chosen here, it blends in; what was already chosen is simply there when the app opens
    if (worn.current) blend(() => { if (live) wear(); }); else wear();
    worn.current = true;
    dark.addEventListener('change', paint);
    return () => { live = false; dark.removeEventListener('change', paint); };
  }, [theme, darkStyle, look]);
  if (!data.settings.onboardingComplete || session.introActive || session.pendingRecoveryKey) return <Onboarding />;
  // Phase 7B: Ask Clarity's session history lives here, keyed to the open workspace: a lock, demo exit or restore unmounts it
  return <InsightsProvider><AskProvider key={session.phase.kind === 'ready' ? workspaceKey(session.phase.store) : 'none'}><DailySnapshot /><Shell key={session.shown} /></AskProvider></InsightsProvider>;
}

/**
 * Phase 8E: Safe to Spend is saved once a day, from saved data, the first time the unlocked app opens that day (and
 * again when the date changes while it is open), so Ask can later explain what changed. Never in sample data. A save
 * that loses to another tab is simply skipped: that tab saved the day's figure, or will.
 */
function DailySnapshot() {
  const { store, demo } = useStore();
  const { today } = useSession();
  useEffect(() => {
    if (demo || store.isLocked) return;
    store.apply(() => dailySnapshotOps(store.ctx(Date.now(), today)), { own: true }).catch(() => undefined);
  }, [store, demo, today]);
  return null;
}

// Phase 20: labels are getters, so they are read in the current language at render
const NAV: { to: string; label: string; icon: NavIconName | null; key: string }[] = [
  { to: '/', get label() { return TERMS.tabs.home; }, icon: 'home', key: '1' },
  { to: '/transactions', get label() { return TERMS.tabs.transactions; }, icon: 'transactions', key: '2' },
  { to: '/budget', get label() { return DESTINATIONS.budget.title; }, icon: 'budget', key: '3' },
  { to: '/planning', get label() { return TERMS.tabs.planning; }, icon: 'planning', key: '4' },
  { to: '/reports', get label() { return DESTINATIONS.reports.title; }, icon: 'reports', key: '5' },
  { to: '/settings', get label() { return TERMS.tabs.settings; }, icon: null, key: '6' },
];

/** Phase 23: the phone top bar's title, the same words as each screen's h1. */
function screenTitle(path: string, today: string): string {
  switch (path) {
    case '/transactions': return TERMS.tabs.transactions;
    case '/budget': return DESTINATIONS.budget.title;
    case '/budget/pdf': return BUDGET_PDF_TITLE();
    case '/planning': return TERMS.tabs.planning;
    case '/reports': return DESTINATIONS.reports.title;
    case '/transactions/review': return TO_REVIEW_UI.title;
    case '/balance': return tr('Balance by day', 'Saldo por día');
    case '/what-if': return WHATIF_TITLE;
    case '/insights': return DESTINATIONS.insights.title;
    case '/net-worth': return DESTINATIONS.netWorth.title;
    case '/ask': return DESTINATIONS.ask.title;
    case '/capture': return DESTINATIONS.capture.title;
    case '/settings': return TERMS.tabs.settings;
    case '/import': return TERMS.importStatement;
    case '/privacy': return TERMS.privacyCenter;
    case '/dev/self-test': return tr('Self-test', 'Autoprueba');
    default: return formatLongWeekdayDate(today);
  }
}

function Shell() {
  const session = useSession();
  const { today } = session;
  const { path, search, navigate } = useRouter();
  const [add, setAdd] = useState<AddPrefill | null>(null);
  const [tx, setTx] = useState<{ id: string; from?: HTMLElement | undefined; still?: boolean } | null>(null); // Phase 47: the transaction being read
  const [afford, setAfford] = useState(false);
  const [explain, setExplain] = useState<Explanation | null>(null);
  const [help, setHelp] = useState(false);
  const [more, setMore] = useState<HTMLElement | null>(null); // the ☰ it opens from
  // Phase 17: the phone top bar's round controls get liquid-glass refraction (Chromium only; inert elsewhere)
  const appbarRef = useRef<HTMLElement>(null);
  const data = useData();
  // Phase 19d: Liquid puts the glass on the round menu button and on the pill that holds Ask and Capture; Classic has none.
  // Phase 19f: Clear has the same shapes as Liquid, in a clearer material (boardui.css)
  const liquid = barStyleOf(data.settings) !== 'classic';
  const clear = barStyleOf(data.settings) === 'clear';
  useEffect(() => {
    if (!liquid) return;
    const els = [...(appbarRef.current?.querySelectorAll<HTMLElement>('.lg-surface') ?? [])];
    const cleanups = els.map((e) => attachLiquidGlass(e, clear ? CLEAR_GLASS : {}));
    return () => cleanups.forEach((c) => c());
  }, [liquid, clear]);
  const demo = session.phase.kind === 'ready' && session.phase.demo;
  // Phase 62 (review M7): a reload keeps the place in the sample, but not what was changed in it; that is said
  const toast = useToast();
  const again = demo && session.sampleAgain;
  useEffect(() => { if (again) toast({ message: tr('The page was reloaded, so the sample data started over. Changes you made to it were not kept.', 'La página se volvió a cargar y los datos de ejemplo empezaron de nuevo. Los cambios que hiciste no se guardaron.') }); }, [again, toast]);

  const ui = useMemo<UiApi>(() => ({ openAdd: (p) => setAdd(p ?? {}), openTx: (id, from) => setTx({ id, from }), openAfford: () => setAfford(true), explain: setExplain }), []);
  const anyOpen = add !== null || tx !== null || afford || explain !== null || help || more;
  // Read through a ref set during render: the listener below is re-registered only in an effect (after paint), so a key
  // pressed just after a dialog closed could still see the old "open" state and be dropped.
  const anyOpenRef = useRef(anyOpen);
  anyOpenRef.current = anyOpen;

  const onKey = useCallback(
    (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (anyOpenRef.current || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t.closest('input, textarea, select, [contenteditable]')) return;
      if (e.key === 'n' || e.key === 'N') { e.preventDefault(); setAdd({}); }
      else if (e.key === '?') { e.preventDefault(); setHelp(true); }
      else if (e.key === 'c' || e.key === 'C') { e.preventDefault(); navigate('/capture'); }
      else if (e.key === '/') { e.preventDefault(); navigate('/transactions'); setTimeout(() => document.getElementById('tx-search')?.focus(), 30); }
      else {
        const n = NAV.find((x) => x.key === e.key);
        if (n) navigate(n.to);
      }
    },
    [navigate],
  );
  useEffect(() => {
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onKey]);

  let page: ReactNode;
  if (path === '/transactions') page = <Transactions key={search} />;
  else if (path === '/transactions/review') page = <ToReview />;
  else if (path === '/budget') page = <Budget />;
  else if (path === '/budget/pdf') page = <BudgetFromPdf />;
  else if (path === '/capture') page = <CapturePage />;
  else if (path === '/planning') page = <Planning />;
  else if (path === '/balance') page = <BalanceDay />;
  else if (path === '/what-if') page = <WhatIf />;
  else if (path === '/reports') page = <Reports />;
  else if (path === '/insights') page = <Insights />;
  else if (path === '/net-worth') page = <NetWorth />;
  else if (path === '/ask') page = <Ask />;
  else if (path === '/settings') page = <Settings />;
  else if (path === '/import') page = <ImportPage />;
  else if (path === '/privacy') page = <PrivacyCenter />;
  else if (path === '/dev/self-test') page = <SelfTest />;
  else page = demo && !isPage(path) ? <NotFound /> : <Home />;

  const item = (n: (typeof NAV)[number], main = false) => (
    <Link key={n.to} to={n.to} className="nav-item">
      {main && n.to === path && <SlideMark group="nav" value={path} radius={10} className="nav-thumb" />}
      {n.icon ? <NavIcon name={n.icon} size={18} /> : <SettingsIcon size={17} strokeWidth={1.9} />} <span>{n.label}</span> <kbd aria-hidden="true">{n.key}</kbd>
    </Link>
  );
  const tab = (n: (typeof NAV)[number]) => (
    <Link key={n.to} to={n.to} className="tab" aria-label={n.label} title={n.label}>
      {n.icon && <NavIcon name={n.icon} />}
      <span className="tab-label">{n.label}</span>
    </Link>
  );
  const addButton = <button className="appbar-add" aria-label={TERMS.addTransaction} title={TERMS.addTransaction} onClick={() => setAdd({})}><Plus size={22} strokeWidth={2.2} aria-hidden /></button>;
  const inMore = ['/ask', '/capture', '/insights', '/net-worth', '/settings', '/import', '/privacy', '/dev/self-test'].includes(path);

  return (
    <UiCtx.Provider value={ui}>
      {TEST_MODE && !demo && (
        <div className="demo-banner test-banner" role="note" data-testid="test-mode-banner">
          <span>{tr(<><strong>Test mode.</strong> Fictional sample data in a separate test database. Not available in the production app.</>, <><strong>Modo de prueba.</strong> Datos de ejemplo ficticios en una base de datos de prueba aparte. No está disponible en la app de producción.</>)}</span>
          <button className="btn btn-sm btn-secondary" onClick={() => { if (window.confirm(tr('Delete the test data and start again with fresh sample data?', '¿Borrar los datos de prueba y empezar de nuevo con datos de ejemplo nuevos?'))) void session.resetTestData(); }}>{tr('Reset test data', 'Restablecer datos de prueba')}</button>
        </div>
      )}
      {demo && (
        <div className="demo-banner" role="note">
          <span>{tr(<><strong>Sample data.</strong> Nothing is saved.</>, <><strong>Datos de ejemplo.</strong> No se guarda nada.</>)}</span>
          <button className="btn btn-sm btn-secondary" onClick={session.exitDemo}>{tr('Exit demo', 'Salir del ejemplo')}</button>
        </div>
      )}
      <div className={`shell ${demo || TEST_MODE ? 'with-banner' : ''}`}>
        {/* Phase 10B: the one main action first, then the five main destinations, then the tools (a labelled group),
            then Settings, privacy and Lock at the foot, so they never compete with the destinations. */}
        <nav className="sidebar" aria-label={tr('Main', 'Principal')}>
          <div className="brand"><img src="/favicon.svg" alt="" /> {TERMS.appName}</div>
          <button className="btn btn-primary btn-block sidebar-add" onClick={() => setAdd({})}><Plus size={16} /> {TERMS.addTransaction} <kbd aria-hidden="true">N</kbd></button>
          <div className="nav-group nav-main">
            {/* one pill slides to the current destination */}
            <div className="nav-track">{NAV.slice(0, 5).map((n) => item(n, true))}</div>
          </div>
          <div className="nav-group nav-tools" role="group" aria-labelledby="nav-tools">
            <div className="nav-label" id="nav-tools">{tr('Tools', 'Herramientas')}</div>
            <Link to="/net-worth" className="nav-item"><Landmark size={17} strokeWidth={1.9} /> {DESTINATIONS.netWorth.title}</Link>
            <Link to="/insights" className="nav-item"><Lightbulb size={17} strokeWidth={1.9} /> {DESTINATIONS.insights.title}</Link>
            <Link to="/ask" className="nav-item"><MessageSquareText size={17} strokeWidth={1.9} /> {DESTINATIONS.ask.title}</Link>
            <Link to="/capture" className="nav-item"><Sparkles size={17} strokeWidth={1.9} /> {DESTINATIONS.capture.title} <kbd aria-hidden="true">C</kbd></Link>
            <Link to="/import" className="nav-item"><Upload size={17} strokeWidth={1.9} /> {TERMS.importStatement}</Link>
          </div>
          <div className="sidebar-foot">
            {item(NAV[5]!)}
            <Link to="/privacy" className="privacy-chip"><ShieldCheck size={16} /> <span>{tr('Stored only on this device, encrypted', 'Guardado solo en este dispositivo, cifrado')}</span></Link>
            {!demo && <button className="nav-item" onClick={() => session.lock('manual')}><Lock size={17} strokeWidth={1.9} /> {tr('Lock', 'Bloquear')}</button>}
          </div>
        </nav>
        <Drawer.Indent render={<main />} className="main" id="main">
          {/* Phase 23 (direction A): the phone top bar carries Add, so nothing floats over the page. Classic (the default) is
              solid: this screen's title, then Ask, More and Add. The title here is a picture of the page's own h1, which
              stays in the page (visually hidden on phones). Liquid and Clear keep their floating glass (Phase 19d): More on
              the left, Ask and Capture in one pill, then Add. */}
          {liquid ? (
            <header className="appbar appbar-liquid" aria-label="Clarity" ref={appbarRef}>
              <button className="ibtn lg-surface appbar-menu" aria-label={TERMS.tabs.more} title={TERMS.tabs.more} aria-haspopup="dialog" aria-current={inMore ? 'page' : undefined} onClick={(e) => setMore(e.currentTarget)}><Menu size={20} aria-hidden /></button>
              <div className="appbar-right">
                <div className="appbar-actions lg-surface appbar-pill">
                  <Link to="/ask" className="ibtn" aria-label={DESTINATIONS.ask.title} title={DESTINATIONS.ask.title}><MessageSquareText size={19} aria-hidden /></Link>
                  <Link to="/capture" className="ibtn" aria-label={DESTINATIONS.capture.title} title={DESTINATIONS.capture.title}><Sparkles size={19} aria-hidden /></Link>
                </div>
                {addButton}
              </div>
            </header>
          ) : (
            <header className="appbar appbar-classic" aria-label="Clarity" ref={appbarRef}>
              <span className="appbar-title" aria-hidden>{screenTitle(path, today)}</span>
              <div className="appbar-actions">
                <Link to="/ask" className="ibtn" aria-label={DESTINATIONS.ask.title} title={DESTINATIONS.ask.title}><MessageSquareText size={22} strokeWidth={1.9} aria-hidden /></Link>
                <button className="ibtn" aria-label={TERMS.tabs.more} title={TERMS.tabs.more} aria-haspopup="dialog" aria-current={inMore ? 'page' : undefined} onClick={(e) => setMore(e.currentTarget)}><Menu size={22} strokeWidth={1.9} aria-hidden /></button>
                {addButton}
              </div>
            </header>
          )}
          {/* Phase 11C: another tab's change is announced here, in the page's flow (BehindBanner) */}
          <NoticeSlot />
          {/* Each screen arrives with a short fade and rise, in CSS only (base.css `page-in`; none with reduced motion). Phase 11C:
              Motion's own fade on top of it kept the page transparent whenever its clock and the browser's differed. */}
          <div className="main-inner" key={path}>{page}</div>
        </Drawer.Indent>
      </div>

      {/* phone-width navigation: five named tabs. Solid and always there in Classic; a glass capsule with a draggable lens
          that slides away on scroll down in Liquid and Clear. Add and More are in the top bar. */}
      <TabBar
        path={path}
        label={tr('Main (compact)', 'Principal (compacta)')}
        glass={liquid}
        clear={clear}
        tabs={NAV.slice(0, 5).map((n) => ({ to: n.to, node: tab(n) }))}
        onPick={(to) => navigate(to, { soft: true })}
      />

      {/* Phase 30: a plain Add opens Quick add; anything prefilled, and an empty workspace, the full form */}
      {add !== null && Object.keys(add).length === 0 && data.accounts.some((a) => !a.archived) && path !== '/what-if'
        ? <QuickAddDialog onClose={() => setAdd(null)} onMore={setAdd} />
        : add !== null && <AddTransactionDialog prefill={add} onClose={() => { setAdd(null); setTx(null); }} fromWhatIf={path === '/what-if'}
          // Phase 47: Cancel goes back to the page Edit was on; saving or deleting closes both
          {...(tx ? { onBack: () => { setAdd(null); setTx({ ...tx, still: true }); } } : {})} />}
      {tx && add === null && <TransactionPage key={tx.id} id={tx.id} from={tx.from} still={!!tx.still} onEdit={(start) => setAdd({ editId: tx.id, ...(start ? { start } : {}) })} onClose={() => setTx(null)} />}
      {afford && <AffordDialog onClose={() => setAfford(false)} />}
      {explain && <ExplainDialog ex={explain} currency={explain.currency ?? data.settings.baseCurrency} onClose={() => setExplain(null)} />}
      {more && <MoreMenu from={more} onClose={() => setMore(null)} onLock={demo ? undefined : () => session.lock('manual')} />}
      {help && (
        <Dialog title={tr('Keyboard shortcuts', 'Atajos de teclado')} onClose={() => setHelp(false)}>
          <div className="list">
            {[
              ['N', TERMS.addTransaction], ['C', 'Clarity Capture'], ['/', tr('Search transactions', 'Buscar movimientos')], [tr('1 to 6', '1 a 6'), NAV.map((n) => n.label).join(', ')],
              ['↑ ↓', tr('Move between transactions', 'Moverte entre movimientos')], [tr('E or Enter', 'E o Enter'), tr('Edit selected transaction', 'Editar el movimiento seleccionado')], [tr('Delete', 'Eliminar'), tr('Delete selected transaction', 'Eliminar el movimiento seleccionado')],
              ['← →', tr('Move along the forecast chart (when focused)', 'Recorrer la gráfica de proyección (cuando tiene el foco)')], ['Esc', tr('Close dialog', 'Cerrar el cuadro')], ['?', tr('Show this help', 'Mostrar esta ayuda')],
            ].map(([k, d]) => (
              <div key={k} className="kv"><span>{d}</span><kbd>{k}</kbd></div>
            ))}
          </div>
        </Dialog>
      )}
    </UiCtx.Provider>
  );
}
