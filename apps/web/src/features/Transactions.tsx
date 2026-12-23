import { ArrowDown, ArrowUp, ChevronRight, ListChecks, ReceiptText, Search, SlidersHorizontal, Sparkles, Trash2, Upload } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { deleteTransactions, queryTransactions, recategorize as recategorizeOps, TO_REVIEW_UI, toReviewCount, transferSettlement } from '@clarity/data';
import { balanceAsOfDate, currencyAccountIds, excludedCurrencyAccounts, excludedCurrencyNote, historyStatus, periodTotals } from '@clarity/engine';
import { addDays, BEFORE_OPENING_BADGE, BEFORE_OPENING_REASON, endOfMonth, formatMonthYear, formatShortDate, HISTORY_ONLY_BADGE, HISTORY_ONLY_REASON, startOfMonth, TERMS, type Transaction, tr } from '@clarity/shared';
import { isFresh } from '../state/fresh';
import { NARROW, useMedia } from '../lib/media';
import { useRouter } from '../lib/router';
import { useSave, useUndo } from '../state/changes';
import { useData, useRun, useSession, useStore } from '../state/session';
import { useUi } from '../state/ui';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon } from '../ui/icons';
import { Money } from '../ui/Money';
import { useToast } from '../ui/Toast';
import { CategorySelect } from './AddTransaction';
import { Dialog } from '../ui/Dialog';
import { PageHero } from '../ui/PageHero';
import { GlassFace } from '../ui/Glass';

type Period = 'this' | 'last' | '90' | 'year' | 'all' | 'custom';
type Sort = { key: 'date' | 'merchant' | 'amount'; dir: 1 | -1 };
const PAGE = 300;

