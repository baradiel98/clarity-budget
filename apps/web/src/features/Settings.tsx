import { Archive, ArchiveRestore, Banknote, ChevronLeft, ChevronRight, CreditCard, Download, FileClock, FileSpreadsheet, Fingerprint, FlaskConical, KeyRound, Landmark, LifeBuoy, Lock, MonitorSmartphone, Pencil, PiggyBank, Plus, RefreshCw, RotateCcw, Scale, ShieldCheck, SlidersHorizontal, Tags, Trash2, Upload, UserRound, Users, type LucideIcon } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { passkeySupport } from '../platform/passkey';
import { accountUsage, BAR_STYLE_UI, barStyleOf, LOOK_UI, lookOf, adjustBalance, archiveAccount, markTransactionPosted, previewBalanceUpdate, archiveBalanceReview, archiveTargets, createAccount, createCategory, describeUsage, exportTransactionsCsv, addPerson, householdPeople, HOUSEHOLD_UI, ownerName, PAUSE_NOTE, removePerson, renamePerson, updateAccount, updateCategory, updateSettings, SchemaTooNewError, WorkspaceChangedError, WorkspaceStore, type ArchivePlan, type BackupReceipt } from '@clarity/data';
import { accountBalance, pendingItems, postedBalance } from '@clarity/engine';
import { BACKUP_EXTENSION } from '@clarity/security';
import { RECOVERY_RESET_UI, recoveryResetError } from '@clarity/data';
import { BALANCE_ENTRY_HINT, CARD_BALANCE_ENTRY_HINT, cardModeOf, centsToDecimalString, formatShortDate, NO_SYNC_NOTICE, parseAmountInput, parseBalanceEntry, formatCents, LANGUAGE_UI, tr, PENDING_MATCH_NOTE, PENDING_MATCH_TITLE, PENDING_MATCH_UNRELATED, PENDING_PARTIAL_NOTE, PENDING_PARTIAL_TITLE, RECONCILED_MESSAGE, TERMS, UPDATE_BALANCE_HINT, UPDATE_BALANCE_PENDING_NOTE, type Account, type AccountType, type Category, type CardBalanceMode, WHY_OFF } from '@clarity/shared';
import { useMedia } from '../lib/media';
import { Link, useRouter } from '../lib/router';
import { canDownload, downloadText, pickFile, stamp } from '../platform/files';
import { buildId, checkForUpdate } from '../platform/update';
import { useSave, useUndo } from '../state/changes';
import { UNLOCK_LEFT_AFTER_RESTORE, UNLOCK_NOT_REMOVED, useData, useRun, useSession, useStore } from '../state/session';
import { OffNote } from '../ui/OffNote';
import { AmountInput } from '../ui/AmountInput';
import { Dialog } from '../ui/Dialog';
import { Field } from '../ui/Field';
import { FormChanges } from '../ui/FormChanges';
import { useFormSync } from '../state/formSync';
import { categoryColors } from '../ui/categoryColor';
import { CategoryIcon, CATEGORY_ICON_NAMES } from '../ui/icons';
import { Money } from '../ui/Money';
import { Segmented } from '../ui/Segmented';
import { LookPicker } from '../ui/LookPicker';
import { Fold } from '../ui/Fold';
import { NotInSample } from '../ui/NotInSample';
import { SettingsRow } from '../ui/SettingsRow';
import { useToast } from '../ui/Toast';
import { ImportHistory } from './Import';
import { DeleteEverything } from './Lock';
import { PassphraseFields, passphraseValid } from './Passphrase';
import { RecoveryKeyStep } from './RecoveryKey';
import { Spinner } from '../ui/Spinner';
import { OwnerSelect } from '../ui/OwnerSelect';
import { Listed, MovingRow, Rows } from '../ui/Unfold';
import { useLanguage } from '../state/language';

type SectionId = (typeof SECTION_IDS)[number];
const SECTION_IDS = ['accounts', 'household', 'categories', 'preferences', 'security', 'backup', 'imports', 'data'] as const;
/** Phase 20: read at render, in the current language. */
const sectionLabel = (id: (typeof SECTION_IDS)[number]): string =>
  ({
    accounts: tr('Accounts', 'Cuentas'), household: tr('Household', 'Hogar'), categories: tr('Categories', 'Categorías'), preferences: tr('Preferences', 'Preferencias'),
    security: tr('Security', 'Seguridad'), backup: tr('Backup & export', 'Copia de seguridad y exportación'), imports: tr('Import history', 'Historial de importaciones'), data: tr('Privacy & data', 'Privacidad y datos'),
  })[id];
const SECTION_ICON: Record<(typeof SECTION_IDS)[number], LucideIcon> = { accounts: Landmark, household: Users, categories: Tags, preferences: SlidersHorizontal, security: Lock, backup: Download, imports: FileClock, data: ShieldCheck };

/** Phase 37: the eight sections in three groups, in the order they always had. */
const GROUPS: readonly { id: string; label: () => string; ids: readonly SectionId[] }[] = [
  { id: 'money', label: () => tr('Your money', 'Tu dinero'), ids: ['accounts', 'household', 'categories'] },
  { id: 'app', label: () => tr('This app', 'Esta app'), ids: ['preferences', 'security'] },
  { id: 'data', label: () => tr('Your data', 'Tus datos'), ids: ['backup', 'imports', 'data'] },
];
const ACCOUNT_ICON: Record<AccountType, LucideIcon> = { checking: Landmark, savings: PiggyBank, cash: Banknote, credit_card: CreditCard };
/** From this width the list and a section are side by side; below it, they take turns (Visual V5: never three columns). */
const SIDE_BY_SIDE = '(min-width: 1180px)';

/**
 * Phase 37: the section the address names (/settings#backup), or none. Every section stays mounted and only the open one
 * is shown, so a half-typed amount or a backup waiting to be confirmed survives a look at another section.
 */
function useOpenSection(): SectionId | null {
  useRouter(); // renders again whenever the address changes
  const last = useRef<SectionId | null>(null);
  const hash = window.location.hash;
  if (!hash) last.current = null;
  else last.current = SECTION_IDS.find((id) => hash === `#${id}`) ?? last.current; // anything else in the address is not a section
  return last.current;
}

function Section({ id, shown, action, children, testId }: { id: SectionId; shown: SectionId | null; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section id={id} className="set-section" hidden={shown !== id} aria-labelledby={`${id}-title`} data-testid={testId}>
      <div className="set-head"><h2 id={`${id}-title`} className="t-title2" tabIndex={-1}>{sectionLabel(id)}</h2>{action}</div>
      {children}
    </section>
  );
}

const typeLabel = (t: AccountType): string => ({ checking: tr('Checking', 'Cuenta corriente'), savings: tr('Savings', 'Ahorros'), cash: tr('Cash', 'Efectivo'), credit_card: tr('Credit card', 'Tarjeta de crédito') })[t];

