import { router } from 'expo-router';
import { Info, RotateCcw } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AccessibilityInfo, Pressable, Text, TextInput, View } from 'react-native';
import {
  ASK_UI, askAnnouncement, BASIS_LABEL, evidenceRecords, explanationFor, handoffOf, HANDOFF_UI, isStale, MAX_QUESTION_LENGTH, workingActions,
  type AnswerResponse, type Basis, type Evidence, type Fact, type Line, type Response, type WorkingAction,
} from '@clarity/ask';
import { formatCents, formatShortDate, tr, onLocale, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../src/ui/OffNote';
import { useAskHistory, useHandoffs, type AskEntry, type AskSource } from '../src/state/ask';
import { setExplain } from '../src/state/nav';
import { useData, useSession, useWorkspaceRevision } from '../src/state/session';
import { Button, LinkButton } from '../src/ui/Button';
import { Badge, Card } from '../src/ui/Card';
import { Field, Input } from '../src/ui/Field';
import { SubScreen } from '../src/ui/SubScreen';
import { T } from '../src/ui/Text';
import { FONT, font, useTheme } from '../src/ui/theme';
import { FoldArrow, LeavingRows, Unfold } from '../src/ui/Unfold';

/**
 * Phase 7C: Ask Clarity on mobile. Answers come only from packages/ask (validated there) and are shown with the same
 * shared presentation helpers as the web screen; this screen adds no amount, total, record or explanation of its own.
 * Each question is answered on its own; the history is kept for this session only (see src/state/ask.tsx).
 */
const ASK_PRIVACY_MOBILE__ = () => (tr('Questions and answers stay on this phone and aren’t saved. They are cleared when Clarity locks or the app restarts.', 'Las preguntas y respuestas se quedan en este teléfono y no se guardan. Se borran cuando Clarity se bloquea o la app se reinicia.'));
export let ASK_PRIVACY_MOBILE = ASK_PRIVACY_MOBILE__();

export default function AskScreen() {
  const { entries, submit, clear } = useAskHistory();
  const handoffs = useHandoffs();
  useEffect(() => { handoffs?.consume(); }, [handoffs]); // opening Ask drops a handoff that wasn't used
  const [text, setText] = useState('');
  const inputRef = useRef<ComponentRef<typeof TextInput>>(null);
  const { c } = useTheme();

  const run = (source: AskSource, againOf?: number) => {
    const e = submit(source, againOf);
    AccessibilityInfo.announceForAccessibility(askAnnouncement(e.response));
  };
  const send = () => {
    const q = text.trim();
    if (!q) return;
    run({ kind: 'text', text: q });
    setText('');
  };

  return (
    <SubScreen title={ASK_UI.title} backLabel={null}>
      <T color="textSecondary" testID="ask-intro">{ASK_UI.intro}</T>
      <Card>
        <View style={{ gap: 12 }}>
          <Field label={tr('Your question', 'Tu pregunta')}>
            <Input
              ref={inputRef} testID="ask-input" value={text} onChangeText={setText} maxLength={MAX_QUESTION_LENGTH}
              placeholder={tr('e.g. How much did I spend last month?', 'p. ej., ¿Cuánto gasté el mes pasado?')} accessibilityLabel={tr('Your question', 'Tu pregunta')} accessibilityHint={tr('Ask about your records, schedule or forecast', 'Pregunta sobre tus registros, tu programación o tu pronóstico')}
              returnKeyType="send" onSubmitEditing={send} submitBehavior="submit" autoCorrect autoCapitalize="sentences"
            />
          </Field>
          <Button title={tr('Ask', 'Preguntar')} onPress={send} disabled={!text.trim()} testID="ask-submit" accessibilityLabel={tr('Ask', 'Preguntar')} />
          <OffNote on={!text.trim()} keep testID="ask-why" align="center">{WHY_OFF.ask()}</OffNote>
          <View accessibilityLabel={tr('Suggested questions', 'Preguntas sugeridas')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ASK_UI.suggestions.map((s) => (
              <Pressable key={s} testID="ask-suggestion" accessibilityRole="button" onPress={() => run({ kind: 'text', text: s })}
                style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1, borderColor: c.borderStrong, backgroundColor: pressed ? c.surfaceMuted : c.surface, maxWidth: '100%' })}>
                <T variant="footnote" color="textSecondary">{s}</T>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }}>
            <Info size={14} color={c.textTertiary} style={{ marginTop: 2 }} />
            <T variant="caption" color="textTertiary" style={{ flex: 1 }} testID="ask-privacy">{ASK_PRIVACY_MOBILE}</T>
          </View>
        </View>
      </Card>

      {entries.length > 0 && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }} accessibilityRole="header">{tr(`This session · ${entries.length} question${entries.length === 1 ? '' : 's'}`, `Esta sesión · ${entries.length} ${entries.length === 1 ? 'pregunta' : 'preguntas'}`)}</T>
          <LinkButton title={tr('Clear answers', 'Borrar respuestas')} testID="ask-clear" onPress={() => { clear(); AccessibilityInfo.announceForAccessibility(ASK_UI.cleared); inputRef.current?.focus(); }} />
        </View>
      )}
      <View testID="ask-history" accessibilityLabel={tr('Answers, newest first', 'Respuestas, la más reciente primero')} style={{ gap: 16 }}>
        <LeavingRows gap={16} rows={entries.map((e) => ({ key: String(e.id), node: <EntryCard entry={e} onAsk={run} /> }))} />
      </View>
    </SubScreen>
  );
}

