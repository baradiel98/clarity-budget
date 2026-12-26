import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, View } from 'react-native';
import { accountUsage, adjustBalance, archiveAccount, archiveBalanceReview, createAccount, markTransactionPosted, ownerName, previewBalanceUpdate, updateAccount } from '@clarity/data';
import { OwnerChips, ownerValue } from '../../src/ui/OwnerChips';
import { accountBalance, pendingItems, postedBalance } from '@clarity/engine';
import { BALANCE_ENTRY_HINT, CARD_BALANCE_ENTRY_HINT, cardModeOf, centsToDecimalString, formatCents, formatShortDate, parseBalanceEntry, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, PENDING_PARTIAL_NOTE, PENDING_PARTIAL_TITLE, RECONCILED_MESSAGE, UPDATE_BALANCE_HINT, UPDATE_BALANCE_PENDING_NOTE, type Account, type AccountType, type CardBalanceMode, tr, onLocale, WHY_OFF } from '@clarity/shared';
import { OffNote } from '../../src/ui/OffNote';
import { useToast } from '../../src/ui/Toast';
import { Check } from '../../src/features/Welcome';
import { useSave } from '../../src/state/changes';
import { useData, useRun, useSession } from '../../src/state/session';
import { Button } from '../../src/ui/Button';
import { Card } from '../../src/ui/Card';
import { Field, Input } from '../../src/ui/Field';
import { ListRow } from '../../src/ui/ListRow';
import { Money } from '../../src/ui/Money';
import { Segmented } from '../../src/ui/Segmented';
import { SubScreen } from '../../src/ui/SubScreen';
import { T } from '../../src/ui/Text';
import { AmountNote } from '../../src/ui/AmountNote';

const TYPE__ = (): Record<AccountType, string> => ({ checking: tr('Checking', 'Cuenta corriente'), savings: tr('Savings', 'Ahorros'), cash: tr('Cash', 'Efectivo'), credit_card: tr('Credit card', 'Tarjeta de crédito') });
let TYPE: Record<AccountType, string> = TYPE__();

