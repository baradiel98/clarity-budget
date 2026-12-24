import { router, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  changedDays, describeEdit, editBadge, engineInput, evaluate, issuesByField, occurrenceChoices, pendingMoneyIn, proposeEdits, realExceptionOf,
  resultAnnouncement, rowExplanation, simulate, statusChoiceAllowed, summaryRows, todayStart, transferChoiceOfEdit, transferStatusOf, userLabelOf, warningChanges,
  whatIfDayExplanation, whatIfKindLabel, whatIfLedgerChoices, whatIfRecordLabel, WHATIF_KINDS, type Outcome, type ScenarioEdit, type ScenarioIssue,
  type SimulationResult, type SummaryRow, type WhatIfKind,
} from '@clarity/data';
import { planningWindowEnd, type Explanation } from '@clarity/engine';
import {
  centsToDecimalString, formatCents, formatShortDate, formatWeekdayDate, LEDGER_ALL_CASH, parseAmountInput, transferStatusOptions, TRANSFER_STATUS_HINT,
  TRANSFER_STATUS_LABEL, WHATIF_ADD, WHATIF_AFTER, WHATIF_BADGE, WHATIF_BANNER, WHATIF_BEFORE, WHATIF_CALCULATING, WHATIF_DISCARD_CONFIRM, WHATIF_EMPTY,
  WHATIF_INVALID, WHATIF_INVALID_WHY, WHATIF_INVOLVES, WHATIF_NO_CHANGED_DAYS, WHATIF_OUTSIDE, WHATIF_PENDING_INCOME, WHATIF_PLANNED_HINT, WHATIF_START_OVER,
  WHATIF_START_OVER_CONFIRM, WHATIF_TITLE, WHATIF_TODAY_START, WHATIF_TODAY_START_NOTE, type ISODate, type TransferSettlementChoice, type WorkspaceData, tr } from '@clarity/shared';
import { setExplain, takeWhatIfSeed } from '../src/state/nav';
import { useHandoffOnce } from '../src/state/ask';
import { HANDOFF_FILLED } from '@clarity/ask';
import { useData, useSession } from '../src/state/session';
import { Button, LinkButton } from '../src/ui/Button';
import { Card } from '../src/ui/Card';
import { DateField } from '../src/ui/DateField';
import { Field, Input } from '../src/ui/Field';
import { Money } from '../src/ui/Money';
import { Segmented } from '../src/ui/Segmented';
import { Ground } from '../src/ui/Sky';
import { T } from '../src/ui/Text';
import { FONT, useTheme } from '../src/ui/theme';
import { Arrive, LeavingRows } from '../src/ui/Unfold';
import { WarningList } from '../src/ui/WarningList';
import { Chip } from './add';
import { AmountNote } from '../src/ui/AmountNote';

/**
 * Phase 5B.2: What-if on mobile. Same behaviour as the web screen: the scenario lives only in this screen's state
 * (never stored), every figure comes from `simulate()` and the engine, and every hypothetical item says so in words.
 */
type Ok = Extract<SimulationResult, { ok: true }>;
interface Calc { data: WorkspaceData; today: ISODate; edits: readonly ScenarioEdit[]; baseline: Outcome; result: SimulationResult | null }
const afterPaint = (fn: () => void) => requestAnimationFrame(() => setTimeout(fn, 0));
const DAYS_SHOWN = 10;
const whatIfExplanation = (ex: Explanation): Explanation => ({ ...ex, title: `${WHATIF_BADGE}: ${ex.title}` });
const showExplain = (ex: Explanation) => { setExplain(ex); router.push('/explain'); };