function EntryCard({ entry, onAsk }: { entry: AskEntry; onAsk: (s: AskSource, againOf?: number) => void }) {
  const revision = useWorkspaceRevision();
  const { today } = useSession();
  const { c } = useTheme();
  const r = entry.response;
  const stale = isStale(r, { revision, today });
  const question = entry.source.kind === 'text' ? entry.source.text : entry.source.question;
  return (
    <View testID="ask-entry" style={{ backgroundColor: c.surface, borderRadius: 14, borderWidth: 1, borderColor: c.border, padding: 16, gap: 12 }}>
      <View style={{ gap: 2, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: c.border }}>
        <T variant="headline" accessibilityRole="header" testID="ask-question">{question}</T>
        {entry.source.kind === 'choice' && <T variant="caption" color="textTertiary" testID="ask-choice">{tr(`Your choice: ${entry.source.label}`, `Tu elección: ${entry.source.label}`)}</T>}
        <T variant="caption" color="textTertiary">{tr(`Calculated ${r.asOf.today === today ? 'today' : `on ${formatShortDate(r.asOf.today)}`}${entry.againOf ? ' · asked again' : ''}`, `Calculado ${r.asOf.today === today ? 'hoy' : `el ${formatShortDate(r.asOf.today)}`}${entry.againOf ? ' · preguntado de nuevo' : ''}`)}</T>
      </View>
      {stale && (
        <View testID="ask-stale" accessibilityRole="alert" style={{ backgroundColor: c.warningSoft, borderRadius: 8, padding: 12, gap: 8 }}>
          <T variant="footnote" color="warning" style={{ fontFamily: FONT.medium }}>{r.asOf.today !== today ? ASK_UI.staleDay : ASK_UI.staleData}</T>
          <Button small kind="secondary" title={ASK_UI.askAgain} icon={<RotateCcw size={14} color={c.text} />} testID="ask-again" style={{ alignSelf: 'flex-start' }} onPress={() => onAsk(entry.source, entry.id)} />
        </View>
      )}
      <View testID={`ask-type-${r.type}`} style={{ gap: 10, opacity: stale ? 0.6 : 1 }}>
        {r.type === 'answer' && <AnswerBody r={r} stale={stale} />}
        {r.type === 'clarify' && (
          <>
            <Badge label={ASK_UI.clarifyBadge} />
            <T variant="callout">{r.question}</T>
            {r.options.length > 0 ? (
              <View accessibilityLabel={tr('Choose one', 'Elige una')} style={{ gap: 8 }}>
                {r.options.map((o) => <Button key={o.label} kind="secondary" small title={o.label} testID="ask-option" disabled={stale} style={{ alignSelf: 'stretch' }}
                  onPress={() => onAsk({ kind: 'choice', query: o.query, label: o.label, question })} />)}
              </View>
            ) : <T variant="footnote" color="textTertiary">{ASK_UI.clarifyNoOptions}</T>}
          </>
        )}
        {r.type === 'unsupported' && (
          <>
            <Badge label={ASK_UI.unsupportedBadge} />
            <T variant="callout" testID="ask-unsupported">{r.message}</T>
            <T variant="footnote" color="textTertiary">{ASK_UI.unsupportedHint}</T>
            <View style={{ gap: 2 }}>{r.examples.map((x) => <LinkButton key={x} title={x} testID="ask-example" onPress={() => onAsk({ kind: 'text', text: x })} />)}</View>
          </>
        )}
        {r.type === 'capture_handoff' && (
          <>
            <Badge label={ASK_UI.captureBadge} />
            <T variant="callout" testID="ask-capture">{r.message}</T>
            <T variant="footnote" color="textTertiary">{ASK_UI.captureNote}</T>
            <HandoffAction r={r} stale={stale} />
          </>
        )}
      </View>
    </View>
  );
}

/**
 * Phase 7D: "Open Capture", "Open What-if" or "Open Can I afford?" with this answer's resolved details filled in for
 * review. Checked again right before opening; an out-of-date or no-longer-valid handoff is refused with a reason.
 */
