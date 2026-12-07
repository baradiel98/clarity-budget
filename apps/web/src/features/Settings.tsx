import { Archive, ArchiveRestore, ChevronRight, Download, FileClock, Fingerprint, KeyRound, Landmark, Lock, Pencil, Plus, RefreshCw, Scale, ShieldCheck, SlidersHorizontal, Tags, Trash2, Upload, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { passkeySupport } from '../platform/passkey';
import { accountUsage, BAR_STYLE_UI, barStyleOf, adjustBalance, archiveAccount, markTransactionPosted, previewBalanceUpdate, archiveBalanceReview, archiveTargets, createAccount, createCategory, describeUsage, exportTransactionsCsv, addPerson, householdPeople, HOUSEHOLD_UI, ownerName, PAUSE_NOTE, removePerson, renamePerson, updateAccount, updateCategory, updateSettings, WorkspaceStore, type ArchivePlan } from '@clarity/data';
import { accountBalance, pendingItems, postedBalance } from '@clarity/engine';
import { BACKUP_EXTENSION } from '@clarity/security';
import { RECOVERY_RESET_UI, recoveryResetError } from '@clarity/data';
import { BALANCE_ENTRY_HINT, CARD_BALANCE_ENTRY_HINT, cardModeOf, centsToDecimalString, formatShortDate, NO_SYNC_NOTICE, parseAmountInput, parseBalanceEntry, formatCents, LANGUAGE_UI, tr, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, PENDING_PARTIAL_NOTE, PENDING_PARTIAL_TITLE, RECONCILED_MESSAGE, TERMS, UPDATE_BALANCE_HINT, UPDATE_BALANCE_PENDING_NOTE, type Account, type AccountType, type CardBalanceMode } from '@clarity/shared';
import { useRouter } from '../lib/router';
import { downloadText, pickFile, stamp } from '../platform/files';
import { buildId, checkForUpdate } from '../platform/update';
import { useData, useRun, useSession, useStore } from '../state/session';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { CategoryIcon, CATEGORY_ICON_NAMES } from '../ui/icons';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../ui/Toast';
import { ImportHistory } from './Import';
import { DeleteEverything } from './Lock';
import { PassphraseFields, passphraseValid } from './Passphrase';
import { RecoveryKeyStep } from './RecoveryKey';
import { Spinner } from '../ui/Spinner';
import { OwnerSelect } from '../ui/OwnerSelect';
import { useLanguage } from '../state/language';

const SECTION_IDS = ['accounts', 'household', 'categories', 'preferences', 'security', 'backup', 'imports', 'data'] as const;
/** Phase 20: read at render, in the current language. */
const sectionLabel = (id: (typeof SECTION_IDS)[number]): string =>
  ({
    accounts: tr('Accounts', 'Cuentas'), household: tr('Household', 'Hogar'), categories: tr('Categories', 'Categorías'), preferences: tr('Preferences', 'Preferencias'),
    security: tr('Security', 'Seguridad'), backup: tr('Backup & export', 'Copia de seguridad y exportación'), imports: tr('Import history', 'Historial de importaciones'), data: tr('Privacy & data', 'Privacidad y datos'),
  })[id];
/** Phase 10G: an iOS-style icon square per section (Settings reads like a grouped list on phones). */
const SECTION_ICON: Record<(typeof SECTION_IDS)[number], LucideIcon> = { accounts: Landmark, household: Users, categories: Tags, preferences: SlidersHorizontal, security: Lock, backup: Download, imports: FileClock, data: ShieldCheck };

const typeLabel = (t: AccountType): string => ({ checking: tr('Checking', 'Cuenta corriente'), savings: tr('Savings', 'Ahorros'), cash: tr('Cash', 'Efectivo'), credit_card: tr('Credit card', 'Tarjeta de crédito') })[t];

export function Settings() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const { demo } = useStore();
  const run = useRun();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const [dialog, setDialog] = useState<null | { kind: 'account'; account?: Account } | { kind: 'balance'; account: Account } | { kind: 'category' } | { kind: 'passphrase' } | { kind: 'recovery'; key?: string } | { kind: 'restore' } | { kind: 'csv' } | { kind: 'delete' } | { kind: 'archive'; account: Account }>(null);
  const [reserve, setReserve] = useState(centsToDecimalString(data.settings.minReserveCents));
  const language = useLanguage();

  useEffect(() => {
    const id = window.location.hash.slice(1);
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);

  return (
    <div>
      <div className="page-head">
        <div>
          <h1 className="t-title1">{TERMS.tabs.settings}</h1>
          <div className="sub muted t-callout">{NO_SYNC_NOTICE}</div>
        </div>
      </div>
      <div className="settings-grid">
        <nav className="settings-nav" aria-label={tr('Settings sections', 'Secciones de ajustes')}>
          {SECTION_IDS.map((id) => { const label = sectionLabel(id); const I = SECTION_ICON[id]; return <a key={id} className="nav-item" data-section={id} href={`#${id}`} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); }}><span className="sq" aria-hidden><I size={17} /></span><span className="lbl">{label}</span><ChevronRight size={16} className="chev" aria-hidden /></a>; })}
        </nav>
        <div className="stack">
          <section className="card" id="accounts">
            <div className="card-head"><h2 className="t-title2">{sectionLabel('accounts')}</h2><button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'account' })}><Plus size={14} /> {tr('Add account', 'Agregar cuenta')}</button></div>
            <div className="list">
              {data.accounts.map((a) => {
                const bal = accountBalance(a, data.transactions, today);
                return (
                  <div key={a.id} className="kv">
                    <div>
                      <div style={{ fontWeight: 500 }}>{a.name} {a.archived && <span className="badge">{tr('Archived', 'Archivada')}</span>} {data.settings.defaultAccountId === a.id && <span className="badge accent">{tr('Default', 'Predeterminada')}</span>}</div>
                      <div className="hint">{typeLabel(a.type)}{a.type !== 'credit_card' ? (a.spendable ? tr(' · counts as available cash', ' · cuenta como efectivo disponible') : tr(' · not counted as available cash', ' · no cuenta como efectivo disponible')) : ''}{data.people.length > 0 && <span data-testid={`account-owner-${a.id}`}> · {ownerName(data, a)}</span>}</div>
                    </div>
                    <div className="row">
                      <span className="num" style={{ fontWeight: 600 }}>{a.type === 'credit_card' ? (bal > 0 ? <>{tr('In credit', 'A favor')} <Money cents={bal} currency={cur} /></> : <>{tr('Owed', 'Adeudado')} <Money cents={-bal} currency={cur} /></>) : <Money cents={bal} currency={cur} />}</span>
                      <button className="icon-btn" title={tr('Update balance', 'Actualizar saldo')} aria-label={tr(`Update balance of ${a.name}`, `Actualizar saldo de ${a.name}`)} onClick={() => setDialog({ kind: 'balance', account: a })}><Scale size={15} /></button>
                      <button className="icon-btn" aria-label={tr(`Edit ${a.name}`, `Editar ${a.name}`)} onClick={() => setDialog({ kind: 'account', account: a })}><Pencil size={15} /></button>
                      <button className="icon-btn" aria-label={a.archived ? tr(`Restore ${a.name}`, `Restaurar ${a.name}`) : tr(`Archive ${a.name}`, `Archivar ${a.name}`)} onClick={() => {
                        if (a.archived) return void run((ctx) => updateAccount(ctx, a.id, { archived: false }));
                        // Phase 4A.4.2: review what still uses the account before archiving it
                        const u = accountUsage(data, a.id, today);
                        if (u.recurring.length || u.planned.length || archiveBalanceReview(data, a.id, today).note) setDialog({ kind: 'archive', account: a });
                        else void run((ctx) => archiveAccount(ctx, a.id));
                      }}>{a.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <HouseholdCard />

          <section className="card" id="categories">
            <div className="card-head"><h2 className="t-title2">{sectionLabel('categories')}</h2><button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'category' })}><Plus size={14} /> {tr('Add category', 'Agregar categoría')}</button></div>
            <div className="row wrap" style={{ gap: 8 }}>
              {data.categories.map((c) => (
                <span key={c.id} className={`badge ${c.archived ? '' : 'accent'}`} style={{ height: 30, paddingRight: 4 }}>
                  <CategoryIcon name={c.icon} size={14} /> {c.name}
                  <button className="icon-btn" style={{ width: 24, height: 24 }} aria-label={tr(`Rename ${c.name}`, `Cambiar nombre de ${c.name}`)} onClick={() => { const n = window.prompt(tr('Rename category', 'Cambiar nombre de la categoría'), c.name); if (n) void run((ctx) => updateCategory(ctx, c.id, { name: n })); }}><Pencil size={12} /></button>
                  <button className="icon-btn" style={{ width: 24, height: 24 }} aria-label={c.archived ? tr(`Restore ${c.name}`, `Restaurar ${c.name}`) : tr(`Archive ${c.name}`, `Archivar ${c.name}`)} onClick={() => void run((ctx) => updateCategory(ctx, c.id, { archived: !c.archived }))}>{c.archived ? <ArchiveRestore size={12} /> : <Archive size={12} />}</button>
                </span>
              ))}
            </div>
            <p className="hint" style={{ marginBottom: 0 }}>{tr('Archived categories stay on past transactions but are hidden when adding new ones.', 'Las categorías archivadas se mantienen en los movimientos anteriores, pero no aparecen al agregar movimientos nuevos.')}</p>
          </section>

          <section className="card" id="preferences">
            <h2 className="t-title2" style={{ marginBottom: 12 }}>{sectionLabel('preferences')}</h2>
            <div className="form-grid">
              <Field label={TERMS.minReserve} hint={tr("Safe to Spend keeps this much aside. It's never counted as spendable.", 'Disponible para gastar aparta esta cantidad. Nunca se cuenta como dinero para gastar.')}>
                {(id) => <AmountInput id={id} value={reserve} onChange={setReserve} currency={cur} onBlur={() => { const c = parseAmountInput(reserve, cur); if (c !== null) void run((ctx) => updateSettings(ctx, { minReserveCents: c })); }} />}
              </Field>
              <Field label={tr('Default account for new transactions', 'Cuenta predeterminada para movimientos nuevos')}>
                {(id) => (
                  <select id={id} className="select" value={data.settings.defaultAccountId ?? ''} onChange={(e) => void run((ctx) => updateSettings(ctx, { defaultAccountId: e.target.value || null }))}>
                    {data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                )}
              </Field>
              {/* Phase 20: the language is kept on this device (not in the budget), so it applies before unlocking too */}
              <Field label={LANGUAGE_UI.label()} hint={LANGUAGE_UI.hint()}>{() => <Segmented label={LANGUAGE_UI.label()} value={language.pref} onChange={language.setPref} options={LANGUAGE_UI.options()} />}</Field>
              <Field label={tr('Appearance', 'Apariencia')}>{() => <Segmented label={tr('Theme', 'Tema')} value={data.settings.theme} onChange={(v) => void run((ctx) => updateSettings(ctx, { theme: v }))} options={[{ value: 'system', label: tr('System', 'Sistema') }, { value: 'light', label: tr('Light', 'Claro') }, { value: 'dark', label: tr('Dark', 'Oscuro') }]} />}</Field>
              {/* Phase 11A: which dark palette applies whenever Clarity is dark (Dim unless OLED is chosen) */}
              <Field label={tr('Dark style', 'Estilo oscuro')} hint={tr('Used whenever Clarity is dark. OLED is true black.', 'Se usa cuando Clarity está en modo oscuro. OLED es negro puro.')}>{() => <Segmented label={tr('Dark style', 'Estilo oscuro')} value={data.settings.darkStyle ?? 'dim'} onChange={(v) => void run((ctx) => updateSettings(ctx, { darkStyle: v }))} options={[{ value: 'dim', label: tr('Dim', 'Atenuado') }, { value: 'oled', label: 'OLED' }]} />}</Field>
              <Field label={BAR_STYLE_UI.label} hint={BAR_STYLE_UI.hint}>{() => <Segmented label={BAR_STYLE_UI.label} value={barStyleOf(data.settings)} onChange={(v) => void run((ctx) => updateSettings(ctx, { barStyle: v }))} options={BAR_STYLE_UI.options} />}</Field>
              <Field label={tr('Lock automatically after', 'Bloquear automáticamente después de')}>
                {(id) => (
                  <select id={id} className="select" value={data.settings.autoLockMinutes} onChange={(e) => void run((ctx) => updateSettings(ctx, { autoLockMinutes: Number(e.target.value) }))}>
                    {[1, 5, 15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>{tr(`${m >= 60 ? `${m / 60} hour${m > 60 ? 's' : ''}` : `${m} minute${m > 1 ? 's' : ''}`} of inactivity`, `${m >= 60 ? `${m / 60} hora${m > 60 ? 's' : ''}` : `${m} minuto${m > 1 ? 's' : ''}`} de inactividad`)}</option>)}
                  </select>
                )}
              </Field>
            </div>
          </section>

          <section className="card" id="security">
            <h2 className="t-title2" style={{ marginBottom: 4 }}>{sectionLabel('security')}</h2>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('Passphrase', 'Frase de contraseña')}</div><div className="hint">{tr('Changing it does not re-encrypt your data; it re-protects the key.', 'Cambiarla no vuelve a cifrar tus datos; vuelve a proteger la clave.')}</div></div><button className="btn btn-secondary btn-sm" disabled={demo} onClick={() => setDialog({ kind: 'passphrase' })}><KeyRound size={14} /> {tr('Change', 'Cambiar')}</button></div>
            {!demo && <RecoveryResetRow />}
            <RecoveryRow disabled={demo} onShow={(key) => setDialog({ kind: 'recovery', key })} />
            {!demo && <PasskeyRow />}
            {!demo && <DeviceRow />}
          </section>

          <section className="card" id="backup">
            <h2 className="t-title2" style={{ marginBottom: 4 }}>{sectionLabel('backup')}</h2>
            <BackupRow disabled={demo} />
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('Restore a backup', 'Restaurar una copia de seguridad')}</div><div className="hint">{tr("Replaces everything on this device with the backup's contents.", 'Reemplaza todo lo que hay en este dispositivo con el contenido de la copia.')}</div></div><button className="btn btn-secondary btn-sm" disabled={demo} onClick={() => setDialog({ kind: 'restore' })}><Upload size={14} /> {tr('Restore', 'Restaurar')}</button></div>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('Export transactions as CSV', 'Exportar movimientos como CSV')}</div><div className="hint">{tr('Readable in any spreadsheet. Not encrypted.', 'Se puede abrir en cualquier hoja de cálculo. No está cifrado.')}</div></div><button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'csv' })}><Download size={14} /> {tr('Export CSV', 'Exportar CSV')}</button></div>
          </section>

          <section className="card" id="imports">
            <h2 className="t-title2">{sectionLabel('imports')}</h2>
            {data.importBatches.length ? <ImportHistory /> : <p className="t-callout muted">{tr('No statements imported yet.', 'Todavía no has importado estados de cuenta.')}</p>}
          </section>

          <section className="card" id="data">
            <h2 className="t-title2" style={{ marginBottom: 4 }}>{sectionLabel('data')}</h2>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{TERMS.privacyCenter}</div><div className="hint">{tr('What is stored, where, and how it is protected.', 'Qué se guarda, dónde y cómo se protege.')}</div></div><button className="btn btn-secondary btn-sm" onClick={() => navigate('/privacy')}><ShieldCheck size={14} /> {tr('Open', 'Abrir')}</button></div>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('Diagnostics', 'Diagnóstico')}</div><div className="hint">{tr('Checks that calculations and encryption on this browser match the reference results.', 'Comprueba que los cálculos y el cifrado en este navegador coincidan con los resultados de referencia.')}</div></div><button className="btn btn-secondary btn-sm" onClick={() => navigate('/dev/self-test')}><RefreshCw size={14} /> {tr('Run self-test', 'Ejecutar autoprueba')}</button></div>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('Account sign-in (preview)', 'Inicio de sesión con cuenta (vista previa)')}</div><div className="hint">{tr('See the planned email and password sign-in. It is not connected: nothing is sent or stored.', 'Mira el inicio de sesión planeado con correo y contraseña. No está conectado: no se envía ni se guarda nada.')}</div></div><button className="btn btn-secondary btn-sm" onClick={() => navigate('/preview/sign-in')}>{tr('Open preview', 'Abrir vista previa')}</button></div>
            <div className="kv"><div><div style={{ fontWeight: 500 }}>{tr('App version', 'Versión de la app')}</div><div className="hint" data-testid="app-version">{tr('Version', 'Versión')} {buildId()}</div></div><button className="btn btn-secondary btn-sm" onClick={async () => {
              const r = await checkForUpdate();
              toast({ message: r === 'latest' ? tr('You have the latest version.', 'Tienes la versión más reciente.') : r === 'unavailable' ? tr('Couldn’t check for updates right now (offline or not installed).', 'No se pudo buscar actualizaciones en este momento (sin conexión o no instalada).') : tr('A new version is downloading. A Reload button will appear when it’s ready.', 'Se está descargando una nueva versión. Aparecerá un botón Recargar cuando esté lista.') });
            }}><RefreshCw size={14} /> {tr('Check for updates', 'Buscar actualizaciones')}</button></div>
            <div className="kv"><div><div style={{ fontWeight: 500 }} className="neg">{tr('Delete all data', 'Eliminar todos los datos')}</div><div className="hint">{tr('Permanently removes everything on this device.', 'Elimina para siempre todo lo que hay en este dispositivo.')}</div></div><button className="btn btn-danger btn-sm" disabled={demo} onClick={() => setDialog({ kind: 'delete' })}><Trash2 size={14} /> {tr('Delete', 'Eliminar')}</button></div>
          </section>
        </div>
      </div>

      {dialog?.kind === 'account' && <AccountDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'balance' && <BalanceDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'category' && <CategoryDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'passphrase' && <PassphraseDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'recovery' && dialog.key && <Dialog title="New recovery key" onClose={() => setDialog(null)}><RecoveryKeyStep recoveryKey={dialog.key} inDialog onDone={() => setDialog(null)} /></Dialog>}
      {dialog?.kind === 'restore' && <RestoreDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'csv' && <CsvDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'archive' && <ArchiveDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete' && <DeleteEverything onClose={() => setDialog(null)} onDone={() => setDialog(null)} />}
    </div>
  );
}

