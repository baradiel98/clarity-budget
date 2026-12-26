import { Archive, ArchiveRestore, ArrowDownRight, ArrowRight, ArrowUpRight, Landmark, Pencil, Plus, Trash2 } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  closeHolding, createHolding, deleteHolding, HOUSEHOLD_UI, NET_WORTH_UI as UI, ownerFilters, setHoldingOwner, type OwnerFilter, netWorthChangeLine, netWorthDirection, netWorthView, removeHoldingValue, renameHolding, restoreHolding, setHoldingValue,
  type NetWorthGroup, type NetWorthPoint,
} from '@clarity/data';
import {
  DESTINATIONS, formatCents, formatShortDate, HOLDING_ASSET_KINDS, HOLDING_DEBT_KINDS, HOLDING_KIND_LABEL, isDebtKind, parseAmountDetailed,
  centsToDecimalString, type Holding, type HoldingKind, tr } from '@clarity/shared';
import { Link } from '../lib/router';
import { useSave, useUndo } from '../state/changes';
import { useFieldErrors } from '../lib/fieldErrors';
import { useData, useRun, useSession } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { fitChars } from '../ui/fit';
import { Money } from '../ui/Money';
import { PageHero } from '../ui/PageHero';
import { OwnerSelect } from '../ui/OwnerSelect';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../ui/Toast';
import { MovingRow, Rows } from '../ui/Unfold';

/**
 * Phase 19a (owner: "Start with net worth"): everything you own minus everything you owe. Bank accounts and cards
 * come from their balances; homes, vehicles, investments, retirement, mortgages and loans are entered by hand
 * (`holdings`). None of it changes Safe to Spend. Every figure comes from the shared `netWorthView`.
 */