export function Settings() {
  const data = useData();
  const { today } = useSession();
  const { navigate } = useRouter();
  const { demo } = useStore();
  const saveNow = useSave();
  const toast = useToast();
  const cur = data.settings.baseCurrency;
  const [dialog, setDialog] = useState<null | { kind: 'account'; account?: Account } | { kind: 'editCategory'; category: Category } | { kind: 'balance'; account: Account } | { kind: 'category' } | { kind: 'passphrase' } | { kind: 'recovery'; key?: string } | { kind: 'restore' } | { kind: 'csv' } | { kind: 'delete' } | { kind: 'archive'; account: Account }>(null);
  const run = useRun();
  const savedReserve = centsToDecimalString(data.settings.minReserveCents);
  const [reserve, setReserve] = useState(savedReserve);
  const [reserveError, setReserveError] = useState<string | null>(null);
  // Phase 11B: the field saves when you leave it, so it must follow the saved value (another tab may have changed it)
  useEffect(() => { setReserve(savedReserve); setReserveError(null); }, [savedReserve]);
  // Phase 12B: a change that couldn't be saved stays in the field, with the reason, instead of looking saved
  const saveReserve = async () => {
    const c = parseAmountInput(reserve, cur);
    if (c === null || (reserve === savedReserve && !reserveError)) return;
    const r = await run((ctx) => updateSettings(ctx, { minReserveCents: c }));
    if (r.ok) { setReserve(centsToDecimalString(c)); setReserveError(null); return; }
    setReserve(reserve); // refused: newer data was loaded, which may have put the other value in the field
    setReserveError(r.errors.map((e) => e.message).join(' '));
  };
  const language = useLanguage();

  const wide = useMedia(SIDE_BY_SIDE);
  const open = useOpenSection();
  const shown = open ?? (wide ? 'accounts' : null);
  const { store } = useStore();
  const [hasKey, setHasKey] = useState(store.hasRecoveryKey);
  const fromList = useRef(false); // the list is one step back, so Settings can go Back instead of adding another step
  const before = useRef(shown);
  useEffect(() => {
    const was = before.current;
    before.current = shown;
    if (was === shown) return;
    setDialog(null); // Back also leaves an open dialog (the router asks first if something was typed in it)
    if (wide) return;
    // one takes the other's place: the reading position goes with it
    window.scrollTo(0, 0);
    if (shown) document.getElementById(`${shown}-title`)?.focus({ preventScroll: true });
    else { fromList.current = false; document.querySelector<HTMLElement>(`.settings-nav [data-section="${was}"]`)?.focus(); }
  }, [shown, wide]);

  const activeAccounts = data.accounts.filter((a) => !a.archived).length;
  const archivedCategories = data.categories.filter((c) => c.archived).length;
  const usedCategories = data.categories.length - archivedCategories;
  const people = householdPeople(data).length;
  const statements = data.importBatches.length;
  const last = data.settings.lastBackupAt;
  const day = (locale?: string) => new Date(last!).toLocaleDateString(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  const theme = { system: tr('System', 'Sistema'), light: tr('Light', 'Claro'), dark: tr('Dark', 'Oscuro') }[data.settings.theme];
  /** Each section's state, said in the list so it needn't be opened to know. */
  const status: Record<SectionId, { text: string; due?: boolean }> = {
    accounts: { text: tr(`${activeAccounts} account${activeAccounts === 1 ? '' : 's'}`, `${activeAccounts} cuenta${activeAccounts === 1 ? '' : 's'}`) },
    household: { text: people ? tr(`${people} ${people === 1 ? 'person' : 'people'}`, `${people} persona${people === 1 ? '' : 's'}`) : tr('No one added', 'Nadie agregado') },
    categories: { text: tr(`${usedCategories} in use`, `${usedCategories} en uso`) + (archivedCategories ? tr(` · ${archivedCategories} archived`, ` · ${archivedCategories} archivada${archivedCategories === 1 ? '' : 's'}`) : '') },
    preferences: { text: `${LOOK_UI.options.find((o) => o.value === lookOf(data.settings))!.label} · ${theme}` },
    security: hasKey ? { text: tr('Recovery key set up', 'Clave de recuperación configurada') } : { text: tr('No recovery key', 'Sin clave de recuperación'), due: true },
    backup: last ? { text: tr(`Last backup ${day()}`, `Última copia: ${day('es-419')}`) } : { text: tr('No backup yet', 'Todavía no hay copia'), due: true },
    imports: { text: statements ? tr(`${statements} statement${statements === 1 ? '' : 's'}`, `${statements} estado${statements === 1 ? '' : 's'} de cuenta`) : tr('None yet', 'Ninguno todavía') },
    data: { text: `${tr('Version', 'Versión')} ${buildId()}` },
  };
  const colors = categoryColors(data.categories);
  const categoryGroups = [
    { key: 'expense', label: tr('Spending', 'Gasto'), list: data.categories.filter((c) => !c.archived && c.kind === 'expense') },
    { key: 'income', label: tr('Income', 'Ingreso'), list: data.categories.filter((c) => !c.archived && c.kind !== 'expense') },
    { key: 'archived', label: tr('Archived', 'Archivadas'), list: data.categories.filter((c) => c.archived) },
  ].filter((g) => g.list.length > 0);

  return (
    <div>
      <div className={`page-head ${!wide && shown ? 'set-inside' : ''}`}>
        <div>
          <h1 className="t-title1">{TERMS.tabs.settings}</h1>
          <div className="sub muted t-callout">{NO_SYNC_NOTICE}</div>
        </div>
      </div>
      <div className="settings-grid">
        <nav className="settings-nav" aria-label={tr('Settings sections', 'Secciones de ajustes')} hidden={!wide && shown !== null}>
          {GROUPS.map((g) => (
            <div key={g.id} role="group" aria-labelledby={`set-group-${g.id}`}>
              <div className="set-label" id={`set-group-${g.id}`}>{g.label()}</div>
              <div className="set-group">
                {g.ids.map((id) => {
                  const I = SECTION_ICON[id], s = status[id];
                  return (
                    <Link key={id} to={`/settings#${id}`} className="nav-item" data-section={id} aria-current={shown === id ? 'true' : undefined} onClickCapture={() => { fromList.current = !wide; }}>
                      <span className="set-bead" aria-hidden><I size={18} strokeWidth={1.9} /></span>
                      <span className="set-text"><span className="lbl">{sectionLabel(id)}</span> <span className={`set-status ${s.due ? 'due' : ''}`} data-testid={`set-status-${id}`}>{s.text}</span></span>
                      <ChevronRight size={17} className="chev" aria-hidden />
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
        <div className="set-detail" hidden={shown === null}>
          {!wide && <button className="btn btn-secondary btn-sm set-back" onClick={() => { if (fromList.current) window.history.back(); else navigate('/settings'); }}><ChevronLeft size={16} aria-hidden /> {TERMS.tabs.settings}</button>}
          <Section id="accounts" shown={shown} action={<button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'account' })}><Plus size={14} /> {tr('Add account', 'Agregar cuenta')}</button>}>
            <div className="card list">
              <Rows>{data.accounts.map((a) => {
                const bal = accountBalance(a, data.transactions, today);
                const I = ACCOUNT_ICON[a.type];
                return (
                  <MovingRow key={a.id} className={`kv set-acct ${a.archived ? 'off' : ''}`}>
                    <span className="set-bead" aria-hidden><I size={18} strokeWidth={1.9} /></span>
                    <div>
                      <div className="set-title">{a.name} {a.archived && <span className="badge">{tr('Archived', 'Archivada')}</span>} {data.settings.defaultAccountId === a.id && <span className="badge accent">{tr('Default', 'Predeterminada')}</span>}</div>
                      <div className="hint">{typeLabel(a.type)}{a.type !== 'credit_card' ? (a.spendable ? tr(' · counts as available cash', ' · cuenta como efectivo disponible') : tr(' · not counted as available cash', ' · no cuenta como efectivo disponible')) : ''}{data.people.length > 0 && <span data-testid={`account-owner-${a.id}`}> · {ownerName(data, a)}</span>}</div>
                    </div>
                    <span className="num set-amount">{a.type === 'credit_card' ? (bal > 0 ? <>{tr('In credit', 'A favor')} <Money cents={bal} currency={cur} /></> : <>{tr('Owed', 'Adeudado')} <Money cents={-bal} currency={cur} /></>) : <Money cents={bal} currency={cur} />}</span>
                    <div className="set-act">
                      <button className="btn btn-secondary btn-sm" aria-label={tr(`Update balance of ${a.name}`, `Actualizar saldo de ${a.name}`)} onClick={() => setDialog({ kind: 'balance', account: a })}><Scale size={14} /> {tr('Update balance', 'Actualizar saldo')}</button>
                      <button className="icon-btn" aria-label={tr(`Edit ${a.name}`, `Editar ${a.name}`)} onClick={() => setDialog({ kind: 'account', account: a })}><Pencil size={15} /></button>
                      <button className="icon-btn apart" aria-label={a.archived ? tr(`Restore ${a.name}`, `Restaurar ${a.name}`) : tr(`Archive ${a.name}`, `Archivar ${a.name}`)} onClick={() => {
                        if (a.archived) return void saveNow((ctx) => updateAccount(ctx, a.id, { archived: false }));
                        // Phase 4A.4.2: review what still uses the account before archiving it
                        const u = accountUsage(data, a.id, today);
                        if (u.recurring.length || u.planned.length || archiveBalanceReview(data, a.id, today).note) setDialog({ kind: 'archive', account: a });
                        else void saveNow((ctx) => archiveAccount(ctx, a.id));
                      }}>{a.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                    </div>
                  </MovingRow>
                );
              })}</Rows>
            </div>
          </Section>

          <HouseholdCard shown={shown} />

          <Section id="categories" shown={shown} action={<button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'category' })}><Plus size={14} /> {tr('Add category', 'Agregar categoría')}</button>}>
            {categoryGroups.map((g) => (
              <div key={g.key} className="card">
                <h3 className="t-headline">{g.label}</h3>
                <Listed className="set-cats">{g.list.map((c) => (
                    <MovingRow as="li" key={c.id}>
                      <span className="cat-icon sm cc" style={colors.get(c.id) ? ({ '--cc': colors.get(c.id) } as CSSProperties) : undefined}><CategoryIcon name={c.icon} size={15} /></span>
                      <span className="set-title">{c.name}</span>
                      <button className="icon-btn" aria-label={tr(`Rename ${c.name}`, `Cambiar nombre de ${c.name}`)} onClick={() => setDialog({ kind: 'editCategory', category: c })}><Pencil size={15} /></button>
                      <button className="icon-btn apart" aria-label={c.archived ? tr(`Restore ${c.name}`, `Restaurar ${c.name}`) : tr(`Archive ${c.name}`, `Archivar ${c.name}`)} onClick={() => void saveNow((ctx) => updateCategory(ctx, c.id, { archived: !c.archived }))}>{c.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                    </MovingRow>
                  ))}</Listed>
              </div>
            ))}
            <p className="hint set-foot">{tr('Archived categories stay on past transactions but are hidden when adding new ones.', 'Las categorías archivadas se mantienen en los movimientos anteriores, pero no aparecen al agregar movimientos nuevos.')}</p>
          </Section>

          <Section id="preferences" shown={shown}>
            <div className="card set-form">
              <h3 className="t-headline">{tr('Money', 'Dinero')}</h3>
              <Field label={TERMS.minReserve} hint={tr("Safe to Spend keeps this much aside. It's never counted as spendable.", 'Disponible para gastar aparta esta cantidad. Nunca se cuenta como dinero para gastar.')} error={reserveError}>
                {(id) => <AmountInput id={id} value={reserve} onChange={setReserve} currency={cur} onBlur={() => void saveReserve()} data-unsaved={reserve !== savedReserve ? 'page' : undefined} />}
              </Field>
              {/* Phase 54: a list's choice is read at once: a save is worked out at its turn, and by then React has put the old one back */}
              <Field label={tr('Default account for new transactions', 'Cuenta predeterminada para movimientos nuevos')}>
                {(id) => (
                  <select id={id} className="select" value={data.settings.defaultAccountId ?? ''} onChange={(e) => { const v = e.target.value || null; void saveNow((ctx) => updateSettings(ctx, { defaultAccountId: v })); }}>
                    {data.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                  </select>
                )}
              </Field>
            </div>
            <div className="card set-form">
              <h3 className="t-headline">{tr('Look', 'Aspecto')}</h3>
              {/* Phase 27: the app's colour; Daybreak unless another is chosen */}
              <Field className="stacked" label={LOOK_UI.label} hint={LOOK_UI.hint}>{() => <LookPicker value={lookOf(data.settings)} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { look: v }))} />}</Field>
              <Field label={tr('Appearance', 'Apariencia')}>{() => <Segmented label={tr('Theme', 'Tema')} value={data.settings.theme} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { theme: v }))} options={[{ value: 'system', label: tr('System', 'Sistema') }, { value: 'light', label: tr('Light', 'Claro') }, { value: 'dark', label: tr('Dark', 'Oscuro') }]} />}</Field>
              {/* Phase 11A: which dark palette applies whenever Clarity is dark (Dim unless OLED is chosen) */}
              <Field label={tr('Dark style', 'Estilo oscuro')} hint={tr('Used whenever Clarity is dark. OLED is true black.', 'Se usa cuando Clarity está en modo oscuro. OLED es negro puro.')}>{() => <Segmented label={tr('Dark style', 'Estilo oscuro')} value={data.settings.darkStyle ?? 'dim'} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { darkStyle: v }))} options={[{ value: 'dim', label: tr('Dim', 'Atenuado') }, { value: 'oled', label: 'OLED' }]} />}</Field>
              <Field label={BAR_STYLE_UI.label} hint={BAR_STYLE_UI.hint}>{() => <Segmented label={BAR_STYLE_UI.label} value={barStyleOf(data.settings)} onChange={(v) => void saveNow((ctx) => updateSettings(ctx, { barStyle: v }))} options={BAR_STYLE_UI.options} />}</Field>
            </div>
            <div className="card set-form">
              <h3 className="t-headline">{tr('Language and lock', 'Idioma y bloqueo')}</h3>
              {/* Phase 20: the language is kept on this device (not in the budget), so it applies before unlocking too */}
              <Field label={LANGUAGE_UI.label()} hint={LANGUAGE_UI.hint()}>{() => <Segmented label={LANGUAGE_UI.label()} value={language.pref} onChange={language.setPref} options={LANGUAGE_UI.options()} />}</Field>
              <Field label={tr('Lock automatically after', 'Bloquear automáticamente después de')}>
                {(id) => (
                  <select id={id} className="select" value={data.settings.autoLockMinutes} onChange={(e) => { const v = Number(e.target.value); void saveNow((ctx) => updateSettings(ctx, { autoLockMinutes: v })); }}>
                    {[1, 5, 15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>{tr(`${m >= 60 ? `${m / 60} hour${m > 60 ? 's' : ''}` : `${m} minute${m > 1 ? 's' : ''}`} of inactivity`, `${m >= 60 ? `${m / 60} hora${m > 60 ? 's' : ''}` : `${m} minuto${m > 1 ? 's' : ''}`} de inactividad`)}</option>)}
                  </select>
                )}
              </Field>
            </div>
          </Section>

          <Section id="security" shown={shown}>
            <div className="card">
            <SettingsRow icon={KeyRound} title={tr('Passphrase', 'Frase de contraseña')} hint={tr('Changes what you type to unlock Clarity. Your data stays as it is.', 'Cambia lo que escribes para desbloquear Clarity. Tus datos quedan como están.')} note={<NotInSample id="off-pass" />}><button className="btn btn-secondary btn-sm" disabled={demo} aria-describedby={demo ? 'off-pass' : undefined} onClick={() => setDialog({ kind: 'passphrase' })}><KeyRound size={14} /> {tr('Change', 'Cambiar')}</button></SettingsRow>
            {!demo && <RecoveryResetRow shown={shown === 'security'} onReset={() => setHasKey(store.hasRecoveryKey)} />}
            <RecoveryRow disabled={demo} has={hasKey} onHas={setHasKey} onShow={(key) => setDialog({ kind: 'recovery', key })} />
            {!demo && <PasskeyRow />}
            {!demo && <DeviceRow />}
            </div>
          </Section>

          <Section id="backup" shown={shown}>
            <div className="card">
            <BackupRow disabled={demo} />
            <SettingsRow icon={RotateCcw} title={tr('Restore a backup', 'Restaurar una copia de seguridad')} hint={tr("Replaces everything on this device with the backup's contents.", 'Reemplaza todo lo que hay en este dispositivo con el contenido de la copia.')} note={<NotInSample id="off-restore" />}><button className="btn btn-secondary btn-sm" disabled={demo} aria-describedby={demo ? 'off-restore' : undefined} onClick={() => setDialog({ kind: 'restore' })}><Upload size={14} /> {tr('Restore', 'Restaurar')}</button></SettingsRow>
            <SettingsRow icon={FileSpreadsheet} title={tr('Export transactions as CSV', 'Exportar movimientos como CSV')} hint={tr('Readable in any spreadsheet. Not encrypted.', 'Se puede abrir en cualquier hoja de cálculo. No está cifrado.')}><button className="btn btn-secondary btn-sm" onClick={() => setDialog({ kind: 'csv' })}><Download size={14} /> {tr('Export CSV', 'Exportar CSV')}</button></SettingsRow>
            </div>
          </Section>

          <Section id="imports" shown={shown}>
            <div className="card">{data.importBatches.length ? <ImportHistory heading={false} /> : <p className="t-callout muted">{tr('No statements imported yet.', 'Todavía no has importado estados de cuenta.')}</p>}</div>
          </Section>

          <Section id="data" shown={shown}>
            <div className="card">
            <SettingsRow icon={ShieldCheck} title={TERMS.privacyCenter} hint={tr('What is stored, where, and how it is protected.', 'Qué se guarda, dónde y cómo se protege.')}><button className="btn btn-secondary btn-sm" onClick={() => navigate('/privacy')}><ShieldCheck size={14} /> {tr('Open', 'Abrir')}</button></SettingsRow>
            <SettingsRow icon={UserRound} title={tr('Account sign-in (preview)', 'Inicio de sesión con cuenta (vista previa)')} hint={tr('See the planned email and password sign-in. It is not connected: nothing is sent or stored.', 'Mira el inicio de sesión planeado con correo y contraseña. No está conectado: no se envía ni se guarda nada.')}><button className="btn btn-secondary btn-sm" onClick={() => navigate('/preview/sign-in')}>{tr('Open preview', 'Abrir vista previa')}</button></SettingsRow>
            <SettingsRow icon={RefreshCw} title={tr('App version', 'Versión de la app')} hint={<span data-testid="app-version">{tr('Version', 'Versión')} {buildId()}</span>}><button className="btn btn-secondary btn-sm" onClick={async () => {
              const r = await checkForUpdate(true);
              toast({ message: r === 'latest' ? tr('You have the latest version.', 'Tienes la versión más reciente.') : r === 'unavailable' ? tr('Couldn’t check for updates right now (offline or not installed).', 'No se pudo buscar actualizaciones en este momento (sin conexión o no instalada).') : r === 'ready' ? tr('A new version of Clarity is ready.', 'Hay una nueva versión de Clarity lista.') : tr('A new version is downloading. A Reload button will appear when it’s ready.', 'Se está descargando una nueva versión. Aparecerá un botón Recargar cuando esté lista.') });
            }}><RefreshCw size={14} /> {tr('Check for updates', 'Buscar actualizaciones')}</button></SettingsRow>
            </div>
            <div className="card"><SettingsRow danger icon={Trash2} title={tr('Delete all data', 'Eliminar todos los datos')} hint={tr('Permanently removes everything on this device.', 'Elimina para siempre todo lo que hay en este dispositivo.')} note={<NotInSample id="off-delete" />}><button className="btn btn-danger btn-sm" disabled={demo} aria-describedby={demo ? 'off-delete' : undefined} onClick={() => setDialog({ kind: 'delete' })}><Trash2 size={14} /> {tr('Delete', 'Eliminar')}</button></SettingsRow></div>
            <div className="card set-advanced"><Fold title={tr('Advanced', 'Avanzado')} testId="advanced">
              <SettingsRow icon={FlaskConical} title={tr('Check this browser', 'Revisar este navegador')} hint={tr('Works out known examples here and compares the answers, to show that the sums and the encryption are right.', 'Resuelve aquí ejemplos conocidos y compara las respuestas, para mostrar que las cuentas y el cifrado son correctos.')}><button className="btn btn-secondary btn-sm" onClick={() => navigate('/dev/self-test')}><RefreshCw size={14} /> {tr('Run the check', 'Hacer la revisión')}</button></SettingsRow>
            </Fold></div>
          </Section>
        </div>
      </div>

      {dialog?.kind === 'account' && <AccountDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'balance' && <BalanceDialog account={dialog.account} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'category' && <CategoryDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'editCategory' && <CategoryDialog category={dialog.category} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'passphrase' && <PassphraseDialog onClose={() => setDialog(null)} />}
      {dialog?.kind === 'recovery' && dialog.key && <Dialog title={tr('New recovery key', 'Nueva clave de recuperación')} onClose={() => setDialog(null)}><RecoveryKeyStep recoveryKey={dialog.key} inDialog onDone={() => setDialog(null)} /></Dialog>}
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
    const r = await run((ctx) => archiveAccount(ctx, account.id, plan), { undoLabel: tr(`Archived ${account.name}`, `Se archivó ${account.name}`) });
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not archive.', 'No se pudo archivar.'));
    onClose();
  };
  return (
    <Dialog
      title={tr(`Archive ${account.name}?`, `¿Archivar ${account.name}?`)}
      onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void confirm()} data-testid="archive-confirm">{tr('Archive account', 'Archivar cuenta')}</button></>}
    >
      <div className="stack" data-testid="archive-review">
        {balanceNote && <p className="callout" style={{ margin: 0 }} data-testid="archive-balance-note">{balanceNote}</p>}
        {(usage.recurring.length > 0 || usage.planned.length > 0) && <p className="t-callout" style={{ margin: 0 }}>{tr(`These are still scheduled with ${account.name}. Choose what happens to each one. Nothing changes unless you choose it.`, `Estos siguen programados con ${account.name}. Elige qué pasa con cada uno. Nada cambia a menos que lo elijas.`)}</p>}
        {usage.recurring.map((u) => (
          <Field key={u.item.id} label={describeUsage(u, data.accounts)}>
            {(id) => (
              <select id={id} className="select" value={choice[u.item.id] ?? 'keep'} onChange={(e) => setChoice({ ...choice, [u.item.id]: e.target.value })}>
                <option value="keep">{tr(`Keep with ${account.name} (still counted)`, `Mantener con ${account.name} (se sigue contando)`)}</option>
                {archiveTargets(u, data.accounts, account.id).map((a) => <option key={a.id} value={`move:${a.id}`}>{tr(`Move to ${a.name}`, `Mover a ${a.name}`)}</option>)}
                <option value="pause">{tr('Pause it (not counted until you resume it)', 'Pausarlo (no se cuenta hasta que lo reanudes)')}</option>
              </select>
            )}
          </Field>
        ))}
        {usage.planned.length > 0 && (
          <div>
            <div className="t-footnote" style={{ fontWeight: 600 }}>{tr(`Planned transactions (they stay with ${account.name}; edit them in Transactions)`, `Movimientos planeados (se quedan con ${account.name}; edítalos en Movimientos)`)}</div>
            <ul className="warning-items">{usage.planned.map((t) => <li key={t.id}><span>{formatShortDate(t.date)}</span><span>{t.merchant || tr('Planned transaction', 'Movimiento planeado')}</span><span className="num"><Money cents={t.amountCents} currency={cur} /></span></li>)}</ul>
          </div>
        )}
        {(usage.recurring.length > 0 || usage.planned.length > 0) && <p className="hint" style={{ margin: 0 }}>{tr(`Kept items are still counted: bills and transfers out are paid from what ${account.name} holds, and anything it can't cover is counted against your spendable accounts. Money going into an archived account isn't counted as spendable. Paused items aren't counted in Safe to Spend until you resume them in Planning. ${PAUSE_NOTE()}`, `Los elementos que mantengas se siguen contando: las facturas y transferencias salientes se pagan con lo que tenga ${account.name}, y lo que no alcance a cubrir se cuenta contra tus cuentas disponibles para gastar. El dinero que entra a una cuenta archivada no se cuenta como disponible. Los elementos en pausa no se cuentan en Disponible para gastar hasta que los reanudes en Planificación. ${PAUSE_NOTE()}`)}</p>}
        {error && <p className="t-footnote neg" role="alert" style={{ margin: 0 }}>{error}</p>}
      </div>
    </Dialog>
  );
}

