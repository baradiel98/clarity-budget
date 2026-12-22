import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { CalendarDays, LayoutGrid, NotebookPen, Wallet, type LucideIcon } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { addTransaction, QUICK_ADD_UI, quickAddView, quickCategories, quickShown, quickToFull, type QuickDraft, type TxInput } from '@clarity/data';
import { buildMerchantMemory, merchantKey } from '@clarity/engine';
import { formatCents, formatShortDate, TERMS, tr } from '@clarity/shared';
import { useUndo } from '../state/changes';
import type { AddPrefill } from '../state/nav';
import { useData, useRun, useSession } from '../state/session';
import { Button, LinkButton } from '../ui/Button';
import { useCategoryColors } from '../ui/CatCircle';
import { Chip } from '../ui/Chip';
import { DateField } from '../ui/DateField';
import { Input } from '../ui/Field';
import { CategoryIcon } from '../ui/icons';
import { Keypad } from '../ui/Keypad';
import { KINDS } from '../ui/kinds';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { Ground } from '../ui/Sky';
import { T } from '../ui/Text';
import { FONT, mixHex, useTheme } from '../ui/theme';
import { Arrive } from '../ui/Unfold';
import { useToast } from '../ui/Toast';
import { Check } from './Welcome';

const FIRST = 8; // with "All", three full rows of three

/**
 * Phase 30 (the web's features/QuickAdd.tsx): an expense on one screen: amount, category, Save. Account, date and notes are
 * small buttons that show what is already filled in. "More options", or another type, opens the full form with everything
 * typed so far. The rules are the full form's own (data/quickAdd.ts).
 */