export default function WhatIfScreen() {
  const data = useData();
  const { today } = useSession();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const cur = data.settings.baseCurrency;
  const [edits, setEdits] = useState<readonly ScenarioEdit[]>([]);
  const [calc, setCalc] = useState<Calc | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{ kind: WhatIfKind | null; edit?: ScenarioEdit; issues?: ScenarioIssue[]; /** Phase 7D: filled in from Ask, not yet added */ isNew?: boolean } | null>(null);
  const [scope, setScope] = useState('cash');
  const seq = useRef(0);
  const nextId = useRef(0);
  const baselineCache = useRef<{ data: WorkspaceData; today: ISODate; outcome: Outcome } | null>(null);
  const latest = useRef({ data, today });
  latest.current = { data, today };
  /** Review F4: the latest change list, updated the moment the user acts; every action and recalculation starts from it. */
  const editsRef = useRef<readonly ScenarioEdit[]>([]);
  const commit = (next: readonly ScenarioEdit[]) => { editsRef.current = next; setEdits(next); };
  /**
   * Review F8: every way of leaving (Close, iOS swipe-down, Android back) asks first while there are changes. The
   * navigator blocks native dismissal while this is on; "Discard" turns it off and repeats the blocked action once.
   */
  const [leaving, setLeaving] = useState(false);
  usePreventRemove(edits.length > 0 && !leaving, ({ repeat }) => {
    Alert.alert(WHATIF_DISCARD_CONFIRM, undefined, [
      { text: tr('Keep', 'Conservar'), style: 'cancel' },
      { text: tr('Discard', 'Descartar'), style: 'destructive', onPress: () => { setLeaving(true); repeat(); } },
    ]);
  });

  const calculate = useCallback((next: readonly ScenarioEdit[], draft?: { kind: WhatIfKind; edit: ScenarioEdit }) => {
    const id = ++seq.current;
    setBusy(true);
    afterPaint(() => {
      if (id !== seq.current) return;
      const { data: d, today: t } = latest.current;
      const c0 = baselineCache.current;
      const baseline = c0 && c0.data === d && c0.today === t ? c0.outcome : evaluate(d, t);
      baselineCache.current = { data: d, today: t, outcome: baseline };
      const result = next.length ? simulate(d, t, Date.now(), next, { baseline }) : null;
      setBusy(false);
      if (draft && result && !result.ok) { setForm({ kind: draft.kind, edit: draft.edit, issues: result.issues }); return; }
      if (draft) setForm(null);
      editsRef.current = next;
      setEdits(next);
      setCalc({ data: d, today: t, edits: next, baseline, result });
      const msg = result?.ok ? resultAnnouncement(result, d.settings.baseCurrency) : result ? WHATIF_INVALID(new Set(result.issues.map((i) => i.editId)).size) : '';
      if (msg) AccessibilityInfo.announceForAccessibility(msg);
    });
  }, []);

  // Phase 7D: a change handed over from Ask opens the change form filled in; nothing is added or calculated until the
  // user taps the form's own Add change.
  const askHandoff = useHandoffOnce('what_if');
  useEffect(() => {
    const seed = takeWhatIfSeed();
    if (seed) calculate([seed], { kind: 'purchase', edit: seed });
    else {
      calculate([]);
      if (askHandoff) setForm((f) => f ?? { kind: askHandoff.edit.kind, edit: { ...askHandoff.edit, id: `w${++nextId.current}` }, isNew: true });
    }
  }, [calculate]);
  useEffect(() => {
    if (calc && (calc.data !== data || calc.today !== today)) calculate(editsRef.current);
    // (recalculate only when the real data or the date changes)
  }, [data, today]);

  const current = calc && calc.data === data && calc.today === today && calc.edits === edits ? calc : null;
  const result = current?.result ?? null;
  const ok = result?.ok ? result : null;
  const invalid = result && !result.ok ? result.issues : null;
  // Close just goes back; the navigator's removal check above asks first when there are changes (one prompt, never two).
  const close = () => router.back();
  const startOver = () => {
    if (editsRef.current.length < 2) { commit([]); calculate([]); return; }
    Alert.alert(WHATIF_START_OVER_CONFIRM, undefined, [{ text: tr('Cancel', 'Cancelar'), style: 'cancel' }, { text: WHATIF_START_OVER, style: 'destructive', onPress: () => { commit([]); calculate([]); } }]);
  };
  const remove = (id: string) => { const next = editsRef.current.filter((x) => x.id !== id); commit(next); calculate(next); };

  if (form) {
    return form.kind === null ? (
      <Chooser onPick={(k) => setForm({ kind: k })} onCancel={() => setForm(null)} />
    ) : (
      <EditForm key={`${form.kind}-${form.edit?.id ?? 'new'}`} kind={form.kind} edit={form.edit} isNew={form.isNew} issues={form.issues} edits={edits} busy={busy} newId={() => `w${++nextId.current}`}
        onCancel={() => setForm(null)} onSubmit={(k, e) => calculate(proposeEdits(editsRef.current, e, today), { kind: k, edit: e })} />
    );
  }

  return (
    <Ground testID="whatif">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title={tr('Close', 'Cerrar')} color="textSecondary" onPress={close} testID="whatif-close" />
        <T variant="headline" accessibilityRole="header">{WHATIF_TITLE}</T>
        {edits.length ? <LinkButton title={WHATIF_START_OVER} color="textSecondary" onPress={startOver} testID="whatif-start-over" /> : <View style={{ width: 60 }} />}
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: insets.bottom + 24 }}>
        {/* Visual V4: one quiet what-if marker (an accent rule), no dashed outlines */}
        <View testID="whatif-banner" style={{ borderWidth: 1, borderColor: c.border, borderLeftWidth: 3, borderLeftColor: c.accent, backgroundColor: c.accentSoft, borderRadius: 6, paddingVertical: 10, paddingHorizontal: 12 }}>
          <T variant="footnote" style={{ fontFamily: FONT.medium }}>{WHATIF_BANNER}</T>
        </View>

        <Card title={tr(`Changes (${edits.length})`, `Cambios (${edits.length})`)} right={<Button small title={WHATIF_ADD} onPress={() => setForm({ kind: null })} testID="whatif-add" />}>
          <LeavingRows empty={<T color="textSecondary" testID="whatif-empty">{WHATIF_EMPTY}</T>} rows={edits.map((e) => {
            const d = describeEdit(e, data);
            const errs = invalid ? Object.values(issuesByField(invalid, e.id)) : [];
            return { key: e.id, node: (
              <View testID="whatif-card" accessible={false} style={{ borderWidth: 1, borderColor: errs.length ? c.negative : c.border, borderLeftWidth: 3, borderLeftColor: errs.length ? c.negative : c.accent, backgroundColor: errs.length ? c.negativeSoft : c.surface, borderRadius: 6, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 8, gap: 2 }}>
                <WhatIfTag label={editBadge(e, today)} testID="whatif-badge" />
                <T style={{ fontFamily: FONT.semibold }} testID="whatif-card-title">{d.title}</T>
                <T variant="footnote" color="textSecondary">{d.detail}</T>
                {pendingMoneyIn(e, today) && <T variant="footnote" color="textSecondary" testID="whatif-pending-note">{WHATIF_PENDING_INCOME}</T>}
                {errs.map((m) => <T key={m} variant="footnote" color="negative" testID="whatif-card-error">{m}</T>)}
                <View style={{ flexDirection: 'row', gap: 20, marginTop: 4, minHeight: 36, alignItems: 'center' }}>
                  <LinkButton title={tr('Edit', 'Editar')} accessibilityLabel={tr(`Edit ${d.title}`, `Editar ${d.title}`)} onPress={() => setForm({ kind: e.kind, edit: e })} testID="whatif-edit" />
                  <LinkButton title={tr('Remove', 'Quitar')} color="negative" accessibilityLabel={tr(`Remove ${d.title}`, `Quitar ${d.title}`)} onPress={() => remove(e.id)} testID="whatif-remove" />
                </View>
              </View>
            ) };
          })} />
        </Card>

        <Card title={edits.length ? tr(`${WHATIF_BEFORE} vs ${WHATIF_AFTER.toLowerCase()}`, `${WHATIF_BEFORE} contra ${WHATIF_AFTER.toLowerCase()}`) : tr('Your forecast now', 'Tu pronóstico ahora')}>
          {busy && <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }} testID="whatif-busy"><ActivityIndicator /><T color="textSecondary">{WHATIF_CALCULATING}</T></View>}
          {invalid && !busy && (
            <View testID="whatif-invalid" accessibilityRole="alert" style={{ backgroundColor: c.negativeSoft, borderRadius: 12, padding: 12, gap: 4 }}>
              <T>{WHATIF_INVALID(new Set(invalid.map((i) => i.editId)).size)}</T>
              <T variant="footnote" color="textSecondary">{WHATIF_INVALID_WHY}</T>
            </View>
          )}
          {!current && !invalid && !busy && <T color="textSecondary">{WHATIF_CALCULATING}</T>}
          {current && !result && (
            <Arrive testID="whatif-baseline" style={{ gap: 6 }}>
              <Line label={tr('Safe to Spend', 'Disponible para gastar')}><Money cents={current.baseline.safeToSpend.cents} currency={cur} /></Line>
              <Line label={tr('Lowest point', 'Punto más bajo')}><Money cents={current.baseline.safeToSpend.lowPoint.cents} currency={cur} /></Line>
              <Line label={tr('Month-end', 'Fin de mes')}><Money cents={current.baseline.dashboard.monthEnd.cents} currency={cur} /></Line>
            </Arrive>
          )}
          {ok && <Arrive><Results r={ok} edits={edits} today={today} currency={cur} scope={scope} setScope={setScope} /></Arrive>}
        </Card>
      </ScrollView>
    </Ground>
  );
}