function HandoffAction({ r, stale }: { r: Response; stale: boolean }) {
  const p = useMemo(() => handoffOf(r), [r]);
  const api = useHandoffs();
  const [refused, setRefused] = useState<string | null>(null);
  if (!p || !api || stale) return null;
  const open = () => {
    const check = api.start(p);
    if (!check.ok) {
      const why = check.reason === 'stale' ? HANDOFF_UI.stale : HANDOFF_UI.invalid;
      setRefused(why);
      AccessibilityInfo.announceForAccessibility(why);
      return;
    }
    try {
      router.push(p.handoff.kind === 'capture' ? '/capture' : p.handoff.kind === 'what_if' ? '/what-if' : '/afford');
    } catch {
      api.consume(); // never leave a handoff waiting after a failed navigation
    }
  };
  return (
    <View testID="ask-handoff" style={{ gap: 4 }}>
      <Button small kind="secondary" title={HANDOFF_UI[p.handoff.kind]} testID={`ask-handoff-${p.handoff.kind}`} style={{ alignSelf: 'flex-start' }} onPress={open} />
      <T variant="caption" color="textTertiary">{HANDOFF_UI.note}</T>
      {refused && <T variant="footnote" color="warning" accessibilityRole="alert" testID="ask-handoff-refused">{refused}</T>}
    </View>
  );
}

const BASIS_TONE: Partial<Record<Basis, 'accent' | 'warn'>> = { hypothetical: 'accent', pending: 'warn' };
function BasisBadge({ basis }: { basis: Basis }) {
  return <View testID="ask-basis" accessibilityLabel={tr(`Basis: ${BASIS_LABEL[basis]}`, `Base: ${BASIS_LABEL[basis]}`)}><Badge label={BASIS_LABEL[basis]} tone={BASIS_TONE[basis] ?? 'neutral'} /></View>;
}

/** A line of text with its amounts (each from a Fact, never typed into the template). */
function LineText({ line, facts, stale, variant = 'callout' }: { line: Line; facts: readonly Fact[]; stale: boolean; variant?: 'callout' | 'headline' | 'footnote' }) {
  return (
    <T variant={variant}>
      {line.map((s, i) => {
        if (typeof s === 'string') return <Text key={i}>{s}</Text>;
        if ('name' in s) return <Text key={i} style={font(FONT.semibold)}>{s.name}</Text>;
        const f = facts.find((x) => x.id === s.fact);
        if (!f) return null;
        return (
          <Text key={i} style={{ ...font(FONT.semibold), fontVariant: ['tabular-nums'], textDecorationLine: stale ? 'line-through' : f.basis === 'estimated' || f.basis === 'hypothetical' ? 'underline' : 'none', textDecorationStyle: stale ? 'solid' : 'dotted' }}>
            {formatCents(f.cents, f.currency)}{f.separateCurrency ? ` ${f.currency}` : ''}
          </Text>
        );
      })}
    </T>
  );
}

function AnswerBody({ r, stale }: { r: AnswerResponse; stale: boolean }) {
  const { c } = useTheme();
  const bases = [...new Set(r.facts.map((f) => f.basis))];
  return (
    <View testID="ask-answer" style={{ gap: 10 }}>
      {r.intent === 'what_if' && (
        <View testID="ask-whatif" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, backgroundColor: c.accentSoft, borderLeftWidth: 3, borderLeftColor: c.accent, borderRadius: 8, padding: 10 }}>
          <Badge label={tr('What-if', 'Simulación')} tone="accent" />
          <T variant="footnote" style={{ fontFamily: FONT.semibold }}>{ASK_UI.whatIf}</T>
        </View>
      )}
      {bases.length > 0 && <View accessibilityLabel={tr('Kinds of figures in this answer', 'Tipos de cifras en esta respuesta')} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{bases.map((b) => <BasisBadge key={b} basis={b} />)}</View>}
      <View testID="ask-headline"><LineText line={r.headline} facts={r.facts} stale={stale} variant="headline" /></View>
      {r.lines.length > 0 && (
        <View testID="ask-lines" style={{ gap: 4 }}>
          {r.lines.map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <T variant="footnote" color="textTertiary">•</T>
              <View style={{ flex: 1 }}><LineText line={l} facts={r.facts} stale={stale} variant="footnote" /></View>
            </View>
          ))}
        </View>
      )}
      {r.facts.length > 0 && <Figures facts={r.facts} stale={stale} />}
      {r.caveats.length > 0 && (
        <View testID="ask-caveats" accessibilityLabel={tr('What this answer counts', 'Qué cuenta esta respuesta')} style={{ gap: 2 }}>
          {r.caveats.map((x) => <T key={x} variant="caption" color="textTertiary">{x}</T>)}
        </View>
      )}
      <Records evidence={r.evidence} asOfToday={r.asOf.today} />
      <HandoffAction r={r} stale={stale} />
      <Actions r={r} stale={stale} />
    </View>
  );
}