export function NetWorth() {
  const data = useData();
  const { today } = useSession();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const undoable = (message: string) => toast({ message, action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
  // Phase 19b: whose net worth (offered once someone is in the household)
  const filters = useMemo(() => ownerFilters(data), [data]);
  const [picked, setPicked] = useState<OwnerFilter>('all');
  const owner: OwnerFilter = filters.some((f) => f.value === picked) ? picked : 'all';
  const ownerLabel = filters.find((f) => f.value === owner)?.label;
  const v = useMemo(() => netWorthView(data, today, owner), [data, today, owner]);
  const cur = v.currency;
  const [dialog, setDialog] = useState<{ kind: 'add' } | { kind: 'value'; holding: Holding } | null>(null);
  const holdingOf = (id: string) => data.holdings.find((h) => h.id === id)!;
  const own = v.groups.filter((g) => g.side === 'asset');
  const owe = v.groups.filter((g) => g.side === 'debt');

  const rename = (h: Holding) => {
    const n = window.prompt(tr('Rename', 'Cambiar nombre'), h.name);
    if (n && n.trim() && n.trim() !== h.name) void saveNow((ctx) => renameHolding(ctx, h.id, n), { undoLabel: tr('Rename', 'Cambiar nombre') });
  };
  const close = (h: Holding) => {
    const debt = isDebtKind(h.kind);
    if (!window.confirm(UI.closeConfirm(h.name, debt))) return false;
    void saveNow((ctx) => closeHolding(ctx, h.id), { undoLabel: UI.closeAction(debt) }).then((r) => { if (r.ok) undoable(`${UI.closeAction(debt)}: ${h.name}`); });
    return true;
  };
  const remove = (h: Holding) => {
    if (!window.confirm(UI.removeConfirm(h.name))) return false;
    void saveNow((ctx) => deleteHolding(ctx, h.id), { undoLabel: tr(`Removed ${h.name}`, `Se quitó ${h.name}`) }).then((r) => { if (r.ok) undoable(tr(`Removed ${h.name}`, `Se quitó ${h.name}`)); });
    return true;
  };

  return (
    <div>
      <PageHero
        title={DESTINATIONS.netWorth.title}
        controls={filters.length > 0 && (
          <div className="nw-filter" data-testid="nw-filter">
            <Segmented label={HOUSEHOLD_UI.filterLabel} value={owner} onChange={setPicked} options={filters} />
            {owner !== 'all' && <p className="hint" style={{ margin: 0 }} data-testid="nw-filter-note">{HOUSEHOLD_UI.filteredNote(ownerLabel!)}</p>}
          </div>
        )}
        actions={<button className="btn btn-primary btn-sm" onClick={() => setDialog({ kind: 'add' })} data-testid="nw-add"><Plus size={15} /> {UI.add}</button>}
        label={tr('Net worth summary', 'Resumen del patrimonio neto')}
      >
        <div className="hero-figure">
          <div className="k" data-testid="nw-whose">{owner === 'all' ? tr('Net worth', 'Patrimonio neto') : tr(`Net worth · ${ownerLabel}`, `Patrimonio neto · ${ownerLabel}`)}</div>
          <div className="v money" data-testid="nw-total" style={fitChars(formatCents(v.netCents, cur))}><Money cents={v.netCents} currency={cur} splitCents tone="none" /></div>
        </div>
        {/* Phase 19e: the change since the trend began, as a chip with an arrow (the words carry the meaning; the arrow and
            colour only repeat it). Until there is a trend it stays a plain line. */}
        {(() => {
          const dir = netWorthDirection(v);
          if (dir === 'none') return <p className="hero-sub" data-testid="nw-change">{netWorthChangeLine(v)}</p>;
          const Icon = dir === 'up' ? ArrowUpRight : dir === 'down' ? ArrowDownRight : ArrowRight;
          return <p className={`nw-chip ${dir}`} data-testid="nw-change" data-dir={dir}><Icon size={15} strokeWidth={2.4} aria-hidden /><span>{netWorthChangeLine(v)}</span></p>;
        })()}
        {v.trend.points.length > 1 && <NetWorthChart points={v.trend.points} currency={cur} />}
        <div className="hero-figures">
          <div><div className="k">{tr('You own', 'Lo que tienes')}</div><div className="v money" data-testid="nw-assets"><Money cents={v.assetsCents} currency={cur} tone="none" /></div></div>
          <div><div className="k">{tr('You owe', 'Lo que debes')}</div><div className="v money" data-testid="nw-debts"><Money cents={v.debtsCents} currency={cur} tone="none" /></div></div>
          <div><div className="k">{tr('Cash minus card debt', 'Efectivo menos deuda de tarjetas')}</div><div className="v money" data-testid="nw-liquid"><Money cents={v.liquidCents} currency={cur} tone="none" /></div></div>
        </div>
      </PageHero>

      <div className="stack">
        {v.otherCurrency.length > 0 && (
          <div className="callout" role="note" data-testid="currency-note">
            {UI.currencyNote(v.otherCurrency)}
          </div>
        )}
        {v.empty ? (
          <div className="card empty">
            <div className="ico"><Landmark size={24} /></div>
            <div className="t-headline">{UI.emptyTitle}</div>
            <div className="t-callout">{UI.emptyBody}</div>
            <div className="row" style={{ marginTop: 10 }}><button className="btn btn-primary btn-sm" onClick={() => setDialog({ kind: 'add' })}>{UI.add}</button></div>
          </div>
        ) : (
          <div className="grid nw-cols">
            <Side title={tr('What you own', 'Lo que tienes')} id="nw-own" total={v.assetsCents} groups={own} currency={cur} today={today} showOwner={owner === 'all'} actions={{ update: (id) => setDialog({ kind: 'value', holding: holdingOf(id) }) }} />
            <Side title={tr('What you owe', 'Lo que debes')} id="nw-owe" total={v.debtsCents} groups={owe} currency={cur} today={today} showOwner={owner === 'all'} actions={{ update: (id) => setDialog({ kind: 'value', holding: holdingOf(id) }) }} />
          </div>
        )}
        {v.closed.length > 0 && (
          <details className="card nw-closed" data-testid="nw-closed">
            <summary>{UI.closedTitle(v.closed.length)}</summary>
            <div className="list">
              <Rows>{v.closed.map((h) => (
                <MovingRow key={h.id} className="kv nw-item">
                  <div><div style={{ fontWeight: 500 }}>{h.name}</div><div className="hint">{HOLDING_KIND_LABEL[h.kind]}</div></div>
                  <div className="row">
                    <button className="icon-btn" aria-label={tr(`Restore ${h.name}`, `Restaurar ${h.name}`)} title={tr('Restore', 'Restaurar')} onClick={() => void saveNow((ctx) => restoreHolding(ctx, h.id), { undoLabel: tr('Restore', 'Restaurar') })}><ArchiveRestore size={15} /></button>
                    <button className="icon-btn" aria-label={tr(`Remove ${h.name}`, `Quitar ${h.name}`)} title={tr('Remove', 'Quitar')} onClick={() => remove(h)}><Trash2 size={15} /></button>
                  </div>
                </MovingRow>
              ))}</Rows>
            </div>
          </details>
        )}
        <p className="hint" data-testid="nw-note">
          {UI.note}
        </p>
      </div>

      {dialog?.kind === 'add' && <AddHoldingDialog onClose={() => setDialog(null)} defaultOwner={owner === 'all' || owner === 'shared' ? '' : owner} />}
      {dialog?.kind === 'value' && <ValueDialog holding={dialog.holding} onClose={() => setDialog(null)} onRename={rename} onSoldOrPaid={(h) => { if (close(h)) setDialog(null); }} onRemove={(h) => { if (remove(h)) setDialog(null); }} />}
    </div>
  );
}

interface RowActions { update: (id: string) => void }

function Side({ title, id, total, groups, currency, today, actions, showOwner }: { title: string; id: string; total: number; groups: NetWorthGroup[]; currency: string; today: string; actions: RowActions; showOwner: boolean }) {
  return (
    <section className="card nw-side" aria-labelledby={id} data-testid={id}>
      <div className="card-head"><h2 className="card-title" id={id}>{title}</h2><b className="num"><Money cents={total} currency={currency} tone="none" /></b></div>
      {groups.length === 0 && <p className="hint">{tr('Nothing yet.', 'Aún no hay nada.')}</p>}
      <Rows>{groups.map((g) => (
        <MovingRow key={g.key} className="nw-group" testId={`nw-group-${g.key}`}>
          <div className="nw-group-head"><span>{g.label}</span><span className="num"><Money cents={g.cents} currency={currency} tone="none" /></span></div>
          <div className="list">
            <Rows>{g.items.map((it) => (
              <MovingRow key={it.id} className="kv nw-item">
                <div>
                  <div style={{ fontWeight: 500 }}>{it.name} {it.archived && <span className="badge">{tr('Archived', 'Archivado')}</span>}</div>
                  {it.source === 'account' ? (
                    <div className="hint"><Link to="/settings#accounts">{tr('Account balance', 'Saldo de la cuenta')}</Link>{showOwner && it.owner && <span data-testid="nw-owner"> · {it.owner}</span>}</div>
                  ) : (
                    <div className={`hint ${it.stale ? 'warn' : ''}`}>{UI.asOf(it.asOf!, today, !!it.stale)}{showOwner && it.owner && <span data-testid="nw-owner"> · {it.owner}</span>}</div>
                  )}
                </div>
                <div className="row">
                  <span className="num" style={{ fontWeight: 600 }}><Money cents={it.cents} currency={currency} tone="none" /></span>
                  {it.source === 'holding' && <button className="btn btn-secondary btn-sm" onClick={() => actions.update(it.id)} aria-label={tr(`Update ${it.name}`, `Actualizar ${it.name}`)}>{tr('Update', 'Actualizar')}</button>}
                </div>
              </MovingRow>
            ))}</Rows>
          </div>
        </MovingRow>
      ))}</Rows>
    </section>
  );
}

function AddHoldingDialog({ onClose, defaultOwner }: { onClose: () => void; defaultOwner: string }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [name, setName] = useState('');
  const [kind, setKind] = useState<HoldingKind>('home');
  const [value, setValue] = useState('');
  const [date, setDate] = useState(today);
  const [owner, setOwner] = useState(defaultOwner);
  const readable = parseAmountDetailed(value, cur);
  const [errors, setErrors] = useFieldErrors({ value: readable.ok ? null : readable.message }, { name, kind, date, owner, value });
  const debt = isDebtKind(kind);
  const save = async () => {
    const p = parseAmountDetailed(value, cur);
    if (!p.ok) return setErrors({ value: p.message });
    const r = await run((ctx) => createHolding(ctx, { name, kind, valueCents: p.cents, date, ownerId: owner || null }), { undoLabel: debt ? tr('Add debt', 'Agregar deuda') : tr('Add asset', 'Agregar bien') });
    if (!r.ok) setErrors(Object.fromEntries(r.errors.map((e) => [e.field, e.message])));
    else onClose();
  };
  return (
    <Dialog title={UI.add} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()} data-testid="nw-save">{tr('Add', 'Agregar')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={tr('What is it?', '¿Qué es?')} error={errors.kind}>{(id) => (
          <select id={id} className="select" value={kind} onChange={(e) => setKind(e.target.value as HoldingKind)} data-testid="nw-kind">
            <optgroup label={UI.ownGroup}>{HOLDING_ASSET_KINDS.map((k) => <option key={k} value={k}>{HOLDING_KIND_LABEL[k]}</option>)}</optgroup>
            <optgroup label={UI.oweGroup}>{HOLDING_DEBT_KINDS.map((k) => <option key={k} value={k}>{HOLDING_KIND_LABEL[k]}</option>)}</optgroup>
          </select>
        )}</Field>
        <Field label={tr('Name', 'Nombre')} error={errors.name}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder={UI.placeholder[kind]} autoFocus data-testid="nw-name" />}</Field>
        <Field label={UI.valueLabel(debt)} hint={UI.valueHint(debt)} error={errors.value}>{(id) => <AmountInput id={id} value={value} onChange={setValue} currency={cur} explained={!!errors.value} data-testid="nw-value" />}</Field>
        <Field label={tr('As of', 'Al')} hint={UI.dateHint} error={errors.date}>{(id) => <input id={id} className="input" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} data-testid="nw-date" />}</Field>
        {data.people.length > 0 && <OwnerSelect value={owner} onChange={setOwner} error={errors.owner} />}
        {(errors.form ?? errors.stale) && <div className="error-text" role="alert">{errors.form ?? errors.stale}</div>}
        <div className="callout">{UI.addCallout}</div>
      </form>
    </Dialog>
  );
}

