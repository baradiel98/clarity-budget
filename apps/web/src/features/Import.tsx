import { AlertTriangle, CheckCircle2, CopyCheck, Download, FileUp, Link2, ListChecks, ShieldCheck, Upload } from 'lucide-react';
import { OffNote } from '../ui/OffNote';
import { DoneTick } from '../ui/DoneTick';
import { useEffect, useMemo, useRef, useState } from 'react';
import { commitImport, describeImportResult, describeImportUndo, markTransactionPosted, isLinkChoice, isStatementReturnChoice, matchOptionView, postedByMatchOf, returnRowText, rowChoiceDecision, STATEMENT_RETURN_CHOICE, statementReturnRowText, TO_REVIEW_UI, toReviewCount, undoImportBatch as undoImport, type ImportDecision, SAMPLE_STATEMENT_FILE, SAMPLE_STATEMENT_UI, sampleStatementCsv } from '@clarity/data';
import {
  checkImportFile, dataRowCount, DATE_FORMATS, findMatchCandidates, headerSignature, MATCH_WINDOWS, NO_DATA_ROWS_MESSAGE, reconcilePreview, type ImportCandidate, type ImportPreview, type ImportSettings,
} from '@clarity/import';
import { formatCents, formatShortDate, IMPORT_BUTTON, OCCURRENCE_WEAK_BADGE, OCCURRENCE_WEAK_ROW, RETURN_ROW_BADGE, STATEMENT_RETURN_LABEL, STATEMENT_RETURN_NEEDS_PAYMENT, STATEMENT_RETURN_NONE_LABEL, STATEMENT_RETURN_NOTE, STATEMENT_RETURN_TITLE, MATCH_CHOICE_TITLE, MATCH_NONE_LABEL, MATCH_SKIP_LABEL, MATCH_STALE_TITLE, MATCH_TAKEN, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, TERMS, type ColumnMapping, type DateFormat, type DecimalSeparator, type SignConvention, tr, WHY_OFF } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { downloadText, sha256Hex } from '../platform/files';
import { reloadIntoUpdate } from '../platform/update';
import { useSave } from '../state/changes';
import { useData, useRun, useSession, useStore } from '../state/session';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../ui/Toast';
import { AccountSelect, CategorySelect } from './AddTransaction';
import { ImportClient, ReaderUnavailableError, type Analysis } from './importClient';
import { Spinner } from '../ui/Spinner';

const REPEATED = () => tr('The same amount, date and description appears more than once in this file. Both are kept.', 'El mismo monto, fecha y descripción aparece más de una vez en este archivo. Se conservan ambos.');
const LINKED = () => tr('Links this row to the scheduled item so it isn\'t counted twice in your forecast', 'Vincula esta fila con el elemento programado para que no se cuente dos veces en tu pronóstico');
const STAGES = ['choose', 'map', 'review', 'done'] as const;
type Stage = (typeof STAGES)[number];
interface Row extends ImportCandidate {
  editKind: ImportDecision['kind'];
  editCategory: string | null;
  otherAccountId: string;
  linkOccurrence: boolean;
  /** Phase 4A.5.12: for a row that could be an existing transaction: the id the user picked, 'none', or undecided. */
  matchChoice: string | null;
}