function Disclosure({ title, open, onToggle, testID }: { title: string; open: boolean; onToggle: () => void; testID: string }) {
  const { c } = useTheme();
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 40, borderTopWidth: 1, borderTopColor: c.border, paddingTop: 6 }}>
      <FoldArrow open={open} color={c.textSecondary} size={16} />
      <T variant="footnote" color="textSecondary" style={{ fontFamily: FONT.semibold }}>{title}</T>
    </Pressable>
  );
}

function Figures({ facts, stale }: { facts: readonly Fact[]; stale: boolean }) {
  const [open, setOpen] = useState(facts.length <= 8);
  const { c } = useTheme();
  return (
    <View>
      <Disclosure title={ASK_UI.figures(facts.length)} open={open} onToggle={() => setOpen((o) => !o)} testID="ask-figures" />
      <Unfold open={open}>{() => facts.map((f) => (
        <View key={f.id} testID="ask-fact" accessible accessibilityLabel={`${f.label}: ${formatCents(f.cents, f.currency)} ${f.currency}, ${BASIS_LABEL[f.basis]}${f.date ? `, ${formatShortDate(f.date)}` : ''}`}
          style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border, gap: 4 }}>
          <T variant="footnote">{f.label}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            <T variant="footnote" num style={{ fontFamily: FONT.semibold, textDecorationLine: stale ? 'line-through' : 'none' }} testID="ask-fact-amount">{formatCents(f.cents, f.currency)}</T>
            <T variant="caption" color="textTertiary" testID="ask-fact-currency">{f.currency}</T>
            <BasisBadge basis={f.basis} />
            <T variant="caption" color="textTertiary" style={{ marginLeft: 'auto' }} testID="ask-fact-date">{f.date ? formatShortDate(f.date) : tr('No date', 'Sin fecha')}</T>
          </View>
        </View>
      ))}</Unfold>
    </View>
  );
}

const RECORDS_SHOWN = 100;
function Records({ evidence, asOfToday }: { evidence: readonly Evidence[]; asOfToday: string }) {
  const data = useData();
  const rows = useMemo(() => evidenceRecords(evidence, data, asOfToday), [evidence, data, asOfToday]);
  const [open, setOpen] = useState(false);
  const { c } = useTheme();
  if (rows.length === 0) return null;
  return (
    <View>
      <Disclosure title={ASK_UI.records(rows.length)} open={open} onToggle={() => setOpen((o) => !o)} testID="ask-records" />
      <Unfold open={open}>{() => (
        <View testID="ask-record-list">
          {rows.slice(0, RECORDS_SHOWN).map((x) => (
            <View key={x.key} testID="ask-record" accessible style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, paddingVertical: 8, borderTopWidth: 1, borderTopColor: c.border }}>
              <View style={{ flex: 1 }}>
                <T variant="footnote" color={x.missing ? 'textTertiary' : 'text'} style={{ fontFamily: x.missing ? FONT.regular : FONT.semibold, fontStyle: x.missing ? 'italic' : 'normal' }}>{x.title}</T>
                <T variant="caption" color="textTertiary">{x.meta}</T>
              </View>
              {x.cents !== undefined && <T variant="footnote" num style={{ fontFamily: FONT.semibold }}>{formatCents(x.cents, x.currency!)}</T>}
            </View>
          ))}
          {rows.length > RECORDS_SHOWN && <T variant="caption" color="textTertiary">{tr(`And ${rows.length - RECORDS_SHOWN} more.`, `Y ${rows.length - RECORDS_SHOWN} más.`)}</T>}
        </View>
      )}</Unfold>
    </View>
  );
}

/** Only actions that work on mobile now (the Transactions tab has no filter link, so it isn't offered). */
function Actions({ r, stale }: { r: AnswerResponse; stale: boolean }) {
  const data = useData();
  const { today } = useSession();
  const shown = workingActions(r, stale, { transactionsLink: 'none' });
  if (shown.length === 0) return null;
  const go = (a: WorkingAction) => {
    if (a.kind === 'open_explain') { const ex = explanationFor(a.target, data, today); if (ex) { setExplain(ex); router.push('/explain'); } return; }
    router.push(a.kind === 'open_planning' ? '/planning' : a.kind === 'open_insights' ? '/insights' : a.kind === 'open_backup' ? '/manage/backup' : '/transactions');
  };
  return (
    <View testID="ask-actions" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {shown.map((a, i) => <Button key={i} small kind="secondary" title={a.label} testID={`ask-action-${a.kind}`} onPress={() => go(a)} />)}
    </View>
  );
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  ASK_PRIVACY_MOBILE = ASK_PRIVACY_MOBILE__();
});