export function QuickAdd({ onMore }: { onMore: (p: AddPrefill) => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const undoLast = useUndo();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const { c, scheme } = useTheme();
  const cur = data.settings.baseCurrency;
  const form = useRef<ScrollViewInstance>(null);
  const [amount, setAmount] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [where, setWhere] = useState('');
  const [account, setAccount] = useState<string | null>(null);
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [link, setLink] = useState<boolean | null>(null);
  const [open, setOpen] = useState<null | 'account' | 'date' | 'notes'>(null);
  const [all, setAll] = useState(false);
  const [sure, setSure] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cats = useMemo(() => quickCategories(data, today), [data, today]);
  const colors = useCategoryColors(data.categories);
  const memory = useMemo(() => buildMerchantMemory(data.transactions, merchantKey), [data.transactions]);
  const draft: QuickDraft = { amount, categoryId: picked, where, accountId: account, date, notes, link };
  const v = quickAddView(data, today, draft, memory);
  const shown = all ? cats : quickShown(cats, v.category, FIRST);
  const asking = !!v.duplicate && sure === v.key;
  const toEnd = () => setTimeout(() => form.current?.scrollToEnd({ animated: true }), 50); // what opens or appears last is above the keypad

  const fail = (m: string) => {
    setError(m);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    toEnd();
  };
  const save = async () => {
    if (v.problem) return fail(v.problem.text);
    setError(null);
    if (v.duplicate && !asking) {
      setSure(v.key);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      toEnd();
      return;
    }
    const label = `${v.merchant} ${formatCents(-v.input.amountCents, cur, { sign: 'always' })}`;
    setBusy(true);
    const r = await run((ctx) => addTransaction(ctx, v.input), { undoLabel: label });
    setBusy(false);
    if (!r.ok) return fail(r.errors.map((e) => e.message).join(' '));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    toast({ message: `${tr('Added', 'Se agregó')} ${label}`, action: { label: tr('Undo', 'Deshacer'), run: undoLast() } });
    router.back();
  };
  const full = (kind: TxInput['kind']) => onMore(quickToFull(data, v, draft, kind));

  const cat = (key: string, name: string, icon: React.ReactNode, onPress: () => void, tint: string | undefined, on?: boolean) => (
    <Pressable key={key} testID={`qa-cat-${key}`} accessibilityRole="button" accessibilityLabel={name} accessibilityState={on === undefined ? {} : { selected: on }}
      onPress={() => { void Haptics.selectionAsync(); onPress(); }}
      style={({ pressed }) => ({ width: '33.333%', minHeight: 76, alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 2, borderRadius: 18, borderWidth: 1, borderColor: on ? c.text : 'transparent', backgroundColor: on ? c.surface : 'transparent', opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: !tint ? c.surfaceMuted : on ? tint : mixHex(tint, c.surface, scheme === 'dark' ? 0.22 : 0.14) }}>{icon}</View>
      <T variant="caption" color={on ? 'text' : 'textSecondary'} maxFontSizeMultiplier={1.4} style={{ textAlign: 'center', ...(on ? { fontFamily: FONT.semibold } : {}) }}>{name}</T>
    </Pressable>
  );
  const pill = (k: 'account' | 'date' | 'notes', Icon: LucideIcon, text: string, name: string) => (
    <Pressable testID={`qa-${k}`} accessibilityRole="button" accessibilityLabel={`${name}: ${text}`} accessibilityState={{ expanded: open === k }}
      onPress={() => { setOpen(open === k ? null : k); if (open !== k) toEnd(); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, maxWidth: '100%', paddingHorizontal: 14, borderRadius: 22, borderWidth: 1, borderColor: open === k ? c.text : c.border, backgroundColor: c.surface }}>
      <Icon size={15} color={c.textSecondary} />
      <T variant="footnote" numberOfLines={1} style={{ flexShrink: 1 }}>{text}</T>
    </Pressable>
  );

  return (
    <Ground>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 }}>
        <LinkButton title={tr('Cancel', 'Cancelar')} color="textSecondary" onPress={() => router.back()} />
        <T variant="headline" accessibilityRole="header" style={{ flexShrink: 1, textAlign: 'center' }}>{TERMS.addTransaction}</T>
        <View style={{ width: 52 }} />
      </View>
      <ScrollView ref={form} testID="quick-add" keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 16, gap: 12, paddingBottom: 16 }}>
        <Segmented label={tr('Type', 'Tipo')} value="expense" options={KINDS()} onChange={(k) => { if (k !== 'expense') full(k); }} />
        <Money cents={v.cents ?? 0} currency={cur} variant="hero" style={{ textAlign: 'center' }} accessibilityRole="text" />
        <View accessibilityLabel={tr('Category', 'Categoría')} style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 2 }}>
          {shown.map((x) => {
            const on = x.id === v.category?.id;
            const tint = colors.get(x.id);
            return cat(x.id, x.name, <CategoryIcon name={x.icon} size={19} color={on && tint ? c.surface : tint ?? c.textSecondary} />, () => setPicked(x.id), tint, on);
          })}
          {!all && cats.length > FIRST && cat('all', QUICK_ADD_UI.all, <LayoutGrid size={19} color={c.textSecondary} />, () => setAll(true), undefined)}
        </View>
        <Input value={where} onChangeText={setWhere} placeholder={QUICK_ADD_UI.where} accessibilityLabel={QUICK_ADD_UI.whereLabel} autoCorrect={false} returnKeyType="done" testID="qa-where" />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {pill('account', Wallet, v.accountName, tr('Account', 'Cuenta'))}
          {pill('date', CalendarDays, date === today ? tr('Today', 'Hoy') : formatShortDate(date), tr('Date', 'Fecha'))}
          {pill('notes', NotebookPen, notes.trim() || QUICK_ADD_UI.addNote, tr('Notes', 'Notas'))}
        </View>
        {open === 'account' && (
          <Arrive style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {data.accounts.filter((a) => !a.archived).map((a) => <Chip key={a.id} label={a.name} on={a.id === v.accountId} onPress={() => { setAccount(a.id); setOpen(null); }} />)}
          </Arrive>
        )}
        {open === 'date' && <Arrive><DateField label={tr('Date', 'Fecha')} value={date} onChange={setDate} startOpen /></Arrive>}
        {open === 'notes' && <Arrive><Input autoFocus value={notes} onChangeText={setNotes} accessibilityLabel={tr('Notes', 'Notas')} returnKeyType="done" /></Arrive>}
        {v.occurrence && <Check label={QUICK_ADD_UI.bill(v.occurrence.name, v.occurrence.date)} value={v.linked} onChange={setLink} />}
        {v.history && <T variant="footnote" color="textSecondary">{QUICK_ADD_UI.history(v.accountName)}</T>}
        {asking && <T color="warning" accessibilityRole="alert">{QUICK_ADD_UI.duplicate}</T>}
        {error && <T color="negative" accessibilityRole="alert">{error}</T>}
      </ScrollView>
      <View style={{ paddingHorizontal: 12, paddingBottom: insets.bottom + 8, borderTopWidth: 1, borderTopColor: c.border }}>
        <Keypad value={amount} onChange={setAmount} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ paddingHorizontal: 8 }}><LinkButton title={QUICK_ADD_UI.more} color="textSecondary" onPress={() => full('expense')} testID="qa-more" /></View>
          <View style={{ flex: 1 }}><Button title={asking ? tr('Save anyway', 'Guardar de todos modos') : tr('Save', 'Guardar')} busy={busy} onPress={() => void save()} /></View>
        </View>
      </View>
    </Ground>
  );
}