function WhatIfTag({ label, testID }: { label: string; testID?: string }) {
  const { c } = useTheme();
  return (
    <View testID={testID} style={{ alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1, backgroundColor: c.accentSoft }}>
      <T variant="caption" color="accent" style={{ fontFamily: FONT.semibold }}>{label}</T>
    </View>
  );
}
/** Visual V4: one labelled figure in a row of figures; the what-if one is tinted. */
function Cell({ label, tint, children }: { label: string; tint?: boolean; children: React.ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 0, gap: 1, ...(tint ? { backgroundColor: c.accentSoft, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, marginVertical: -3 } : {}) }}>
      <T variant="caption" color="textTertiary">{label}</T>
      {children}
    </View>
  );
}
function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}><T variant="footnote" color="textTertiary">{label}</T><View>{children}</View></View>;
}
function Fig({ v, currency, strong }: { v: SummaryRow['before']; currency: string; strong?: boolean }) {
  if (!v) return <T color="textSecondary">{WHATIF_OUTSIDE}</T>;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4, flexWrap: 'wrap' }}>
      {v.cents !== undefined && <Money cents={v.cents} currency={currency} variant={strong ? 'body' : 'callout'} color={v.cents < 0 ? 'negative' : strong ? 'text' : 'textSecondary'} style={strong ? { fontFamily: FONT.semibold } : undefined} />}
      {v.date && <T variant="footnote" color="textTertiary">{formatShortDate(v.date)}</T>}
      {v.text && <T variant="footnote" color="textSecondary">{v.text}</T>}
    </View>
  );
}

