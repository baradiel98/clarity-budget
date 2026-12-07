import { tr } from '@clarity/shared';
import type { ISODate, WorkspaceData } from '@clarity/shared';
import type { EngineInput } from '@clarity/engine';

export function engineInput(data: WorkspaceData, today: ISODate): EngineInput {
  return {
    today,
    accounts: data.accounts,
    transactions: data.transactions,
    recurring: data.recurring,
    exceptions: data.exceptions,
    baseCurrency: data.settings.baseCurrency,
    minReserveCents: data.settings.minReserveCents,
  };
}

export function backupDue(data: WorkspaceData, now: number): { due: boolean; reason: string | null } {
  const s = data.settings;
  if (data.transactions.length === 0) return { due: false, reason: null };
  if (s.lastBackupAt === null) return { due: true, reason: tr('You have not made a backup yet.', 'Todavía no has hecho una copia de seguridad.') };
  const days = Math.floor((now - s.lastBackupAt) / 86_400_000);
  if (days >= s.backupReminderDays) return { due: true, reason: tr(`Your last backup was ${days} days ago.`, `Tu última copia de seguridad fue hace ${days} días.`) };
  if (s.txSinceBackup >= s.backupReminderTxCount) return { due: true, reason: tr(`${s.txSinceBackup} changes since your last backup.`, `${s.txSinceBackup} cambios desde tu última copia de seguridad.`) };
  return { due: false, reason: null };
}