/**
 * Archive an account that scheduled items still use (Phase 4A.4.2). Each item is left as it is unless the user
 * explicitly moves it to another active account or pauses it. Cancel changes nothing.
 */
function ArchiveDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const usage = accountUsage(data, account.id, today);
  const balanceNote = archiveBalanceReview(data, account.id, today).note;
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    const plan: ArchivePlan = { reassign: {}, pause: [] };
    for (const [id, c] of Object.entries(choice)) {
      if (c === 'pause') plan.pause!.push(id);
      else if (c.startsWith('move:')) plan.reassign![id] = c.slice(5);
    }
    const r = await run((ctx) => archiveAccount(ctx, account.id, plan), { undoLabel: `Archived ${account.name}` });
    if (!r.ok) return setError(r.errors[0]?.message ?? 'Could not archive.');
    onClose();
  };
  return (
    <Dialog
      title={`Archive ${account.name}?`}
      onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => void confirm()} data-testid="archive-confirm">Archive account</button></>}
    >
      <div className="stack" data-testid="archive-review">
        {balanceNote && <p className="callout" style={{ margin: 0 }} data-testid="archive-balance-note">{balanceNote}</p>}
        {(usage.recurring.length > 0 || usage.planned.length > 0) && <p className="t-callout" style={{ margin: 0 }}>These are still scheduled with {account.name}. Choose what happens to each one. Nothing changes unless you choose it.</p>}
        {usage.recurring.map((u) => (
          <Field key={u.item.id} label={describeUsage(u, data.accounts)}>
            {(id) => (
              <select id={id} className="select" value={choice[u.item.id] ?? 'keep'} onChange={(e) => setChoice({ ...choice, [u.item.id]: e.target.value })}>
                <option value="keep">Keep with {account.name} (still counted)</option>
                {archiveTargets(u, data.accounts, account.id).map((a) => <option key={a.id} value={`move:${a.id}`}>Move to {a.name}</option>)}
                <option value="pause">Pause it (not counted until you resume it)</option>
              </select>
            )}
          </Field>
        ))}
        {usage.planned.length > 0 && (
          <div>
            <div className="t-footnote" style={{ fontWeight: 600 }}>Planned transactions (they stay with {account.name}; edit them in Transactions)</div>
            <ul className="warning-items">{usage.planned.map((t) => <li key={t.id}><span>{formatShortDate(t.date)}</span><span>{t.merchant || 'Planned transaction'}</span><span className="num"><Money cents={t.amountCents} currency={cur} /></span></li>)}</ul>
          </div>
        )}
        {(usage.recurring.length > 0 || usage.planned.length > 0) && <p className="hint" style={{ margin: 0 }}>
          Kept items are still counted: bills and transfers out are paid from what {account.name} holds, and anything it can't cover is counted against your spendable accounts. Money going into an archived account isn't counted as spendable. Paused items aren't counted in Safe to Spend until you resume them in Planning. {PAUSE_NOTE}
        </p>}
        {error && <p className="t-footnote neg" role="alert" style={{ margin: 0 }}>{error}</p>}
      </div>
    </Dialog>
  );
}