function ValueDialog({ holding, onClose, onRename, onSoldOrPaid, onRemove }: { holding: Holding; onClose: () => void; onRename: (h: Holding) => void; onSoldOrPaid: (h: Holding) => void; onRemove: (h: Holding) => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const cur = holding.currency;
  const h = data.holdings.find((x) => x.id === holding.id) ?? holding; // live: history edits show at once
  const debt = isDebtKind(h.kind);
  const last = h.values.at(-1)!;
  const [value, setValue] = useState(centsToDecimalString(last.cents, cur));
  const [date, setDate] = useState(today);
  const readable = parseAmountDetailed(value, cur);
  const [{ error = null }, setErrors] = useFieldErrors({ error: readable.ok ? null : readable.message }, { error: `${value}|${date}` });
  const setError = (error: string) => setErrors({ error });
  const save = async () => {
    const p = parseAmountDetailed(value, cur);
    if (!p.ok) return setError(p.message);
    const r = await run((ctx) => setHoldingValue(ctx, h.id, p.cents, date), { undoLabel: tr('Update value', 'Actualizar valor') });
    if (!r.ok) setError(r.errors[0]?.message ?? tr('Could not save', 'No se pudo guardar'));
    else onClose();
  };
  return (
    <Dialog title={tr(`Update ${h.name}`, `Actualizar ${h.name}`)} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()} data-testid="nw-value-save">{tr('Save', 'Guardar')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={UI.updateLabel(debt)} error={error}>{(id) => <AmountInput id={id} value={value} onChange={setValue} currency={cur} autoFocus explained={!!error} data-testid="nw-update-value" />}</Field>
        <Field label={tr('As of', 'Al')}>{(id) => <input id={id} className="input" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        {data.people.length > 0 && <OwnerSelect value={h.ownerId && data.people.some((p) => p.id === h.ownerId) ? h.ownerId : ''} onChange={(o) => void saveNow((ctx) => setHoldingOwner(ctx, h.id, o || null), { undoLabel: tr('Change owner', 'Cambiar propietario') })} hint={tr('Saved as soon as you choose.', 'Se guarda en cuanto eliges.')} />}
        <div>
          <div className="t-subhead" style={{ marginBottom: 6 }}>{tr('History', 'Historial')}</div>
          <div className="list" data-testid="nw-history">
            {[...h.values].reverse().map((x) => (
              <div key={x.date} className="kv nw-item">
                <span>{formatShortDate(x.date)}{x.date.slice(0, 4) !== today.slice(0, 4) ? `, ${x.date.slice(0, 4)}` : ''}</span>
                <div className="row">
                  <span className="num"><Money cents={x.cents} currency={cur} tone="none" /></span>
                  {h.values.length > 1 && <button type="button" className="icon-btn" aria-label={tr(`Remove the value from ${formatShortDate(x.date)}`, `Quitar el valor del ${formatShortDate(x.date)}`)} onClick={() => void saveNow((ctx) => removeHoldingValue(ctx, h.id, x.date), { undoLabel: tr('Remove value', 'Quitar valor') })}><Trash2 size={14} /></button>}
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="nw-dialog-actions">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRename(h)}><Pencil size={14} /> {tr('Rename', 'Cambiar nombre')}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSoldOrPaid(h)}><Archive size={14} /> {UI.closeAction(debt)}</button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onRemove(h)}><Trash2 size={14} /> {tr('Remove', 'Quitar')}</button>
        </div>
      </form>
    </Dialog>
  );
}

/** Net worth over time on the blue panel. Decorative to assistive tech: its label says the same in words. */
function NetWorthChart({ points, currency }: { points: NetWorthPoint[]; currency: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setW(Math.round(el.getBoundingClientRect().width));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 120, top = 10, bottom = 22, pad = 4;
  const vals = points.map((p) => p.netCents);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (lo === hi) { lo -= 1; hi += 1; }
  const x = (i: number) => pad + (i / (points.length - 1)) * (w - pad * 2);
  const y = (c: number) => top + (1 - (c - lo) / (hi - lo)) * (H - top - bottom);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.netCents).toFixed(1)}`).join(' ');
  const first = points[0]!, last = points[points.length - 1]!;
  const label = tr(`Net worth from ${formatCents(first.netCents, currency)} on ${formatShortDate(first.date)} to ${formatCents(last.netCents, currency)} today`, `Patrimonio neto de ${formatCents(first.netCents, currency)} el ${formatShortDate(first.date)} a ${formatCents(last.netCents, currency)} hoy`);
  return (
    <div className="nw-chart" ref={box} role="img" aria-label={label} data-testid="nw-chart">
      {w > 0 && (
        <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          <path className="nw-area" d={`${d} L${x(points.length - 1).toFixed(1)} ${H - bottom} L${x(0).toFixed(1)} ${H - bottom} Z`} />
          <path className="nw-line draw-in" pathLength={1} d={d} />
          <circle className="nw-dot" cx={x(points.length - 1)} cy={y(last.netCents)} r={4.5} />
          <text x={x(0)} y={H - 4} className="nw-axis">{formatShortDate(first.date)}</text>
          <text x={x(points.length - 1)} y={H - 4} className="nw-axis" textAnchor="end">{tr('Today', 'Hoy')}</text>
        </svg>
      )}
    </div>
  );
}