function Results({ r, edits, today, currency, scope, setScope }: { r: Ok; edits: readonly ScenarioEdit[]; today: ISODate; currency: string; scope: string; setScope: (s: string) => void }) {
  const { c } = useTheme();
  const [allDays, setAllDays] = useState(false);
  const rows = summaryRows(r);
  const choices = whatIfLedgerChoices(r);
  const scopeId = choices.length === 1 ? choices[0]!.id : scope !== 'cash' && choices.some((a) => a.id === scope) ? scope : 'cash';
  const ledgerCur = scopeId === 'cash' ? currency : (r.baseline.accounts[scopeId]?.currency ?? currency);
  const isCard = scopeId !== 'cash' && !!r.baseline.accounts[scopeId]?.isCard;
  const days = changedDays(r, scopeId);
  const shown = allDays ? days : days.slice(0, DAYS_SHOWN);
  const start = todayStart(r, scopeId, edits, today);
  const w = warningChanges(r);
  const dayEx = (o: Outcome, date: ISODate, whatIf: boolean) => { const ex = whatIfDayExplanation(o, scopeId, date); if (ex) showExplain(whatIf ? whatIfExplanation(ex) : ex); };
  return (
    <View style={{ gap: 14 }} testID="whatif-result">
      {/* Visual V4: each figure is one compact block: Now, With these changes (tinted, the what-if), Change */}
      {rows.map((x) => (
        <View key={x.key} testID={`whatif-row-${x.key}`} style={{ gap: 6, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: c.border }}>
          <T style={{ fontFamily: x.changed ? FONT.semibold : FONT.medium }} color={x.changed ? 'text' : 'textSecondary'}>{x.label}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Cell label={WHATIF_BEFORE}><View testID="before"><Fig v={x.before} currency={currency} /></View></Cell>
            <Cell label={tr(`With changes (${WHATIF_BADGE})`, `Con cambios (${WHATIF_BADGE})`)} tint><View testID="after"><Fig v={x.after} currency={currency} strong /></View></Cell>
            <Cell label={tr('Change', 'Cambio')}><View testID="delta">{x.deltaCents !== undefined ? <Money cents={x.deltaCents} currency={currency} sign="always" variant="callout" color={x.deltaCents < 0 ? 'negative' : 'text'} /> : <T variant="footnote" color="textSecondary">{x.changed ? tr('Changed', 'Cambió') : tr('No change', 'Sin cambio')}</T>}</View></Cell>
          </View>
          {(() => {
            // each version's own explanation of this very figure (review F1)
            const now = rowExplanation(x.key, r.baseline), withChanges = rowExplanation(x.key, r.scenario);
            return (now || withChanges) && (
              <View style={{ flexDirection: 'row', gap: 16 }}>
                {now && <LinkButton title={tr('Why now?', '¿Por qué ahora?')} onPress={() => showExplain(now)} testID={`whatif-why-now-${x.key}`} />}
                {withChanges && <LinkButton title={tr('Why with changes?', '¿Por qué con los cambios?')} onPress={() => showExplain(whatIfExplanation(withChanges))} testID={`whatif-why-${x.key}`} />}
              </View>
            );
          })()}
        </View>
      ))}

      {/* Visual V4: what the changes would cause comes before the day-by-day list */}
      {(w.added.length > 0 || w.removed.length > 0 || w.changed.length > 0) && (
        <View testID="whatif-warnings" style={{ gap: 8 }}>
          <T variant="headline" accessibilityRole="header">{tr('Warnings', 'Alertas')}</T>
          {w.added.length > 0 && <T variant="footnote" color="textTertiary">{tr('New with these changes', 'Nuevas con estos cambios')}</T>}
          {w.added.map((x) => (
            <View key={x.warning.id} style={{ gap: 4 }}>
              {x.involvesWhatIf && <WhatIfTag label={WHATIF_INVOLVES} testID="whatif-involves" />}
              <WarningList warnings={[x.warning]} currency={currency} />
            </View>
          ))}
          {w.removed.length > 0 && <><T variant="footnote" color="textTertiary">{tr('Would clear', 'Desaparecerían')}</T><WarningList warnings={w.removed} currency={currency} /></>}
          {w.changed.length > 0 && <T variant="footnote" color="textTertiary">{tr('Would change', 'Cambiarían')}</T>}
          {w.changed.map((x) => (
            <View key={x.after.id} style={{ gap: 4 }}>
              {x.involvesWhatIf && <WhatIfTag label={WHATIF_INVOLVES} testID="whatif-involves" />}
              <T variant="footnote" color="textSecondary">{WHATIF_BEFORE}: {x.before.detail}</T>
              <WarningList warnings={[x.after]} currency={currency} />
            </View>
          ))}
        </View>
      )}
      <T variant="headline" accessibilityRole="header">{tr('Days that change', 'Días que cambian')}</T>
      {choices.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} testID="whatif-scope">
          <Chip label={LEDGER_ALL_CASH} on={scopeId === 'cash'} onPress={() => setScope('cash')} />
          {choices.map((a) => <Chip key={a.id} label={a.name} on={scopeId === a.id} onPress={() => setScope(a.id)} />)}
        </ScrollView>
      )}
      {start.before !== null && (start.whatIfToday > 0 || start.before !== start.after) && (
        <View testID="whatif-today-start" style={{ gap: 2 }}>
          <T variant="footnote" style={{ fontFamily: FONT.semibold }}>{WHATIF_TODAY_START}{isCard ? tr(' (owed)', ' (adeudado)') : ''}</T>
          <Line label={isCard ? tr(`${WHATIF_BEFORE} · owed`, `${WHATIF_BEFORE} · adeudado`) : WHATIF_BEFORE}><View testID="start-before"><Money cents={isCard ? -start.before : start.before} currency={ledgerCur} /></View></Line>
          <Line label={`${isCard ? tr('Owed with changes', 'Adeudado con cambios') : tr('With changes', 'Con cambios')} (${WHATIF_BADGE})`}><View testID="start-after"><Money cents={isCard ? -(start.after ?? start.before) : (start.after ?? start.before)} currency={ledgerCur} /></View></Line>
          {start.whatIfToday > 0 && <T variant="footnote" color="textSecondary">{WHATIF_TODAY_START_NOTE(start.whatIfToday)}</T>}
        </View>
      )}
      {days.length === 0 ? <T color="textSecondary" testID="whatif-no-days">{WHATIF_NO_CHANGED_DAYS}</T> : (
        <View style={{ gap: 8 }}>
          {shown.map((d) => (
            <View key={d.date} testID="whatif-day" style={{ gap: 4, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: c.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <T style={{ fontFamily: FONT.medium }}>{formatWeekdayDate(d.date)}</T>
                <View style={{ flexDirection: 'row', gap: 16 }}>
                  {d.before !== null && <LinkButton title={tr('Now', 'Ahora')} accessibilityLabel={tr(`Day details now: ${formatWeekdayDate(d.date)}`, `Detalles del día ahora: ${formatWeekdayDate(d.date)}`)} onPress={() => dayEx(r.baseline, d.date, false)} />}
                  {d.after !== null && <LinkButton title={tr('With changes', 'Con cambios')} accessibilityLabel={tr(`Day details with these changes: ${formatWeekdayDate(d.date)}`, `Detalles del día con estos cambios: ${formatWeekdayDate(d.date)}`)} onPress={() => dayEx(r.scenario, d.date, true)} testID="whatif-day-details" />}
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Cell label={isCard ? tr(`${WHATIF_BEFORE} · owed`, `${WHATIF_BEFORE} · adeudado`) : WHATIF_BEFORE}><View testID="before">{d.before === null ? <T variant="footnote" color="textSecondary">{WHATIF_OUTSIDE}</T> : <Money cents={isCard ? -d.before : d.before} currency={ledgerCur} variant="callout" color={!isCard && d.before < 0 ? 'negative' : 'textSecondary'} />}</View></Cell>
                <Cell label={`${isCard ? tr('Owed with changes', 'Adeudado con cambios') : tr('With changes', 'Con cambios')} (${WHATIF_BADGE})`} tint><View testID="after">{d.after === null ? <T variant="footnote" color="textSecondary">{WHATIF_OUTSIDE}</T> : <Money cents={isCard ? -d.after : d.after} currency={ledgerCur} color={!isCard && d.after < 0 ? 'negative' : 'text'} style={{ fontFamily: FONT.semibold }} />}</View></Cell>
              </View>
            </View>
          ))}
          {days.length > DAYS_SHOWN && <LinkButton title={allDays ? tr(`Show the first ${DAYS_SHOWN} days`, `Mostrar los primeros ${DAYS_SHOWN} días`) : tr(`Show all ${days.length} days that change`, `Mostrar los ${days.length} días que cambian`)} onPress={() => setAllDays((v) => !v)} testID="whatif-days-toggle" />}
        </View>
      )}

    </View>
  );
}