function RecoveryRow({ onShow, disabled }: { onShow: (key: string) => void; disabled: boolean }) {
  const { store } = useStore();
  const toast = useToast();
  const [has, setHas] = useState(store.hasRecoveryKey);
  return (
    <div className="kv">
      <div>
        <div style={{ fontWeight: 500 }}>{tr('Recovery key', 'Clave de recuperación')} {has ? <span className="badge pos">{tr('Set up', 'Configurada')}</span> : <span className="badge warn">{tr('Not set up', 'Sin configurar')}</span>}</div>
        <div className="hint">{has ? tr('Creating a new one makes the old key stop working.', 'Si creas una nueva, la anterior deja de funcionar.') : tr('Without one, a forgotten passphrase means your data cannot be recovered.', 'Sin ella, si olvidas tu frase de contraseña no podrás recuperar tus datos.')}</div>
      </div>
      <div className="row">
        {has && <button className="btn btn-ghost btn-sm" disabled={disabled} onClick={async () => { if (!window.confirm(tr('Remove the recovery key? Only your passphrase will unlock your data.', '¿Quitar la clave de recuperación? Solo tu frase de contraseña podrá desbloquear tus datos.'))) return; await store.removeRecoveryKey(); setHas(false); toast({ message: tr('Recovery key removed', 'Clave de recuperación quitada') }); }}>{tr('Remove', 'Quitar')}</button>}
        <button className="btn btn-secondary btn-sm" disabled={disabled} onClick={async () => { const k = await store.regenerateRecoveryKey(); setHas(true); onShow(k); }}>{has ? tr('Create new key', 'Crear clave nueva') : tr('Create key', 'Crear clave')}</button>
      </div>
    </div>
  );
}