function RecoveryRow({ onShow, has, onHas, disabled }: { onShow: (key: string) => void; has: boolean; onHas: (has: boolean) => void; disabled: boolean }) {
  const { store } = useStore();
  const toast = useToast();
  return (
    <SettingsRow
      icon={LifeBuoy}
      title={<>{tr('Recovery key', 'Clave de recuperación')} {has ? <span className="badge pos">{tr('Set up', 'Configurada')}</span> : <span className="badge warn">{tr('Not set up', 'Sin configurar')}</span>}</>}
      hint={has ? tr('Creating a new one makes the old key stop working.', 'Si creas una nueva, la anterior deja de funcionar.') : tr('Without one, a forgotten passphrase means your data cannot be recovered.', 'Sin ella, si olvidas tu frase de contraseña no podrás recuperar tus datos.')}
      note={<NotInSample id="off-key" />}
    >
        {has && <button className="btn btn-ghost btn-sm" disabled={disabled} aria-describedby={disabled ? 'off-key' : undefined} onClick={async () => { if (!window.confirm(tr('Remove the recovery key? Only your passphrase will unlock your data.', '¿Quitar la clave de recuperación? Solo tu frase de contraseña podrá desbloquear tus datos.'))) return; await store.removeRecoveryKey(); onHas(false); toast({ message: tr('Recovery key removed', 'Clave de recuperación quitada') }); }}>{tr('Remove', 'Quitar')}</button>}
        <button className="btn btn-secondary btn-sm" disabled={disabled} aria-describedby={disabled ? 'off-key' : undefined} onClick={async () => { const k = await store.regenerateRecoveryKey(); onHas(true); onShow(k); }}>{has ? tr('Create new key', 'Crear clave nueva') : tr('Create key', 'Crear clave')}</button>
    </SettingsRow>
  );
}

