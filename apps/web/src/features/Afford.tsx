import { CheckCircle2, CircleAlert, CircleMinus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Unfold } from '../ui/Unfold';
import { engineInput } from '@clarity/data';
import { canIAfford } from '@clarity/engine';
import { whatIfRecordLabel } from '@clarity/data';
import { AMOUNT_ZERO, centsToDecimalString, formatShortDate, parseAmountInput, TERMS, WHATIF_FROM_AFFORD, tr } from '@clarity/shared';
import { HANDOFF_FILLED } from '@clarity/ask';
import { useRouter } from '../lib/router';
import { setWhatIfSeed } from '../state/whatif';
import { useHandoffOnce } from '../state/ask';
import { useData, useSession } from '../state/session';
import { useUi } from '../state/ui';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { Money } from '../ui/Money';
import { AccountSelect } from './AddTransaction';

/** Runs the engine's Safe to Spend with one hypothetical purchase. Nothing is saved unless the user taps "Add as transaction". */
export function AffordDialog({ onClose }: { onClose: () => void }) {
  const data = useData();
  const { today } = useSession();
  const ui = useUi();
  const { navigate } = useRouter();
  const cur = data.settings.baseCurrency;
  // Phase 7D: optional starting values handed over from Ask (only what Ask resolved); validation and calculation unchanged
  const handoff = useHandoffOnce('afford');
  const [amount, setAmount] = useState(handoff?.amountCents !== undefined ? centsToDecimalString(handoff.amountCents, cur) : '');
  const [label, setLabel] = useState('');
  const [accountId, setAccountId] = useState(handoff?.accountId ?? data.settings.defaultAccountId ?? data.accounts.find((a) => a.spendable)?.id ?? data.accounts[0]?.id ?? '');
  const [date, setDate] = useState(handoff?.date ?? today);
  const cents = parseAmountInput(amount, cur);
  const result = useMemo(() => (cents && cents > 0 && accountId ? canIAfford(engineInput(data, today), { amountCents: cents, accountId, date, label }) : null), [cents, accountId, date, label, data, today]);

  // Phase 62 (review M6): while there is no answer, the reason is said under the amount (one that can't be read says its own)
  const why = result ? null : !amount.trim() ? tr('Enter an amount to see the answer.', 'Escribe un monto para ver la respuesta.') : cents === 0 ? AMOUNT_ZERO() : cents !== null && !accountId ? tr('Choose the account you would pay with.', 'Elige la cuenta con la que pagarías.') : null;

  // move_first and unverified are never a plain yes (Phase 4A.4).
  const tone = result?.verdict === 'yes' ? 'pos' : result?.verdict === 'no' ? 'neg' : 'warn';
  const Icon = result?.verdict === 'yes' ? CheckCircle2 : result?.verdict === 'no' ? CircleAlert : CircleMinus;

  return (
    <Dialog
      title={TERMS.canIAfford}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-ghost" onClick={onClose}>{tr('Close', 'Cerrar')}</button>
          {/* Phase 5B.2 (D1): carry this purchase into What-if, in memory only; nothing is recorded */}
          <button className="btn btn-ghost" disabled={!result} aria-describedby={why ? 'afford-why' : undefined} data-testid="afford-whatif" onClick={() => { setWhatIfSeed({ id: 'afford', kind: 'purchase', accountId, date, amountCents: cents!, label: whatIfRecordLabel(label, 'purchase') }); onClose(); navigate('/what-if'); }}>
            {WHATIF_FROM_AFFORD}
          </button>
          <button className="btn btn-secondary" disabled={!result} aria-describedby={why ? 'afford-why' : undefined} onClick={() => { onClose(); ui.openAdd({ kind: 'expense', amountCents: cents!, accountId, date, merchant: label }); }}>
            {tr('Add as transaction', 'Agregar como movimiento')}
          </button>
        </>
      }
    >
      <div className="stack">
        {handoff && <p className="hint" style={{ margin: 0 }} data-testid="afford-handoff-note">{HANDOFF_FILLED}</p>}
        <Field label={tr('How much?', '¿Cuánto?')} hint={why && <span id="afford-why" data-testid="afford-why">{why}</span>}>{(id) => <AmountInput id={id} value={amount} onChange={setAmount} currency={cur} large autoFocus data-testid="afford-amount" />}</Field>
        {/* Phase 55: the answer opens under the fields; kept in one block with them, so the space above it opens too */}
        <div>
        <div className="form-grid">
          <Field label={tr('What is it? (optional)', '¿Qué es? (opcional)')} className="full">{(id) => <input id={id} className="input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={tr('e.g. New headphones', 'p. ej. Audífonos nuevos')} />}</Field>
          <Field label={tr('Pay with', 'Pagar con')}>{(id) => <AccountSelect id={id} value={accountId} onChange={setAccountId} />}</Field>
          <Field label={tr('When', 'Cuándo')}>{(id) => <input id={id} className="input" type="date" min={today} value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
        </div>
        <Unfold open={!!result}>{() => result && (
          <div className="card" style={{ background: 'var(--c-surface-muted)', border: 0, marginTop: 'var(--space-lg)' }} data-testid="afford-result" aria-live="polite">
            <div className={`row ${tone}`} style={{ fontWeight: 600, fontSize: 'var(--fs-lg)' }} data-testid="afford-headline"><Icon size={20} /> {result.headline}</div>
            {result.verdict !== 'unverified' && <div className="facts" style={{ borderTop: 0, paddingTop: 0 }}>
              <div><div className="k">{tr(`${TERMS.safeToSpend} now`, `${TERMS.safeToSpend} ahora`)}</div><div className="v"><Money cents={result.before.cents} currency={cur} /></div></div>
              <div><div className="k">{tr('Safe to Spend after this purchase', 'Disponible para gastar después de esta compra')}</div><div className={`v ${result.after.cents < 0 ? 'neg' : ''}`}><Money cents={result.after.cents} currency={cur} /></div></div>
              <div><div className="k">{tr('Lowest balance after this purchase', 'Saldo más bajo después de esta compra')}</div><div className={`v ${result.after.lowPoint.cents < 0 ? 'neg' : ''}`}><Money cents={result.after.lowPoint.cents} currency={cur} /> <span className="faint t-footnote">{formatShortDate(result.after.lowPoint.date)}</span></div></div>
            </div>}
            {result.shortfallNote && <p className={`t-callout ${result.verdict === 'no' ? 'neg' : ''}`} style={{ marginBottom: 0 }} data-testid="afford-short">{result.shortfallNote}</p>}
            <p className="t-footnote" style={{ marginBottom: 0 }} data-testid="afford-scope">{result.scope}</p>
            {result.notes.map((n) => <p key={n} className="t-footnote muted" style={{ marginBottom: 0 }} data-testid="afford-note">{n}</p>)}
            <p className="hint" style={{ marginBottom: 0 }}>{tr('This is a what-if. Nothing has been saved.', 'Esto es una simulación. No se guardó nada.')}</p>
          </div>
        )}</Unfold>
        </div>
      </div>
    </Dialog>
  );
}