function BackupRow({ disabled }: { disabled: boolean }) {
  const data = useData();
  const { store } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="kv">
      <div>
        <div style={{ fontWeight: 500 }}>{tr('Encrypted backup', 'Copia de seguridad cifrada')}</div>
        <div className="hint">
          {data.settings.lastBackupAt ? tr(`Last backup ${new Date(data.settings.lastBackupAt).toLocaleString()}.`, `Última copia: ${new Date(data.settings.lastBackupAt).toLocaleString('es-419')}.`) : tr('No backup yet.', 'Todavía no hay copia.')} {tr('Restores on this browser, another computer, or the Clarity app on iPhone and Android, with your passphrase or recovery key.', 'Se puede restaurar en este navegador, en otra computadora o en la app Clarity para iPhone y Android, con tu frase de contraseña o tu clave de recuperación.')}
        </div>
      </div>
      <button className="btn btn-primary btn-sm" disabled={disabled || busy} data-testid="backup-btn" onClick={async () => {
        setBusy(true);
        const text = await store.exportBackup('web');
        downloadText(`clarity-${stamp()}${BACKUP_EXTENSION}`, text, 'application/json');
        setBusy(false);
        toast({ message: tr('Encrypted backup saved to your downloads', 'Copia de seguridad cifrada guardada en tus descargas') });
      }} aria-busy={busy}>
        {busy ? <Spinner /> : <Download size={14} />} {tr('Download backup', 'Descargar copia')}
      </button>
    </div>
  );
}