/**
 * Phase 11B: the browser never tells a page whether a download was saved, so starting one is not a backup. The backup is
 * recorded (date, reminder) only when the person says they have the file; otherwise nothing changes and Home keeps reminding.
 */
function BackupRow({ disabled }: { disabled: boolean }) {
  const data = useData();
  const { store } = useStore();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<{ name: string; receipt: BackupReceipt } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const nothingRecorded = tr('Nothing was recorded.', 'No se registró nada.');
  /** One step at a time; it always ends, with the result or a message. */
  const step = async (fn: () => Promise<void>, failed: string) => {
    setBusy(true);
    setProblem(null);
    try {
      await fn();
    } catch (e) {
      setProblem(`${failed} ${nothingRecorded} ${e instanceof WorkspaceChangedError || e instanceof SchemaTooNewError ? e.message : tr('Try again; if it keeps failing, reload Clarity.', 'Inténtalo de nuevo; si sigue fallando, recarga Clarity.')}`);
    } finally {
      setBusy(false);
    }
  };
  const make = () => step(async () => {
    setAsked(null);
    if (!canDownload()) return setProblem(`${tr('This browser can’t download files from Clarity.', 'Este navegador no puede descargar archivos de Clarity.')} ${nothingRecorded}`);
    const { text, receipt } = await store.makeBackupFile('web');
    const name = `clarity-${stamp()}${BACKUP_EXTENSION}`;
    try {
      downloadText(name, text, 'application/json', 60_000);
    } catch {
      return setProblem(`${tr('The download couldn’t start.', 'No se pudo iniciar la descarga.')} ${nothingRecorded} ${tr('Try again.', 'Inténtalo de nuevo.')}`);
    }
    setAsked({ name, receipt });
  }, tr('The backup couldn’t be made.', 'No se pudo hacer la copia de seguridad.'));
  const confirm = () => step(async () => {
    await store.confirmBackup(asked!.receipt);
    setAsked(null);
    toast({ message: tr('Backup recorded', 'Copia de seguridad registrada') });
  }, tr('The backup date couldn’t be saved.', 'No se pudo guardar la fecha de la copia.'));
  return (
    <>
      <SettingsRow
        icon={ShieldCheck}
        title={tr('Encrypted backup', 'Copia de seguridad cifrada')}
        hint={<>{data.settings.lastBackupAt ? tr(`Last backup ${new Date(data.settings.lastBackupAt).toLocaleString()}.`, `Última copia: ${new Date(data.settings.lastBackupAt).toLocaleString('es-419')}.`) : tr('No backup yet.', 'Todavía no hay copia.')} {tr('Restores on this browser, another computer, or the Clarity app on iPhone and Android, with your passphrase or recovery key.', 'Se puede restaurar en este navegador, en otra computadora o en la app Clarity para iPhone y Android, con tu frase de contraseña o tu clave de recuperación.')}</>}
        note={<NotInSample id="off-backup" />}
      >
        <button className="btn btn-primary btn-sm" disabled={disabled || busy} aria-describedby={disabled ? 'off-backup' : undefined} data-testid="backup-btn" onClick={() => void make()} aria-busy={busy}>
          {busy ? <Spinner /> : <Download size={14} />} {tr('Download backup', 'Descargar copia')}
        </button>
      </SettingsRow>
      <div role="status">
        {asked && (
          <div className="callout" style={{ marginBottom: 12 }} data-testid="backup-check">
            <strong>{tr('Check that you have the file', 'Comprueba que tienes el archivo')}</strong>
            <p style={{ margin: '4px 0 10px' }}>{tr(`Your browser was asked to download ${asked.name}. Clarity can’t see whether the file was saved, so look for it in your downloads (on iPhone, in the Files app).`, `Se pidió a tu navegador que descargara ${asked.name}. Clarity no puede ver si el archivo se guardó, así que búscalo en tus descargas (en iPhone, en la app Archivos).`)}</p>
            <div className="row wrap" style={{ gap: 8 }}>
              <button className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void confirm()}>{tr('I have the file', 'Tengo el archivo')}</button>
              <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => { setAsked(null); setProblem(`${nothingRecorded} ${tr('Allow downloads for this site if your browser asks, then use Download backup again.', 'Permite las descargas de este sitio si tu navegador lo pide y vuelve a usar Descargar copia.')}`); }}>{tr('It didn’t save', 'No se guardó')}</button>
            </div>
          </div>
        )}
      </div>
      {problem && <div className="callout warn" style={{ marginBottom: 12 }} role="alert" data-testid="backup-problem">{problem}</div>}
    </>
  );
}

