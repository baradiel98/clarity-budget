import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import * as ExpoCrypto from 'expo-crypto';
import { commitImport, describeImportResult, describeImportUndo, markTransactionPosted, isLinkChoice, isStatementReturnChoice, matchOptionView, postedByMatchOf, returnRowText, rowChoiceDecision, STATEMENT_RETURN_CHOICE, statementReturnRowText, undoImportBatch, type ImportDecision } from '@clarity/data';
import {
  buildPreview, checkImportFile, findMatchCandidates, csvParser, MATCH_WINDOWS, dataRowCount, guessMapping, headerSignature, NO_DATA_ROWS_MESSAGE, nonBlankRowCount, reconcilePreview, suggestSignConvention, type ImportCandidate, type ImportPreview,
  type MappingGuess, type RawTable,
} from '@clarity/import';
import { formatCents, formatShortDate, IMPORT_BUTTON, OCCURRENCE_WEAK_ROW, RETURN_ROW_BADGE, STATEMENT_RETURN_LABEL, STATEMENT_RETURN_NEEDS_PAYMENT, STATEMENT_RETURN_NONE_LABEL, STATEMENT_RETURN_NOTE, STATEMENT_RETURN_TITLE, MATCH_CHOICE_TITLE, MATCH_NONE_LABEL, MATCH_SKIP_LABEL, MATCH_STALE_TITLE, MATCH_TAKEN, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, TERMS, type DateFormat, type DecimalSeparator, type SignConvention } from '@clarity/shared';
import { Check } from '../src/features/Welcome';
import { pickTextFile } from '../src/platform/files';
import { useData, useRun, useSession } from '../src/state/session';
import { Button } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { Field } from '../src/ui/Field';
import { Money } from '../src/ui/Money';
import { Segmented } from '../src/ui/Segmented';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { useTheme } from '../src/ui/theme';
import { useToast } from '../src/ui/Toast';
import { Chip } from './add';

interface Row extends ImportCandidate {
  editKind: ImportDecision['kind'];
  editCategory: string | null;
  otherAccountId: string;
  linkOccurrence: boolean;
  expanded: boolean;
  /** Phase 4A.5.12: for a row that could be an existing transaction: the id the user picked, 'none', or undecided. */
  matchChoice: string | null;
}