function Chooser({ onPick, onCancel }: { onPick: (k: WhatIfKind) => void; onCancel: () => void }) {
  const { c } = useTheme();
  return (
    <Ground>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title={tr('Cancel', 'Cancelar')} color="textSecondary" onPress={onCancel} />
        <T variant="headline" accessibilityRole="header">{WHATIF_ADD}</T>
        <View style={{ width: 60 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }} testID="whatif-chooser">
        {WHATIF_KINDS.map((k) => <Button key={k} kind="secondary" title={whatIfKindLabel(k)} onPress={() => onPick(k)} testID={`whatif-kind-${k}`} />)}
      </ScrollView>
    </Ground>
  );
}

function EditForm({ kind, edit, isNew, issues, edits, busy, newId, onCancel, onSubmit }: {
  kind: WhatIfKind; edit?: ScenarioEdit; /** Phase 7D: `edit` holds starting values for a new change (Ask), not an existing one */ isNew?: boolean;
  issues?: ScenarioIssue[]; edits: readonly ScenarioEdit[]; busy: boolean; newId: () => string;
  onCancel: () => void; onSubmit: (kind: WhatIfKind, e: ScenarioEdit) => void;
}) {
  const data = useData();
  const { today } = useSession();
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const windowEnd = useMemo(() => planningWindowEnd(engineInput(data, today)), [data, today]);
  const e = edit as (ScenarioEdit & Record<string, unknown>) | undefined;
  const active = data.accounts.filter((a) => !a.archived);
  const first = data.settings.defaultAccountId ?? active.find((a) => a.spendable)?.id ?? active[0]?.id ?? '';
  const [id] = useState(() => edit?.id ?? newId());
  const [accountId, setAccountId] = useState<string>((e?.accountId as string) ?? (e?.fromAccountId as string) ?? first);
  const [toAccountId, setToAccountId] = useState<string>((e?.toAccountId as string) ?? active.find((a) => a.id !== first)?.id ?? '');
  const acctCur = data.accounts.find((a) => a.id === accountId)?.currency ?? data.settings.baseCurrency;
  const [amount, setAmount] = useState(typeof e?.amountCents === 'number' ? centsToDecimalString(e.amountCents as number, acctCur) : '');
  const [label, setLabel] = useState(typeof e?.label === 'string' ? userLabelOf(e.label as string) : '');
  const [date, setDate] = useState<string>((e?.date as string) ?? today);
  const [status, setStatus] = useState<'confirmed' | 'pending'>(e?.status === 'pending' ? 'pending' : 'confirmed');
  const [choice, setChoice] = useState<TransferSettlementChoice>(edit?.kind === 'transfer' ? transferChoiceOfEdit(edit) : 'both');
  const choices = useMemo(() => occurrenceChoices(data, today, edits, edit?.id), [data, today, edits, edit?.id]);
  const key = (rid: string, od: string) => `${rid}|${od}`;
  const [occ, setOcc] = useState<string>(e?.recurringId ? key(e.recurringId as string, e.originalDate as string) : choices[0] ? key(choices[0].recurringId, choices[0].originalDate) : '');
  const selected = choices.find((o) => key(o.recurringId, o.originalDate) === occ);
  const [newDate, setNewDate] = useState<string>((e?.newDate as string) ?? selected?.date ?? today);
  const errs = issues ? issuesByField(issues, id) : {};
  const others = issues ? issues.filter((i) => i.editId !== id) : [];
  const cents = parseAmountInput(amount, kind === 'setAmount' ? data.settings.baseCurrency : acctCur) ?? 0;
  const isToday = statusChoiceAllowed(date, today);
  const isOcc = kind === 'skip' || kind === 'move' || kind === 'setAmount';
  const toCard = data.accounts.find((a) => a.id === toAccountId)?.type === 'credit_card';
  /** Review F5: To never offers the From account, so a clash moves To to another account (what is shown is what is sent). */
  const changeFrom = (id: string) => {
    setAccountId(id);
    if (kind === 'transfer' && id === toAccountId) setToAccountId(active.find((a) => a.id !== id)?.id ?? '');
  };
  const build = (): ScenarioEdit => {
    const [recurringId, originalDate] = occ.split('|') as [string, string];
    switch (kind) {
      case 'purchase': case 'income': return { id, kind, accountId, date, amountCents: cents, label: whatIfRecordLabel(label, kind), ...(isToday ? { status } : {}) };
      case 'transfer': return { id, kind, fromAccountId: accountId, toAccountId, date, amountCents: cents, label: whatIfRecordLabel(label, 'transfer'), ...(isToday ? transferStatusOf(choice) : {}) };
      case 'skip': return { id, kind, recurringId, originalDate };
      case 'move': return { id, kind, recurringId, originalDate, newDate };
      case 'setAmount': return { id, kind, recurringId, originalDate, amountCents: cents };
    }
  };
  return (
    <Ground testID="whatif-form">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
        <LinkButton title={tr('Cancel', 'Cancelar')} color="textSecondary" onPress={onCancel} />
        <T variant="headline" accessibilityRole="header" numberOfLines={1} style={{ flexShrink: 1 }}>{edit && !isNew ? tr('Edit', 'Editar') : tr('Add', 'Agregar')}: {whatIfKindLabel(kind)}</T>
        <View style={{ width: 50 }} />
      </View>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, gap: 14, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}><WhatIfTag label={WHATIF_BADGE} /><T variant="footnote" color="textSecondary">{tr('Nothing is saved: this change exists only here.', 'No se guarda nada: este cambio solo existe aquí.')}</T></View>
        {isNew && <T variant="footnote" color="textTertiary" testID="whatif-handoff-note">{tr(`${HANDOFF_FILLED} Tap Add change to try it.`, `${HANDOFF_FILLED} Toca Agregar cambio para probarlo.`)}</T>}
        {others.map((i) => <T key={i.editId + i.field} variant="footnote" color="negative" accessibilityRole="alert">{i.message}</T>)}
        {errs.internal && <T variant="footnote" color="negative" accessibilityRole="alert">{errs.internal}</T>}
        {!isOcc && <>
          <Field label={tr('Amount', 'Monto')} error={errs.amount}><Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" invalid={!!errs.amount} accessibilityLabel={tr('Amount', 'Monto')} testID="whatif-amount" /><AmountNote text={amount} currency={acctCur} /></Field>
          <Field label={kind === 'transfer' ? tr('From', 'De') : kind === 'income' ? tr('Into', 'Hacia') : tr('Pay with', 'Pagar con')} error={errs.accountId ?? errs.fromAccountId}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{active.map((a) => <Chip key={a.id} label={a.name} on={a.id === accountId} onPress={() => changeFrom(a.id)} />)}</ScrollView>
          </Field>
          {kind === 'transfer' && <Field label={tr('To', 'A')} error={errs.toAccountId}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{active.filter((a) => a.id !== accountId).map((a) => <Chip key={a.id} label={a.name} on={a.id === toAccountId} onPress={() => setToAccountId(a.id)} />)}</ScrollView>
          </Field>}
          <Field label={tr('Date', 'Fecha')} error={errs.date} hint={!isToday ? WHATIF_PLANNED_HINT(formatShortDate(date)) : undefined}><DateField label={tr('Date', 'Fecha')} value={date} minimum={today} maximum={windowEnd} onChange={setDate} testID="whatif-date" /></Field>
          <Field label={tr('What is it? (optional)', '¿Qué es? (opcional)')} error={errs.label}><Input value={label} onChangeText={setLabel} accessibilityLabel={tr('What is it? (optional)', '¿Qué es? (opcional)')} testID="whatif-label" /></Field>
          {isToday && kind !== 'transfer' && (
            <Field label={tr('Status', 'Estado')} error={errs.status}>
              <View testID="whatif-status"><Segmented label={tr('Status', 'Estado')} value={status} options={[{ value: 'confirmed', label: tr('Posted', 'Procesado') }, { value: 'pending', label: tr('Pending', 'Pendiente') }]} onChange={setStatus} /></View>
            </Field>
          )}
          {isToday && kind === 'transfer' && (
            <Field label={TRANSFER_STATUS_LABEL} hint={TRANSFER_STATUS_HINT} error={errs.status ?? errs.toStatus}>
              <View testID="whatif-status" style={{ gap: 8 }}>{transferStatusOptions(toCard).map((o) => <Chip key={o.value} label={o.label} on={choice === o.value} onPress={() => setChoice(o.value)} />)}</View>
            </Field>
          )}
          {isToday && kind === 'income' && status === 'pending' && <T variant="footnote" color="textSecondary">{WHATIF_PENDING_INCOME}</T>}
        </>}
        {isOcc && (choices.length === 0 ? <T color="textSecondary" testID="whatif-no-occurrences">{tr(`No scheduled items from today through ${formatShortDate(windowEnd)} can be changed.`, `No hay elementos programados de hoy al ${formatShortDate(windowEnd)} que se puedan cambiar.`)}</T> : <>
          <Field label={tr('Scheduled item', 'Elemento programado')} error={errs.occurrence}>
            <View testID="whatif-occurrence" accessibilityRole="radiogroup" accessibilityLabel={tr('Scheduled item', 'Elemento programado')} style={{ gap: 6 }}>
              {choices.map((o) => {
                const ex = realExceptionOf(data, o);
                const on = key(o.recurringId, o.originalDate) === occ;
                const amt = o.amountCents ? ` · ${formatCents(o.amountCents, data.accounts.find((a) => a.id === o.accountId)?.currency ?? data.settings.baseCurrency)}` : '';
                return (
                  <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: on }} onPress={() => { setOcc(key(o.recurringId, o.originalDate)); if (!edit) setNewDate(o.date); }} testID="whatif-occurrence-option"
                    style={{ padding: 12, borderRadius: 10, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface }}>
                    <T style={{ fontFamily: on ? FONT.semibold : FONT.regular }}>{`${o.name} · ${formatShortDate(o.date)}${amt}`}</T>
                    {ex && <T variant="footnote" color="textSecondary">{tr(`Already ${ex.action === 'move' ? 'moved' : ex.action === 'override' ? 'amount changed' : 'changed'} in your plan; this replaces it only here.`, `Ya ${ex.action === 'move' ? 'movido' : ex.action === 'override' ? 'con monto cambiado' : 'cambiado'} en tu plan; esto lo reemplaza solo aquí.`)}</T>}
                  </Pressable>
                );
              })}
            </View>
          </Field>
          {kind === 'move' && <Field label={tr('New date', 'Nueva fecha')} error={errs.newDate}><DateField label={tr('New date', 'Nueva fecha')} value={newDate} minimum={today} maximum={windowEnd} onChange={setNewDate} testID="whatif-newdate" /></Field>}
          {kind === 'setAmount' && <Field label={tr('New amount', 'Nuevo monto')} error={errs.amount}><Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" invalid={!!errs.amount} accessibilityLabel={tr('New amount', 'Nuevo monto')} testID="whatif-amount" /><AmountNote text={amount} currency={data.settings.baseCurrency} /></Field>}
        </>)}
        <Button title={busy ? WHATIF_CALCULATING : edit && !isNew ? tr('Save change', 'Guardar cambio') : tr('Add change', 'Agregar cambio')} busy={busy} disabled={busy || (isOcc && !occ)} onPress={() => onSubmit(kind, build())} testID="whatif-save" />
      </ScrollView>
    </Ground>
  );
}