function AccountDialog({ account, onClose }: { account?: Account; onClose: () => void }) {
  const data = useData();
  const run = useRun();
  const cur = data.settings.baseCurrency;
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [balance, setBalance] = useState('');
  const [cardMode, setCardMode] = useState<CardBalanceMode>('owed');
  const [spendable, setSpendable] = useState(account?.spendable ?? true);
  const [owner, setOwner] = useState<string>(account?.ownerId && data.people.some((p) => p.id === account.ownerId) ? account.ownerId : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = async () => {
    // Phase 4A.5.8: signed balances (overdrawn accounts are negative); cards are entered as Owed / In credit.
    const parsed = parseBalanceEntry(balance, cur, type === 'credit_card' ? cardMode : undefined, true);
    if (!account && !parsed.ok) return setErrors({ balance: parsed.message });
    const r = await run((ctx) => (account ? updateAccount(ctx, account.id, { name, ...(type !== 'credit_card' ? { spendable } : {}), ...(data.people.length ? { ownerId: owner || null } : {}) }) : createAccount(ctx, { name, type, currentBalanceCents: parsed.ok ? parsed.cents : 0, spendable: type === 'credit_card' ? false : spendable, ownerId: owner || null })));
    if (!r.ok) setErrors(Object.fromEntries(r.errors.map((e) => [e.field, e.message])));
    else onClose();
  };
  return (
    <Dialog title={account ? `Edit ${account.name}` : 'Add account'} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => void save()}>Save</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name" error={errors.name}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
        {!account && <Field label="Type">{() => <Segmented label="Account type" value={type} onChange={(t) => { setType(t); setSpendable(t === 'checking' || t === 'cash'); }} options={[{ value: 'checking', label: 'Checking' }, { value: 'savings', label: 'Savings' }, { value: 'cash', label: 'Cash' }, { value: 'credit_card', label: 'Credit card' }]} block />}</Field>}
        {!account && type === 'credit_card' && <Field label="Card balance">{() => <Segmented label="Card balance" value={cardMode} onChange={setCardMode} options={[{ value: 'owed', label: 'Owed' }, { value: 'credit', label: 'In credit' }]} block />}</Field>}
        {!account && <Field label={type === 'credit_card' ? (cardMode === 'owed' ? 'Amount owed today' : 'Credit on the card today') : 'Balance today'} hint={type === 'credit_card' ? CARD_BALANCE_ENTRY_HINT : BALANCE_ENTRY_HINT} error={errors.balance}>{(id) => <AmountInput id={id} value={balance} onChange={setBalance} currency={cur} signed />}</Field>}
        {type !== 'credit_card' && (
          <label className="check"><input type="checkbox" checked={spendable} onChange={(e) => setSpendable(e.target.checked)} /><span>Count toward available cash and Safe to Spend<br /><span className="hint">Turn off for savings you don't want to spend from.</span></span></label>
        )}
        {data.people.length > 0 && <OwnerSelect value={owner} onChange={setOwner} error={errors.owner} />}
        {type === 'credit_card' && <div className="callout">Card purchases are tracked as spending when they happen. Paying the card is a transfer, so it's never counted twice. Schedule a card payment in Planning so Safe to Spend accounts for it.</div>}
      </form>
    </Dialog>
  );
}

/** Phase 19b: the people in the household (labels only). */
function HouseholdCard() {
  const data = useData();
  const run = useRun();
  const { store } = useStore();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const people = householdPeople(data);
  const owns = (id: string) => data.accounts.filter((a) => a.ownerId === id).length + data.holdings.filter((h) => h.ownerId === id).length;
  const add = async () => {
    const r = await run((ctx) => addPerson(ctx, name), { undoLabel: 'Add person' });
    if (!r.ok) return setError(r.errors[0]?.message ?? 'Could not add');
    setName('');
    setError(null);
  };
  return (
    <section className="card" id="household" data-testid="household">
      <div className="card-head"><h2 className="t-title2">{HOUSEHOLD_UI.title}</h2></div>
      <p className="hint" style={{ marginTop: 0 }}>{HOUSEHOLD_UI.intro}</p>
      <div className="list">
        {people.length === 0 && <div className="hint" data-testid="household-empty">{HOUSEHOLD_UI.empty}</div>}
        {people.map((p) => {
          const n = owns(p.id);
          return (
            <div key={p.id} className="kv" data-testid="household-person">
              <div>
                <div style={{ fontWeight: 500 }}>{p.name}</div>
                <div className="hint">{n === 0 ? 'Nothing marked as theirs yet' : `${n} account${n === 1 ? '' : 's'} or asset${n === 1 ? '' : 's'}`}</div>
              </div>
              <div className="row">
                <button className="icon-btn" aria-label={`Rename ${p.name}`} onClick={() => {
                  const next = window.prompt('Rename', p.name);
                  if (next !== null) void run((ctx) => renamePerson(ctx, p.id, next), { undoLabel: 'Rename' }).then((r) => { if (!r.ok) toast({ message: r.errors[0]?.message ?? 'Could not rename' }); });
                }}><Pencil size={15} /></button>
                <button className="icon-btn" aria-label={`Remove ${p.name}`} onClick={() => {
                  if (!window.confirm(HOUSEHOLD_UI.removeConfirm(p.name))) return;
                  void run((ctx) => removePerson(ctx, p.id), { undoLabel: `Removed ${p.name}` }).then((r) => { if (r.ok) toast({ message: `Removed ${p.name}`, action: { label: 'Undo', run: () => void store.undo() } }); });
                }}><Trash2 size={15} /></button>
              </div>
            </div>
          );
        })}
      </div>
      <form className="row" style={{ gap: 8, marginTop: 12, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="grow">
          <input className="input" aria-label="Name of a person in your household" placeholder={HOUSEHOLD_UI.placeholder} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} data-testid="household-name" />
          {error && <div className="hint neg" role="alert" data-testid="household-error">{error}</div>}
        </div>
        <button className="btn btn-secondary" type="submit" data-testid="household-add"><Plus size={14} /> {HOUSEHOLD_UI.add}</button>
      </form>
    </section>
  );
}

const KIND_LABEL: Record<string, string> = { expense: 'Expense', income: 'Income', refund: 'Refund', transfer: 'Transfer', adjustment: 'Adjustment' };

export function BalanceDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  // Phase 4A.5.6: compare with the bank's POSTED balance; pending items stay pending.
  const current = postedBalance(account, data.transactions, today);
  const pending = pendingItems(account, data.transactions, today);
  const isCard = account.type === 'credit_card';
  // Phase 4A.5.8: signed figures; a card is entered as Owed / In credit (never a sign flip).
  const initialCard = cardModeOf(current);
  const [cardMode, setCardMode] = useState<CardBalanceMode>(initialCard.mode);
  const [value, setValue] = useState(centsToDecimalString(isCard ? initialCard.amountCents : current));
  const [reason, setReason] = useState('Matched balance in bank app');
  const [unrelated, setUnrelated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseBalanceEntry(value, cur, isCard ? cardMode : undefined);
  const preview = parsed.ok ? previewBalanceUpdate(data, account.id, parsed.cents, today) : null;
  const diff = preview?.differenceCents ?? null;
  // Phase 4A.5.9: exact matches, and pending items in the same direction that could explain part of the difference
  const matchIds = new Set([...(preview?.matches ?? []).flat(), ...(preview?.partial ?? [])].map((t) => t.id));
  const exactIds = new Set((preview?.matches ?? []).flat().map((t) => t.id));
  const matchItems = pending.filter((t) => matchIds.has(t.id));
  const blocked = matchItems.length > 0 && !unrelated;
  const shown = (c: number) => (isCard ? -c : c);
  const save = async () => {
    if (!parsed.ok) return setError(parsed.message);
    const r = await run((ctx) => adjustBalance(ctx, account.id, parsed.cents, reason, today, { unrelatedToPending: unrelated }), { undoLabel: diff === 0 ? 'Balance confirmed' : 'Balance update' });
    if (!r.ok) return setError(r.errors[0]?.message ?? 'Could not update');
    if (diff === 0) toast({ message: RECONCILED_MESSAGE(account.name, formatShortDate(today)) });
    onClose();
  };
  const markPosted = (id: string) => void run((ctx) => markTransactionPosted(ctx, id), { undoLabel: 'Marked posted' });
  return (
    <Dialog
      title={`Update ${account.name} balance`}
      onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={diff === null || blocked} onClick={() => void save()}>{diff === 0 ? 'Confirm balance' : 'Record adjustment'}</button></>}
    >
      <div className="stack">
        <p className="t-callout muted" style={{ margin: 0 }} data-testid="update-balance-hint">Clarity's posted balance is {isCard ? (current > 0 ? <><Money cents={current} currency={cur} /> in credit</> : <><Money cents={-current} currency={cur} /> owed</>) : <Money cents={current} currency={cur} />}. {isCard ? CARD_BALANCE_ENTRY_HINT : UPDATE_BALANCE_HINT}</p>
        {pending.length > 0 && matchItems.length === 0 && (
          <div className="callout" data-testid="update-balance-pending">
            <div>{UPDATE_BALANCE_PENDING_NOTE}</div>
            <ul className="warning-items">{pending.map((t) => <li key={t.id}><span>{formatShortDate(t.date)}</span><span>{t.merchant || 'Pending'} · {KIND_LABEL[t.kind]}</span><span className="num"><Money cents={shown(t.amountCents)} currency={cur} sign="always" /></span></li>)}</ul>
          </div>
        )}
        {isCard && <Field label="Card balance per bank">{() => <Segmented label="Card balance per bank" value={cardMode} onChange={setCardMode} options={[{ value: 'owed', label: 'Owed' }, { value: 'credit', label: 'In credit' }]} block />}</Field>}
        <Field label={isCard ? (cardMode === 'owed' ? 'Posted amount owed per bank' : 'Posted credit per bank') : 'Posted balance per bank'} error={error ?? (!parsed.ok && value.trim() ? parsed.message : undefined)}>{(id) => <AmountInput id={id} value={value} onChange={(v) => { setValue(v); setError(null); setUnrelated(false); }} currency={cur} signed autoFocus />}</Field>
        {matchItems.length > 0 && (
          <div className="callout warn" data-testid="pending-match" role="alert">
            <strong>{exactIds.size ? PENDING_MATCH_TITLE : PENDING_PARTIAL_TITLE}</strong>
            <div className="hint">{exactIds.size ? PENDING_MATCH_NOTE : PENDING_PARTIAL_NOTE(formatCents(shown(diff!), cur, { sign: 'always' }))}</div>
            {(preview?.matches.length ?? 0) > 1 && <div className="hint">{preview!.matches.length} different combinations add up to <Money cents={shown(diff!)} currency={cur} sign="always" />; Clarity can't tell which, if any, has cleared.</div>}
            <ul className="warning-items with-action">
              {matchItems.map((t) => (
                <li key={t.id}>
                  <span>{formatShortDate(t.date)}</span>
                  <span>{t.merchant || 'Pending'} · {KIND_LABEL[t.kind]} · pending{exactIds.size && !exactIds.has(t.id) ? ' · could be part of it' : ''}</span>
                  <span className="num"><Money cents={shown(t.amountCents)} currency={cur} sign="always" /></span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => markPosted(t.id)} aria-label={`Mark ${t.merchant || 'pending item'} posted`}>Mark posted</button>
                </li>
              ))}
            </ul>
            <label className="check"><input type="checkbox" checked={unrelated} onChange={(e) => setUnrelated(e.target.checked)} data-testid="pending-unrelated" /><span>{PENDING_MATCH_UNRELATED}</span></label>
          </div>
        )}
        <Field label="Reason">{(id) => <input id={id} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {diff !== null && diff !== 0 && <div className="callout" data-testid="adjustment-preview">Adjustment: <Money cents={shown(diff)} currency={cur} sign="always" />{isCard ? ' to the amount owed' : ''}</div>}
        {diff === 0 && <div className="callout" data-testid="balance-matches">This matches Clarity's posted balance. Confirming records that it was reconciled on {formatShortDate(today)}; no adjustment is created.</div>}
      </div>
    </Dialog>
  );
}

function CategoryDialog({ onClose }: { onClose: () => void }) {
  const run = useRun();
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [icon, setIcon] = useState('tag');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const r = await run((ctx) => createCategory(ctx, { name, kind, icon }));
    if (!r.ok) setError(r.errors[0]?.message ?? '');
    else onClose();
  };
  return (
    <Dialog title="Add category" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => void save()}>Add</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Name" error={error}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
        <Segmented label="Kind" value={kind} onChange={setKind} options={[{ value: 'expense', label: 'Spending' }, { value: 'income', label: 'Income' }]} />
        <div className="field">
          <span className="label">Icon</span>
          <div className="row wrap" style={{ gap: 6 }}>
            {CATEGORY_ICON_NAMES.map((n) => (
              <button key={n} type="button" className="cat-icon" aria-pressed={icon === n} aria-label={n} style={{ border: icon === n ? '2px solid var(--c-accent)' : '2px solid transparent', cursor: 'pointer' }} onClick={() => setIcon(n)}><CategoryIcon name={n} size={16} /></button>
            ))}
          </div>
        </div>
      </form>
    </Dialog>
  );
}

/**
 * Phase 8B: shown only while the store says this session was unlocked with the recovery key (the store checks again,
 * and needs the recovery key re-entered, before anything changes).
 */
function RecoveryResetRow() {
  const { store } = useStore();
  const [available, setAvailable] = useState(store.unlockedWithRecoveryKey);
  const [open, setOpen] = useState(false);
  if (!available) return null;
  return (
    <>
      <div className="kv" data-testid="recovery-reset-row">
        <div><div style={{ fontWeight: 500 }}>{RECOVERY_RESET_UI.rowTitle}</div><div className="hint">{RECOVERY_RESET_UI.rowHint}</div></div>
        <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><KeyRound size={14} /> {RECOVERY_RESET_UI.action}</button>
      </div>
      {open && <RecoveryResetDialog onClose={() => setOpen(false)} onDone={() => { setOpen(false); setAvailable(store.unlockedWithRecoveryKey); }} />}
    </>
  );
}

function RecoveryResetDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { store } = useStore();
  const toast = useToast();
  const [key, setKey] = useState('');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [keyError, setKeyError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // the secrets live only in this dialog's state: cleared on success, failure of the key and cancel
  const clear = () => { setKey(''); setPass(''); setConfirm(''); };
  const cancel = () => { clear(); onClose(); };
  const save = async () => {
    setShow(true);
    setKeyError(null);
    setFormError(null);
    if (!key.trim()) { setKeyError(RECOVERY_RESET_UI.keyMissing); return; }
    if (!passphraseValid(pass, confirm)) return;
    setBusy(true);
    try {
      await store.resetPassphraseWithRecoveryKey(key, pass);
      clear();
      toast({ message: RECOVERY_RESET_UI.success });
      onDone();
    } catch (e) {
      const r = recoveryResetError(e);
      if (r.field === 'key') { setKey(''); setKeyError(r.message); } else setFormError(r.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title={RECOVERY_RESET_UI.title} onClose={cancel} footer={<><button className="btn btn-ghost" onClick={cancel}>Cancel</button><button className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => void save()} data-testid="recovery-reset-save">{busy ? <><Spinner /> Saving…</> : RECOVERY_RESET_UI.submit}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="t-callout" style={{ margin: 0 }}>{RECOVERY_RESET_UI.intro}</p>
        {formError && <div className="callout neg" role="alert" data-testid="recovery-reset-error">{formError}</div>}
        <Field label={RECOVERY_RESET_UI.keyLabel} error={keyError}>{(id) => <input id={id} className="input mono" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-…" value={key} onChange={(e) => setKey(e.target.value)} aria-invalid={!!keyError} autoFocus />}</Field>
        <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} autoFocus={false} />
        <p className="hint" style={{ margin: 0 }}>{RECOVERY_RESET_UI.note}</p>
      </form>
    </Dialog>
  );
}

function PassphraseDialog({ onClose }: { onClose: () => void }) {
  const { store } = useStore();
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setShow(true);
    if (!passphraseValid(pass, confirm)) return;
    setBusy(true);
    try {
      await store.changePassphrase(current, pass);
      toast({ message: 'Passphrase changed. Backups made before today still need the old passphrase or your recovery key.' });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title="Change passphrase" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => void save()}>{busy ? <><Spinner /> Saving…</> : 'Change passphrase'}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label="Current passphrase" error={error}>{(id) => <input id={id} className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />}</Field>
        <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} />
      </form>
    </Dialog>
  );
}

function RestoreDialog({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const [file, setFile] = useState<{ name: string; text: string; info: ReturnType<typeof WorkspaceStore.inspectBackup> } | null>(null);
  const [secret, setSecret] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Restore a backup" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-danger" disabled={!file || !secret || busy} aria-busy={busy} onClick={async () => { setBusy(true); setError(null); try { await session.restore(file!.text, useRecovery ? { recoveryKey: secret } : { passphrase: secret }); onClose(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{busy ? <><Spinner /> Decrypting…</> : 'Replace data on this device'}</button></>}>
      <div className="stack">
        <div className="callout warn">Everything currently on this device is replaced by the backup. Make a backup of the current data first if you might need it.</div>
        {file ? (
          <div className="callout"><strong>{file.name}</strong><br />Made {new Date(file.info.createdAt).toLocaleString()} on {file.info.appPlatform}</div>
        ) : (
          <button className="btn btn-secondary" onClick={async () => { const f = await pickFile('.claritybackup,application/json'); if (!f) return; try { const text = await f.text(); setFile({ name: f.name, text, info: WorkspaceStore.inspectBackup(text) }); } catch (e) { setError((e as Error).message); } }}><Upload size={14} /> Choose backup file</button>
        )}
        {file && (
          <>
            <label className="check"><input type="checkbox" checked={useRecovery} onChange={(e) => setUseRecovery(e.target.checked)} /> Use recovery key instead of passphrase</label>
            <Field label={useRecovery ? 'Recovery key' : 'Passphrase at the time of the backup'} error={error}>{(id) => <input id={id} className="input" type={useRecovery ? 'text' : 'password'} value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />}</Field>
          </>
        )}
        {!file && error && <div className="error-text">{error}</div>}
      </div>
    </Dialog>
  );
}

function CsvDialog({ onClose }: { onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  return (
    <Dialog title="Export unencrypted CSV" onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={() => { downloadText(`clarity-transactions-${stamp()}.csv`, exportTransactionsCsv(data), 'text/csv'); toast({ message: 'CSV saved to your downloads' }); onClose(); }}>I understand, export</button></>}>
      <p className="t-callout" style={{ marginTop: 0 }}><strong>This file is not encrypted.</strong> Anyone who opens it can read every transaction, amount and note. Store it somewhere private and delete it when you're done.</p>
      <p className="t-callout muted">For moving your data to another device, use an <strong>encrypted backup</strong> instead.</p>
    </Dialog>
  );
}

/** "Remember this device" status for this browser, with a way to revoke it. */
/** Passkey unlock (web): Face ID, Touch ID, Windows Hello or the device's screen lock instead of typing the passphrase. */
function PasskeyRow() {
  const session = useSession();
  const toast = useToast();
  const [support, setSupport] = useState<'yes' | 'no' | 'unknown' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { let live = true; void passkeySupport().then((v) => live && setSupport(v)); return () => { live = false; }; }, []);
  const on = session.passkey;
  const since = on ? new Date(on.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : null;
  const setUp = async () => {
    setBusy(true);
    setError(null);
    try {
      await session.setUpPasskey();
      toast({ message: 'Passkey unlock is on for this browser' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="kv" data-testid="passkey-row">
      <div>
        <div style={{ fontWeight: 500 }}>Unlock with passkey</div>
        <div className="hint">
          {on
            ? `On for this browser since ${since}. Unlock with Face ID, Touch ID, a fingerprint or your device’s screen lock. Your passphrase still works.`
            : support === 'no'
              ? 'This browser can’t do this. It needs a recent Chrome, Edge or Safari with passkeys. Your passphrase works as before.'
              : 'Use Face ID, Touch ID, a fingerprint or your device’s screen lock instead of typing your passphrase on this browser. Nothing is sent anywhere.'}
        </div>
        {error && <div className="hint neg" role="alert" data-testid="passkey-error">{error}</div>}
      </div>
      {on
        ? <button className="btn btn-secondary btn-sm" onClick={async () => { await session.turnOffPasskey(); toast({ message: 'Passkey unlock is off. You can also delete the passkey in your device’s password settings.' }); }} data-testid="passkey-off">Turn off</button>
        : support !== 'no' && <button className="btn btn-secondary btn-sm" disabled={busy || support === null} onClick={() => void setUp()} data-testid="passkey-setup"><Fingerprint size={14} /> {busy ? 'Waiting…' : 'Set up'}</button>}
    </div>
  );
}

function DeviceRow() {
  const session = useSession();
  const toast = useToast();
  const t = session.trust;
  const until = t ? new Date(t.expiresAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <div className="kv" data-testid="device-row">
      <div>
        <div style={{ fontWeight: 500 }}>This device</div>
        <div className="hint">
          {t
            ? t.suspended
              ? `Remembered until ${until}, paused by a lock. Your passphrase will be asked once, then remembered access continues.`
              : `Remembered until ${until}. Opening Clarity in this browser won't ask for your passphrase until then, unless you lock it.`
            : 'Not remembered. Choose “Remember this device” when you unlock to skip the passphrase on this browser for 7 or 30 days.'}
        </div>
      </div>
      {t && <button className="btn btn-secondary btn-sm" onClick={async () => { await session.forgetDevice(); toast({ message: 'This device is no longer remembered' }); }}>Forget this device</button>}
    </div>
  );
}