export default function ImportScreen() {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const toast = useToast();
  const { c } = useTheme();
  const cur = data.settings.baseCurrency;
  const [stage, setStage] = useState<'choose' | 'map' | 'review' | 'done'>('choose');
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
  const account = data.accounts.find((a) => a.id === accountId);

  const choose = async () => {
    setError(null);
    const f = await pickTextFile(['text/csv', 'text/comma-separated-values', 'text/plain', 'application/csv', 'application/vnd.ms-excel', '*/*']);
    if (!f) return;
    const check = checkImportFile(f.name, f.size || f.text.length, f.text.slice(0, 4096));
    if (!check.ok) return setError(check.reason);
    setBusy(true);
    setTimeout(async () => {
      try {
        const table = csvParser.parse(f.text);
        const guess = guessMapping(table);
        if (guess.hasHeader && dataRowCount(nonBlankRowCount(table.rows), true) === 0) throw new Error(NO_DATA_ROWS_MESSAGE);
        if (!guess.columns) throw new Error(guess.problems.join(' ') || 'Could not read the columns in this file.');
        const hash = await ExpoCrypto.digestStringAsync(ExpoCrypto.CryptoDigestAlgorithm.SHA256, f.text);
        const profile = guess.hasHeader ? data.mappingProfiles.find((p) => p.headerSignature === headerSignature(guess.headers)) : undefined;
        if (profile) {
          setDateFormat(profile.dateFormat);
          setDecimal(profile.decimalSeparator);
          setSign(profile.signConvention);
          setSignReason('Using the settings you confirmed last time for this format.');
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
      <T variant="footnote" color="textSecondary">Read on this phone only. The file is never uploaded or kept. Only the transactions you approve are saved, encrypted.</T>
      {error && <T color="negative" accessibilityRole="alert">{error}</T>}
      {busy && <ActivityIndicator />}

      {stage === 'choose' && (
        <Card>
          <Field label="Import into">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {data.accounts.filter((a) => !a.archived).map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => setAccountId(a.id)} />)}
            </ScrollView>
          </Field>
          <View style={{ marginTop: 14, gap: 8 }}>
            <Button title="Choose CSV file" onPress={() => void choose()} disabled={busy} />
            <T variant="caption" color="textTertiary">Download a CSV export from your bank's app or website, then pick it from Files or Downloads. PDF, OFX/QFX and Excel are not supported yet.</T>
          </View>
        </Card>
      )}

      {stage === 'map' && file && (
        <Card title="Check how the file is read">
          <View style={{ gap: 14 }}>
            <T variant="footnote" color="textSecondary">Columns: {columnSummary(file.guess)}</T>
            <Field label="Date format" error={!dateFormat ? 'These dates could be read two ways. Choose the format your bank uses.' : null}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {(file.guess.dateFormats.length ? file.guess.dateFormats : (['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'] as DateFormat[])).map((f) => <Chip key={f} label={f} on={dateFormat === f} onPress={() => setDateFormat(f)} />)}
              </View>
            </Field>
            <Field label="Decimal separator"><Segmented label="Decimal separator" value={decimal} onChange={setDecimal} options={[{ value: '.', label: '1,234.56' }, { value: ',', label: '1.234,56' }]} /></Field>
            <Field label="Money out appears as" hint={signReason}><Segmented label="Sign convention" value={sign} onChange={(v) => { setSign(v); setSignReason(''); }} options={[{ value: 'as_is', label: 'Negative' }, { value: 'invert', label: 'Positive' }]} /></Field>
            <Button title="Review transactions" disabled={!dateFormat || busy} onPress={review} />
          </View>
        </Card>
      )}

      {stage === 'review' && preview && (
        <>
          {preview.fileAlreadyImported && <T color="warning">This file was already imported. Matching rows are not selected.</T>}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Badge label={`${included.length} selected`} tone="accent" />
            <Badge label={`${rows.length} rows`} />
            {rows.some((r) => r.duplicate) && <Badge label={`${rows.filter((r) => r.duplicate).length} possible duplicates`} tone="warn" />}
            {preview.errors.length > 0 && <Badge label={`${preview.errors.length} unreadable`} tone="neg" />}
          </View>
          <Card>
            {rows.map((r, i) => (
              <View key={r.rowNumber} style={{ borderBottomWidth: i === rows.length - 1 ? 0 : 1, borderBottomColor: c.border, paddingVertical: 10, opacity: r.include ? 1 : 0.55 }}>
                <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: r.include }} onPress={() => { if (!hasChoice(r)) setRow(i, { include: !r.include }); }} accessibilityHint={hasChoice(r) ? 'Choose below which transaction this is, or that it is a different one' : undefined} onLongPress={() => setRow(i, { expanded: !r.expanded })} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: r.include ? c.accent : c.borderStrong, backgroundColor: r.include ? c.accent : 'transparent' }} />
                  <View style={{ flex: 1 }}>
                    <T numberOfLines={1} style={{ fontFamily: 'Inter_500Medium' }}>{r.merchant || r.rawDescription || 'No description'}</T>
                    <T variant="caption" color="textTertiary">{formatShortDate(r.date)} · {r.editKind}{r.editCategory ? ` · ${data.categories.find((x) => x.id === r.editCategory)?.name ?? ''}` : ''}</T>
                  </View>
                  <Money cents={r.amountCents} currency={cur} sign="always" color={r.amountCents > 0 ? 'positive' : 'text'} style={{ fontFamily: 'Inter_600SemiBold' }} />
                </Pressable>
                {(r.duplicate || r.reasons.length > 0 || r.occurrenceMatch || hasChoice(r)) && (
                  <View style={{ marginLeft: 32, marginTop: 4, gap: 4 }}>
                    {r.duplicate && <Badge label={r.duplicate.level === 'exact' ? 'Already imported' : 'Possible duplicate'} tone={r.duplicate.level === 'exact' ? 'neg' : 'warn'} />}
                    {r.occurrenceMatch && <Check label={`Pays ${r.occurrenceMatch.name}${r.occurrenceMatch.strong ? '' : '?'}`} value={r.linkOccurrence} onChange={(v) => setRow(i, { linkOccurrence: v })} />}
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
                {returnOf(r) ? <T variant="caption" color="textSecondary" testID={`return-kind-${r.rowNumber}`} style={{ marginLeft: 32, marginTop: 4 }}>{RETURN_ROW_BADGE}: {returnOf(r)}</T> : <Pressable onPress={() => setRow(i, { expanded: !r.expanded })} accessibilityRole="button" style={{ marginLeft: 32, marginTop: 4 }}><T variant="caption" color="accent">{r.expanded ? 'Done' : 'Change type or category'}</T></Pressable>}
                {r.expanded && !returnOf(r) && (
                  <View style={{ marginLeft: 32, marginTop: 8, gap: 8 }}>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {(r.amountCents < 0 ? (['expense', 'transfer'] as const) : (['income', 'refund', 'transfer'] as const)).map((k) => <Chip key={k} label={k} on={r.editKind === k} onPress={() => setRow(i, { editKind: k })} />)}
                    </ScrollView>
                    {r.editKind === 'transfer' ? (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {data.accounts.filter((a) => !a.archived && a.id !== accountId).map((a) => <Chip key={a.id} label={`${r.amountCents < 0 ? 'To' : 'From'} ${a.name}`} on={r.otherAccountId === a.id} onPress={() => setRow(i, { otherAccountId: a.id, include: true })} />)}
                      </ScrollView>
                    ) : (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {data.categories.filter((x) => !x.archived && x.kind === (r.editKind === 'income' ? 'income' : 'expense')).map((x) => <Chip key={x.id} label={x.name} on={r.editCategory === x.id} onPress={() => setRow(i, { editCategory: x.id })} />)}
                      </ScrollView>
                    )}
                  </View>
                )}
              </View>
            ))}
          </Card>
          {preview.errors.length > 0 && (
            <Card title="Could not be read (not imported)">
              {preview.errors.map((e) => <T key={e.rowNumber} variant="footnote" color="textSecondary">Line {e.rowNumber}: {e.reason}</T>)}
            </Card>
          )}
          {recon && (
            <Card title="Balance check">
              {recon.note ? <T color="textSecondary">{recon.note}</T> : (
                <>
                  <T color="textSecondary">Statement on {formatShortDate(recon.statementDate)}: <Money cents={recon.statementBalanceCents} currency={cur} /> · Clarity's posted balance after import: <Money cents={recon.appBalanceCents} currency={cur} /> (like the statement, without items still pending in Clarity)</T>
                  {reconPending.length > 0 && (
                    <View testID="import-pending-match" style={{ gap: 6 }}>
                      <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{PENDING_MATCH_TITLE}</T>
                      <T variant="footnote" color="textSecondary">{PENDING_MATCH_NOTE}</T>
                      {reconPending.map((t) => (
                        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <T variant="footnote" style={{ flex: 1 }}>{formatShortDate(t.date)} · {t.merchant || 'Pending'} · {t.kind} · pending · {formatCents(t.amountCents, cur, { sign: 'always' })}</T>
                          {rowFor(t.id) ? <T variant="caption" color="textSecondary">resolve it in the row above</T> : <Button title="Mark posted" small kind="secondary" onPress={() => void run((ctx) => markTransactionPosted(ctx, t.id), { undoLabel: 'Marked posted' })} />}
                        </View>
                      ))}
                      <Check label={PENDING_MATCH_UNRELATED} value={reconUnrelated} onChange={setReconUnrelated} />
                    </View>
                  )}
                  {recon.differenceCents === 0 ? <T color="positive">Matches</T> : (reconPending.length === 0 || reconUnrelated) && <Check label={`Record a balance adjustment of ${formatCents(recon.differenceCents, cur, { sign: 'always' })} so this account matches the statement`} value={applyAdj} onChange={setApplyAdj} />}
                </>
              )}
            </Card>
          )}
          {blocking > 0 && <T color="warning">Choose the other account for {blocking} transfer{blocking > 1 ? 's' : ''}.</T>}
          {pairBlocking.length > 0 && <T color="warning" testID="pair-blocking">{pairBlocking.map((r) => paymentRowProblem(r)).join(' ')}</T>}
          <Button title={IMPORT_BUTTON(included.filter((r) => !linked(r) && !returnOf(r)).length, included.filter(linked).length, included.filter((r) => !!returnOf(r)).length)} disabled={busy || included.length === 0 || blocking > 0 || pairBlocking.length > 0} busy={busy} onPress={() => void commit()} />
        </>
      )}

      {stage === 'done' && (
        <Card>
          <T variant="title2" color="positive">Import complete</T>
          {(() => { const b = data.importBatches.find((x) => x.id === batchId); return b ? <T testID="import-result">{describeImportResult(b)}</T> : null; })()}
          <T color="textSecondary">Balances and forecast are updated. The statement file was not kept.</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
            <Button title="Undo import" kind="secondary" small onPress={async () => { if (!batchId) return; const msg = describeImportUndo(data, batchId); const r = await run((ctx) => undoImportBatch(ctx, batchId)); if (r.ok) { toast({ message: msg }); setStage('choose'); } else toast({ message: r.errors.map((e) => e.message).join(' ') }); }} />
            <Button title="Done" small onPress={() => router.back()} />
          </View>
        </Card>
      )}
    </SubScreen>
  );
}

function columnSummary(g: MappingGuess): string {
  const cols = g.columns;
  if (!cols) return '';
  const entries: [string, number | undefined][] = [['date', cols.date], ['description', cols.description], ['amount', cols.amount], ['debit', cols.debit], ['credit', cols.credit], ['balance', cols.balance]];
  return entries.filter(([, i]) => i !== undefined).map(([k, i]) => `${k} → “${g.headers[i!] ?? ''}”`).join(', ');
}