export default function Accounts() {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const cur = data.settings.baseCurrency;
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<AccountType>('savings');
  const [balance, setBalance] = useState('');
  const [spendable, setSpendable] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cardMode, setCardMode] = useState<CardBalanceMode>('owed');
  const [adjust, setAdjust] = useState<{ id: string } | null>(null);
  const [owning, setOwning] = useState<string | null>(null); // Phase 19b: account whose owner is being chosen
  const [owner, setOwner] = useState('');

  const add = async () => {
    // Phase 4A.5.8: signed balances; cards as Owed / In credit (same parser as web)
    const parsed = parseBalanceEntry(balance, cur, type === 'credit_card' ? cardMode : undefined, true);
    if (!parsed.ok) return setError(parsed.message);
    const r = await run((ctx) => createAccount(ctx, { name, type, currentBalanceCents: parsed.cents, spendable: type === 'credit_card' ? false : spendable, ownerId: owner || null }));
    if (!r.ok) return setError(r.errors[0]?.message ?? '');
    setAdding(false);
    setName('');
    setBalance('');
  };

  return (
    <SubScreen title={tr('Accounts', 'Cuentas')}>
      <Card>
        {data.accounts.map((a, i) => {
          const bal = accountBalance(a, data.transactions, today);
          return (
            <View key={a.id}>
              <ListRow
                last={i === data.accounts.length - 1 && adjust?.id !== a.id && owning !== a.id}
                title={`${a.name}${a.archived ? ' (archived)' : ''}`}
                subtitle={`${TYPE[a.type]}${a.type !== 'credit_card' ? (a.spendable ? tr(' · counts as available cash', ' · cuenta como efectivo disponible') : tr(' · not counted as cash', ' · no cuenta como efectivo')) : bal > 0 ? tr(' · in credit', ' · a favor') : tr(' · owed', ' · adeudado')}${data.people.length ? ` · ${ownerName(data, a)}` : ''}`}
                testID={`account-row-${a.id}`}
                right={<Money cents={a.type === 'credit_card' ? Math.abs(bal) : bal} currency={cur} style={{ fontFamily: 'Inter_600SemiBold' }} />}
                onPress={() =>
                  Alert.alert(a.name, undefined, [
                    { text: tr('Update balance', 'Actualizar saldo'), onPress: () => setAdjust({ id: a.id }) },
                    ...(data.people.length ? [{ text: tr('Belongs to…', 'Pertenece a…'), onPress: () => setOwning(a.id) }] : []),
                    ...(a.type !== 'credit_card' ? [{ text: a.spendable ? tr('Don’t count as available cash', 'No contar como efectivo disponible') : tr('Count as available cash', 'Contar como efectivo disponible'), onPress: () => void saveNow((ctx) => updateAccount(ctx, a.id, { spendable: !a.spendable })) }] : []),
                    {
                      text: a.archived ? tr('Restore', 'Restaurar') : tr('Archive', 'Archivar'),
                      onPress: () => {
                        if (a.archived) return void saveNow((ctx) => updateAccount(ctx, a.id, { archived: false }));
                        // Phase 4A.4.2: review what still uses the account before archiving it
                        const u = accountUsage(data, a.id, today);
                        if (u.recurring.length || u.planned.length || archiveBalanceReview(data, a.id, today).note) router.push({ pathname: '/manage/archive', params: { id: a.id } });
                        else void saveNow((ctx) => archiveAccount(ctx, a.id));
                      },
                    },
                    { text: tr('Cancel', 'Cancelar'), style: 'cancel' },
                  ])
                }
              />
              {adjust?.id === a.id && <UpdateBalancePanel account={a} onDone={() => setAdjust(null)} />}
              {owning === a.id && (
                <View style={{ paddingHorizontal: 16, paddingBottom: 12, gap: 8 }}>
                  <OwnerChips data={data} value={ownerValue(data, a.ownerId)} testID="account-owner" onChange={(o) => void saveNow((ctx) => updateAccount(ctx, a.id, { ownerId: o || null }), { undoLabel: tr('Change owner', 'Cambiar propietario') }).then((r) => { if (r.ok) setOwning(null); })} />
                </View>
              )}
            </View>
          );
        })}
      </Card>
      {adding ? (
        <Card title={tr('New account', 'Nueva cuenta')}>
          <View style={{ gap: 14 }}>
            <Field label={tr('Name', 'Nombre')}><Input value={name} onChangeText={setName} autoFocus /></Field>
            <Segmented label={tr('Type', 'Tipo')} value={type} onChange={(t) => { setType(t); setSpendable(t === 'checking' || t === 'cash'); }} options={[{ value: 'checking', label: tr('Checking', 'Cuenta corriente') }, { value: 'savings', label: tr('Savings', 'Ahorros') }, { value: 'cash', label: tr('Cash', 'Efectivo') }, { value: 'credit_card', label: tr('Card', 'Tarjeta') }]} />
            {type === 'credit_card' && <Segmented label={tr('Card balance', 'Saldo de la tarjeta')} value={cardMode} onChange={setCardMode} options={[{ value: 'owed', label: tr('Owed', 'Adeudado') }, { value: 'credit', label: tr('In credit', 'A favor') }]} />}
            <Field label={type === 'credit_card' ? (cardMode === 'owed' ? tr('Amount owed today', 'Monto adeudado hoy') : tr('Credit on the card today', 'Saldo a favor en la tarjeta hoy')) : tr('Balance today', 'Saldo de hoy')} hint={type === 'credit_card' ? CARD_BALANCE_ENTRY_HINT : BALANCE_ENTRY_HINT}><Input testID="new-account-balance" value={balance} onChangeText={(t) => setBalance(t.replace(/[^\d.,\-\u2212]/g, ''))} keyboardType="numbers-and-punctuation" placeholder="0.00" /><AmountNote text={balance} currency={cur} signed={type !== 'credit_card'} /></Field>
            {type !== 'credit_card' && <Check label={tr('Count toward available cash and Safe to Spend', 'Contar en el efectivo disponible y en Disponible para gastar')} value={spendable} onChange={setSpendable} />}
            <OwnerChips data={data} value={owner} onChange={setOwner} testID="new-account-owner" />
            {type === 'credit_card' && <T variant="footnote" color="textSecondary">{tr('Card purchases count as spending when they happen; paying the card is a transfer, so nothing is counted twice.', 'Las compras con tarjeta cuentan como gasto cuando ocurren; pagar la tarjeta es una transferencia, así que nada se cuenta dos veces.')}</T>}
            {error && <T color="negative">{error}</T>}
            <Button title={tr('Add account', 'Agregar cuenta')} onPress={() => void add()} />
          </View>
        </Card>
      ) : (
        <Button title={tr('Add account', 'Agregar cuenta')} kind="secondary" onPress={() => setAdding(true)} />
      )}
    </SubScreen>
  );
}

