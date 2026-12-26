import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import * as ExpoCrypto from 'expo-crypto';
import { commitImport, describeImportResult, describeImportUndo, markTransactionPosted, isLinkChoice, isStatementReturnChoice, matchOptionView, postedByMatchOf, returnRowText, rowChoiceDecision, STATEMENT_RETURN_CHOICE, statementReturnRowText, TO_REVIEW_UI, toReviewCount, undoImportBatch, type ImportDecision, SAMPLE_STATEMENT_FILE, SAMPLE_STATEMENT_UI, sampleStatementCsv } from '@clarity/data';
import {
  buildPreview, checkImportFile, findMatchCandidates, csvParser, MATCH_WINDOWS, dataRowCount, guessMapping, headerSignature, NO_DATA_ROWS_MESSAGE, nonBlankRowCount, reconcilePreview, suggestSignConvention, type ImportCandidate, type ImportPreview,
  type MappingGuess, type RawTable,
} from '@clarity/import';
import { formatCents, formatShortDate, IMPORT_BUTTON, OCCURRENCE_WEAK_ROW, RETURN_ROW_BADGE, STATEMENT_RETURN_LABEL, STATEMENT_RETURN_NEEDS_PAYMENT, STATEMENT_RETURN_NONE_LABEL, STATEMENT_RETURN_NOTE, STATEMENT_RETURN_TITLE, MATCH_CHOICE_TITLE, MATCH_NONE_LABEL, MATCH_SKIP_LABEL, MATCH_STALE_TITLE, MATCH_TAKEN, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, TERMS, type DateFormat, type DecimalSeparator, type SignConvention, tr, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../src/ui/OffNote';
import { Check } from '../src/features/Welcome';
import { pickTextFile, type PickedFile } from '../src/platform/files';
import { useLeaveGuard } from '../src/ui/useLeaveGuard';
import { useSave } from '../src/state/changes';
import { useData, useRun, useSession, useStore } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { Field } from '../src/ui/Field';
import { Money } from '../src/ui/Money';
import { Segmented } from '../src/ui/Segmented';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { DoneTick } from '../src/ui/DoneTick';
import { space, useTheme } from '../src/ui/theme';
import { Arrive, Unfold } from '../src/ui/Unfold';
import { useToast } from '../src/ui/Toast';
import { Chip } from './add';

const STAGES = ['choose', 'map', 'review', 'done'] as const;

interface Row extends ImportCandidate {
  editKind: ImportDecision['kind'];
  editCategory: string | null;
  otherAccountId: string;
  linkOccurrence: boolean;
  expanded: boolean;
  /** Phase 4A.5.12: for a row that could be an existing transaction: the id the user picked, 'none', or undecided. */
  matchChoice: string | null;
}

/** Phase 22 fix: the row's type was shown as its stored English word in Spanish too. */
const kindWord = (k: ImportDecision['kind']): string => ({ expense: tr('expense', 'gasto'), income: tr('income', 'ingreso'), refund: tr('refund', 'reembolso'), transfer: tr('transfer', 'transferencia') })[k];

export default function ImportScreen() {
  const data = useData();
  const { today } = useSession();
  const { demo } = useStore();
  const run = useRun();
  const saveNow = useSave();
  const toast = useToast();
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  const [stage, setStage] = useState<(typeof STAGES)[number]>('choose');
  const [accountId, setAccountId] = useState(data.settings.defaultAccountId ?? data.accounts.find((a) => !a.archived)?.id ?? '');
  const [file, setFile] = useState<{ name: string; hash: string; table: RawTable; guess: MappingGuess } | null>(null);
  const [dateFormat, setDateFormat] = useState<DateFormat | ''>('');
  const [decimal, setDecimal] = useState<DecimalSeparator>('.');
  const [sign, setSign] = useState<SignConvention>('as_is');
  const [signReason, setSignReason] = useState('');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [applyAdj, setApplyAdj] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  useLeaveGuard(stage === 'map' || stage === 'review');
  const account = data.accounts.find((a) => a.id === accountId);

  const choose = async (sample?: PickedFile) => {
    setError(null);
    const f = sample ?? await pickTextFile(['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel', '*/*']);
    if (!f) return;
    const check = checkImportFile(f.name, f.size || f.text.length, f.text.slice(0, 4096));
    if (!check.ok) return setError(check.reason);
    setBusy(true);
    setTimeout(async () => {
      try {
        const table = csvParser.parse(f.text);
        const guess = guessMapping(table);
        if (guess.hasHeader && dataRowCount(nonBlankRowCount(table.rows), true) === 0) throw new Error(NO_DATA_ROWS_MESSAGE);
        if (!guess.columns) throw new Error(guess.problems.join(' ') || tr('Could not read the columns in this file.', 'No se pudieron leer las columnas de este archivo.'));
        const hash = await ExpoCrypto.digestStringAsync(ExpoCrypto.CryptoDigestAlgorithm.SHA256, f.text);
        const profile = guess.hasHeader ? data.mappingProfiles.find((p) => p.headerSignature === headerSignature(guess.headers)) : undefined;
        if (profile) {
          setDateFormat(profile.dateFormat);
          setDecimal(profile.decimalSeparator);
          setSign(profile.signConvention);
          setSignReason(tr('Using the settings you confirmed last time for this format.', 'Se usa la configuración que confirmaste la última vez para este formato.'));
        } else {
          setDateFormat(guess.dateFormats.length === 1 ? guess.dateFormats[0]! : '');
          setDecimal(guess.decimalSeparator);
          if (guess.dateFormats[0] && account) {
            const sg = suggestSignConvention(table, { hasHeader: guess.hasHeader, columns: guess.columns, dateFormat: guess.dateFormats[0], decimalSeparator: guess.decimalSeparator }, account);
            setSign(sg.convention);
            setSignReason(sg.reason);
          }
        }
        setFile({ name: f.name, hash, table, guess });
        setStage('map');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    }, 10);
  };

  const review = () => {
    if (!file || !dateFormat || !account || !file.guess.columns) return;
    setBusy(true);
    setTimeout(() => {
      try {
        const p = buildPreview(file.table, { hasHeader: file.guess.hasHeader, columns: file.guess.columns!, dateFormat, decimalSeparator: decimal, signConvention: sign }, {
          account, accounts: data.accounts, transactions: data.transactions, recurring: data.recurring, exceptions: data.exceptions, importBatches: data.importBatches, fileHash: file.hash, today, categories: data.categories,
        });
        setPreview(p);
        setRows(p.candidates.map((x) => ({ ...x, editKind: x.looksLikeTransfer ? 'transfer' : x.kind, editCategory: x.categoryId, otherAccountId: x.suggestedOtherAccountId ?? '', linkOccurrence: !!x.occurrenceMatch?.strong, expanded: false, matchChoice: null })));
        setStage('review');
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setBusy(false);
      }
    }, 10);
  };

  const included = rows.filter((r) => r.include);
  // Phase 4A.5.10: rows confirmed as the same transaction aren't added; their pending transaction counts as posted
  // Phase 4A.5.12: candidates recomputed from the CURRENT data (same rules as web and the data layer)
  const liveOf = (r: Row) => (account ? findMatchCandidates(r, account, data.transactions, { alsoIds: r.matchCandidates.map((m) => m.txId), accounts: data.accounts }) : []);
  // Phase 4A.5.17: a confirmed return adds the returned money, so it counts as a new row, not a link
  const linked = (r: Row) => isLinkChoice(r.matchChoice, liveOf(r));
  const returnOf = (r: Row) => {
    // Phase 4A.8: the return of a card payment row of this same statement
    if (isStatementReturnChoice(r.matchChoice)) { const o = (r.statementReturnOf ?? []).find((x) => STATEMENT_RETURN_CHOICE(x.paymentRow) === r.matchChoice); return o ? statementReturnRowText(r, o, cur) : null; }
    const m = r.matchChoice ? liveOf(r).find((x) => x.txId === r.matchChoice && x.basis === 'return') : undefined; return m ? returnRowText(m, data) : null;
  };
  // Phase 4A.8 (N1): same rules as the web review
  const hasChoice = (r: Row) => liveOf(r).length > 0 || (r.statementReturnOf?.length ?? 0) > 0;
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
  const blocking = included.filter((r) => r.editKind === 'transfer' && !r.otherAccountId && (r.matchChoice === null || r.matchChoice === 'none')).length;
  const pairBlocking = included.filter((r) => !!paymentRowProblem(r));
  const rowFor = (txId: string) => rows.find((r) => liveOf(r).some((m) => m.txId === txId));
  // Phase 4A.5.9: pending items that could explain the statement difference (cleared at the bank, still pending here)
  const reconPending = recon && !recon.note && recon.differenceCents !== 0 ? [...new Map([...(recon.pendingMatches ?? []).flat(), ...(recon.pendingPartial ?? [])].map((t) => [t.id, t])).values()] : [];
  const [reconUnrelated, setReconUnrelated] = useState(false);
  const [turn, setTurn] = useState({ stage, way: 0 });
  if (turn.stage !== stage) setTurn({ stage, way: STAGES.indexOf(stage) > STAGES.indexOf(turn.stage) ? 14 : -14 });
  const setRow = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const commit = async () => {
    if (!preview || !file || !account || !dateFormat) return;
    setBusy(true);
    let id = '';
    const r = await run((ctx) => {
      const res = commitImport(ctx, {
        accountId: account.id, fileName: file.name, fileHash: file.hash, parserId: 'csv', headerSignature: headerSignature(file.guess.headers), delimiter: file.table.delimiter,
        settings: { hasHeader: file.guess.hasHeader, columns: file.guess.columns!, dateFormat, decimalSeparator: decimal, signConvention: sign },
        decisions: included.map((x) => ({ candidate: x, kind: x.editKind, categoryId: x.editKind === 'transfer' ? null : x.editCategory, merchant: x.merchant, ...(x.otherAccountId && x.editKind === 'transfer' ? { otherAccountId: x.otherAccountId } : {}), linkOccurrence: x.linkOccurrence, ...rowChoiceDecision(x.matchChoice, liveOf(x), x.statementReturnOf) })),
        knownDuplicateIds: rows.flatMap((x) => (x.duplicate?.level === 'exact' ? [x.duplicate.txId] : [])),
        totalRows: rows.length + preview.errors.length, excludedCount: rows.length - included.length, duplicateCount: rows.filter((x) => x.duplicate).length, errorCount: preview.errors.length,
        reconciliation: recon, applyAdjustment: applyAdj && (reconPending.length === 0 || reconUnrelated), adjustmentUnrelatedToPending: reconUnrelated,
      });
      id = res.batch.id;
      return res.ops;
    });
    setBusy(false);
    if (!r.ok) return setError(r.errors.map((e) => e.message).join(' '));
    setBatchId(id);
    setStage('done');
  };

  return (
    <SubScreen title={TERMS.importStatement} backLabel={null}>
      <T variant="footnote" color="textSecondary">{tr('Read on this phone only. The file is never uploaded or kept. Only the transactions you approve are saved, encrypted.', 'Se lee solo en este teléfono. El archivo nunca se sube ni se guarda. Solo se guardan, cifrados, los movimientos que apruebes.')}</T>
      {error && <T color="negative" accessibilityRole="alert">{error}</T>}
      {busy && <ActivityIndicator />}

      {/* Phase 55: the next step comes from the right, the one before from the left; the first is simply there */}
      <Turn key={stage} way={turn.way}>
      {stage === 'choose' && (
        <Card>
          <Field label={tr('Import into', 'Importar a')}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {data.accounts.filter((a) => !a.archived).map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}
            </ScrollView>
          </Field>
          <View style={{ marginTop: 14, gap: 8 }}>
            <Button title={tr('Choose CSV file', 'Elegir archivo CSV')} onPress={() => void choose()} disabled={busy} />
            <T variant="caption" color="textTertiary">{tr('Download a CSV export from your bank\'s app or website, then pick it from Files or Downloads. PDF, OFX/QFX and Excel are not supported yet.', 'Descarga una exportación CSV desde la app o el sitio web de tu banco y elígela desde Archivos o Descargas. Aún no se admiten PDF, OFX/QFX ni Excel.')}</T>
          </View>
        </Card>
      )}
      {stage === 'choose' && demo && (
        <Card title={SAMPLE_STATEMENT_UI.title} testID="import-sample">
          <T color="textSecondary" style={{ marginBottom: 12 }}>{SAMPLE_STATEMENT_UI.text}</T>
          <Button kind="secondary" title={SAMPLE_STATEMENT_UI.use} disabled={busy} testID="import-sample-use" onPress={() => { const text = sampleStatementCsv(today); void choose({ name: SAMPLE_STATEMENT_FILE, text, size: text.length }); }} />
        </Card>
      )}

      {stage === 'map' && file && (
        <Card title={tr('Check how the file is read', 'Revisa cómo se lee el archivo')}>
          <View style={{ gap: 14 }}>
            <T variant="footnote" color="textSecondary">{tr(`Columns: ${columnSummary(file.guess)}`, `Columnas: ${columnSummary(file.guess)}`)}</T>
            <Field label={tr('Date format', 'Formato de fecha')} error={!dateFormat ? tr('These dates could be read two ways. Choose the format your bank uses.', 'Estas fechas se pueden leer de dos formas. Elige el formato que usa tu banco.') : null}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(file.guess.dateFormats.length ? file.guess.dateFormats : (['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'] as DateFormat[])).map((f) => <Chip key={f} label={f} on={dateFormat === f} onPress={() => setDateFormat(f)} />)}
              </View>
            </Field>
            <Field label={tr('Decimal separator', 'Separador decimal')}><Segmented label={tr('Decimal separator', 'Separador decimal')} value={decimal} onChange={setDecimal} options={[{ value: '.', label: '1,234.56' }, { value: ',', label: '1.234,56' }]} /></Field>
            <Field label={tr('Money out appears as', 'El dinero que sale aparece como')} hint={signReason}><Segmented label={tr('Sign convention', 'Convención de signo')} value={sign} onChange={(v) => { setSign(v); setSignReason(''); }} options={[{ value: 'as_is', label: tr('Negative', 'Negativo') }, { value: 'invert', label: tr('Positive', 'Positivo') }]} /></Field>
            <OffNote on={!dateFormat} testID="map-why" align="center">{WHY_OFF.dateFormat()}</OffNote>
            <Button title={tr('Review transactions', 'Revisar movimientos')} disabled={!dateFormat || busy} onPress={review} />
          </View>
        </Card>
      )}

      {stage === 'review' && preview && (
        <>
          {preview.fileAlreadyImported && <T color="warning">{tr('This file was already imported. Matching rows are not selected.', 'Este archivo ya se importó. Las filas que coinciden no están seleccionadas.')}</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Badge label={tr(`${included.length} selected`, `${included.length} seleccionadas`)} tone="accent" />
            <Badge label={tr(`${rows.length} rows`, `${rows.length} filas`)} />
            {rows.some((r) => r.duplicate) && <Badge label={tr(`${rows.filter((r) => r.duplicate).length} possible duplicates`, `${rows.filter((r) => r.duplicate).length} posibles duplicados`)} tone="warn" />}
            {preview.errors.length > 0 && <Badge label={tr(`${preview.errors.length} unreadable`, `${preview.errors.length} ilegibles`)} tone="neg" />}
          </View>
          <Card>
            {rows.map((r, i) => (
              <View key={r.rowNumber} style={{ borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: c.border, paddingVertical: 10, opacity: r.include ? 1 : 0.55 }}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: r.include }} onPress={() => { if (!hasChoice(r)) setRow(i, { include: !r.include }); }} accessibilityHint={hasChoice(r) ? tr('Choose below which transaction this is, or that it is a different one', 'Elige abajo qué movimiento es, o si es uno distinto') : undefined} onLongPress={() => setRow(i, { expanded: !r.expanded })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: r.include ? c.accent : c.borderStrong, backgroundColor: r.include ? c.accent : 'transparent' }} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1} style={{ fontFamily: 'Inter_500Medium' }}>{r.merchant || r.rawDescription || tr('No description', 'Sin descripción')}</T>
                    <T variant="caption" color="textTertiary">{formatShortDate(r.date)} · {kindWord(r.editKind)}{r.editCategory ? ` · ${data.categories.find((x) => x.id === r.editCategory)?.name ?? ''}` : ''}</T>
                  </View>
                  <Money cents={r.amountCents} currency={cur} sign="always" color={r.amountCents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
                </Pressable>
                {(r.duplicate || r.reasons.length > 0 || r.occurrenceMatch || hasChoice(r)) && (
                  <View style={{ marginLeft: 32, marginTop: 4, gap: 4 }}>
                    {r.duplicate && <Badge label={r.duplicate.level === 'exact' ? tr('Already imported', 'Ya importado') : tr('Possible duplicate', 'Posible duplicado')} tone={r.duplicate.level === 'exact' ? 'neg' : 'warn'} />}
                    {r.occurrenceMatch && <Check label={tr(`Pays ${r.occurrenceMatch.name}${r.occurrenceMatch.strong ? '' : '?'}`, `Paga ${r.occurrenceMatch.name}${r.occurrenceMatch.strong ? '' : '?'}`)} value={r.linkOccurrence} onChange={(v) => setRow(i, { linkOccurrence: v })} />}
                    {r.occurrenceMatch && !r.occurrenceMatch.strong && <T variant="caption" color="textSecondary" testID={`occurrence-weak-${r.rowNumber}`}>{OCCURRENCE_WEAK_ROW(r.occurrenceMatch.name, formatShortDate(r.occurrenceMatch.date ?? r.occurrenceMatch.originalDate))}</T>}
                    <T variant="caption" color="textSecondary">{[r.duplicate?.reason, ...r.reasons].filter(Boolean).join(' ')}</T>
                    {hasChoice(r) && (() => {
                      const live = liveOf(r);
                      const pairs = r.statementReturnOf ?? [];
                      const views = live.map((m) => matchOptionView(m, r.amountCents, data, cur));
                      const chosen = views.find((v) => v.txId === r.matchChoice);
                      const option = (v: typeof views[number]) => {
                        // Phase 4A.5.17: a link and a return of the same payment can be in one statement; two of the same kind can't
                        const taken = rows.find((o) => o !== r && o.include && o.matchChoice === v.txId && (liveOf(o).find((m) => m.txId === v.txId)?.basis === 'return') === v.isReturn);
                        return (
                          <View key={v.txId}>
                            <Check label={`${v.label}${taken ? ` (${MATCH_TAKEN(taken.rowNumber)})` : ''}`} value={r.matchChoice === v.txId} onChange={() => { if (!taken && !v.disabledReason) setRow(i, { matchChoice: v.txId, include: true }); }} />
                            {v.disabledReason && <T variant="caption" color="warning">{v.disabledReason}</T>}
                          </View>
                        );
                      };
                      return (
                        <View accessibilityRole="radiogroup" testID={`match-choice-${r.rowNumber}`} style={{ gap: 6 }}>
                          <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{live.length ? MATCH_CHOICE_TITLE : STATEMENT_RETURN_TITLE}</T>
                          {views.filter((v) => !v.stale).map(option)}
                          {views.some((v) => v.stale) && <T variant="caption" color="warning" testID={`match-stale-${r.rowNumber}`}>{MATCH_STALE_TITLE(MATCH_WINDOWS.pending.daysAfter)}</T>}
                          {views.filter((v) => v.stale).map(option)}
                          {pairs.map((o) => <Check key={`row-${o.paymentRow}`} label={STATEMENT_RETURN_LABEL(o.paymentRow, formatShortDate(o.date), o.rawDescription, formatCents(o.amountCents, cur, { sign: 'always' }))} value={r.matchChoice === STATEMENT_RETURN_CHOICE(o.paymentRow)} onChange={() => setRow(i, { matchChoice: STATEMENT_RETURN_CHOICE(o.paymentRow), include: true })} />)}
                          <Check label={live.length ? MATCH_NONE_LABEL(live.length + pairs.length) : STATEMENT_RETURN_NONE_LABEL} value={r.matchChoice === 'none'} onChange={() => setRow(i, { matchChoice: 'none', include: true })} />
                          <Check label={MATCH_SKIP_LABEL} value={r.matchChoice === null} onChange={() => setRow(i, { matchChoice: null, include: false })} />
                          {chosen && <T variant="caption" color="textSecondary" testID={`match-note-${r.rowNumber}`}>{chosen.note}</T>}
                          {isStatementReturnChoice(r.matchChoice) && <T variant="caption" color="textSecondary" testID={`match-note-${r.rowNumber}`}>{STATEMENT_RETURN_NOTE(Number(r.matchChoice!.slice(4)))}</T>}
                          {paymentRowProblem(r) && <T variant="caption" color="warning" testID={`pair-problem-${r.rowNumber}`}>{paymentRowProblem(r)}</T>}
                        </View>
                      );
                    })()}
                  </View>
                )}
                {/* Phase 4A.5.18: a row confirmed as a returned card payment has no type or category to choose */}
                {returnOf(r) ? <T variant="caption" color="textSecondary" testID={`return-kind-${r.rowNumber}`} style={{ marginLeft: 32, marginTop: 4 }}>{RETURN_ROW_BADGE}: {returnOf(r)}</T> : <Pressable onPress={() => setRow(i, { expanded: !r.expanded })} accessibilityRole="button" style={{ marginLeft: 32, marginTop: 4 }}><T variant="caption" color="accent">{r.expanded ? tr('Done', 'Listo') : tr('Change type or category', 'Cambiar tipo o categoría')}</T></Pressable>}
                <Unfold open={r.expanded && !returnOf(r)}>{() => (
                  <View style={{ marginLeft: 32, marginTop: 8, gap: 8 }}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {(r.amountCents < 0 ? (['expense', 'transfer'] as const) : (['income', 'refund', 'transfer'] as const)).map((k) => <Chip key={k} label={kindWord(k)} on={r.editKind === k} onPress={() => setRow(i, { editKind: k })} />)}
                    </ScrollView>
                    {r.editKind === 'transfer' ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {data.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <Chip key={a.id} label={`${r.amountCents < 0 ? tr('To', 'A') : tr('From', 'De')} ${a.name}`} on={r.otherAccountId === a.id} onPress={() => setRow(i, { otherAccountId: a.id, include: true })} />)}
                      </ScrollView>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {data.categories.filter((x) => !x.archived && x.kind === (r.editKind === 'income' ? 'income' : 'expense')).map((x) => <Chip key={x.id} label={x.name} on={r.editCategory === x.id} onPress={() => setRow(i, { editCategory: x.id })} />)}
                      </ScrollView>
                    )}
                  </View>
                )}</Unfold>
              </View>
            ))}
          </Card>
          {preview.errors.length > 0 && (
            <Card title={tr('Could not be read (not imported)', 'No se pudo leer (no se importó)')}>
              {preview.errors.map((e) => <T key={e.rowNumber} variant="footnote" color="textSecondary">{tr(`Line ${e.rowNumber}: ${e.reason}`, `Línea ${e.rowNumber}: ${e.reason}`)}</T>)}
            </Card>
          )}
          {recon && (
            <Card title={tr('Balance check', 'Revisión del saldo')}>
              {recon.note ? <T color="textSecondary">{recon.note}</T> : (
                <>
                  <T color="textSecondary">{tr('Statement on', 'Estado de cuenta al')} {formatShortDate(recon.statementDate)}: <Money cents={recon.statementBalanceCents} currency={cur} /> {tr('· Clarity\'s posted balance after import:', '· Saldo procesado de Clarity después de importar:')} <Money cents={recon.appBalanceCents} currency={cur} /> {tr('(like the statement, without items still pending in Clarity)', '(como el estado de cuenta, sin los elementos aún pendientes en Clarity)')}</T>
                  {reconPending.length > 0 && (
                    <View testID="import-pending-match" style={{ gap: 6 }}>
                      <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{PENDING_MATCH_TITLE}</T>
                      <T variant="footnote" color="textSecondary">{PENDING_MATCH_NOTE}</T>
                      {reconPending.map((t) => (
                        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <T variant="footnote" style={{ flex: 1 }}>{tr(`${formatShortDate(t.date)} · ${t.merchant || 'Pending'} · ${t.kind} · pending · ${formatCents(t.amountCents, cur, { sign: 'always' })}`, `${formatShortDate(t.date)} · ${t.merchant || 'Pendiente'} · ${({ expense: 'gasto', income: 'ingreso', refund: 'reembolso', transfer: 'transferencia', adjustment: 'ajuste' } as Record<string, string>)[t.kind] ?? t.kind} · pendiente · ${formatCents(t.amountCents, cur, { sign: 'always' })}`)}</T>
                          {rowFor(t.id) ? <T variant="caption" color="textSecondary">{tr('resolve it in the row above', 'resuélvelo en la fila de arriba')}</T> : <Button title={tr('Mark posted', 'Marcar como procesado')} small kind="secondary" onPress={() => void saveNow((ctx) => markTransactionPosted(ctx, t.id), { undoLabel: tr('Marked posted', 'Marcado como procesado') })} />}
                        </View>
                      ))}
                      <Check label={PENDING_MATCH_UNRELATED} value={reconUnrelated} onChange={setReconUnrelated} />
                    </View>
                  )}
                  {recon.differenceCents === 0 ? <T color="positive">{tr('Matches', 'Coincide')}</T> : (reconPending.length === 0 || reconUnrelated) && <Check label={tr(`Record a balance adjustment of ${formatCents(recon.differenceCents, cur, { sign: 'always' })} so this account matches the statement`, `Registrar un ajuste de saldo de ${formatCents(recon.differenceCents, cur, { sign: 'always' })} para que esta cuenta coincida con el estado de cuenta`)} value={applyAdj} onChange={setApplyAdj} />}
                </>
              )}
            </Card>
          )}
          {blocking > 0 && <T color="warning">{tr(`Choose the other account for ${blocking} transfer${blocking > 1 ? 's' : ''}.`, `Elige la otra cuenta para ${blocking} ${blocking > 1 ? 'transferencias' : 'transferencia'}.`)}</T>}
          {pairBlocking.length > 0 && <T color="warning" testID="pair-blocking">{pairBlocking.map((r) => paymentRowProblem(r)).join(' ')}</T>}
          <OffNote on={included.length === 0} testID="rows-why" align="center">{WHY_OFF.noRows()}</OffNote>
          <Button title={IMPORT_BUTTON(included.filter((r) => !linked(r) && !returnOf(r)).length, included.filter(linked).length, included.filter((r) => !!returnOf(r)).length)} disabled={busy || included.length === 0 || blocking > 0 || pairBlocking.length > 0} busy={busy} onPress={() => void commit()} />
        </>
      )}

      {stage === 'done' && (
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><DoneTick size={26} color={c.positive} /><T variant="title2" color="positive" style={{ flex: 1 }}>{tr('Import complete', 'Importación completa')}</T></View>
          {(() => { const b = data.importBatches.find((x) => x.id === batchId); return b ? <T testID="import-result">{describeImportResult(b)}</T> : null; })()}
          <T color="textSecondary">{tr('Balances and forecast are updated. The statement file was not kept.', 'Los saldos y el pronóstico están actualizados. No se guardó el archivo del estado de cuenta.')}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            <Button title={tr('Undo import', 'Deshacer importación')} kind="secondary" small onPress={async () => { if (!batchId) return; const msg = describeImportUndo(data, batchId); const r = await run((ctx) => undoImportBatch(ctx, batchId)); if (r.ok) { toast({ message: msg }); setStage('choose'); } else toast({ message: r.errors.map((e) => e.message).join(' ') }); }} />
            <Button title={tr('Done', 'Listo')} small kind={batchId && toReviewCount(data, batchId) ? 'secondary' : 'primary'} onPress={() => router.back()} />
            {!!batchId && toReviewCount(data, batchId) > 0 && <Button title={TO_REVIEW_UI.openCategories} small testID="import-review-categories" onPress={() => router.replace('/to-review')} />}
          </View>
        </Card>
      )}
      </Turn>
    </SubScreen>
  );
}

function Turn({ way, children }: { way: number; children: ReactNode }) {
  const style = { gap: space.xl };
  return way === 0 ? <View style={style}>{children}</View> : <Arrive sideways from={way} style={style}>{children}</Arrive>;
}

function columnSummary(g: MappingGuess): string {
  const cols = g.columns;
  if (!cols) return '';
  const entries: [string, number | undefined][] = [['date', cols.date], ['description', cols.description], ['amount', cols.amount], ['debit', cols.debit], ['credit', cols.credit], ['balance', cols.balance]];
  return entries.filter(([, i]) => i !== undefined).map(([k, i]) => `${k} → “${g.headers[i!] ?? ''}”`).join(', ');
}