function AccountDialog({ account, onClose }: { account?: Account; onClose: () => void }) {
  const data = useData();
  const cur = data.settings.baseCurrency;
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'checking');
  const [balance, setBalance] = useState('');
  const [cardMode, setCardMode] = useState<CardBalanceMode>('owed');
  const [spendable, setSpendable] = useState(account?.spendable ?? true);
  const [owner, setOwner] = useState<string>(account?.ownerId && data.people.some((p) => p.id === account.ownerId) ? account.ownerId : '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Phase 13A: another tab may change this account while it is open here
  const sync = useFormSync<{ name: string; spendable: boolean; owner: string }>(account ? (d) => {
    const a = d.accounts.find((x) => x.id === account.id);
    return a ? { name: a.name, spendable: a.spendable, owner: a.ownerId && d.people.some((p) => p.id === a.ownerId) ? a.ownerId : '' } : null;
  } : null, { name, spendable, owner }, (p) => {
    if (p.name !== undefined) setName(p.name);
    if (p.spendable !== undefined) setSpendable(p.spendable);
    if (p.owner !== undefined) setOwner(p.owner);
  });
  const save = async () => {
    // Phase 4A.5.8: signed balances (overdrawn accounts are negative); cards are entered as Owed / In credit.
    const parsed = parseBalanceEntry(balance, cur, type === 'credit_card' ? cardMode : undefined, true);
    if (!account && !parsed.ok) return setErrors({ balance: parsed.message });
    const r = await sync.save((ctx) => (account ? updateAccount(ctx, account.id, { name, ...(type !== 'credit_card' ? { spendable } : {}), ...(data.people.length ? { ownerId: owner || null } : {}) }) : createAccount(ctx, { name, type, currentBalanceCents: parsed.ok ? parsed.cents : 0, spendable: type === 'credit_card' ? false : spendable, ownerId: owner || null })));
    if (!r.ok) setErrors(Object.fromEntries(r.errors.map((e) => [e.field, e.message])));
    else onClose();
  };
  return (
    <Dialog title={account ? tr(`Edit ${account.name}`, `Editar ${account.name}`) : tr('Add account', 'Agregar cuenta')} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()}>{tr('Save', 'Guardar')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={tr('Name', 'Nombre')} error={errors.name}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
        {!account && <Field label={tr('Type', 'Tipo')}>{() => <Segmented label={tr('Account type', 'Tipo de cuenta')} value={type} onChange={(t) => { setType(t); setSpendable(t === 'checking' || t === 'cash'); }} options={[{ value: 'checking', label: tr('Checking', 'Cuenta de cheques') }, { value: 'savings', label: tr('Savings', 'Ahorro') }, { value: 'cash', label: tr('Cash', 'Efectivo') }, { value: 'credit_card', label: tr('Credit card', 'Tarjeta de crédito') }]} block />}</Field>}
        {!account && type === 'credit_card' && <Field label={tr('Card balance', 'Saldo de la tarjeta')}>{() => <Segmented label={tr('Card balance', 'Saldo de la tarjeta')} value={cardMode} onChange={setCardMode} options={[{ value: 'owed', label: tr('Owed', 'Adeudado') }, { value: 'credit', label: tr('In credit', 'A favor') }]} block />}</Field>}
        {!account && <Field label={type === 'credit_card' ? (cardMode === 'owed' ? tr('Amount owed today', 'Monto adeudado hoy') : tr('Credit on the card today', 'Saldo a favor en la tarjeta hoy')) : tr('Balance today', 'Saldo de hoy')} hint={type === 'credit_card' ? CARD_BALANCE_ENTRY_HINT : BALANCE_ENTRY_HINT} error={errors.balance}>{(id) => <AmountInput id={id} value={balance} onChange={setBalance} currency={cur} signed />}</Field>}
        {type !== 'credit_card' && (
          <label className="check"><input type="checkbox" checked={spendable} onChange={(e) => setSpendable(e.target.checked)} /><span>{tr('Count toward available cash and Safe to Spend', 'Contar en el efectivo disponible y en Disponible para gastar')}<br /><span className="hint">{tr('Available cash is the money you can spend from right now. Turn this off for savings you want to leave alone.', 'El efectivo disponible es el dinero que puedes gastar ahora mismo. Desactívalo para ahorros que quieras dejar aparte.')}</span></span></label>
        )}
        {data.people.length > 0 && <OwnerSelect value={owner} onChange={setOwner} error={errors.owner} />}
        <FormChanges sync={sync} />
        {(errors.form ?? errors.stale) && <div className="error-text" role="alert">{errors.form ?? errors.stale}</div>}
        {type === 'credit_card' && <div className="callout">{tr('Card purchases are tracked as spending when they happen. Paying the card is a transfer, so it\'s never counted twice. Schedule a card payment in Planning so Safe to Spend accounts for it.', 'Las compras con tarjeta se registran como gasto cuando ocurren. Pagar la tarjeta es una transferencia, así que nunca se cuenta dos veces. Programa un pago de tarjeta en Planificación para que Disponible para gastar lo tenga en cuenta.')}</div>}
      </form>
    </Dialog>
  );
}