const KIND_LABEL__ = (): Record<string, string> => ({ expense: tr('Expense', 'Gasto'), income: tr('Income', 'Ingreso'), refund: tr('Refund', 'Reembolso'), transfer: tr('Transfer', 'Transferencia'), adjustment: tr('Adjustment', 'Ajuste') });
let KIND_LABEL: Record<string, string> = KIND_LABEL__();

/**
 * Update balance (Phase 4A.5.6 posted vs posted; Phase 4A.5.8: signed figures, cards as Owed / In credit, pending items
 * whose amounts match the difference must be resolved first, and an exact match is confirmed without an adjustment).
 */
export function UpdateBalancePanel({ account: a, onDone }: { account: Account; onDone: () => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const isCard = a.type === 'credit_card';
  const posted = postedBalance(a, data.transactions, today);
  const pending = pendingItems(a, data.transactions, today);
  const init = cardModeOf(posted);
  const [mode, setMode] = useState<CardBalanceMode>(init.mode);
  const [value, setValue] = useState(centsToDecimalString(isCard ? init.amountCents : posted));
  const [unrelated, setUnrelated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseBalanceEntry(value, cur, isCard ? mode : undefined);
  const preview = parsed.ok ? previewBalanceUpdate(data, a.id, parsed.cents, today) : null;
  const diff = preview?.differenceCents ?? null;
  // Phase 4A.5.9: exact matches, and pending items in the same direction that could explain part of the difference
  const ids = new Set([...(preview?.matches ?? []).flat(), ...(preview?.partial ?? [])].map((t) => t.id));
  const exactIds = new Set((preview?.matches ?? []).flat().map((t) => t.id));
  const matchItems = pending.filter((t) => ids.has(t.id));
  const blocked = matchItems.length > 0 && !unrelated;
  const shown = (c: number) => (isCard ? -c : c);
  const save = async () => {
    if (!parsed.ok) return setError(parsed.message);
    const r = await run((ctx) => adjustBalance(ctx, a.id, parsed.cents, tr('Matched balance in bank app', 'Saldo igual al de la app del banco'), today, { unrelatedToPending: unrelated }), { undoLabel: diff === 0 ? tr('Balance confirmed', 'Saldo confirmado') : tr('Balance update', 'Actualización de saldo') });
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not update', 'No se pudo actualizar'));
    if (diff === 0) toast({ message: RECONCILED_MESSAGE(a.name, formatShortDate(today)) });
    onDone();
  };
  return (
    <View style={{ gap: 10, paddingVertical: 10 }}>
      <View style={{ gap: 6 }} testID="update-balance-hint">
        <T variant="footnote" color="textSecondary">{tr(`Clarity's posted balance is ${isCard ? (posted > 0 ? `${formatCents(posted, cur)} in credit` : `${formatCents(-posted, cur)} owed`) : formatCents(posted, cur)}. ${isCard ? CARD_BALANCE_ENTRY_HINT : UPDATE_BALANCE_HINT}`, `El saldo procesado de Clarity es ${isCard ? (posted > 0 ? `${formatCents(posted, cur)} a favor` : `${formatCents(-posted, cur)} adeudado`) : formatCents(posted, cur)}. ${isCard ? CARD_BALANCE_ENTRY_HINT : UPDATE_BALANCE_HINT}`)}</T>
        {pending.length > 0 && matchItems.length === 0 && (
          <View testID="update-balance-pending">
            <T variant="footnote">{UPDATE_BALANCE_PENDING_NOTE}</T>
            {pending.map((t) => <T key={t.id} variant="footnote" color="textSecondary">{formatShortDate(t.date)} · {t.merchant || tr('Pending', 'Pendiente')} · {KIND_LABEL[t.kind]} · {formatCents(shown(t.amountCents), cur, { sign: 'always' })}</T>)}
          </View>
        )}
      </View>
      {isCard && <Segmented label={tr('Card balance per bank', 'Saldo de la tarjeta según el banco')} value={mode} onChange={setMode} options={[{ value: 'owed', label: tr('Owed', 'Adeudado') }, { value: 'credit', label: tr('In credit', 'A favor') }]} />}
      <Field label={isCard ? (mode === 'owed' ? tr('Posted amount owed per bank', 'Monto adeudado procesado según el banco') : tr('Posted credit per bank', 'Saldo a favor procesado según el banco')) : tr('Posted balance per bank', 'Saldo procesado según el banco')}>
        <Input testID="update-balance-input" value={value} onChangeText={(t) => { setValue(t.replace(/[^\d.,\-\u2212]/g, '')); setError(null); setUnrelated(false); }} keyboardType="numbers-and-punctuation" autoFocus />
        <AmountNote text={value} currency={cur} signed={!isCard} />
      </Field>
      {matchItems.length > 0 && (
        <View testID="pending-match" style={{ gap: 6 }}>
          <T variant="footnote" style={{ fontFamily: 'Inter_600SemiBold' }}>{exactIds.size ? PENDING_MATCH_TITLE : PENDING_PARTIAL_TITLE}</T>
          <T variant="footnote" color="textSecondary">{exactIds.size ? PENDING_MATCH_NOTE : PENDING_PARTIAL_NOTE(formatCents(shown(diff!), cur, { sign: 'always' }))}</T>
          {(preview?.matches.length ?? 0) > 1 && <T variant="footnote" color="textSecondary">{tr(`${preview!.matches.length} different combinations add up to ${formatCents(shown(diff!), cur, { sign: 'always' })}; Clarity can't tell which, if any, has cleared.`, `${preview!.matches.length} combinaciones distintas suman ${formatCents(shown(diff!), cur, { sign: 'always' })}; Clarity no puede saber cuál, si alguna, ya se procesó.`)}</T>}
          {matchItems.map((t) => (
            <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <T variant="footnote" style={{ flex: 1 }}>{tr(`${formatShortDate(t.date)} · ${t.merchant || 'Pending'} · ${KIND_LABEL[t.kind]} · pending · ${formatCents(shown(t.amountCents), cur, { sign: 'always' })}`, `${formatShortDate(t.date)} · ${t.merchant || 'Pendiente'} · ${KIND_LABEL[t.kind]} · pendiente · ${formatCents(shown(t.amountCents), cur, { sign: 'always' })}`)}</T>
              <Button title={tr('Mark posted', 'Marcar como procesado')} small kind="secondary" onPress={() => void saveNow((ctx) => markTransactionPosted(ctx, t.id), { undoLabel: tr('Marked posted', 'Marcado como procesado') })} />
            </View>
          ))}
          <Check label={PENDING_MATCH_UNRELATED} value={unrelated} onChange={setUnrelated} />
        </View>
      )}
      {diff !== null && diff !== 0 && <T variant="footnote" testID="adjustment-preview">{tr(`Adjustment: ${formatCents(shown(diff), cur, { sign: 'always' })}${isCard ? ' to the amount owed' : ''}`, `Ajuste: ${formatCents(shown(diff), cur, { sign: 'always' })}${isCard ? ' al monto adeudado' : ''}`)}</T>}
      {diff === 0 && <T variant="footnote" color="textSecondary" testID="balance-matches">{tr(`This matches Clarity's posted balance. Confirming records that it was reconciled on ${formatShortDate(today)}; no adjustment is created.`, `Esto coincide con el saldo procesado de Clarity. Al confirmar se registra que se concilió el ${formatShortDate(today)}; no se crea ningún ajuste.`)}</T>}
      {(error ?? (!parsed.ok && value.trim() ? parsed.message : null)) && <T color="negative">{error ?? (parsed.ok ? '' : parsed.message)}</T>}
      <OffNote on={blocked || !value.trim()} testID="balance-why">{blocked ? WHY_OFF.pendingItems() : WHY_OFF.bankBalance()}</OffNote>
      <Button title={diff === 0 ? tr('Confirm balance', 'Confirmar saldo') : tr('Record adjustment', 'Registrar ajuste')} small disabled={diff === null || blocked} onPress={() => void save()} />
    </View>
  );
}

// Phase 20b: module-level wording follows the current language (ES module live bindings, as in terms.ts)
onLocale(() => {
  TYPE = TYPE__();
  KIND_LABEL = KIND_LABEL__();
});