export function Transactions() {
  const data = useData();
  const { today } = useSession();
  const { store } = useStore();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
  const ui = useUi();
  const toast = useToast();
  const { navigate, search } = useRouter();
  const cur = data.settings.baseCurrency;
  // Links from Budget and Reports arrive as /transactions?category=…&from=…&to=…; from Insights (Phase 6B) with q=<payee>
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const linked = params.has('from') || params.has('category') || params.has('q');
  const colors = useMemo(() => categoryColors(data.categories), [data.categories]);

  const [q, setQ] = useState(params.get('q') ?? '');
  const [period, setPeriod] = useState<Period>(params.has('from') ? 'custom' : 'this');
  const [from, setFrom] = useState(params.get('from') ?? startOfMonth(today));
  const [to, setTo] = useState(params.get('to') ?? endOfMonth(today));
  const [accountId, setAccountId] = useState('');
  const [categoryId, setCategoryId] = useState(params.get('category') ?? '');
  const [type, setType] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const narrow = useMedia(NARROW);
  const [sort, setSort] = useState<Sort>({ key: 'date', dir: -1 });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [cursor, setCursor] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  // Phase 10C (phones): filters in a sheet, row checkboxes only in select mode
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);

  const range = useMemo((): [string, string] => {
    switch (period) {
      case 'this': return [startOfMonth(today), endOfMonth(today)];
      case 'last': { const s = startOfMonth(addDays(startOfMonth(today), -1)); return [s, endOfMonth(s)]; }
      case '90': return [addDays(today, -89), today];
      case 'year': return [`${today.slice(0, 4)}-01-01`, `${today.slice(0, 4)}-12-31`];
      case 'all': return ['0000-01-01', '9999-12-31'];
      case 'custom': return [from || '0000-01-01', to || '9999-12-31'];
    }
  }, [period, today, from, to]);

  const accounts = useMemo(() => new Map(data.accounts.map((a) => [a.id, a])), [data.accounts]);
  const categories = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories]);

  // Phase 7A: the shared search (packages/data `queryTransactions`); the web screen also searches the bank's raw description.
  const rows = useMemo(
    () => queryTransactions(data.transactions, categories, { from: range[0], to: range[1], accountId, categoryId, type, text: q, searchRawDescription: true, sort }),
    [data.transactions, range, accountId, categoryId, type, q, sort, categories],
  );

  // Totals cover recorded activity only (dated today or earlier), like Reports. Future-dated (planned)
  // rows are listed but summed separately, so the totals never include money that hasn't moved yet.
  const recordedRows = useMemo(() => rows.filter((t) => t.date <= today), [rows, today]);
  const plannedRows = useMemo(() => rows.filter((t) => t.date > today), [rows, today]);
  // Phase 8A: totals add up ONE currency: the chosen account's, otherwise the base currency. Rows in other currencies stay
  // listed (each in its own account's currency) and are named under the totals, never added or converted.
  const totalsCur = (accountId && accounts.get(accountId)?.currency) || cur;
  const scopeIds = useMemo(() => currencyAccountIds(data.accounts, totalsCur), [data.accounts, totalsCur]);
  const totals = useMemo(() => periodTotals(recordedRows, '0000-01-01', '9999-12-31', scopeIds), [recordedRows, scopeIds]);
  const plannedTotals = useMemo(() => periodTotals(plannedRows, '0000-01-01', '9999-12-31', scopeIds), [plannedRows, scopeIds]);
  const currencyNote = useMemo(() => excludedCurrencyNote(excludedCurrencyAccounts(data.accounts, rows, totalsCur, '0000-01-01', '9999-12-31', 'income_spending'), totalsCur), [data.accounts, rows, totalsCur]);
  const rowCur = (t: Transaction) => accounts.get(t.accountId)?.currency ?? cur;
  const filtered = !!q.trim() || !!accountId || !!categoryId || type !== 'all';
  const periodLabel = period === 'this' ? formatMonthYear(today) : period === 'last' ? formatMonthYear(startOfMonth(addDays(startOfMonth(today), -1))) : period === '90' ? tr('last 90 days', 'últimos 90 días') : period === 'year' ? today.slice(0, 4) : period === 'all' ? tr('all time', 'todo el tiempo') : tr(`${range[0] === '0000-01-01' ? 'start' : formatShortDate(range[0])} to ${range[1] === '9999-12-31' ? 'end' : formatShortDate(range[1])}`, `${range[0] === '0000-01-01' ? 'el inicio' : formatShortDate(range[0])} a ${range[1] === '9999-12-31' ? 'el final' : formatShortDate(range[1])}`);
  const visible = rows.slice(0, limit);
  const waiting = useMemo(() => toReviewCount(data), [data]); // Phase 22: imported, category not confirmed yet (all dates)

  const remove = async (ids: string[]) => {
    // Phase 4A.7: a card payment with recorded returns can't be deleted on its own; nothing is deleted and the reason is shown
    const r = await run((ctx) => deleteTransactions(ctx, ids.filter((id) => ctx.data.transactions.some((x) => x.id === id))), { undoLabel: tr('Delete', 'Eliminar') });
    if (r.ok) {
      setSelected(new Set());
      toast({ message: ids.length === 1 ? tr('Transaction deleted', 'Movimiento eliminado') : tr(`${ids.length} transactions deleted`, `${ids.length} movimientos eliminados`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    } else toast({ message: tr(`Nothing was deleted: ${r.errors.map((e) => e.message).join(' ')}`, `No se eliminó nada: ${r.errors.map((e) => e.message).join(' ')}`) });
  };

  const recategorize = async (cat: string | null) => {
    const ids = [...selected];
    const r = await saveNow((ctx) => recategorizeOps(ctx, ids, cat), { undoLabel: tr('Recategorize', 'Cambiar categoría') });
    if (r.ok) toast({ message: tr(`Category updated for ${ids.length}`, `Categoría actualizada en ${ids.length}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
  };

  // Keyboard: ↑/↓ to move, Enter/E to edit, Delete to delete.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || document.querySelector('[role="dialog"]')) return;
      const idx = visible.findIndex((r) => r.id === cursor);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const next = visible[Math.max(0, Math.min(visible.length - 1, idx + (e.key === 'ArrowDown' ? 1 : -1)))];
        if (next) {
          setCursor(next.id);
          // Phase 5A.3 (F1): move real keyboard focus to the row, so it is visibly focused and announced by screen
          // readers (the table row itself; on a phone-width list, the row's button)
          const el = document.querySelector<HTMLElement>(`[data-row="${next.id}"]`);
          const target = el?.tagName === 'TR' ? el : el?.querySelector<HTMLElement>('.tx-main');
          target?.focus({ preventScroll: true });
          el?.scrollIntoView({ block: 'nearest' });
        }
      } else if ((e.key === 'Enter' || e.key === 'e' || e.key === 'E') && cursor) {
        e.preventDefault();
        ui.openAdd({ editId: cursor });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && cursor) {
        e.preventDefault();
        void remove([cursor]);
      } else if (e.key === 'z' && (e.metaKey || e.ctrlKey) && store.canUndo) {
        e.preventDefault();
        void store.undo().then((l) => l && toast({ message: tr(`Undone: ${l}`, `Deshecho: ${l}`) }), (err: Error) => toast({ message: err.message, tone: 'error' }));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  });

  const header = (key: Sort['key'], label: string, right = false) => (
    <th className={right ? 'right' : ''} aria-sort={sort.key === key ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort({ key, dir: sort.key === key ? ((-sort.dir) as 1 | -1) : key === 'merchant' ? 1 : -1 })}>
        {label} {sort.key === key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
      </button>
    </th>
  );

  let lastMonth = '';
  const allChecked = visible.length > 0 && visible.every((r) => selected.has(r.id));

  const activeFilters = (period !== 'this' ? 1 : 0) + (accountId ? 1 : 0) + (categoryId ? 1 : 0) + (type !== 'all' ? 1 : 0);
  const filterControls = (
    <>
      <select className="select" value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label={tr('Period', 'Periodo')}>
        <option value="this">{tr('This month', 'Este mes')}</option>
        <option value="last">{tr('Last month', 'Mes pasado')}</option>
        <option value="90">{tr('Last 90 days', 'Últimos 90 días')}</option>
        <option value="year">{tr('This year', 'Este año')}</option>
        <option value="all">{tr('All time', 'Todo el tiempo')}</option>
        <option value="custom">{tr('Custom range', 'Rango personalizado')}</option>
      </select>
      {period === 'custom' && (
        <>
          <input className="input date-input" type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label={tr('From date', 'Fecha inicial')} />
          <input className="input date-input" type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label={tr('To date', 'Fecha final')} />
        </>
      )}
      <select className="select" value={accountId} onChange={(e) => setAccountId(e.target.value)} aria-label={tr('Account', 'Cuenta')}>
        <option value="">{tr('All accounts', 'Todas las cuentas')}</option>
        {data.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <select className="select" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} aria-label={tr('Category', 'Categoría')}>
        <option value="">{tr('All categories', 'Todas las categorías')}</option>
        <option value="__none">{tr('Uncategorized', 'Sin categoría')}</option>
        {data.categories.filter((c) => !c.archived || c.id === categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <select className="select" value={type} onChange={(e) => setType(e.target.value as typeof type)} aria-label={tr('Type', 'Tipo')}>
        <option value="all">{tr('All types', 'Todos los tipos')}</option>
        <option value="expense">{tr('Spending', 'Gastos')}</option>
        <option value="income">{tr('Income', 'Ingresos')}</option>
        <option value="transfer">{tr('Transfers', 'Transferencias')}</option>
      </select>
    </>
  );

  return (
    <div>
      {/* Phase 10C: the title, the period's totals and the actions on the brand surface; the ledger below */}
      <PageHero
        title={TERMS.tabs.transactions}
        actions={
          <>
            {linked && <button className="btn btn-secondary" onClick={() => navigate('/transactions')}>{tr('Clear filters', 'Quitar filtros')}</button>}
            <button className="btn btn-secondary hide-mobile" onClick={() => navigate('/capture')} data-testid="tx-capture"><Sparkles size={15} /> {tr('Capture', 'Capturar')}</button>
            <button className="btn btn-secondary hide-mobile" onClick={() => navigate('/import')}><Upload size={15} /> {TERMS.importStatement}</button>
            <button className="btn btn-primary hide-mobile" onClick={() => ui.openAdd()}><GlassFace />{TERMS.addTransaction} <kbd aria-hidden="true">N</kbd></button>
          </>
        }
      >
        <div className="toolbar" role="search">
          <div className="search">
            <Search size={16} />
            <input id="tx-search" className="input" placeholder={tr('Search', 'Buscar')} value={q} onChange={(e) => setQ(e.target.value)} aria-label={tr('Search transactions', 'Buscar movimientos')} />
          </div>
          {narrow ? (
            <>
              <button className="btn btn-secondary" aria-haspopup="dialog" onClick={() => setFiltersOpen(true)} data-testid="tx-filters"><SlidersHorizontal size={16} /> {tr('Filters', 'Filtros')}{activeFilters > 0 && <span className="count-badge">{activeFilters}</span>}</button>
              <button className="btn btn-secondary" aria-pressed={selecting} onClick={() => { setSelecting(!selecting); if (selecting) setSelected(new Set()); }} data-testid="tx-select"><ListChecks size={18} aria-hidden /><span className={selecting ? undefined : 'sr-only'}>{selecting ? tr('Done', 'Listo') : tr('Select', 'Seleccionar')}</span></button>
            </>
          ) : filterControls}
        </div>
        <div className="tx-totals tx-sum" data-testid="tx-totals">
          {/* Phase 23: one line for the period (its net), then what came in and went out; same figures as before */}
          <div className="tx-line"><h2>{periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1)}</h2><b className="v lead num" data-testid="tx-net"><Money cents={totals.netCents} currency={totalsCur} sign="always" /></b></div>
          <div className="tx-line sub"><span><span className="num" data-testid="tx-income"><Money cents={totals.incomeCents} currency={totalsCur} /></span> {tr('income', 'de ingresos')}, <span className="num" data-testid="tx-spending"><Money cents={totals.spendingCents} currency={totalsCur} /></span> {tr('spending', 'de gastos')}</span><span>{tr('net', 'neto')}</span></div>
          {plannedRows.length > 0 && <div className="planned" data-testid="tx-planned"><div className="k">{tr('Planned, not yet happened', 'Planeado, aún no ocurre')}</div><div className="v num"><Money cents={plannedTotals.netCents} currency={totalsCur} sign="always" /></div></div>}
          <p className="hero-sub" data-testid="tx-scope">{tr(`${recordedRows.length} recorded transaction${recordedRows.length === 1 ? '' : 's'} · ${periodLabel}${filtered ? ' · filtered' : ''} ${plannedRows.length > 0 ? ` · ${plannedRows.length} planned not included` : ''} ${totalsCur !== cur ? ` · in ${totalsCur}` : ''}`, `${recordedRows.length} movimiento${recordedRows.length === 1 ? '' : 's'} registrado${recordedRows.length === 1 ? '' : 's'} · ${periodLabel}${filtered ? ' · filtrados' : ''} ${plannedRows.length > 0 ? ` · ${plannedRows.length} planeado${plannedRows.length === 1 ? '' : 's'} no incluido${plannedRows.length === 1 ? '' : 's'}` : ''} ${totalsCur !== cur ? ` · en ${totalsCur}` : ''}`)}</p>
          {currencyNote && <p className="hero-sub" role="note" data-testid="tx-currency-note">{currencyNote}</p>}
        </div>
      </PageHero>

      {waiting > 0 && (
        <button className="banner rv-banner" onClick={() => navigate('/transactions/review')} data-testid="tx-to-review">
          <ListChecks size={18} aria-hidden />
          <span className="grow"><b>{TO_REVIEW_UI.line(waiting)}</b><span className="d">{TO_REVIEW_UI.sub}</span></span>
          <ChevronRight size={18} aria-hidden />
        </button>
      )}

      {narrow && filtersOpen && (
        <Dialog nothingToLose title={tr('Filters', 'Filtros')} onClose={() => setFiltersOpen(false)} footer={<button className="btn btn-primary" onClick={() => setFiltersOpen(false)}><GlassFace />{tr(`Show ${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'}`, `Mostrar ${rows.length} movimiento${rows.length === 1 ? '' : 's'}`)}</button>}>
          <div className="filter-sheet">{filterControls}</div>
        </Dialog>
      )}

      {selected.size > 0 && (
        <div className="banner bulk" role="region" aria-label={tr('Bulk actions', 'Acciones en grupo')}>
          <strong>{tr(`${selected.size} selected`, `${selected.size} seleccionados`)}</strong>
          <span className="grow" />
          <div className="bulk-cat"><CategorySelect value={null} onChange={(v) => void recategorize(v)} kind="expense" /></div>
          <button className="btn btn-secondary btn-sm" onClick={() => void remove([...selected])}><Trash2 size={14} /> {tr('Delete', 'Eliminar')}</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setSelected(new Set())}>{tr('Clear', 'Quitar selección')}</button>
        </div>
      )}

      <div className="card flush">
        {rows.length === 0 ? (
          <div className="empty">
            <div className="ico"><ReceiptText size={24} /></div>
            <div className="t-headline">{data.transactions.length ? tr('No transactions match these filters', 'Ningún movimiento coincide con estos filtros') : tr('No transactions yet', 'Aún no hay movimientos')}</div>
            <div className="t-callout">{data.transactions.length ? tr('Try a different period or clear the search.', 'Prueba otro periodo o borra la búsqueda.') : tr('Add your first purchase, or import a statement from your bank.', 'Agrega tu primera compra o importa un estado de cuenta de tu banco.')}</div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn btn-primary btn-sm" onClick={() => ui.openAdd()}><GlassFace />{TERMS.addTransaction}</button>
              <button className="btn btn-secondary btn-sm" onClick={() => navigate('/import')}>{TERMS.importStatement}</button>
            </div>
          </div>
        ) : (
          <div className={narrow ? 'tx-list-wrap' : 'table-wrap'}>
            {narrow ? (
              <>
                {selecting && <label className="tx-all">
                  <input type="checkbox" checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(visible.map((r) => r.id)))} />
                  {tr('Select all shown', 'Seleccionar todo lo mostrado')}
                </label>}
                <ul className="tx-list" data-testid="tx-list">
                  {visible.flatMap((t) => {
                    const out = [];
                    const m = t.date.slice(0, 7);
                    if (sort.key === 'date' && period !== 'this' && period !== 'last' && m !== lastMonth) { // one month: the line above says it
                      lastMonth = m;
                      const mt = periodTotals(rows.filter((r) => r.date.startsWith(m)), '0000-01-01', '9999-12-31', scopeIds);
                      out.push(<li key={`g${m}`} className="tx-group"><span>{formatMonthYear(`${m}-01`)}</span><span className="num">{mt.count ? <Money cents={mt.netCents} currency={totalsCur} sign="always" /> : ''}</span></li>);
                    }
                    out.push(item(t));
                    return out;
                  })}
                </ul>
              </>
            ) : (
            <table className="data" ref={tableRef}>
              <thead>
                <tr>
                  <th className="w-check"><label className="check-hit"><input type="checkbox" aria-label={tr('Select all', 'Seleccionar todo')} checked={allChecked} onChange={() => setSelected(allChecked ? new Set() : new Set(visible.map((r) => r.id)))} /></label></th>
                  {header('date', tr('Date', 'Fecha'))}
                  {header('merchant', tr('Merchant', 'Comercio'))}
                  <th className="col-cat">{tr('Category', 'Categoría')}</th>
                  <th className="col-acct">{tr('Account', 'Cuenta')}</th>
                  {header('amount', tr('Amount', 'Monto'), true)}
                </tr>
              </thead>
              <tbody>
                {visible.flatMap((t) => {
                  const out = [];
                  const m = t.date.slice(0, 7);
                  if (sort.key === 'date' && period !== 'this' && period !== 'last' && m !== lastMonth) { // one month: the line above says it
                    lastMonth = m;
                    const mt = periodTotals(rows.filter((r) => r.date.startsWith(m)), '0000-01-01', '9999-12-31', scopeIds);
                    out.push(
                      <tr key={`g${m}`} className="group">
                        <td className="w-check" />
                        <td colSpan={2}>{formatMonthYear(`${m}-01`)}</td>
                        <td className="col-cat" /><td className="col-acct" />
                        <td className="right num">{mt.count ? <Money cents={mt.netCents} currency={totalsCur} sign="always" /> : ''}</td>
                      </tr>,
                    );
                  }
                  out.push(row(t));
                  return out;
                })}
              </tbody>
            </table>
            )}
            {rows.length > limit && (
              <div className="row" style={{ justifyContent: 'center', padding: 14 }}>
                <button className="btn btn-secondary btn-sm" onClick={() => setLimit(limit + PAGE)}>{tr(`Show ${Math.min(PAGE, rows.length - limit)} more`, `Mostrar ${Math.min(PAGE, rows.length - limit)} más`)}</button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );

  function describe(t: Transaction) {
    const cat = t.categoryId ? categories.get(t.categoryId) : undefined;
    const acct = accounts.get(t.accountId);
    const other = t.transferGroupId ? data.transactions.find((x) => x.transferGroupId === t.transferGroupId && x.id !== t.id) : undefined;
    const icon = t.kind === 'transfer' ? 'transfer' : t.kind === 'adjustment' ? 'adjustment' : cat?.icon;
    const name = t.kind === 'transfer' ? `${t.amountCents < 0 ? tr('To', 'A') : tr('From', 'De')} ${other ? accounts.get(other.accountId)?.name ?? '' : ''}` : t.merchant || (t.kind === 'income' ? tr('Income', 'Ingreso') : tr('No description', 'Sin descripción'));
    const catName = t.splits?.length ? t.splits.map((x) => categories.get(x.categoryId)?.name).join(', ') : t.kind === 'transfer' ? tr('Transfer', 'Transferencia') : t.kind === 'adjustment' ? tr('Adjustment', 'Ajuste') : cat?.name ?? tr('Uncategorized', 'Sin categoría');
    const inflow = t.amountCents > 0 && t.kind !== 'transfer';
    return { cat, acct, icon, name, catName, inflow };
  }

  // (a function declaration: this code sits after the component's return, so only hoisted declarations exist)
  function toggle(id: string) {
    setSelected((prev) => { const s = new Set(prev); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  }

  // (a function declaration, like the others here: this code sits after the component's return)
  function settlement(t: Transaction) {
    return transferSettlement(t, data.transactions, data.accounts);
  }
  function badges(t: Transaction) {
    // Phase 4A.5.8 (D7): kept for history but not added to the balance again, with the reason
    const acc = data.accounts.find((a) => a.id === t.accountId);
    const hist = acc ? historyStatus(acc, t, balanceAsOfDate(acc, data.transactions)) : null;
    const reason = hist ? (hist.kind === 'included' ? HISTORY_ONLY_REASON(formatShortDate(hist.asOf)) : BEFORE_OPENING_REASON(formatShortDate(hist.asOf))) : '';
    return (
      <>
        {hist && <span className="badge" title={reason} aria-label={reason} data-testid="history-only">{hist.kind === 'included' ? `${HISTORY_ONLY_BADGE} · ${formatShortDate(hist.asOf)}` : BEFORE_OPENING_BADGE}</span>}
        {/* Phase 4A.5.14: a transfer leg says where the transfer is in its settlement; one side posting is never "posted" for both */}
        {settlement(t) ? <span className="badge warn wrap" data-testid="transfer-settlement">{settlement(t)}</span> : t.status === 'pending' && <span className="badge warn">{tr('Pending', 'Pendiente')}</span>}
        {t.kind === 'refund' && <span className="badge pos">{tr('Refund', 'Reembolso')}</span>}
        {t.kind === 'adjustment' && <span className="badge" title={t.adjustmentReason}>{tr('Adjustment', 'Ajuste')}</span>}
        {t.splits?.length ? <span className="badge">{tr('Split', 'Dividido')}</span> : null}
        {t.provenance.source === 'import' && <span className="badge hide-mobile" title={t.provenance.rawDescription}>{tr('Imported', 'Importado')}</span>}
        {t.statementMatch && <span className="badge" data-testid="statement-match" title={tr(`Matched to the statement row “${t.statementMatch.rawDescription}” on ${formatShortDate(t.statementMatch.date)}; posted then. No second transaction was added.`, `Coincide con la fila “${t.statementMatch.rawDescription}” del estado de cuenta del ${formatShortDate(t.statementMatch.date)}; se procesó entonces. No se agregó un segundo movimiento.`)}>{tr('Matched to statement', 'Coincide con el estado de cuenta')}</span>}
        {t.date > today && <span className="badge accent">{tr('Planned', 'Planeado')}</span>}
      </>
    );
  }

  /**
   * Phone row: line 1 = name (wraps, never cut) + amount; line 2 = date · category (+ badges).
   * The account is in the row's accessible description and in the edit sheet it opens.
   */
  /** Phase 10J: the category's colour fills the icon's circle (income is green; transfers and splits stay neutral). */
  function ccStyle(t: Transaction, inflow: boolean): CSSProperties | undefined {
    const c = !inflow && t.kind !== 'transfer' && !t.splits?.length && t.categoryId ? colors.get(t.categoryId) : undefined;
    return c ? ({ '--cc': c } as CSSProperties) : undefined;
  }

  /** Phase 23: the dot beside the category's name; money in is green, as its amount is. */
  function dotStyle(t: Transaction, inflow: boolean): CSSProperties | undefined {
    return inflow ? ({ '--cc': 'var(--c-positive)' } as CSSProperties) : ccStyle(t, inflow);
  }

  function item(t: Transaction) {
    const { acct, name, catName, inflow, icon } = describe(t);
    const amount = <Money cents={t.amountCents} currency={rowCur(t)} sign="always" />;
    return (
      <li key={t.id} data-row={t.id} className={['tx-item', selecting ? 'selecting' : '', isFresh(t.id) ? 'fresh' : '', t.date > today ? 'planned' : '', selected.has(t.id) ? 'selected' : ''].join(' ').trim()}>
        {selecting && (
          <label className="tx-check">
            <input type="checkbox" aria-label={tr(`Select ${name}`, `Seleccionar ${name}`)} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
          </label>
        )}
        <button className="tx-main" onClick={() => ui.openAdd({ editId: t.id })} aria-describedby={`acct-${t.id}`}>
          <span className={`cat-icon cc ${inflow ? 'inflow' : ''}`} style={ccStyle(t, inflow)} aria-hidden><CategoryIcon name={icon} size={19} /></span>
          <span className="tx-l1">
            <span className="tx-n">{name}</span>
            <span className={`tx-amt num ${inflow ? 'pos' : ''}`}>{amount}</span>
          </span>
          <span className="tx-l2">
            <span><span className="tx-when">{formatShortDate(t.date)} · </span><span className={`h12-pill ${dotStyle(t, inflow) ? '' : 'plain'}`} style={dotStyle(t, inflow)}>{catName}</span></span>
            {badges(t)}
          </span>
          <span className="sr-only" id={`acct-${t.id}`}>{tr(`Account: ${acct?.name ?? 'unknown'}. Opens details to view or edit.`, `Cuenta: ${acct?.name ?? 'desconocida'}. Abre los detalles para ver o editar.`)}</span>
        </button>
      </li>
    );
  }

  function row(t: Transaction) {
    const { cat, acct, icon, name, catName } = describe(t);
    return (
      <tr
        key={t.id}
        data-row={t.id}
        className={[isFresh(t.id) ? 'fresh' : '', t.date > today ? 'planned' : '', cursor === t.id ? 'cursor' : '', selected.has(t.id) ? 'checked' : ''].join(' ').trim() || undefined}
        // Phase 5A.3 (F1): focusable for ↑/↓ (not a Tab stop); selection is conveyed by each row's checkbox
        tabIndex={-1}
        onClick={() => setCursor(t.id)}
        onDoubleClick={() => ui.openAdd({ editId: t.id })}
      >
        <td className="w-check" onClick={(e) => e.stopPropagation()}>
          <label className="check-hit"><input type="checkbox" aria-label={tr(`Select ${name}`, `Seleccionar ${name}`)} checked={selected.has(t.id)} onChange={() => toggle(t.id)} /></label>
        </td>
        <td className="num muted" style={{ whiteSpace: 'nowrap' }}>{formatShortDate(t.date)}</td>
        <td>
          <div className="tx-name">
            <span className={`cat-icon sm cc ${t.amountCents > 0 && t.kind !== 'transfer' ? 'inflow' : ''}`} style={ccStyle(t, t.amountCents > 0 && t.kind !== 'transfer')} aria-hidden><CategoryIcon name={icon} size={15} /></span>
            <div style={{ minWidth: 0 }}>
              <div className="row" style={{ gap: 6 }}>
                <button className="btn-link" onClick={() => ui.openAdd({ editId: t.id })}>{name}</button>
                {badges(t)}
              </div>
            </div>
          </div>
        </td>
        <td className="col-cat">
          {/* Phase 13: the category as a pill (a coloured dot, body-colour text), as on Home */}
          <span className={`cat-cell h12-pill ${dotStyle(t, t.amountCents > 0 && t.kind !== 'transfer') ? '' : 'plain'}`} style={dotStyle(t, t.amountCents > 0 && t.kind !== 'transfer')}>
            {t.kind === 'transfer' || cat || t.splits?.length ? catName : <span className="faint">{tr('Uncategorized', 'Sin categoría')}</span>}
          </span>
        </td>
        <td className="muted col-acct">{acct?.name}</td>
        <td className={`right num ${t.amountCents > 0 && t.kind !== 'transfer' ? 'pos' : ''}`} style={{ fontWeight: 600 }}>
          <Money cents={t.amountCents} currency={rowCur(t)} sign="always" />
        </td>
      </tr>
    );
  }
}