/** Phase 19b: the people in the household (labels only). */
function HouseholdCard({ shown }: { shown: SectionId | null }) {
  const data = useData();
  const run = useRun();
  const saveNow = useSave();
  const undoLast = useUndo();
  const toast = useToast();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const people = householdPeople(data);
  const owns = (id: string) => data.accounts.filter((a) => a.ownerId === id).length + data.holdings.filter((h) => h.ownerId === id).length;
  const add = async () => {
    const r = await run((ctx) => addPerson(ctx, name), { undoLabel: tr('Add person', 'Agregar persona') });
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not add', 'No se pudo agregar'));
    setName('');
    setError(null);
  };
  return (
    <Section id="household" shown={shown} testId="household">
      <div className="card">
      <p className="hint" style={{ marginTop: 0 }}>{HOUSEHOLD_UI.intro}</p>
      <div className="list">
        {people.length === 0 && <div className="hint" data-testid="household-empty">{HOUSEHOLD_UI.empty}</div>}
        <Rows>{people.map((p) => {
          const n = owns(p.id);
          return (
            <MovingRow key={p.id} className="kv set-person" testId="household-person">
              <span className="set-bead initial" aria-hidden>{[...p.name.trim()][0]?.toUpperCase()}</span>
              <div>
                <div className="set-title">{p.name}</div>
                <div className="hint">{n === 0 ? tr('Nothing marked as theirs yet', 'Aún no hay nada marcado como suyo') : tr(`${n} account${n === 1 ? '' : 's'} or asset${n === 1 ? '' : 's'}`, `${n} cuenta${n === 1 ? '' : 's'} o bien${n === 1 ? '' : 'es'}`)}</div>
              </div>
              <div className="set-act">
                <button className="icon-btn" aria-label={tr(`Rename ${p.name}`, `Cambiar nombre de ${p.name}`)} onClick={() => {
                  const next = window.prompt(tr('Rename', 'Cambiar nombre'), p.name);
                  if (next !== null) void run((ctx) => renamePerson(ctx, p.id, next), { undoLabel: tr('Rename', 'Cambiar nombre') }).then((r) => { if (!r.ok) toast({ message: r.errors[0]?.message ?? tr('Could not rename', 'No se pudo cambiar el nombre') }); });
                }}><Pencil size={15} /></button>
                <button className="icon-btn apart" aria-label={tr(`Remove ${p.name}`, `Quitar a ${p.name}`)} onClick={() => {
                  if (!window.confirm(HOUSEHOLD_UI.removeConfirm(p.name))) return;
                  void saveNow((ctx) => removePerson(ctx, p.id), { undoLabel: tr(`Removed ${p.name}`, `Se quitó a ${p.name}`) }).then((r) => { if (r.ok) toast({ message: tr(`Removed ${p.name}`, `Se quitó a ${p.name}`), action: { label: tr('Undo', 'Deshacer'), run: undoLast() } }); });
                }}><Trash2 size={15} /></button>
              </div>
            </MovingRow>
          );
        })}</Rows>
      </div>
      <form className="row" style={{ gap: 8, marginTop: 12, alignItems: 'flex-start' }} onSubmit={(e) => { e.preventDefault(); void add(); }}>
        <div className="grow">
          <input className="input" aria-label={tr('Name of a person in your household', 'Nombre de una persona de tu hogar')} placeholder={HOUSEHOLD_UI.placeholder} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} data-testid="household-name" />
          {error && <div className="hint neg" role="alert" data-testid="household-error">{error}</div>}
        </div>
        <button className="btn btn-secondary" type="submit" data-testid="household-add"><Plus size={14} /> {HOUSEHOLD_UI.add}</button>
      </form>
      </div>
    </Section>
  );
}

const KIND_LABEL: Record<string, string> = {
  get expense() { return tr('Expense', 'Gasto'); }, get income() { return tr('Income', 'Ingreso'); }, get refund() { return tr('Refund', 'Reembolso'); },
  get transfer() { return tr('Transfer', 'Transferencia'); }, get adjustment() { return tr('Adjustment', 'Ajuste'); },
};