export function ImportPage() {
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const run = useRun();
  const saveNow = useSave();
  const toast = useToast();
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency;
  const client = useRef<ImportClient | null>(null);
  useEffect(() => {
    client.current = new ImportClient();
    return () => client.current?.dispose();
  }, []);

  const [stage, setStage] = useState<Stage>('choose');
  const [accountId, setAccountId] = useState(data.settings.defaultAccountId ?? data.accounts.find((a) => !a.archived)?.id ?? '');
  const [file, setFile] = useState<{ name: string; hash: string } | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [hasHeader, setHasHeader] = useState(true);
  const [columns, setColumns] = useState<ColumnMapping | null>(null);
  const [dateFormat, setDateFormat] = useState<DateFormat | ''>('');
  const [decimal, setDecimal] = useState<DecimalSeparator>('.');
  const [sign, setSign] = useState<SignConvention>('as_is');
  const [signReason, setSignReason] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [applyAdj, setApplyAdj] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Phase 11B: the file being read when the statement reader turned out to be unavailable, for Try again. */
  const [unread, setUnread] = useState<File | null>(null);
  const picked = useRef<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [result, setResult] = useState<{ batchId: string; count: number } | null>(null);
  const [profileUsed, setProfileUsed] = useState(false);

  const account = data.accounts.find((a) => a.id === accountId);

  const onFailure = (e: unknown) => {
    if (!(e instanceof ReaderUnavailableError)) return setError((e as Error).message);
    // the reader held the statement, so reading starts over; nothing has been saved at this point
    setStage('choose');
    setPreview(null);
    setAnalysis(null);
    setUnread(picked.current);
  };

  const onFile = async (f: File) => {
    setError(null);
    setUnread(null);
    picked.current = f;
    if (client.current!.unavailable) client.current = new ImportClient();
    const head = await f.slice(0, 4096).text();
    const check = checkImportFile(f.name, f.size, head);
    if (!check.ok) return setError(check.reason);
    setBusy(true);
    try {
      const text = await f.text();
      const [hash, a] = await Promise.all([sha256Hex(text), client.current!.analyze(text)]);
      // Column names but no rows: say so here instead of showing an empty preview.
      if (a.guess.hasHeader && dataRowCount(a.nonBlankRows, true) === 0) return setError(NO_DATA_ROWS_MESSAGE);
      setFile({ name: f.name, hash });
      setAnalysis(a);
      const sig = headerSignature(a.guess.headers);
      const profile = a.guess.hasHeader ? data.mappingProfiles.find((p) => p.headerSignature === sig) : undefined;
      if (profile) {
        setHasHeader(profile.hasHeader);
        setColumns(profile.columns);
        setDateFormat(profile.dateFormat);
        setDecimal(profile.decimalSeparator);
        setSign(profile.signConvention);
        setSignReason(tr('Using the settings you confirmed last time for this bank’s format.', 'Se usan los ajustes que confirmaste la última vez para el formato de este banco.'));
        setProfileUsed(true);
      } else {
        setHasHeader(a.guess.hasHeader);
        setColumns(a.guess.columns);
        setDateFormat(a.guess.dateFormats.length === 1 ? a.guess.dateFormats[0]! : '');
        setDecimal(a.guess.decimalSeparator);
        setProfileUsed(false);
        if (a.guess.columns && a.guess.dateFormats[0] && account) {
          const s = await client.current!.suggestSign({ hasHeader: a.guess.hasHeader, columns: a.guess.columns, dateFormat: a.guess.dateFormats[0], decimalSeparator: a.guess.decimalSeparator }, account);
          setSign(s.convention);
          setSignReason(s.reason);
        }
      }
      setStage('map');
    } catch (e) {
      onFailure(e);
    } finally {
      setBusy(false);
    }
  };

  const toReview = async () => {
    if (!columns || !dateFormat || !account || !file) return;
    setBusy(true);
    setError(null);
    try {
      const settings: ImportSettings = { hasHeader, columns, dateFormat, decimalSeparator: decimal, signConvention: sign };
      const p = await client.current!.preview(settings, {
        account, accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions,
        importBatches: data.importBatches, fileHash: file.hash, today, categories: data.categories,
      });
      setPreview(p);
      setRows(p.candidates.map((c) => ({ ...c, editKind: c.looksLikeTransfer ? 'transfer' : c.kind, editCategory: c.categoryId, otherAccountId: c.suggestedOtherAccountId ?? '', linkOccurrence: !!c.occurrenceMatch?.strong, matchChoice: null })));
      setStage('review');
    } catch (e) {
      onFailure(e);
    } finally {
      setBusy(false);
    }
  };

  const included = rows.filter((r) => r.include);
  // Phase 4A.5.10: rows confirmed as the same transaction aren't added; their pending transaction counts as posted
  // Phase 4A.5.12: candidates are recomputed from the CURRENT data on every render (a status change elsewhere shows at
  // once); those listed when the review was built stay, so nothing disappears silently.
  const liveOf = (r: Row) => (account ? findMatchCandidates(r, account, data.transactions, { alsoIds: r.matchCandidates.map((m) => m.txId), accounts: data.accounts }) : []);
  // Phase 4A.5.17: a confirmed return adds the returned money, so it counts as a new row, not a link
  const linked = (r: Row) => isLinkChoice(r.matchChoice, liveOf(r));
  // Phase 4A.5.18: what a row confirmed as a returned card payment records (shown instead of type and category)
  const returnOf = (r: Row) => {
    // Phase 4A.8: the return of a card payment row of this same statement
    if (isStatementReturnChoice(r.matchChoice)) { const o = (r.statementReturnOf ?? []).find((x) => STATEMENT_RETURN_CHOICE(x.paymentRow) === r.matchChoice); return o ? statementReturnRowText(r, o, cur) : null; }
    const m = r.matchChoice ? liveOf(r).find((x) => x.txId === r.matchChoice && x.basis === 'return') : undefined; return m ? returnRowText(m, data) : null;
  };
  // Phase 4A.8 (N1): a row with a decision to make (existing transactions it could be, or a payment row it could return)
  const hasChoice = (r: Row) => liveOf(r).length > 0 || (r.statementReturnOf?.length ?? 0) > 0;
  // the payment row a confirmed same-statement return needs: included, as a transfer to a credit card
  const paymentRowProblem = (r: Row) => {
    if (!isStatementReturnChoice(r.matchChoice) || !r.include) return null;
    const n = Number(r.matchChoice!.slice(4));
    const p = rows.find((x) => x.rowNumber === n);
    const ok = p && p.include && p.editKind === 'transfer' && (p.matchChoice === null || p.matchChoice === 'none') && data.accounts.find((a) => a.id === p.otherAccountId)?.type === 'credit_card';
    return ok ? null : STATEMENT_RETURN_NEEDS_PAYMENT(n);
  };
  // Phase 4A.5.14: per leg; a confirmed transfer fee makes the linked leg's effect the statement amount
  const sameIds = included.filter(linked).map((r) => postedByMatchOf(r.matchChoice!, liveOf(r), r.amountCents));
  const recon = useMemo(() => (preview && account ? reconcilePreview(preview, included.filter((r) => !linked(r)), { account, transactions: data.transactions, postedByMatch: sameIds }) : null), [preview, included, account, data.transactions, JSON.stringify(sameIds)]);
  // a row linked to an existing transaction (e.g. an existing transfer) creates nothing, so it needs no other account
  const transferBlocking = included.filter((r) => r.editKind === 'transfer' && !r.otherAccountId && (r.matchChoice === null || r.matchChoice === 'none'));
  const pairBlocking = included.filter((r) => !!paymentRowProblem(r));
  const blocking = [...transferBlocking, ...pairBlocking];
  // Phase 4A.5.9: pending items that could explain the statement difference (cleared at the bank, still pending here)
  const reconPending = recon && !recon.note && recon.differenceCents !== 0 ? [...new Map([...(recon.pendingMatches ?? []).flat(), ...(recon.pendingPartial ?? [])].map((t) => [t.id, t])).values()] : [];
  // a pending item that is a candidate of a row is resolved in that row only (one place to decide)
  const rowFor = (txId: string) => rows.find((r) => liveOf(r).some((m) => m.txId === txId));
  const [reconUnrelated, setReconUnrelated] = useState(false);

  const commit = async () => {
    if (!preview || !account || !file || !columns || !dateFormat || !analysis) return;
    setBusy(true);
    let batchId = '';
    const r = await run((ctx) => {
      const res = commitImport(ctx, {
        accountId: account.id, fileName: file.name, fileHash: file.hash, parserId: 'csv', headerSignature: headerSignature(analysis.guess.headers), delimiter: analysis.delimiter,
        settings: { hasHeader, columns, dateFormat, decimalSeparator: decimal, signConvention: sign },
        decisions: included.map((x) => ({ candidate: x, kind: x.editKind, categoryId: x.editKind === 'transfer' ? null : x.editCategory, merchant: x.merchant, ...(x.otherAccountId && x.editKind === 'transfer' ? { otherAccountId: x.otherAccountId } : {}), linkOccurrence: x.linkOccurrence, ...rowChoiceDecision(x.matchChoice, liveOf(x), x.statementReturnOf) })),
        knownDuplicateIds: rows.flatMap((x) => (x.duplicate?.level === 'exact' ? [x.duplicate.txId] : [])),
        totalRows: rows.length + preview.errors.length, excludedCount: rows.length - included.length, duplicateCount: rows.filter((x) => x.duplicate).length, errorCount: preview.errors.length,
        reconciliation: recon, applyAdjustment: applyAdj && (reconPending.length === 0 || reconUnrelated), adjustmentUnrelatedToPending: reconUnrelated,
      });
      batchId = res.batch.id;
      return res.ops;
    });
    setBusy(false);
    if (!r.ok) return setError(r.errors.map((e) => e.message).join(' '));
    setResult({ batchId, count: included.length });
    setStage('done');
  };

  const [turn, setTurn] = useState({ stage, way: '' });
  if (turn.stage !== stage) setTurn({ stage, way: STAGES.indexOf(stage) > STAGES.indexOf(turn.stage) ? 'step-next' : 'step-back' });

  const setRow = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const dataRows = analysis ? dataRowCount(analysis.nonBlankRows, hasHeader) : 0;
  const colOptions = analysis ? (hasHeader ? analysis.guess.headers : analysis.guess.headers.map((_, i) => tr(`Column ${i + 1}`, `Columna ${i + 1}`))) : [];
  const ColSelect = ({ label, value, onChange, optional }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; optional?: boolean }) => (
    <Field label={label}>
      {(id) => (
        <select id={id} className="select" value={value ?? ''} onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}>
          {optional && <option value="">{tr('None', 'Ninguna')}</option>}
          {!optional && value === undefined && <option value="">{tr('Choose…', 'Elegir…')}</option>}
          {colOptions.map((h, i) => <option key={i} value={i}>{h || tr(`Column ${i + 1}`, `Columna ${i + 1}`)}</option>)}
        </select>
      )}
    </Field>
  );

  return (
    <div data-draft={busy || stage === 'map' || stage === 'review' || undefined} data-unsaved={stage === 'map' || stage === 'review' ? 'page' : undefined}>
      <div className="page-head">
        <div>
          <h1>{TERMS.importStatement}</h1>
          <div className="sub muted t-callout">{tr('Bring in a bank statement instead of typing.', 'Trae un estado de cuenta del banco en lugar de escribir.')}</div>
        </div>
        {stage !== 'choose' && stage !== 'done' && <button className="btn btn-ghost" onClick={() => { setStage('choose'); setPreview(null); setAnalysis(null); }}>{tr('Start over', 'Empezar de nuevo')}</button>}
      </div>

      <ol className="stepper" aria-label={tr('Import steps', 'Pasos de importación')}>
        {STAGES.map((st, i) => {
          const at = STAGES.indexOf(stage);
          return <li key={st} className={`step ${i === at ? 'on' : i < at ? 'done' : ''}`} aria-current={i === at ? 'step' : undefined}><span>{[tr('Choose a statement', 'Elegir un estado de cuenta'), tr('Check how it is read', 'Revisar cómo se lee'), tr('Review transactions', 'Revisar movimientos'), tr('Done', 'Listo')][i]}</span></li>;
        })}
      </ol>

      {error && <div className="callout neg" role="alert" style={{ marginBottom: 16 }}>{error}</div>}
      {unread && (
        <div className="callout warn" role="alert" style={{ marginBottom: 16 }} data-testid="import-reader-problem">
          <strong>{tr('Clarity couldn’t open its statement reader. Nothing was imported.', 'Clarity no pudo abrir su lector de estados de cuenta. No se importó nada.')}</strong>
          <p style={{ margin: '4px 0 10px' }}>{tr('This can happen after Clarity is updated in another tab, or without a connection. Reload Clarity, unlock it, then choose the file again. Transactions you already saved are not affected.', 'Puede pasar después de actualizar Clarity en otra pestaña, o sin conexión. Recarga Clarity, desbloquéalo y vuelve a elegir el archivo. Los movimientos que ya guardaste no se ven afectados.')}</p>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" onClick={() => void reloadIntoUpdate()}>{tr('Reload Clarity', 'Recargar Clarity')}</button>
            <button className="btn btn-secondary btn-sm" onClick={() => void onFile(unread)}>{tr('Try again', 'Intentar de nuevo')}</button>
          </div>
        </div>
      )}

      {/* Phase 55: the next step comes from the right, the one before from the left */}
      <div key={stage} className={turn.way}>
      {stage === 'choose' && (
        <div className="card stack">
          <Field label={tr('Import into account', 'Importar a la cuenta')}>{(id) => <AccountSelect id={id} value={accountId} onChange={setAccountId} />}</Field>
          <div
            className={`dropzone ${over ? 'over' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void onFile(f); }}
          >
            <div className="ico"><FileUp size={22} /></div>
            <p className="t-headline">{tr('Drop a CSV statement here', 'Suelta aquí un estado de cuenta CSV')}</p>
            <p className="t-callout muted">{tr('Download it from your bank\'s website (often under “Download transactions” or “Export”). Up to 10 MB.', 'Descárgalo del sitio web de tu banco (suele estar en “Descargar movimientos” o “Exportar”). Hasta 10 MB.')}</p>
            <label className="btn btn-primary" style={{ marginTop: 8 }}>
              {busy ? <><Spinner /> {tr('Reading…', 'Leyendo…')}</> : <><Upload size={15} /> {tr('Choose file', 'Elegir archivo')}</>}
              <input type="file" accept=".csv,.tsv,.txt,text/csv" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void onFile(f); e.target.value = ''; }} data-testid="import-file" />
            </label>
            {demo && (
              <div className="try-sample" data-testid="import-sample">
                <p className="t-callout"><strong>{SAMPLE_STATEMENT_UI.title}</strong> {SAMPLE_STATEMENT_UI.text}</p>
                <div className="row wrap">
                  <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void onFile(new File([sampleStatementCsv(today)], SAMPLE_STATEMENT_FILE, { type: 'text/csv' }))}>{SAMPLE_STATEMENT_UI.use}</button>
                  <button type="button" className="btn btn-ghost" onClick={() => downloadText(SAMPLE_STATEMENT_FILE, sampleStatementCsv(today), 'text/csv')}><Download size={15} aria-hidden /> {SAMPLE_STATEMENT_UI.download}</button>
                </div>
              </div>
            )}
            <p className="hint" style={{ marginTop: 14 }}>{tr('PDF, OFX/QFX and Excel statements are not supported yet.', 'Todavía no se admiten estados de cuenta en PDF, OFX/QFX ni Excel.')}</p>
          </div>
          <div className="assure">
            <div><ShieldCheck size={16} /><span><strong>{tr('Stays on this device.', 'Se queda en este dispositivo.')}</strong> {tr('The file is read here and never uploaded.', 'El archivo se lee aquí y nunca se sube.')}</span></div>
            <div><ListChecks size={16} /><span><strong>{tr('You approve every row.', 'Tú apruebas cada fila.')}</strong> {tr('Nothing is saved until you review it.', 'No se guarda nada hasta que lo revises.')}</span></div>
            <div><CopyCheck size={16} /><span><strong>{tr('Duplicates are flagged.', 'Se marcan los duplicados.')}</strong> {tr('Never assumed from the amount alone.', 'Nunca se suponen solo por el monto.')}</span></div>
          </div>
          <ImportHistory />
        </div>
      )}

      {stage === 'map' && analysis && (
        <div className="stack">
          <div className="card stack">
            <div className="row between">
              <h2 className="t-headline">{tr('Check how the file is read', 'Revisa cómo se lee el archivo')}</h2>
              {profileUsed && <span className="badge accent">{tr('Saved settings applied', 'Se aplicaron los ajustes guardados')}</span>}
            </div>
            <label className="check"><input type="checkbox" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} /> {tr('The first row contains column names', 'La primera fila tiene los nombres de las columnas')}</label>
            <div className="form-grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              <ColSelect label={tr('Date', 'Fecha')} value={columns?.date} onChange={(v) => setColumns({ ...(columns ?? { description: 0 }), date: v ?? 0 } as ColumnMapping)} />
              <ColSelect label={tr('Description', 'Descripción')} value={columns?.description} onChange={(v) => setColumns({ ...(columns ?? { date: 0 }), description: v ?? 0 } as ColumnMapping)} />
              <Field label={tr('Amounts are in', 'Los montos están en')}>
                {(id) => (
                  <select id={id} className="select" value={columns?.amount !== undefined ? 'single' : 'split'} onChange={(e) => {
                    const c = { ...(columns ?? { date: 0, description: 1 }) };
                    if (e.target.value === 'single') { delete c.debit; delete c.credit; c.amount = c.amount ?? 2; } else { delete c.amount; c.debit = c.debit ?? 2; c.credit = c.credit ?? 3; }
                    setColumns(c as ColumnMapping);
                  }}>
                    <option value="single">{tr('One column (signed)', 'Una columna (con signo)')}</option>
                    <option value="split">{tr('Separate debit and credit columns', 'Columnas separadas de cargo y abono')}</option>
                  </select>
                )}
              </Field>
              {columns?.amount !== undefined ? (
                <ColSelect label={tr('Amount', 'Monto')} value={columns.amount} onChange={(v) => setColumns({ ...columns, amount: v ?? 0 })} />
              ) : (
                <>
                  <ColSelect label={tr('Debit (money out)', 'Cargo (dinero que sale)')} value={columns?.debit} onChange={(v) => setColumns({ ...columns!, debit: v ?? 0 })} />
                  <ColSelect label={tr('Credit (money in)', 'Abono (dinero que entra)')} value={columns?.credit} onChange={(v) => setColumns({ ...columns!, credit: v ?? 0 })} />
                </>
              )}
              <ColSelect label={tr('Running balance', 'Saldo acumulado')} optional value={columns?.balance} onChange={(v) => { const c = { ...columns! }; if (v === undefined) delete c.balance; else c.balance = v; setColumns(c); }} />
              <ColSelect label={tr('Transaction ID', 'ID del movimiento')} optional value={columns?.externalId} onChange={(v) => { const c = { ...columns! }; if (v === undefined) delete c.externalId; else c.externalId = v; setColumns(c); }} />
              <Field label={tr('Date format', 'Formato de fecha')} error={!dateFormat ? (analysis.guess.dateFormats.length > 1 ? tr('These dates could be read two ways. Choose the format your bank uses.', 'Estas fechas se pueden leer de dos formas. Elige el formato que usa tu banco.') : tr('Choose the date format.', 'Elige el formato de fecha.')) : null}>
                {(id) => (
                  <select id={id} className="select" value={dateFormat} onChange={(e) => setDateFormat(e.target.value as DateFormat)} data-testid="date-format">
                    <option value="">{tr('Choose…', 'Elegir…')}</option>
                    {(analysis.guess.dateFormats.length ? analysis.guess.dateFormats : DATE_FORMATS).map((f) => <option key={f} value={f}>{f}</option>)}
                  </select>
                )}
              </Field>
              <Field label={tr('Decimal separator', 'Separador decimal')}>
                {(id) => (
                  <select id={id} className="select" value={decimal} onChange={(e) => setDecimal(e.target.value as DecimalSeparator)}>
                    <option value=".">{tr('Point (1,234.56)', 'Punto (1,234.56)')}</option>
                    <option value=",">{tr('Comma (1.234,56)', 'Coma (1.234,56)')}</option>
                  </select>
                )}
              </Field>
              <Field label={tr('Money out appears as', 'El dinero que sale aparece como')} hint={signReason}>
                {() => <Segmented label={tr('Sign convention', 'Convención de signo')} value={sign} onChange={(v) => { setSign(v); setSignReason(''); }} options={[{ value: 'as_is', label: tr('Negative', 'Negativo') }, { value: 'invert', label: tr('Positive', 'Positivo') }]} />}
              </Field>
            </div>
          </div>
          <div className="card flush">
            <div className="table-wrap" style={{ maxHeight: 320 }}>
              <table className="data">
                <thead><tr>{colOptions.map((h, i) => <th key={i}>{h || tr(`Column ${i + 1}`, `Columna ${i + 1}`)}</th>)}</tr></thead>
                <tbody>{analysis.sample.slice(hasHeader ? 1 : 0, 9).map((r, i) => <tr key={i}>{colOptions.map((_, j) => <td key={j} className="t-footnote">{r[j]}</td>)}</tr>)}</tbody>
              </table>
            </div>
          </div>
          <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
            <OffNote id="map-why" on={!columns || !dateFormat}>{!columns ? WHY_OFF.columns() : WHY_OFF.dateFormat()}</OffNote>
            {dataRows === 0 ? <span className="hint neg" role="alert">{NO_DATA_ROWS_MESSAGE}</span> : <span className="hint">{tr(`${dataRows} ${dataRows === 1 ? 'row' : 'rows'} to read`, `${dataRows} fila${dataRows === 1 ? '' : 's'} por leer`)}</span>}
            <button className="btn btn-primary" disabled={!columns || !dateFormat || busy || dataRows === 0} aria-describedby={!columns || !dateFormat ? 'map-why' : undefined} onClick={() => void toReview()} data-testid="to-review" aria-busy={busy}>{busy ? <><Spinner /> {tr('Reading…', 'Leyendo…')}</> : tr('Review transactions', 'Revisar movimientos')}</button>
          </div>
        </div>
      )}

      {stage === 'review' && preview && (
        <div className="stack">
          {preview.fileAlreadyImported && (
            <div className="callout warn" role="alert"><AlertTriangle size={14} /> {tr('This file was already imported on', 'Este archivo ya se importó el')} {new Date(preview.fileAlreadyImported.importedAt).toLocaleDateString()}{tr('. Matching rows are excluded.', '. Las filas que coinciden se excluyen.')}</div>
          )}
          {preview.truncated && <div className="callout warn">{tr('Only the first 20,000 rows were read.', 'Solo se leyeron las primeras 20,000 filas.')}</div>}
          <div className="card">
            <div className="row wrap" style={{ gap: 8 }}>
              <span className="badge accent" data-testid="import-count">{tr(`${included.length} selected`, `${included.length} seleccionadas`)}</span>
              <span className="badge">{tr(`${rows.length} rows read`, `${rows.length} filas leídas`)}</span>
              {rows.some((r) => r.duplicate) && <span className="badge warn">{tr(`${rows.filter((r) => r.duplicate).length} possible duplicates`, `${rows.filter((r) => r.duplicate).length} posibles duplicados`)}</span>}
              {rows.some((r) => r.confidence !== 'high') && <span className="badge warn">{tr(`${rows.filter((r) => r.confidence !== 'high').length} to check`, `${rows.filter((r) => r.confidence !== 'high').length} por revisar`)}</span>}
              {preview.errors.length > 0 && <span className="badge neg">{tr(`${preview.errors.length} could not be read`, `${preview.errors.length} no se pudieron leer`)}</span>}
              <span className="spacer" />
              <button className="btn btn-ghost btn-sm" onClick={() => setRows(rows.map((r) => ({ ...r, include: !(r.editKind === 'transfer' && !r.otherAccountId && !r.matchChoice) && !(hasChoice(r) && !r.matchChoice) })))}>{tr('Select all', 'Seleccionar todo')}</button>
              <button className="btn btn-ghost btn-sm" onClick={() => setRows(rows.map((r) => ({ ...r, include: false })))}>{tr('Select none', 'No seleccionar nada')}</button>
            </div>
          </div>

          <div className="card flush">
            <div className="table-wrap" style={{ maxHeight: 560 }}>
              <table className="data" data-testid="review-table">
                <thead>
                  <tr><th className="w-check" /><th>{tr('Date', 'Fecha')}</th><th>{tr('Description', 'Descripción')}</th><th>{tr('Type', 'Tipo')}</th><th>{tr('Category / account', 'Categoría / cuenta')}</th><th>{tr('Notes', 'Notas')}</th><th className="right">{tr('Amount', 'Monto')}</th></tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.rowNumber} className={r.include ? '' : 'excluded'}>
                      <td className="w-check"><input type="checkbox" aria-label={tr(`Import row ${r.rowNumber}`, `Importar la fila ${r.rowNumber}`)} checked={r.include} disabled={hasChoice(r)} title={hasChoice(r) ? tr('Choose below which transaction this is, or that it is a different one', 'Elige abajo qué movimiento es, o si es uno distinto') : undefined} onChange={(e) => setRow(i, { include: e.target.checked })} /></td>
                      <td className="num" style={{ whiteSpace: 'nowrap' }}>{formatShortDate(r.date)}</td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{r.merchant || <span className="faint">{tr('No description', 'Sin descripción')}</span>}</div>
                        {r.rawDescription !== r.merchant && <div className="hint">{r.rawDescription}</div>}
                      </td>
                      {/* Phase 4A.5.18: a row confirmed as a returned card payment has no type or category to choose */}
                      {returnOf(r) ? (
                        <td colSpan={2} data-testid={`return-kind-${r.rowNumber}`}>
                          <span className="badge accent">{RETURN_ROW_BADGE}</span>
                          <div className="hint" style={{ marginTop: 4 }}>{returnOf(r)}</div>
                        </td>
                      ) : (<>
                      <td>
                        <select className="select" style={{ height: 32, width: 120 }} value={r.editKind} aria-label={tr('Type', 'Tipo')} onChange={(e) => setRow(i, { editKind: e.target.value as Row['editKind'] })}>
                          {r.amountCents < 0 ? <option value="expense">{tr('Expense', 'Gasto')}</option> : <><option value="income">{tr('Income', 'Ingreso')}</option><option value="refund">{tr('Refund', 'Reembolso')}</option></>}
                          <option value="transfer">{tr('Transfer', 'Transferencia')}</option>
                        </select>
                      </td>
                      <td style={{ minWidth: 190 }}>
                        {r.editKind === 'transfer' ? (
                          <select className="select" style={{ height: 32 }} value={r.otherAccountId} aria-label={tr('Other account', 'Otra cuenta')} onChange={(e) => setRow(i, { otherAccountId: e.target.value, include: !!e.target.value })}>
                            <option value="">{r.amountCents < 0 ? tr('To which account?', '¿A qué cuenta?') : tr('From which account?', '¿Desde qué cuenta?')}</option>
                            {data.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                          </select>
                        ) : (
                          <div style={{ height: 32 }}><CategorySelect value={r.editCategory} onChange={(v) => setRow(i, { editCategory: v })} kind={r.editKind === 'income' ? 'income' : 'expense'} /></div>
                        )}
                      </td>
                      </>)}
                      <td style={{ maxWidth: 260 }}>
                        <div className="row wrap" style={{ gap: 4 }}>
                          {r.duplicate && <span className={`badge ${r.duplicate.level === 'exact' ? 'neg' : 'warn'}`}>{r.duplicate.level === 'exact' ? tr('Already imported', 'Ya importado') : tr('Possible duplicate', 'Posible duplicado')}</span>}
                          {r.confidence === 'low' && <span className="badge neg">{tr('Check', 'Revisar')}</span>}
                          {r.repeatInFile && <span className="badge">{tr('Repeated', 'Repetido')}</span>}
                          {r.occurrenceMatch && (
                            <label className={`badge ${r.occurrenceMatch.strong ? 'accent' : ''}`} style={{ cursor: 'pointer' }} data-testid={`occurrence-${r.rowNumber}`}>
                              <input type="checkbox" checked={r.linkOccurrence} onChange={(e) => setRow(i, { linkOccurrence: e.target.checked })} style={{ width: 12, height: 12, margin: 0 }} aria-label={tr(`Row ${r.rowNumber} pays ${r.occurrenceMatch.name}`, `La fila ${r.rowNumber} paga ${r.occurrenceMatch.name}`)} />
                              <Link2 size={11} /> {r.occurrenceMatch.strong ? r.occurrenceMatch.name : OCCURRENCE_WEAK_BADGE(r.occurrenceMatch.name)}
                            </label>
                          )}
                        </div>
                        {/* Phase 64 (review L13): what each label means, in words under it instead of a hover title */}
                        {(r.duplicate || r.reasons.length > 0 || r.repeatInFile || r.occurrenceMatch?.strong) && <div className="hint" style={{ marginTop: 4 }}>{[r.duplicate?.reason, ...r.reasons, r.repeatInFile ? REPEATED() : '', r.occurrenceMatch?.strong ? LINKED() : ''].filter(Boolean).join(' ')}</div>}
                        {/* Phase 4A.9: an amount-and-date-only suggestion is explained, never pre-selected */}
                        {r.occurrenceMatch && !r.occurrenceMatch.strong && <div className="hint" style={{ marginTop: 4 }} data-testid={`occurrence-weak-${r.rowNumber}`}>{OCCURRENCE_WEAK_ROW(r.occurrenceMatch.name, formatShortDate(r.occurrenceMatch.date ?? r.occurrenceMatch.originalDate))}</div>}
                        {hasChoice(r) && (() => {
                          const live = liveOf(r);
                          const pairs = r.statementReturnOf ?? [];
                          const views = live.map((m) => matchOptionView(m, r.amountCents, data, cur));
                          const chosen = views.find((v) => v.txId === r.matchChoice);
                          const option = (v: typeof views[number]) => {
                            // Phase 4A.5.17: a link and a return of the same payment can be in one statement; two of the same kind can't
                        const taken = rows.find((o) => o !== r && o.include && o.matchChoice === v.txId && (liveOf(o).find((m) => m.txId === v.txId)?.basis === 'return') === v.isReturn);
                            return (
                              <label key={v.txId} className="check" style={{ fontSize: 'var(--fs-xs)' }}>
                                <input type="radio" name={`match-${r.rowNumber}`} checked={r.matchChoice === v.txId} disabled={!!taken || !!v.disabledReason} onChange={() => setRow(i, { matchChoice: v.txId, include: true })} />
                                <span>{v.label}{taken ? ` (${MATCH_TAKEN(taken.rowNumber)})` : ''}{v.disabledReason && <span className="hint warn" style={{ display: 'block' }}>{v.disabledReason}</span>}</span>
                              </label>
                            );
                          };
                          return (
                            <div role="radiogroup" aria-label={tr(`Row ${r.rowNumber}: ${live.length ? MATCH_CHOICE_TITLE : STATEMENT_RETURN_TITLE}`, `Fila ${r.rowNumber}: ${live.length ? MATCH_CHOICE_TITLE : STATEMENT_RETURN_TITLE}`)} className="stack" style={{ gap: 2, marginTop: 6 }} data-testid={`match-choice-${r.rowNumber}`}>
                              <strong style={{ fontSize: 'var(--fs-xs)' }}>{live.length ? MATCH_CHOICE_TITLE : STATEMENT_RETURN_TITLE}</strong>
                              {views.filter((v) => !v.stale).map(option)}
                              {views.some((v) => v.stale) && <div className="hint warn" style={{ marginTop: 4 }} data-testid={`match-stale-${r.rowNumber}`}>{MATCH_STALE_TITLE(MATCH_WINDOWS.pending.daysAfter)}</div>}
                              {views.filter((v) => v.stale).map(option)}
                              {/* Phase 4A.8 (N1): the card payment may be in this same statement */}
                              {pairs.map((o) => (
                                <label key={`row-${o.paymentRow}`} className="check" style={{ fontSize: 'var(--fs-xs)' }}>
                                  <input type="radio" name={`match-${r.rowNumber}`} checked={r.matchChoice === STATEMENT_RETURN_CHOICE(o.paymentRow)} onChange={() => setRow(i, { matchChoice: STATEMENT_RETURN_CHOICE(o.paymentRow), include: true })} />
                                  <span>{STATEMENT_RETURN_LABEL(o.paymentRow, formatShortDate(o.date), o.rawDescription, formatCents(o.amountCents, cur, { sign: 'always' }))}</span>
                                </label>
                              ))}
                              <label className="check" style={{ fontSize: 'var(--fs-xs)' }}><input type="radio" name={`match-${r.rowNumber}`} checked={r.matchChoice === 'none'} onChange={() => setRow(i, { matchChoice: 'none', include: true })} /><span>{live.length ? MATCH_NONE_LABEL(live.length + pairs.length) : STATEMENT_RETURN_NONE_LABEL}</span></label>
                              <label className="check" style={{ fontSize: 'var(--fs-xs)' }}><input type="radio" name={`match-${r.rowNumber}`} checked={r.matchChoice === null} onChange={() => setRow(i, { matchChoice: null, include: false })} /><span>{MATCH_SKIP_LABEL}</span></label>
                              {chosen && <div className="hint" data-testid={`match-note-${r.rowNumber}`}>{chosen.note}</div>}
                              {isStatementReturnChoice(r.matchChoice) && <div className="hint" data-testid={`match-note-${r.rowNumber}`}>{STATEMENT_RETURN_NOTE(Number(r.matchChoice!.slice(4)))}</div>}
                              {paymentRowProblem(r) && <div className="hint warn" role="alert" data-testid={`pair-problem-${r.rowNumber}`}>{paymentRowProblem(r)}</div>}
                            </div>
                          );
                        })()}
                      </td>
                      <td className={`right num ${r.amountCents > 0 ? 'pos' : ''}`} style={{ fontWeight: 600 }}><Money cents={r.amountCents} currency={cur} sign="always" /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {preview.errors.length > 0 && (
            <details className="card">
              <summary className="t-headline" style={{ cursor: 'pointer' }}>{tr(`${preview.errors.length} rows could not be read (not imported)`, `${preview.errors.length} filas no se pudieron leer (no se importan)`)}</summary>
              <div className="list" style={{ marginTop: 10 }}>
                {preview.errors.map((e) => <div key={e.rowNumber} className="kv"><span className="t-footnote">{tr('Line', 'Línea')} {e.rowNumber}: <span className="faint">{e.raw}</span></span><span className="t-footnote neg">{e.reason}</span></div>)}
              </div>
            </details>
          )}

          {recon && (
            <div className="card" data-testid="reconciliation">
              <h2 className="t-headline">{tr('Balance check', 'Revisión del saldo')}</h2>
              {recon.note ? <p className="t-callout muted">{recon.note}</p> : (
                <>
                  <div className="facts" style={{ borderTop: 0, marginTop: 8, paddingTop: 0 }}>
                    <div><div className="k">{tr(`Statement balance on ${formatShortDate(recon.statementDate)}`, `Saldo del estado de cuenta al ${formatShortDate(recon.statementDate)}`)}</div><div className="v"><Money cents={recon.statementBalanceCents} currency={cur} /></div></div>
                    <div><div className="k">{tr('Clarity\'s posted balance after this import', 'Saldo procesado en Clarity después de esta importación')}</div><div className="v"><Money cents={recon.appBalanceCents} currency={cur} /></div></div>
                    <div><div className="k">{tr('Difference', 'Diferencia')}</div><div className={`v ${recon.differenceCents ? 'warn' : 'pos'}`}>{recon.differenceCents === 0 ? <><CheckCircle2 size={14} /> {tr('Matches', 'Coincide')}</> : <Money cents={recon.differenceCents} currency={cur} sign="always" />}</div></div>
                  </div>
                  {recon.runningBalanceConsistent === false && <p className="t-footnote warn">{tr('The file\'s running balance doesn\'t agree with its amounts. Check the “money out” setting.', 'El saldo acumulado del archivo no coincide con sus montos. Revisa el ajuste de “dinero que sale”.')}</p>}
                  <p className="t-footnote muted">{tr('Like the statement, this leaves out items still pending in Clarity.', 'Igual que el estado de cuenta, esto deja fuera lo que sigue pendiente en Clarity.')}</p>
                  {reconPending.length > 0 && (
                    <div className="callout warn" data-testid="import-pending-match" role="alert">
                      <strong>{PENDING_MATCH_TITLE}</strong>
                      <div className="hint">{PENDING_MATCH_NOTE}</div>
                      <ul className="warning-items with-action">
                        {reconPending.map((t) => (
                          <li key={t.id}>
                            <span>{formatShortDate(t.date)}</span>
                            <span>{tr(`${t.merchant || 'Pending'} · ${t.kind} · pending`, `${t.merchant || 'Pendiente'} · ${({ expense: 'gasto', income: 'ingreso', refund: 'reembolso', transfer: 'transferencia', adjustment: 'ajuste' } as Record<string, string>)[t.kind] ?? t.kind} · pendiente`)}</span>
                            <span className="num"><Money cents={t.amountCents} currency={cur} sign="always" /></span>
                            {rowFor(t.id) ? <span className="hint">{tr(`resolve it in row ${rowFor(t.id)!.rowNumber} above`, `resuélvelo en la fila ${rowFor(t.id)!.rowNumber} de arriba`)}</span> : <button type="button" className="btn btn-ghost btn-sm" onClick={() => void saveNow((ctx) => markTransactionPosted(ctx, t.id), { undoLabel: tr('Marked posted', 'Marcado como procesado') })} aria-label={tr(`Mark ${t.merchant || 'pending item'} posted`, `Marcar ${t.merchant || 'el elemento pendiente'} como procesado`)}>{tr('Mark posted', 'Marcar como procesado')}</button>}
                          </li>
                        ))}
                      </ul>
                      <label className="check"><input type="checkbox" checked={reconUnrelated} onChange={(e) => setReconUnrelated(e.target.checked)} data-testid="import-pending-unrelated" /><span>{PENDING_MATCH_UNRELATED}</span></label>
                    </div>
                  )}
                  {recon.differenceCents !== 0 && (
                    <label className="check" style={{ marginTop: 12 }}>
                      <input type="checkbox" checked={applyAdj && (reconPending.length === 0 || reconUnrelated)} disabled={reconPending.length > 0 && !reconUnrelated} onChange={(e) => setApplyAdj(e.target.checked)} />
                      <span>{tr('Record a balance adjustment of', 'Registrar un ajuste de saldo de')} <Money cents={recon.differenceCents} currency={cur} sign="always" /> {tr('so this account matches the statement.', 'para que esta cuenta coincida con el estado de cuenta.')} <span className="hint">{tr('Usually caused by transactions from before you started using Clarity, or rows you excluded.', 'Suele deberse a movimientos de antes de empezar a usar Clarity, o a filas que excluiste.')}</span></span>
                    </label>
                  )}
                </>
              )}
            </div>
          )}

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <OffNote id="rows-why" on={included.length === 0}>{WHY_OFF.noRows()}</OffNote>
            {transferBlocking.length > 0 && <span className="t-footnote warn">{tr(`Choose the other account for ${transferBlocking.length} transfer${transferBlocking.length > 1 ? 's' : ''}.`, `Elige la otra cuenta para ${transferBlocking.length > 1 ? `${transferBlocking.length} transferencias` : '1 transferencia'}.`)}</span>}
            {pairBlocking.length > 0 && <span className="t-footnote warn" data-testid="pair-blocking">{pairBlocking.map((r) => paymentRowProblem(r)).join(' ')}</span>}
            <button className="btn btn-primary btn-lg" disabled={busy || included.length === 0 || blocking.length > 0} aria-describedby={included.length === 0 ? 'rows-why' : undefined} onClick={() => void commit()} data-testid="commit-import" aria-busy={busy}>
              {busy && <Spinner />}{IMPORT_BUTTON(included.filter((r) => !linked(r) && !returnOf(r)).length, included.filter(linked).length, included.filter((r) => !!returnOf(r)).length)}
            </button>
          </div>
        </div>
      )}

      {stage === 'done' && result && (
        <div className="card empty" data-testid="import-done">
          <div className="ico" style={{ background: 'var(--c-positive-soft)', color: 'var(--c-positive)' }}><DoneTick size={26} /></div>
          <div className="t-title2">{tr('Import complete', 'Importación completa')}</div>
          {(() => { const b = data.importBatches.find((x) => x.id === result.batchId); return b ? <div className="t-callout" data-testid="import-result">{describeImportResult(b)}</div> : null; })()}
          <div className="t-callout">{tr('Your balances and forecast are updated. The statement file was not kept.', 'Tus saldos y tu pronóstico están actualizados. El archivo del estado de cuenta no se guardó.')}</div>
          <div className="row" style={{ marginTop: 8 }}>
            <button className="btn btn-secondary" onClick={async () => { const msg = describeImportUndo(data, result.batchId); const r = await run((ctx) => undoImport(ctx, result.batchId)); if (r.ok) { toast({ message: msg }); setStage('choose'); } else toast({ message: r.errors.map((e) => e.message).join(' ') }); }}>{tr('Undo import', 'Deshacer importación')}</button>
            {/* Phase 22: the next step is the suggested categories, when this import left any to confirm */}
            <button className={`btn ${toReviewCount(data, result.batchId) ? 'btn-secondary' : 'btn-primary'}`} onClick={() => navigate('/transactions')}>{tr('View transactions', 'Ver movimientos')}</button>
            {toReviewCount(data, result.batchId) > 0 && <button className="btn btn-primary" onClick={() => navigate('/transactions/review')} data-testid="import-review-categories">{TO_REVIEW_UI.openCategories}</button>}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}


export function ImportHistory({ heading = true }: { heading?: boolean }) {
  const data = useData();
  const run = useRun();
  const toast = useToast();
  const batches = [...data.importBatches].sort((a, b) => b.importedAt - a.importedAt);
  if (batches.length === 0) return null;
  return (
    <div>
      {heading && <h3 className="t-headline" style={{ marginTop: 8 }}>{tr('Import history', 'Historial de importaciones')}</h3>}
      <div className="list">
        {batches.map((b) => (
          <div key={b.id} className="kv">
            <div>
              <div className="t-callout" style={{ fontWeight: 500 }}>{b.fileName} {b.undoneAt && <span className="badge">{tr('Undone', 'Deshecha')}</span>}</div>
              <div className="hint">{tr(`${new Date(b.importedAt).toLocaleString()} · ${data.accounts.find((a) => a.id === b.accountId)?.name} · ${describeImportResult(b)} · ${b.counts.excluded} excluded, ${b.counts.errors} unreadable`, `${new Date(b.importedAt).toLocaleString()} · ${data.accounts.find((a) => a.id === b.accountId)?.name} · ${describeImportResult(b)} · ${b.counts.excluded} excluidas, ${b.counts.errors} ilegibles`)}</div>
            </div>
            {!b.undoneAt && <button className="btn btn-secondary btn-sm" onClick={async () => { const msg = describeImportUndo(data, b.id); const r = await run((ctx) => undoImport(ctx, b.id)); toast({ message: r.ok ? msg : r.errors.map((e) => e.message).join(' ') }); }}>{tr('Undo', 'Deshacer')}</button>}
          </div>
        ))}
      </div>
    </div>
  );
}