export function BalanceDialog({ account, onClose }: { account: Account; onClose: () => void }) {
  const data = useData();
  const { today } = useSession();
  const run = useRun();
  const saveNow = useSave();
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
  const [reason, setReason] = useState(tr('Matched balance in bank app', 'Saldo igual al de la app del banco'));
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
    const r = await run((ctx) => adjustBalance(ctx, account.id, parsed.cents, reason, today, { unrelatedToPending: unrelated }), { undoLabel: diff === 0 ? tr('Balance confirmed', 'Saldo confirmado') : tr('Balance update', 'Actualización de saldo') });
    if (!r.ok) return setError(r.errors[0]?.message ?? tr('Could not update', 'No se pudo actualizar'));
    if (diff === 0) toast({ message: RECONCILED_MESSAGE(account.name, formatShortDate(today)) });
    onClose();
  };
  const markPosted = (id: string) => void saveNow((ctx) => markTransactionPosted(ctx, id), { undoLabel: tr('Marked posted', 'Marcado como procesado') });
  return (
    <Dialog
      title={tr(`Update ${account.name} balance`, `Actualizar el saldo de ${account.name}`)}
      onClose={onClose}
      footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" disabled={diff === null || blocked} aria-describedby={blocked || !value.trim() ? 'balance-why' : undefined} onClick={() => void save()}>{diff === 0 ? tr('Confirm balance', 'Confirmar saldo') : tr('Record adjustment', 'Registrar ajuste')}</button></>}
    >
      <div className="stack">
        <p className="t-callout muted" style={{ margin: 0 }} data-testid="update-balance-hint">{tr('Clarity\'s posted balance is', 'El saldo procesado en Clarity es')} {isCard ? (current > 0 ? <><Money cents={current} currency={cur} /> {tr('in credit', 'a favor')}</> : <><Money cents={-current} currency={cur} /> {tr('owed', 'adeudado')}</>) : <Money cents={current} currency={cur} />}. {isCard ? CARD_BALANCE_ENTRY_HINT : UPDATE_BALANCE_HINT}</p>
        {pending.length > 0 && matchItems.length === 0 && (
          <div className="callout" data-testid="update-balance-pending">
            <div>{UPDATE_BALANCE_PENDING_NOTE}</div>
            <ul className="warning-items">{pending.map((t) => <li key={t.id}><span>{formatShortDate(t.date)}</span><span>{t.merchant || tr('Pending', 'Pendiente')} · {KIND_LABEL[t.kind]}</span><span className="num"><Money cents={shown(t.amountCents)} currency={cur} sign="always" /></span></li>)}</ul>
          </div>
        )}
        {isCard && <Field label={tr('Card balance per bank', 'Saldo de la tarjeta según el banco')}>{() => <Segmented label={tr('Card balance per bank', 'Saldo de la tarjeta según el banco')} value={cardMode} onChange={setCardMode} options={[{ value: 'owed', label: tr('Owed', 'Adeudado') }, { value: 'credit', label: tr('In credit', 'A favor') }]} block />}</Field>}
        <Field label={isCard ? (cardMode === 'owed' ? tr('Posted amount owed per bank', 'Monto adeudado procesado según el banco') : tr('Posted credit per bank', 'Saldo a favor procesado según el banco')) : tr('Posted balance per bank', 'Saldo procesado según el banco')} error={error ?? (!parsed.ok && value.trim() ? parsed.message : undefined)}>{(id) => <AmountInput id={id} value={value} onChange={(v) => { setValue(v); setError(null); setUnrelated(false); }} currency={cur} signed autoFocus />}</Field>
        {matchItems.length > 0 && (
          <div className="callout warn" data-testid="pending-match" role="alert">
            <strong>{exactIds.size ? PENDING_MATCH_TITLE : PENDING_PARTIAL_TITLE}</strong>
            <div className="hint">{exactIds.size ? PENDING_MATCH_NOTE : PENDING_PARTIAL_NOTE(formatCents(shown(diff!), cur, { sign: 'always' }))}</div>
            {(preview?.matches.length ?? 0) > 1 && <div className="hint">{preview!.matches.length} {tr('different combinations add up to', 'combinaciones distintas suman')} <Money cents={shown(diff!)} currency={cur} sign="always" />{tr('; Clarity can\'t tell which, if any, has cleared.', '; Clarity no puede saber cuál, si alguna, ya se procesó.')}</div>}
            <ul className="warning-items with-action">
              {matchItems.map((t) => (
                <li key={t.id}>
                  <span>{formatShortDate(t.date)}</span>
                  <span>{tr(`${t.merchant || 'Pending'} · ${KIND_LABEL[t.kind]} · pending${exactIds.size && !exactIds.has(t.id) ? ' · could be part of it' : ''}`, `${t.merchant || 'Pendiente'} · ${KIND_LABEL[t.kind]} · pendiente${exactIds.size && !exactIds.has(t.id) ? ' · podría ser parte' : ''}`)}</span>
                  <span className="num"><Money cents={shown(t.amountCents)} currency={cur} sign="always" /></span>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => markPosted(t.id)} aria-label={tr(`Mark ${t.merchant || 'pending item'} posted`, `Marcar ${t.merchant || 'el elemento pendiente'} como procesado`)}>{tr('Mark posted', 'Marcar como procesado')}</button>
                </li>
              ))}
            </ul>
            <label className="check"><input type="checkbox" checked={unrelated} onChange={(e) => setUnrelated(e.target.checked)} data-testid="pending-unrelated" /><span>{PENDING_MATCH_UNRELATED}</span></label>
          </div>
        )}
        <Field label={tr('Reason', 'Motivo')}>{(id) => <input id={id} className="input" value={reason} onChange={(e) => setReason(e.target.value)} />}</Field>
        {diff !== null && diff !== 0 && <div className="callout" data-testid="adjustment-preview">{tr('Adjustment:', 'Ajuste:')} <Money cents={shown(diff)} currency={cur} sign="always" />{isCard ? tr(' to the amount owed', ' al monto adeudado') : ''}</div>}
        {diff === 0 && <div className="callout" data-testid="balance-matches">{tr(`This matches Clarity's posted balance. Confirming records that it was reconciled on ${formatShortDate(today)}; no adjustment is created.`, `Coincide con el saldo procesado en Clarity. Al confirmar, se registra que se concilió el ${formatShortDate(today)}; no se crea ningún ajuste.`)}</div>}
        <OffNote id="balance-why" on={blocked || !value.trim()}>{blocked ? WHY_OFF.pendingItems() : WHY_OFF.bankBalance()}</OffNote>
      </div>
    </Dialog>
  );
}

/** Adds a category, or changes the name and icon of one. */
function CategoryDialog({ category, onClose }: { category?: Category; onClose: () => void }) {
  const run = useRun();
  const [name, setName] = useState(category?.name ?? '');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [icon, setIcon] = useState(category?.icon ?? 'tag');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const r = await run((ctx) => (category ? updateCategory(ctx, category.id, { name: name.trim(), icon }) : createCategory(ctx, { name, kind, icon })));
    if (!r.ok) setError(r.errors[0]?.message ?? '');
    else onClose();
  };
  return (
    <Dialog title={category ? tr(`Edit ${category.name}`, `Editar ${category.name}`) : tr('Add category', 'Agregar categoría')} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={() => void save()}>{category ? tr('Save', 'Guardar') : tr('Add', 'Agregar')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={tr('Name', 'Nombre')} error={error}>{(id) => <input id={id} className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus />}</Field>
        {!category && <Segmented label={tr('Kind', 'Tipo')} value={kind} onChange={setKind} options={[{ value: 'expense', label: tr('Spending', 'Gasto') }, { value: 'income', label: tr('Income', 'Ingreso') }]} />}
        <div className="field">
          <span className="label">{tr('Icon', 'Ícono')}</span>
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
function RecoveryResetRow({ shown, onReset }: { shown: boolean; onReset: () => void }) {
  const { store } = useStore();
  const [available, setAvailable] = useState(store.unlockedWithRecoveryKey);
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!shown) setOpen(false); }, [shown]);
  if (!available) return null;
  return (
    <>
      <SettingsRow testId="recovery-reset-row" icon={KeyRound} title={RECOVERY_RESET_UI.rowTitle} hint={RECOVERY_RESET_UI.rowHint}>
        <button className="btn btn-primary btn-sm" onClick={() => setOpen(true)}><KeyRound size={14} /> {RECOVERY_RESET_UI.action}</button>
      </SettingsRow>
      {open && <RecoveryResetDialog onClose={() => setOpen(false)} onDone={() => { setOpen(false); setAvailable(store.unlockedWithRecoveryKey); onReset(); }} />}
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
    <Dialog title={RECOVERY_RESET_UI.title} onClose={cancel} footer={<><button className="btn btn-ghost" onClick={cancel}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => void save()} data-testid="recovery-reset-save">{busy ? <><Spinner /> {tr('Saving…', 'Guardando…')}</> : RECOVERY_RESET_UI.submit}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <p className="t-callout" style={{ margin: 0 }}>{RECOVERY_RESET_UI.intro}</p>
        {formError && <div className="callout neg" role="alert" data-testid="recovery-reset-error">{formError}</div>}
        <Field label={RECOVERY_RESET_UI.keyLabel} error={keyError}>{(id) => <input id={id} className="input mono" type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX-…" value={key} onChange={(e) => setKey(e.target.value)} aria-invalid={!!keyError} autoFocus />}</Field>
        <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} autoFocus={false} reveal />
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
      toast({ message: tr('Passphrase changed. Backups made before today still need the old passphrase or your recovery key.', 'Se cambió la frase de contraseña. Las copias de seguridad hechas antes de hoy siguen necesitando la frase anterior o tu clave de recuperación.') });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog title={tr('Change passphrase', 'Cambiar frase de contraseña')} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" disabled={busy} aria-busy={busy} onClick={() => void save()}>{busy ? <><Spinner /> {tr('Saving…', 'Guardando…')}</> : tr('Change passphrase', 'Cambiar frase de contraseña')}</button></>}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        <Field label={tr('Current passphrase', 'Frase de contraseña actual')} error={error}>{(id) => <input id={id} className="input" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus />}</Field>
        <PassphraseFields pass={pass} confirm={confirm} setPass={setPass} setConfirm={setConfirm} showErrors={show} autoFocus={false} reveal />
      </form>
    </Dialog>
  );
}

function RestoreDialog({ onClose }: { onClose: () => void }) {
  const session = useSession();
  const toast = useToast();
  const [file, setFile] = useState<{ name: string; text: string; info: ReturnType<typeof WorkspaceStore.inspectBackup> } | null>(null);
  const [secret, setSecret] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={tr('Restore a backup', 'Restaurar una copia de seguridad')} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-danger" disabled={!file || !secret || busy} aria-describedby={!file || !secret ? 'restore-why' : undefined} aria-busy={busy} onClick={async () => { setBusy(true); setError(null); try { const clean = await session.restore(file!.text, useRecovery ? { recoveryKey: secret } : { passphrase: secret }); onClose(); if (!clean) toast({ message: UNLOCK_LEFT_AFTER_RESTORE() }); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }}>{busy ? <><Spinner /> {tr('Decrypting…', 'Descifrando…')}</> : tr('Replace data on this device', 'Reemplazar los datos de este dispositivo')}</button></>}>
      <div className="stack">
        <div className="callout warn">{tr('Everything currently on this device is replaced by the backup. Make a backup of the current data first if you might need it.', 'Todo lo que hay en este dispositivo se reemplaza con la copia de seguridad. Haz primero una copia de los datos actuales si podrías necesitarlos.')}</div>
        {file ? (
          <div className="callout"><strong>{file.name}</strong><br />{tr('Made', 'Hecha el')} {new Date(file.info.createdAt).toLocaleString()} {tr('on', 'en')} {file.info.appPlatform}</div>
        ) : (
          <button className="btn btn-secondary" onClick={async () => { const f = await pickFile('.claritybackup,application/json'); if (!f) return; try { const text = await f.text(); setFile({ name: f.name, text, info: WorkspaceStore.inspectBackup(text) }); } catch (e) { setError((e as Error).message); } }}><Upload size={14} /> {tr('Choose backup file', 'Elegir archivo de copia de seguridad')}</button>
        )}
        {file && (
          <>
            <label className="check"><input type="checkbox" checked={useRecovery} onChange={(e) => setUseRecovery(e.target.checked)} /> {tr('Use recovery key instead of passphrase', 'Usar la clave de recuperación en lugar de la frase de contraseña')}</label>
            <Field label={useRecovery ? tr('Recovery key', 'Clave de recuperación') : tr('Passphrase at the time of the backup', 'Frase de contraseña de cuando se hizo la copia')} error={error}>{(id) => <input id={id} className="input" type={useRecovery ? 'text' : 'password'} value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" />}</Field>
          </>
        )}
        {!file && error && <div className="error-text">{error}</div>}
        <OffNote id="restore-why" on={!file || !secret} keep>{!file ? WHY_OFF.backupFile() : useRecovery ? WHY_OFF.backupKey() : WHY_OFF.backupPassphrase()}</OffNote>
      </div>
    </Dialog>
  );
}

function CsvDialog({ onClose }: { onClose: () => void }) {
  const data = useData();
  const toast = useToast();
  const [problem, setProblem] = useState<string | null>(null);
  // Phase 11C: like the backup, a page is never told whether the browser saved the file, so nothing here says it did
  const run = () => {
    if (!canDownload()) return setProblem(tr('This browser can’t download files from Clarity.', 'Este navegador no puede descargar archivos de Clarity.'));
    const name = `clarity-transactions-${stamp()}.csv`;
    try {
      downloadText(name, exportTransactionsCsv(data), 'text/csv');
    } catch {
      return setProblem(`${tr('The download couldn’t start.', 'No se pudo iniciar la descarga.')} ${tr('Try again.', 'Inténtalo de nuevo.')}`);
    }
    toast({ message: tr(`Your browser was asked to download ${name}. Check that you have it.`, `Se pidió a tu navegador que descargara ${name}. Comprueba que lo tienes.`) });
    onClose();
  };
  return (
    <Dialog title={tr('Export unencrypted CSV', 'Exportar CSV sin cifrar')} onClose={onClose} footer={<><button className="btn btn-ghost" onClick={onClose}>{tr('Cancel', 'Cancelar')}</button><button className="btn btn-primary" onClick={run}>{tr('I understand, export', 'Entiendo, exportar')}</button></>}>
      {problem && <div className="callout warn" role="alert" data-testid="csv-problem" style={{ marginBottom: 12 }}>{problem}</div>}
      <p className="t-callout" style={{ marginTop: 0 }}><strong>{tr('This file is not encrypted.', 'Este archivo no está cifrado.')}</strong> {tr('Anyone who opens it can read every transaction, amount and note. Store it somewhere private and delete it when you\'re done.', 'Cualquiera que lo abra puede leer cada movimiento, monto y nota. Guárdalo en un lugar privado y bórralo cuando termines.')}</p>
      <p className="t-callout muted">{tr('For moving your data to another device, use an', 'Para pasar tus datos a otro dispositivo, usa una')} <strong>{tr('encrypted backup', 'copia de seguridad cifrada')}</strong> {tr('instead.', 'en su lugar.')}</p>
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
      toast({ message: tr('Passkey unlock is on for this browser', 'El desbloqueo con llave de acceso está activado en este navegador') });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <SettingsRow
      testId="passkey-row"
      icon={Fingerprint}
      title={tr('Unlock with passkey', 'Desbloquear con llave de acceso')}
      hint={on
            ? tr(`On for this browser since ${since}. Unlock with Face ID, Touch ID, a fingerprint or your device’s screen lock. Your passphrase still works.`, `Activado en este navegador desde el ${since}. Desbloquea con Face ID, Touch ID, una huella o el bloqueo de pantalla de tu dispositivo. Tu frase de contraseña sigue funcionando.`)
            : support === 'no'
              ? tr('This browser can’t do this. It needs a recent Chrome, Edge or Safari with passkeys. Your passphrase works as before.', 'Este navegador no puede hacerlo. Necesita una versión reciente de Chrome, Edge o Safari con llaves de acceso. Tu frase de contraseña funciona como antes.')
              : tr('Use Face ID, Touch ID, a fingerprint or your device’s screen lock instead of typing your passphrase on this browser. Nothing is sent anywhere.', 'Usa Face ID, Touch ID, una huella o el bloqueo de pantalla de tu dispositivo en lugar de escribir tu frase de contraseña en este navegador. No se envía nada a ningún lado.')}
      note={error && <div className="hint neg" role="alert" data-testid="passkey-error">{error}</div>}
    >
      {on
        ? <button className="btn btn-secondary btn-sm" onClick={async () => { if (!(await session.turnOffPasskey())) return toast({ message: UNLOCK_NOT_REMOVED() }); toast({ message: tr('Passkey unlock is off. You can also delete the passkey in your device’s password settings.', 'El desbloqueo con llave de acceso está desactivado. También puedes borrar la llave de acceso en los ajustes de contraseñas de tu dispositivo.') }); }} data-testid="passkey-off">{tr('Turn off', 'Desactivar')}</button>
        : support !== 'no' && <button className="btn btn-secondary btn-sm" disabled={busy || support === null} onClick={() => void setUp()} data-testid="passkey-setup"><Fingerprint size={14} /> {busy ? tr('Waiting…', 'Esperando…') : tr('Set up', 'Configurar')}</button>}
    </SettingsRow>
  );
}

function DeviceRow() {
  const session = useSession();
  const toast = useToast();
  const t = session.trust;
  const until = t ? new Date(t.expiresAt).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : null;
  return (
    <SettingsRow
      testId="device-row"
      icon={MonitorSmartphone}
      title={tr('This device', 'Este dispositivo')}
      hint={t
            ? t.suspended
              ? tr(`Remembered until ${until}, paused by a lock. Your passphrase will be asked once, then remembered access continues.`, `Recordado hasta el ${until}, en pausa por un bloqueo. Se te pedirá la frase de contraseña una vez y luego continúa el acceso recordado.`)
              : tr(`Remembered until ${until}. Opening Clarity in this browser won't ask for your passphrase until then, unless you lock it.`, `Recordado hasta el ${until}. Abrir Clarity en este navegador no te pedirá la frase de contraseña hasta entonces, a menos que lo bloquees.`)
            : tr('Not remembered. Choose “Remember this device” when you unlock to skip the passphrase on this browser for 7 or 30 days.', 'No recordado. Elige “Recordar este dispositivo” al desbloquear para no escribir la frase de contraseña en este navegador durante 7 o 30 días.')}
    >
      {t && <button className="btn btn-secondary btn-sm" onClick={async () => { if (!(await session.forgetDevice())) return toast({ message: UNLOCK_NOT_REMOVED() }); toast({ message: tr('This device is no longer remembered', 'Este dispositivo ya no se recuerda') }); }}>{tr('Forget this device', 'Olvidar este dispositivo')}</button>}
    </SettingsRow>
  );
}

